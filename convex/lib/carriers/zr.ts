/**
 * ZR Express (new platform, api.zrexpress.app). Flow follows the live-tested CodFlow adapter (Apache-2.0):
 * create customer → resolve territories → create parcel → read tracking number.
 * Env: ZR_API_KEY, ZR_TENANT_ID.
 */
import type { CarrierState } from "../status";
import { normKey, stripAccents } from "../util";
import { type Carrier, CarrierError, flattenErrors, http, type LiveRate, pool, type StopDesk, type TrackResult } from "./types";

type Territory = { id: string; code?: number; name: string; level: string; parentId?: string; delivery?: { hasHomeDelivery?: boolean; hasPickupPoint?: boolean } };

const BASE = "https://api.zrexpress.app/api/v1";

const MAP: [CarrierState, string[]][] = [
  ["delivered", ["livre", "livre au client", "encaisse", "recouvert"]],
  ["returned", ["retour_sous_traitant", "colis_recupere", "attente_recuperation_fournisseur", "reinjecte_dans_stock", "recupere_par_fournisseur", "remboursement_reinjecte"]],
  ["out_for_delivery", ["en_livraison", "sortie_en_livraison", "out for delivery"]],
  ["in_transit", ["commande_recue", "en_traitement", "appel_confirmation", "en_preparation", "commande_confirmee", "pret_a_expedier", "confirme_au_bureau", "confirme_chez_partenaire", "dispatch", "vers_wilaya", "in transit", "at hub"]],
];
export function mapZr(name: string, description?: string, isReturn?: boolean): CarrierState {
  if (isReturn) return "returned";
  for (const raw of [name, description]) {
    if (!raw) continue;
    const k = stripAccents(raw).toLowerCase().trim();
    for (const [state, keys] of MAP) if (keys.includes(k)) return state;
  }
  return name ? "in_transit" : "unknown";
}

function zrPhone(p: string) {
  const s = p.trim().replace(/\s+/g, "");
  if (s.startsWith("+")) return s;
  if (s.startsWith("00")) return "+" + s.slice(2);
  if (s.startsWith("0") && s.length === 10) return "+213" + s.slice(1);
  return "+" + s;
}

