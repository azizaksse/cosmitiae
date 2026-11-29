import { v } from "convex/values";
import { internalQuery, mutation, query, type QueryCtx, type MutationCtx } from "./_generated/server";
import { requireMember } from "./lib/auth";
import type { Doc } from "./_generated/dataModel";
import { wilaya, WILAYAS, type Wilaya } from "./lib/wilayas";
import { LIVE_CARRIER, liveDocs } from "./rates";
import { getSettings, type Settings } from "./settings";
import { carrierCode, deliveryMode } from "./schema";
import { normKey } from "./lib/util";

type Mode = "home" | "desk";

type Price = { home: number | null; desk: number | null };
type Effective = Price & { source: "manual" | "live" | "zone" | "none"; communes: (Price & { name: string; manual: boolean })[] };

/** Live carrier prices by wilaya code, or null when live prices are off or not synced yet. */
async function liveMap(ctx: QueryCtx | MutationCtx, settings: Settings) {
  if (settings.liveRates === false) return null;
  const docs = await liveDocs(ctx);
  return docs.length ? new Map(docs.map((d) => [d.wilayaCode, d])) : null;
}

/** Prices of one wilaya. Manual commune > manual wilaya > live carrier (commune, then wilaya) > zone default. */
function effective(w: Wilaya, manual: Doc<"shippingRates">[], live: Map<number, Doc<"carrierRates">> | null, settings: Settings): Effective {
  const mw = manual.find((r) => r.commune === undefined);
  const communes = manual.filter((r) => r.commune !== undefined).map((r) => ({ name: r.commune!, home: r.home ?? null, desk: r.desk ?? null, manual: true }));
  if (mw) return { home: mw.home ?? null, desk: mw.desk ?? null, source: "manual", communes };
  if (live) {
    const l = live.get(w.c) ?? live.get(w.s);
    if (l) {
      const keys = new Set(communes.map((c) => normKey(c.name)));
      return { home: l.home, desk: l.desk, source: "live", communes: [...communes, ...l.communes.filter((c) => !keys.has(normKey(c.name))).map((c) => ({ ...c, manual: false }))] };
    }
    // The store's carrier doesn't go there: don't sell a delivery nobody will make (a manual price re-opens the wilaya).
    if ((settings.defaultCarrier ?? LIVE_CARRIER) === LIVE_CARRIER) return { home: null, desk: null, source: "none", communes };
  }
  return { ...settings.zoneFees[w.z], source: "zone", communes };
}

/** Delivery fee for a destination, or null when that mode isn't offered there. `deskCommune`: where the chosen pickup point is. */
export async function quoteFee(
  ctx: QueryCtx | MutationCtx,
  settings: Settings,
  wilayaCode: number,
  commune: string | undefined,
  mode: Mode,
  subtotal: number,
  deskCommune?: string,
): Promise<number | null> {
  const w = wilaya(wilayaCode);
  if (!w) return null;
  const manual = await ctx.db.query("shippingRates").withIndex("by_wilaya", (q) => q.eq("wilayaCode", wilayaCode)).collect();
  const e = effective(w, manual, await liveMap(ctx, settings), settings);
  const row = (name?: string) => { const k = name && normKey(name); return k ? e.communes.find((c) => normKey(c.name) === k) : undefined; };
  let src = row(commune);
  // Pickup is priced by where the pickup point is, unless the merchant set a price for the customer's commune.
  if (mode === "desk" && deskCommune && !src?.manual) src = row(deskCommune);
  const fee = (src ?? e)[mode];
  if (fee === null) return null;
  if (settings.freeShippingFrom > 0 && subtotal >= settings.freeShippingFrom) return 0;
  return fee;
}

/** Commune of the chosen pickup point (ignored when it isn't in the customer's wilaya). */
export async function deskCommuneOf(ctx: QueryCtx | MutationCtx, carrier: Settings["defaultCarrier"], code: string | undefined, wilayaCode: number) {
  if (!carrier || !code) return undefined;
  const d = await ctx.db.query("stopDesks").withIndex("by_carrier_code", (q) => q.eq("carrier", carrier).eq("code", code)).first();
  const w = wilaya(wilayaCode);
  return d && w && (d.wilayaCode === w.c || d.wilayaCode === w.s) ? d.commune : undefined;
}

