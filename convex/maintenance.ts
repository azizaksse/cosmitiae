import { internalMutation } from "./_generated/server";
import { DAY } from "./lib/util";
import { DEFAULT_SETTINGS } from "./settings";

export const cleanup = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    for (const s of await ctx.db.query("sessions").collect()) if (s.expiresAt < now) await ctx.db.delete(s._id);
    const old = await ctx.db.query("rateHits").collect();
    for (const h of old) if (h.at < now - DAY) await ctx.db.delete(h._id);
  },
});

/**
 * One-time setup of the store settings (add categories and products from the admin):
 *   npx convex run maintenance:seed
 */
export const seed = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!(await ctx.db.query("settings").first())) await ctx.db.insert("settings", DEFAULT_SETTINGS);
    return "Settings ready.";
  },
});
