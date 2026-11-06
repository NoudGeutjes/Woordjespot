/* Woordjespot – woordjes oefenen met punten en prijzen
 * Gegevens: Supabase (zie supabase/schema.sql). Geen build-stap: gewone JavaScript. */
(() => {
"use strict";

const SCANNER_URL = "https://claude.ai/artifact/CMgkLGBYbyxb4yW3oWxBXK";
// Testomgeving: dezelfde code op test.woordjespot.nl gebruikt de testdatabase (Supabase-project woordjespot-test).
const TEST_SITE = location.hostname.startsWith("test.");
const SUPABASE_URL = TEST_SITE ? "https://frjemnjsljntitcvyxaj.supabase.co" : "https://thkcqtphzuetcysvpzyx.supabase.co";
const SUPABASE_KEY = TEST_SITE ? "sb_publishable_srEtIcWD_D_WHuMx-DxBEg_Zyfav67w" : "sb_publishable_lE1CHBmg4G9TL5TC46y-PA_A12Udm6l";
if (TEST_SITE) {  // duidelijk laten zien dat dit de testversie is, en niet in Google
  const m = document.createElement("meta"); m.name = "robots"; m.content = "noindex, nofollow"; document.head.appendChild(m);
  document.title = "TEST – " + document.title;
  const b = document.createElement("div"); b.className = "testbanner"; b.textContent = "Testversie · punten en lijsten hier zijn niet echt";
  document.body.prepend(b);
}
const SITE = location.origin + location.pathname.replace(/index\.html$/, "");

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" }
});

const $app = document.getElementById("app");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0"); };
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = a => a[Math.floor(Math.random() * a.length)];
const clone = o => JSON.parse(JSON.stringify(o));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const ssGet = k => { try { return JSON.parse(sessionStorage.getItem(k) || "null"); } catch { return null; } };
const ssSet = (k, v) => { try { v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, JSON.stringify(v)); } catch {} };
const errMsg = e => { const m = String(e?.message || e || ""); return m.length && m.length < 140 ? m : "Er ging iets mis. Probeer het opnieuw."; };

const LANGS = {
  fr: { name: "Frans",  code: "FR", keys: ["é","è","ê","à","â","ç","ô","û","ù","î","ï","ë","œ"], good: ["Très bien !","Parfait !","Bravo !","Super !"] },
  de: { name: "Duits",  code: "DE", keys: ["ä","ö","ü","ß","Ä","Ö","Ü"], good: ["Sehr gut!","Super!","Toll!","Klasse!"] },
  en: { name: "Engels", code: "EN", keys: [], good: ["Great!","Well done!","Awesome!","Nice!"] },
  es: { name: "Spaans", code: "ES", keys: ["á","é","í","ó","ú","ñ","ü","¿","¡"], good: ["¡Muy bien!","¡Genial!","¡Perfecto!"] },
  la: { name: "Latijn", code: "LA", keys: ["ā","ē","ī","ō","ū"], good: ["Optime!","Bene!","Euge!"] },
  gr: { name: "Grieks", code: "GR", keys: [], good: ["Εὖ γε!","Καλῶς!"] }
};
const AVATARS = ["🦊","🦉","🐼","🐯","🐸","🦄","🐙","🚀","⚽","🏸","🎧","🌟","🐴","🐶","🐱","🎨"];
const COLORS = 6;
const DEFAULT_SETTINGS = { dailyCap: 150, goalMail: true, team: { enabled: true, goal: 800, prize: "Samen naar de film", spent: 0 } };
const emptyProgress = () => ({ points: 0, total: 0, teamEarned: 0, bestStreak: 0, day: { d: today(), e: 0 }, words: {}, claims: [] });
const AI_PROMPT = `Lees de woordenlijst op deze foto('s) uit een Nederlands schoolboek.
Geef ALLE woordparen terug, één per regel, in precies deze vorm:
Nederlands woord = vertaling
Regels:
- Nederlands altijd links van de =, de vreemde taal rechts.
- Neem lidwoorden (le/la, der/die/das, the/to) over zoals in het boek.
- Neem accenten, umlauts en ß precies over.
- Meerdere betekenissen: scheid ze met ; (bijv. gevat; ad rem = witty).
- Sla voorbeeldzinnen, kopjes en paginanummers over.
- Geef alleen de lijst, zonder andere tekst.`;

/* ---------- state ---------- */
const S = {
  session: null, member: null, family: null, kids: [], lists: {}, progress: {},
  view: "loading", kidId: lsGet("wp-kid"), sel: { lang: null, lists: null, mode: "mc", dir: "nl2vt" },
  practice: null, modal: null, parentTab: "kids", edit: null, toast: null, busy: false,
  authMode: "login", authMsg: null, joinCode: "", photoBusy: false
};
const isParent = () => S.member?.role === "parent";
const myKid = () => S.member?.kid_id || null;   // telefoon die aan één kind vastzit (oude eigen code, vóór versie 25)
// Telefoon met de gezinscode: alleen open voor een kind als de geheime code van dat kind is ingevuld (sinds versie 25)
const isDevice = () => !!S.member && !isParent() && !myKid();
const isOpen = id => !!id && (isParent() || myKid() === id || (isDevice() && !locking.has(id) && (!Array.isArray(S.member.unlocked) || S.member.unlocked.includes(id))));
const locking = new Set();   // kinderen die net op slot zijn gezet; de server weet het misschien nog niet
const settings = () => Object.assign(clone(DEFAULT_SETTINGS), S.family?.settings || {}, { team: Object.assign(clone(DEFAULT_SETTINGS.team), S.family?.settings?.team || {}) });
const kidById = id => S.kids.find(k => k.id === id);
const prog = id => ((S.progress[id] ||= { data: emptyProgress(), rev: 0 }).data);
const listsFor = (kid, lang, onlyActive) => Object.values(S.lists)
  .filter(l => (l.kid_id === kid || !l.kid_id) && (!lang || l.lang === lang) && (!onlyActive || l.active !== false))
  .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
const teamPot = () => Math.max(0, S.kids.reduce((s, k) => s + (prog(k.id).teamEarned || 0), 0) - (settings().team.spent || 0));
const kidColor = k => `var(--c${(k?.color || 0) % COLORS})`;
const kidStyle = k => `style="--kid:${kidColor(k)}"`;
const pct = (a, b) => Math.max(0, Math.min(100, b ? Math.round(a / b * 100) : 0));

