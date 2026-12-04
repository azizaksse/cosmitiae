/**
 * Telegram alert for every new storefront order.
 * Keys: TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID (several chats separated by commas) — from Convex env
 * vars or the admin's Delivery → API Keys → Telegram (the env token wins; env and admin chats are both used).
 *
 * Joining: saving the token registers this deployment's /telegram webhook and creates a private invite link
 * (t.me/<bot>?start=<code>). Whoever opens it and presses Start is added to the chats; /stop removes them.
 * Anyone else who writes to the bot gets nothing, since alerts contain customer details.
 */
import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireMember } from "./lib/auth";
import { wilayaName } from "./lib/util";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const da = (n: number) => n.toLocaleString("fr-FR").replace(/ | /g, " ") + " DA";
const splitChats = (s: string | undefined) => (s || "").split(",").map((x) => x.trim()).filter(Boolean);

async function row(ctx: QueryCtx | MutationCtx) {
  return ctx.db.query("carrierKeys").withIndex("by_carrier", (q) => q.eq("carrier", "telegram")).first();
}
async function keysOf(ctx: QueryCtx | MutationCtx) {
  const r = await row(ctx);
  const k = (r?.keys ?? {}) as Record<string, string>;
  return {
    k,
    token: process.env.TELEGRAM_BOT_TOKEN || k.TELEGRAM_BOT_TOKEN || "",
    chats: [...new Set([...splitChats(process.env.TELEGRAM_CHAT_ID), ...splitChats(k.TELEGRAM_CHAT_ID)])],
  };
}
async function setChats(ctx: MutationCtx, edit: (chats: string[]) => string[]) {
  const r = await row(ctx);
  if (!r) return;
  const k = r.keys as Record<string, string>;
  await ctx.db.patch(r._id, { keys: { ...k, TELEGRAM_CHAT_ID: edit(splitChats(k.TELEGRAM_CHAT_ID)).join(", ") }, updatedAt: Date.now() });
}

async function send(token: string, chat_id: string, text: string) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id, text, parse_mode: "HTML", disable_web_page_preview: true }),
    });
    if (!res.ok) console.error("Telegram", chat_id, res.status, await res.text());
  } catch (e) {
    console.error("Telegram", chat_id, e);
  }
}

/* ---------- order alerts ---------- */

export const orderContext = internalQuery({
  args: { id: v.id("orders") },
  handler: async (ctx, { id }) => {
    const o = await ctx.db.get(id);
    if (!o) return null;
    const { token, chats } = await keysOf(ctx);
    return { o, token, chats };
  },
});

export const notifyOrder = internalAction({
  args: { orderId: v.id("orders") },
  handler: async (ctx, { orderId }) => {
    const c = await ctx.runQuery(internal.telegram.orderContext, { id: orderId });
    if (!c?.token || !c.chats.length) return;
    const { o } = c;
    const text = [
      `🛍️ <b>Nouvelle commande #${esc(o.number)}</b>`,
      "",
      `👤 ${esc(o.name)}`,
      `📞 ${esc(o.phone)}${o.phone2 ? " / " + esc(o.phone2) : ""}`,
      `📍 ${o.wilayaCode} - ${esc(wilayaName(o.wilayaCode, "fr"))}, ${esc(o.commune)}`,
      o.mode === "home" ? `🏠 Domicile${o.address ? ": " + esc(o.address) : ""}` : `🏢 Stop desk${o.stopDeskCode ? " (" + esc(o.stopDeskCode) + ")" : ""}`,
      "",
      ...o.items.map((i) => `• ${i.qty} × ${esc(i.name)} — ${da(i.qty * i.price)}`),
      "",
      `Livraison: ${da(o.shipping)}`,
      `💰 <b>Total: ${da(o.total)}</b>`,
    ].join("\n");
    for (const chat of c.chats) await send(c.token, chat, text);
  },
});

/* ---------- invite link + webhook ---------- */

