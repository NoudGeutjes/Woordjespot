/* Woordjespot – Woordenlijsten automatisch opslaan (sinds v46).
 * Hoort bij app.js: alle bestanden in js/ en app.js delen dezelfde namen (gewone scripts, geen build-stap).
 * Volgorde staat in index.html (na beheer.js, vóór acties.js).
 *
 * Werking in het kort:
 * - Elke wijziging in de lijsteditor gaat eerst als concept naar dit apparaat (localStorage "wp-drafts",
 *   per ouderaccount + gezin + lijst). Concepten van een ander account of gezin worden nooit getoond of verstuurd.
 * - 800 ms na de laatste wijziging gaat een geldige versie naar de server. Per lijst loopt er hooguit één verzoek;
 *   wat er intussen verandert gaat daarna mee. "Opgeslagen" pas als de nieuwste versie bevestigd is.
 * - Een nieuwe lijst krijgt meteen een eigen id (uuid). De eerste keer is het een insert met dat id; een tweede insert
 *   met hetzelfde id (bijv. antwoord kwijtgeraakt) geeft 23505 en wordt dan een update. Zo ontstaat er nooit een dubbele lijst.
 * - Geldig = minstens één compleet woordpaar, geen half ingevulde rij, een kind aangevinkt en geen open vraag over het vak.
 *   Anders blijft het een concept op dit apparaat en blijft de versie op de server staan (er wordt niets weggefilterd).
 * - Conflict: kolom lists.rev (trigger telt op bij elke update). We werken bij met .eq("rev", base); raakt dat niets,
 *   dan is de lijst ergens anders aangepast of verwijderd. Zonder rev-kolom (oude database) werkt alles, zonder conflictmelding.
 */
"use strict";

const DRAFTS = "wp-drafts";
const SAVE_DELAY = 800;
const AS = { cur: null, jobs: {}, noRev: false, localFail: false };
const asOwner = () => S.session?.user?.id && S.family?.id && isParent() ? S.session.user.id + ":" + S.family.id : null;
const newListId = () => (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)));

/* ---------- concepten op dit apparaat ---------- */
function draftsAll() { try { return JSON.parse(localStorage.getItem(DRAFTS) || "{}") || {}; } catch { return {}; } }
function draftsPut(all) { localStorage.setItem(DRAFTS, JSON.stringify(all)); }   // gooit een fout als het niet lukt
function myDrafts() { const o = asOwner(); return o ? Object.values(draftsAll()).filter(d => d.owner === o && (d.dirty || d.bulk)) : []; }
function draftFor(id) { const o = asOwner(); return o ? draftsAll()[o + ":" + id] || null : null; }
function writeDraft(E) {
  try {
    const all = draftsAll();
    all[E.owner + ":" + E.key] = { owner: E.owner, id: E.key, created: E.created, base: E.base, title: E.title, lang: E.lang, kids: E.kids, words: E.words,
      bulk: E.bulk || "", langOk: E.langOk || null, dirty: E.seq !== E.savedSeq, at: Date.now() };
    draftsPut(all); E.localOk = true; AS.localFail = false;
  } catch { E.localOk = false; AS.localFail = true; }
}
function dropDraft(owner, id) { try { const all = draftsAll(); delete all[owner + ":" + id]; draftsPut(all); } catch {} }

