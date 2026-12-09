/* Woordjespot – woordjes oefenen met punten en prijzen
 * Gegevens: Supabase (zie supabase/schema.sql). Geen build-stap: gewone JavaScript.
 * De code staat verdeeld over js/basis.js, js/uitleg.js, js/schermen.js, js/oefenen.js, js/beheer.js en js/acties.js;
 * dit bestand komt als laatste en start de app. Alles deelt dezelfde namen (gewone scripts, geen modules).
 * Let op: dit bestand moet app.js blijven heten (checkVersion leest app.js?v= uit index.html). */
"use strict";

/* ---------- nieuwe versie: vanzelf herladen ----------
   Een app die op de achtergrond open blijft staan (vooral op het beginscherm van een iPhone) houdt anders de oude versie
   tot hij helemaal wordt afgesloten. Elke 5 minuten kijkt de app in index.html welk versienummer er online staat.
   Is er een nieuwere, dan herlaadt hij op een veilig moment: als de app weer geopend wordt, of op het startscherm,
   nooit tijdens het oefenen, in Beheer of met punten die nog verstuurd moeten worden. */
const MY_V = +((document.currentScript?.src || "").match(/[?&]v=(\d+)/)?.[1] || 0);
let lastVCheck = Date.now(), newV = false;
async function checkVersion(reopened) {
  if (!MY_V) return;
  if (!newV && (reopened || Date.now() - lastVCheck > 5 * 60000)) {
    lastVCheck = Date.now();
    try {
      const t = await (await fetch("index.html", { cache: "no-store" })).text();
      const v = +(t.match(/app\.js\?v=(\d+)/)?.[1] || 0);
      // hooguit één keer herladen per versie, zodat het nooit blijft herladen
      newV = v > MY_V && sessionStorage.getItem("wp-reloaded") !== String(v) && v;
    } catch { /* offline: later opnieuw */ }
  }
  if (!newV || S.modal || S.tour || S.busy) return;
  if (Object.entries(pend).some(([id, q]) => q?.n && isOpen(id)) || Object.values(saving).some(Boolean)) return;
  const safe = reopened ? ["welcome", "home", "kid", "disabled", "error"] : ["welcome", "home", "disabled", "error"];
  if (safe.includes(S.view)) { try { sessionStorage.setItem("wp-reloaded", String(newV)); } catch {} location.reload(); }
}


document.addEventListener("keydown", e => {
  if (e.key === "Enter" && S.view === "practice" && S.practice?.state === "answered" && document.activeElement?.dataset?.act !== "next") { e.preventDefault(); next(); }
  if (S.tour) {
    if (e.key === "Escape") closeTour();
    else if (e.key === "ArrowRight" && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || "")) tourMove(1);
    else if (e.key === "ArrowLeft" && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || "")) tourMove(-1);
    return;
  }
  if (e.key === "Escape" && S.modal) { S.modal = null; render(); }
});
let tourX = null;
$app.addEventListener("touchstart", e => { tourX = S.tour && e.target.closest(".tour") ? e.touches[0].clientX : null; }, { passive: true });
$app.addEventListener("touchend", e => { if (tourX === null || !S.tour) return; const dx = e.changedTouches[0].clientX - tourX; tourX = null; if (Math.abs(dx) > 60) tourMove(dx < 0 ? 1 : -1); }, { passive: true });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { refresh(); checkVersion(true); } });
setInterval(() => { if (document.visibilityState === "visible" && liveViews.has(S.view) && !S.modal) refresh(); checkVersion(false); }, 60000);

sb.auth.onAuthStateChange((event, session) => {
  S.session = session;
  if (event === "PASSWORD_RECOVERY") { S.recovery = true; S.view = "auth"; S.authMode = "newpass"; S.authMsg = "Kies een nieuw wachtwoord."; render(); }
});

if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));

// v61: de app stond al open (bijv. Android opent de link van de scanner in de geïnstalleerde app): alleen het #-deel verandert
addEventListener("hashchange", () => {
  if (!/^#import=/.test(location.hash)) return;
  readHash();
  if (S.member && isParent() && S.view !== "practice") { const imp = takeImport(); if (imp) routeImport(imp); }
});
readHash();
render();
route();