/** Give the saved keys a join code and webhook secret if they have none yet. */
export const ensureSecrets = internalMutation({
  args: {},
  handler: async (ctx) => {
    const r = await row(ctx);
    if (!r) return null;
    const k = { ...(r.keys as Record<string, string>) };
    if (!k.TELEGRAM_JOIN_CODE) k.TELEGRAM_JOIN_CODE = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
    if (!k.TELEGRAM_WEBHOOK_SECRET) k.TELEGRAM_WEBHOOK_SECRET = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
    await ctx.db.patch(r._id, { keys: k });
    return { token: process.env.TELEGRAM_BOT_TOKEN || k.TELEGRAM_BOT_TOKEN || "", secret: k.TELEGRAM_WEBHOOK_SECRET };
  },
});

export const setBotUsername = internalMutation({
  args: { username: v.string() },
  handler: async (ctx, { username }) => {
    const r = await row(ctx);
    if (r) await ctx.db.patch(r._id, { keys: { ...(r.keys as Record<string, string>), TELEGRAM_BOT_USERNAME: username } });
  },
});

/** Runs after the Telegram keys are saved: points the bot at this deployment and learns its username. */
export const registerWebhook = internalAction({
  args: {},
  handler: async (ctx) => {
    const s = await ctx.runMutation(internal.telegram.ensureSecrets, {});
    if (!s?.token) return;
    const api = `https://api.telegram.org/bot${s.token}`;
    const me = await fetch(`${api}/getMe`).then((r) => r.json()).catch(() => null);
    if (me?.ok) await ctx.runMutation(internal.telegram.setBotUsername, { username: me.result.username });
    const site = process.env.CONVEX_SITE_URL;
    if (!site) return;
    const res = await fetch(`${api}/setWebhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: site + "/telegram", secret_token: s.secret, allowed_updates: ["message"] }),
    });
    if (!res.ok) console.error("Telegram setWebhook", res.status, await res.text());
  },
});

/** Admin: the invite link and how many chats receive alerts. */
export const status = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireMember(ctx, token, "settings");
    const { k, chats } = await keysOf(ctx);
    const link = k.TELEGRAM_BOT_USERNAME && k.TELEGRAM_JOIN_CODE ? `https://t.me/${k.TELEGRAM_BOT_USERNAME}?start=${k.TELEGRAM_JOIN_CODE}` : null;
    return { link, chats: chats.length };
  },
});

/* ---------- incoming messages (webhook) ---------- */

export const webhookContext = internalQuery({
  args: {},
  handler: async (ctx) => {
    const { k, token } = await keysOf(ctx);
    return { token, secret: k.TELEGRAM_WEBHOOK_SECRET || "", code: k.TELEGRAM_JOIN_CODE || "", chats: splitChats(k.TELEGRAM_CHAT_ID) };
  },
});

export const addChat = internalMutation({
  args: { chat: v.string() },
  handler: (ctx, { chat }) => setChats(ctx, (c) => (c.includes(chat) ? c : [...c, chat])),
});
export const removeChat = internalMutation({
  args: { chat: v.string() },
  handler: (ctx, { chat }) => setChats(ctx, (c) => c.filter((x) => x !== chat)),
});

/** Handle one Telegram update. Returns false when the request did not come from Telegram. */
export const onUpdate = internalAction({
  args: { secret: v.string(), update: v.any() },
  handler: async (ctx, { secret, update }) => {
    const w = await ctx.runQuery(internal.telegram.webhookContext, {});
    if (!w.secret || secret !== w.secret) return false;
    const msg = update?.message;
    const chat = msg?.chat?.id != null ? String(msg.chat.id) : "";
    const text = String(msg?.text || "").trim();
    if (!chat || !text || !w.token) return true;
    const [cmd, arg] = text.split(/\s+/);
    const joined = w.chats.includes(chat);
    if (cmd === "/start" && w.code && arg === w.code) {
      if (!joined) await ctx.runMutation(internal.telegram.addChat, { chat });
      await send(w.token, chat, joined ? "✅ Vous recevez déjà les nouvelles commandes." : "✅ C'est fait ! Vous recevrez ici chaque nouvelle commande du site.\n✅ تم! ستصلك هنا كل طلبية جديدة من الموقع.\n\n/stop pour arrêter — للإيقاف");
    } else if (cmd === "/stop" && joined) {
      await ctx.runMutation(internal.telegram.removeChat, { chat });
      await send(w.token, chat, "🔕 Vous ne recevrez plus les commandes.\n🔕 لن تصلك الطلبيات بعد الآن.");
    }
    return true;
  },
});