/** Full rate table the storefront uses to show prices instantly: w wilaya, c commune, h home, d desk, m set by the merchant. */
export async function publicRates(ctx: QueryCtx) {
  const settings = await getSettings(ctx);
  const live = await liveMap(ctx, settings);
  const manual = await ctx.db.query("shippingRates").collect();
  const out: { w: number; c: string | null; h: number | null; d: number | null; m?: 1 }[] = [];
  for (const w of WILAYAS) {
    const e = effective(w, manual.filter((r) => r.wilayaCode === w.c), live, settings);
    if (e.source !== "zone") out.push({ w: w.c, c: null, h: e.home, d: e.desk });
    for (const c of e.communes) out.push({ w: w.c, c: c.name, h: c.home, d: c.desk, ...(c.manual ? { m: 1 as const } : {}) });
  }
  return out;
}
export const publicRateTable = internalQuery({ args: {}, handler: (ctx) => publicRates(ctx) });

export const rates = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireMember(ctx, token);
    const s = await getSettings(ctx);
    const live = await liveMap(ctx, s);
    const rows = await ctx.db.query("shippingRates").collect();
    return {
      zoneFees: s.zoneFees,
      rows: WILAYAS.map((w) => {
        const mine = rows.filter((r) => r.wilayaCode === w.c), e = effective(w, mine, live, s);
        return {
          code: w.c, name: w.n, nameAr: w.a, zone: w.z, home: e.home, desk: e.desk, source: e.source, custom: e.source === "manual",
          communes: mine.filter((r) => r.commune !== undefined).map((r) => ({ id: r._id, commune: r.commune!, home: r.home ?? null, desk: r.desk ?? null })),
          liveCommunes: e.communes.filter((c) => !c.manual).length,
        };
      }),
    };
  },
});

/** Remove every manual price so all wilayas follow the live carrier prices. */
export const clearManual = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireMember(ctx, token, "settings");
    for (const r of await ctx.db.query("shippingRates").collect()) await ctx.db.delete(r._id);
  },
});

/** Set a wilaya-wide or commune rate. `null` = mode not offered; `reset` removes the override. */
export const setRate = mutation({
  args: {
    token: v.string(),
    wilayaCode: v.number(),
    commune: v.optional(v.string()),
    home: v.union(v.number(), v.null()),
    desk: v.union(v.number(), v.null()),
    reset: v.optional(v.boolean()),
  },
  handler: async (ctx, a) => {
    await requireMember(ctx, a.token, "settings");
    const commune = a.commune?.trim() || undefined;
    const existing = await ctx.db.query("shippingRates").withIndex("by_wilaya", (q) => q.eq("wilayaCode", a.wilayaCode).eq("commune", commune)).first();
    if (a.reset) { if (existing) await ctx.db.delete(existing._id); return; }
    const doc = { wilayaCode: a.wilayaCode, commune, home: a.home ?? undefined, desk: a.desk ?? undefined };
    if (existing) await ctx.db.replace(existing._id, doc);
    else await ctx.db.insert("shippingRates", doc);
  },
});

export const stopDesks = query({
  args: { carrier: carrierCode, wilayaCode: v.number() },
  handler: async (ctx, { carrier, wilayaCode }) => {
    const w = wilaya(wilayaCode);
    // Wilayas 59–69 may be listed under their own code or their parent's.
    const codes = [...new Set(w ? [w.c, w.s] : [wilayaCode])];
    const rows = (await Promise.all(codes.map((code) => ctx.db.query("stopDesks").withIndex("by_carrier_wilaya", (q) => q.eq("carrier", carrier).eq("wilayaCode", code)).collect()))).flat();
    return rows.map((d) => ({ code: d.code, name: d.name, commune: d.commune ?? null, address: d.address ?? null }));
  },
});

export const quote = query({
  args: { wilayaCode: v.number(), commune: v.optional(v.string()), mode: deliveryMode, subtotal: v.number() },
  handler: async (ctx, a) => quoteFee(ctx, await getSettings(ctx), a.wilayaCode, a.commune, a.mode, a.subtotal),
});