export function zrExpress(keys?: Record<string, string>): Carrier {
  const env = (k: string) => keys?.[k] || process.env[k] || "";
  const key = env("ZR_API_KEY");
  const tenant = env("ZR_TENANT_ID");
  const headers = { "X-Api-Key": key, "X-Tenant": tenant, "Content-Type": "application/json", Accept: "application/json" };
  const cityCache = new Map<number, string>();
  let hubCache: any[] | null = null;

  async function call(method: string, path: string, body?: unknown) {
    const r = await http(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (r.status < 200 || r.status >= 300) {
      const j = r.json;
      const msg = [j?.title, j?.detail, flattenErrors(j?.errors)].filter(Boolean).join(" — ") || j?.message || `ZR Express HTTP ${r.status}`;
      throw new CarrierError("ZR Express: " + msg);
    }
    if ((method === "GET" || method === "POST") && r.json === null && r.text) throw new CarrierError(`ZR Express HTTP ${r.status} — response is not valid JSON`);
    return r.json;
  }
  const search = (keyword: string, extra: Record<string, unknown> = {}) => call("POST", "/territories/search", { keyword, pageSize: 50, pageNumber: 1, ...extra });

  async function cityId(wilayaCode: number, wilayaName: string) {
    if (cityCache.has(wilayaCode)) return cityCache.get(wilayaCode)!;
    let items: any[] = (await search(stripAccents(wilayaName)))?.items ?? [];
    let hit = items.find((t) => Number(t.code) === wilayaCode && t.level === "wilaya");
    if (!hit) {
      items = (await search(String(wilayaCode), { pageSize: 200 }))?.items ?? [];
      hit = items.find((t) => Number(t.code) === wilayaCode && t.level === "wilaya");
    }
    if (!hit) throw new CarrierError(`ZR Express doesn't serve wilaya ${wilayaCode}`);
    cityCache.set(wilayaCode, hit.id);
    return hit.id as string;
  }
  /** Exact name in the wilaya first; a same-named commune of another wilaya only when it is the only one in the country. */
  async function district(city: string, commune: string): Promise<{ city: string; district: string }> {
    const key = normKey(commune);
    const items: Territory[] = ((await search(stripAccents(commune)))?.items ?? []).filter((t: any) => t.level === "commune");
    const here = items.filter((t) => t.parentId === city), named = items.filter((t) => normKey(t.name) === key);
    const hit = here.find((t) => normKey(t.name) === key) ?? (here.length === 1 ? here[0] : undefined) ?? (named.length === 1 ? named[0] : undefined);
    if (!hit) throw new CarrierError(`ZR Express: commune "${commune}" not found — check the spelling`);
    return { city: hit.parentId ?? city, district: hit.id };
  }
  /** Every page of a paged search. */
  async function all(path: string, body: Record<string, unknown>) {
    const out: any[] = [];
    for (let n = 1; n <= 40; n++) {
      const j = await call("POST", path, { ...body, pageSize: 1000, pageNumber: n });
      const items = j?.items ?? [];
      out.push(...items);
      if (!items.length || !(j?.hasNext ?? n < (j?.totalPages ?? 1))) break;
    }
    return out;
  }
  let territoryCache: Promise<Territory[]> | null = null;
  function territories() { return (territoryCache ??= all("/territories/search", { keyword: "" })); }
  async function wilayaCodes() {
    const m = new Map<string, number>();
    for (const t of await territories()) if (t.level === "wilaya" && t.code) m.set(t.id, Number(t.code));
    return m;
  }
  async function hubs() {
    if (hubCache) return hubCache;
    return (hubCache = await all("/hubs/search", { includeServices: false }));
  }

  return {
    code: "zr_express",
    label: "ZR Express",
    configured: !!(key && tenant),
    async test() {
      try { await search("Alger"); return { ok: true, message: "Connected" }; }
      catch (e: any) { return { ok: false, message: e.message }; }
    },
    async create(i) {
      const phone = { number1: zrPhone(i.phone), ...(i.phone2 ? { number2: zrPhone(i.phone2) } : {}) };
      const description = i.description.slice(0, 250); // API limit
      const cust = await call("POST", "/customers/individual", { name: i.name, phone });
      if (!cust?.id) throw new CarrierError("ZR Express: customer creation returned no ID");
      let city: string, districtId: string, hubId: string | undefined;
      if (i.stopDesk) {
        if (!i.stationCode) throw new CarrierError("ZR Express: choose a pickup point (hub) for this order.");
        const hub = (await hubs()).find((h) => h.id === i.stationCode || h.address?.districtTerritoryId === i.stationCode);
        if (!hub) throw new CarrierError("ZR Express: this pickup point no longer exists. Re-sync the stop desks.");
        city = hub.address?.cityTerritoryId; districtId = hub.address?.districtTerritoryId; hubId = hub.id;
        if (!city || !districtId) throw new CarrierError("ZR Express: pickup point has no address");
      } else {
        ({ city, district: districtId } = await district(await cityId(i.wilayaCode, i.wilayaName), i.commune));
      }
      const created = await call("POST", "/parcels", {
        customer: { customerId: cust.id, name: i.name, phone },
        deliveryAddress: { cityTerritoryId: city, districtTerritoryId: districtId, street: i.address || null },
        deliveryType: i.stopDesk ? "pickup-point" : "home",
        amount: i.amount,
        description,
        externalId: i.reference,
        orderedProducts: [{ productName: description, unitPrice: i.amount, quantity: 1, stockType: "none" }],
        ...(hubId ? { hubId } : {}),
      });
      if (!created?.id) throw new CarrierError("ZR Express: parcel creation returned no ID");
      // The parcel exists from here on: failing would make the team send it again and create a duplicate parcel.
      for (let n = 0; n < 5; n++) {
        if (n) await new Promise((r) => setTimeout(r, 800 * n));
        const parcel = await call("GET", "/parcels/" + created.id).catch(() => null);
        if (parcel?.trackingNumber) return { tracking: parcel.trackingNumber, parcelId: created.id };
      }
      throw new CarrierError(`ZR Express: the parcel was created (${created.id}) but has no tracking number yet. Check the ZR Express dashboard BEFORE sending this order again.`);
    },
    async track(items) {
      const out = new Map<string, TrackResult>();
      await pool(items, 5, async (it) => {
        const p = await call("GET", "/parcels/" + encodeURIComponent(it.parcelId || it.tracking));
        const name = p?.state?.name ?? "", desc = p?.state?.description ?? "";
        out.set(it.tracking, { state: mapZr(name, desc, p?.isReturn === true), raw: desc || name });
      });
      return out;
    },
    async getLabel(tracking) {
      const j = await call("POST", "/parcels/labels/individual/pdf", { trackingNumbers: [tracking], format: "a6" });
      const url = j?.parcelLabelFiles?.[0]?.fileUrl;
      if (!url) throw new CarrierError("ZR Express: label not available");
      return { url };
    },
    async cancel(tracking) {
      const r = await http(BASE + "/parcels/bulk/by-tracking-number", { method: "DELETE", headers, body: JSON.stringify({ trackingNumbers: [tracking] }) });
      const j = r.json;
      if (j?.successCount === 1) return;
      const msgs = (j?.failures ?? []).map((f: any) => f.errorMessage).join("; ");
      if (/not found|404/i.test(msgs) || r.status === 404) return;
      throw new CarrierError("ZR Express: " + (msgs || `cancel failed (HTTP ${r.status})`));
    },
    async stopDesks() {
      const wmap = await wilayaCodes();
      const out: StopDesk[] = [];
      for (const h of await hubs()) {
        if (!(h.isPickupPoint ?? h.type === "stopdesk")) continue; // the API leaves out null fields
        out.push({ code: h.id, name: h.name ?? h.id, wilayaCode: wmap.get(h.address?.cityTerritoryId) ?? null, commune: h.address?.district ?? undefined, address: h.address?.street ?? undefined });
      }
      return out;
    },
    async communes() {
      const wmap = await wilayaCodes();
      return (await territories()).flatMap((t) => {
        const w = t.level === "commune" && t.parentId ? wmap.get(t.parentId) : undefined;
        return w ? [{ wilayaCode: w, name: t.name }] : [];
      });
    },
    async rates() {
      const [answer, list] = await Promise.all([call("GET", "/delivery-pricing/rates"), territories()]);
      const wmap = await wilayaCodes(), byId = new Map(list.map((t) => [t.id, t]));
      // A missing or zero price means "not priced", never "free".
      const price = (r: any, type: string): number | null => {
        const p = Number((r.deliveryPrices ?? []).find((x: any) => x.deliveryType === type)?.price);
        return Number.isFinite(p) && p > 0 ? Math.round(p) : null;
      };
      const out = new Map<number, LiveRate>(), hasBase = new Set<number>();
      const at = (code: number) => { let r = out.get(code); if (!r) out.set(code, (r = { wilayaCode: code, home: null, desk: null, communes: [] })); return r; };
      const rates: any[] = answer?.rates ?? [];
      for (const r of rates) {
        if (r.toTerritoryLevel !== "wilaya") continue;
        const code = Number(r.toTerritoryCode) || wmap.get(r.toTerritoryId);
        if (!code) continue;
        Object.assign(at(code), { home: price(r, "home"), desk: price(r, "pickup-point") });
        hasBase.add(code);
      }
      for (const r of rates) {
        if (r.toTerritoryLevel !== "commune") continue;
        const t = byId.get(r.toTerritoryId), code = t?.parentId ? wmap.get(t.parentId) : undefined;
        if (!code) continue;
        const w = at(code); // a price the commune doesn't set is the wilaya's
        w.communes.push({ name: r.toTerritoryName ?? t!.name, home: price(r, "home") ?? w.home, desk: price(r, "pickup-point") ?? w.desk });
      }
      // Wilaya without its own line: show its most common commune price until the commune is known.
      const common = (xs: (number | null)[]) => {
        const n = new Map<number, number>();
        for (const x of xs) if (x !== null) n.set(x, (n.get(x) ?? 0) + 1);
        return [...n].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null;
      };
      for (const w of out.values()) if (!hasBase.has(w.wilayaCode)) { w.home = common(w.communes.map((c) => c.home)); w.desk = common(w.communes.map((c) => c.desk)); }
      // Communes ZR doesn't deliver to at home (only when the account really fills in this flag).
      if (list.some((t) => t.level === "commune" && t.delivery?.hasHomeDelivery === true)) for (const t of list) {
        if (t.level !== "commune" || t.delivery?.hasHomeDelivery !== false || !t.parentId) continue;
        const w = out.get(wmap.get(t.parentId) ?? -1);
        if (!w) continue;
        const c = w.communes.find((x) => normKey(x.name) === normKey(t.name));
        if (c) c.home = null; else w.communes.push({ name: t.name, home: null, desk: w.desk });
      }
      return [...out.values()].sort((a, b) => a.wilayaCode - b.wilayaCode);
    },
  };
}