/* ---------- editor openen ---------- */
function makeEdit(id, imp) {
  const owner = asOwner();
  if (id && AS.jobs[id] && AS.jobs[id].owner === owner) return AS.jobs[id];   // wordt nog op de achtergrond opgeslagen: zelfde sessie verder
  const d = id ? draftFor(id) : null;
  let E;
  if (id && S.lists[id]) {
    const l = S.lists[id];
    E = { key: id, id, created: true, base: l.rev ?? 0, kids: listKids(l) ? listKids(l).filter(x => kidById(x)) : S.kids.map(k => k.id), lang: l.lang, title: l.title, words: clone(l.words || []), active: l.active };
  } else if (d) {   // concept van een nieuwe lijst die nog niet op de server staat
    E = { key: d.id, id: null, created: false, base: 0, kids: d.kids || [], lang: d.lang, title: d.title, words: d.words || [], active: true };
  } else {
    const lang = imp?.lang || S.newLang || "en";
    const who = S.kids.filter(k => k.langs?.includes(lang));
    const named = imp?.kidName ? S.kids.find(k => k.name.trim().toLowerCase() === imp.kidName.toLowerCase()) : null;
    // standaard aangevinkt: de kinderen die dit vak hebben (geen enkel kind met dit vak: allemaal)
    const kids = named ? [named.id] : imp?.kidName ? [] : who.length ? who.map(k => k.id) : S.kids.map(k => k.id);
    E = { key: newListId(), id: null, created: false, base: 0, kids, lang, title: imp?.title || "", words: imp?.words?.length ? clone(imp.words) : [{ nl: "", vt: "" }], active: true,
      imported: !!imp, kidMiss: imp?.kidName && !named ? imp.kidName : null };
  }
  Object.assign(E, { owner, startedNew: !E.created, seq: 0, savedSeq: 0, st: "idle", bulk: "", timer: null, inflight: null, again: false, dead: false });
  if (d) {   // concept terugzetten (na verversen, terug in de app, of na "Verder")
    Object.assign(E, { title: d.title, lang: d.lang, kids: d.kids || [], words: d.words?.length ? d.words : [{ nl: "", vt: "" }], bulk: d.bulk || "", langOk: d.langOk || null });
    if (E.created && d.base != null) E.base = d.base;
    if (d.dirty) { E.seq = 1; E.restored = true; }
  }
  if (E.imported && !d) E.seq = 1;   // woordjes uit de scanner: meteen opslaan zodra het kan
  return E;
}
function startEdit(E) {
  S.edit = E; AS.cur = E; S.view = "edit"; render(); scrollTo(0, 0);
  if (E.seq !== E.savedSeq) { writeDraft(E); E.st = null; flush(E); } else setSaveState(E);
}

/* ---------- invoer ---------- */
// Leest het editorscherm in E (zonder opnieuw te tekenen).
function collectInto(E) {
  if (!E) return;
  const g = id => document.getElementById(id);
  if (!g("ltitle")) return;
  E.title = g("ltitle").value;
  if (g("llang")) E.lang = g("llang").value;
  const boxes = document.querySelectorAll("[data-lkid]");
  if (boxes.length) E.kids = [...boxes].filter(b => b.checked).map(b => b.dataset.lkid);
  document.querySelectorAll("[data-row]").forEach(inp => { const w = E.words[+inp.dataset.row]; if (w) w[inp.dataset.f] = inp.value; });
  if (g("bulk")) E.bulk = g("bulk").value;
}
// Iets aan de lijst veranderd: concept bewaren en over 800 ms opslaan.
function editChanged(E, onlyLocal) {
  if (!E || E.dead) return;
  if (!onlyLocal) E.seq++;
  writeDraft(E);
  if (onlyLocal) return;
  clearTimeout(E.timer);
  const ev = checkEdit(E);
  if (!ev.ok || !AS.localOk()) setSaveState(E, ev);
  else if (E.st !== "busy" && E.st !== "conflict" && E.st !== "deleted") setSaveState(E, null, "busy");
  E.timer = setTimeout(() => flush(E), SAVE_DELAY);
}
AS.localOk = () => !AS.localFail;
$app.addEventListener("input", e => {
  const E = AS.cur; if (!E || S.edit !== E || S.view !== "edit") return;
  const t = e.target;
  if (t.id === "bulk") { E.bulk = t.value; editChanged(E, true); return; }
  if (t.id === "ltitle" || t.dataset.row != null) { collectInto(E); editChanged(E); }
});
$app.addEventListener("change", e => {
  const E = AS.cur; if (!E || S.edit !== E || S.view !== "edit") return;
  if (e.target.id === "llang" || e.target.dataset.lkid != null) { collectInto(E); editChanged(E); }
});

