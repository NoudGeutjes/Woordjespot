/* Woordjespot – Basis: instellingen, Supabase, hulpfuncties, toestand (S), gegevens laden, punten opslaan, schermhulpjes.
 * Hoort bij app.js: alle bestanden in js/ en app.js delen dezelfde namen (gewone scripts, geen build-stap).
 * Volgorde staat in index.html. */
"use strict";


// Testomgeving: dezelfde code op test.woordjespot.nl gebruikt de testdatabase (Supabase-project woordjespot-test).
const TEST_SITE = location.hostname.startsWith("test.");
// Woordjes-scanner (Claude-artifact). Op test een eigen scanner die terugstuurt naar test.woordjespot.nl (sinds v61).
const SCANNER_URL = TEST_SITE ? "https://claude.ai/artifact/D5nsk8grhCBgcS14brzU3i" : "https://claude.ai/artifact/CMgkLGBYbyxb4yW3oWxBXK";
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

// say = taal voor de spraak van de telefoon (v66, "Luister"); Latijn en Grieks hebben geen stem
const LANGS = {
  fr: { say: "fr-FR", flag: "🇫🇷", name: "Frans",  code: "FR", keys: ["é","è","ê","à","â","ç","ô","û","ù","î","ï","ë","œ","'"], good: ["Très bien !","Parfait !","Bravo !","Super !"] },
  de: { say: "de-DE", flag: "🇩🇪", name: "Duits",  code: "DE", keys: ["ä","ö","ü","ß","Ä","Ö","Ü","'"], good: ["Sehr gut!","Super!","Toll!","Klasse!"] },
  en: { say: "en-GB", flag: "🇬🇧", name: "Engels", code: "EN", keys: ["'"], good: ["Great!","Well done!","Awesome!","Nice!"] },
  es: { say: "es-ES", flag: "🇪🇸", name: "Spaans", code: "ES", keys: ["á","é","í","ó","ú","ñ","ü","¿","¡"], good: ["¡Muy bien!","¡Genial!","¡Perfecto!"] },
  la: { flag: "🏛️", name: "Latijn", code: "LA", keys: ["ā","ē","ī","ō","ū"], good: ["Optime!","Bene!","Euge!"] },
  gr: { flag: "🏛️", name: "Grieks", code: "GR", keys: [], good: ["Εὖ γε!","Καλῶς!"] }
};
// Raad het vak van een woordenlijst: eerst de naam van de lijst ("Duits H3"), anders de woordjes zelf (lidwoorden, letters).
const LANG_HINTS = {
  de: [/^(der|die|das|den|dem|ein|eine|sich) /, /[äöüß]/],
  fr: [/^(le|la|les|un|une|des|du|se) |^l['’]|^s['’]/, /[èêàâçôûùîïœ]/],
  en: [/^(the|to|a|an) /],
  es: [/^(el|los|las|unos|unas) /, /[ñ¿¡áíóú]/]
};
function guessLang(title, words) {
  const t = String(title || "").toLowerCase();
  const named = Object.entries(LANGS).filter(([, L]) => new RegExp(`(^|[^a-z])${L.name.toLowerCase()}([^a-z]|$)`).test(t)).map(([c]) => c);
  if (named.length === 1) return named[0];
  const score = {};
  for (const w of words || []) {
    const v = String(w.vt || "").trim().toLowerCase();
    for (const [c, res] of Object.entries(LANG_HINTS)) if (res.some(re => re.test(v))) score[c] = (score[c] || 0) + 1;
  }
  const [a, b] = Object.entries(score).sort((x, y) => y[1] - x[1]);
  if (!a) return null;
  const n = (words || []).filter(w => w.vt).length;
  return a[1] >= Math.min(3, Math.ceil(n / 2)) && a[1] >= 2 * (b?.[1] || 0) ? a[0] : null;
}
const AVATARS = ["🦊","🦉","🐼","🐯","🐸","🦄","🐙","🚀","⚽","🏸","🎧","🌟","🐴","🐶","🐱","🎨"];
const COLORS = 6;
const DEFAULT_SETTINGS = { dailyCap: 150, goalMail: true, streak: { on: true, pauses: [] }, team: { enabled: true, goal: 800, prize: "Samen naar de film", spent: 0 } };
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
// Telefoon met de gezinscode: open voor alle kinderen van het gezin (de geheime code per kind is vervallen in versie 37)
const isDevice = () => !!S.member && !isParent() && !myKid();
const isOpen = id => !!id && (isParent() || myKid() === id || isDevice());
const settings = () => Object.assign(clone(DEFAULT_SETTINGS), S.family?.settings || {}, { team: Object.assign(clone(DEFAULT_SETTINGS.team), S.family?.settings?.team || {}), streak: Object.assign(clone(DEFAULT_SETTINGS.streak), S.family?.settings?.streak || {}) });
const kidById = id => S.kids.find(k => k.id === id);
const prog = id => ((S.progress[id] ||= { data: emptyProgress(), rev: 0 }).data);
// Voor welke kinderen een lijst is: kid_ids (sinds v45, één of meer kinderen), anders kid_id (één kind), anders null = alle kinderen.
const listKids = l => l.kid_ids?.length ? l.kid_ids : l.kid_id ? [l.kid_id] : null;
const listsFor = (kid, lang, onlyActive) => Object.values(S.lists)
  .filter(l => (!listKids(l) || listKids(l).includes(kid)) && (!lang || l.lang === lang) && (!onlyActive || l.active !== false))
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
// Woordjes uit de scanner die nog niet in een lijst staan; na 6 uur vervallen ze.
function takeImport() {
  const imp = lsGet("wp-import"); if (!imp) return null;
  try { localStorage.removeItem("wp-import"); sessionStorage.removeItem("wp-import"); } catch {}
  return Date.now() - (imp.at || 0) < 6 * 3600e3 && imp.words?.length ? imp : null;
}
function readHash() {
  const h = location.hash || "";
  let m = h.match(/^#import=([A-Za-z0-9_-]+)/);
  if (m) {
    try {
      const d = JSON.parse(b64urlDecode(m[1]));
      const words = (d.w || []).filter(p => Array.isArray(p) && p[0] && p[1]).map(p => ({ nl: String(p[0]).trim(), vt: String(p[1]).trim() }));
      // v61: in localStorage (niet sessionStorage), zodat de woordjes ook na inloggen of in een nieuw tabblad nog klaarstaan
      if (words.length) lsSet("wp-import", { title: String(d.t || "").slice(0, 80), lang: LANGS[d.l] ? d.l : "en", kidName: String(d.k || "").trim().slice(0, 30), words, at: Date.now() });
    } catch {}
    history.replaceState(null, "", location.pathname + location.search);
  }
  // v64: koppellink of QR-code (#koppel=…); oude links met de gezinscode (#code=…) werken niet meer
  m = h.match(/^#koppel=([A-Za-z0-9]+)/);
  if (m) { S.pairCode = m[1]; history.replaceState(null, "", location.pathname + location.search); }
  if (/^#code=/.test(h)) { S.pairOld = true; S.pairMsg = "Die link werkt niet meer. Vraag je ouder om je telefoon te koppelen."; history.replaceState(null, "", location.pathname + location.search); }
  if (h === "#telefoons") { S.goPhones = true; history.replaceState(null, "", location.pathname + location.search); }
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
  await pairLoadWaiting().catch(() => {});   // v64: telefoons die op toestemming wachten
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
  if (isParent()) {
    const [c] = await Promise.all([sb.rpc("family_codes"), pairLoadWaiting().catch(() => {})]);   // v64: wachtende telefoons voor de melding op het startscherm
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
    if (liveViews.has(S.view) && !S.modal && !S.tour) render();
  }
  catch { try { await loadMember(); if (!S.member) route(); } catch {} }  // bijv. telefoon afgemeld door een nieuwe code
}

async function route() {
  try {
    const { data } = await sb.auth.getSession();
    S.session = data.session;
    if (S.recovery && S.session) { S.view = "auth"; S.authMode = "newpass"; S.authMsg = "Kies een nieuw wachtwoord."; render(); return; }
    if (S.pairCode) {   // v64: koppellink of gescande QR-code
      const c = S.pairCode; S.pairCode = null;
      if (!S.session || S.session.user.is_anonymous) { pairClaim(c); return; }
      toast("Deze koppellink is voor de telefoon van een kind.");
    }
    if (!S.session) { S.view = S.pairOld ? "join" : otpPending() ? "auth" : "welcome"; if (S.view === "auth") S.authMode = "code"; S.pairOld = false; render(); return; }
    await loadMember();
    lsSet("wp-pcode", null);  // restje van de oudercode (vervallen in versie 16)
    if (!S.member) {
      const st = await sb.rpc("my_status");  // gezin uitgezet door de beheerder?
      S.view = !st.error && st.data === "disabled" ? "disabled" : S.session.user.is_anonymous ? "join" : "setup";
      if (S.view === "join") {   // v64: wacht deze telefoon nog op toestemming van de ouder?
        const ps = await sb.rpc("pair_status");
        if (!ps.error && ps.data === "wacht") { S.pairWait = "wacht"; pairPoll(); }
      }
      render(); return;
    }
    helloDevice();
    await loadAll();
    if (S.goPhones && isParent()) { S.goPhones = false; goPhones(); return; }   // v64: melding "Een telefoon wil meedoen"
    S.goPhones = false;
    if (isParent() && lsGet("wp-import")) { const imp = takeImport(); if (imp) { routeImport(imp); return; } }   // v61: naar de lijst waar de scanner voor geopend is, of laten kiezen
    const open = lsGet("wp-open");
    if (myKid() && kidById(myKid())) { S.kidId = myKid(); restoreSel(S.kidId); S.view = "kid"; }
    else if (isDevice() && kidById(open) && isOpen(open)) { S.kidId = open; restoreSel(open); S.view = "kid"; }   // nog open van de vorige keer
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
        if (data.reeks) P.data.reeks = data.reeks;   // v72: dagen-reeks, bepaald door de server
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
// De server weigert punten voor dit kind (zou zonder geheime code niet meer moeten gebeuren): punten blijven bewaard.
function codeLost(kid) {
  if (lsGet("wp-open") === kid) lsSet("wp-open", null);
  if (S.kidId === kid && S.view === "kid") { S.view = "home"; render(); }
  toast("Opslaan lukte niet. Je punten worden later nog een keer verstuurd.");
}
function openKid(id) {
  S.kidId = id; lsSet("wp-kid", id); restoreSel(id); S.view = "kid";
  if (isDevice()) lsSet("wp-open", id);
  render(); scrollTo(0, 0); flushPending();
}
// Terug naar het overzicht: de app opent de volgende keer niet meer vanzelf dit kind
function lockKid(id) { if (isDevice() && id) lsSet("wp-open", null); }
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
    <g clip-path="url(#${id})"><rect x="0" y="${y.toFixed(1)}" width="120" height="${(h + 4).toFixed(1)}" fill="var(--jar-fill)"/>${nuts.join("")}</g>
    <path d="M22 38 h76 q8 0 8 10 v94 q0 12 -12 12 h-68 q-12 0 -12 -12 v-94 q0 -10 8 -10z" fill="none" stroke="var(--jar-line)" stroke-width="3"/>
    <path d="M24 56 v70" stroke="var(--card)" stroke-width="4" stroke-linecap="round" opacity=".7"/>
  </svg>`;
}
/* Logo (sinds versie 30): de eigen logo-afbeelding van Noud (icons/logo.png). Klein in de bovenbalk, groot op het welkomstscherm. */
const brandMark = (big, tag = "div") => big
  ? `<${tag} class="logo logo-lg"><img src="icons/logo.png" alt="Woordjespot" width="360" height="182"></${tag}>`
  : `<${tag} class="logo"><img src="icons/logo-klein.png" alt="Woordjespot" width="96" height="48"></${tag}>`;
function topBar(title, back) {
  const help = ["home", "kid", "parent"].includes(S.view) ? `<button class="btn-ghost btn-sm help-btn" data-act="help" aria-label="Uitleg: hoe werkt Woordjespot?">?</button>` : "";
  const right = S.view === "home" && isParent() ? `<div class="top-actions">${help}<button class="btn-ghost btn-sm" data-act="open-parent">Beheer</button></div>` : help || `<span class="top-spacer"></span>`;
  return `<div class="top">
    ${back ? `<button class="btn-ghost btn-sm" data-act="${back}">← Terug</button>` : `<div class="brand">${brandMark(false, "h1")}</div>`}
    ${title ? `<h2 class="top-title">${esc(title)}</h2>` : ""}
    ${right}
  </div>`;
}
