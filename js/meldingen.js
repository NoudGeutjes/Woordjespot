/* Woordjespot – App installeren en meldingen op de telefoon (v56).
 * Hoort bij app.js: alle bestanden in js/ en app.js delen dezelfde namen (gewone scripts, geen build-stap).
 * Volgorde staat in index.html (na lijstopslag.js, vóór acties.js).
 *
 * Installeren: Android/Chrome geeft een installeerprompt (beforeinstallprompt) → knop "Installeer de app".
 * iPhone/iPad kent geen prompt → uitleg (deelknop → Zet op beginscherm). Staat de app al op het beginscherm
 * (display-mode standalone), dan verdwijnt de uitnodiging.
 *
 * Meldingen (Web Push): per toestel aan te zetten. Ouders: doel gehaald, kind klaar met oefenen, herinnering.
 * Kindertelefoons: nieuwe woordenlijst, herinnering. Voorkeuren op de server (push_save / push_mine / push_remove),
 * versturen via de database en de Edge Function `meldingen` (zie supabase/schema.sql). Op een iPhone kan het
 * alleen als de app op het beginscherm staat (iOS 16.4 of nieuwer).
 * De kaarten werken zichzelf bij zonder render(), zodat ingevulde velden elders op het scherm blijven staan. */
"use strict";

/* ---------- installeren ---------- */
const INST = { prompt: null };
const UA = navigator.userAgent || "";
const IS_IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const IS_ANDROID = /Android/i.test(UA);
const IOS_OTHER_BROWSER = IS_IOS && /CriOS|FxiOS|EdgiOS|OPiOS/.test(UA);
const isStandalone = () => { try { return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; } catch { return false; } };
const INSTALL_HIDE = "wp-inst-hide";
addEventListener("beforeinstallprompt", e => { e.preventDefault(); INST.prompt = e; refreshAppCards(); });
addEventListener("appinstalled", () => { INST.prompt = null; lsSet(INSTALL_HIDE, Date.now()); refreshAppCards(); toast("Woordjespot staat nu als app op je beginscherm."); });

function installStepsHtml() {
  if (IS_IOS) return `<ol class="app-steps small"><li>Tik op de <b>deelknop</b> <span class="share-ico" aria-label="deelknop">⬆︎</span> (onderaan of bovenaan het scherm).</li><li>Kies <b>Zet op beginscherm</b> (scroll zo nodig omlaag).</li><li>Tik op <b>Voeg toe</b>.</li></ol>${IOS_OTHER_BROWSER ? `<p class="small muted">Zie je "Zet op beginscherm" niet? Open woordjespot.nl dan in <b>Safari</b>.</p>` : ""}`;
  if (IS_ANDROID) return `<p class="small">Open het menu <b>⋮</b> van je browser en kies <b>App installeren</b> of <b>Toevoegen aan startscherm</b>.</p>`;
  return `<p class="small muted">Op een computer: in Chrome of Edge staat rechts in de adresbalk een knopje om de app te installeren.</p>`;
}
// Volledige uitleg (Instellingen en de kaart op het startscherm van een kindertelefoon)
function installHtml() {
  if (isStandalone()) return `<p class="small app-ok">✓ Woordjespot staat als app op dit apparaat.</p>`;
  return `<p class="small muted">Zet Woordjespot op je beginscherm. Dan open je hem met één tik, zonder adresbalk${IS_IOS ? ", en kun je op een iPhone meldingen krijgen" : ""}.</p>
    ${INST.prompt ? `<button class="btn-primary btn-block" data-pact="install">📲 Installeer de app</button>` : installStepsHtml()}`;
}
// Uitnodiging bovenaan het startscherm: alleen op een telefoon of als de browser het aanbiedt, en weg te klikken (30 dagen)
function installBannerHtml() {
  if (isStandalone() || !(INST.prompt || IS_IOS || IS_ANDROID)) return "";
  const hid = +lsGet(INSTALL_HIDE) || 0;
  if (hid && Date.now() - hid < 30 * 864e5) return "";
  return `<div class="card stack app-banner" id="app-banner"><div class="row between"><h3>📲 Woordjespot als app</h3><button class="btn-ghost btn-sm" data-pact="install-hide" aria-label="Niet nu">Niet nu</button></div>${installHtml()}</div>`;
}