/* ---------- controleren ---------- */
function editWords(E) { return E.words.map(w => ({ nl: String(w.nl ?? "").trim(), vt: String(w.vt ?? "").trim() })); }
function checkEdit(E) {
  const ws = editWords(E), full = ws.filter(w => w.nl && w.vt);
  const half = ws.findIndex(w => !!w.nl !== !!w.vt);
  if (half >= 0) return { ok: false, why: `Maak het woordpaar compleet (rij ${half + 1}).` };
  if (!full.length) return { ok: false, why: "Vul minstens één woordpaar in." };
  if (S.kids.length && !E.kids.some(id => kidById(id))) return { ok: false, why: "Vink aan voor welk kind de lijst is." };
  const guess = guessLang(E.title, full);
  if (guess && guess !== E.lang && E.langOk !== E.lang + ">" + guess) return { ok: false, ask: guess };
  return { ok: true, words: full };
}

/* ---------- opslaan ---------- */
const isNetErr = e => !navigator.onLine || e instanceof TypeError || /fetch|network|netwerk|load failed|timeout/i.test(String(e?.message || e || ""));
const isAuthErr = e => ["42501", "PGRST301", "401", "403"].includes(String(e?.code ?? e?.status ?? "")) || /row-level security|permission|jwt|not authorized/i.test(String(e?.message || ""));
const isNoRevErr = e => String(e?.code) === "42703" || /column .*rev.* does not exist|rev.*schema cache/i.test(String(e?.message || ""));
const ownerOk = E => !!E.owner && E.owner === asOwner();

