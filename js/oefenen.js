/* Woordjespot – Oefenen: nakijken (check), vragen kiezen, punten en bonussen (BASE, award), oefenscherm en eindscherm.
 * Hoort bij app.js: alle bestanden in js/ en app.js delen dezelfde namen (gewone scripts, geen build-stap).
 * Volgorde staat in index.html. */
"use strict";

/* ---------- oefenen ---------- */
const wkey = (w, lang) => (lang || "") + ":" + String(w.vt || "").trim().toLowerCase();
// v66: "gekend" per richting en niet meer voor altijd. Per woord: s/m/d = reeks, gekend en laatste goede dag voor
// NL → vreemde taal; sr/mr/dr hetzelfde voor vreemde taal → NL. Oude gegevens (alleen m, zonder datum) tellen als
// NL → vreemde taal en blijven gekend tot het woord weer langskomt.
// v67: herhalen na een paar dagen (spaced repetition). Een gekend woord dat REVIEW_DAYS[stap] dagen niet goed is
// beantwoord, is weer aan de beurt ("herhalen", isDue): het komt dan vaker terug en levert volle punten op.
// Goed bij de herhaling = weer gekend en de volgende stap (3, 7, 14, 30, daarna steeds 60 dagen); fout = niet meer
// gekend en stap 0. De stap staat in r (NL → vreemde taal) en rr (vreemde taal → NL). Elk goed antwoord zet de datum
// op vandaag. Alles in progress.data.words (jsonb), dus geen databasewijziging nodig.
const REVIEW_DAYS = [3, 7, 14, 30, 60];
const daysSince = d => d ? Math.round((Date.parse(today()) - Date.parse(d)) / 864e5) : 0;
const dirKeys = dir => dir === "vt2nl" ? { s: "sr", m: "mr", d: "dr", r: "rr" } : { s: "s", m: "m", d: "d", r: "r" };
const reviewDays = (st, dir) => REVIEW_DAYS[Math.min(Math.max(0, st?.[dirKeys(dir).r] || 0), REVIEW_DAYS.length - 1)];
// v70: een woord dat al gekend was vóór v66 (m zonder datum en nooit in de andere richting geoefend) gold toen voor
// beide richtingen; het telt dus ook als gekend voor vreemde taal → NL (en bij "door elkaar"). Bij het eerstvolgende
// antwoord wordt dat vastgelegd in mr (upgradeLegacy), zodat het niet verloren gaat als d een datum krijgt.
const legacyKnown = st => !!st?.m && !st.d && st.mr === undefined && st.sr === undefined;
function upgradeLegacy(st) { if (legacyKnown(st)) st.mr = true; }
function isKnown(st, dir) {
  if (!st) return false;
  if (dir === "vt2nl" && legacyKnown(st)) return true;
  const k = dirKeys(dir);
  return !!st[k.m] && daysSince(st[k.d]) < reviewDays(st, dir);
}
// Gekend, maar weer aan de beurt om te herhalen
const isDue = (st, dir) => !!st?.[dirKeys(dir).m] && !isKnown(st, dir);
const dueFor = (st, dir) => dir === "mix" ? isDue(st, "nl2vt") || isDue(st, "vt2nl") : isDue(st, dir || "nl2vt");
// Gekend voor de gekozen richting; bij "door elkaar" in beide richtingen
const knownFor = (st, dir) => dir === "mix" ? isKnown(st, "nl2vt") && isKnown(st, "vt2nl") : isKnown(st, dir || "nl2vt");
const knownAny = st => isKnown(st, "nl2vt") || isKnown(st, "vt2nl");
const ARTICLES = /^(le|la|les|un|une|des|du|der|die|das|den|dem|ein|eine|einen|the|a|an|to|el|los|las|una|de|het|een)\s+|^l'/i;
function norm(s) { return String(s || "").toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").replace(/[.!?;:]+$/g, "").trim(); }
function noAccents(s) { return norm(s).replace(/ß/g, "ss").normalize("NFD").replace(/[̀-ͯ]/g, ""); }
// Een schuine streep binnen een zin geeft keuzes: "in het groen/blauw/zwart zetten" wordt
// "in het groen zetten", "in het blauw zetten" en "in het zwart zetten" (hooguit 64 combinaties).
function slashCombos(p) {
  let out = [""], last = 0;
  const re = /[^\s\/;,]+(?:\s*\/\s*[^\s\/;,]+)+/g; let m;
  while ((m = re.exec(p))) {
    const opts = m[0].split(/\s*\/\s*/), pre = p.slice(last, m.index);
    out = out.flatMap(o => opts.map(x => o + pre + x)).slice(0, 64); last = m.index + m[0].length;
  }
  return last ? out.map(o => o + p.slice(last)) : [];
}
// v62: een regel met schuine strepen aan beide kanten en evenveel keuzes wordt losse vragen,
// bijv. "Hoe ziet hij / zij eruit?" = "Il / Elle est comment ?" geeft "Hoe ziet hij eruit?" = "Il est comment ?"
// en "Hoe ziet zij eruit?" = "Elle est comment ?". De eerste keuze links hoort bij de eerste keuze rechts.
// Met ; (meerdere betekenissen), een ongelijk aantal of strepen aan maar één kant blijft het één vraag.
function splitWord(w) {
  const nl = String(w.nl || ""), vt = String(w.vt || "");
  if (nl.includes(";") || vt.includes(";")) return [w];
  const a = slashCombos(nl), b = slashCombos(vt);
  if (a.length < 2 || a.length !== b.length || a.length > 12) return [w];
  return a.map((x, i) => ({ nl: x.trim(), vt: b[i].trim() }));
}
/* v67: woord laten uitspreken met de ingebouwde spraak van de telefoon (Web Speech API, gratis, geen server). */
const canSpeak = lang => !!(LANGS[lang]?.say && typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined");
// "danser (elle danse)" → "danser"; "vert / verte" en "to attend; to join" → met een korte pauze ertussen
const speakText = s => String(s || "").replace(/\([^)]*\)/g, " ").split(/\s*[;\/]\s*/).map(x => x.replace(/\s+/g, " ").trim()).filter(Boolean).join(", ");
// v68: uitspraak vanzelf na elk antwoord, aan/uit per toestel (🔊/🔇 bovenaan het oefenscherm; localStorage wp-say = "0" is uit)
const SAY_KEY = "wp-say";
const sayOn = () => { try { return localStorage.getItem(SAY_KEY) !== "0"; } catch (e) { return true; } };
function setSay(on) {
  try { localStorage.setItem(SAY_KEY, on ? "1" : "0"); } catch (e) {}
  if (!on) try { speechSynthesis.cancel(); } catch (e) {}
}
// Geeft de uitspraak terug (of null). quiet = geen melding als de telefoon geen stem heeft (bij vanzelf uitspreken).
function speak(text, lang, quiet) {
  if (!canSpeak(lang)) return null;
  const L = LANGS[lang], want = L.say.toLowerCase(), voices = speechSynthesis.getVoices() || [];
  const vl = v => String(v.lang || "").replace("_", "-").toLowerCase();
  const mine = voices.filter(v => vl(v).startsWith(want.slice(0, 2)));
  if (voices.length && !mine.length) { if (!quiet) toast(`Deze telefoon heeft geen stem voor het ${L.name}. Die kun je toevoegen bij de spraakinstellingen van de telefoon.`); return null; }
  const voice = mine.find(v => vl(v) === want && v.localService) || mine.find(v => vl(v) === want) || mine[0];
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(speakText(text));
  u.lang = L.say; if (voice) u.voice = voice; u.rate = .9;
  speechSynthesis.speak(u);
  return u;
}
// Sommige browsers laden de stemmen pas later
try { speechSynthesis.getVoices(); } catch (e) {}
const expandWords = ws => (ws || []).filter(w => w.nl && w.vt).flatMap(splitWord);
// v66: een komma is geen "of" meer: bij "ja, graag" moet je "ja, graag" (of "ja graag") typen.
// Alleen een deel typen ("ja") is "bijna goed" (near-part). Meerdere betekenissen scheid je met ; of /.
function variants(answer) {
  const base = String(answer || ""), out = new Set();
  const parts = base.split(/\s*[\/;]\s*/).filter(Boolean);
  const combos = base.split(/\s*;\s*/).flatMap(slashCombos);
  for (const p of parts.concat(combos, [base])) {
    for (const x of [p, p.replace(/\([^)]*\)/g, ""), p.replace(/[()]/g, "")]) { out.add(norm(x)); out.add(norm(x.replace(/\s*,\s*/g, " "))); }
  }
  return [...out].filter(Boolean);
}
// De stukken tussen komma's, alleen als het antwoord echt een komma heeft (voor "bijna goed")
function commaParts(answer) {
  return [...new Set(variants(answer).filter(v => v.includes(",")).flatMap(v => v.split(/\s*,\s*/)).map(norm).filter(Boolean))];
}
// v66: apostrof vergeten of een spatie in plaats van de apostrof (l ecole, lecole, dont) = bijna goed
const noApos = s => noAccents(s).replace(/['\s]/g, "");
function check(typed, answer) {
  const t = norm(typed); if (!t) return "bad";
  const vs = variants(answer);
  if (vs.includes(t)) return "good";
  if (vs.some(v => noAccents(v) === noAccents(t))) return "near-accent";
  if (vs.some(v => v.includes("'") && noApos(v) === noApos(t))) return "near-apos";
  if (vs.some(v => noAccents(v.replace(ARTICLES, "")) === noAccents(t.replace(ARTICLES, "")))) return "near-article";
  if (commaParts(answer).some(v => noAccents(v) === noAccents(t))) return "near-part";
  return "bad";
}
function buildQueue(kid) {
  const p = prog(kid), lang = S.sel.lang, words = [];
  for (const id of S.sel.lists) for (const w of expandWords(S.lists[id]?.words)) words.push(w);
  const uniq = [...new Map(words.map(w => [norm(w.vt) + "|" + norm(w.nl), w])).values()];
  const pool = uniq.map(w => { const st = p.words[wkey(w, lang)] || {}; return { w, weight: knownFor(st, S.sel.dir) ? 1 : 3 + (st.w || 0) * 2 + Math.min(4, st.fl || 0) }; });
  // v69: Toets in willekeurige volgorde; sinds v71 hooguit TOETS_MAX (15) willekeurige woorden van de gekozen lijsten
  if (S.sel.mode === "toets") return { all: uniq, queue: shuffle(uniq).slice(0, TOETS_MAX).map(w => ({ w, dir: S.sel.dir === "mix" ? pick(["nl2vt", "vt2nl"]) : S.sel.dir })) };
  const n = Math.min(10, pool.length), out = [];
  while (out.length < n && pool.length) {
    const sum = pool.reduce((s, x) => s + x.weight, 0); let r = Math.random() * sum, i = 0;
    for (; i < pool.length; i++) { r -= pool[i].weight; if (r <= 0) break; }
    out.push(pool.splice(Math.min(i, pool.length - 1), 1)[0].w);
  }
  return { all: uniq, queue: out.map(w => ({ w, dir: S.sel.dir === "mix" ? pick(["nl2vt", "vt2nl"]) : S.sel.dir })) };
}
// Een rondje starten. Zonder argument: de gewone gewogen keuze uit de gekozen lijsten.
// Met { all, queue, mode, lang, tricky: true }: een rondje met alleen de lastige woorden van het vorige rondje (bundel 2).
function startPractice(opt) {
  const { all, queue } = opt || buildQueue(S.kidId);
  if (!queue.length) { toast("Deze lijst heeft nog geen woorden"); return; }
  let mode = opt?.mode || S.sel.mode;
  if (mode === "mc" && all.length < 4) { mode = "type"; toast("Te weinig woorden om te kiezen, we gaan typen"); }
  S.practice = { lang: opt?.lang || S.sel.lang, mode, all, queue, n: queue.length, retry: [], firstGood: 0, fixed: 0, i: 0, pts: 0, good: 0, bad: 0, streak: 0, best: 0, mastered: 0, state: "ask", fb: null, flipped: false, hint: false, capped: false, last: Date.now(), reviewed: 0,
    log: {}, tricky: !!opt?.tricky, answers: [], reeksWas: prog(S.kidId).reeks?.last || null };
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
  const P = S.practice; P.state = "ask"; P.hold = false; P.fb = null; P.flipped = false; P.hint = false;
  if (P.mode === "mc") {
    const { q, answer } = cur(), field = q.dir === "nl2vt" ? "vt" : "nl";
    const alsoRight = new Set(synonyms(q).map(norm));
    const others = shuffle(P.all.filter(w => norm(w[field]) !== norm(answer) && !alsoRight.has(norm(w[field])))).slice(0, 3).map(w => w[field]);
    P.choices = shuffle([answer, ...others]);
  }
}
const BASE = { flash: { good: 2, bad: 0 }, mc: { good: 5, bad: -1 }, type: { good: 10, near: 6, bad: -2 } };
BASE.toets = BASE.type;   // v69: Toets telt punten (en reeks, bonussen, gekend) als Typen
/* v69: Toets. Alle woorden van de gekozen lijsten typen, zonder hint, uitspraak of tussentijds nakijken;
   pas op het eindscherm het cijfer en welke woorden goed en fout waren. Alleen helemaal goed telt voor het cijfer
   (bijna goed, zoals een accent of lidwoord vergeten, is in de toets fout; punten krijg je er wel voor, net als bij Typen).
   Cijfer zoals op school: 70% goed = 6,0 (cesuur), 0% = 1,0 en 100% = 10,0, daartussen recht evenredig. */
const TOETS_CESUUR = 0.7;
const TOETS_MAX = 15;   // v71: een toets heeft hooguit 15 woorden, elke keer willekeurig gekozen
function toetsCijfer(good, n) {
  const s = n > 0 ? good / n : 0;
  const c = s < TOETS_CESUUR ? 1 + 5 * s / TOETS_CESUUR : 6 + 4 * (s - TOETS_CESUUR) / (1 - TOETS_CESUUR);
  return Math.round(Math.min(10, Math.max(1, c)) * 10) / 10;
}
const cijferTekst = c => c.toFixed(1).replace(".", ",");
// Oefentijd: de tijd sinds het vorige antwoord (of de start), hooguit 90 seconden per antwoord,
// zodat een telefoon die openstaat terwijl het kind iets anders doet niet meetelt.
const MAX_SECS = 90;
/* v72: dagen-reeks. De server telt en geeft de bonus (reeks_step en reeks_bonus in supabase/schema.sql, vanuit save_answers);
   hier alleen uitrekenen wat er nu te zien is, met dezelfde regels. progress.data.reeks = { n, last, joker, best }.
   Een dag telt vanaf REEKS_SECS oefentijd; één gemiste dag per 7 dagen vangt de joker op; pauzedagen (vakantiestand) tellen niet als gemist. */
const REEKS_SECS = 180;
const reeksBonus = n => n === 3 ? 25 : n > 0 && n % 7 === 0 ? 75 : 0;
const dagErbij = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const inPauze = (d, st) => (Array.isArray(st.pauses) ? st.pauses : []).some(x => x.from <= d && (!x.to || d < x.to));
function reeksNu(p) {
  const st = settings().streak, r = p.reeks || {}, nu = today(), pause = inPauze(nu, st);
  let n = r.last ? r.n || 0 : 0, joker = r.joker || null;
  if (r.last) for (let d = dagErbij(r.last, 1); d < nu; d = dagErbij(d, 1)) {
    if (inPauze(d, st)) continue;
    if (!joker || (Date.parse(d) - Date.parse(joker)) / 864e5 >= 7) joker = d; else { n = 0; joker = null; break; }
  }
  const done = !!r.last && r.last >= nu, secs = p.timeDays?.[nu] || 0;
  let volgende = n + 1; while (!reeksBonus(volgende)) volgende++;
  // jokerVrij: vangt de joker een gemiste dag van vandaag (of morgen, als vandaag al telt) op?
  const straks = done ? dagErbij(nu, 1) : nu;
  return { on: st.on !== false, pause, n, done, secs, volgende, bonus: done ? reeksBonus(n) : 0, best: r.best || 0,
    gered: n > 0 && joker === dagErbij(nu, -1), jokerVrij: !joker || (Date.parse(straks) - Date.parse(joker)) / 864e5 >= 7 };
}
const dagen = n => `${n} ${n === 1 ? "dag" : "dagen"}`;
function reeksHtml(p) {
  const R = reeksNu(p); if (!R.on) return "";
  const min = Math.max(1, Math.ceil((REEKS_SECS - R.secs) / 60)), nog = R.volgende - R.n;
  const nuTekst = R.done ? `✓ Vandaag telt mee.${R.bonus ? ` Je kreeg <b>+${R.bonus} bonuspunten</b>!` : ""}`
    : R.secs >= REEKS_SECS ? "Nog één woordje en vandaag telt mee."
    : R.pause && !R.secs ? "Vakantiestand: je reeks blijft staan. Oefenen mag en telt gewoon mee."
    : `${R.secs ? "Nog" : "Oefen vandaag"} ${min} ${min === 1 ? "minuut" : "minuten"}${R.secs ? " oefenen" : ""} ${R.n ? "en je reeks groeit." : "en je reeks begint."}`;
  return `<section class="card reeks-card${R.done ? " is-done" : ""}" aria-label="Dagen-reeks">
    <span class="reeks-vuur" aria-hidden="true">${R.pause && !R.done ? "🏖️" : "🔥"}</span>
    <div class="reeks-body"><h3>${R.n ? `${dagen(R.n)} op rij` : "Begin een dagen-reeks"}</h3><p class="small">${nuTekst}</p>
      <p class="small muted">Nog ${dagen(nog)} tot <b>+${reeksBonus(R.volgende)}</b>${R.n ? ` · ${R.gered ? "🃏 joker redde je reeks" : R.jokerVrij ? "🃏 joker klaar" : "🃏 joker gebruikt"}` : ""}</p></div></section>`;
}
// Eindscherm: alleen in de ronde waarin de dag voor het eerst meetelt (P.reeksWas = laatste dag bij de start)
function reeksDoneHtml(P, p) {
  const R = reeksNu(p); if (!R.on || !R.done || P.reeksWas === today()) return "";
  return `<div class="card reeks-card is-done" role="status"><span class="reeks-vuur" aria-hidden="true">🔥</span><div class="reeks-body"><h3>${dagen(R.n)} op rij!</h3><p class="small">${R.bonus ? `<b>+${R.bonus} bonuspunten</b> voor je dagen-reeks.` : `Vandaag telt mee. Nog ${dagen(R.volgende - R.n)} tot +${reeksBonus(R.volgende)}.`}</p></div></div>`;
}
function award(result) {
  const P = S.practice, kid = S.kidId, p = prog(kid), { q } = cur();
  const key = wkey(q.w, P.lang), st = (p.words[key] ||= { s: 0, c: 0, w: 0 });
  upgradeLegacy(st);
  const ok = result !== "bad", k = dirKeys(q.dir), wasKnown = isKnown(st, q.dir);
  // Flitsen kijkt het kind zelf na: telt niet mee voor de reeks, de bonussen of "gekend"
  const flash = P.mode === "flash";
  let delta = ok ? (result === "near" ? BASE[P.mode].near : BASE[P.mode].good) : BASE[P.mode].bad;
  const notes = [];
  if (flash) {
    if (ok) { P.good++; if (wasKnown) delta = Math.ceil(delta / 2); st.fl = Math.max(0, (st.fl || 0) - 1); }
    else { P.bad++; st.fl = (st.fl || 0) + 1; }   // vaker terug in de rondjes
  } else if (ok) {
    P.streak++; P.best = Math.max(P.best, P.streak); P.good++;
    if (wasKnown && delta > 0) delta = Math.ceil(delta / 2);
    if (P.streak >= 5 && delta > 0) { delta *= 2; notes.push(`🔥 ${P.streak} op rij: dubbele punten`); }
    st[k.s] = (st[k.s] || 0) + 1; st.c++;
    const expired = !!st[k.m] && !wasKnown;
    st[k.d] = today();
    if (expired) {   // v67: herhaling goed = volgende stap
      st[k.r] = Math.min((st[k.r] || 0) + 1, REVIEW_DAYS.length - 1); P.reviewed++;
      notes.push(`🔁 Nog steeds gekend! Over ${REVIEW_DAYS[st[k.r]]} dagen komt dit woord terug.`);
    }
    else if (st[k.s] >= 3 && !st[k.m]) {
      st[k.m] = true; st[k.r] = 0; P.mastered++;
      if (st.w > 0 && !st.b) { st.b = true; delta += 15; notes.push("Comeback-bonus +15: dit woord ken je nu!"); }
      else notes.push("Dit woord ken je nu!");
    }
  } else { P.streak = 0; P.bad++; st[k.s] = 0; st.w++; st[k.m] = false; st[k.r] = 0; }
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
  if (P.mode === "toets") { toetsAnswer(result, given); return; }
  const L = LANGS[P.lang] || LANGS.en;
  let kind = result, msg;
  if (result === "near-accent") { kind = "near"; msg = "Bijna! Let op de accenten of de ß."; }
  else if (result === "near-article") { kind = "near"; msg = "Bijna! Vergeet het lidwoord niet."; }
  else if (result === "near-apos") { kind = "near"; msg = "Bijna! Let op de apostrof (')."; }
  else if (result === "near-part") { kind = "near"; msg = "Bijna! Het hele antwoord is langer."; }
  else if (result === "good" && P.hint && P.mode === "type") { kind = "near"; msg = "Goed, met hint."; }
  else if (result === "good") msg = pick(L.good.concat(["Goed zo!", "Knap!"]));
  else msg = pick(["Helaas", "Net niet", "Oeps"]);
  const r = award(kind === "near" ? "near" : kind === "good" ? "good" : "bad");
  noteRetry(kind !== "bad");
  P.state = "answered"; P.fb = { kind: kind === "good" ? "ok" : kind === "near" ? "near" : "no", msg, delta: r.delta, notes: r.notes, given };
  render();
  // Kiezen en Typen: na een goed antwoord vanzelf door (Kiezen 1,1 s; Typen of met de reeksmelding 🔥 X op rij 1,6 s, zodat je die nog leest).
  // Bijna goed, fout en andere meldingen (gekend, comeback, dagmaximum) wachten op een tik.
  // v68: het woord in de vreemde taal vanzelf uitspreken (als de uitspraak aan staat). Gaat de vraag vanzelf door,
  // dan pas als de stem klaar is (minstens de gewone wachttijd; hooguit 6 s als de telefoon geen "klaar" meldt).
  const said = sayOn() ? speak(cur().q.w.vt, P.lang, true) : null;
  const onlyStreak = r.notes.every(n => n.startsWith("🔥") || n.startsWith("🔁"));
  if (kind === "good" && onlyStreak && (P.mode === "mc" || P.mode === "type")) {
    clearTimeout(P.t);
    const wait = P.mode === "mc" && !r.notes.length ? 1100 : 1600, t0 = Date.now(), i0 = P.i;
    const go = () => { if (S.practice === P && P.i === i0 && P.state === "answered" && !P.hold) next(); };
    if (said) {
      let done = false;
      const fin = () => { if (done || P.i !== i0 || P.hold) return; done = true; clearTimeout(P.t); P.t = setTimeout(go, Math.max(400, wait - (Date.now() - t0))); };
      said.onend = fin; said.onerror = fin;
      P.t = setTimeout(go, 6000);
    } else P.t = setTimeout(go, wait);
  }
  else document.querySelector('[data-act="next"]')?.focus();
}
// v69: antwoord in de toets: punten en voortgang zoals bij Typen, maar geen melding en meteen de volgende vraag
function toetsAnswer(result, given) {
  const P = S.practice, { q, answer: ans } = cur();
  const kind = result === "good" ? "good" : result.startsWith("near") ? "near" : "bad";
  award(kind);
  P.answers.push({ w: q.w, dir: q.dir, given: given || "", kind, answer: ans });
  const lk = q.dir + "|" + norm(q.w.vt) + "|" + norm(q.w.nl);
  P.log[lk] = { w: q.w, dir: q.dir, bad: kind === "good" ? 0 : 1, last: kind === "good", order: Object.keys(P.log).length };
  if (kind === "good") P.firstGood++;
  P.state = "answered";
  next();
}
/* Foute woorden herhalen (sinds versie 28): een woord dat fout gaat (of "Wist ik nog niet" bij Flitsen)
   komt aan het eind van het rondje nog een keer terug, in dezelfde richting. Gaat het dan weer fout,
   dan nog één keer: hooguit RETRY_MAX keer extra per woord, zodat een rondje nooit eindeloos doorgaat.
   Bijna goed telt als goed. Het eindscherm telt alleen de eerste poging (firstGood van n). */
const RETRY_MAX = 2;
function noteRetry(ok) {
  const P = S.practice, q = P.queue[P.i];
  // Bundel 2: per woord en richting bijhouden hoe elke poging ging (fout of "Wist ik nog niet" = lastig; bijna goed telt als goed)
  const lk = q.dir + "|" + norm(q.w.vt) + "|" + norm(q.w.nl), e = (P.log[lk] ||= { w: q.w, dir: q.dir, bad: 0, last: null, order: Object.keys(P.log).length });
  if (!ok) e.bad++; e.last = ok;
  if (!q.again && ok) P.firstGood++;
  if (q.again && ok) P.fixed++;
  if (!ok && (q.again || 0) < RETRY_MAX) P.retry.push({ w: q.w, dir: q.dir, again: (q.again || 0) + 1 });
}
const retryNext = P => P.i + 1 >= P.queue.length && P.retry.length > 0;
function next() {
  const P = S.practice; clearTimeout(P.t);
  if (retryNext(P)) { P.queue.push(...shuffle(P.retry)); P.retry = []; }
  if (P.i + 1 >= P.queue.length) { S.view = "done"; render(); scrollTo(0, 0); celebrate(P.firstGood >= P.n * 0.7 ? 140 : 60); pushDone(P); return; }
  P.i++; prepQ(); render(); focusAnswer();
}
// Lastige woorden van dit rondje: minstens één keer fout (of "Wist ik nog niet" bij Flitsen), in de volgorde waarin ze kwamen.
// fixed = de laatste poging ging goed (bij de herhaling); anders nog fout.
function trickyWords(P) { return Object.values(P.log || {}).filter(e => e.bad > 0).sort((a, b) => a.order - b.order).map(e => ({ w: e.w, dir: e.dir, fixed: e.last === true })); }
// Nieuw rondje met alleen de lastige woorden (zelfde vorm, richting per woord; de antwoordpool voor Kiezen blijft die van het vorige rondje).
function startTricky() {
  const P = S.practice; if (!P || S.view !== "done") return;
  const t = trickyWords(P); if (!t.length) return;
  startPractice({ all: P.all, queue: t.map(x => ({ w: x.w, dir: x.dir })), mode: P.mode === "toets" ? "type" : P.mode, lang: P.lang, tricky: true });
}
function hintText(ans) {
  const first = String(ans).split(/\s*[\/;]\s*/)[0].trim();
  const m = first.match(ARTICLES), art = m ? m[0] : "";
  return art + first.slice(art.length, art.length + 2) + "…";
}
function focusAnswer() { document.getElementById("ans")?.focus(); }

function viewPractice() {
  const P = S.practice, k = kidById(S.kidId), L = LANGS[P.lang] || LANGS.en, { q, prompt, answer: ans } = cur();
  if (P.mode === "toets") return viewToets();
  const toLang = q.dir === "nl2vt" ? L.name : "Nederlands";
  const review = P.mode !== "flash" && P.state === "ask" && !q.again && isDue(prog(S.kidId).words[wkey(q.w, P.lang)], q.dir);
  // 🔊 Luister: alleen als het woord in de vreemde taal in beeld staat (dus niet vóór het antwoord bij NL → vreemde taal)
  const sayBtn = canSpeak(P.lang) && (q.dir === "vt2nl" || P.state === "answered" || P.flipped)
    ? `<button type="button" class="btn-ghost btn-sm speak-btn" data-act="speak" aria-label="Luister hoe je ${esc(q.w.vt)} uitspreekt">🔊 Luister</button>` : "";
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
        <input id="ans" aria-label="Jouw vertaling" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Typ in het ${esc(toLang)}" ${P.state === "answered" ? "disabled" : ""} value="${esc(P.fb?.given || "")}">
        ${keys.length && P.state === "ask" ? `<div class="keys">${keys.map(c => `<button type="button" data-act="key" data-c="${esc(c)}">${esc(c)}</button>`).join("")}</div>` : ""}
        ${P.state === "ask" ? `<div class="hintrow"><button type="button" class="btn-ghost" data-act="hint" ${P.hint ? "disabled" : ""}>${P.hint ? `Hint: ${esc(hintText(ans))}` : "Hint"}</button><button class="btn-primary" type="submit">Check</button></div>` : ""}
      </form>`;
  }
  const fb = P.fb ? `<div class="fb ${P.fb.kind} pop" role="status">${esc(P.fb.msg)} <span class="pts-pop">${P.fb.delta > 0 ? "+" + P.fb.delta : P.fb.delta < 0 ? P.fb.delta : ""}</span>
      ${P.fb.kind !== "ok" ? `<span class="ans">Het juiste antwoord: <b>${esc(ans)}</b></span>` : ""}
      ${P.fb.notes.map(n => `<span class="ans">${esc(n)}</span>`).join("")}</div>` : "";
  return `<div ${kidStyle(k)} class="stack-lg practice-screen">
    <header class="practice-heading"><button class="btn-ghost btn-sm" data-act="quit" aria-label="Stoppen met oefenen">✕</button><h1>${P.mode === "flash" ? "Flitsen" : P.mode === "mc" ? "Kiezen" : "Typen"}</h1>${canSpeak(P.lang) ? `<button class="btn-ghost btn-sm say-toggle" data-act="say-toggle" aria-pressed="${sayOn()}" aria-label="${sayOn() ? "Uitspraak staat aan, tik om uit te zetten" : "Uitspraak staat uit, tik om aan te zetten"}">${sayOn() ? "🔊" : "🔇"}</button>` : ""}</header>
    <div class="ptop practice-progress"><div class="bar" role="progressbar" aria-label="Voortgang van deze ronde" aria-valuemin="0" aria-valuemax="${P.queue.length}" aria-valuenow="${P.i + (P.state === "answered" ? 1 : 0)}"><i style="width:${pct(P.i + (P.state === "answered" ? 1 : 0), P.queue.length)}%"></i></div><span class="num small">${P.i + 1} / ${P.queue.length}</span><span class="num pts-chip" aria-label="${P.pts} punten in deze ronde">${P.pts > 0 ? "+" : ""}${P.pts} pt</span>${P.streak >= 2 ? `<span class="streak practice-streak">🔥 ${P.streak} op rij</span>` : ""}</div>
    <div class="qcard">
      ${q.again ? `<div class="again small">🔁 Nog een keer: deze ging net fout</div>` : ""}
      <div class="label">${vakVlag(q.dir === "nl2vt" ? P.lang : "nl")} ${P.mode === "flash" ? "Weet je het?" : `Vertaal naar het ${esc(toLang)}`}</div>
      ${review ? `<div class="again small review-note">🔁 Herhaling: deze kende je al. Weet je hem nog?</div>` : ""}
      ${body}${sayBtn}${fb}
      ${P.state === "answered" ? `<button class="btn-primary btn-block" data-act="next">${retryNext(P) ? "Nog even de foute woorden" : P.i + 1 >= P.queue.length ? "Klaar!" : "Volgende"}</button>` : ""}
    </div>
  </div>`;
}
// v69: toetsscherm: alleen de vraag, typen en door. Geen punten, reeks, hint of uitspraak in beeld (dat zou verklappen of het goed was).
function viewToets() {
  const P = S.practice, k = kidById(S.kidId), L = LANGS[P.lang] || LANGS.en, { q, prompt } = cur();
  const toLang = q.dir === "nl2vt" ? L.name : "Nederlands", keys = q.dir === "nl2vt" ? L.keys : [];
  const last = P.i + 1 >= P.queue.length;
  return `<div ${kidStyle(k)} class="stack-lg practice-screen toets-screen">
    <header class="practice-heading"><button class="btn-ghost btn-sm" data-act="toets-quit" aria-label="Stoppen met de toets">✕</button><h1>Toets</h1><span class="kid-top-spacer" aria-hidden="true"></span></header>
    <div class="ptop practice-progress"><div class="bar" role="progressbar" aria-label="Voortgang van de toets" aria-valuemin="0" aria-valuemax="${P.queue.length}" aria-valuenow="${P.i}"><i style="width:${pct(P.i, P.queue.length)}%"></i></div><span class="num small">${P.i + 1} / ${P.queue.length}</span></div>
    <div class="qcard">
      <div class="label">${vakVlag(q.dir === "nl2vt" ? P.lang : "nl")} Vertaal naar het ${esc(toLang)}</div>
      <div class="qword">${esc(prompt)}</div>
      <form data-form="type" class="stack" autocomplete="off">
        <input id="ans" aria-label="Jouw vertaling" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Typ in het ${esc(toLang)}">
        ${keys.length ? `<div class="keys">${keys.map(c => `<button type="button" data-act="key" data-c="${esc(c)}">${esc(c)}</button>`).join("")}</div>` : ""}
        <div class="hintrow"><button type="button" class="btn-ghost" data-act="toets-skip">Weet ik niet</button><button class="btn-primary" type="submit">${last ? "Inleveren" : "Volgende"}</button></div>
      </form>
      <p class="small muted">Je ziet pas aan het eind wat goed en fout was, en je cijfer.</p>
    </div>
  </div>`;
}
// v69: eindscherm van de toets: cijfer, punten en per woord goed of fout
function viewToetsDone() {
  const P = S.practice, k = kidById(S.kidId), p = prog(k.id);
  const n = P.answers.length, good = P.answers.filter(a => a.kind === "good").length, c = toetsCijfer(good, n);
  const wrong = P.answers.filter(a => a.kind !== "good"), right = P.answers.filter(a => a.kind === "good");
  const title = good === n ? "Foutloos!" : c >= 5.5 ? "Voldoende!" : "Nog even oefenen";
  const from = a => a.dir === "nl2vt" ? a.w.nl : a.w.vt;
  const item = a => `<li class="tricky-item toets-${a.kind}"><span class="tricky-q">${esc(from(a))}</span><span class="tricky-a"><span class="tricky-arrow" aria-hidden="true">→ </span>${esc(a.answer)}</span>${a.kind === "good" ? "" : `<span class="tricky-st small">${a.given ? `Jij: <s>${esc(a.given)}</s>` : "Niet ingevuld"}${a.kind === "near" ? " · bijna goed, telt in de toets als fout" : ""}</span>`}</li>`;
  return `<div ${kidStyle(k)} class="stack-lg done-screen toets-done">${visualTopBar("", "kid")}
    <div class="done-heading"><span class="done-star" aria-hidden="true">✦</span><h1>${title}</h1><p>Toets van ${n} ${n === 1 ? "woord" : "woorden"}</p></div>
    <div class="card stack done-card"><p class="label">Jouw cijfer</p><div><span class="num bigpts done-pts toets-cijfer ${c >= 5.5 ? "is-pass" : "is-fail"}">${cijferTekst(c)}</span></div>
      <div class="done-stats"><div><b class="num">${good}/${n}</b><span>goed (${pct(good, n)}%)</span></div><div><b class="num">${P.pts > 0 ? "+" : ""}${P.pts}</b><span>punten voor je pot</span></div></div>
      <p class="small">70% goed is een 6.</p>
    </div>
    ${reeksDoneHtml(P, p)}
    ${wrong.length ? `<section class="card stack tricky-card"><h2>Fout (${wrong.length})</h2><ul class="tricky-list">${wrong.map(item).join("")}</ul></section>` : ""}
    ${right.length ? `<section class="card stack tricky-card"><h2>Goed (${right.length})</h2>${right.length > 5 && wrong.length ? `<details class="tricky-more"><summary>Bekijk de ${right.length} goede woorden</summary><ul class="tricky-list">${right.map(item).join("")}</ul></details>` : `<ul class="tricky-list">${right.map(item).join("")}</ul>`}</section>` : ""}
    <div class="stack done-actions">${wrong.length ? `<button class="btn-primary btn-block btn-lg" data-act="practice-tricky">Oefen de foute woorden <span aria-hidden="true">→</span></button><button class="btn-block done-again" data-act="start">Nog een toets</button>` : `<button class="btn-primary btn-block btn-lg" data-act="start">Nog een toets <span aria-hidden="true">→</span></button>`}<button class="btn-ghost btn-block" data-act="kid">Terug naar mijn pot</button></div>
  </div>`;
}
function viewDone() {
  if (S.practice?.mode === "toets") return viewToetsDone();
  const P = S.practice, k = kidById(S.kidId), p = prog(k.id);
  const remaining = Math.max(0, k.goal - p.points), score = P.firstGood / P.n, tricky = trickyWords(P);
  const title = score === 1 ? "Foutloos!" : score >= .7 ? "Goed gedaan!" : "Lekker geoefend!";
  return `<div ${kidStyle(k)} class="stack-lg done-screen">${visualTopBar("", "kid")}
    <div class="done-heading"><span class="done-star" aria-hidden="true">✦</span><h1>${title}</h1><p>Weer een ronde voor je pot.</p></div>
    <div class="card stack done-card"><p class="label">Punten deze ronde</p><div><span class="num bigpts done-pts">${P.pts > 0 ? "+" : ""}${P.pts}</span> <span class="muted">punten</span></div>
      <div class="done-stats"><div><b class="num">${P.firstGood}/${P.n}</b><span>meteen goed</span></div><div><b class="num">${P.fixed}</b><span>bij herhaling goed</span></div></div>
      ${P.best >= 3 ? `<p class="small">🔥 Langste reeks: ${P.best} goed op rij</p>` : ""}${P.mastered ? `<p class="small">${P.mastered} ${P.mastered === 1 ? "woord" : "woorden"} nu gekend</p>` : ""}${P.reviewed ? `<p class="small">🔁 ${P.reviewed} ${P.reviewed === 1 ? "woord" : "woorden"} herhaald en nog steeds gekend</p>` : ""}
    </div>
    ${reeksDoneHtml(P, p)}
    ${trickyHtml(P)}
    <section class="card done-pot"><div aria-hidden="true">${playfulJar(k.goal > 0 ? p.points/k.goal : 0)}</div><div class="stack"><span class="label">Jouw pot</span><h2>${p.points} punten</h2>${k.goal > 0 ? `<div class="bar"><i style="width:${pct(p.points,k.goal)}%"></i></div><p class="small">${remaining ? `Nog ${remaining} punten tot ${esc(k.prize || "je beloning")}` : "Je pot is vol! Claim je prijs."}</p>` : '<p class="small">Je ouder kan een spaardoel instellen.</p>'}</div></section>
    <div class="stack done-actions">${tricky.length ? `<button class="btn-primary btn-block btn-lg" data-act="practice-tricky">Oefen lastige woorden <span aria-hidden="true">→</span></button><button class="btn-block done-again" data-act="start">Nog een ronde</button>` : `<button class="btn-primary btn-block btn-lg" data-act="start">Nog een ronde <span aria-hidden="true">→</span></button>`}<button class="btn-ghost btn-block" data-act="kid">Terug naar mijn pot</button></div>
  </div>`;
}

/* Bundel 2: kaart "Nog even oefenen" op het eindscherm (opmaak: ChatGPT). Maximaal drie meteen zichtbaar, de rest onder "Bekijk alle …". */
function trickyHtml(P) {
  const t = trickyWords(P); if (!t.length) return "";
  const from = q => q.dir === "nl2vt" ? q.w.nl : q.w.vt, to = q => q.dir === "nl2vt" ? q.w.vt : q.w.nl;
  const item = q => `<li class="tricky-item"><span class="tricky-q">${esc(from(q))}</span><span class="tricky-a"><span class="tricky-arrow" aria-hidden="true">→ </span>${esc(to(q))}</span><span class="tricky-st small">${q.fixed ? "✓ bij herhaling goed" : "✕ nog lastig"}</span></li>`;
  const flash = P.mode === "flash";
  return `<section class="card stack tricky-card" aria-labelledby="tricky-title"><h2 id="tricky-title">Nog even oefenen</h2>
    <p class="small">${flash ? "Deze woorden wist je in deze ronde nog niet (je keek ze zelf na)." : "Deze woorden gingen in deze ronde minstens één keer fout."}</p>
    <ul class="tricky-list">${t.slice(0, 3).map(item).join("")}</ul>
    ${t.length > 3 ? `<details class="tricky-more"><summary>Bekijk alle ${t.length} woorden</summary><ul class="tricky-list">${t.slice(3).map(item).join("")}</ul></details>` : ""}
  </section>`;
}
