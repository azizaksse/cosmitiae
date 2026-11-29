/**
 * Live delivery prices, read from the ZR Express API (GET /delivery-pricing/rates).
 *
 * Prices are kept in `carrierRates` so checkout is instant and keeps working if the carrier is down. They are refreshed:
 *   - when a shopper opens the order form (GET /api/rates), at most once per FRESH_MS
 *   - every 10 minutes by cron, right after the API keys are saved, and from the admin button.
 */
import { ConvexError, v } from "convex/values";
import { action, internalAction, internalMutation, internalQuery, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { getCarrier, type LiveRate } from "./lib/carriers";
import { requireMember } from "./lib/auth";
import { DEFAULT_SETTINGS, getSettings } from "./settings";

export const LIVE_CARRIER = "zr_express" as const;
/** While the carrier answers, a shopper never sees prices much older than this. */
export const FRESH_MS = 2 * 60 * 1000;
/** Fewer priced wilayas than this means a broken answer: keep the last good prices. */
const MIN_WILAYAS = 10;

const price = v.union(v.number(), v.null());
const rateDoc = v.object({ wilayaCode: v.number(), home: price, desk: price, communes: v.array(v.object({ name: v.string(), home: price, desk: price })) });

async function syncRow(ctx: QueryCtx | MutationCtx) {
  return ctx.db.query("carrierRateSync").withIndex("by_carrier", (q) => q.eq("carrier", LIVE_CARRIER)).unique();
}
export async function liveDocs(ctx: QueryCtx | MutationCtx): Promise<Doc<"carrierRates">[]> {
  return ctx.db.query("carrierRates").withIndex("by_carrier_wilaya", (q) => q.eq("carrier", LIVE_CARRIER)).collect();
}
/** Drop live prices (API keys removed) so the store goes back to the manual prices. */
export async function clearLive(ctx: MutationCtx) {
  for (const d of await liveDocs(ctx)) await ctx.db.delete(d._id);
  const s = await syncRow(ctx);
  if (s) await ctx.db.delete(s._id);
}

/** Only one refresh per window, whatever the number of shoppers. */
export const claim = internalMutation({
  args: { force: v.optional(v.boolean()) },
  handler: async (ctx, { force }) => {
    const now = Date.now(), s = await syncRow(ctx);
    if (!force) {
      if ((await getSettings(ctx)).liveRates === false) return false;
      if (s && now - s.triedAt < FRESH_MS) return false;
    }
    if (s) await ctx.db.patch(s._id, { triedAt: now });
    else await ctx.db.insert("carrierRateSync", { carrier: LIVE_CARRIER, triedAt: now });
    return true;
  },
});

const same = (a: { home: number | null; desk: number | null; communes: { name: string; home: number | null; desk: number | null }[] }, b: typeof a) => {
  const k = (x: typeof a) => JSON.stringify([x.home, x.desk, x.communes.map((c) => [c.name, c.home, c.desk])]);
  return k(a) === k(b);
};

export const store = internalMutation({
  args: { rows: v.array(rateDoc), startedAt: v.number() },
  handler: async (ctx, { rows, startedAt }) => {
    const s = await syncRow(ctx);
    if (s?.startedAt && s.startedAt > startedAt) return { changed: 0, wilayas: rows.length }; // a newer refresh already landed
    // Pickup is only sold where the carrier really has a pickup point (once the list is synced).
    const desks = await ctx.db.query("stopDesks").withIndex("by_carrier_wilaya", (q) => q.eq("carrier", LIVE_CARRIER)).collect();
    const withDesk = new Set(desks.flatMap((d) => (d.wilayaCode === undefined ? [] : [d.wilayaCode])));
    const old = new Map((await liveDocs(ctx)).map((d) => [d.wilayaCode, d]));
    let changed = 0;
    for (const r of rows) {
      const noDesk = withDesk.size > 0 && !withDesk.has(r.wilayaCode);
      const desk = noDesk ? null : r.desk;
      // Keep only communes priced differently from their wilaya.
      const communes = r.communes
        .map((c) => ({ ...c, desk: noDesk ? null : c.desk }))
        .filter((c) => c.home !== r.home || c.desk !== desk)
        .sort((a, b) => (a.name < b.name ? -1 : 1));
      const next = { home: r.home, desk, communes };
      const prev = old.get(r.wilayaCode);
      old.delete(r.wilayaCode);
      if (prev && same(prev, next)) continue;
      changed++;
      if (prev) await ctx.db.patch(prev._id, next);
      else await ctx.db.insert("carrierRates", { carrier: LIVE_CARRIER, wilayaCode: r.wilayaCode, ...next });
    }
    for (const gone of old.values()) { changed++; await ctx.db.delete(gone._id); }
    const now = Date.now();
    if (s) await ctx.db.patch(s._id, { okAt: now, startedAt, error: undefined });
    else await ctx.db.insert("carrierRateSync", { carrier: LIVE_CARRIER, triedAt: now, okAt: now, startedAt });
    if (changed || s?.error) await ctx.db.insert("carrierLogs", { carrier: LIVE_CARRIER, kind: "rates", ok: true, message: `${rows.length} wilayas, ${changed} updated` });
    return { changed, wilayas: rows.length };
  },
});

export const fail = internalMutation({
  args: { message: v.string() },
  handler: async (ctx, { message }) => {
    const error = message.slice(0, 300), s = await syncRow(ctx);
    // Same outage: don't fill the log with one line per retry.
    if (s?.error !== error) await ctx.db.insert("carrierLogs", { carrier: LIVE_CARRIER, kind: "rates", ok: false, message: error });
    if (s) await ctx.db.patch(s._id, { error });
    else await ctx.db.insert("carrierRateSync", { carrier: LIVE_CARRIER, triedAt: Date.now(), error });
  },
});

/** First successful connection: make ZR the store's carrier if none was chosen, so its pickup points show at checkout. */
export const adoptCarrier = internalMutation({
  args: {},
  handler: async (ctx) => {
    const s = await ctx.db.query("settings").withIndex("by_key", (q) => q.eq("key", "store")).unique();
    if (!s) await ctx.db.insert("settings", { ...DEFAULT_SETTINGS, defaultCarrier: LIVE_CARRIER });
    else if (!s.defaultCarrier) await ctx.db.patch(s._id, { defaultCarrier: LIVE_CARRIER });
  },
});

export const deskCount = internalQuery({
  args: {},
  handler: async (ctx) => (await ctx.db.query("stopDesks").withIndex("by_carrier_wilaya", (q) => q.eq("carrier", LIVE_CARRIER)).collect()).length,
});

type RefreshResult = { ok: boolean; skipped?: boolean; message?: string; changed?: number; wilayas?: number };

/** Read the carrier's prices and store them. On any failure the last good prices stay live. */
export const refresh = internalAction({
  args: { force: v.optional(v.boolean()), desks: v.optional(v.boolean()) },
  handler: async (ctx, { force, desks }): Promise<RefreshResult> => {
    const startedAt = Date.now();
    const c = getCarrier(LIVE_CARRIER, await ctx.runQuery(internal.carrierKeys.allRaw, {}));
    if (!c.configured || !c.rates) return { ok: false, skipped: true, message: "API keys are missing" };
    if (!(await ctx.runMutation(internal.rates.claim, { force }))) return { ok: true, skipped: true };
    try {
      if (desks || (await ctx.runQuery(internal.rates.deskCount, {})) === 0) {
        try {
          const list = await c.stopDesks();
          if (list.length) await ctx.runMutation(internal.dispatch.replaceStopDesks, { carrier: LIVE_CARRIER, desks: list });
        } catch (e: any) {
          await ctx.runMutation(internal.dispatch.log, { carrier: LIVE_CARRIER, kind: "sync", ok: false, message: "pickup points: " + (e?.message ?? e) });
        }
      }
      const rows: LiveRate[] = await c.rates();
      const priced = rows.filter((r) => r.home !== null || r.desk !== null).length;
      if (priced < MIN_WILAYAS) throw new Error(`ZR Express returned prices for only ${priced} wilayas — keeping the previous prices`);
      const r: { changed: number; wilayas: number } = await ctx.runMutation(internal.rates.store, { rows, startedAt });
      await ctx.runMutation(internal.rates.adoptCarrier, {});
      return { ok: true, ...r };
    } catch (e: any) {
      const message: string = e?.message ?? String(e);
      await ctx.runMutation(internal.rates.fail, { message });
      return { ok: false, message };
    }
  },
});

/** Admin button "refresh now". */
export const refreshNow = action({
  args: { token: v.string() },
  handler: async (ctx, { token }): Promise<RefreshResult> => {
    await ctx.runQuery(internal.auth.assertPerm, { token, perm: "settings" });
    const r: RefreshResult = await ctx.runAction(internal.rates.refresh, { force: true, desks: true });
    if (!r.ok) throw new ConvexError({ code: "carrier", message: r.message ?? "ZR Express" });
    return r;
  },
});

export const status = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireMember(ctx, token);
    const row = await ctx.db.query("carrierKeys").withIndex("by_carrier", (q) => q.eq("carrier", LIVE_CARRIER)).first();
    const s = await syncRow(ctx);
    return {
      configured: getCarrier(LIVE_CARRIER, row ? { [LIVE_CARRIER]: row.keys } : null).configured,
      enabled: (await getSettings(ctx)).liveRates !== false,
      wilayas: (await liveDocs(ctx)).length, okAt: s?.okAt ?? null, error: s?.error ?? null,
      manual: (await ctx.db.query("shippingRates").collect()).length,
    };
  },
});
