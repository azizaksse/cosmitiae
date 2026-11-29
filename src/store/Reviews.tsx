import { useEffect, useRef, useState } from "react";
import { Icon } from "../lib/icons";
import { useStore } from "./StoreContext";

/** Customer before/after photos, as a slider. With `productId`: that product's photos plus the general ones. Hidden when there are none. */
export function Reviews({ productId }: { productId?: string }) {
  const { t, tx, data, product } = useStore();
  const [open, setOpen] = useState<{ img: string; caption: string } | null>(null);
  const [at, setAt] = useState(0);
  const [edge, setEdge] = useState({ start: true, end: false });
  const dlg = useRef<HTMLDialogElement>(null), strip = useRef<HTMLDivElement>(null);
  const list = (data.reviews || []).filter((r) => !productId || !r.p || r.p === productId);

  // Current slide and ends, read from the scroll position (negative in RTL).
  const sync = () => {
    const el = strip.current, first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return;
    const x = Math.abs(el.scrollLeft), max = el.scrollWidth - el.clientWidth;
    const end = x >= max - 4;
    setEdge({ start: x <= 4, end });
    setAt(end ? el.children.length - 1 : Math.round(x / (first.offsetWidth + 16)));
  };
  useEffect(() => {
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, [list.length]);
  const behavior = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth") as ScrollBehavior;
  const goTo = (i: number) => {
    const el = strip.current, first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return;
    const dir = getComputedStyle(el).direction === "rtl" ? -1 : 1;
    el.scrollTo({ left: dir * i * (first.offsetWidth + 16), behavior: behavior() });
  };
  // One full view per press.
  const step = (d: 1 | -1) => {
    const el = strip.current, first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return;
    const n = Math.max(1, Math.floor((el.clientWidth + 16) / (first.offsetWidth + 16)));
    const now = Math.round(Math.abs(el.scrollLeft) / (first.offsetWidth + 16));
    goTo(Math.max(0, Math.min(list.length - 1, now + d * n)));
  };

  if (!list.length) return null;
  const alt = (r: (typeof list)[number]) => r.caption || t.reviewsAlt + (r.p && product(r.p) ? " — " + tx(product(r.p)!.name) : "");
  const scrolls = !(edge.start && edge.end);

  return (
    <section className="sec reviews" id="reviews"><div className={productId ? undefined : "wrap"}>
      <div className="rvhead rv">
        <div><h2>{t.reviewsTitle}</h2><p className="sub">{t.reviewsSub}</p></div>
        {scrolls && (
          <div className="rvnav">
            <button type="button" aria-label={t.prev} disabled={edge.start} onClick={() => step(-1)}><Icon n="arrow" s={20} className="flip" /></button>
            <button type="button" aria-label={t.next} disabled={edge.end} onClick={() => step(1)}><Icon n="arrow" s={20} /></button>
          </div>
        )}
      </div>
      <div className="rvstrip" ref={strip} onScroll={sync} tabIndex={0} role="group" aria-label={t.reviewsTitle}>
        {list.map((r) => (
          <figure key={r.id}>
            <button type="button" aria-label={alt(r)} onClick={() => { setOpen({ img: r.img, caption: r.caption }); dlg.current?.showModal(); }}>
              <img src={r.img} alt={alt(r)} loading="lazy" decoding="async" draggable={false} />
            </button>
            {r.caption && <figcaption><bdi>{r.caption}</bdi></figcaption>}
          </figure>
        ))}
      </div>
      {scrolls && (
        <div className="rvdots">
          {list.map((r, i) => <button key={r.id} type="button" aria-label={`${i + 1} / ${list.length}`} aria-current={i === at} onClick={() => goTo(i)} />)}
        </div>
      )}
      <dialog ref={dlg} className="rvbox" aria-label={t.reviewsTitle} onClick={(e) => { if (e.target === e.currentTarget) dlg.current?.close(); }} onClose={() => setOpen(null)}>
        <button type="button" className="rvx" aria-label={t.close} onClick={() => dlg.current?.close()}><Icon n="x" s={22} /></button>
        {open && <img src={open.img} alt={open.caption || t.reviewsAlt} />}
        {open?.caption && <p><bdi>{open.caption}</bdi></p>}
      </dialog>
    </div></section>
  );
}
