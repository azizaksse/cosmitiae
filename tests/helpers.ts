/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";

const modules = import.meta.glob("../convex/**/*.ts");

export async function setup() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.maintenance.seed, {});
  // owner (bypass node scrypt action: insert directly + session)
  const memberId = await t.mutation(internal.auth.insertMember, { email: "o@x.dz", name: "Owner", role: "owner", passwordHash: "x" });
  await t.mutation(internal.auth.createSession, { memberId, token: "tok" });
  for (let i = 1; i <= 8; i++) {
    const n = "Produit " + i;
    await t.mutation(api.catalog.saveProduct, { token: "tok", data: { slug: "produit-" + i, name: { ar: n, fr: n }, price: 1000 + i * 100, images: [], active: true, trackStock: false, lowAt: 3, sortOrder: i } });
  }
  const sf = await t.query(api.catalog.storefront, {});
  return { t, sf, token: "tok" };
}
