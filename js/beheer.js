/* Woordjespot – Beheer (alleen ouders): kinderen, codes, telefoons, oefentijd, lijsten bewerken en plakken.
 * Hoort bij app.js: alle bestanden in js/ en app.js delen dezelfde namen (gewone scripts, geen build-stap).
 * Volgorde staat in index.html. */
"use strict";

/* ---------- beheer (alleen ouders) ---------- */
/* Inklapbare blokken bij Kinderen blijven open na opnieuw tekenen (kleur, plaatje, punten). */
const KID_OPEN = {};
function kidOpen(id, part) { return KID_OPEN[id + ":" + part] ? `data-id="${id}" data-part="${part}" open` : `data-id="${id}" data-part="${part}"`; }
document.addEventListener("toggle", e => { const d = e.target; if (d.matches && d.matches("details.kid-extra[data-part]")) KID_OPEN[d.dataset.id + ":" + d.dataset.part] = d.open; }, true);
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
      const who = d.role === "kid" ? (kid ? "Oefent alleen voor " + esc(kid.name) + " (oude eigen code)" : "Oefent voor een verwijderd kind")
        : "Gezinscode · voor alle kinderen";
      const icon = /computer|Mac|Chromebook/.test(d.device || "") ? "💻" : /iPad|tablet/.test(d.device || "") ? "📲" : "📱";
      const title = d.label || d.device || "Onbekend toestel";
      const sub = [d.label && d.device ? esc(d.device) : "", d.device ? "" : "nog niet geopend sinds de laatste update",
        "gekoppeld " + esc(fmtWhen(d.since)), d.seen ? "laatst gebruikt " + esc(fmtWhen(d.seen)) : ""].filter(Boolean).join(" · ");
      return `<div class="lrow devrow"><span class="devicon" aria-hidden="true">${icon}</span><div class="t"><b>${esc(title)}</b>
          <span class="small">${who}</span><span class="small muted">${sub}</span>
          <details><summary class="small">Naam geven</summary><div class="grid2 mt-2"><input id="dl-${d.id}" maxlength="40" value="${esc(d.label || "")}" placeholder="Bijv. telefoon van ${esc(kid?.name || "Sam")}" aria-label="Naam voor deze telefoon"><button class="btn-sm" data-act="label-device" data-dev="${d.id}" ${dis}>Opslaan</button></div></details></div>
        <button class="btn-sm btn-danger" data-act="remove-device" data-dev="${d.id}" ${dis}>${S.confirmDev === d.id ? "Echt ontkoppelen?" : "Ontkoppelen"}</button></div>`;
    }).join("");
  }
  return `<div class="card stack"><h3>Telefoons van de kinderen</h3>
    <div>${rows}</div>
    <p class="small muted">Een ontkoppelde telefoon kan niet meer oefenen tot de gezinscode opnieuw is ingevuld. Is de gezinscode uitgelekt? Maak dan hierboven een nieuwe.</p>
    ${n > 1 ? `<button class="btn-sm btn-danger" data-act="kick-devices" ${dis}>${S.confirmKick ? "Echt allemaal ontkoppelen?" : "Alle kindertelefoons ontkoppelen"}</button>` : ""}</div>`;
}
function viewParent() {
  const st = settings(), dis = S.busy ? "disabled" : "";
  const tabs = [["kids", "Kinderen"], ["lists", "Woordenlijsten"], ["settings", "Instellingen"]];
  let body = "";
  if (S.parentTab === "kids") {
    body = draftsNoticeHtml() + S.kids.map(k0 => {
      const k = kidEdit(k0), p = prog(k.id);
      return `<div class="card stack" ${kidStyle(k)}>
        <div class="row between"><div class="row">${avatarHtml(k, 40)}<h3>${esc(k.name)}</h3></div><span class="num">${p.points} pt</span></div>
        ${parentKidSummaryHtml(k0, p)}
        <details class="kid-extra" ${kidOpen(k.id, "tijd")}><summary>Oefentijd bekijken</summary>${timeHtml(p)}</details>
        <details class="kid-extra kid-beheer" ${kidOpen(k.id, "beheer")}${kidDirty(k0) && !KID_OPEN[k.id + ":beheer"] ? " open" : ""}><summary>Gegevens en beloning aanpassen</summary><div class="stack mt-2">
        <div class="grid2">
          <div class="field"><label class="label" for="n-${k.id}">Naam</label><input id="n-${k.id}" value="${esc(k.name)}" maxlength="30"></div>
          <div class="field"><label class="label" for="g-${k.id}">Punten nodig</label><input id="g-${k.id}" type="number" min="10" step="10" inputmode="numeric" value="${k.goal}"></div>
        </div>
        <div class="field"><label class="label" for="pr-${k.id}">Prijs</label><input id="pr-${k.id}" value="${esc(k.prize)}" maxlength="80"></div>
        <div class="field"><span class="label">Vakken</span><div class="langchecks">${Object.entries(LANGS).map(([c, L]) => `<label><input type="checkbox" id="lg-${k.id}-${c}" ${k.langs?.includes(c) ? "checked" : ""}> ${vakVlag(c)}${esc(L.name)}</label>`).join("")}</div></div>
        <details class="kid-extra" ${kidOpen(k.id, "kleur")}><summary>Kleur en plaatje</summary><div class="stack mt-2">
        <div class="field"><span class="label">Kleur</span><div class="swatches">${Array.from({ length: COLORS }, (_, i) => `<button type="button" data-act="color" data-id="${k.id}" data-v="${i}" aria-pressed="${(k.color || 0) === i}" style="background:var(--c${i})" aria-label="Kleur ${i + 1}"></button>`).join("")}</div></div>
        <div class="field"><span class="label">Plaatje ${k.photo ? "(nu een eigen foto)" : ""}</span><div class="avatars">${AVATARS.map(a => `<button type="button" data-act="avatar" data-id="${k.id}" data-v="${a}" aria-pressed="${!k.photo && k.avatar === a}" aria-label="Kies ${a}">${a}</button>`).join("")}</div>
          <p class="small muted">${esc(k.name)} kan zelf een foto kiezen door in het eigen scherm op het plaatje te tikken.${k.photo ? " Een plaatje hier kiezen haalt de foto weg." : ""}</p></div>
        </div></details><details class="kid-extra" ${kidOpen(k.id, "punten")}><summary>Punten aanpassen en prijzen</summary><div class="stack mt-2"><p class="small muted">Deze puntenknoppen passen de punten direct aan.</p>
        <div class="row adj-row">
          <button class="btn-sm" data-act="adj" data-id="${k.id}" data-v="-10" ${dis}>−10</button>
          <button class="btn-sm" data-act="adj" data-id="${k.id}" data-v="10" ${dis}>+10</button>
          <button class="btn-sm" data-act="adj" data-id="${k.id}" data-v="50" ${dis}>+50</button>
          <button class="btn-sm btn-danger" data-act="adj-reset" data-id="${k.id}" ${dis}>Op 0</button></div>
        <p class="small muted">Punten bijgeven of afhalen telt niet mee voor de samen-pot.</p>
        ${p.claims?.length ? `<div class="small"><span class="label">Gekregen prijzen</span><ul class="history">${p.claims.slice(-5).reverse().map(c => `<li>${esc(c.prize)} <span class="muted">(${esc(c.at)})</span></li>`).join("")}</ul></div>` : ""}
        </div></details>
        ${kidDirty(k0) ? `<p class="small"><b>Nog niet opgeslagen.</b> Tik op Opslaan om de wijzigingen te bewaren.</p>` : ""}
        <div class="grid2"><button class="btn-danger" data-act="del-kid" data-id="${k.id}" ${dis}>${S.confirmDel === k.id ? "Echt verwijderen?" : "Verwijderen"}</button><button class="btn-primary" data-act="save-kid" data-id="${k.id}" ${dis}>Opslaan</button></div></div></details>
      </div>`;
    }).join("") + `<button class="btn-block" data-act="add-kid" ${dis}>+ Kind toevoegen</button>`;
  } else if (S.parentTab === "lists") {
    const used = [...new Set(S.kids.flatMap(k => k.langs || []).concat(Object.values(S.lists).map(l => l.lang)))].filter(l => LANGS[l]);
    if (S.parentListKid && !kidById(S.parentListKid)) S.parentListKid = null;
    const fk = kidById(S.parentListKid);
    const groups = (used.length ? used : ["en"]).filter(lang => !fk || Object.values(S.lists).some(l => l.lang === lang && parentListMatches(l)));
    body = draftsHtml() + parentListFilterHtml() + (fk && !groups.length ? `<div class="card stack"><p>Er zijn nog geen woordenlijsten voor <b>${esc(fk.name)}</b>.</p><button class="btn-ghost" data-act="kid-all-lists">Alle kinderen tonen</button></div>` : "") + groups.map(lang => {
      const L = LANGS[lang], ls = Object.values(S.lists).filter(l => l.lang === lang).filter(parentListMatches).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      return `<div class="card stack">
        <div class="row between"><h3 class="vak-kop">${vakVlag(lang)}${esc(L.name)}</h3><button class="btn-primary btn-sm" data-act="new-list" data-lang="${lang}">+ Nieuwe lijst</button></div>
        <div>${ls.length ? ls.map(l => `<div class="lrow"><div class="t"><b>${esc(l.title)}</b><span class="small muted">${l.words?.length || 0} woorden · ${listKidsLabel(l)}${l.active === false ? " · verborgen" : ""}</span></div>
          <button class="btn-sm btn-ghost" data-act="toggle-active" data-id="${l.id}" ${dis}>${l.active === false ? "Tonen" : "Verbergen"}</button>
          <button class="btn-sm" data-act="edit-list" data-id="${l.id}">Bewerk</button></div>`).join("") : `<p class="small muted">Nog geen lijsten.</p>`}</div>
      </div>`;
    }).join("") + `<p class="small muted">Tip: verberg oude lijsten na de toets, dan oefenen ze alleen wat nu belangrijk is.</p>`;
  } else {
    const t = st.team;
    body = `<div class="card stack"><h3>Gezinscode voor de kinderen</h3>
        <div class="code">${esc(S.codes?.join_code || "…")}</div>
        <p class="small muted">Met de gezinscode doet een telefoon of tablet mee en ziet hij alle kinderen. Om te oefenen tikt een kind op de eigen naam.</p>
        <p class="small muted">Op de telefoon: open <b>${esc(SITE.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</b>, tik op "Ik heb een code" en vul de code in. Of stuur deze link:</p>
        <div class="row"><input id="joinlink" readonly value="${esc(SITE + "#code=" + (S.codes?.join_code || ""))}"><button class="btn-sm" data-act="copy" data-target="joinlink">Kopieer</button></div>
        <details><summary class="small">Zelf een code kiezen</summary>
          <div class="stack mt-2">
            <p class="small muted">6 tot 10 letters of cijfers. Kies iets wat niet makkelijk te raden is, want met deze code kom je in jullie gezin. Telefoons die al meedoen blijven aangemeld.</p>
            <div class="grid2"><input id="own-code" maxlength="10" placeholder="Bijv. ZEBRA42" aria-label="Eigen gezinscode" autocapitalize="characters" class="upper"><button data-act="set-join-code" ${dis}>Code instellen</button></div>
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
        <button class="btn-primary" data-act="save-settings" ${dis}>Opslaan</button></div>
      <div class="card stack"><h3>Pincode voor prijzen</h3>
        <p class="small muted">Nodig als een kind op de eigen telefoon een prijs claimt. Na 5 foute pogingen kan er 15 minuten geen prijs geclaimd worden.</p>
        <div class="grid2"><input id="newpin" type="password" inputmode="numeric" maxlength="8" placeholder="Nieuwe code (4-8 cijfers)" aria-label="Nieuwe pincode"><button data-act="save-pin" ${dis}>Wijzig code</button></div></div>
      ${appCardHtml()}
      ${devicesHtml(dis)}
      <div class="footer"><button class="linkbtn" data-act="ask-logout">Uitloggen</button></div>`;
  }
  return `<div class="parent-screen">` + visualTopBar("Beheer", "home") + `<div class="stack-lg">
    <div class="page-heading"><h1>${S.parentTab === "kids" ? "Kinderen & beloningen" : S.parentTab === "lists" ? "Woordenlijsten" : "Alles voor jullie gezin"}</h1><p class="muted">${S.parentTab === "kids" ? "Ieder een eigen pot. Samen lekker oefenen." : S.parentTab === "lists" ? "De woordjes van school, klaar voor een ronde." : "Codes, sparen en telefoons op één plek."}</p></div><div class="ptabs">${tabs.map(([t, n]) => `<button class="btn-sm" data-act="ptab" data-v="${t}" aria-pressed="${S.parentTab === t}">${n}</button>`).join("")}</div>
    ${body}</div></div>`;
}

