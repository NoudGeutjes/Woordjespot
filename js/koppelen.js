/* Woordjespot – Inloggen en koppelen (sinds v64).
 * Ouders loggen in met een code per mail (geen wachtwoord nodig; met wachtwoord kan nog steeds).
 * Telefoons van kinderen worden gekoppeld door de ouder: QR-code of 6 cijfers (10 minuten geldig, één keer),
 * of een koppellink om te sturen (24 uur geldig, één keer, daarna toestaan door de ouder). De gezinscode is vervallen.
 * Database: pair_new, pair_check, pair_drop, pair_waiting, pair_claim, pair_status, pair_cancel, pair_decide (supabase/schema.sql).
 * Hoort bij app.js: alle bestanden in js/ en app.js delen dezelfde namen (gewone scripts, geen build-stap).
 * Volgorde staat in index.html. */
"use strict";

/* ---------- ouders: inloggen met een code per mail ---------- */
const OTP_KEY = "wp-otp";   // { email, at }: de code is een uur geldig; zo overleeft hij wisselen naar de mail-app
function otpPending() { const o = lsGet(OTP_KEY); return o?.email && Date.now() - (o.at || 0) < 3600e3 ? o : null; }
function otpErr(e) {
  const m = String(e?.message || e || "");
  if (/expired|invalid|not found/i.test(m) && /token|otp|code/i.test(m)) return "Deze code klopt niet of is verlopen. Vraag een nieuwe code aan.";
  const s = m.match(/after (\d+) seconds?/i); if (s) return `Wacht nog ${s[1]} seconden, dan kun je een nieuwe code vragen.`;
  if (/rate limit|too many/i.test(m)) return "Er zijn net te veel mails verstuurd. Probeer het over een kwartiertje opnieuw.";
  if (/email/i.test(m) && /invalid|valid/i.test(m)) return "Dit e-mailadres klopt niet.";
  return errMsg(e);
}
async function otpSend(email) {
  email = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Vul een geldig e-mailadres in.");
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: SITE } });
  if (error) throw error;
  lsSet(OTP_KEY, { email, at: Date.now() });
}
async function otpVerify(token) {
  const o = otpPending(); if (!o) throw new Error("Vraag eerst een code aan.");
  token = String(token || "").replace(/\D/g, "");
  if (token.length < 6) throw new Error("Vul de code uit de mail in.");
  let r = await sb.auth.verifyOtp({ email: o.email, token, type: "email" });
  if (r.error) { const r2 = await sb.auth.verifyOtp({ email: o.email, token, type: "signup" }); if (!r2.error) r = r2; }   // nieuw account (bevestigingsmail)
  if (r.error) throw r.error;
  lsSet(OTP_KEY, null);
}
function viewAuthCode() {
  const o = otpPending(), dis = S.busy ? "disabled" : "";
  return visualTopBar("Inloggen als ouder", "welcome") + `<form class="card access-form stack-lg" data-form="otp" autocomplete="on">
    ${!o ? `<p>Vul je e-mailadres in. Je krijgt een mail met een code om in te loggen. Nog geen account? Dan maak je er zo een.</p>
      <div class="field"><label class="label" for="email">E-mailadres</label><input id="email" type="email" autocomplete="email" inputmode="email" required value="${esc(S.otpLast || "")}"></div>
      ${S.authMsg ? `<p class="err" role="alert">${esc(S.authMsg)}</p>` : ""}
      <button class="btn-primary btn-block" type="submit" ${dis}>${S.busy ? "Even geduld…" : "Stuur mij een code"}</button>`
    : `<p>We hebben een code gestuurd naar <b>${esc(o.email)}</b>. Vul hem hier in, of tik op de knop in de mail.</p>
      <div class="field"><label class="label" for="otp">Code uit de mail</label><input id="otp" class="pin code-in" inputmode="numeric" autocomplete="one-time-code" maxlength="12" placeholder="123456" required></div>
      ${S.authMsg ? `<p class="err" role="alert">${esc(S.authMsg)}</p>` : ""}
      <button class="btn-primary btn-block" type="submit" ${dis}>${S.busy ? "Even geduld…" : "Inloggen"}</button>
      <p class="small muted">Geen mail gekregen? Kijk ook bij ongewenste mail. De code is een uur geldig.</p>
      <div class="row between"><button type="button" class="linkbtn" data-act="otp-again" ${dis}>Stuur een nieuwe code</button><button type="button" class="linkbtn" data-act="otp-other">Ander e-mailadres</button></div>`}
    <button type="button" class="linkbtn" data-act="auth-mode" data-v="login">Liever inloggen met wachtwoord</button>
  </form>`;
}

