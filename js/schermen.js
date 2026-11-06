/* Woordjespot – Schermen: welkom, inloggen, aansluiten, home, kind, vensters (modalHtml), render(), prijzen, eigen foto, confetti.
 * Hoort bij app.js: alle bestanden in js/ en app.js delen dezelfde namen (gewone scripts, geen build-stap).
 * Volgorde staat in index.html. */
"use strict";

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
