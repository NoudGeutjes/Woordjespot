/* Woordjespot – Uitleg-wizard (rondleiding): tourSteps("kid") voor kinderen, tourSteps("parent") voor ouders.
 * Hoort bij app.js: alle bestanden in js/ en app.js delen dezelfde namen (gewone scripts, geen build-stap).
 * Volgorde staat in index.html. */
"use strict";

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
