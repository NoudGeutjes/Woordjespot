/* Woordjespot – Beheer (alleen ouders): kinderen, codes, telefoons, oefentijd, lijsten bewerken en plakken.
 * Hoort bij app.js: alle bestanden in js/ en app.js delen dezelfde namen (gewone scripts, geen build-stap).
 * Volgorde staat in index.html. */
"use strict";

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