/* ---------- oefentijd (Beheer → Kinderen) ---------- */
function fmtDur(secs) {
  // Onder de minuut in seconden (v54): anders stond een kort rondje als "0 min" terwijl er wel een balkje was.
  const s = Math.round(Number(secs) || 0);
  if (s > 0 && s < 30) return s + " sec";
  const m = Math.round(s / 60);
  if (m < 60) return m + " min";
  return Math.floor(m / 60) + " u" + (m % 60 ? " " + (m % 60) + " min" : "");
}
const dayKey = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
function timeHtml(p) {
  const days = p.timeDays || {}, now = new Date(), last7 = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i); last7.push({ d, s: days[dayKey(d)] || 0 }); }
  const week = last7.reduce((a, x) => a + x.s, 0), max = Math.max(...last7.map(x => x.s), 1);
  const names = ["zo", "ma", "di", "wo", "do", "vr", "za"];
  return `<div class="stack-sm"><span class="label">Oefentijd</span>
    <div class="timestats small"><span>Vandaag <b>${fmtDur(last7[6].s)}</b></span><span>Laatste 7 dagen <b>${fmtDur(week)}</b></span><span>Totaal <b>${fmtDur(p.time)}</b></span></div>
    <div class="timebars" role="img" aria-label="Oefentijd per dag, laatste 7 dagen">${last7.map((x, i) => `<div class="tb" title="${names[x.d.getDay()]}: ${fmtDur(x.s)}"><span class="tb-v small">${x.s >= 30 ? Math.round(x.s / 60) : x.s > 0 ? "<1" : ""}</span><span class="tb-bar" style="height:${x.s ? Math.max(4, Math.round(x.s / max * 44)) : 2}px"></span><span class="tb-d small muted">${i === 6 ? "nu" : names[x.d.getDay()]}</span></div>`).join("")}</div>
    <p class="small muted">Minuten per dag (korter dan een minuut: &lt;1). Pauzes tellen niet mee (hooguit anderhalve minuut per woord). Bijgehouden sinds 6 november 2026.</p></div>`;
}