/* ---------- meldingen ---------- */
const PUSH = { loaded: false, loading: false, endpoint: null, prefs: null, busy: false, msg: "" };
const PUSH_LS = "wp-push";   // laatst gekozen voorkeuren op dit toestel (om na een verloren abonnement te herstellen)
const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const PUSH_KINDS = () => isParent()
  ? [["goal", "Een kind haalt het puntendoel of de samen-pot is vol"], ["done", "Een kind is klaar met oefenen (met de score)"], ["remind", "Herinnering als er die dag nog niet geoefend is"]]
  : [["list", "Er staat een nieuwe woordenlijst klaar"], ["remind", "Herinnering om te oefenen als ik die dag nog niet geoefend heb"]];
const pushOn = p => !!p && ["goal", "done", "list", "remind"].some(k => p[k]);
const b64ToBytes = s => { const b = atob((s + "=".repeat((4 - s.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, c => c.charCodeAt(0)); };
const bytesToB64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function swReg() {
  const r = await Promise.race([navigator.serviceWorker.ready, sleep(8000).then(() => null)]);
  if (!r) throw new Error("De app is nog niet helemaal geladen. Probeer het zo nog eens.");
  return r;
}
async function pushLoad() {
  if (PUSH.loading || !pushSupported() || !S.member) return;
  PUSH.loading = true;
  try {
    const sub = await (await swReg()).pushManager.getSubscription();
    PUSH.endpoint = sub?.endpoint || null;
    PUSH.prefs = null;
    if (sub && Notification.permission === "granted") {
      const r = await sb.rpc("push_mine", { p_endpoint: sub.endpoint });
      if (!r.error) PUSH.prefs = r.data;
      // abonnement bestaat nog op de telefoon, maar niet (meer) op de server: met de laatste keuzes opnieuw aanmelden
      const last = lsGet(PUSH_LS);
      if (!r.error && !r.data && pushOn(last)) PUSH.prefs = await pushStore(sub, last).catch(() => null);
    }
  } catch { /* stil: de kaart toont dan alles uit */ }
  PUSH.loaded = true; PUSH.loading = false;
  refreshAppCards();
}
async function pushKey() {
  const r = await sb.rpc("push_public_key");
  if (!r.error && r.data) return r.data;
  const f = await sb.functions.invoke("meldingen", { body: { action: "init" } });
  if (f.error || !f.data?.publicKey) throw new Error("Meldingen zijn nog niet klaargezet op de server.");
  return f.data.publicKey;
}
// Aanmelden bij de meldingendienst van de browser (Chrome: Google, Edge: Microsoft, Firefox: Mozilla, Safari: Apple).
// Hangt er nog een oud abonnement met een andere sleutel, dan dat eerst opruimen en één keer opnieuw proberen.
async function pushSubscribe(reg) {
  const opts = { userVisibleOnly: true, applicationServerKey: b64ToBytes(await pushKey()) };
  try { return await reg.pushManager.subscribe(opts); }
  catch (e) {
    if (e?.name !== "InvalidStateError") throw e;
    const old = await reg.pushManager.getSubscription();
    if (old) await old.unsubscribe().catch(() => {});
    return await reg.pushManager.subscribe(opts);
  }
}
// Foutmeldingen van de browser (Engels en technisch) vertalen naar iets waar een ouder of kind wat mee kan
function pushErrMsg(e) {
  const m = String(e?.message || e || "");
  if (e?.name === "AbortError" || /push service/i.test(m)) {
    if (navigator.brave) return "Brave blokkeert meldingen. Zet in Brave bij Instellingen → Privacy en beveiliging \"Google-services gebruiken voor pushberichten\" aan, herstart Brave en probeer het opnieuw. Of gebruik Chrome of Edge.";
    if (/Edg\//.test(UA)) return "Edge kon zich niet aanmelden bij de meldingendienst van Windows. Kijk in Windows bij Instellingen → Systeem → Meldingen of meldingen aan staan (ook voor Microsoft Edge), zet een VPN of adblocker even uit en probeer het opnieuw. Lukt het niet, probeer het dan in Chrome of op een telefoon.";
    return "Je browser kon zich niet aanmelden bij zijn meldingendienst. Dat komt meestal door een adblocker, VPN, firewall of schoolnetwerk dat dit blokkeert, of door een browser zonder meldingendienst (zoals Brave of Opera). Probeer het op een ander netwerk of in Chrome of Edge.";
  }
  if (e?.name === "NotAllowedError") return "Meldingen zijn geblokkeerd voor Woordjespot. Zet ze aan via het slotje naast het adres (of in de instellingen van je telefoon).";
  if (e?.name === "InvalidAccessError") return "De meldingensleutel van de server klopt niet. Neem contact op met Woordjespot.";
  return errMsg(e);
}
async function pushStore(sub, prefs) {
  const j = sub.toJSON ? sub.toJSON() : {};
  const p256dh = j.keys?.p256dh || bytesToB64(sub.getKey("p256dh")), auth = j.keys?.auth || bytesToB64(sub.getKey("auth"));
  return must(await sb.rpc("push_save", { p_endpoint: sub.endpoint, p_p256dh: p256dh, p_auth: auth, p_prefs: prefs }));
}
function pushReadForm() {
  const c = document.getElementById("push-card"); if (!c) return null;
  const p = { hour: +(c.querySelector("#push-hour")?.value || PUSH.prefs?.hour || 18) };
  for (const [k] of PUSH_KINDS()) p[k] = !!c.querySelector(`[data-push="${k}"]`)?.checked;
  const boxes = [...c.querySelectorAll("[data-push-kid]")];
  p.kids = boxes.length && boxes.some(b => !b.checked) ? boxes.filter(b => b.checked).map(b => b.dataset.pushKid) : [];
  return p;
}
async function pushApply() {
  const want = pushReadForm(); if (!want || PUSH.busy) return;
  if (document.querySelector("#push-card [data-push-kid]") && !document.querySelector("#push-card [data-push-kid]:checked")) {
    PUSH.msg = "Kies minstens één kind."; refreshAppCards(); return;
  }
  // toestemming vragen moet meteen na de tik (iPhone), dus vóór alle andere wachttijd
  const perm = pushOn(want) && Notification.permission === "default" ? Notification.requestPermission() : null;
  PUSH.busy = true; PUSH.msg = ""; refreshAppCards();
  try {
    if (perm && await perm !== "granted") throw new Error("Zonder toestemming kan Woordjespot geen meldingen sturen.");
    if (pushOn(want) && Notification.permission !== "granted") throw new Error("Meldingen zijn geblokkeerd voor Woordjespot.");
    const reg = await swReg();
    let sub = await reg.pushManager.getSubscription();
    if (pushOn(want)) {
      if (!sub) sub = await pushSubscribe(reg);
      PUSH.prefs = await pushStore(sub, want); PUSH.endpoint = sub.endpoint;
      lsSet(PUSH_LS, PUSH.prefs);
      PUSH.msg = "Opgeslagen.";
    } else {
      if (sub) { await sb.rpc("push_remove", { p_endpoint: sub.endpoint }); await sub.unsubscribe().catch(() => {}); }
      PUSH.prefs = null; PUSH.endpoint = null; lsSet(PUSH_LS, null);
      PUSH.msg = "Meldingen staan uit op dit toestel.";
    }
  } catch (e) { PUSH.msg = pushErrMsg(e); }
  PUSH.busy = false; refreshAppCards();
}
async function pushTest() {
  if (!PUSH.endpoint || PUSH.busy) return;
  PUSH.busy = true; refreshAppCards();
  try { must(await sb.rpc("push_test", { p_endpoint: PUSH.endpoint })); PUSH.msg = "Testmelding verstuurd. Hij komt binnen een paar seconden binnen."; }
  catch (e) { PUSH.msg = errMsg(e); }
  PUSH.busy = false; refreshAppCards();
}
// Bij uitloggen of afmelden: dit toestel krijgt geen meldingen meer voor dit gezin
async function pushForget() {
  lsSet(PUSH_LS, null);
  if (!pushSupported()) return;
  try {
    const reg = await Promise.race([navigator.serviceWorker.getRegistration(), sleep(2000)]);
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) { await sb.rpc("push_remove", { p_endpoint: sub.endpoint }); await sub.unsubscribe(); }
  } catch {}
  Object.assign(PUSH, { loaded: false, endpoint: null, prefs: null, msg: "" });
}
// Kind klaar met een ronde: de ouders een melding (de server bepaalt of en naar wie)
function pushDone(P) {
  if (!P || !S.kidId || !P.n) return;
  sb.rpc("practice_done", { p_kid: S.kidId, p_n: P.n, p_good: P.firstGood || 0, p_pts: P.pts || 0, p_mode: P.mode, p_lang: P.lang }).then(() => {}, () => {});
}

function pushHtml() {
  if (!pushSupported()) {
    if (IS_IOS && !isStandalone()) return `<p class="small">Op een iPhone of iPad kan dit pas als Woordjespot <b>op je beginscherm</b> staat. Open de app daarna vanaf het beginscherm en zet hier de meldingen aan.</p>`;
    if (IS_IOS) return `<p class="small">Werk je iPhone of iPad bij naar iOS 16.4 of nieuwer, dan kun je hier meldingen aanzetten.</p>`;
    return `<p class="small muted">Deze browser kan geen meldingen tonen. Gebruik Chrome, Edge of Firefox, of op een iPhone de app op het beginscherm.</p>`;
  }
  if (Notification.permission === "denied") return `${PUSH.msg ? `<p class="small" role="status">${esc(PUSH.msg)}</p>` : ""}<p class="small">Meldingen zijn <b>geblokkeerd</b> voor Woordjespot. Zet ze aan in de instellingen van je telefoon${IS_IOS ? " (Instellingen → Meldingen → Woordjespot)" : " of van je browser (slotje of ⋮ → Site-instellingen → Meldingen)"} en kom dan hier terug.</p>`;
  if (!PUSH.loaded) { setTimeout(pushLoad, 0); return `<p class="small muted">Even kijken wat er aan staat…</p>`; }
  const p = PUSH.prefs || {}, dis = PUSH.busy ? "disabled" : "", sel = new Set(p.kids || []);
  const hours = [15, 16, 17, 18, 19, 20];
  return `<div class="stack-sm">${PUSH_KINDS().map(([k, t]) => `<label class="switch"><input type="checkbox" data-push="${k}" ${p[k] ? "checked" : ""} ${dis}> ${esc(t)}</label>`).join("")}</div>
    ${p.remind ? `<div class="field"><label class="label" for="push-hour">Herinnering om</label><select id="push-hour" data-push-sel ${dis}>${hours.map(h => `<option value="${h}" ${(p.hour || 18) === h ? "selected" : ""}>${h}.00 uur</option>`).join("")}</select></div>` : ""}
    ${pushOn(p) && S.kids.length > 1 ? `<div class="field"><span class="label">Over welke kinderen?</span><div class="langchecks">${S.kids.map(k => `<label><input type="checkbox" data-push-kid="${k.id}" ${!sel.size || sel.has(k.id) ? "checked" : ""} ${dis}> ${esc(k.name)}</label>`).join("")}</div></div>` : ""}
    ${pushOn(p) ? `<button class="btn-sm btn-ghost" data-pact="push-test" ${dis}>Stuur een testmelding</button>` : ""}
    ${PUSH.msg ? `<p class="small" role="status">${esc(PUSH.msg)}</p>` : ""}
    <p class="small muted">Dit geldt alleen voor ${isParent() ? "deze telefoon" : "deze telefoon of tablet"}.${IS_IOS ? "" : " Zet het op elk toestel apart aan."}</p>`;
}
// Kaart voor Beheer → Instellingen (ouders) en onderaan het startscherm (kindertelefoon)
function appCardHtml() {
  return `<div class="card stack app-card" id="app-card"><h3>📲 App en meldingen</h3>
    <div id="app-install">${installHtml()}</div>
    <h4>Meldingen op ${isParent() ? "deze telefoon" : "dit toestel"}</h4>
    <div id="push-card">${pushHtml()}</div></div>`;
}
// Kaarten bijwerken zonder het hele scherm opnieuw te tekenen
function refreshAppCards() {
  if (typeof S === "undefined") return;
  const b = document.getElementById("app-banner");
  if (b) { const h = installBannerHtml(); if (h) b.outerHTML = h; else b.remove(); }
  const i = document.getElementById("app-install"); if (i) i.innerHTML = installHtml();
  const c = document.getElementById("push-card"); if (c) c.innerHTML = pushHtml();
  if (!b && INST.prompt && S.view === "home" && !S.modal && !S.tour && installBannerHtml()) render();
}

$app.addEventListener("click", async e => {
  const el = e.target.closest("[data-pact]"); if (!el) return;
  const a = el.dataset.pact;
  if (a === "install" && INST.prompt) {
    const pr = INST.prompt; INST.prompt = null;
    pr.prompt();
    await pr.userChoice.catch(() => null);   // een prompt werkt maar één keer; de browser biedt later vanzelf een nieuwe aan
    refreshAppCards();
  } else if (a === "install-hide") { lsSet(INSTALL_HIDE, Date.now()); refreshAppCards(); }
  else if (a === "push-test") pushTest();
});
$app.addEventListener("change", e => {
  if (e.target.closest("#push-card") && e.target.matches("[data-push], [data-push-kid], [data-push-sel]")) pushApply();
});
// open/dicht van "App en meldingen" op het startscherm onthouden (het scherm wordt elke minuut ververst)
$app.addEventListener("toggle", e => { if (e.target.classList?.contains("app-details")) S.appOpen = e.target.open; }, true);