/* ---------- kinderen: deze telefoon koppelen ---------- */
const PAIR_RE = /[#&?]koppel=([A-Za-z0-9]+)/;
const pairCodeFrom = v => { const s = String(v || ""), m = s.match(PAIR_RE); if (m) return m[1]; const d = s.replace(/\s/g, ""); return /^\d{6}$/.test(d) ? d : null; };
const canScan = () => !!navigator.mediaDevices?.getUserMedia;
function viewPair() {
  if (S.pairWait === "wacht") return visualTopBar("Telefoon koppelen", "") + `<div class="card access-form stack-lg pair-wait" role="status">
      <h2>Bijna klaar!</h2>
      <p>Je ouder krijgt een melding. Zodra die op <b>Toestaan</b> tikt, kun je beginnen.</p>
      <div class="loading"><span class="spin" aria-hidden="true"></span> Even wachten…</div>
      <button class="btn-ghost btn-block" data-act="pair-stop">Stoppen</button></div>`;
  if (S.pairScan) return visualTopBar("QR-code scannen", "") + `<div class="card access-form stack pair-scan">
      <div class="pair-video"><video id="pair-video" playsinline muted autoplay></video><span class="pair-frame" aria-hidden="true"></span></div>
      <p class="small center">Richt de camera op de QR-code op de telefoon van je ouder.</p>
      <button class="btn-ghost btn-block" data-act="pair-scan-stop">Stoppen met scannen</button></div>`;
  const ios = IS_IOS && !isStandalone() && !IOS_OTHER_BROWSER;
  return visualTopBar("Telefoon koppelen", "welcome") + `<form class="card access-form stack-lg" data-form="join" autocomplete="off">
    ${ios ? `<div class="card small pair-ios"><b>Op een iPhone of iPad:</b> zet Woordjespot eerst op je beginscherm (deelknop → <b>Zet op beginscherm</b>). Open daarna de app en koppel daar. Koppel je hier in Safari, dan moet het in de app nog een keer.</div>` : ""}
    <p>Vraag je ouder om in Woordjespot te tikken op <b>Beheer → Instellingen → Telefoon toevoegen</b>.</p>
    ${canScan() ? `<button type="button" class="btn-primary btn-block" data-act="pair-scan" ${S.busy ? "disabled" : ""}>📷 Scan de QR-code</button><p class="small muted center">of vul de 6 cijfers in</p>` : `<p>Vul de 6 cijfers in die je ouder ziet.</p>`}
    <input id="pcode" class="pin code-in" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123456" aria-label="Koppelcode van 6 cijfers" value="${esc(S.pairTyped || "")}">
    ${S.pairMsg ? `<p class="err" role="alert">${esc(S.pairMsg)}</p>` : ""}
    <button class="btn-block${canScan() ? "" : " btn-primary"}" type="submit" ${S.busy ? "disabled" : ""}>${S.busy ? "Even geduld…" : "Koppel deze telefoon"}</button>
  </form>`;
}
async function pairClaim(code) {
  code = String(code || "").replace(/\s/g, ""); if (!code) return;
  S.busy = true; S.pairMsg = null; S.view = "join"; render();
  try {
    let { data } = await sb.auth.getSession();
    if (data.session && !data.session.user.is_anonymous) throw new Error("Op dit toestel ben je ingelogd als ouder. Log eerst uit om deze telefoon voor een kind te koppelen.");
    if (!data.session) { const r = await sb.auth.signInAnonymously(); if (r.error) throw r.error; data = { session: r.data.session }; }
    S.session = data.session;
    const st = must(await sb.rpc("pair_claim", { p_code: code, p_name: await deviceName() }));
    S.busy = false; S.pairTyped = "";
    if (st === "ok") { S.pairWait = null; S.view = "loading"; render(); route(); toast("Gelukt! Deze telefoon doet mee."); return; }
    if (st === "wacht") { S.pairWait = "wacht"; render(); pairPoll(); return; }
    S.pairMsg = "Deze code klopt niet of is verlopen. Vraag je ouder om een nieuwe.";
  } catch (e) { S.pairMsg = errMsg(e); }
  S.busy = false; render(); document.getElementById("pcode")?.focus();
}
// Wachten op toestemming van de ouder (koppellink): elke 4 seconden kijken
let pairPollT = null;
function pairPoll() {
  clearTimeout(pairPollT);
  if (S.pairWait !== "wacht") return;
  pairPollT = setTimeout(async () => {
    if (S.pairWait !== "wacht") return;
    try {
      const st = must(await sb.rpc("pair_status"));
      if (st === "ok") { S.pairWait = null; S.view = "loading"; render(); route(); toast("Gelukt! Je ouder heeft deze telefoon toegestaan."); return; }
      if (st !== "wacht") {
        S.pairWait = null; S.pairMsg = st === "nee" ? "Je ouder heeft deze telefoon niet toegestaan. Vraag om een nieuwe code." : null;
        if (S.view === "join") render(); return;
      }
    } catch {}
    pairPoll();
  }, 4000);
}
// QR-code scannen in de app (BarcodeDetector als de browser dat kan, anders jsQR, pas geladen als het nodig is)
let SCAN = null;
const loadScript = src => new Promise((ok, no) => {
  const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error("laden mislukt")); }; document.head.appendChild(s);
});
async function pairScanStart() {
  if (SCAN) return;
  S.pairScan = true; S.pairMsg = null; render();
  const me = SCAN = { stop: false, stream: null };
  try {
    me.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    if (me.stop) { me.stream.getTracks().forEach(t => t.stop()); return; }
    const video = document.getElementById("pair-video"); if (!video) throw new Error("geen video");
    video.srcObject = me.stream; await video.play().catch(() => {});
    let detect;
    const fmts = "BarcodeDetector" in window ? await BarcodeDetector.getSupportedFormats?.().catch(() => []) : [];
    if (fmts?.includes("qr_code")) {
      const bd = new BarcodeDetector({ formats: ["qr_code"] });
      detect = async () => (await bd.detect(video))[0]?.rawValue;
    } else {
      if (typeof jsQR === "undefined") await loadScript("vendor/jsqr.js?v=64");
      const c = document.createElement("canvas"), ctx = c.getContext("2d", { willReadFrequently: true });
      detect = async () => {
        const w = video.videoWidth, h = video.videoHeight; if (!w || !h) return null;
        const sc = Math.min(1, 720 / Math.max(w, h)); c.width = Math.round(w * sc); c.height = Math.round(h * sc);
        ctx.drawImage(video, 0, 0, c.width, c.height);
        return jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: "attemptBoth" })?.data;
      };
    }
    const tick = async () => {
      if (me.stop || SCAN !== me) return;
      let v = null; try { v = await detect(); } catch {}
      const code = v && pairCodeFrom(v);
      if (code) { try { navigator.vibrate?.(60); } catch {} pairScanStop(false); pairClaim(code); return; }
      setTimeout(tick, 200);
    };
    tick();
  } catch (e) {
    pairScanStop(false);
    S.pairMsg = e?.name === "NotAllowedError" ? "De camera mag niet gebruikt worden. Vul de 6 cijfers in, of sta de camera toe in de instellingen."
      : "De camera werkt hier niet. Vul de 6 cijfers in.";
    if (S.view === "join") render();
  }
}
function pairScanStop(draw = true) {
  if (SCAN) { SCAN.stop = true; SCAN.stream?.getTracks().forEach(t => t.stop()); SCAN = null; }
  if (S.pairScan) { S.pairScan = false; if (draw) render(); }
}

