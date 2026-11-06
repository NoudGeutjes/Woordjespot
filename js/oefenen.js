/* Woordjespot – Oefenen: nakijken (check), vragen kiezen, punten en bonussen (BASE, award), oefenscherm en eindscherm.
 * Hoort bij app.js: alle bestanden in js/ en app.js delen dezelfde namen (gewone scripts, geen build-stap).
 * Volgorde staat in index.html. */
"use strict";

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