async function flush(E, force) {
  if (!E || E.dead) return;
  clearTimeout(E.timer);
  if (!ownerOk(E)) { setSaveState(E, null, "muted"); return; }   // uitgelogd of ander account: niets versturen
  if (E.inflight) { E.again = true; return; }
  if (!force && (E.st === "conflict" || E.st === "deleted")) return;
  if (E.seq === E.savedSeq) { setSaveState(E); return; }
  const ev = checkEdit(E);
  if (!ev.ok) { setSaveState(E, ev); return; }
  const snap = E.seq, ids = S.kids.filter(k => E.kids.includes(k.id)).map(k => k.id), all = ids.length === S.kids.length;
  const row = { family_id: S.family.id, kid_id: !all && ids.length === 1 ? ids[0] : null, kid_ids: all ? null : ids, lang: E.lang,
    title: E.title.trim() || "Woordenlijst " + today(), words: ev.words, active: E.active !== false };
  setSaveState(E, null, "busy");
  AS.jobs[E.key] = E;
  let res;
  E.inflight = sendList(E, row).then(r => (res = r), err => (res = { err }));
  await E.inflight;
  E.inflight = null;
  if (E.dead) return;
  if (res.err) {
    E.err = res.err;
    setSaveState(E, null, res.err === "conflict" ? "conflict" : res.err === "deleted" ? "deleted" : isNetErr(res.err) ? "offline" : isAuthErr(res.err) ? "noauth" : "bad");
    return;
  }
  // gelukt: lijst lokaal bijwerken (zonder alles opnieuw te laden of te tekenen)
  const saved = res.row || { ...row, id: E.key, created_at: S.lists[E.key]?.created_at || new Date().toISOString() };
  S.lists[E.key] = Object.assign({}, S.lists[E.key] || {}, saved);
  if (saved.rev != null) E.base = saved.rev;
  const firstCreate = !E.created;
  E.created = true; E.id = E.key; E.savedSeq = snap; E.err = null;
  await addLangToKids(E, ids, all);
  if (firstCreate && S.edit === E) updateEditActions(E);
  if (E.seq !== snap || E.again) { E.again = false; writeDraft(E); flush(E); return; }
  if (E.bulk) writeDraft(E); else dropDraft(E.owner, E.key);
  setSaveState(E, null, "ok");
  if (S.edit !== E) { delete AS.jobs[E.key]; if (S.view === "parent" && !S.modal && !S.tour) render(); }
}
async function sendList(E, row) {
  if (!E.created) {
    const r = await sb.from("lists").insert({ ...row, id: E.key }).select();
    if (!r.error) return { row: r.data?.[0] };
    if (String(r.error.code) !== "23505") throw r.error;
    // bestond al (eerdere poging is wel aangekomen): verder als bijwerken
    const cur = await sb.from("lists").select("*").eq("id", E.key).maybeSingle();
    if (cur.error) throw cur.error;
    E.created = true; if (cur.data?.rev != null) E.base = cur.data.rev;
  }
  let q = sb.from("lists").update(row).eq("id", E.key);
  if (!AS.noRev) q = q.eq("rev", E.base);
  let r = await q.select();
  if (r.error && !AS.noRev && isNoRevErr(r.error)) { AS.noRev = true; r = await sb.from("lists").update(row).eq("id", E.key).select(); }
  if (r.error) throw r.error;
  if (r.data?.length) return { row: r.data[0] };
  // niets bijgewerkt: verwijderd, ergens anders aangepast, of geen rechten
  const cur = await sb.from("lists").select("*").eq("id", E.key).maybeSingle();
  if (cur.error) throw cur.error;
  if (!cur.data) throw "deleted";
  if (!AS.noRev && cur.data.rev != null && cur.data.rev !== E.base) { E.server = cur.data; throw "conflict"; }
  throw { code: "42501", message: "Geen rechten om deze lijst op te slaan" };
}
// Is de lijst voor een deel van de kinderen (of is er maar één kind) en heeft een van hen het vak nog niet, dan krijgt dat kind het vak erbij.
async function addLangToKids(E, ids, all) {
  const add = all && S.kids.length > 1 ? [] : ids.map(kidById).filter(k => k && !(k.langs || []).includes(E.lang));
  if (!add.length) return;
  try {
    for (const k of add) {
      must(await sb.from("kids").update({ langs: [...(k.langs || []), E.lang] }).eq("id", k.id));
      k.langs = [...(k.langs || []), E.lang];
      if (kidDraft[k.id]?.langs && !kidDraft[k.id].langs.includes(E.lang)) kidDraft[k.id].langs.push(E.lang);
    }
    toast(`${LANGS[E.lang]?.name || E.lang} staat nu ook bij de vakken van ${add.map(k => k.name).join(" en ")}.`);
  } catch (e) { toast("Lijst opgeslagen, maar het vak kon niet bij het kind worden gezet: " + errMsg(e)); }
}

