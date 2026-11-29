/** Customer result photos (before / after), shown under the products. Uploaded from the admin. */
import { v } from "convex/values";
import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { requireMember } from "./lib/auth";
import { clip } from "./lib/util";

async function sorted(ctx: QueryCtx) {
  return (await ctx.db.query("reviews").collect()).sort((a, b) => a.sortOrder - b.sortOrder || a._creationTime - b._creationTime);
}

/** p = product id (null = all products). Photos of hidden or deleted products aren't shown. */
export async function publicReviews(ctx: QueryCtx, activeIds: Set<string>) {
  const out: { id: string; img: string; p: string | null; caption: string }[] = [];
  for (const r of await sorted(ctx)) {
    if (r.productId && !activeIds.has(r.productId)) continue;
    const img = await ctx.storage.getUrl(r.image);
    if (img) out.push({ id: r._id, img, p: r.productId ?? null, caption: r.caption ?? "" });
  }
  return out;
}

export const list = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireMember(ctx, token);
    return Promise.all((await sorted(ctx)).map(async (r) => ({ id: r._id, url: await ctx.storage.getUrl(r.image), productId: r.productId ?? null, caption: r.caption ?? "" })));
  },
});

export const add = mutation({
  args: { token: v.string(), image: v.id("_storage"), productId: v.optional(v.id("products")) },
  handler: async (ctx, { token, image, productId }) => {
    await requireMember(ctx, token, "catalog");
    const last = (await sorted(ctx)).pop();
    return ctx.db.insert("reviews", { image, productId, sortOrder: (last?.sortOrder ?? 0) + 1 });
  },
});

export const update = mutation({
  args: { token: v.string(), id: v.id("reviews"), productId: v.optional(v.union(v.id("products"), v.null())), caption: v.optional(v.string()), first: v.optional(v.boolean()) },
  handler: async (ctx, { token, id, productId, caption, first }) => {
    await requireMember(ctx, token, "catalog");
    if (!(await ctx.db.get(id))) return;
    if (productId !== undefined) await ctx.db.patch(id, { productId: productId ?? undefined });
    if (caption !== undefined) await ctx.db.patch(id, { caption: clip(caption, 160) || undefined });
    if (first) await ctx.db.patch(id, { sortOrder: ((await sorted(ctx))[0]?.sortOrder ?? 1) - 1 });
  },
});

export const remove = mutation({
  args: { token: v.string(), id: v.id("reviews") },
  handler: async (ctx, { token, id }) => {
    await requireMember(ctx, token, "catalog");
    const r = await ctx.db.get(id);
    if (!r) return;
    await ctx.db.delete(id);
    try { await ctx.storage.delete(r.image); } catch { /* already gone */ }
  },
});

/** CLI import, for photos handed over as files:
 *   npx convex run reviews:importUrl            → upload URL (POST the file there)
 *   npx convex run reviews:importAdd '{"image":"<storageId>"}' */
export const importUrl = internalMutation({ args: {}, handler: (ctx) => ctx.storage.generateUploadUrl() });
export const importAdd = internalMutation({
  args: { image: v.id("_storage"), productId: v.optional(v.id("products")) },
  handler: async (ctx, { image, productId }) => {
    const last = (await sorted(ctx)).pop();
    return ctx.db.insert("reviews", { image, productId, sortOrder: (last?.sortOrder ?? 0) + 1 });
  },
});
