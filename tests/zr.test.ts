import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { mapZr } from "../convex/lib/carriers/zr";
import { setup } from "./helpers";

/** Fake ZR Express API, shaped like docs.zrexpress.app (null fields left out, paged searches). */
function fakeZr() {
  const wil = (c: number) => "w-" + c, com = (c: number, n: string) => `c-${c}-${n}`;
  const CODES = Array.from({ length: 58 }, (_, i) => i + 1).filter((c) => ![33, 37, 50, 56].includes(c));
  const names: Record<number, string> = { 5: "Batna", 16: "Alger", 25: "Constantine", 31: "Oran" };
  const communes: [number, string][] = [[16, "Alger Centre"], [16, "Baraki"], [16, "Bab Ezzouar"], [25, "El Khroub"], [25, "Constantine"], [31, "Oran"], [5, "Barika"], [31, "Baraki Ouest"]];
  const territories: any[] = [
    ...CODES.map((c) => ({ id: wil(c), code: c, name: names[c] ?? "Wilaya " + c, level: "wilaya", delivery: { hasHomeDelivery: true, hasPickupPoint: true } })),
    ...communes.map(([c, n]) => ({ id: com(c, n), name: n, level: "commune", parentId: wil(c), delivery: { hasHomeDelivery: true, hasPickupPoint: false } })),
    { id: com(31, "Tafraoui"), name: "Tafraoui", level: "commune", parentId: wil(31), delivery: { hasHomeDelivery: false, hasPickupPoint: false } },
  ];
  const hubs: any[] = [
    { id: "hub-khroub", name: "Bureau Khroub", type: "stopdesk", address: { street: "Cité 1013", city: "Constantine", cityTerritoryId: wil(25), district: "El Khroub", districtTerritoryId: com(25, "El Khroub") } },
    ...CODES.filter((c) => c !== 2).map((c) => ({ id: "hub-" + c, name: "Hub " + c, type: "stopdesk", isPickupPoint: true, address: { cityTerritoryId: wil(c), district: "Chef-lieu " + c, districtTerritoryId: "d-" + c } })),
    { id: "sort", name: "Centre de tri", type: "sorting-center-hub", isPickupPoint: false, address: { cityTerritoryId: wil(2) } },
  ];
  const p = (h: number, d: number) => [{ deliveryType: "home", price: h }, { deliveryType: "pickup-point", price: d }, { deliveryType: "return", price: 200 }];
  const s = {
    down: false, broken: false, trackingAfter: 0, alger: 450,
    calls: [] as { method: string; path: string; body: any }[],
    count: (path: string) => s.calls.filter((c) => c.path === path).length,
  };
  const rates = () => [
    ...CODES.map((c) => ({ toTerritoryId: wil(c), toTerritoryCode: c, toTerritoryName: "x", toTerritoryLevel: "wilaya", deliveryPrices: c === 16 ? p(s.alger, 300) : c === 47 ? p(950, 0) : p(700, 400) })),
    { toTerritoryId: com(16, "Baraki"), toTerritoryName: "Baraki", toTerritoryLevel: "commune", deliveryPrices: p(350, 250) },
    { toTerritoryId: com(16, "Bab Ezzouar"), toTerritoryName: "Bab Ezzouar", toTerritoryLevel: "commune", deliveryPrices: p(s.alger, 300) },
    { toTerritoryId: com(25, "El Khroub"), toTerritoryName: "El Khroub", toTerritoryLevel: "commune", deliveryPrices: p(720, 380) },
  ];
  const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
  const page = (items: any[], b: any) => { const size = 20, n = b.pageNumber; return ok({ items: items.slice((n - 1) * size, n * size), pageNumber: n, totalPages: Math.ceil(items.length / size), hasNext: n * size < items.length }); };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
    const path = new URL(url).pathname.replace("/api/v1", ""), body = init?.body ? JSON.parse(init.body) : undefined;
    s.calls.push({ method: init.method, path, body });
    if (s.down) return new Response(JSON.stringify({ title: "Unavailable" }), { status: 503 });
    if (init.headers["X-Api-Key"] !== "k" || init.headers["X-Tenant"] !== "tn") return new Response("{}", { status: 401 });
    if (path === "/delivery-pricing/rates") return ok({ rates: s.broken ? [] : rates() });
    if (path === "/territories/search") { const k = String(body.keyword).toLowerCase(); return page(territories.filter((t) => !k || t.name.toLowerCase().includes(k)), body); }
    if (path === "/hubs/search") return page(hubs, body);
    if (path === "/customers/individual") return ok({ id: "cust1" });
    if (path === "/parcels" && init.method === "POST") return ok({ id: "par1" });
    if (path === "/parcels/par1") return ok({ id: "par1", ...(s.trackingAfter-- > 0 ? {} : { trackingNumber: "ZR-1" }), state: { name: "livre" } });
    return new Response("{}", { status: 404 });
  }));
  return s;
}
const ORDER = { name: "Amina B", phone: "0550123456", mode: "home" as const, lang: "ar" };
const place = (t: any, sf: any, o: any): Promise<any> => t.mutation(internal.orders.createFromStorefront, { input: { ...ORDER, items: [{ productId: sf.products[0].id, qty: 1 }], ...o } });
const quote = (t: any, wilayaCode: number, commune: string, mode: "home" | "desk") => t.query(api.shipping.quote, { wilayaCode, commune, mode, subtotal: 1000 });
const getRates = async (t: any): Promise<any[]> => (await (await t.fetch("/api/rates", { method: "GET" })).json()).rates;