/* ---------- ouders: telefoon toevoegen (QR-code, cijfers, koppellink) en wachtende telefoons ---------- */
function qrSvg(text) {
  try { const q = qrcode(0, "M"); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true, alt: "QR-code om de telefoon te koppelen" }); }
  catch { return ""; }
}
const pairUrl = code => SITE + "#koppel=" + code;
const leftText = s => s > 0 ? `Nog ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} geldig · één keer te gebruiken` : "Verlopen";
async function pairLoadWaiting() {
  if (!isParent()) { S.pairWaiting = []; return; }
  const w = await sb.rpc("pair_waiting");
  S.pairWaiting = w.error ? [] : (w.data || []);
}
let PAIR_T = null;
async function pairOpen() {
  if (S.busy) return;
  const r = await busy(async () => must(await sb.rpc("pair_new", { p_kind: "code" })));
  if (!r || r === true) return;
  S.modal = { type: "pair", code: r, until: Date.now() + 10 * 60e3, status: "open", device: null, link: null };
  render(); pairTick();
}
function pairTick() {
  clearInterval(PAIR_T); let n = 0;
  PAIR_T = setInterval(async () => {
    const M = S.modal;
    if (M?.type !== "pair") { clearInterval(PAIR_T); PAIR_T = null; return; }
    if (M.status !== "open") return;
    const left = Math.max(0, Math.round((M.until - Date.now()) / 1000));
    const el = document.getElementById("pair-left"); if (el) el.textContent = leftText(left);
    if (left <= 0) { M.status = "verlopen"; render(); return; }
    if (++n % 3 || M.checking) return;
    M.checking = true;
    try {
      const c = (await sb.rpc("pair_check", { p_id: M.code.id })).data;
      if (S.modal === M && c && c.status !== "open") {
        M.status = c.status; M.device = c.device; render();
        if (c.status === "ok") { celebrate(80); try { await loadDevices(); } catch {} }
      }
    } catch {}
    M.checking = false;
  }, 1000);
}
function pairClose() {
  const M = S.modal; if (M?.type !== "pair") return;
  clearInterval(PAIR_T); PAIR_T = null;
  if (M.status === "open") sb.rpc("pair_drop", { p_id: M.code.id }).then(() => {}, () => {});
  if (S.view === "parent") loadDevices().then(() => { if (!S.modal) render(); }, () => {});
}
function pairModalHtml() {
  const M = S.modal, dis = S.busy ? "disabled" : "";
  const c = M.code.code, digits = c.slice(0, 3) + " " + c.slice(3);
  let main;
  if (M.status === "ok") main = `<div class="pair-ok stack" role="status"><span class="pair-check" aria-hidden="true">✓</span><h3>Gekoppeld!</h3>
      <p>${esc(M.device || "De telefoon")} doet nu mee. Op die telefoon tikt je kind op de eigen naam en kan het oefenen.</p></div>
      <div class="grid2"><button class="btn-ghost" data-act="pair-again" ${dis}>Nog een telefoon</button><button class="btn-primary" data-act="close-modal">Klaar</button></div>`;
  else if (M.status === "verlopen" || M.status === "nee") main = `<p>Deze code is verlopen. Maak een nieuwe als je kind er klaar voor is.</p>
      <button class="btn-primary btn-block" data-act="pair-again" ${dis}>Nieuwe code</button>`;
  else main = `<p class="small">Open Woordjespot op de telefoon van je kind, tik op <b>Ik ben een kind</b> en scan deze QR-code. Of vul de 6 cijfers in.</p>
      <div class="pair-qr">${qrSvg(pairUrl(c))}</div>
      <div class="pair-digits num" aria-label="Koppelcode ${esc(c.split("").join(" "))}">${esc(digits)}</div>
      <p class="small muted center" id="pair-left">${leftText(Math.max(0, Math.round((M.until - Date.now()) / 1000)))}</p>`;
  const link = M.link ? `<div class="row"><input id="pairlink" readonly value="${esc(pairUrl(M.link.code))}" aria-label="Koppellink"><button class="btn-sm" data-act="copy" data-target="pairlink">Kopieer</button></div>
      ${navigator.share ? `<button class="btn-sm btn-block" data-act="pair-share">Deel de link</button>` : ""}
      <p class="small muted">24 uur geldig, voor één telefoon. Opent je kind de link, dan krijg jij een melding en tik je op <b>Toestaan</b> (ook hier bij Instellingen).</p>`
    : `<p class="small muted">Je krijgt een link om te sturen, bijvoorbeeld via WhatsApp. Opent je kind hem, dan sta jij de telefoon daarna nog toe.</p>
      <button class="btn-sm" data-act="pair-link" ${dis}>Maak een koppellink</button>`;
  return `<div class="overlay" data-act="close-modal-bg"><div class="modal pop stack pair-modal" role="dialog" aria-labelledby="pair-title">
    <h3 id="pair-title">Telefoon toevoegen</h3>
    ${main}
    ${M.status === "ok" ? "" : `<details class="pair-more"${M.link ? " open" : ""}><summary class="small">Niet bij elkaar? Stuur een link</summary><div class="stack mt-2">${link}</div></details>
    <button class="btn-ghost btn-block" data-act="close-modal">Sluiten</button>`}
  </div></div>`;
}
function pairWaitingHtml(dis) {
  const w = S.pairWaiting || []; if (!w.length) return "";
  return `<div class="pair-waiting stack">${w.map(p => `<div class="pair-req stack"><div class="t"><b>📲 ${esc(p.device || "Een toestel")} wil meedoen</b>
      <span class="small muted">opende jullie koppellink · ${esc(fmtWhen(p.at))}</span></div>
      <div class="grid2"><button class="btn-sm btn-ghost" data-act="pair-deny" data-pid="${p.id}" ${dis}>Weigeren</button><button class="btn-sm btn-primary" data-act="pair-allow" data-pid="${p.id}" ${dis}>Toestaan</button></div></div>`).join("")}</div>`;
}
function pairBannerHtml() {
  const n = (S.pairWaiting || []).length; if (!isParent() || !n) return "";
  return `<button class="card pair-banner" data-act="go-phones"><span aria-hidden="true">📲</span> <span><b>${n === 1 ? "Een telefoon wil" : n + " telefoons willen"} meedoen.</b> Tik om ${n === 1 ? "hem" : "ze"} toe te staan.</span></button>`;
}
async function goPhones() {
  if (!isParent()) return;
  S.modal = null; S.view = "parent"; S.parentTab = "settings"; S.devices = undefined; render(); scrollTo(0, 0);
  try { await loadDevices(); } catch {}
  render();
  document.getElementById("telefoons")?.scrollIntoView({ block: "start" });
}