// Lijsteditor openen (sinds v46 met automatisch opslaan, zie js/lijstopslag.js). Een concept op dit apparaat wordt teruggezet.
function openEdit(id, imp) { startEdit(makeEdit(id, imp)); }
// Tekst "voor wie" in het lijstenoverzicht: alle kinderen, of de namen (in de volgorde van Beheer → Kinderen).
function listKidsLabel(l) {
  const ids = listKids(l);
  if (!ids) return "alle kinderen";
  const names = S.kids.filter(k => ids.includes(k.id)).map(k => esc(k.name));
  if (!names.length) return "?";
  if (S.kids.length > 1 && names.length === S.kids.length) return "alle kinderen";
  return names.length === 1 ? names[0] : names.slice(0, -1).join(", ") + " en " + names[names.length - 1];
}
// Dubbele woordjes (v53): hetzelfde paar staat vaker in de lijst. Zelfde vergelijking als bij het oefenen
// (buildQueue/selectedWordCount), dus hoofdletters en spaties maken niet uit. Geeft de rijnummers van de herhalingen.
const pairKey = w => norm(w.vt) + "|" + norm(w.nl);
function dupRows(words) {
  const seen = new Set(), rows = new Set();
  (words || []).forEach((w, i) => { if (!w.nl || !w.vt) return; const k = pairKey(w); if (seen.has(k)) rows.add(i); else seen.add(k); });
  return rows;
}
// "Laten staan" onthouden per lijst op dit apparaat, met het aantal: komen er later nog dubbele bij, dan meldt de app het opnieuw.
const dupKeyLS = E => "wp-dupok:" + (E.id || "nieuw");
function dupKept(E, n) { if (E.dupKept === n) return true; try { return +localStorage.getItem(dupKeyLS(E)) === n; } catch (e) { return false; } }
function keepDups(E, n) { E.dupKept = n; try { localStorage.setItem(dupKeyLS(E), String(n)); } catch (e) {} }
function dupNoteHtml(n) {
  return `<div class="dup-note" role="status" id="dup-note">
        <p><b>${n} ${n === 1 ? "woordje staat" : "woordjes staan"} dubbel in deze lijst.</b> Ze zijn hieronder gemarkeerd. Bij het oefenen komt elk woord maar één keer voor. Laat je ze staan, dan tellen ze wel mee in het aantal woordjes van de lijst.</p>
        <div class="grid2"><button type="button" data-act="dup-remove">Dubbele weghalen</button><button type="button" class="btn-ghost" data-act="dup-keep">Laten staan</button></div>
      </div>`;
}
function viewEdit() {
  const E = S.edit, L = LANGS[E.lang] || LANGS.en, isNew = E.startedNew;
  const dups = dupRows(E.words), showDup = dups.size > 0 && !dupKept(E, dups.size);
  return `<div class="parent-screen edit-screen">` + visualTopBar(isNew ? "Nieuwe lijst" : "Lijst bewerken", "parent") + `<div class="stack-lg">
    ${E.restored ? `<div class="card small"><b>Concept teruggezet.</b> Je wijzigingen van de vorige keer stonden nog op dit apparaat; ze worden vanzelf opgeslagen zodra de lijst compleet is.</div>` : ""}
    ${E.added ? `<div class="card small scan-added" role="status"><b>✓ ${E.added} woordjes uit de scanner toegevoegd.</b> Ze staan onderaan de lijst. Kijk ze even na; de lijst wordt vanzelf opgeslagen.${showDup ? ` Er ${dups.size === 1 ? "staat 1 woordje" : `staan ${dups.size} woordjes`} dubbel in; zie hieronder.` : ""}</div>` : ""}
    ${E.imported ? `<div class="card small"><b>${E.words.length} woordjes klaargezet vanuit de scanner.</b> Kijk ze even na; de lijst wordt vanzelf opgeslagen.${showDup ? ` Er ${dups.size === 1 ? "staat 1 woordje" : `staan ${dups.size} woordjes`} dubbel in; zie hieronder.` : ""}${E.kidMiss ? ` Ik vond geen kind met de naam "${esc(E.kidMiss)}"; vink hieronder aan voor wie de lijst is.` : ""}</div>` : ""}
    <div class="field"><label class="label" for="ltitle">Naam van de lijst</label><input id="ltitle" value="${esc(E.title)}" placeholder="Bijv. ${esc(L.name)} H3 woordenlijst A" maxlength="80"></div>
    <div class="grid2">
      <div class="field"><label class="label" for="llang">Vak ${vakVlag(E.lang)}</label><select id="llang">${Object.entries(LANGS).map(([c, x]) => `<option value="${c}" ${E.lang === c ? "selected" : ""}>${esc(x.flag || "")} ${esc(x.name)}</option>`).join("")}</select></div>
    </div>
    <div class="field lkids" role="group" aria-labelledby="lkids-label">
      <div class="lkids-heading">
        <span class="label" id="lkids-label">Voor wie</span>
        <div class="lkids-actions">
          <button type="button" class="btn-sm btn-ghost" data-act="list-kids-all" ${S.busy || !S.kids.length ? "disabled" : ""}>Alles aanvinken</button>
          <button type="button" class="btn-sm btn-ghost" data-act="list-kids-none" ${S.busy || !S.kids.length ? "disabled" : ""}>Alles uitvinken</button>
        </div>
      </div>
      <div class="langchecks">${S.kids.map(k => `<label><input type="checkbox" id="lk-${k.id}" data-lkid="${k.id}" ${E.kids.includes(k.id) ? "checked" : ""}> ${esc(k.name)}</label>`).join("")}</div>
      <p class="small muted">Vink één, een paar of alle kinderen aan. Je kunt ook alles tegelijk aan- of uitvinken.</p>
    </div>
    ${scanCardHtml(E)}
    <div class="card stack">
      <h3>Woordjes plakken</h3>
      <p class="small muted">Eén paar per regel, bijvoorbeeld <i>de hond = le chien</i>. Tabellen uit Word, Excel of de site van school plakken werkt ook.</p>
      <textarea id="bulk" placeholder="de hond = le chien&#10;de kat = le chat">${esc(E.bulk || "")}</textarea>
      <div class="grid2"><button data-act="bulk-add">Toevoegen aan de lijst</button><button class="btn-ghost" data-act="bulk-swap">Toevoegen (talen omgedraaid)</button></div>
      <details><summary class="small">Woordjes uit een foto halen met ChatGPT, Gemini of Copilot</summary>
        <div class="stack mt-2"><p class="small muted">Maak in de AI-app een foto van de bladzijde, plak deze opdracht erbij en plak het antwoord hierboven.</p>
        <div class="prompt-box" id="aiprompt">${esc(AI_PROMPT)}</div><button class="btn-sm" data-act="copy" data-target="aiprompt">Kopieer opdracht</button></div></details>
    </div>
    <div class="card stack">
      <div class="row between"><h3>Woordjes (${E.words.length})</h3><button class="btn-sm" data-act="add-row">+ Rij</button></div>
      ${showDup ? dupNoteHtml(dups.size) : ""}
      <div class="wtable-wrap"><table class="wtable"><thead><tr><th class="label">Nederlands</th><th class="label">${esc(L.name)}</th><th></th></tr></thead><tbody>
      ${E.words.map((w, i) => `<tr${showDup && dups.has(i) ? ` class="dup-row" title="Staat al eerder in de lijst"` : ""}><td><input id="wn-${i}" data-row="${i}" data-f="nl" value="${esc(w.nl)}" aria-label="Nederlands ${i + 1}"></td><td><input id="wv-${i}" data-row="${i}" data-f="vt" value="${esc(w.vt)}" aria-label="${esc(L.name)} ${i + 1}"></td><td><button class="btn-sm btn-ghost" data-act="del-row" data-i="${i}" aria-label="Verwijder rij">✕</button></td></tr>`).join("")}
      </tbody></table></div>
    </div>
    <div class="grid2 edit-actions" id="edit-actions">${editActionsInner(E)}</div>
    <div class="edit-foot">${editStatusHtml(E)}</div>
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
function collectEdit() { collectInto(S.edit); }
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

/* ---------- Bundel 3 (ChatGPT, 7 november): compact ouderoverzicht per kind en lijstfilter per kind ---------- */
function parentKidLists(k, activeOnly = true) {
  const langs = k.langs?.length ? k.langs : ["en"];
  return listsFor(k.id, null, activeOnly).filter(l => langs.includes(l.lang));
}
function parentKidLastDay(p) {
  return Object.entries(p.timeDays || {}).filter(([d, secs]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !(Number(secs) > 0) || d > today()) return false;
    const date = new Date(d + "T12:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === d;
  }).map(([d]) => d).sort().at(-1) || null;
}
function parentKidSummaryHtml(k, p) {
  const lists = parentKidLists(k), last = parentKidLastDay(p);
  const formatted = last ? last.split("-").reverse().join("-") : null;
  const dis = S.busy ? "disabled" : "";
  return `<div class="parent-kid-summary stack">
    <div class="parent-vakken">${(k.langs || []).map(c => `<span class="parent-vak">${vakVlag(c)}${esc(LANGS[c]?.name || c)}</span>`).join("") || `<span class="small">Nog geen vakken gekozen</span>`}</div>
    <dl class="parent-kid-facts"><div><dt>Actieve lijsten</dt><dd>${lists.length}</dd></div><div><dt>Laatst geregistreerd geoefend</dt><dd>${last === today() ? "Vandaag" : formatted || "Nog geen oefentijd bekend"}</dd></div></dl>
    ${!lists.length ? `<p class="small">Zet een woordenlijst klaar om te beginnen.</p>` : ""}
    <div class="parent-kid-shortcuts"><button class="btn-primary" type="button" data-act="kid-quick-list" data-id="${esc(k.id)}" ${dis}>+ Woordenlijst</button><button class="btn-ghost" type="button" data-act="kid-open-lists" data-id="${esc(k.id)}" ${dis}>Lijsten bekijken</button></div>
  </div>`;
}
function parentListMatches(l) {
  const k = kidById(S.parentListKid);
  return !k || parentKidLists(k, false).some(x => x.id === l.id);
}
function parentListFilterHtml() {
  const k = kidById(S.parentListKid);
  return k ? `<div class="card parent-list-filter"><p>Lijsten voor <b>${esc(k.name)}</b></p><button type="button" class="btn-ghost" data-act="kid-all-lists">Alle kinderen tonen</button></div>` : "";
}
function parentOverviewAction(el) {
  const a = el.dataset.act;
  if (!["kid-quick-list", "kid-open-lists", "kid-all-lists"].includes(a)) return false;
  if (!isParent() || S.view !== "parent" || S.busy) return true;
  const k = kidById(el.dataset.id);
  if (a === "kid-all-lists") { S.parentListKid = null; render(); return true; }
  if (!k) return true;
  if (a === "kid-open-lists") { S.parentListKid = k.id; S.parentTab = "lists"; render(); scrollTo(0, 0); return true; }
  // Gebruik de exacte kind-id, nooit zoeken op naam: ook twee kinderen met dezelfde naam werken.
  const lang = (k.langs || []).find(c => LANGS[c]) || "en";
  S.newLang = lang;   // gewone nieuwe lijst (makeEdit met een tweede argument = scanner-import)
  const E = makeEdit(null);
  E.kids = [k.id];
  startEdit(E);
  return true;
}

/* ---------- v61: woordjes uit de scanner (Claude-artifact) ----------
 * De scanner is alleen de camera: foto → woordjes → link terug naar Woordjespot (#import=…). Woordjespot weet zelf
 * voor welke lijst de scanner geopend is (localStorage "wp-scan-to", per ouderaccount + gezin, 3 uur geldig).
 * Komen de woordjes binnen, dan gaan ze onder de woordjes van die lijst. Is er geen lijst bekend (scanner los geopend,
 * of de link opent in een andere browser dan de app, zoals Safari naast de app op het beginscherm van een iPhone),
 * dan vraagt het scherm "Woordjes uit de scanner" waar ze heen moeten: een nieuwe lijst of een bestaande. */
const SCAN_TO = "wp-scan-to", SCAN_TTL = 3 * 3600e3;
function scanCardHtml(E) {
  const has = E.words.some(w => (w.nl || "").trim() && (w.vt || "").trim());
  return `<div class="card stack scan-card">
      <h3>${has ? "Nog een bladzijde scannen" : "Woordjes uit een foto"}</h3>
      <p class="small muted">De scanner opent in Claude. Maak daar een foto van de bladzijde en tik op <b>Zet in Woordjespot</b>: de woordjes komen dan vanzelf in deze lijst${has ? ", onder de woordjes die er al staan" : ""}. Je hebt een (gratis) Claude-account nodig.</p>
      <a class="btn btn-primary scanbtn" href="${SCANNER_URL}" target="_blank" rel="noopener" data-act="open-scanner">📷 Open de scanner</a>
    </div>`;
}
function scanTarget() {
  const t = lsGet(SCAN_TO);
  return t && t.owner && t.owner === asOwner() && Date.now() - (t.at || 0) < SCAN_TTL ? t : null;
}
// Bij "Open de scanner": de lijst zoals hij nu in beeld staat als concept bewaren en onthouden waar de woordjes heen moeten.
function markScanTarget(E) {
  if (!E || E.dead || !E.owner) return;
  collectInto(E); writeDraft(E);
  lsSet(SCAN_TO, { owner: E.owner, key: E.key, at: Date.now() });
}
const scanListKnown = key => !!(S.lists[key] || draftFor(key) || AS.jobs[key] || (AS.cur && AS.cur.key === key && !AS.cur.dead));
function routeImport(imp) {
  const t = scanTarget();
  if (t && scanListKnown(t.key)) { importInto(t.key, imp); return; }
  S.imp = imp; S.view = "import"; render(); scrollTo(0, 0);
}
// Woordjes onder de bestaande woordjes van een lijst zetten (lege rijen weg) en meteen opslaan.
function importInto(key, imp) {
  const cur = AS.cur && AS.cur.key === key && !AS.cur.dead && S.view === "edit" ? AS.cur : null;
  const E = cur || makeEdit(key);
  if (cur) collectInto(E);
  E.words = E.words.filter(w => String(w.nl || "").trim() || String(w.vt || "").trim()).concat(clone(imp.words));
  if (!String(E.title || "").trim() && imp.title) E.title = imp.title;
  E.added = imp.words.length; E.restored = false; E.imported = false; E.kidMiss = null;
  lsSet(SCAN_TO, { owner: E.owner, key: E.key, at: Date.now() });     // nog een bladzijde scannen kan meteen
  lsSet("wp-scan-hit", { key: E.key, at: Date.now() });               // andere tabbladen met deze lijst open: zie hieronder
  if (cur) { editChanged(E); render(); scrollTo(0, 0); }
  else { E.seq++; startEdit(E); }
}
function viewImport() {
  const imp = S.imp;
  if (!imp) return viewHome();
  const L = LANGS[imp.lang] || LANGS.en, n = imp.words.length;
  const drafts = myDrafts().filter(d => !d.created && !S.lists[d.id]).map(d => ({ id: d.id, title: d.title || "Nieuwe lijst (concept)", lang: d.lang, words: (d.words || []).filter(w => w.nl || w.vt), draft: true }));
  const lists = drafts.concat(Object.values(S.lists).filter(l => l.active !== false)
    .sort((a, b) => (a.lang === imp.lang ? 0 : 1) - (b.lang === imp.lang ? 0 : 1) || String(b.created_at).localeCompare(String(a.created_at)))).slice(0, 8);
  return `<div class="parent-screen import-screen">` + visualTopBar("Woordjes uit de scanner", "imp-drop") + `<div class="stack-lg">
    <div class="card stack">
      <h3>${n} ${n === 1 ? "woordje" : "woordjes"} klaar</h3>
      <p class="small muted">${vakVlag(imp.lang)}${esc(L.name)}${imp.title ? ` · ${esc(imp.title)}` : ""}</p>
      <ul class="imp-preview small">${imp.words.slice(0, 4).map(w => `<li>${esc(w.nl)} = ${esc(w.vt)}</li>`).join("")}${n > 4 ? `<li class="muted">en nog ${n - 4}</li>` : ""}</ul>
    </div>
    <div class="card stack">
      <h3>Waar moeten ze heen?</h3>
      <button class="btn-primary btn-block" data-act="imp-new">+ Nieuwe lijst${imp.title ? `: ${esc(imp.title)}` : ""}</button>
      ${lists.length ? `<p class="small muted">Of zet ze erbij in een lijst die er al is (bijvoorbeeld een tweede bladzijde van hetzelfde hoofdstuk):</p>
      <div class="imp-lists">${lists.map(l => `<button class="btn-block btn-ghost imp-to" data-act="imp-to" data-id="${esc(l.id)}"><span>${vakVlag(l.lang)}<b>${esc(l.title)}</b></span><span class="small muted">${(l.words || []).length} woorden${l.draft ? " · concept" : ` · ${listKidsLabel(l)}`}</span></button>`).join("")}</div>` : ""}
    </div>
    <button class="btn-ghost btn-block" data-act="imp-drop">Weggooien</button>
  </div></div>`;
}
function importAction(el) {
  const a = el.dataset.act;
  if (a === "open-scanner") { if (S.view === "edit" && S.edit) markScanTarget(S.edit); return true; }   // link opent zelf de scanner
  if (!["imp-new", "imp-to", "imp-drop"].includes(a)) return false;
  const imp = S.imp; S.imp = null;
  if (a === "imp-drop" || !imp || !isParent()) { S.view = "parent"; S.parentTab = "lists"; render(); scrollTo(0, 0); return true; }
  if (a === "imp-to" && scanListKnown(el.dataset.id)) { importInto(el.dataset.id, imp); return true; }
  openEdit(null, imp);
  if (S.edit) lsSet(SCAN_TO, { owner: S.edit.owner, key: S.edit.key, at: Date.now() });
  return true;
}
// Zelfde lijst open in een ander tabblad dan waar de woordjes binnenkwamen: dit tabblad heeft een oude versie in beeld.
// Niet opslaan (het concept op dit apparaat is gedeeld en bevat de nieuwe woordjes al) en terug naar de lijsten.
addEventListener("storage", e => {
  if (e.key !== "wp-scan-hit" || !e.newValue) return;
  let h; try { h = JSON.parse(e.newValue); } catch { return; }
  const E = AS.cur;
  if (!E || S.view !== "edit" || E.key !== h?.key) return;
  clearTimeout(E.timer); E.dead = true; AS.cur = null; S.edit = null; delete AS.jobs[E.key];
  S.view = "parent"; S.parentTab = "lists"; render();
  toast("De woordjes uit de scanner zijn in een ander tabblad aan deze lijst toegevoegd.");
  setTimeout(() => refresh().then(() => { if (S.view === "parent") render(); }), 2500);
});