/* ---------- import via link (#import=…) en gezinscode (#code=…) ---------- */
function b64urlDecode(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "=";
  const bin = atob(s), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
function readHash() {
  const h = location.hash || "";
  let m = h.match(/^#import=([A-Za-z0-9_-]+)/);
  if (m) {
    try {
      const d = JSON.parse(b64urlDecode(m[1]));
      const words = (d.w || []).filter(p => Array.isArray(p) && p[0] && p[1]).map(p => ({ nl: String(p[0]).trim(), vt: String(p[1]).trim() }));
      if (words.length) ssSet("wp-import", { title: String(d.t || "").slice(0, 80), lang: LANGS[d.l] ? d.l : "en", kidName: String(d.k || "").trim().slice(0, 30), words });
    } catch {}
    history.replaceState(null, "", location.pathname + location.search);
  }
  m = h.match(/^#code=([A-Za-z0-9]+)/);
  if (m) { S.joinCode = m[1].toUpperCase(); history.replaceState(null, "", location.pathname + location.search); }
}

/* ---------- welk toestel is dit? ---------- */
async function deviceName() {
  const ua = navigator.userAgent || "";
  let dev;
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) dev = "iPad";
  else if (/iPhone|iPod/.test(ua)) dev = "iPhone";
  else if (/Android/.test(ua)) {
    let model = "";
    try { model = (await navigator.userAgentData?.getHighEntropyValues?.(["model"]))?.model || ""; } catch {}
    if (!model) { const m = ua.match(/Android [\d.]+; ([^;)]+?)(?: Build|\))/); if (m && m[1].trim() !== "K") model = m[1].trim(); }
    dev = (/Mobile/.test(ua) ? "Android-telefoon" : "Android-tablet") + (model ? " (" + model + ")" : "");
  }
  else if (/CrOS/.test(ua)) dev = "Chromebook";
  else if (/Windows/.test(ua)) dev = "Windows-computer";
  else if (/Macintosh/.test(ua)) dev = "Mac";
  else if (/Linux/.test(ua)) dev = "Linux-computer";
  else dev = "Onbekend toestel";
  const app = matchMedia?.("(display-mode: standalone)").matches || navigator.standalone;
  const br = /Edg/.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox|FxiOS/.test(ua) ? "Firefox"
    : /OPR|Opera/.test(ua) ? "Opera" : /CriOS|Chrome/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "";
  return dev + (app ? " · app op beginscherm" : br ? " · " + br : "");
}
let lastHello = 0;
async function helloDevice() {
  if (!S.member || isParent() || Date.now() - lastHello < 30 * 60e3) return;
  lastHello = Date.now();
  try { await sb.rpc("hello_device", { p_name: await deviceName() }); } catch {}  // oude database: geen probleem
}
function fmtWhen(ts) {
  if (!ts) return "";
  const d = new Date(ts), now = new Date(), day = 864e5;
  const t = d.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
  const diff = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / day);
  if (diff === 0) return "vandaag " + t;
  if (diff === 1) return "gisteren " + t;
  return d.toLocaleDateString("nl-NL", { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}
async function loadDevices() {
  const r = await sb.rpc("family_devices");
  if (!r.error) { S.devices = r.data || []; S.deviceCount = S.devices.length; return; }
  S.devices = null;  // database nog niet bijgewerkt: alleen het aantal tonen
  const c = await sb.from("members").select("user_id", { count: "exact", head: true }).eq("family_id", S.family.id).in("role", ["device", "kid"]);
  S.deviceCount = c.count ?? 0;
}

/* ---------- data laden ---------- */
async function loadMember() {
  const uid = S.session?.user?.id; if (!uid) { S.member = null; return; }
  let r = await sb.from("members").select("family_id, role, kid_id, unlocked").eq("user_id", uid).maybeSingle();
  if (r.error) r = await sb.from("members").select("family_id, role, kid_id").eq("user_id", uid).maybeSingle();  // oude database
  if (r.error) r = await sb.from("members").select("family_id, role").eq("user_id", uid).maybeSingle();
  if (r.error) throw r.error;
  S.member = r.data;
}
async function loadAll() {
  if (!S.member) return;
  const fid = S.member.family_id;
  const [f, k, l, p] = await Promise.all([
    sb.from("families").select("id, name, settings").eq("id", fid).single(),
    sb.from("kids").select("*").eq("family_id", fid).order("sort").order("created_at"),
    sb.from("lists").select("*").eq("family_id", fid),
    sb.from("progress").select("kid_id, data, admin_rev").eq("family_id", fid)
  ]);
  for (const r of [f, k, l, p]) if (r.error) throw r.error;
  S.family = f.data; S.kids = k.data || [];
  S.codes = null;
  const kp = await sb.rpc("kids_with_pin");
  S.hasPin = kp.error ? null : new Set(kp.data || []);
  if (isParent()) {
    const c = await sb.rpc("family_codes");
    if (!c.error) S.codes = c.data;
    else { const o = await sb.from("families").select("join_code").eq("id", fid).single(); if (!o.error) S.codes = { ...o.data, kids: null }; }
  }
  S.lists = Object.fromEntries((l.data || []).map(x => [x.id, x]));
  for (const row of p.data || []) {
    if (S.view === "practice" && row.kid_id === S.kidId) continue;
    if (saving[row.kid_id]) continue;
    S.progress[row.kid_id] = { data: withPending(row.kid_id, Object.assign(emptyProgress(), row.data || {})), rev: row.admin_rev || 0 };
  }
  flushPending();
}
const liveViews = new Set(["home", "kid"]);
async function refresh() {
  if (!S.member) return;
  try {
    helloDevice(); await loadMember(); if (!S.member) throw new Error("afgemeld");
    await loadAll();
    if (S.view === "kid" && !isOpen(S.kidId)) { S.view = "home"; lsSet("wp-open", null); }  // code gewist door een ouder
    if (liveViews.has(S.view) && !S.modal && !S.tour) render();
  }
  catch { try { await loadMember(); if (!S.member) route(); } catch {} }  // bijv. telefoon afgemeld door een nieuwe code
}

async function route() {
  try {
    const { data } = await sb.auth.getSession();
    S.session = data.session;
    if (S.recovery && S.session) { S.view = "auth"; S.authMode = "newpass"; S.authMsg = "Kies een nieuw wachtwoord."; render(); return; }
    if (!S.session) { S.view = S.joinCode ? "join" : "welcome"; render(); return; }
    await loadMember();
    lsSet("wp-pcode", null);  // restje van de oudercode (vervallen in versie 16)
    if (!S.member) {
      const st = await sb.rpc("my_status");  // gezin uitgezet door de beheerder?
      S.view = !st.error && st.data === "disabled" ? "disabled" : S.session.user.is_anonymous ? "join" : "setup";
      render(); return;
    }
    helloDevice();
    await loadAll();
    const imp = ssGet("wp-import");
    if (imp && isParent()) { ssSet("wp-import", null); openEdit(null, imp); return; }
    const open = lsGet("wp-open");
    if (myKid() && kidById(myKid())) { S.kidId = myKid(); S.sel.lists = null; S.sel.lang = null; S.view = "kid"; }
    else if (isDevice() && kidById(open) && isOpen(open)) { S.kidId = open; S.view = "kid"; }   // nog open van de vorige keer
    else S.view = "home";
    const first = isParent() ? "parent" : "kid";
    if (!lsGet(TOUR_SEEN(first))) S.tour = { track: first, i: 0, auto: true };
    render();
  } catch (e) { S.view = "error"; S.err = errMsg(e); render(); }
}

/* ---------- punten opslaan ----------
   De telefoon stuurt alleen wat er bij of af is gegaan (save_answers); de server telt op en bewaakt
   het dagmaximum. Zo overschrijven twee toestellen van hetzelfde kind elkaars punten niet.
   Wat nog niet verstuurd is, staat in `pend` (ook in localStorage, voor als de app dichtgaat). */
const saving = {}, again = {};
const pend = lsGet("wp-pend") || {};   // kid -> { delta, n, dayE, secs, days: {datum: sec}, words: {key: state} }
const savePend = () => lsSet("wp-pend", pend);
function addPending(kid, delta, dayE, key, st, secs) {
  const q = (pend[kid] ||= { delta: 0, n: 0, dayE: 0, words: {} });
  q.delta += delta; q.n++; q.dayE += dayE;
  if (secs > 0) { q.secs = (q.secs || 0) + secs; (q.days ||= {})[today()] = (q.days[today()] || 0) + secs; }
  if (key) q.words[key] = clone(st);
  savePend();
}
// voortgang van de server plus wat deze telefoon nog moet versturen
function withPending(kid, data) {
  const q = pend[kid]; if (!q?.n) return data;
  data.points = Math.max(0, (data.points || 0) + q.delta);
  data.total = (data.total || 0) + Math.max(0, q.delta);
  data.teamEarned = Math.max(0, (data.teamEarned || 0) + q.delta);
  if (data.day?.d === today()) data.day = { d: data.day.d, e: Math.max(0, (data.day.e || 0) + q.dayE) };
  data.words = Object.assign({}, data.words || {}, q.words);
  if (q.secs) {
    data.time = (data.time || 0) + q.secs;
    const days = data.timeDays = Object.assign({}, data.timeDays || {});
    for (const [d, v] of Object.entries(q.days || {})) days[d] = (days[d] || 0) + v;
  }
  return data;
}
function saveProgress(kid) {
  if (saving[kid]) { again[kid] = true; return; }
  saving[kid] = true;
  (async () => {
    let tries = 0;
    do {
      again[kid] = false;
      const q = pend[kid];
      if (!q?.n) break;
      delete pend[kid]; savePend();
      try {
        const { data, error } = await sb.rpc("save_answers", { p_kid: kid, p_delta: q.delta, p_n: q.n, p_words: q.words, p_best: prog(kid).bestStreak || 0, p_secs: Math.round(q.secs || 0) });
        if (error) throw error;
        const P = S.progress[kid] ||= { data: emptyProgress(), rev: 0 };
        Object.assign(P.data, { points: data.points, total: data.total, teamEarned: data.teamEarned, bestStreak: data.bestStreak, day: data.day });
        if (data.time != null) Object.assign(P.data, { time: data.time, timeDays: data.timeDays || {} });
        withPending(kid, P.data);   // antwoorden die intussen gegeven zijn
        if ((data.rev || 0) > P.rev) {
          P.rev = data.rev || 0;
          toast("Je punten zijn net bijgewerkt door papa of mama");
        }
        if (S.view !== "practice") render();
        tries = 0;
      } catch (e) {
        if (/Onbekend kind|alleen voor jezelf/.test(String(e?.message || ""))) { tries = 0; continue; }  // kind bestaat niet meer: weggooien
        const locked = /Vul eerst je code in/.test(String(e?.message || ""));
        // terugzetten, met de nieuwere antwoorden voorrang
        const n = pend[kid];
        if (n) {
          const days = Object.assign({}, q.days || {});
          for (const [d, v] of Object.entries(n.days || {})) days[d] = (days[d] || 0) + v;
          pend[kid] = { delta: q.delta + n.delta, n: q.n + n.n, dayE: q.dayE + n.dayE, secs: (q.secs || 0) + (n.secs || 0), days, words: Object.assign(q.words, n.words) };
        } else pend[kid] = q;
        savePend();
        if (locked) { codeLost(kid); break; }   // bewaren tot de code weer is ingevuld
        tries++;
        if (tries <= 3) { again[kid] = true; await sleep(1500 * tries); }
        else toast("Opslaan lukte niet. Je punten worden verstuurd zodra er weer internet is.");
      }
    } while (again[kid] || pend[kid]?.n && tries === 0);
    saving[kid] = false;
  })();
}
function flushPending() { for (const kid of Object.keys(pend)) if (pend[kid]?.n && !saving[kid] && isOpen(kid)) saveProgress(kid); }
// De server zegt dat deze telefoon niet (meer) open staat voor dit kind, bijv. omdat een ouder de code heeft gewist.
function codeLost(kid) {
  if (Array.isArray(S.member?.unlocked)) S.member.unlocked = S.member.unlocked.filter(x => x !== kid);
  if (lsGet("wp-open") === kid) lsSet("wp-open", null);
  if (S.kidId === kid && S.view === "kid") { S.view = "home"; render(); }
  toast(`Vul de code van ${kidById(kid)?.name || "dit kind"} opnieuw in. Je punten worden daarna bewaard.`);
}
// Kind kiest of vult de eigen code in op een telefoon of tablet met de gezinscode
function askKidCode(k) {
  S.modal = { type: "kidcode", kid: k.id, isNew: !!S.hasPin && !S.hasPin.has(k.id) }; render();
}
function openKid(id) {
  S.kidId = id; lsSet("wp-kid", id); S.sel.lists = null; S.sel.lang = null; S.view = "kid";
  if (isDevice()) lsSet("wp-open", id);
  render(); scrollTo(0, 0); flushPending();
}
// Terug naar het overzicht: op een telefoon met de gezinscode gaat het kind weer op slot
function lockKid(id) {
  if (!isDevice() || !id) return;
  lsSet("wp-open", null);
  if (Array.isArray(S.member.unlocked)) S.member.unlocked = S.member.unlocked.filter(x => x !== id);
  locking.add(id);
  (async () => {
    await waitSaved(id);
    if (locking.has(id)) {
      try { await sb.rpc("kid_lock", { p_kid: id }); } catch {}
      if (locking.has(id) && Array.isArray(S.member?.unlocked)) S.member.unlocked = S.member.unlocked.filter(x => x !== id);
    }
    locking.delete(id);
  })();
}
async function waitSaved(kid) { for (let i = 0; i < 60 && (saving[kid] || pend[kid]?.n); i++) await sleep(250); }

async function busy(fn, okMsg) {
  S.busy = true; render();
  try { const r = await fn(); if (okMsg) toast(okMsg); return r ?? true; }
  catch (e) { toast(errMsg(e)); return false; }
  finally { S.busy = false; render(); }
}
const must = r => { if (r.error) throw r.error; return r.data; };

/* ---------- UI helpers ---------- */
let toastTimer;
function toast(msg) { S.toast = msg; renderToast(); clearTimeout(toastTimer); toastTimer = setTimeout(() => { S.toast = null; renderToast(); }, 3000); }
function renderToast() {
  let el = document.getElementById("toast");
  if (!S.toast) { el && el.remove(); return; }
  if (!el) { el = document.createElement("div"); el.id = "toast"; el.className = "toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  el.textContent = S.toast;
}
function avatarHtml(k, size) {
  const s = size || 52;
  return `<span class="avatar" style="width:${s}px;height:${s}px;font-size:${Math.round(s * .54)}px;--kid:${kidColor(k)}">${k?.photo ? `<img src="${esc(k.photo)}" alt="">` : esc(k?.avatar || "🙂")}</span>`;
}
function jarSVG(k, fill) {
  const level = Math.max(0, Math.min(1, fill));
  const top = 40, bottom = 150, h = (bottom - top) * level, y = bottom - h;
  const nuts = []; let seed = 7;
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 46; i++) {
    const cx = 26 + rnd() * 68, cy = bottom - 6 - rnd() * (bottom - top - 8), r = 5 + rnd() * 3;
    if (cy - r < y - 2) continue;
    nuts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="var(--nut)" stroke="var(--nut-dark)" stroke-width="1.2"/>`);
  }
  const id = "jc" + String(k?.id || "x").slice(0, 8), col = kidColor(k);
  return `<svg class="jar" viewBox="0 0 120 160" role="img" aria-label="Spaarpot ${Math.round(level*100)} procent vol">
    <defs><clipPath id="${id}"><path d="M22 38 h76 q8 0 8 10 v94 q0 12 -12 12 h-68 q-12 0 -12 -12 v-94 q0 -10 8 -10z"/></clipPath></defs>
    <rect x="30" y="16" width="60" height="20" rx="6" fill="${col}"/>
    <rect x="26" y="30" width="68" height="10" rx="4" fill="${col}" opacity=".75"/>
    <g clip-path="url(#${id})"><rect x="0" y="${y.toFixed(1)}" width="120" height="${(h + 4).toFixed(1)}" fill="var(--gold-bg)"/>${nuts.join("")}</g>
    <path d="M22 38 h76 q8 0 8 10 v94 q0 12 -12 12 h-68 q-12 0 -12 -12 v-94 q0 -10 8 -10z" fill="none" stroke="var(--muted)" stroke-width="3"/>
    <path d="M24 56 v70" stroke="var(--card)" stroke-width="4" stroke-linecap="round" opacity=".7"/>
  </svg>`;
}
const brandMark = () => `<svg class="brand-mark" viewBox="0 0 40 40" aria-hidden="true"><rect x="12" y="2.5" width="16" height="5" rx="1.8" fill="var(--accent)"/><path d="M9.5 9h21q3.5 0 3.5 3.5v19.5q0 4-4 4H10q-4 0-4-4V12.5Q6 9 9.5 9z" fill="var(--gold-bg)" stroke="var(--ink)" stroke-width="2.2"/><g font-family="var(--font-display)" font-weight="800" font-size="7.5" text-anchor="middle" fill="var(--card)"><g transform="rotate(4 20 19)"><rect x="15.5" y="14.5" width="9" height="9" rx="2" fill="var(--c2)"/><text x="20" y="21.6">a</text></g><g transform="rotate(-8 14.5 28)"><rect x="10" y="23.5" width="9" height="9" rx="2" fill="var(--c0)"/><text x="14.5" y="30.4">é</text></g><g transform="rotate(7 25.5 28.5)"><rect x="21" y="24" width="9" height="9" rx="2" fill="var(--c1)"/><text x="25.5" y="31">ß</text></g></g></svg>`;
function topBar(title, back) {
  const help = ["home", "kid", "parent"].includes(S.view) ? `<button class="btn-ghost btn-sm help-btn" data-act="help" aria-label="Uitleg: hoe werkt Woordjespot?">?</button>` : "";
  const right = S.view === "home" && isParent() ? `<div class="row" style="gap:6px;flex-wrap:nowrap">${help}<button class="btn-ghost btn-sm" data-act="open-parent">Beheer</button></div>` : help || `<span style="width:64px"></span>`;
  return `<div class="top">
    ${back ? `<button class="btn-ghost btn-sm" data-act="${back}">← Terug</button>` : `<div class="brand">${brandMark()}<h1>Woordjespot</h1></div>`}
    ${title ? `<h2 style="flex:1;text-align:center;font-size:1.1rem">${esc(title)}</h2>` : ""}
    ${right}
  </div>`;
}

/* ---------- schermen: welkom, inloggen, aansluiten ---------- */
function viewWelcome() {
  return `<div class="stack-lg">
    <div class="welcome-hero">${brandMark()}<h1>Woordjespot</h1><p class="lead">Oefen precies de woordjes van je toets.</p><p class="muted">Neem de woordenlijst van school in een paar tellen over en oefen precies wat je moet kennen. Voor Frans, Duits, Engels en meer.</p></div>
    <button class="btn-primary btn-block" style="--kid:var(--accent);min-height:56px;font-size:1.1rem" data-act="go-join">Ik heb een code</button>
    <button class="btn-block" data-act="go-auth">Ik ben ouder</button>
    <p class="small muted" style="text-align:center">Een ouder maakt het gezin aan en geeft de kinderen de gezinscode. Elk kind kiest daarna zelf een geheime code, dus kinderen hebben geen account nodig.</p>
    <button class="linkbtn" style="align-self:center" data-act="tour-open" data-v="parent">Hoe werkt Woordjespot? Bekijk de uitleg</button>
    <section class="card welcome-feats" aria-labelledby="wf-h">
      <h2 id="wf-h">Zo werkt het</h2>
      <ul>
        <li><b>Je eigen woordjes, in een paar tellen.</b> Typ of plak de lijst uit je boek of van de juf of meester, één woord met vertaling per regel. Geen kant-en-klare lijsten die net niet kloppen met wat je moet leren.</li>
        <li><b>Oefenen zoals jij wilt.</b> Met flitskaarten, kiezen of typen, van Nederlands naar de vreemde taal, andersom of door elkaar. Een vergeten accent of lidwoord telt als bijna goed.</li>
        <li><b>Sparen voor een prijs.</b> Elk goed antwoord levert punten op voor je spaarpot. Is de pot vol, dan krijg je de prijs die je ouder heeft gekozen. Samen sparen voor een gezinsuitje kan ook.</li>
      </ul>
    </section>
  </div>`;
}
function viewJoin() {
  return topBar("Code invullen", "welcome") + `<form class="stack-lg" data-form="join" autocomplete="off">
    <p>Vul de gezinscode in die je van je ouder hebt gekregen. Daarna tik je op je eigen naam en vul je je eigen geheime code in.</p>
    <input id="jcode" class="pin" style="letter-spacing:.2em;text-transform:uppercase" maxlength="10" value="${esc(S.joinCode)}" placeholder="ABC123" aria-label="Code" autocapitalize="characters">
    <button class="btn-primary btn-block" style="--kid:var(--accent)" type="submit" ${S.busy ? "disabled" : ""}>${S.busy ? "Even geduld…" : "Doe mee"}</button>
  </form>`;
}
function viewAuth() {
  const m = S.authMode;
  const title = m === "signup" ? "Account maken" : m === "reset" ? "Wachtwoord vergeten" : m === "newpass" ? "Nieuw wachtwoord" : "Inloggen";
  return topBar(title, m === "newpass" ? "" : "welcome") + `<form class="stack-lg" data-form="auth">
    ${m !== "newpass" ? `<div class="seg"><button type="button" data-act="auth-mode" data-v="login" aria-pressed="${m === "login"}">Inloggen</button><button type="button" data-act="auth-mode" data-v="signup" aria-pressed="${m === "signup"}">Account maken</button></div>` : ""}
    ${S.authMsg ? `<div class="card small">${esc(S.authMsg)}</div>` : ""}
    ${m !== "newpass" ? `<div class="field"><label class="label" for="email">E-mailadres</label><input id="email" type="email" autocomplete="email" required></div>` : ""}
    ${m !== "reset" ? `<div class="field"><label class="label" for="pass">${m === "newpass" ? "Nieuw wachtwoord" : "Wachtwoord"}</label><input id="pass" type="password" minlength="8" autocomplete="${m === "login" ? "current-password" : "new-password"}" required>${m !== "login" ? `<span class="small muted">Minstens 8 tekens.</span>` : ""}</div>` : ""}
    <button class="btn-primary btn-block" style="--kid:var(--accent)" type="submit" ${S.busy ? "disabled" : ""}>${S.busy ? "Even geduld…" : m === "signup" ? "Account maken" : m === "reset" ? "Stuur herstelmail" : m === "newpass" ? "Opslaan" : "Inloggen"}</button>
    ${m === "login" ? `<button type="button" class="linkbtn" data-act="auth-mode" data-v="reset">Wachtwoord vergeten?</button>` : ""}
  </form>`;
}
function viewSetup() {
  return `<div class="stack-lg">${topBar("Welkom!")}
    <form class="card stack" data-form="create">
      <h3>Nieuw gezin maken</h3>
      <div class="field"><label class="label" for="fname">Naam van het gezin</label><input id="fname" placeholder="Bijv. Familie Jansen" maxlength="40"></div>
      <div class="field"><label class="label" for="fpin">Pincode voor prijzen (4-8 cijfers)</label><input id="fpin" type="password" inputmode="numeric" maxlength="8" required>
        <span class="small muted">Op de telefoon van een kind vul je deze code in als je een prijs geeft.</span></div>
      <button class="btn-primary" style="--kid:var(--accent)" type="submit" ${S.busy ? "disabled" : ""}>Gezin maken</button>
    </form>
    <div class="footer"><button class="linkbtn" data-act="logout">Uitloggen</button></div>
  </div>`;
}

/* ---------- home ---------- */
function viewHome() {
  const st = settings();
  const cards = S.kids.map(k => {
    const p = prog(k.id), locked = myKid() && k.id !== myKid();
    return `<${locked ? "div" : "button"} class="kidcard${locked ? " locked" : ""}" ${locked ? "" : `data-act="pick-kid" data-id="${k.id}"`} ${kidStyle(k)}>
      ${avatarHtml(k, 56)}
      <div class="kc-body">
        <div class="row between"><h2>${esc(k.name)}</h2><span class="small"><span class="num" style="font-size:1.25rem">${p.points}</span><span class="muted"> / ${k.goal}</span></span></div>
        <div class="bar"><i style="width:${pct(p.points, k.goal)}%"></i></div>
        <div class="row between small"><span class="muted kc-prize">🎁 ${esc(k.prize || "nog niet gekozen")}</span><span class="tags">${(k.langs || []).map(l => `<span class="tag">${esc(LANGS[l]?.code || l)}</span>`).join("")}</span></div>
      </div>${locked ? "" : `<span class="kc-go" aria-hidden="true">${isDevice() && !isOpen(k.id) ? "🔒" : "›"}</span>`}
    </${locked ? "div" : "button"}>`;
  }).join("");
  const empty = !S.kids.length ? `<div class="card stack">${isParent()
    ? `<h3>Voeg je kinderen toe</h3><p class="muted">Begin met de kinderen die gaan oefenen. Daarna maak je hun woordenlijsten.</p><button class="btn-primary" style="--kid:var(--accent)" data-act="open-parent">Naar Beheer</button>`
    : `<p class="muted">Er zijn nog geen kinderen toegevoegd. Vraag papa of mama om dat te doen.</p>`}</div>` : "";
  const t = st.team, pot = teamPot();
  const team = t.enabled && S.kids.length > 1 ? `<div class="card stack" style="--kid:var(--gold)">
      <div class="row between"><div><div class="label">Samen-pot</div><h3>${esc(t.prize)}</h3></div><span class="num" style="font-size:1.4rem">${pot}<span class="muted small"> / ${t.goal}</span></span></div>
      <div class="bar gold"><i style="width:${pct(pot, t.goal)}%"></i></div>
      <p class="small muted">Elk punt dat jullie verdienen, gaat ook in deze pot. Help elkaar!</p>
      ${pot >= t.goal ? `<button class="btn-primary btn-block" style="background:var(--gold);color:#1a1209" data-act="claim-team">Samen-prijs claimen!</button>` : ""}
    </div>` : "";
  return topBar() + `<div class="stack-lg">${S.kids.length ? `<p class="muted">Wie gaat er oefenen?${isDevice() ? " Tik op je naam en vul je eigen code in." : ""}</p>` : ""}<div class="kids">${cards}</div>${empty}${team}
    <div class="footer small muted">${esc(S.family?.name || "")} · ${isParent() ? "ouder" : myKid() ? "telefoon van " + esc(kidById(myKid())?.name || "een kind") : "telefoon van een kind"} · <button class="linkbtn" data-act="ask-logout">Afmelden</button></div></div>`;
}

/* ---------- kind ---------- */
function viewKid() {
  const k = kidById(S.kidId); if (!k) { S.view = "home"; return viewHome(); }
  const p = prog(k.id), langs = k.langs?.length ? k.langs : ["en"];
  if (!langs.includes(S.sel.lang)) { S.sel.lang = langs[0]; S.sel.lists = null; }
  const L = LANGS[S.sel.lang] || LANGS.en;
  const lists = listsFor(k.id, S.sel.lang, true);
  if (!S.sel.lists || !S.sel.lists.every(id => S.lists[id] && S.lists[id].lang === S.sel.lang)) S.sel.lists = lists.length ? [lists[0].id] : [];
  const ready = k.goal > 0 && p.points >= k.goal, remaining = Math.max(0, k.goal - p.points);
  const capLeft = settings().dailyCap > 0 ? Math.max(0, settings().dailyCap - (p.day?.d === today() ? p.day.e : 0)) : null;
  const listHtml = lists.length ? lists.map(l => {
    const total = l.words?.length || 0, mastered = (l.words || []).filter(w => p.words[wkey(w, l.lang)]?.m).length;
    return `<label><input type="checkbox" id="l-${l.id}" data-act="toggle-list" data-id="${l.id}" ${S.sel.lists.includes(l.id) ? "checked" : ""}><span style="min-width:0;overflow-wrap:anywhere">${esc(l.title)}</span><span class="meta" aria-label="${mastered} van ${total} gekend"><span class="minibar"><i style="width:${pct(mastered, total)}%"></i></span>${mastered}/${total}</span></label>`;
  }).join("") : `<div class="card small muted">Er staan nog geen woordjes voor ${esc(L.name)} klaar. Vraag papa of mama om je woordenlijst toe te voegen.</div>`;
  const dirs = [["nl2vt", `NL → ${L.code}`], ["vt2nl", `${L.code} → NL`], ["mix", "Door elkaar"]];
  const modes = [["flash", "Flitsen", "opwarmen", 2], ["mc", "Kiezen", "4 opties", 5], ["type", "Typen", "echt kennen", 10]];
  const back = !myKid() ? "home" : "";
  const others = S.kids.filter(o => o.id !== k.id);
  const othersHtml = others.length ? `<section class="stack"><div class="label">Zo ver ${others.length > 1 ? "zijn de anderen" : "is " + esc(others[0].name)}</div>${others.map(o => {
    const q = prog(o.id), known = Object.values(q.words || {}).filter(w => w.m).length, td = q.day?.d === today() ? q.day.e : 0;
    return `<div class="card others" ${kidStyle(o)}><div class="row between">${`<div class="row" style="gap:10px">${avatarHtml(o, 32)}<b>${esc(o.name)}</b></div>`}<span class="small"><span class="num">${q.points}</span><span class="muted"> / ${o.goal}</span></span></div>
      <div class="bar"><i style="width:${pct(q.points, o.goal)}%"></i></div>
      <div class="small muted">${known} ${known === 1 ? "woord" : "woorden"} gekend · vandaag ${td} punten</div></div>`;
  }).join("")}</section>` : "";
  return `<div ${kidStyle(k)}>` + topBar("", back) + `<div class="stack-lg">
    <div class="hero">
      ${jarSVG(k, k.goal ? p.points / k.goal : 0)}
      <div class="stack" style="gap:4px">
        <div class="row" style="gap:10px"><button class="avatar-btn" data-act="pick-photo" aria-label="Eigen foto kiezen">${avatarHtml(k, 40)}<span class="edit">${S.photoBusy ? "…" : "✎"}</span></button><h2>Hoi ${esc(k.name)}!</h2></div>
        <div><span class="num bigpts">${p.points}</span> <span class="muted">/ ${k.goal} punten</span></div>
        <div class="bar"><i style="width:${pct(p.points, k.goal)}%"></i></div>
        <p class="small">${ready ? "Je pot is vol!" : `Nog <b>${remaining}</b> tot 🎁 <b>${esc(k.prize)}</b>`}</p>
      </div>
    </div>
    ${isParent() ? `<div class="card small">Je bekijkt dit scherm als <b>ouder</b>. Oefen je hier, dan tellen de punten en woorden voor ${esc(k.name)}.</div>` : ""}
    ${ready ? `<div class="prize-ready stack"><h3>Gefeliciteerd, je hebt genoeg punten!</h3><p>${isParent() ? "Geef de prijs:" : "Laat papa of mama de pincode invullen, dan krijg je:"} <b>${esc(k.prize)}</b></p><button class="btn-primary" style="background:var(--gold);color:#1a1209" data-act="claim-kid">Prijs claimen</button></div>` : ""}
    ${capLeft === 0 && !ready ? `<div class="card small"><b>Je hebt vandaag al ${settings().dailyCap} punten verdiend, het maximum!</b> Oefenen mag nog steeds. Raak je punten kwijt door een fout antwoord, dan kun je die vandaag weer terugverdienen.</div>` : ""}
    ${langs.length > 1 ? `<div class="seg">${langs.map(l => `<button data-act="set-lang" data-v="${l}" aria-pressed="${S.sel.lang === l}">${esc(LANGS[l]?.name || l)}</button>`).join("")}</div>` : ""}
    <section class="stack"><div class="label">Welke woorden?</div><div class="listpick">${listHtml}</div></section>
    <section class="stack"><div class="label">Hoe wil je oefenen?</div>
      <div class="modes">${modes.map(([m, t, s, pt]) => `<button class="mode" data-act="set-mode" data-v="${m}" aria-pressed="${S.sel.mode === m}"><em>${pt} pt</em><b>${t}</b><span>${s}</span></button>`).join("")}</div>
      <div class="seg">${dirs.map(([d, t]) => `<button data-act="set-dir" data-v="${d}" aria-pressed="${S.sel.dir === d}">${t}</button>`).join("")}</div>
    </section>
    <details class="card small"><summary>Hoe verdien je punten?</summary><ul class="history" style="margin-top:8px">
      <li>Goed = punten erbij. Fout bij Kiezen of Typen = een paar eraf, nooit onder nul.</li>
      <li>🔥 5 goed op rij = dubbele punten.</li>
      <li>Eerst fout en daarna 3× goed = +15 bonus.</li>
      <li>De bonussen en "gekend" tellen bij Kiezen en Typen. Bij Flitsen kijk je jezelf na, daarom telt dat niet mee.</li>
      ${capLeft !== null && capLeft > 0 ? `<li>Vandaag kun je nog ${capLeft} punten verdienen.</li>` : ""}
      ${p.bestStreak ? `<li>Jouw langste reeks: ${p.bestStreak} goed op rij.</li>` : ""}</ul></details>
    <div class="sticky-start"><button class="btn-primary btn-block" style="font-size:1.15rem;min-height:56px" data-act="start" ${S.sel.lists.length ? "" : "disabled"}>Start rondje${S.sel.lists.length > 1 ? ` · ${S.sel.lists.length} lijsten` : ""}</button></div>
    ${othersHtml}
    ${p.claims?.length ? `<section class="stack"><div class="label">Verdiende prijzen</div><ul class="history small">${p.claims.slice(-5).reverse().map(c => `<li>${esc(c.prize)} <span class="muted">(${esc(c.at)})</span></li>`).join("")}</ul></section>` : ""}
    ${!back ? `<div class="footer small muted"><button class="linkbtn" data-act="ask-logout">Afmelden</button></div>` : ""}
  </div></div>`;
}

/* ---------- oefenen ---------- */
const wkey = (w, lang) => (lang || "") + ":" + String(w.vt || "").trim().toLowerCase();
const ARTICLES = /^(le|la|les|un|une|des|du|der|die|das|den|dem|ein|eine|einen|the|a|an|to|el|los|las|una|de|het|een)\s+|^l'/i;
function norm(s) { return String(s || "").toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").replace(/[.!?;:]+$/g, "").trim(); }
function noAccents(s) { return norm(s).replace(/ß/g, "ss").normalize("NFD").replace(/[̀-ͯ]/g, ""); }
function variants(answer) {
  const base = String(answer || ""), out = new Set();
  const parts = base.split(/\s*[\/;]\s*|\s*,\s*(?=\S)/).filter(Boolean);
  for (const p of parts.concat([base])) { out.add(norm(p)); out.add(norm(p.replace(/\([^)]*\)/g, ""))); out.add(norm(p.replace(/[()]/g, ""))); }
  return [...out].filter(Boolean);
}
function check(typed, answer) {
  const t = norm(typed); if (!t) return "bad";
  const vs = variants(answer);
  if (vs.includes(t)) return "good";
  if (vs.some(v => noAccents(v) === noAccents(t))) return "near-accent";
  if (vs.some(v => noAccents(v.replace(ARTICLES, "")) === noAccents(t.replace(ARTICLES, "")))) return "near-article";
  return "bad";
}
function buildQueue(kid) {
  const p = prog(kid), lang = S.sel.lang, words = [];
  for (const id of S.sel.lists) for (const w of (S.lists[id]?.words || [])) if (w.nl && w.vt) words.push(w);
  const uniq = [...new Map(words.map(w => [norm(w.vt) + "|" + norm(w.nl), w])).values()];
  const pool = uniq.map(w => { const st = p.words[wkey(w, lang)] || {}; return { w, weight: st.m ? 1 : 3 + (st.w || 0) * 2 + Math.min(4, st.fl || 0) }; });
  const n = Math.min(10, pool.length), out = [];
  while (out.length < n && pool.length) {
    const sum = pool.reduce((s, x) => s + x.weight, 0); let r = Math.random() * sum, i = 0;
    for (; i < pool.length; i++) { r -= pool[i].weight; if (r <= 0) break; }
    out.push(pool.splice(Math.min(i, pool.length - 1), 1)[0].w);
  }
  return { all: uniq, queue: out.map(w => ({ w, dir: S.sel.dir === "mix" ? pick(["nl2vt", "vt2nl"]) : S.sel.dir })) };
}
function startPractice() {
  const { all, queue } = buildQueue(S.kidId);
  if (!queue.length) { toast("Deze lijst heeft nog geen woorden"); return; }
  let mode = S.sel.mode;
  if (mode === "mc" && all.length < 4) { mode = "type"; toast("Te weinig woorden om te kiezen, we gaan typen"); }
  S.practice = { lang: S.sel.lang, mode, all, queue, i: 0, pts: 0, good: 0, bad: 0, streak: 0, best: 0, mastered: 0, state: "ask", fb: null, flipped: false, hint: false, capped: false, last: Date.now() };
  prepQ(); S.view = "practice"; render(); scrollTo(0, 0); focusAnswer();
}
function cur() { const P = S.practice, q = P.queue[P.i]; return { q, prompt: q.dir === "nl2vt" ? q.w.nl : q.w.vt, answer: q.dir === "nl2vt" ? q.w.vt : q.w.nl }; }
// Betekenissen van een vraagwoord, zonder haakjes weg te halen: "zij zijn (m)" en "zij zijn (v)" blijven verschillend
const senses = s => new Set(String(s || "").split(/\s*[\/;,]\s*/).map(norm).filter(Boolean));
// Andere woorden in dezelfde lijsten met (deels) hetzelfde vraagwoord, bijv. geweldig = formidable / génial / superbe
function synonyms(q) {
  const P = S.practice, from = q.dir === "nl2vt" ? "nl" : "vt", to = q.dir === "nl2vt" ? "vt" : "nl";
  const mine = senses(q.w[from]);
  return P.all.filter(w => w !== q.w && [...senses(w[from])].some(s => mine.has(s))).map(w => w[to]);
}
function prepQ() {
  const P = S.practice; P.state = "ask"; P.fb = null; P.flipped = false; P.hint = false;
  if (P.mode === "mc") {
    const { q, answer } = cur(), field = q.dir === "nl2vt" ? "vt" : "nl";
    const alsoRight = new Set(synonyms(q).map(norm));
    const others = shuffle(P.all.filter(w => norm(w[field]) !== norm(answer) && !alsoRight.has(norm(w[field])))).slice(0, 3).map(w => w[field]);
    P.choices = shuffle([answer, ...others]);
  }
}
const BASE = { flash: { good: 2, bad: 0 }, mc: { good: 5, bad: -1 }, type: { good: 10, near: 6, bad: -2 } };
// Oefentijd: de tijd sinds het vorige antwoord (of de start), hooguit 90 seconden per antwoord,
// zodat een telefoon die openstaat terwijl het kind iets anders doet niet meetelt.
const MAX_SECS = 90;
function award(result) {
  const P = S.practice, kid = S.kidId, p = prog(kid), { q } = cur();
  const key = wkey(q.w, P.lang), st = (p.words[key] ||= { s: 0, c: 0, w: 0 });
  const ok = result !== "bad";
  // Flitsen kijkt het kind zelf na: telt niet mee voor de reeks, de bonussen of "gekend"
  const flash = P.mode === "flash";
  let delta = ok ? (result === "near" ? BASE[P.mode].near : BASE[P.mode].good) : BASE[P.mode].bad;
  const notes = [];
  if (flash) {
    if (ok) { P.good++; if (st.m) delta = Math.ceil(delta / 2); st.fl = Math.max(0, (st.fl || 0) - 1); }
    else { P.bad++; st.fl = (st.fl || 0) + 1; }   // vaker terug in de rondjes
  } else if (ok) {
    P.streak++; P.best = Math.max(P.best, P.streak); P.good++;
    if (st.m && delta > 0) delta = Math.ceil(delta / 2);
    if (P.streak >= 5 && delta > 0) { delta *= 2; notes.push(`🔥 ${P.streak} op rij: dubbele punten`); }
    st.s++; st.c++;
    if (st.s >= 3 && !st.m) {
      st.m = true; P.mastered++;
      if (st.w > 0 && !st.b) { st.b = true; delta += 15; notes.push("Comeback-bonus +15: dit woord ken je nu!"); }
      else notes.push("Dit woord ken je nu!");
    }
  } else { P.streak = 0; P.bad++; st.s = 0; st.w++; st.m = false; }
  if (p.day?.d !== today()) p.day = { d: today(), e: 0 };
  const dayBefore = p.day.e;
  if (settings().dailyCap > 0) {
    const left = Math.max(0, settings().dailyCap - p.day.e);
    if (left === 0 && delta > 0) {
      delta = 0;
      if (!P.capped) { notes.push("Dagmaximum bereikt. Punten die je vandaag kwijtraakt, kun je wel terugverdienen."); P.capped = true; }
    } else if (delta > left) { delta = left; notes.push("Nu heb je het dagmaximum gehaald! Morgen weer punten."); P.capped = true; }
    if (delta > 0) p.day.e += delta;
  }
  const before = p.points;
  p.points = Math.max(0, p.points + delta);
  const real = p.points - before;
  // Punten die eraf gaan, mag je dezelfde dag terugverdienen: de dagteller telt netto (net als op de server)
  if (settings().dailyCap <= 0 && real > 0) p.day.e += real;
  if (real < 0) p.day.e = Math.max(0, p.day.e + real);
  if (real > 0) p.total += real;
  p.teamEarned = Math.max(0, (p.teamEarned || 0) + real);
  p.bestStreak = Math.max(p.bestStreak || 0, P.best);
  P.pts += real;
  const now = Date.now(), secs = Math.round(Math.min(MAX_SECS, Math.max(0, (now - (P.last || now)) / 1000))); P.last = now;
  p.time = (p.time || 0) + secs;
  (p.timeDays ||= {})[today()] = (p.timeDays[today()] || 0) + secs;
  addPending(kid, real, p.day.e - dayBefore, key, st, secs);
  saveProgress(kid);
  return { delta: real, notes };
}
function answer(result, given) {
  const P = S.practice; if (P.state !== "ask") return;
  const L = LANGS[P.lang] || LANGS.en;
  let kind = result, msg;
  if (result === "near-accent") { kind = "near"; msg = "Bijna! Let op de accenten of de ß."; }
  else if (result === "near-article") { kind = "near"; msg = "Bijna! Vergeet het lidwoord niet."; }
  else if (result === "good" && P.hint && P.mode === "type") { kind = "near"; msg = "Goed, met hint."; }
  else if (result === "good") msg = pick(L.good.concat(["Goed zo!", "Knap!"]));
  else msg = pick(["Helaas", "Net niet", "Oeps"]);
  const r = award(kind === "near" ? "near" : kind === "good" ? "good" : "bad");
  P.state = "answered"; P.fb = { kind: kind === "good" ? "ok" : kind === "near" ? "near" : "no", msg, delta: r.delta, notes: r.notes, given };
  render();
  if (kind === "good" && !r.notes.length && P.mode === "mc") { clearTimeout(P.t); P.t = setTimeout(() => { if (S.practice === P && P.state === "answered") next(); }, 1100); }
  else document.querySelector('[data-act="next"]')?.focus();
}
function next() {
  const P = S.practice; clearTimeout(P.t);
  if (P.i + 1 >= P.queue.length) { S.view = "done"; render(); celebrate(P.good >= P.queue.length * 0.7 ? 140 : 60); return; }
  P.i++; prepQ(); render(); focusAnswer();
}
function hintText(ans) {
  const first = String(ans).split(/\s*[\/;]\s*/)[0].trim();
  const m = first.match(ARTICLES), art = m ? m[0] : "";
  return art + first.slice(art.length, art.length + 2) + "…";
}
function focusAnswer() { document.getElementById("ans")?.focus(); }

function viewPractice() {
  const P = S.practice, k = kidById(S.kidId), L = LANGS[P.lang] || LANGS.en, { q, prompt, answer: ans } = cur();
  const toLang = q.dir === "nl2vt" ? L.name : "Nederlands";
  let body = "";
  if (P.mode === "flash") {
    const back = `<div class="flip pop"><div><div class="muted small">${esc(prompt)}</div><div class="qword">${esc(ans)}</div></div></div>`;
    body = P.state === "ask" && !P.flipped
      ? `<div class="flip"><div class="qword">${esc(prompt)}</div></div><button class="btn-primary btn-block" data-act="flip">Draai om</button>`
      : P.state === "ask" ? back + `<div class="grid2"><button class="btn-ghost" data-act="flash-no">Wist ik nog niet</button><button class="btn-primary" data-act="flash-yes">Wist ik!</button></div>` : back;
  } else if (P.mode === "mc") {
    body = `<div class="qword">${esc(prompt)}</div><div class="choices">${P.choices.map((c, i) => {
      let cls = "";
      if (P.state === "answered") { if (norm(c) === norm(ans)) cls = "ok"; else if (P.fb?.given === c) cls = "no"; }
      return `<button class="choice ${cls}" data-act="choose" data-i="${i}" ${P.state === "answered" ? "disabled" : ""}>${esc(c)}</button>`;
    }).join("")}</div>`;
  } else {
    const keys = q.dir === "nl2vt" ? L.keys : [];
    body = `<div class="qword">${esc(prompt)}</div>
      <form data-form="type" class="stack" autocomplete="off">
        <input id="ans" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Typ in het ${esc(toLang)}" ${P.state === "answered" ? "disabled" : ""} value="${esc(P.fb?.given || "")}">
        ${keys.length && P.state === "ask" ? `<div class="keys">${keys.map(c => `<button type="button" data-act="key" data-c="${esc(c)}">${esc(c)}</button>`).join("")}</div>` : ""}
        ${P.state === "ask" ? `<div class="hintrow"><button type="button" class="btn-ghost" data-act="hint" ${P.hint ? "disabled" : ""}>${P.hint ? `Hint: ${esc(hintText(ans))}` : "Hint"}</button><button class="btn-primary" type="submit">Check</button></div>` : ""}
      </form>`;
  }
  const fb = P.fb ? `<div class="fb ${P.fb.kind} pop">${esc(P.fb.msg)} <span class="pts-pop">${P.fb.delta > 0 ? "+" + P.fb.delta : P.fb.delta < 0 ? P.fb.delta : ""}</span>
      ${P.fb.kind !== "ok" ? `<span class="ans">Het juiste antwoord: <b>${esc(ans)}</b></span>` : ""}
      ${P.fb.notes.map(n => `<span class="ans">${esc(n)}</span>`).join("")}</div>` : "";
  return `<div ${kidStyle(k)} class="stack-lg">
    <div class="ptop"><button class="btn-ghost btn-sm" data-act="quit" aria-label="Stoppen">✕</button><div class="bar"><i style="width:${pct(P.i + (P.state === "answered" ? 1 : 0), P.queue.length)}%"></i></div><span class="num small">${P.i + 1}/${P.queue.length}</span>${P.streak >= 2 ? `<span class="streak">🔥${P.streak}</span>` : ""}<span class="num pts-chip">${P.pts > 0 ? "+" : ""}${P.pts}</span></div>
    <div class="qcard">
      <div class="label">${P.mode === "flash" ? "Weet je het?" : `Vertaal naar het ${esc(toLang)}`}</div>
      ${body}${fb}
      ${P.state === "answered" ? `<button class="btn-primary btn-block" data-act="next">${P.i + 1 >= P.queue.length ? "Klaar!" : "Volgende"}</button>` : ""}
    </div>
  </div>`;
}
function viewDone() {
  const P = S.practice, k = kidById(S.kidId), p = prog(k.id);
  const remaining = Math.max(0, k.goal - p.points), score = P.good / P.queue.length;
  const title = score === 1 ? "Foutloos!" : score >= .7 ? "Goed gedaan!" : "Lekker geoefend!";
  return `<div ${kidStyle(k)} class="stack-lg">${topBar("", "kid")}
    <div class="card stack" style="text-align:center">
      <h1>${title}</h1>
      <div><span class="num bigpts" style="color:var(--kid)">${P.pts > 0 ? "+" : ""}${P.pts}</span> <span class="muted">punten</span></div>
      <p>${P.good} van de ${P.queue.length} goed${P.best >= 3 ? ` · langste reeks ${P.best}` : ""}${P.mastered ? ` · ${P.mastered} ${P.mastered === 1 ? "woord" : "woorden"} nu gekend` : ""}</p>
      <div class="bar"><i style="width:${pct(p.points, k.goal)}%"></i></div>
      <p class="small">${remaining ? `Nog ${remaining} punten tot ${esc(k.prize)}` : "Je pot is vol! Claim je prijs."}</p>
    </div>
    <div class="grid2"><button class="btn-ghost" data-act="kid">Terug</button><button class="btn-primary" data-act="start">Nog een rondje</button></div>
  </div>`;
}

/* ---------- beheer (alleen ouders) ---------- */
function kidCodeHtml(k, dis) {
  if (!S.hasPin) return `<div class="small muted">Geheime code: draai eerst de nieuwe database-opzet (supabase/schema.sql).</div>`;
  const has = S.hasPin.has(k.id);
  return `<div class="field"><span class="label">Geheime code van ${esc(k.name)}</span>
    <div class="row between"><span>${has ? "✓ Gekozen" : "Nog niet gekozen"}</span>${has ? `<button class="btn-sm btn-ghost" data-act="reset-kid-pin" data-id="${k.id}" ${dis}>${S.confirmKidPin === k.id ? "Echt wissen?" : "Code wissen"}</button>` : ""}</div>
    <p class="small muted">${has
      ? `${esc(k.name)} vult deze code (4 cijfers) in na het tikken op de eigen naam. Vergeten of weet een ander hem? Wis de code; dan kiest ${esc(k.name)} de volgende keer een nieuwe.`
      : `${esc(k.name)} kiest zelf een code van 4 cijfers bij de eerste keer oefenen op een telefoon of tablet met de gezinscode.`}</p></div>`;
}
function devicesHtml(dis) {
  const n = S.deviceCount, list = S.devices;
  let rows = "";
  if (list === undefined) rows = `<p class="small muted">Laden…</p>`;
  else if (list === null) rows = `<p class="small muted">Nu aangemeld: ${n ?? "…"} ${n === 1 ? "telefoon" : "telefoons"}. Draai de nieuwe database-opzet (supabase/schema.sql) om te zien welke telefoons het zijn.</p>`;
  else if (!list.length) rows = `<p class="small muted">Er is nog geen telefoon gekoppeld. Geef de kinderen de gezinscode (hierboven).</p>`;
  else {
    const order = id => { const i = S.kids.findIndex(k => k.id === id); return i < 0 ? 999 : i; };
    rows = [...list].sort((a, b) => order(a.kid_id) - order(b.kid_id) || String(a.since).localeCompare(String(b.since))).map(d => {
      const kid = d.role === "kid" ? kidById(d.kid_id) : null;
      const open = (d.unlocked || []).map(id => kidById(id)?.name).filter(Boolean);
      const who = d.role === "kid" ? (kid ? "Oefent alleen voor " + esc(kid.name) + " (oude eigen code)" : "Oefent voor een verwijderd kind")
        : "Gezinscode" + (open.length ? " · nu open voor " + esc(open.join(" en ")) : " · geen kind open");
      const icon = /computer|Mac|Chromebook/.test(d.device || "") ? "💻" : /iPad|tablet/.test(d.device || "") ? "📲" : "📱";
      const title = d.label || d.device || "Onbekend toestel";
      const sub = [d.label && d.device ? esc(d.device) : "", d.device ? "" : "nog niet geopend sinds de laatste update",
        "gekoppeld " + esc(fmtWhen(d.since)), d.seen ? "laatst gebruikt " + esc(fmtWhen(d.seen)) : ""].filter(Boolean).join(" · ");
      return `<div class="lrow devrow"><span class="devicon" aria-hidden="true">${icon}</span><div class="t"><b>${esc(title)}</b>
          <span class="small">${who}</span><span class="small muted" style="display:block">${sub}</span>
          <details><summary class="small">Naam geven</summary><div class="grid2" style="margin-top:6px"><input id="dl-${d.id}" maxlength="40" value="${esc(d.label || "")}" placeholder="Bijv. telefoon van ${esc(kid?.name || "Sam")}" aria-label="Naam voor deze telefoon"><button class="btn-sm" data-act="label-device" data-dev="${d.id}" ${dis}>Opslaan</button></div></details></div>
        <button class="btn-sm btn-danger" data-act="remove-device" data-dev="${d.id}" ${dis}>${S.confirmDev === d.id ? "Echt ontkoppelen?" : "Ontkoppelen"}</button></div>`;
    }).join("");
  }
  return `<div class="card stack"><h3>Telefoons van de kinderen</h3>
    <div>${rows}</div>
    <p class="small muted">Een ontkoppelde telefoon kan niet meer oefenen tot de gezinscode opnieuw is ingevuld. Is de gezinscode uitgelekt? Maak dan hierboven een nieuwe. Weet iemand de geheime code van een kind? Wis die bij Kinderen.</p>
    ${n > 1 ? `<button class="btn-sm btn-danger" data-act="kick-devices" ${dis}>${S.confirmKick ? "Echt allemaal ontkoppelen?" : "Alle kindertelefoons ontkoppelen"}</button>` : ""}</div>`;
}
function viewParent() {
  const st = settings(), dis = S.busy ? "disabled" : "";
  const tabs = [["kids", "Kinderen"], ["lists", "Woordenlijsten"], ["settings", "Instellingen"]];
  let body = "";
  if (S.parentTab === "kids") {
    body = S.kids.map(k0 => {
      const k = kidEdit(k0), p = prog(k.id);
      return `<div class="card stack" ${kidStyle(k)}>
        <div class="row between"><div class="row">${avatarHtml(k, 40)}<h3>${esc(k.name)}</h3></div><span class="num">${p.points} pt</span></div>
        ${timeHtml(p)}
        <div class="grid2">
          <div class="field"><label class="label" for="n-${k.id}">Naam</label><input id="n-${k.id}" value="${esc(k.name)}" maxlength="30"></div>
          <div class="field"><label class="label" for="g-${k.id}">Punten nodig</label><input id="g-${k.id}" type="number" min="10" step="10" inputmode="numeric" value="${k.goal}"></div>
        </div>
        <div class="field"><label class="label" for="pr-${k.id}">Prijs</label><input id="pr-${k.id}" value="${esc(k.prize)}" maxlength="80"></div>
        <div class="field"><span class="label">Vakken</span><div class="langchecks">${Object.entries(LANGS).map(([c, L]) => `<label><input type="checkbox" id="lg-${k.id}-${c}" ${k.langs?.includes(c) ? "checked" : ""}> ${L.name}</label>`).join("")}</div></div>
        <div class="field"><span class="label">Kleur</span><div class="swatches">${Array.from({ length: COLORS }, (_, i) => `<button type="button" data-act="color" data-id="${k.id}" data-v="${i}" aria-pressed="${(k.color || 0) === i}" style="background:var(--c${i})" aria-label="Kleur ${i + 1}"></button>`).join("")}</div></div>
        <div class="field"><span class="label">Plaatje ${k.photo ? "(nu een eigen foto)" : ""}</span><div class="avatars">${AVATARS.map(a => `<button type="button" data-act="avatar" data-id="${k.id}" data-v="${a}" aria-pressed="${!k.photo && k.avatar === a}" aria-label="Kies ${a}">${a}</button>`).join("")}</div>
          <p class="small muted">${esc(k.name)} kan zelf een foto kiezen door in het eigen scherm op het plaatje te tikken.${k.photo ? " Een plaatje hier kiezen haalt de foto weg." : ""}</p></div>
        <div class="row"><span class="label">Punten</span>
          <button class="btn-sm" data-act="adj" data-id="${k.id}" data-v="-10" ${dis}>−10</button>
          <button class="btn-sm" data-act="adj" data-id="${k.id}" data-v="10" ${dis}>+10</button>
          <button class="btn-sm" data-act="adj" data-id="${k.id}" data-v="50" ${dis}>+50</button>
          <button class="btn-sm btn-danger" data-act="adj-reset" data-id="${k.id}" ${dis}>Op 0</button></div>
        <p class="small muted" style="margin-top:-6px">Punten bijgeven of afhalen telt niet mee voor de samen-pot.</p>
        ${kidCodeHtml(k, dis)}
        ${p.claims?.length ? `<div class="small"><span class="label">Gekregen prijzen</span><ul class="history">${p.claims.slice(-5).reverse().map(c => `<li>${esc(c.prize)} <span class="muted">(${esc(c.at)})</span></li>`).join("")}</ul></div>` : ""}
        ${kidDirty(k0) ? `<p class="small"><b>Nog niet opgeslagen.</b> Tik op Opslaan om de wijzigingen te bewaren.</p>` : ""}
        <div class="grid2"><button class="btn-danger" data-act="del-kid" data-id="${k.id}" ${dis}>${S.confirmDel === k.id ? "Echt verwijderen?" : "Verwijderen"}</button><button class="btn-primary" data-act="save-kid" data-id="${k.id}" ${dis}>Opslaan</button></div>
      </div>`;
    }).join("") + `<button class="btn-block" data-act="add-kid" ${dis}>+ Kind toevoegen</button>`;
  } else if (S.parentTab === "lists") {
    const used = [...new Set(S.kids.flatMap(k => k.langs || []).concat(Object.values(S.lists).map(l => l.lang)))].filter(l => LANGS[l]);
    body = (used.length ? used : ["en"]).map(lang => {
      const L = LANGS[lang], ls = Object.values(S.lists).filter(l => l.lang === lang).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      return `<div class="card stack">
        <div class="row between"><h3>${esc(L.name)}</h3><button class="btn-primary btn-sm" style="--kid:var(--accent)" data-act="new-list" data-lang="${lang}">+ Nieuwe lijst</button></div>
        <div>${ls.length ? ls.map(l => `<div class="lrow"><div class="t"><b>${esc(l.title)}</b><span class="small muted">${l.words?.length || 0} woorden · ${l.kid_id ? esc(kidById(l.kid_id)?.name || "?") : "alle kinderen"}${l.active === false ? " · verborgen" : ""}</span></div>
          <button class="btn-sm btn-ghost" data-act="toggle-active" data-id="${l.id}" ${dis}>${l.active === false ? "Tonen" : "Verbergen"}</button>
          <button class="btn-sm" data-act="edit-list" data-id="${l.id}">Bewerk</button></div>`).join("") : `<p class="small muted">Nog geen lijsten.</p>`}</div>
      </div>`;
    }).join("") + `<p class="small muted">Tip: verberg oude lijsten na de toets, dan oefenen ze alleen wat nu belangrijk is.</p>`;
  } else {
    const t = st.team;
    body = `<div class="card stack"><h3>Gezinscode voor de kinderen</h3>
        <div class="code">${esc(S.codes?.join_code || "…")}</div>
        <p class="small muted">Met de gezinscode doet een telefoon of tablet mee en ziet hij alle kinderen. Om te oefenen tikt een kind op de eigen naam en vult het de eigen <b>geheime code</b> in (4 cijfers, de eerste keer kiest het kind die zelf). Zo kan niemand voor een ander oefenen. Met ← Terug gaat de naam weer op slot.</p>
        <p class="small muted">Op de telefoon: open <b>${esc(SITE.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</b>, tik op "Ik heb een code" en vul de code in. Of stuur deze link:</p>
        <div class="row"><input id="joinlink" readonly value="${esc(SITE + "#code=" + (S.codes?.join_code || ""))}"><button class="btn-sm" data-act="copy" data-target="joinlink">Kopieer</button></div>
        <details><summary class="small">Zelf een code kiezen</summary>
          <div class="stack" style="margin-top:8px">
            <p class="small muted">6 tot 10 letters of cijfers. Kies iets wat niet makkelijk te raden is, want met deze code kom je in jullie gezin. Telefoons die al meedoen blijven aangemeld.</p>
            <div class="grid2"><input id="own-code" maxlength="10" placeholder="Bijv. TIJGER77" aria-label="Eigen gezinscode" autocapitalize="characters" style="text-transform:uppercase"><button data-act="set-join-code" ${dis}>Code instellen</button></div>
          </div></details>
        <button class="btn-sm btn-ghost" data-act="new-codes" ${dis}>${S.confirmCodes ? "Echt een nieuwe gezinscode maken?" : "Nieuwe gezinscode laten maken"}</button></div>
      <div class="card stack"><h3>Twee ouders</h3>
        <p class="small muted">Wil de andere ouder ook beheren? Log dan op die telefoon in met hetzelfde e-mailadres en wachtwoord als jij.</p></div>
      <div class="card stack"><h3>Gezin</h3>
        <div class="field"><label class="label" for="fam-name">Naam</label><input id="fam-name" value="${esc(S.family.name)}" maxlength="40"></div>
        <div class="field"><label class="label" for="cap">Maximaal te verdienen punten per kind per dag (0 = geen maximum)</label><input id="cap" type="number" min="0" step="10" inputmode="numeric" value="${st.dailyCap}"></div>
        <h3>Samen-pot</h3>
        <label class="switch"><input type="checkbox" id="t-on" ${t.enabled ? "checked" : ""}> Samen-pot gebruiken (bij 2 of meer kinderen)</label>
        <div class="grid2"><div class="field"><label class="label" for="t-prize">Samen-prijs</label><input id="t-prize" value="${esc(t.prize)}"></div>
        <div class="field"><label class="label" for="t-goal">Punten nodig (samen)</label><input id="t-goal" type="number" min="10" step="10" inputmode="numeric" value="${t.goal}"></div></div>
        <div class="row between"><p class="small muted">Nu in de pot: ${teamPot()} punten.</p><button class="btn-sm btn-danger" data-act="reset-team" ${dis}>${S.confirmTeam ? "Echt op 0?" : "Samen-pot op 0"}</button></div>
        <h3>Mail als een doel gehaald is</h3>
        <label class="switch"><input type="checkbox" id="g-mail" ${st.goalMail !== false ? "checked" : ""}> Mail sturen als een kind het puntendoel haalt of de samen-pot vol is</label>
        <p class="small muted">De mail gaat naar het e-mailadres waarmee je inlogt, één keer per keer dat een pot vol raakt.</p>
        <button class="btn-primary" style="--kid:var(--accent)" data-act="save-settings" ${dis}>Opslaan</button></div>
      <div class="card stack"><h3>Pincode voor prijzen</h3>
        <p class="small muted">Nodig als een kind op de eigen telefoon een prijs claimt. Na 5 foute pogingen kan er 15 minuten geen prijs geclaimd worden.</p>
        <div class="grid2"><input id="newpin" type="password" inputmode="numeric" maxlength="8" placeholder="Nieuwe code (4-8 cijfers)" aria-label="Nieuwe pincode"><button data-act="save-pin" ${dis}>Wijzig code</button></div></div>
      ${devicesHtml(dis)}
      <div class="footer"><button class="linkbtn" data-act="ask-logout">Uitloggen</button></div>`;
  }
  return `<div style="--kid:var(--accent)">` + topBar("Beheer", "home") + `<div class="stack-lg">
    <div class="ptabs">${tabs.map(([t, n]) => `<button class="btn-sm" data-act="ptab" data-v="${t}" aria-pressed="${S.parentTab === t}">${n}</button>`).join("")}</div>
    ${body}</div></div>`;
}

/* ---------- oefentijd (Beheer → Kinderen) ---------- */
function fmtDur(secs) {
  const m = Math.round((secs || 0) / 60);
  if (m < 60) return m + " min";
  return Math.floor(m / 60) + " u" + (m % 60 ? " " + (m % 60) + " min" : "");
}
const dayKey = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
function timeHtml(p) {
  const days = p.timeDays || {}, now = new Date(), last7 = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i); last7.push({ d, s: days[dayKey(d)] || 0 }); }
  const week = last7.reduce((a, x) => a + x.s, 0), max = Math.max(...last7.map(x => x.s), 1);
  const names = ["zo", "ma", "di", "wo", "do", "vr", "za"];
  return `<div class="stack" style="gap:6px"><span class="label">Oefentijd</span>
    <div class="timestats small"><span>Vandaag <b>${fmtDur(last7[6].s)}</b></span><span>Laatste 7 dagen <b>${fmtDur(week)}</b></span><span>Totaal <b>${fmtDur(p.time)}</b></span></div>
    <div class="timebars" role="img" aria-label="Oefentijd per dag, laatste 7 dagen">${last7.map((x, i) => `<div class="tb" title="${names[x.d.getDay()]}: ${fmtDur(x.s)}"><span class="tb-v small">${x.s >= 30 ? Math.round(x.s / 60) : ""}</span><span class="tb-bar" style="height:${x.s ? Math.max(4, Math.round(x.s / max * 44)) : 2}px"></span><span class="tb-d small muted">${i === 6 ? "nu" : names[x.d.getDay()]}</span></div>`).join("")}</div>
    <p class="small muted" style="margin:0">Minuten per dag. Pauzes tellen niet mee (hooguit anderhalve minuut per woord). Bijgehouden sinds 6 november 2026.</p></div>`;
}

function openEdit(id, imp) {
  if (id) {
    const l = S.lists[id];
    S.edit = { id, kid: l.kid_id || "", lang: l.lang, title: l.title, words: clone(l.words || []), active: l.active };
  } else {
    const lang = imp?.lang || S.newLang || "en";
    const who = S.kids.filter(k => k.langs?.includes(lang));
    const named = imp?.kidName ? S.kids.find(k => k.name.trim().toLowerCase() === imp.kidName.toLowerCase()) : null;
    const kid = named ? named.id : imp?.kidName ? "" : who.length === 1 ? who[0].id : "";
    S.edit = { id: null, kid, lang, title: imp?.title || "", words: imp?.words?.length ? imp.words : [{ nl: "", vt: "" }], active: true, imported: !!imp, kidMiss: imp?.kidName && !named ? imp.kidName : null };
  }
  S.view = "edit"; render(); scrollTo(0, 0);
}
function viewEdit() {
  const E = S.edit, L = LANGS[E.lang] || LANGS.en, isNew = !E.id;
  return `<div style="--kid:var(--accent)">` + topBar(isNew ? "Nieuwe lijst" : "Lijst bewerken", "parent") + `<div class="stack-lg">
    ${E.imported ? `<div class="card small"><b>${E.words.length} woordjes klaargezet vanuit de scanner.</b> Kijk ze even na en tik op Opslaan.${E.kidMiss ? ` Ik vond geen kind met de naam "${esc(E.kidMiss)}"; kies hieronder voor wie de lijst is.` : ""}</div>` : ""}
    <div class="field"><label class="label" for="ltitle">Naam van de lijst</label><input id="ltitle" value="${esc(E.title)}" placeholder="Bijv. ${esc(L.name)} H3 woordenlijst A" maxlength="80"></div>
    <div class="grid2">
      <div class="field"><label class="label" for="llang">Vak</label><select id="llang">${Object.entries(LANGS).map(([c, x]) => `<option value="${c}" ${E.lang === c ? "selected" : ""}>${x.name}</option>`).join("")}</select></div>
      <div class="field"><label class="label" for="lkid">Voor wie</label><select id="lkid">${S.kids.map(k => `<option value="${k.id}" ${E.kid === k.id ? "selected" : ""}>${esc(k.name)}</option>`).join("")}<option value="" ${!E.kid ? "selected" : ""}>Alle kinderen</option></select></div>
    </div>
    ${isNew && !E.imported ? `<div class="card stack">
      <h3>Woordjes scannen</h3>
      <p class="small muted">Maak een foto van de woordenlijst. De scanner haalt de woordjes eruit en zet ze hier klaar. Je hebt een (gratis) Claude-account nodig; log daar in als dat gevraagd wordt.</p>
      <a class="btn btn-primary scanbtn" href="${SCANNER_URL}" target="_blank" rel="noopener">📷 Open de woordjes-scanner</a>
    </div>` : ""}
    <div class="card stack">
      <h3>Woordjes plakken</h3>
      <p class="small muted">Eén paar per regel, bijvoorbeeld <i>de hond = le chien</i>. Tabellen uit Word, Excel of de site van school plakken werkt ook.</p>
      <textarea id="bulk" placeholder="de hond = le chien&#10;de kat = le chat"></textarea>
      <div class="grid2"><button data-act="bulk-add">Toevoegen aan de lijst</button><button class="btn-ghost" data-act="bulk-swap">Toevoegen (talen omgedraaid)</button></div>
      <details><summary class="small">Woordjes uit een foto halen met ChatGPT, Gemini of Copilot</summary>
        <div class="stack" style="margin-top:8px"><p class="small muted">Maak in de AI-app een foto van de bladzijde, plak deze opdracht erbij en plak het antwoord hierboven.</p>
        <div class="prompt-box" id="aiprompt">${esc(AI_PROMPT)}</div><button class="btn-sm" data-act="copy" data-target="aiprompt">Kopieer opdracht</button></div></details>
    </div>
    <div class="card stack">
      <div class="row between"><h3>Woordjes (${E.words.length})</h3><button class="btn-sm" data-act="add-row">+ Rij</button></div>
      <div style="overflow-x:auto"><table class="wtable"><thead><tr><th class="label" style="text-align:left">Nederlands</th><th class="label" style="text-align:left">${esc(L.name)}</th><th></th></tr></thead><tbody>
      ${E.words.map((w, i) => `<tr><td><input id="wn-${i}" data-row="${i}" data-f="nl" value="${esc(w.nl)}" aria-label="Nederlands ${i + 1}"></td><td><input id="wv-${i}" data-row="${i}" data-f="vt" value="${esc(w.vt)}" aria-label="${esc(L.name)} ${i + 1}"></td><td><button class="btn-sm btn-ghost" data-act="del-row" data-i="${i}" aria-label="Verwijder rij">✕</button></td></tr>`).join("")}
      </tbody></table></div>
    </div>
    <div class="grid2">${isNew ? `<button class="btn-ghost" data-act="parent">Annuleren</button>` : `<button class="btn-danger" data-act="del-list" ${S.busy ? "disabled" : ""}>${E.confirmDel ? "Echt verwijderen?" : "Lijst verwijderen"}</button>`}
      <button class="btn-primary" data-act="save-list" ${S.busy ? "disabled" : ""}>${S.busy ? "Bezig…" : "Opslaan"}</button></div>
  </div></div>`;
}

/* ---------- uitleg-wizard (rondleiding) ---------- */
/* LET OP: pas deze uitleg aan bij elke wijziging die gebruikers merken (punten, bonussen, nakijken, schermen, knoppen).
   Zie CLAUDE.md. Iedereen de nieuwe uitleg laten zien? Verhoog de sleutel in TOUR_SEEN. */
const TOUR_SEEN = t => "wp-tour2-" + t;   // versie 25: nieuwe uitleg over de geheime code per kind
function tourKid() {
  const k = kidById(S.kidId);
  return k ? { ...k } : { id: "demo", name: "Jij", color: 0, avatar: "🦊", goal: 500, prize: "Een bioscoopkaartje", langs: ["fr"] };
}
const demo = (inner, k) => `<div class="tour-demo" aria-hidden="true" ${k ? kidStyle(k) : `style="--kid:var(--accent)"`}>${inner}</div>`;
function tourSteps(track) {
  const st = settings(), cap = st.dailyCap, k = tourKid(), L = LANGS[(k.langs || [])[0]] || LANGS.fr;
  const lk = L === LANGS.de ? "de" : L === LANGS.en ? "en" : "fr";
  const ex = { fr: ["de hond", "le chien", "la chatte", "le cheval"], de: ["de hond", "der Hund", "die Katze", "das Pferd"], en: ["de hond", "the dog", "the cat", "the horse"] }[lk];
  const ty = { fr: ["fille", "la fille"], de: ["Mädchen", "das Mädchen"], en: ["girl", "the girl"] }[lk];
  if (track === "kid") return [
    { t: `Welkom${k.id !== "demo" ? ", " + k.name : ""}!`, d: `Met Woordjespot oefen je je woordjes en spaar je punten. Elke punt valt als pepernoot in jouw spaarpot. Is de pot vol, dan krijg je je prijs.`,
      v: demo(`<div class="hero">${jarSVG(k, .62)}<div class="stack" style="gap:6px"><div><span class="num bigpts">310</span> <span class="muted">/ ${k.goal || 500} punten</span></div><div class="bar"><i style="width:62%"></i></div><p class="small">Nog <b>${Math.max(0, (k.goal || 500) - 310)}</b> tot 🎁 <b>${esc(k.prize || "je prijs")}</b></p></div></div>`, k) },
    { t: "1. Kies je woorden", d: `Vink aan welke lijsten je wilt oefenen; je mag er ook meer tegelijk kiezen. Het balkje erachter laat zien hoeveel woorden je al <b>kent</b>: een woord ken je als je het 3× achter elkaar goed hebt bij Kiezen of Typen.`,
      v: demo(`<div class="listpick"><label class="tour-hl"><input type="checkbox" checked tabindex="-1"><span>${esc(L.name)} H2 woordenlijst A</span><span class="meta"><span class="minibar"><i style="width:70%"></i></span>14/20</span></label><label><input type="checkbox" tabindex="-1"><span>${esc(L.name)} H1 woordenlijst B</span><span class="meta"><span class="minibar"><i style="width:100%"></i></span>18/18</span></label></div>`, k) },
    { t: "2. Kies hoe je oefent", d: `<b>Flitsen</b> (2 pt): je ziet het woord, bedenkt het antwoord en draait de kaart om. Eerlijk zeggen of je het wist! Flitsen is om op te warmen: het telt niet mee voor bonussen en gekende woorden.<br><b>Kiezen</b> (5 pt): kies uit 4 antwoorden. Fout kost 1 punt.<br><b>Typen</b> (10 pt): typ het woord zelf. Bijna goed geeft 6, fout kost 2. Je punten gaan nooit onder nul.`,
      v: demo(`<div class="modes"><div class="mode"><em>2 pt</em><b>Flitsen</b><span>opwarmen</span></div><div class="mode"><em>5 pt</em><b>Kiezen</b><span>4 opties</span></div><div class="mode tour-hl" aria-pressed="true"><em>10 pt</em><b>Typen</b><span>echt kennen</span></div></div>`, k) },
    { t: "3. Kies de richting", d: `Vertaal je van het Nederlands naar het ${esc(L.name)}, andersom, of door elkaar? Voor een toets is <b>NL → ${esc(L.code)}</b> met Typen het beste: dat is het moeilijkst en levert de meeste punten op.`,
      v: demo(`<div class="seg"><button tabindex="-1" class="tour-hl" aria-pressed="true">NL → ${esc(L.code)}</button><button tabindex="-1">${esc(L.code)} → NL</button><button tabindex="-1">Door elkaar</button></div>`, k) },
    { t: "4. Een vraag beantwoorden", d: `Bovenaan zie je hoe ver je bent, je reeks 🔥 en je punten van dit rondje. Bij Kiezen tik je op een antwoord; groen is goed, rood is fout en dan zie je meteen het juiste antwoord.`,
      v: demo(`<div class="ptop"><span class="btn-ghost btn-sm" style="padding:4px 10px">✕</span><div class="bar"><i style="width:40%"></i></div><span class="num small">4/10</span><span class="streak">🔥3</span><span class="num pts-chip">+25</span></div><div class="qcard" style="margin-top:10px"><div class="label">Vertaal naar het ${esc(L.name)}</div><div class="qword" style="font-size:1.6rem">${esc(ex[0])}</div><div class="choices"><div class="choice ok">${esc(ex[1])}</div><div class="choice">${esc(ex[2])}</div><div class="choice">${esc(ex[3])}</div></div></div>`, k) },
    { t: "5. Typen: zo wordt er nagekeken", d: `<b>Hoofdletters</b> maken niet uit. Vergeet je een <b>accent</b> of het <b>lidwoord</b>? Dan is het "bijna goed". Wat <b>tussen haakjes</b> staat hoef je niet te typen. Staan er meer betekenissen, dan is er één genoeg. Met de knopjes typ je letters als é, ç of ß, en de <b>Hint</b> geeft de eerste letters (dan telt een goed antwoord als bijna goed).`,
      v: demo(`<div class="qcard"><div class="qword" style="font-size:1.6rem">het meisje</div><div class="tour-input">${esc(ty[0])}<span class="caret"></span></div><div class="fb near">Bijna! Vergeet het lidwoord niet. <span class="pts-pop">+6</span><span class="ans">Het juiste antwoord: <b>${esc(ty[1])}</b></span></div></div>`, k) },
    { t: "6. Bonuspunten", d: `Bonussen krijg je bij <b>Kiezen</b> en <b>Typen</b>.<br>🔥 <b>5 goed op rij</b>: vanaf dan krijg je dubbele punten, zolang je reeks doorgaat.<br>💪 Had je een woord eerst <b>fout</b> en daarna <b>3× goed</b>? Dan krijg je <b>15 bonuspunten</b>.<br>⭐ 3× achter elkaar goed = woord <b>gekend</b>. Een gekend woord levert daarna de helft van de punten op, dus oefen vooral wat je nog niet kent.`,
      v: demo(`<div class="tour-badges"><div class="card"><span class="tour-big">🔥</span><b>5 op rij</b><span class="small muted">dubbele punten</span></div><div class="card"><span class="tour-big">💪</span><b>+15</b><span class="small muted">fout → 3× goed</span></div><div class="card"><span class="tour-big">⭐</span><b>Gekend</b><span class="small muted">3× goed</span></div></div>`, k) },
    { t: "7. Je prijs halen", d: `Is je pot vol? Dan verschijnt de knop <b>Prijs claimen</b>. Papa of mama vult de pincode in en je krijgt je prijs. Daarna begint je pot opnieuw.${cap > 0 ? ` Je kunt per dag maximaal <b>${cap} punten</b> verdienen; oefenen mag daarna nog steeds.` : ""}${st.team.enabled && S.kids.length > 1 ? ` Al je punten tellen óók voor de <b>samen-pot</b>: ${esc(st.team.prize)}. Help elkaar!` : ""}`,
      v: demo(`<div class="prize-ready stack"><h3>Gefeliciteerd, je hebt genoeg punten!</h3><p>Laat papa of mama de pincode invullen, dan krijg je: <b>${esc(k.prize || "je prijs")}</b></p><span class="btn btn-primary tour-hl" style="background:var(--gold);color:#1a1209;text-align:center">Prijs claimen</span></div>`, k) },
    { t: "8. Je eigen geheime code", d: `Tik op je naam en vul je eigen <b>code van 4 cijfers</b> in. De eerste keer kies je die code zelf. Vertel hem aan niemand, dan kan niemand anders voor jou oefenen. Ben je klaar? Tik op <b>← Terug</b>, dan gaat je naam weer op slot 🔒. Code vergeten? Vraag je ouder om hem te wissen; dan kies je een nieuwe. Onderaan je scherm zie je hoe ver de anderen zijn.`,
      v: demo(`<div class="modal" style="max-width:none;box-shadow:0 0 0 1px var(--line)"><div class="row" style="gap:10px">${avatarHtml(k, 36)}<h3>Hoi ${esc(k.name)}!</h3></div><p class="small muted">Vul je eigen code in (4 cijfers).</p><div class="pin tour-input tour-hl" style="text-align:center;letter-spacing:.4em">••••</div></div>`, k) },
  ];
  const kname = "Sam", code = S.codes?.join_code || "TIJGER77";
  return [
    { t: "Welkom bij Woordjespot", d: `Jij beheert alles als ouder: kinderen, prijzen, woordenlijsten en instellingen. Kinderen hebben <b>geen account</b> nodig; ze doen mee met de gezinscode en een eigen geheime code. Deze uitleg loopt in een paar stappen alles met je door.`,
      v: demo(`<div class="tour-flow"><div class="card"><span class="tour-big">🧑</span><b>Ouder</b><span class="small muted">account + Beheer</span></div><span class="tour-arrow">→</span><div class="card"><span class="tour-big">📱</span><b>Kind</b><span class="small muted">gezinscode + eigen code</span></div></div>`) },
    { t: "1. Kinderen toevoegen", d: `Ga naar <b>Beheer → Kinderen</b> en tik op <b>+ Kind toevoegen</b>. Vul per kind in: naam, hoeveel punten nodig zijn, de prijs, de vakken, een kleur en een plaatje. Vergeet niet op <b>Opslaan</b> te tikken; zolang dat nog moet, staat er "Nog niet opgeslagen". Hier kun je ook punten bijgeven of afhalen; dat telt niet mee voor de samen-pot. Bovenaan elk kind zie je de <b>oefentijd</b>: vandaag, de laatste 7 dagen en in totaal.`,
      v: demo(`<div class="card stack"><div class="grid2"><div class="field"><span class="label">Naam</span><div class="tour-input">Sam</div></div><div class="field"><span class="label">Punten nodig</span><div class="tour-input">500</div></div></div><div class="field"><span class="label">Prijs</span><div class="tour-input">Een nieuw spelletje</div></div><span class="btn btn-primary tour-hl" style="text-align:center">Opslaan</span></div>`) },
    { t: "2. Woordenlijsten maken", d: `<b>Beheer → Woordenlijsten → + Nieuwe lijst</b>. Kies het vak en voor wie de lijst is. Vul de woordjes op een van deze manieren in:<br>📷 <b>Woordjes-scanner</b>: foto maken, de scanner zet de lijst klaar.<br>📋 <b>Plakken</b>: één paar per regel, Nederlands links: <i>de hond = le chien</i>.<br>✏️ <b>Zelf typen</b> in de tabel.`,
      v: demo(`<div class="card stack"><span class="btn btn-primary scanbtn tour-hl" style="text-align:center">📷 Open de woordjes-scanner</span><div class="tour-input" style="white-space:pre-line;min-height:0">de hond = le chien\nmeedoen; deelnemen = participer\ndansen (zij danst) = danser (elle danse)</div></div>`) },
    { t: "3. Slim schrijven in een lijst", d: `Meerdere betekenissen scheid je met <b>;</b> &nbsp;(alle zijn goed). Vervoegingen en meervouden zet je <b>tussen haakjes</b>; die hoeven kinderen niet te typen. Na de toets tik je op <b>Verbergen</b>, dan oefenen ze alleen wat nu telt. Woorden met hetzelfde vraagwoord in de geoefende lijsten rekenen elkaars antwoord goed.`,
      v: demo(`<div class="card"><div class="lrow"><div class="t"><b>Frans H2 Magazine</b><span class="small muted">24 woorden · Sam</span></div><span class="btn btn-sm btn-ghost">Verbergen</span></div><div class="lrow"><div class="t"><b>Frans H1 Studio</b><span class="small muted">20 woorden · Sam · verborgen</span></div><span class="btn btn-sm btn-ghost tour-hl">Tonen</span></div></div>`) },
    { t: "4. Telefoons en codes", d: `Geef de kinderen de <b>gezinscode</b> (bij <b>Beheer → Instellingen</b>). Op de telefoon of tablet open je woordjespot.nl, tik je op "Ik heb een code" en vul je hem in. Of stuur de link. Zet de site daarna op het beginscherm, dan werkt hij als app. Daarna tikt een kind op de <b>eigen naam</b> en vult het de eigen <b>geheime code</b> in: 4 cijfers die het kind de eerste keer zelf kiest. Zo kan niemand voor een ander oefenen, ook niet op een gedeelde tablet. Met ← Terug gaat de naam weer op slot. Code vergeten of uitgelekt? Wis hem bij <b>Beheer → Kinderen</b>; dan kiest het kind een nieuwe. Jij als ouder kunt bij elk kind kijken; tik je daar op Start rondje, dan vraagt de app eerst of je echt als dat kind wilt oefenen. Wil de andere ouder ook beheren? Die logt in met <b>hetzelfde account</b> als jij. Bij <b>Instellingen → Telefoons van de kinderen</b> zie je welke telefoons meedoen en voor wie ze nu open staan, en kun je een telefoon <b>ontkoppelen</b>.`,
      v: demo(`<div class="card stack"><div class="label">Gezinscode</div><div class="code tour-hl">${esc(code)}</div><div class="small muted">${esc(SITE.replace(/^https?:\/\//, "").replace(/\/$/, ""))}#code=${esc(code)}</div></div><div class="card" style="margin-top:10px"><div class="field"><span class="label">Geheime code van ${esc(kname)}</span><div class="row between"><span>✓ Gekozen</span><span class="btn btn-sm btn-ghost tour-hl">Code wissen</span></div></div></div>`) },
    { t: "5. Punten en spelregels", d: `Flitsen geeft 2, Kiezen 5 (fout −1) en Typen 10 punten (bijna goed 6, fout −2). Bonussen bij Kiezen en Typen: 5 goed op rij = dubbel, eerst fout en dan 3× goed = +15. Flitsen kijkt het kind zelf na en telt daarom niet mee voor bonussen en gekende woorden. Bij Instellingen stel je het <b>dagmaximum</b> in${cap > 0 ? ` (nu ${cap})` : ""}; dat bewaakt de server, dus de datum op de telefoon verzetten helpt niet. De <b>samen-pot</b>: alle geoefende punten tellen ook voor een gezamenlijke prijs. Oefent een kind op twee toestellen, dan tellen de punten van allebei.`,
      v: demo(`<div class="card stack" style="--kid:var(--gold)"><div class="row between"><div><div class="label">Samen-pot</div><h3>${esc(st.team.prize)}</h3></div><span class="num" style="font-size:1.3rem">540<span class="muted small"> / ${st.team.goal}</span></span></div><div class="bar gold"><i style="width:${pct(540, st.team.goal)}%"></i></div></div>`) },
    { t: "6. Prijzen geven", d: `Is een pot vol, dan ziet het kind <b>Prijs claimen</b>. Op de telefoon van het kind vul jij de <b>pincode</b> in; op jouw eigen telefoon bevestig je met één tik. De pincode wijzig je bij Instellingen. Is de pincode 5 keer fout ingevuld, dan kan er 15 minuten geen prijs geclaimd worden; zo valt de code niet te raden. Gegeven prijzen zie je terug bij het kind in Beheer. Haalt een kind het puntendoel of is de samen-pot vol, dan krijg je meteen een <b>mailtje</b>${st.goalMail === false ? " (staat nu uit)" : ""}; dat zet je aan of uit bij Instellingen.`,
      v: demo(`<div class="modal" style="max-width:none;box-shadow:0 0 0 1px var(--line)"><h3>Prijs bevestigen</h3><p class="small muted">Papa of mama: vul de pincode in.</p><div class="pin tour-input tour-hl" style="text-align:center;letter-spacing:.4em">••••</div></div>`) },
    { t: "Klaar om te beginnen!", d: `Deze uitleg vind je altijd terug via de knop <b>?</b> bovenaan. Tik op <b>?</b> in het scherm van een kind (of op de link hieronder) voor de uitleg voor kinderen; leuk om samen door te lopen.`,
      v: demo(`<div class="tour-flow"><span class="tour-help tour-hl">?</span></div>`) },
  ];
}
function openTour(track, auto) {
  S.tour = { track, i: 0, auto: !!auto };
  render();
  document.querySelector(".tour [data-act=tour-next]")?.focus();
}
function closeTour() {
  if (S.tour) lsSet(TOUR_SEEN(S.tour.track), 1);
  S.tour = null; render();
}
function tourMove(d) {
  const T = S.tour; if (!T) return;
  const n = tourSteps(T.track).length;
  if (T.i + d >= n) { closeTour(); return; }
  T.i = Math.max(0, T.i + d); render();
  document.querySelector(".tour [data-act=tour-next]")?.focus();
}
function tourHtml() {
  const T = S.tour; if (!T) return "";
  const steps = tourSteps(T.track), s = steps[T.i], last = T.i === steps.length - 1;
  const other = T.track === "parent" ? "kid" : isParent() || !S.member ? "parent" : null;
  return `<div class="overlay" data-act="tour-bg"><div class="modal tour pop" role="dialog" aria-modal="true" aria-labelledby="tour-t">
    <div class="row between"><span class="label">${T.track === "kid" ? "Uitleg voor kinderen" : "Uitleg voor ouders"} · ${T.i + 1}/${steps.length}</span><button class="btn-ghost btn-sm" data-act="tour-close" aria-label="Uitleg sluiten">✕</button></div>
    <div class="tour-stage">${s.v}</div>
    <h2 id="tour-t">${esc(s.t)}</h2>
    <p class="tour-text">${s.d}</p>
    <div class="tour-dots" aria-label="Stappen">${steps.map((_, i) => `<button data-act="tour-go" data-i="${i}" aria-label="Stap ${i + 1}" aria-current="${i === T.i}"></button>`).join("")}</div>
    <div class="grid2 tour-nav"><button class="btn-ghost" data-act="tour-prev" ${T.i === 0 ? "disabled" : ""}>← Vorige</button><button class="btn-primary" style="--kid:var(--accent)" data-act="tour-next">${last ? "Klaar" : "Volgende →"}</button></div>
    ${last && other ? `<button class="linkbtn" data-act="tour-open" data-v="${other}">${other === "kid" ? "Bekijk ook de uitleg voor kinderen" : "Bekijk de uitleg voor ouders"}</button>` : ""}
  </div></div>`;
}

function modalHtml() {
  if (S.tour) return tourHtml();
  const M = S.modal; if (!M) return "";
  if (M.type === "pin") return `<div class="overlay" data-act="close-modal-bg"><form class="modal pop" data-form="pin">
      <h3>${esc(M.title)}</h3><p class="small muted">${esc(M.text)}</p>
      <input id="pin" class="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="off" aria-label="Pincode">
      ${M.err ? `<p class="err">${esc(M.err)}</p>` : ""}
      <div class="grid2"><button type="button" class="btn-ghost" data-act="close-modal">Annuleer</button><button class="btn-primary" style="--kid:var(--accent)" type="submit" ${M.busy ? "disabled" : ""}>${M.busy ? "…" : "OK"}</button></div>
    </form></div>`;
  if (M.type === "kidcode") {
    const k = kidById(M.kid);
    return `<div class="overlay" data-act="close-modal-bg"><form class="modal pop stack" data-form="kidcode" autocomplete="off" ${kidStyle(k)}>
      <div class="row" style="gap:10px">${avatarHtml(k, 40)}<h3>${M.isNew ? "Kies je eigen code" : `Hoi ${esc(k?.name || "")}!`}</h3></div>
      <p class="small muted">${M.isNew
        ? `Kies 4 cijfers die alleen jij weet. Die vul je voortaan in als je gaat oefenen, zodat niemand anders voor ${esc(k?.name || "jou")} kan oefenen.`
        : "Vul je eigen code in (4 cijfers)."}</p>
      <input id="kc1" class="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" aria-label="${M.isNew ? "Nieuwe code" : "Je code"}">
      ${M.isNew ? `<input id="kc2" class="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" aria-label="Nog een keer" placeholder="nog een keer">` : ""}
      ${M.err ? `<p class="err">${esc(M.err)}</p>` : ""}
      <div class="grid2"><button type="button" class="btn-ghost" data-act="close-modal">Annuleer</button><button class="btn-primary" type="submit" ${M.busy ? "disabled" : ""}>${M.busy ? "…" : M.isNew ? "Bewaar" : "OK"}</button></div>
      ${M.isNew ? "" : `<p class="small muted">Code vergeten? Vraag je ouder om hem te wissen bij Beheer → Kinderen. Dan kies je een nieuwe.</p>`}
    </form></div>`;
  }
  if (M.type === "confirm") return `<div class="overlay" data-act="close-modal-bg"><div class="modal pop">
      <h3>${esc(M.title)}</h3><p>${esc(M.text)}</p>
      <div class="grid2"><button class="btn-ghost" data-act="close-modal">Annuleer</button><button class="btn-primary" style="--kid:var(--accent)" data-act="modal-ok">${esc(M.ok || "OK")}</button></div></div></div>`;
  if (M.type === "info") return `<div class="overlay"><div class="modal pop" style="text-align:center"><h2>${esc(M.title)}</h2><p>${esc(M.text)}</p><button class="btn-primary" style="--kid:var(--gold);color:#1a1209" data-act="close-modal">Joepie!</button></div></div>`;
  return "";
}

function render() {
  const v = S.view;
  const html = v === "loading" ? `<div class="welcome-hero">${brandMark()}<div class="loading"><span class="spin"></span> Even laden…</div></div>`
    : v === "error" ? topBar() + `<div class="card stack"><h3>Er ging iets mis</h3><p class="muted">${esc(S.err)}</p><button class="btn-primary" style="--kid:var(--accent)" data-act="retry">Opnieuw proberen</button></div>`
    : v === "disabled" ? `<div class="welcome-hero">${brandMark()}</div><div class="card stack"><h3>Woordjespot staat uit</h3><p class="muted">${S.session?.user?.is_anonymous
        ? "Oefenen kan op dit moment niet. Vraag je ouder om contact op te nemen met Woordjespot."
        : "Je gezin is (tijdelijk) uitgezet. Je woordenlijsten en punten blijven bewaard. Neem contact op met de beheerder van Woordjespot."}</p>
        <button class="btn-primary" style="--kid:var(--accent)" data-act="retry">Opnieuw proberen</button>
        ${S.session?.user?.is_anonymous ? "" : `<button class="btn-ghost" data-act="logout">Uitloggen</button>`}</div>`
    : v === "welcome" ? viewWelcome() : v === "join" ? viewJoin() : v === "auth" ? viewAuth() : v === "setup" ? viewSetup()
    : v === "kid" ? viewKid() : v === "practice" ? viewPractice() : v === "done" ? viewDone()
    : v === "parent" ? viewParent() : v === "edit" ? viewEdit() : viewHome();
  $app.innerHTML = html + modalHtml();
  if (S.modal?.type === "pin") document.getElementById("pin")?.focus();
  if (S.modal?.type === "kidcode") document.getElementById("kc1")?.focus();
}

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

/* ---------- prijzen ---------- */
async function claimKid() {
  const k = kidById(S.kidId); if (!k) return;
  const doClaim = async pin => {
    await waitSaved(k.id);
    const { data, error } = await sb.rpc("claim_prize", { p_kid: k.id, p_pin: pin || null });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);   // foute pincode of te vaak geprobeerd
    await loadAll();
    S.modal = { type: "info", title: "Gefeliciteerd!", text: `${k.name} krijgt: ${data?.prize || k.prize}` }; render(); celebrate(220);
  };
  if (isParent()) { S.modal = { type: "confirm", title: "Prijs geven", text: `${k.name} krijgt: ${k.prize}. De spaarpot gaat ${k.goal} punten omlaag.`, ok: "Geef de prijs", onOk: () => doClaim().catch(e => { toast(errMsg(e)); render(); }) }; render(); }
  else askPin("Prijs bevestigen", `Papa of mama: vul de pincode in om ${k.name} de prijs te geven.`, doClaim);
}
async function claimTeam() {
  const t = settings().team;
  const doClaim = async pin => {
    const { data, error } = await sb.rpc("claim_team", { p_pin: pin || null }); if (error) throw error;
    if (data?.error) throw new Error(data.error);
    await loadAll();
    S.modal = { type: "info", title: "Samen gelukt!", text: `Jullie krijgen: ${t.prize}` }; render(); celebrate(240);
  };
  if (isParent()) { S.modal = { type: "confirm", title: "Samen-prijs geven", text: `Jullie krijgen: ${t.prize}.`, ok: "Geef de prijs", onOk: () => doClaim().catch(e => { toast(errMsg(e)); render(); }) }; render(); }
  else askPin("Samen-prijs bevestigen", "Vul de pincode in om de samen-prijs te geven.", doClaim);
}
function askPin(title, text, onOk) { S.modal = { type: "pin", title, text, onOk }; render(); }

/* ---------- eigen foto ---------- */
async function photoToDataUrl(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const size = 200, c = document.createElement("canvas"); c.width = c.height = size;
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    c.getContext("2d").drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
    for (let q = 0.85; q > 0.3; q -= 0.15) { const d = c.toDataURL("image/jpeg", q); if (d.length < 50000) return d; }
    throw new Error("Deze foto is te groot");
  } finally { URL.revokeObjectURL(url); }
}
document.getElementById("photo-in").addEventListener("change", async e => {
  const f = e.target.files?.[0]; e.target.value = "";
  const k = kidById(S.kidId); if (!f || !k) return;
  S.photoBusy = true; render();
  try {
    const src = await photoToDataUrl(f);
    const { error } = await sb.rpc("set_kid_photo", { p_kid: k.id, p_photo: src }); if (error) throw error;
    k.photo = src; toast("Nieuw plaatje opgeslagen");
  } catch (err) { toast(errMsg(err)); }
  finally { S.photoBusy = false; render(); }
});

/* ---------- confetti ---------- */
function celebrate(n) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cv = document.getElementById("fx"), ctx = cv.getContext("2d");
  cv.hidden = false; cv.width = innerWidth; cv.height = innerHeight;
  const cs = getComputedStyle(document.documentElement);
  const cols = ["--accent", "--gold", "--c0", "--c1", "--c2", "--nut"].map(v => cs.getPropertyValue(v).trim() || "#e8a317");
  const parts = Array.from({ length: n }, () => ({ x: innerWidth / 2 + (Math.random() - .5) * 80, y: innerHeight * .35, vx: (Math.random() - .5) * 12, vy: -Math.random() * 12 - 4, r: Math.random() * 6 + 3, c: pick(cols), round: Math.random() < .4, a: Math.random() * 6 }));
  let f = 0;
  (function tick() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const p of parts) { p.vy += .35; p.x += p.vx; p.y += p.vy; p.a += .1; ctx.fillStyle = p.c; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a);
      if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.r, 0, 7); ctx.fill(); } else ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore(); }
    if (++f < 110) requestAnimationFrame(tick); else { ctx.clearRect(0, 0, cv.width, cv.height); cv.hidden = true; }
  })();
}

