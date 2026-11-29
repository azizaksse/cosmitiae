import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./App";
import { captureSource } from "./store/pixels";
import "./styles/styles.css";

/* Slow network / low-end phone: turn off decorative animations (see .lite in styles.css). */
const conn: any = (navigator as any).connection || {};
if (conn.saveData || /(^|-)2g|3g/.test(conn.effectiveType || "") || ((navigator as any).deviceMemory && (navigator as any).deviceMemory <= 2)) document.documentElement.classList.add("lite");
if ("serviceWorker" in navigator && import.meta.env.PROD && location.protocol === "https:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").then((reg) => {
      reg.addEventListener("updatefound", () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener("statechange", () => {
          if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
            newWorker.postMessage({ type: "SKIP_WAITING" });
          }
        });
      });
      if (reg.waiting) {
        reg.waiting.postMessage({ type: "SKIP_WAITING" });
      }
      // Tabs left open (common on phones) pick up a new deploy when the user comes back.
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    }).catch(() => {});
  });

  // A new deploy took over. Never reload in front of the shopper: first visits have nothing to update, and a reload
  // would wipe a half-filled order form. Reload only while the tab is in the background and nothing was typed
  // (the next page load is the new version anyway).
  let hadController = !!navigator.serviceWorker.controller, stale = false, touched = false;
  const reloadIfSafe = () => { if (stale && !touched && document.hidden) { stale = false; window.location.reload(); } };
  ["input", "change"].forEach((ev) => document.addEventListener(ev, () => { touched = true; }, true));
  document.addEventListener("visibilitychange", reloadIfSafe);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) { hadController = true; return; }
    stale = true; reloadIfSafe();
  });
}
try { if ("scrollRestoration" in history) history.scrollRestoration = "manual"; } catch { /* ignore */ }
captureSource();
try { sessionStorage.removeItem("melanias_retry"); } catch { /* ignore */ } // the app script arrived

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