beforeEach(() => { vi.stubEnv("ZR_API_KEY", "k"); vi.stubEnv("ZR_TENANT_ID", "tn"); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

test("live prices reach quotes, the storefront and orders", async () => {
  const zr = fakeZr(), { t, sf, token } = await setup();
  expect(await quote(t, 16, "Alger Centre", "home")).toBe(400); // zone default before the first sync
  const r = await t.action(api.rates.refreshNow, { token });
  expect(r.wilayas).toBe(54);
  expect(zr.count("/delivery-pricing/rates")).toBe(1);

  expect(await quote(t, 16, "Alger Centre", "home")).toBe(450);
  expect(await quote(t, 16, "BARAKI", "home")).toBe(350); // commune price
  expect(await quote(t, 16, "Baraki", "desk")).toBe(250);
  expect(await quote(t, 60, "Barika", "home")).toBe(700); // 2026 wilaya → parent
  expect(await quote(t, 33, "Illizi", "home")).toBe(null); // ZR doesn't go there
  expect(await quote(t, 47, "Ghardaïa", "desk")).toBe(null); // price 0 is "not priced", never free
  expect(await quote(t, 2, "Chlef", "desk")).toBe(null); // no pickup point in the wilaya
  expect(await quote(t, 31, "Tafraoui", "home")).toBe(null); // no home delivery in this commune
  expect(await quote(t, 31, "Tafraoui", "desk")).toBe(400);

  const rates = await getRates(t);
  expect(rates.find((x) => x.w === 16 && !x.c)).toEqual({ w: 16, c: null, h: 450, d: 300 });
  expect(rates.filter((x) => x.w === 16 && x.c).map((x) => x.c)).toEqual(["Baraki"]); // same-price communes aren't sent
  expect(await t.query(api.rates.status, { token })).toMatchObject({ configured: true, enabled: true, wilayas: 54, error: null, manual: 0 });
  expect((await t.query(api.catalog.storefront, {})).store.defaultCarrier).toBe("zr_express");

  const o = await place(t, sf, { wilayaCode: 16, commune: "Baraki", expectedShipping: 350 });
  expect(o).toMatchObject({ ok: true, shipping: 350, total: sf.products[0].price + 350 });
});

test("a price change at ZR shows up, and is never charged silently", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const zr = fakeZr(), { t, sf } = await setup();
  await getRates(t);
  expect(await quote(t, 16, "Alger Centre", "home")).toBe(450);
  zr.alger = 500;
  await getRates(t); // inside the freshness window: no new call
  expect(zr.count("/delivery-pricing/rates")).toBe(1);
  vi.setSystemTime(Date.now() + 121000);
  expect((await getRates(t)).find((x) => x.w === 16 && !x.c).h).toBe(500);

  const post = (b: any) => t.fetch("/api/order", { method: "POST", body: JSON.stringify({ ...ORDER, wilayaCode: 16, commune: "Alger Centre", items: [{ productId: sf.products[0].id, qty: 1 }], ...b }) });
  const stale = await post({ expectedShipping: 450 });
  expect(stale.status).toBe(422);
  expect(await stale.json()).toEqual({ ok: false, error: "price_changed", shipping: 500 });
  expect(((await (await post({ expectedShipping: 500 })).json()) as any).shipping).toBe(500);
  expect(((await (await post({ phone: "0661000000" })).json()) as any).shipping).toBe(500); // pages opened before the update
});

test("ZR down or broken: last good prices stay, error is logged once", async () => {
  const zr = fakeZr(), { t, token } = await setup();
  await t.action(api.rates.refreshNow, { token });
  zr.down = true;
  await expect(t.action(api.rates.refreshNow, { token })).rejects.toThrow();
  await t.action(internal.rates.refresh, { force: true });
  expect(await quote(t, 16, "Alger Centre", "home")).toBe(450);
  expect((await t.query(api.rates.status, { token })).error).toContain("Unavailable");
  const errs = (await t.query(api.dispatch.carrierList, { token })).logs.filter((l) => l.kind === "rates" && !l.ok);
  expect(errs.length).toBe(1);
  zr.down = false; zr.broken = true;
  await expect(t.action(api.rates.refreshNow, { token })).rejects.toThrow();
  expect(await quote(t, 16, "Alger Centre", "home")).toBe(450);
  zr.broken = false;
  await t.action(api.rates.refreshNow, { token });
  expect((await t.query(api.rates.status, { token })).error).toBe(null);
  // the storefront endpoint answers even when ZR never worked
  const fresh = await setup(); zr.down = true;
  expect((await fresh.t.fetch("/api/rates", { method: "GET" })).status).toBe(200);
});

test("manual prices win, live can be turned off, removing keys clears live prices", async () => {
  fakeZr();
  const { t, token } = await setup();
  await t.action(api.rates.refreshNow, { token });
  await t.mutation(api.shipping.setRate, { token, wilayaCode: 16, home: 999, desk: null });
  await t.mutation(api.shipping.setRate, { token, wilayaCode: 31, commune: "Oran", home: 100, desk: 90 });
  await t.mutation(api.shipping.setRate, { token, wilayaCode: 33, home: 1500, desk: null });
  expect(await quote(t, 16, "Baraki", "home")).toBe(999);
  expect(await quote(t, 31, "Oran", "home")).toBe(100);
  expect(await quote(t, 31, "Autre", "home")).toBe(700);
  expect(await quote(t, 33, "Illizi", "home")).toBe(1500);
  const rows = (await t.query(api.shipping.rates, { token })).rows;
  expect(rows.find((r) => r.code === 16)!.source).toBe("manual");
  expect(rows.find((r) => r.code === 25)!.source).toBe("live");
  await t.mutation(api.shipping.clearManual, { token });
  expect(await quote(t, 16, "Baraki", "home")).toBe(350);
  await t.mutation(api.settings.update, { token, patch: { liveRates: false } });
  expect(await quote(t, 16, "Baraki", "home")).toBe(400);
  await t.mutation(api.settings.update, { token, patch: { liveRates: true } });
  expect(await quote(t, 16, "Baraki", "home")).toBe(350);
  await t.mutation(api.carrierKeys.remove, { token, carrier: "zr_express" });
  expect(await quote(t, 16, "Baraki", "home")).toBe(400);
});

test("saving the keys in the admin loads the prices by itself", async () => {
  vi.unstubAllEnvs(); vi.useFakeTimers();
  fakeZr();
  const { t, token } = await setup();
  expect((await t.query(api.rates.status, { token })).configured).toBe(false);
  await t.mutation(api.carrierKeys.save, { token, carrier: "zr_express", keys: { ZR_API_KEY: "k", ZR_TENANT_ID: "tn" } });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await quote(t, 16, "Baraki", "home")).toBe(350);
});