/* ---------- plakken: woordparen herkennen ---------- */
function parsePairs(text) {
  return String(text || "").split(/\r?\n/).map(line => {
    line = line.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, "").trim();
    if (!line) return null;
    let parts = line.split(/\s*=\s*/);
    if (parts.length < 2) parts = line.split(/\t+/);
    if (parts.length < 2) parts = line.split(/\s+[-–—]\s+/);
    if (parts.length < 2) parts = line.split(/\s+:\s+/);
    if (parts.length < 2) return null;
    const nl = parts[0].trim(), vt = parts.slice(1).join(" ").trim();
    return nl && vt ? { nl, vt } : null;
  }).filter(Boolean);
}
function collectEdit() {
  const E = S.edit; if (!E) return;
  const g = id => document.getElementById(id);
  if (g("ltitle")) E.title = g("ltitle").value;
  if (g("llang")) E.lang = g("llang").value;
  if (g("lkid")) E.kid = g("lkid").value;
  document.querySelectorAll("[data-row]").forEach(inp => { const w = E.words[+inp.dataset.row]; if (w) w[inp.dataset.f] = inp.value; });
}
// Beheer → Kinderen: wat een ouder heeft veranderd maar nog niet opgeslagen, per kind.
// Blijft staan als je intussen iets bij een ander kind aantikt of de punten aanpast.
const kidDraft = {};
const KID_FIELDS = ["name", "prize", "goal", "langs", "color", "avatar", "photo"];
const kidEdit = k => Object.assign({}, k, kidDraft[k.id] || {});
const kidDirty = k => !!kidDraft[k.id] && KID_FIELDS.some(f => f in kidDraft[k.id] && JSON.stringify(kidDraft[k.id][f] ?? null) !== JSON.stringify(k[f] ?? null));
function readKidForm(k) {
  const g = id => document.getElementById(id);
  if (!k || !g("n-" + k.id)) return;
  const d = (kidDraft[k.id] ||= {}), cur = kidEdit(k);
  d.name = g("n-" + k.id).value.trim() || cur.name;
  d.prize = g("pr-" + k.id).value.trim();
  d.goal = Math.max(10, Math.round(+g("g-" + k.id).value || cur.goal));
  const langs = Object.keys(LANGS).filter(c => g(`lg-${k.id}-${c}`)?.checked);
  d.langs = langs.length ? langs : cur.langs;
  // alleen bewaren wat echt anders is dan wat er opgeslagen staat
  for (const f of KID_FIELDS) if (f in d && JSON.stringify(d[f] ?? null) === JSON.stringify(k[f] ?? null)) delete d[f];
  if (!Object.keys(d).length) delete kidDraft[k.id];
}
// Ouder past punten aan op de server ('add' = erbij/eraf, 'set' = op een getal). Telt niet mee voor de samen-pot.
async function setPoints(k, mode, value) {
  const { data, error } = await sb.rpc("parent_points", { p_kid: k.id, p_mode: mode, p_value: Math.round(value) });
  if (error) throw error;
  S.progress[k.id] = { data: withPending(k.id, Object.assign(emptyProgress(), data.data || {})), rev: data.rev || 0 };
}

