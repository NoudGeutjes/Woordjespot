/* Woordjespot – Acties: alle klikken en formulieren in de app.
 * Hoort bij app.js: alle bestanden in js/ en app.js delen dezelfde namen (gewone scripts, geen build-stap).
 * Volgorde staat in index.html. */
"use strict";

/* ---------- klikken ---------- */
$app.addEventListener("click", async e => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  const a = el.dataset.act, id = el.dataset.id, k = id ? kidById(id) : null;
  if (a !== "del-kid") S.confirmDel = null;
  if (a !== "draft-discard") S.confirmDraft = null;
  if (a !== "reset-team") S.confirmTeam = false;
  if (a !== "new-codes") S.confirmCodes = false;
  if (a !== "kick-devices") S.confirmKick = false;
  if (a !== "remove-device") S.confirmDev = null;
  if (S.view === "parent" && S.parentTab === "kids") for (const x of S.kids) readKidForm(x);  // ingevulde velden bewaren
  if (parentOverviewAction(el)) return;   // bundel 3: + Woordenlijst, Lijsten bekijken, Alle kinderen tonen
  if (importAction(el)) return;           // v61: scanner openen en woordjes uit de scanner plaatsen
  switch (a) {
    case "retry": S.view = "loading"; render(); route(); break;
    case "welcome": S.view = "welcome"; S.authMsg = null; render(); break;
    case "go-join": S.view = "join"; S.pairMsg = null; render(); break;
    case "go-auth": S.view = "auth"; S.authMode = "code"; S.authMsg = null; render(); break;
    case "auth-mode": S.authMode = el.dataset.v; S.authMsg = null; render(); break;
    case "home": if (S.view === "kid") lockKid(S.kidId); S.view = "home"; S.practice = null; render(); refresh(); break;
    case "kid": S.view = "kid"; render(); refresh(); break;
    case "pick-kid":
      if (myKid() && id !== myKid()) break;
      openKid(id); break;
    case "pick-photo": if (!S.photoBusy) document.getElementById("photo-in").click(); break;
    case "set-lang": S.sel.lang = el.dataset.v; S.sel.lists = null; render(); saveSel(); break;
    case "toggle-list": S.sel.lists = el.checked ? [...new Set([...S.sel.lists, id])] : S.sel.lists.filter(x => x !== id); saveSel(); render(); break;
    case "set-mode": S.sel.mode = el.dataset.v; saveSel(); render(); break;
    case "set-dir": S.sel.dir = el.dataset.v; saveSel(); render(); break;
    case "repeat-practice":
    case "start": {
      if (a === "repeat-practice") {
        const last = lastPracticeChoice();
        if (!last || last.changed || !last.count) { render(); focusPracticeChoices(); toast("Kies eerst je woordenlijsten."); break; }
        S.sel = { lang: last.lang, lists: last.lists.slice(), mode: last.mode, dir: last.dir };
      }
      const kk = kidById(S.kidId);
      if (isParent() && kk && S.view === "kid" && !S.parentOk?.[kk.id]) {
        S.modal = { type: "confirm", title: "Oefenen als ouder?", ok: `Oefen als ${kk.name}`,
          text: `Je bent ingelogd als ouder. Als je nu oefent, tellen de punten en woorden voor ${kk.name}, alsof ${kk.name} zelf oefent.`,
          onOk: () => { (S.parentOk ||= {})[kk.id] = true; startAndRememberPractice(); } };
        render(); break;
      }
      startAndRememberPractice(); break; }
    case "practice-tricky": startTricky(); break;   // bundel 2: rondje met alleen de lastige woorden
    case "quit": try { speechSynthesis.cancel(); } catch (e) {} S.view = "kid"; S.practice = null; render(); break;
    case "toets-skip": answer("bad", ""); break;   // v69: toets, woord overslaan = fout
    case "toets-quit": {   // v69: toets stoppen pas na bevestigen (punten die al verdiend zijn blijven)
      if (!S.practice?.answers?.length) { S.view = "kid"; S.practice = null; render(); break; }
      S.modal = { type: "confirm", title: "Toets stoppen?", ok: "Stoppen", text: "Je krijgt dan geen cijfer. Punten die je al verdiend hebt, blijven in je pot.",
        onOk: () => { S.view = "kid"; S.practice = null; render(); } };
      render(); break; }
    case "say-toggle": {   // v68: uitspraak vanzelf aan/uit (per toestel)
      const on = !sayOn(); setSay(on); toast(on ? "🔊 Uitspraak aan: na je antwoord hoor je het woord" : "🔇 Uitspraak uit");
      const a = document.getElementById("ans"), v = a?.value; render(); const b = document.getElementById("ans"); if (b && a) { b.value = v || ""; if (!b.disabled) b.focus(); } break; }
    case "flip": S.practice.flipped = true; render(); break;
    case "flash-yes": answer("good"); break;
    case "flash-no": answer("bad"); break;
    case "choose": { const c = S.practice.choices[+el.dataset.i]; answer(norm(c) === norm(cur().answer) ? "good" : "bad", c); break; }
    case "key": { const i = document.getElementById("ans"); if (i) { const s = i.selectionStart ?? i.value.length; i.value = i.value.slice(0, s) + el.dataset.c + i.value.slice(i.selectionEnd ?? s); i.focus(); i.setSelectionRange(s + el.dataset.c.length, s + el.dataset.c.length); } break; }
    case "hint": { const v = document.getElementById("ans")?.value; S.practice.hint = true; render(); const j = document.getElementById("ans"); if (j) { j.value = v || ""; j.focus(); } break; }
    case "next": next(); break;
    case "speak": {   // v66: woord laten uitspreken; na een goed antwoord niet meteen doorgaan
      const P = S.practice; if (!P) break;
      clearTimeout(P.t); P.hold = true; speak(cur().q.w.vt, P.lang);
      const a = document.getElementById("ans"); if (a && !a.disabled) a.focus(); break; }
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
        text: isParent() ? "Je kunt later weer inloggen met je e-mailadres en wachtwoord." : `Je punten blijven bewaard. Om weer mee te doen heb je de gezinscode nodig.`,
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
    case "adj": await busy(() => setPoints(k, "add", +el.dataset.v)); break;
    case "adj-reset": await busy(() => setPoints(k, "set", 0), "Punten en dagteller op 0 gezet"); break;
    // beheer: lijsten
    case "new-list": S.newLang = el.dataset.lang; openEdit(null); break;
    case "edit-list": openEdit(id); break;
    case "toggle-active": { const l = S.lists[id]; await busy(async () => { must(await sb.from("lists").update({ active: l.active === false }).eq("id", id)); await loadAll(); }); break; }
    case "add-row": collectEdit(); S.edit.words.push({ nl: "", vt: "" }); editChanged(S.edit); render(); document.getElementById("wn-" + (S.edit.words.length - 1))?.focus(); break;
    case "del-row": collectEdit(); S.edit.words.splice(+el.dataset.i, 1); if (!S.edit.words.length) S.edit.words.push({ nl: "", vt: "" }); editChanged(S.edit); render(); break;
    case "bulk-add": case "bulk-swap": {
      collectEdit();
      let add = parsePairs(document.getElementById("bulk").value);
      if (a === "bulk-swap") add = add.map(w => ({ nl: w.vt, vt: w.nl }));
      const dupBefore = dupRows(S.edit.words).size;
      if (add.length) { S.edit.words = S.edit.words.filter(w => w.nl || w.vt).concat(add); S.edit.bulk = ""; editChanged(S.edit); }
      const dupNew = dupRows(S.edit.words).size - dupBefore;
      toast(add.length ? `${add.length} woordjes toegevoegd${dupNew > 0 ? `, waarvan ${dupNew} dubbel` : ""}.` : "Geen woordparen gevonden. Zet een = tussen de woorden."); render(); break; }
    // dubbele woordjes (v53): weghalen (de eerste blijft staan) of bewust laten staan
    case "dup-remove": {
      if (!S.edit) break; collectEdit();
      const rows = dupRows(S.edit.words); if (!rows.size) { render(); break; }
      S.edit.words = S.edit.words.filter((w, i) => !rows.has(i)); editChanged(S.edit);
      toast(`${rows.size} dubbele ${rows.size === 1 ? "woordje" : "woordjes"} weggehaald.`); render(); break; }
    case "dup-keep": { if (!S.edit) break; collectEdit(); keepDups(S.edit, dupRows(S.edit.words).size); render(); break; }
    case "list-kids-all": case "list-kids-none": {  // geen render(): titel, woordjes en geplakte tekst blijven staan
      if (S.view !== "edit" || !S.edit || S.busy) break;
      const on = a === "list-kids-all";
      $app.querySelectorAll(".lkids [data-lkid]").forEach(b => { b.checked = on; });
      collectEdit(); editChanged(S.edit); break; }
    // automatisch opslaan (v46): knoppen in de statusbalk
    case "save-retry": if (S.edit) { collectEdit(); flush(S.edit); } break;
    case "save-lang": case "keep-lang": {
      const E = S.edit, g = E?.ev?.ask; if (!g) break;
      collectEdit();
      if (a === "save-lang") {
        E.lang = g; const sel = document.getElementById("llang");
        if (sel) { sel.value = g; sel.dispatchEvent(new Event("change", { bubbles: true })); }   // vlag bij Vak loopt mee (en telt als wijziging)
        else editChanged(E);
      } else { E.langOk = E.lang + ">" + g; editChanged(E); }
      break; }
    case "conflict-mine": { const E = S.edit; if (!E?.server) break; collectEdit(); E.base = E.server.rev; E.server = null; E.st = null; flush(E, true); break; }
    case "conflict-theirs": {
      const E = S.edit, l = E?.server; if (!l) break;
      S.lists[l.id] = l; Object.assign(E, { title: l.title, lang: l.lang, words: clone(l.words || []), kids: listKids(l) ? listKids(l).filter(x => kidById(x)) : S.kids.map(k => k.id),
        base: l.rev ?? 0, server: null, st: "ok", savedSeq: E.seq, restored: false });
      if (E.bulk) writeDraft(E); else dropDraft(E.owner, E.key);
      render(); toast("De andere versie is geladen."); break; }
    case "conflict-new": {
      const E = S.edit; if (!E) break;
      collectEdit(); dropDraft(E.owner, E.key); delete AS.jobs[E.key];
      Object.assign(E, { key: newListId(), id: null, created: false, base: 0, st: null }); E.seq++;
      writeDraft(E); updateEditActions(E); flush(E, true); break; }
    case "del-list": {
      const E = S.edit; if (!E.confirmDel) { collectEdit(); E.confirmDel = true; updateEditActions(E); break; }
      await stopEdit(E);   // eerst opslaan stoppen, zodat de lijst niet opnieuw ontstaat
      const ok = await busy(async () => { must(await sb.from("lists").delete().eq("id", E.key)); delete S.lists[E.key]; }, "Lijst verwijderd");
      if (ok) { dropDraft(E.owner, E.key); AS.cur = null; S.edit = null; S.view = "parent"; render(); }
      else { E.dead = false; E.confirmDel = false; AS.cur = E; render(); }
      break; }
    case "draft-discard-cur": {
      const E = S.edit; if (!E.confirmDel) { collectEdit(); E.confirmDel = true; updateEditActions(E); break; }
      await stopEdit(E); dropDraft(E.owner, E.key);
      if (E.created) {   // was intussen toch al opgeslagen: dan ook weer weghalen
        await busy(async () => { must(await sb.from("lists").delete().eq("id", E.key)); delete S.lists[E.key]; });
      }
      AS.cur = null; S.edit = null; S.view = "parent"; S.parentTab = "lists"; render(); toast("Concept weggegooid"); break; }
    case "draft-open": openEdit(el.dataset.id); break;
    case "draft-discard": {
      const d = el.dataset.id;
      if (S.confirmDraft !== d) { S.confirmDraft = d; render(); break; }
      S.confirmDraft = null; const j = AS.jobs[d]; if (j) await stopEdit(j);
      dropDraft(asOwner(), d); render(); toast("Concept weggegooid"); break; }
    // beheer: instellingen
    case "copy": copyFrom(el.dataset.target); break;
    case "save-settings": {
      const g = x => document.getElementById(x), s = settings();
      s.dailyCap = Math.max(0, Math.round(+g("cap").value || 0));
      s.goalMail = g("g-mail").checked;
      s.streak.on = g("r-on").checked;
      const pz = Array.isArray(s.streak.pauses) ? clone(s.streak.pauses.slice(-10)) : [], paused = inPauze(today(), s.streak);
      if (g("r-pause").checked && !paused) pz.push({ from: today(), to: null });
      if (!g("r-pause").checked && paused) for (const x of pz) if (!x.to || x.to > today()) x.to = today();   // vandaag telt weer gewoon
      s.streak.pauses = pz.filter(x => !x.to || x.to > x.from);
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
  stopAutosave();   // niets meer versturen onder dit account
  S.parentListKid = null;
  await pushForget().catch(() => {});   // v56: geen meldingen meer op dit toestel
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
  if (f === "join") {   // v64: koppelcode van 6 cijfers (js/koppelen.js)
    const raw = g("pcode").value, code = pairCodeFrom(raw) || raw.replace(/\D/g, "");
    S.pairTyped = raw;
    if (!/^\d{6}$/.test(code) && !PAIR_RE.test(raw)) { S.pairMsg = "Vul de 6 cijfers in die je ouder ziet."; render(); document.getElementById("pcode")?.focus(); return; }
    await pairClaim(code);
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

// Lijst opslaan: sinds v46 automatisch, zie js/lijstopslag.js (flush, sendList, addLangToKids).

// Lijsteditor: de vlag bij "Vak" meteen laten meeveranderen met de keuzelijst (zonder opnieuw te tekenen, zodat ingevulde woordjes blijven staan).
$app.addEventListener("change", e => {
  if (e.target.id !== "llang") return;
  const label = $app.querySelector('label[for="llang"]');
  if (!label) return;
  label.querySelector(".vak-vlag")?.remove();
  label.insertAdjacentHTML("beforeend", vakVlag(e.target.value));
});