/* ---------- status onderaan de editor ---------- */
const SAVE_TEXT = {
  idle: E => E.created ? "Wijzigingen worden vanzelf opgeslagen." : "Wordt vanzelf opgeslagen zodra er een woordpaar en een kind is.",
  busy: () => "Opslaan…", ok: () => "Opgeslagen",
  offline: () => "Geen verbinding · concept op dit apparaat", bad: () => "Opslaan mislukt",
  noauth: () => "Opslaan mislukt: geen toestemming. Log opnieuw in.",
  conflict: () => "Deze lijst is intussen ergens anders aangepast.", deleted: () => "Deze lijst is ergens anders verwijderd.",
  muted: () => "Niet opgeslagen: je bent uitgelogd."
};
function setSaveState(E, ev, st) {
  if (!E) return;
  if (!st) { ev = ev || (E.seq !== E.savedSeq ? checkEdit(E) : null); st = !ev ? (E.st === "ok" ? "ok" : "idle") : ev.ask ? "ask" : ev.ok ? "busy" : "draft"; }
  E.st = st; E.ev = ev;
  if (S.edit !== E) return;
  const el = document.getElementById("save-status");
  if (el) { el.dataset.st = editState(E); el.innerHTML = editStatusInner(E); }
  const live = document.getElementById("save-live"), say = liveText(E);
  if (live && live.textContent !== say) live.textContent = say;
}
// Zichtbare toestand voor de opmaak: ok / busy / draft / bad / muted
function editState(E) {
  if (AS.localFail && E.seq !== E.savedSeq) return "bad";
  return { ok: "ok", busy: "busy", draft: "draft", ask: "draft", offline: "draft", bad: "bad", noauth: "bad", conflict: "bad", deleted: "bad" }[E.st] || "muted";
}
function editStatusText(E) {
  if (AS.localFail && E.seq !== E.savedSeq && E.st !== "ok") return "Nog niet opgeslagen. Houd dit scherm open.";
  if (E.st === "draft") return "Concept op dit apparaat · " + (E.ev?.why || "nog niet compleet");
  if (E.st === "ask") return `Concept op dit apparaat · Deze lijst lijkt ${LANGS[E.ev.ask].name}, maar het vak staat op ${(LANGS[E.lang] || LANGS.en).name}.`;
  return (SAVE_TEXT[E.st] || SAVE_TEXT.idle)(E);
}
function liveText(E) { return E.st === "busy" || E.st === "idle" ? (document.getElementById("save-live")?.textContent || "") : editStatusText(E); }
function editStatusInner(E) {
  const icon = { ok: "✓", busy: "…", draft: "✎", bad: "⚠︎", muted: "·" }[editState(E)];
  const btn = (act, label, cls = "btn-sm") => `<button type="button" class="${cls}" data-act="${act}">${esc(label)}</button>`;
  const L = E.ev?.ask ? LANGS[E.ev.ask] : null;
  const buttons = E.st === "ask" ? btn("save-lang", "Opslaan als " + L.name, "btn-sm btn-primary") + btn("keep-lang", (LANGS[E.lang] || LANGS.en).name + " klopt", "btn-sm btn-ghost")
    : E.st === "offline" || E.st === "bad" ? btn("save-retry", "Opnieuw proberen")
    : E.st === "conflict" ? btn("conflict-mine", "Mijn versie opslaan", "btn-sm btn-primary") + btn("conflict-theirs", "Andere versie laden", "btn-sm btn-ghost")
    : E.st === "deleted" ? btn("conflict-new", "Opslaan als nieuwe lijst", "btn-sm btn-primary") : "";
  return `<span class="savebar-ic" aria-hidden="true">${icon}</span><span class="savebar-t">${esc(editStatusText(E))}</span>${buttons ? `<span class="savebar-btns">${buttons}</span>` : ""}`;
}
function editStatusHtml(E) {
  return `<div class="savebar" id="save-status" data-st="${editState(E)}">${editStatusInner(E)}</div><div class="sr-only" id="save-live" aria-live="polite" role="status">${E.st === "busy" || E.st === "idle" ? "" : esc(editStatusText(E))}</div>`;
}
function editActionsInner(E) {
  return `<button class="btn-ghost" data-act="parent">← Terug naar lijsten</button>` + (E.created
    ? `<button class="btn-danger" data-act="del-list" ${S.busy ? "disabled" : ""}>${E.confirmDel ? "Echt verwijderen?" : "Lijst verwijderen"}</button>`
    : `<button class="btn-danger" data-act="draft-discard-cur">${E.confirmDel ? "Echt weggooien?" : "Concept weggooien"}</button>`);
}
function updateEditActions(E) { const el = document.getElementById("edit-actions"); if (el) el.innerHTML = editActionsInner(E); }