async function copyFrom(id) {
  const el = document.getElementById(id); if (!el) return;
  const text = el.value ?? el.textContent;
  try { await navigator.clipboard.writeText(text); toast("Gekopieerd"); }
  catch { if (el.select) el.select(); else { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } toast("Geselecteerd: kopieer met lang drukken of Ctrl + C"); }
}

/* ---------- klikken ---------- */
$app.addEventListener("click", async e => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  const a = el.dataset.act, id = el.dataset.id, k = id ? kidById(id) : null;
  if (a !== "del-kid") S.confirmDel = null;
  if (a !== "reset-team") S.confirmTeam = false;
  if (a !== "new-codes") S.confirmCodes = false;
  if (a !== "kick-devices") S.confirmKick = false;
  if (a !== "remove-device") S.confirmDev = null;
  if (a !== "reset-kid-pin") S.confirmKidPin = null;
  if (S.view === "parent" && S.parentTab === "kids") for (const x of S.kids) readKidForm(x);  // ingevulde velden bewaren
  switch (a) {
    case "retry": S.view = "loading"; render(); route(); break;
    case "welcome": S.view = "welcome"; S.authMsg = null; render(); break;
    case "go-join": S.view = "join"; render(); document.getElementById("jcode")?.focus(); break;
    case "go-auth": S.view = "auth"; S.authMode = "login"; S.authMsg = null; render(); break;
    case "auth-mode": S.authMode = el.dataset.v; S.authMsg = null; render(); break;
    case "home": if (S.view === "kid") lockKid(S.kidId); S.view = "home"; S.practice = null; render(); refresh(); break;
    case "kid": S.view = "kid"; render(); refresh(); break;
    case "pick-kid":
      if (myKid() && id !== myKid()) break;
      if (isDevice() && !isOpen(id)) { if (k) askKidCode(k); break; }
      openKid(id); break;
    case "pick-photo": if (!S.photoBusy) document.getElementById("photo-in").click(); break;
    case "set-lang": S.sel.lang = el.dataset.v; S.sel.lists = null; render(); break;
    case "toggle-list": S.sel.lists = el.checked ? [...new Set([...S.sel.lists, id])] : S.sel.lists.filter(x => x !== id); render(); break;
    case "set-mode": S.sel.mode = el.dataset.v; render(); break;
    case "set-dir": S.sel.dir = el.dataset.v; render(); break;
    case "start": {
      const kk = kidById(S.kidId);
      if (isParent() && kk && S.view === "kid" && !S.parentOk?.[kk.id]) {
        S.modal = { type: "confirm", title: "Oefenen als ouder?", ok: `Oefen als ${kk.name}`,
          text: `Je bent ingelogd als ouder. Als je nu oefent, tellen de punten en woorden voor ${kk.name}, alsof ${kk.name} zelf oefent.`,
          onOk: () => { (S.parentOk ||= {})[kk.id] = true; startPractice(); } };
        render(); break;
      }
      startPractice(); break; }
    case "quit": S.view = "kid"; S.practice = null; render(); break;
    case "flip": S.practice.flipped = true; render(); break;
    case "flash-yes": answer("good"); break;
    case "flash-no": answer("bad"); break;
    case "choose": { const c = S.practice.choices[+el.dataset.i]; answer(norm(c) === norm(cur().answer) ? "good" : "bad", c); break; }
    case "key": { const i = document.getElementById("ans"); if (i) { const s = i.selectionStart ?? i.value.length; i.value = i.value.slice(0, s) + el.dataset.c + i.value.slice(i.selectionEnd ?? s); i.focus(); i.setSelectionRange(s + el.dataset.c.length, s + el.dataset.c.length); } break; }
    case "hint": { const v = document.getElementById("ans")?.value; S.practice.hint = true; render(); const j = document.getElementById("ans"); if (j) { j.value = v || ""; j.focus(); } break; }
    case "next": next(); break;
    case "claim-kid": claimKid(); break;
    case "claim-team": claimTeam(); break;
    case "open-parent": S.view = "parent"; render(); scrollTo(0, 0); break;
    case "parent": S.view = "parent"; S.edit = null; render(); break;
    case "ptab":
      S.parentTab = el.dataset.v; render();
      if (S.parentTab === "settings") { S.devices = undefined; render(); try { await loadDevices(); } catch {} render(); }
      break;
    case "help": openTour(S.view === "kid" || !isParent() ? "kid" : "parent"); break;
    case "tour-open": openTour(el.dataset.v); break;
    case "tour-next": tourMove(1); break;
    case "tour-prev": tourMove(-1); break;
    case "tour-go": S.tour.i = +el.dataset.i; render(); break;
    case "tour-close": closeTour(); break;
    case "tour-bg": if (e.target === el) closeTour(); break;
    case "close-modal": S.modal = null; render(); break;
    case "close-modal-bg": if (e.target === el) { S.modal = null; render(); } break;
    case "modal-ok": { const cb = S.modal?.onOk; S.modal = null; render(); cb && cb(); break; }
    case "ask-logout":
      S.modal = { type: "confirm", title: isParent() ? "Uitloggen" : "Afmelden", ok: isParent() ? "Uitloggen" : "Afmelden",
        text: isParent() ? "Je kunt later weer inloggen met je e-mailadres en wachtwoord." : `Je punten blijven bewaard. Om weer mee te doen heb je ${myKid() ? "de gezinscode en daarna je eigen geheime code" : "de gezinscode"} nodig.`,
        onOk: logout }; render(); break;
    case "logout": logout(); break;
    // beheer: kinderen
    case "add-kid": await busy(async () => {
      const used = new Set(S.kids.map(x => x.color));
      const color = [...Array(COLORS).keys()].find(i => !used.has(i)) ?? S.kids.length % COLORS;
      must(await sb.from("kids").insert({ family_id: S.family.id, name: "Nieuw kind", color, avatar: pick(AVATARS), langs: ["en"], sort: S.kids.length }));
      await loadAll();
    }, "Kind toegevoegd. Pas de naam en vakken aan en tik op Opslaan."); break;
    case "color": (kidDraft[id] ||= {}).color = +el.dataset.v; render(); break;
    case "avatar": Object.assign(kidDraft[id] ||= {}, { avatar: el.dataset.v, photo: null }); render(); break;
    case "save-kid": {
      const d = kidEdit(k);
      await busy(async () => {
        must(await sb.from("kids").update({ name: d.name, prize: d.prize, goal: d.goal, langs: d.langs, color: d.color, avatar: d.avatar, photo: d.photo }).eq("id", k.id));
        delete kidDraft[k.id];
        await loadAll();
      }, "Opgeslagen"); break; }
    case "del-kid":
      if (S.confirmDel !== id) { S.confirmDel = id; render(); break; }
      S.confirmDel = null;
      await busy(async () => { must(await sb.from("kids").delete().eq("id", id)); delete S.progress[id]; delete kidDraft[id]; delete pend[id]; savePend(); await loadAll(); }, "Verwijderd"); break;
    case "reset-kid-pin":
      if (S.confirmKidPin !== id) { S.confirmKidPin = id; render(); break; }
      S.confirmKidPin = null;
      await busy(async () => { must(await sb.rpc("reset_kid_pin", { p_kid: id })); await loadAll(); }, `Code gewist. ${k?.name || "Het kind"} kiest de volgende keer een nieuwe code.`); break;
    case "adj": await busy(() => setPoints(k, "add", +el.dataset.v)); break;
    case "adj-reset": await busy(() => setPoints(k, "set", 0), "Punten en dagteller op 0 gezet"); break;
    // beheer: lijsten
    case "new-list": S.newLang = el.dataset.lang; openEdit(null); break;
    case "edit-list": openEdit(id); break;
    case "toggle-active": { const l = S.lists[id]; await busy(async () => { must(await sb.from("lists").update({ active: l.active === false }).eq("id", id)); await loadAll(); }); break; }
    case "add-row": collectEdit(); S.edit.words.push({ nl: "", vt: "" }); render(); document.getElementById("wn-" + (S.edit.words.length - 1))?.focus(); break;
    case "del-row": collectEdit(); S.edit.words.splice(+el.dataset.i, 1); render(); break;
    case "bulk-add": case "bulk-swap": {
      collectEdit();
      let add = parsePairs(document.getElementById("bulk").value);
      if (a === "bulk-swap") add = add.map(w => ({ nl: w.vt, vt: w.nl }));
      S.edit.words = S.edit.words.filter(w => w.nl || w.vt).concat(add);
      toast(add.length ? `${add.length} woordjes toegevoegd. Vergeet niet op te slaan.` : "Geen woordparen gevonden. Zet een = tussen de woorden."); render(); break; }
    case "save-list": {
      collectEdit(); const E = S.edit;
      const words = E.words.map(w => ({ nl: String(w.nl).trim(), vt: String(w.vt).trim() })).filter(w => w.nl && w.vt);
      if (!words.length) { toast("Vul minstens één woordpaar in"); break; }
      const row = { family_id: S.family.id, kid_id: E.kid || null, lang: E.lang, title: E.title.trim() || "Woordenlijst " + today(), words, active: E.active !== false };
      const ok = await busy(async () => {
        if (E.id) must(await sb.from("lists").update(row).eq("id", E.id)); else must(await sb.from("lists").insert(row));
        await loadAll();
      }, "Lijst opgeslagen");
      if (ok) { S.edit = null; S.view = "parent"; S.parentTab = "lists"; render(); }
      break; }
    case "del-list": {
      const E = S.edit; if (!E.confirmDel) { collectEdit(); E.confirmDel = true; render(); break; }
      const ok = await busy(async () => { must(await sb.from("lists").delete().eq("id", E.id)); await loadAll(); }, "Lijst verwijderd");
      if (ok) { S.edit = null; S.view = "parent"; render(); }
      break; }
    // beheer: instellingen
    case "copy": copyFrom(el.dataset.target); break;
    case "save-settings": {
      const g = x => document.getElementById(x), s = settings();
      s.dailyCap = Math.max(0, Math.round(+g("cap").value || 0));
      s.goalMail = g("g-mail").checked;
      Object.assign(s.team, { enabled: g("t-on").checked, prize: g("t-prize").value.trim() || s.team.prize, goal: Math.max(10, Math.round(+g("t-goal").value || 800)) });
      const name = g("fam-name").value.trim() || S.family.name;
      await busy(async () => { must(await sb.from("families").update({ name, settings: s }).eq("id", S.family.id)); await loadAll(); }, "Opgeslagen"); break; }
    case "reset-team":
      if (!S.confirmTeam) { S.confirmTeam = true; render(); break; }
      S.confirmTeam = false; await busy(async () => { must(await sb.rpc("reset_team")); await loadAll(); }, "Samen-pot op 0 gezet"); break;
    case "save-pin": {
      const v = document.getElementById("newpin").value.trim();
      if (!/^\d{4,8}$/.test(v)) { toast("Kies 4 tot 8 cijfers"); break; }
      await busy(async () => must(await sb.rpc("set_pin", { p_pin: v })), "Pincode gewijzigd"); break; }
    case "new-codes":
      if (!S.confirmCodes) { S.confirmCodes = true; render(); break; }
      S.confirmCodes = false; await busy(async () => { must(await sb.rpc("new_codes")); await loadAll(); }, "Nieuwe gezinscode gemaakt. Telefoons die al meedoen blijven aangemeld."); break;
    case "set-join-code": {
      const v = document.getElementById("own-code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (v.length < 6 || v.length > 10) { toast("Kies een code van 6 tot 10 letters of cijfers"); break; }
      await busy(async () => { must(await sb.rpc("set_join_code", { p_code: v })); await loadAll(); }, "Gezinscode is nu " + v); break; }
    case "kick-devices":
      if (!S.confirmKick) { S.confirmKick = true; render(); break; }
      S.confirmKick = false;
      await busy(async () => { must(await sb.from("members").delete().eq("family_id", S.family.id).in("role", ["device", "kid"])); S.deviceCount = 0; if (S.devices) S.devices = []; }, "Alle kindertelefoons zijn ontkoppeld"); break;
    case "remove-device": {
      const dev = el.dataset.dev;
      if (S.confirmDev !== dev) { S.confirmDev = dev; render(); break; }
      S.confirmDev = null;
      await busy(async () => { must(await sb.rpc("remove_device", { p_user: dev })); await loadDevices(); }, "Telefoon ontkoppeld"); break; }
    case "label-device": {
      const dev = el.dataset.dev, v = document.getElementById("dl-" + dev)?.value || "";
      await busy(async () => { must(await sb.rpc("set_device_label", { p_user: dev, p_label: v })); await loadDevices(); }, v.trim() ? "Naam opgeslagen" : "Naam weggehaald"); break; }
  }
});

