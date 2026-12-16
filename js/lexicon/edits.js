/* Your own changes to meanings. The only file that writes them.
     A meaning you add        a record of your own: meanings[id] = { id, entryId, gloss, explain, level, topic, added, updated }
     A starter-deck meaning   never changed itself. patches[id] holds only what you changed, so corrections in the spreadsheet still
                              arrive: { id, dropGloss?, addGloss?, explain?, level?, topic?, updated }
   The meaning keeps its ID either way, so its strength stays. Every change emits "lexicon:changed", so games and pages follow.
   v = { gloss: [text], explain, level: tagId | null, topic: tagId | null }. Saving returns a promise: false if the browser couldn't. */
(function () {
  "use strict";
  const HT = window.HocTu, { state, events, entries } = HT, { today } = HT.dates;
  const tidy = (s) => String(s || "").normalize("NFC").replace(/\s+/g, " ").trim();
  // Time first, so a word's own meanings stay in the order they were added.
  const newId = () => "u" + Date.now().toString(36) + [...crypto.getRandomValues(new Uint8Array(5))].map((b) => b.toString(16).padStart(2, "0")).join("");

  function clean(v) {
    const gloss = [];
    v.gloss.map(tidy).forEach((g) => { if (g && !gloss.includes(g)) gloss.push(g); });
    return { gloss, explain: tidy(v.explain), level: v.level || null, topic: v.topic || null };
  }
  const values = (w) => ({ gloss: [...(w.gloss || [])], explain: w.explain || "", level: entries.levelOf(w), topic: entries.topicOf(w) });
  const isOwn = (w) => !!state.data.meanings[w.id];
  const isChanged = (w) => { const p = state.data.patches[w.id]; return !!p && !p.deleted; };
  function save(store, id, record) {
    state.touch();
    const saving = state.put(store, id, record);
    events.emit("lexicon:changed");
    return saving;
  }

  // Deck glosses that stay, in the deck's order, then yours. One that moved is dropped and added again, so the order is always yours.
  function glossPatch(deck, mine) {
    let kept = 0, at = 0;
    while (kept < mine.length && deck.indexOf(mine[kept], at) >= 0) at = deck.indexOf(mine[kept++], at) + 1;
    const stay = mine.slice(0, kept);
    return { dropGloss: deck.filter((g) => !stay.includes(g)), addGloss: mine.slice(kept) };
  }
  function edit(w, v) {
    const now = { ...clean(v), updated: Date.now() };
    if (isOwn(w)) return save("meanings", w.id, { ...state.data.meanings[w.id], ...now });
    const deck = values(entries.inDeck(w.id)), g = glossPatch(deck.gloss, now.gloss);
    const patch = { ...(isChanged(w) ? state.data.patches[w.id] : {}), id: w.id, updated: now.updated };
    ["dropGloss", "addGloss", "explain", "level", "topic"].forEach((k) => delete patch[k]);
    if (g.dropGloss.length) patch.dropGloss = g.dropGloss;
    if (g.addGloss.length) patch.addGloss = g.addGloss;
    ["explain", "level", "topic"].forEach((k) => { if (now[k] !== deck[k]) patch[k] = now[k]; });
    if (Object.keys(patch).length === 2) return isChanged(w) ? reset(w) : Promise.resolve(true); // the same as the deck
    return save("patches", w.id, patch);
  }
  // Add a meaning to the word w belongs to. Returns { id, saving }.
  function add(w, v) {
    const id = newId();
    return { id, saving: save("meanings", id, { id, entryId: entries.pageOf(w), ...clean(v), added: today(), updated: Date.now() }) };
  }
  // Back to the spreadsheet's version. Like a removed note, the record stays so a merge can't bring the change back.
  const reset = (w) => save("patches", w.id, { id: w.id, deleted: true, updated: Date.now() });
  // Only a meaning you added. Its strength stays saved, in case the meaning returns from a backup.
  const remove = (w) => (isOwn(w) ? save("meanings", w.id, { ...state.data.meanings[w.id], deleted: true, updated: Date.now() }) : Promise.resolve(false));

  HT.edits = { values, clean, isOwn, isChanged, edit, add, reset, remove };
})();