/* ---------- klikken en formulieren ---------- */
// Dit bestand staat vóór js/acties.js, dus deze luisteraar loopt eerst; acties.js doet bij deze knoppen niets.
$app.addEventListener("click", async e => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  const a = el.dataset.act;
  if (SCAN && a !== "pair-scan") pairScanStop(false);
  if ((a === "close-modal" || (a === "close-modal-bg" && e.target === el)) && S.modal?.type === "pair") { pairClose(); return; }
  switch (a) {
    case "otp-again": {
      const o = otpPending(); if (!o || S.busy) break;
      S.busy = true; S.authMsg = null; render();
      try { await otpSend(o.email); toast("Nieuwe code verstuurd"); } catch (err) { S.authMsg = otpErr(err); }
      S.busy = false; render(); break; }
    case "otp-other": S.otpLast = otpPending()?.email || ""; lsSet(OTP_KEY, null); S.authMsg = null; render(); document.getElementById("email")?.focus(); break;
    case "pair-scan": pairScanStart(); break;
    case "pair-scan-stop": pairScanStop(); break;
    case "pair-stop": clearTimeout(pairPollT); S.pairWait = null; try { await sb.rpc("pair_cancel"); } catch {} render(); break;
    case "pair-open": pairOpen(); break;
    case "pair-again": { const link = S.modal?.link; pairClose(); S.modal = null; await pairOpen(); if (S.modal?.type === "pair" && link) { S.modal.link = link; render(); } break; }
    case "pair-link": {
      const M = S.modal; if (M?.type !== "pair") break;
      const r = await busy(async () => must(await sb.rpc("pair_new", { p_kind: "link" })));
      if (r && r !== true && S.modal === M) { M.link = r; render(); }
      break; }
    case "pair-share": {
      const M = S.modal; if (!M?.link) break;
      try { await navigator.share({ title: "Woordjespot", text: "Open deze link op je telefoon om mee te doen met Woordjespot:", url: pairUrl(M.link.code) }); } catch {}
      break; }
    case "pair-allow": case "pair-deny": {
      const ok = a === "pair-allow";
      await busy(async () => { must(await sb.rpc("pair_decide", { p_id: el.dataset.pid, p_ok: ok })); await loadDevices(); }, ok ? "Telefoon toegestaan. Hij doet nu mee." : "Telefoon geweigerd");
      break; }
    case "go-phones": goPhones(); break;
  }
});
$app.addEventListener("submit", async e => {
  const f = e.target.dataset.form; if (f !== "otp") return;
  e.preventDefault();
  const g = id => document.getElementById(id);
  const email = g("email")?.value || "", token = g("otp")?.value || "";   // eerst uitlezen: render() tekent de velden opnieuw
  if (S.busy) return;
  S.busy = true; S.authMsg = null; if (email) S.otpLast = email.trim(); render();
  try {
    if (!otpPending()) await otpSend(email);
    else { await otpVerify(token); S.busy = false; S.view = "loading"; render(); route(); return; }
  } catch (err) { S.authMsg = otpErr(err); }
  S.busy = false; render(); g(otpPending() ? "otp" : "email")?.focus();
});
// Een melding "Een telefoon wil meedoen" opent de app terwijl die al openstond: de service worker stuurt het adres door
navigator.serviceWorker?.addEventListener("message", e => {
  if (e.data?.type === "open-url" && /#telefoons/.test(e.data.url || "")) { if (isParent()) goPhones(); }
});