async function logout() {
  try {
    if (!isParent() && S.session) await sb.from("members").delete().eq("user_id", S.session.user.id);
    await sb.auth.signOut({ scope: "local" });
  } catch {}
  Object.assign(S, { session: null, member: null, family: null, kids: [], lists: {}, progress: {}, view: "welcome", modal: null });
  render();
}

/* ---------- formulieren ---------- */
$app.addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target.dataset.form, g = id => document.getElementById(id);
  if (f === "type") {
    const v = g("ans").value; if (!v.trim()) return;
    const c = cur();
    let r = check(v, c.answer), syn = null;
    if (r !== "good") {
      // Ook goed als het het antwoord is van een ander woord met dezelfde betekenis
      for (const alt of synonyms(c.q)) { const ra = check(v, alt); if (ra === "good" || (ra.startsWith("near") && r === "bad")) { r = ra; syn = alt; if (ra === "good") break; } }
    }
    if (r === "near-article" && c.q.dir === "vt2nl") r = "good";
    answer(r, v);
    if (syn && S.practice?.fb && r !== "bad") { S.practice.fb.notes.unshift(`Ook goed! In deze rij staat: ${c.answer}`); render(); document.querySelector('[data-act="next"]')?.focus(); }
  }
  if (f === "pin" && !S.modal.busy) {
    const v = g("pin").value.trim();
    S.modal.busy = true; render();
    const cb = S.modal.onOk;
    try { await cb(v); }
    catch (err) {
      if (!S.modal || S.modal.type !== "pin") return;
      S.modal.busy = false; S.modal.err = String(err?.message || "") === "PIN" ? "Die code klopt niet. Na 5 foute pogingen moet je 15 minuten wachten." : errMsg(err); render();
    }
  }
  if (f === "kidcode" && !S.modal.busy) {
    const M = S.modal, v = g("kc1").value.trim();
    const fail = msg => { if (S.modal === M) { M.busy = false; M.err = msg; render(); } };
    if (!/^\d{4}$/.test(v)) return fail("Een code is 4 cijfers.");
    if (M.isNew && g("kc2").value.trim() !== v) return fail("De twee codes zijn niet hetzelfde. Probeer het nog een keer.");
    M.busy = true; render();
    try {
      const { data, error } = await sb.rpc("kid_unlock", { p_kid: M.kid, p_code: v, p_new: !!M.isNew });
      if (error) throw error;
      if (data?.error === "NEW") { M.isNew = true; return fail("Je hebt nog geen code. Kies er een."); }
      if (data?.error === "HAS") { M.isNew = false; S.hasPin?.add(M.kid); return fail("Er is al een code gekozen. Vul die in."); }
      if (data?.error === "CODE") return fail("Die code klopt niet. Na 5 foute pogingen moet je 15 minuten wachten.");
      if (data?.error) return fail(data.error);
      S.hasPin?.add(M.kid); locking.delete(M.kid);
      if (Array.isArray(S.member.unlocked) && !S.member.unlocked.includes(M.kid)) S.member.unlocked.push(M.kid);
      S.modal = null;
      if (M.isNew) toast("Je code is bewaard. Onthoud hem goed!");
      openKid(M.kid);
    } catch (err) { fail(errMsg(err)); }
  }
  if (f === "join") {
    const code = g("jcode").value.trim().toUpperCase(); S.joinCode = code;
    if (code.length < 4) { toast("Vul de code in"); return; }
    await busy(async () => {
      let { data } = await sb.auth.getSession();
      if (!data.session) { const r = await sb.auth.signInAnonymously(); if (r.error) throw r.error; data = { session: r.data.session }; }
      S.session = data.session;
      const r = await sb.rpc("join_family", { p_code: code });
      if (r.error) throw r.error;
      S.joinCode = "";
    });
    if (S.session && !S.joinCode) { S.view = "loading"; render(); route(); }
  }
  if (f === "auth") {
    const m = S.authMode, email = g("email")?.value.trim(), pass = g("pass")?.value;
    S.busy = true; S.authMsg = null; render();
    try {
      if (m === "login") {
        const { error } = await sb.auth.signInWithPassword({ email, password: pass });
        if (error) throw new Error(error.message.includes("Invalid login") ? "E-mailadres of wachtwoord klopt niet." : error.message.includes("not confirmed") ? "Bevestig eerst je e-mailadres via de link in je mail." : error.message);
        S.busy = false; S.view = "loading"; render(); route(); return;
      }
      if (m === "signup") {
        const { data, error } = await sb.auth.signUp({ email, password: pass, options: { emailRedirectTo: SITE } });
        if (error) throw error;
        if (data.session) { S.busy = false; S.view = "loading"; render(); route(); return; }
        S.authMode = "login"; S.authMsg = "Bijna klaar! We hebben je een mail gestuurd. Klik op de link in die mail om je account te bevestigen.";
      }
      if (m === "reset") {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: SITE });
        if (error) throw error;
        S.authMsg = "Als dit adres bij ons bekend is, staat er nu een mail klaar met een link om een nieuw wachtwoord te kiezen.";
      }
      if (m === "newpass") {
        const { error } = await sb.auth.updateUser({ password: pass });
        if (error) throw error;
        S.recovery = false; toast("Wachtwoord gewijzigd"); S.busy = false; S.view = "loading"; render(); route(); return;
      }
    } catch (err) { S.authMsg = errMsg(err); }
    S.busy = false; render();
  }
  if (f === "create") {
    const pin = g("fpin").value.trim();
    if (!/^\d{4,8}$/.test(pin)) { toast("Kies een pincode van 4 tot 8 cijfers"); return; }
    const ok = await busy(async () => must(await sb.rpc("create_family", { p_name: g("fname").value.trim(), p_pin: pin })));
    if (ok) { S.parentTab = "kids"; await loadMember(); await loadAll(); S.view = "parent"; render(); toast("Gezin gemaakt! Voeg nu je kinderen toe."); }
  }
});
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

readHash();
render();
route();
})();
