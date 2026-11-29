import boxImg from "../assets/brand-box.webp";
import soapsImg from "../assets/brand-soaps.webp";
import { Sparkle } from "../lib/icons";
import { SIGNATURE, SIGNATURE_BOX } from "./signature";
import { useStore } from "./StoreContext";

/** Brand moment under the reviews: two product photos and the handwritten signature. */
export function BrandStory({ bare }: { bare?: boolean }) {
  const { t } = useStore();
  return (
    <section className="sec" aria-label={t.brandTitle}><div className={bare ? undefined : "wrap"}>
      <div className="story rv">
        <div className="pics">
          <img className="p1" src={soapsImg} alt={t.brandAlt1} width={864} height={1080} loading="lazy" decoding="async" />
          <img className="p2" src={boxImg} alt={t.brandAlt2} width={990} height={1080} loading="lazy" decoding="async" />
          <Sparkle l="4%" t="6%" s={22} c="#E3C878" /><Sparkle l="90%" t="20%" s={16} c="#E3C878" cls="t2" />
        </div>
        <div className="txt">
          <span className="kick">{t.brandKicker}</span>
          <h2>{t.brandTitle}</h2>
          <p>{t.brandText}</p>
          <div className="sig" dir="ltr">
            <svg viewBox={SIGNATURE_BOX} role="img" aria-label="Melanias">
              {SIGNATURE.map((d, i) => <path key={i} d={d} pathLength={1} style={{ ["--i" as string]: i }} />)}
            </svg>
            <svg className="swash" viewBox="0 0 300 24" aria-hidden="true"><path d="M4 16C70 2 150 22 220 10c26-4 48-5 76 2" pathLength={1} style={{ ["--i" as string]: SIGNATURE.length }} /></svg>
          </div>
        </div>
      </div>
    </div></section>
  );
}
