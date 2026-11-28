import { internalMutation } from "./_generated/server";

/** CLI only: delete every product (with its photos and stock history) and every category.
 *   npx convex run --prod wipe:all */
export const all = internalMutation({
  args: {},
  handler: async (ctx) => {
    const products = await ctx.db.query("products").collect();
    for (const p of products) {
      for (const m of await ctx.db.query("stockMoves").withIndex("by_product", (q) => q.eq("productId", p._id)).collect()) await ctx.db.delete(m._id);
      for (const img of p.images) { try { await ctx.storage.delete(img); } catch { /* already gone */ } }
      await ctx.db.delete(p._id);
    }
    const categories = await ctx.db.query("categories").collect();
    for (const c of categories) await ctx.db.delete(c._id);
    return `Deleted ${products.length} products and ${categories.length} categories.`;
  },
});