test("only settings admins can refresh or clear prices", async () => {
  fakeZr();
  const { t } = await setup();
  const mid = await t.mutation(internal.auth.insertMember, { email: "c@x.dz", name: "C", role: "confirmer", passwordHash: "x" });
  await t.mutation(internal.auth.createSession, { memberId: mid, token: "ctok" });
  await expect(t.action(api.rates.refreshNow, { token: "ctok" })).rejects.toThrow();
  await expect(t.mutation(api.shipping.clearManual, { token: "ctok" })).rejects.toThrow();
});

test("pickup: priced by the chosen desk, shipped to its hub", async () => {
  const zr = fakeZr(), { t, sf, token } = await setup();
  await t.action(api.rates.refreshNow, { token });
  const desks = await t.query(api.shipping.stopDesks, { carrier: "zr_express", wilayaCode: 25 });
  expect(desks.map((d) => d.code).sort()).toEqual(["hub-25", "hub-khroub"]);
  const o = await place(t, sf, { wilayaCode: 25, commune: "Constantine", mode: "desk", stopDeskCode: "hub-khroub" });
  expect(o.shipping).toBe(380);
  // a desk of another wilaya can't be used to get its price
  expect((await place(t, sf, { wilayaCode: 16, commune: "Alger Centre", mode: "desk", stopDeskCode: "hub-khroub", phone: "0660000001" })).shipping).toBe(300);
  await t.mutation(api.orders.setStatus, { token, id: o.id, to: "confirmed" });
  const d: any = await t.action(api.dispatch.dispatch, { token, id: o.id, carrier: "zr_express" });
  expect(d).toMatchObject({ ok: true, tracking: "ZR-1" });
  const body = zr.calls.find((c) => c.path === "/parcels")!.body;
  expect(body).toMatchObject({ deliveryType: "pickup-point", hubId: "hub-khroub", amount: o.total, externalId: o.number, deliveryAddress: { cityTerritoryId: "w-25", districtTerritoryId: "c-25-El Khroub" } });
  await t.action(internal.dispatch.syncStatuses, {});
  expect(((await t.query(api.orders.get, { token, id: o.id })) as any).status).toBe("delivered");
});

test("home dispatch: right commune, late tracking number creates one parcel", async () => {
  const zr = fakeZr(), { t, sf, token } = await setup();
  zr.trackingAfter = 1;
  const o = await place(t, sf, { wilayaCode: 16, commune: "Baraki", address: "Cité 1" });
  await t.mutation(api.orders.setStatus, { token, id: o.id, to: "confirmed" });
  expect(await t.action(api.dispatch.dispatch, { token, id: o.id, carrier: "zr_express" })).toMatchObject({ ok: true, tracking: "ZR-1" });
  const parcels = zr.calls.filter((c) => c.path === "/parcels");
  expect(parcels.length).toBe(1);
  expect(parcels[0].body).toMatchObject({ deliveryType: "home", deliveryAddress: { cityTerritoryId: "w-16", districtTerritoryId: "c-16-Baraki", street: "Cité 1" }, customer: { phone: { number1: "+213550123456" } } });
});

test("status mapping", () => {
  expect(mapZr("livre")).toBe("delivered");
  expect(mapZr("Livré")).toBe("delivered");
  expect(mapZr("x", "x", true)).toBe("returned");
  expect(mapZr("sortie_en_livraison")).toBe("out_for_delivery");
});