/* ---------- verlaten, terugkomen, verbinding ---------- */
// Wordt aangeroepen door render() als de editor verdwijnt (Terug, Beheer, ander scherm).
function leaveEdit() {
  const E = AS.cur; AS.cur = null; if (!E || E.dead) return;
  collectInto(E);   // het oude scherm staat nog in beeld
  if (E.seq === E.savedSeq && !E.bulk) { if (!E.inflight) delete AS.jobs[E.key]; dropDraft(E.owner, E.key); return; }
  writeDraft(E);
  if (E.seq !== E.savedSeq) { AS.jobs[E.key] = E; if (checkEdit(E).ok) flush(E); else setTimeout(() => toast("De lijst is nog niet compleet en staat als concept op dit apparaat."), 0); }
}
// App naar de achtergrond of tabblad dicht: concept staat al op het apparaat; een geldige wijziging gaat meteen.
function saveNow() {
  const E = AS.cur;
  if (E && S.edit === E) { collectInto(E); if (E.seq !== E.savedSeq || E.bulk) writeDraft(E); if (E.seq !== E.savedSeq && checkEdit(E).ok) flush(E); }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveNow(); });
addEventListener("pagehide", saveNow);
addEventListener("beforeunload", e => {
  const open = Object.values(AS.jobs).concat(AS.cur || []).some(E => !E.dead && E.seq !== E.savedSeq);
  if (AS.localFail && open) { e.preventDefault(); e.returnValue = ""; }
});
addEventListener("online", () => { for (const E of new Set(Object.values(AS.jobs).concat(AS.cur || []))) if (["offline", "bad"].includes(E.st)) flush(E); });
// Uitloggen of ander account: alles stoppen, niets meer versturen (concepten blijven op het apparaat bij het eigen account).
function stopAutosave() {
  for (const E of new Set(Object.values(AS.jobs).concat(AS.cur || []))) { clearTimeout(E.timer); E.dead = true; }
  AS.jobs = {}; AS.cur = null;
}
// Lijst verwijderen of concept weggooien: eerst opslaan stoppen en een lopend verzoek afwachten.
async function stopEdit(E) { E.dead = true; clearTimeout(E.timer); if (E.inflight) await E.inflight; delete AS.jobs[E.key]; }

/* ---------- concepten in Beheer ---------- */
function draftsHtml() {
  const ds = myDrafts().filter(d => !AS.jobs[d.id] || AS.jobs[d.id].st !== "busy");
  if (!ds.length) return "";
  return `<div class="card stack drafts-card" id="drafts"><h3>Nog niet opgeslagen</h3>
    <p class="small muted">Deze woordenlijsten staan als concept op dit apparaat. Ga verder om ze af te maken; ze worden dan vanzelf opgeslagen.</p>
    ${ds.map(d => `<div class="lrow"><div class="t"><b>${esc(d.title || (d.created ? S.lists[d.id]?.title : "") || "Nieuwe lijst")}</b><span class="small muted">${esc((LANGS[d.lang] || LANGS.en).name)} · ${d.created ? "wijzigingen" : "nieuwe lijst"} · ${(d.words || []).filter(w => w.nl || w.vt).length} woorden${d.bulk ? " · geplakte tekst" : ""}</span></div>
      <button class="btn-sm btn-ghost" data-act="draft-discard" data-id="${esc(d.id)}">${S.confirmDraft === d.id ? "Echt weggooien?" : "Weggooien"}</button>
      <button class="btn-sm btn-primary" data-act="draft-open" data-id="${esc(d.id)}">Verder</button></div>`).join("")}</div>`;
}
function draftsNoticeHtml() {
  const n = myDrafts().length;
  return n ? `<div class="card stack drafts-card"><p class="small"><b>${n === 1 ? "Er staat een woordenlijst" : `Er staan ${n} woordenlijsten`} nog niet opgeslagen</b> op dit apparaat.</p><button class="btn-sm" data-act="ptab" data-v="lists">Naar Woordenlijsten</button></div>` : "";
}
