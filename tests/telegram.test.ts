import { afterEach, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { setup } from "./helpers";

afterEach(() => vi.unstubAllGlobals());

function fakeTelegram() {
  const sent: { chat: string; text: string }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: any) => {
    if (String(url).endsWith("/sendMessage")) { const b = JSON.parse(init.body); sent.push({ chat: String(b.chat_id), text: b.text }); }
    return new Response(JSON.stringify({ ok: true, result: { username: "shopbot" } }), { status: 200 });
  }));
  return sent;
}
const msg = (chat: number, text: string) => ({ message: { chat: { id: chat }, text } });

test("invite link adds a chat, /stop removes it, strangers and forged calls get nothing", async () => {
  const { t, token } = await setup();
  const sent = fakeTelegram();
  await t.mutation(api.carrierKeys.save, { token, carrier: "telegram", keys: { TELEGRAM_BOT_TOKEN: "1:abc", TELEGRAM_CHAT_ID: "111" } });
  await t.action(internal.telegram.registerWebhook, {});
  const st = await t.query(api.telegram.status, { token });
  expect(st.link).toMatch(/^https:\/\/t\.me\/shopbot\?start=\w{16}$/);
  expect(st.chats).toBe(1);
  const code = st.link!.split("=")[1];
  const { secret } = await t.query(internal.telegram.webhookContext, {});

  expect(await t.action(internal.telegram.onUpdate, { secret: "wrong", update: msg(222, "/start " + code) })).toBe(false);
  await t.action(internal.telegram.onUpdate, { secret, update: msg(333, "/start") });
  await t.action(internal.telegram.onUpdate, { secret, update: msg(333, "/start nope") });
  expect((await t.query(api.telegram.status, { token })).chats).toBe(1);
  expect(sent).toHaveLength(0);

  await t.action(internal.telegram.onUpdate, { secret, update: msg(222, "/start " + code) });
  expect((await t.query(internal.telegram.webhookContext, {})).chats).toEqual(["111", "222"]);
  expect(sent.at(-1)?.chat).toBe("222");

  // Re-saving the token from the admin keeps the join code and the joined chats.
  await t.mutation(api.carrierKeys.save, { token, carrier: "telegram", keys: { TELEGRAM_BOT_TOKEN: "1:abc", TELEGRAM_CHAT_ID: "••••0222" } });
  expect((await t.query(api.telegram.status, { token })).link).toBe(st.link);
  expect((await t.query(internal.telegram.webhookContext, {})).chats).toEqual(["111", "222"]);

  await t.action(internal.telegram.onUpdate, { secret, update: msg(222, "/stop") });
  expect((await t.query(internal.telegram.webhookContext, {})).chats).toEqual(["111"]);
});

test("a new storefront order is sent to every chat", async () => {
  const { t, token, sf } = await setup();
  const sent = fakeTelegram();
  await t.mutation(api.carrierKeys.save, { token, carrier: "telegram", keys: { TELEGRAM_BOT_TOKEN: "1:abc", TELEGRAM_CHAT_ID: "111, 222" } });
  const p = (sf as any).products[0];
  const r: any = await t.mutation(internal.orders.createFromStorefront, {
    input: { name: "Amina Test", phone: "0555123456", wilayaCode: 16, commune: "Alger Centre", address: "Rue 1", mode: "home", items: [{ productId: p.id, qty: 2 }], lang: "ar" } as any,
  });
  expect(r.ok).toBe(true);
  await t.action(internal.telegram.notifyOrder, { orderId: r.id });
  expect(sent.map((s) => s.chat)).toEqual(["111", "222"]);
  expect(sent[0].text).toContain("#" + r.number);
  expect(sent[0].text).toContain("Amina Test");
  expect(sent[0].text).toContain("0555123456");
});
