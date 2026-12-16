/* Turns the old format (hoc-tu-v1, and backups up to format 3) into the new one, and back.
   Old notes belonged to a meaning; pages belong to a word. Used by the migration and by importing old backups. */
(function () {
  "use strict";
  const HT = window.HocTu, { entries, progress, settings } = HT;

  // Notes were plain strings at first, then { text, updated }; text "" marks a deleted one.
  function readNotes(raw, fallbackTime) {
    const out = {};
    Object.keys(raw && typeof raw === "object" ? raw : {}).forEach((id) => {
      const v = raw[id];
      if (typeof v === "string") { if (v.trim()) out[id] = { text: v.normalize("NFC"), updated: fallbackTime || 0 }; }
      else if (v && typeof v.text === "string") out[id] = { text: v.text.normalize("NFC"), updated: +v.updated || 0 };
    });
    return out;
  }
  const pageFor = (meaningId) => { const w = entries.everKnown(meaningId); return w ? entries.pageOf(w) : meaningId; };
  const heading = (meaningId) => { const w = entries.everKnown(meaningId); return "## " + (w ? w.en : "Another meaning"); };
  const section = (meaningId, text) => heading(meaningId) + "\n" + text;
  // One note for a word is copied unchanged. Several are joined, each under a heading with its meaning.
  function notesToPages(notes) {
    const groups = {}, pages = {}, order = new Map(entries.all().map((w, i) => [w.id, i]));
    Object.keys(notes).forEach((id) => { const p = pageFor(id); (groups[p] = groups[p] || []).push(id); });
    Object.keys(groups).forEach((page) => {
      const ids = groups[page].sort((a, b) => (order.has(a) ? order.get(a) : Infinity) - (order.has(b) ? order.get(b) : Infinity) || 0);
      const used = ids.filter((id) => notes[id].text), from = used.length ? used : ids;
      const text = used.length > 1 ? used.map((id) => section(id, notes[id].text)).join("\n\n") : used.length ? notes[used[0]].text : "";
      pages[page] = { id: page, text, updated: Math.max(...from.map((id) => notes[id].updated)) };
      if (!text) pages[page].deleted = true;
      const removed = !entries.wordsOn(page).length && entries.everKnown(ids[0]);
      if (removed) pages[page].title = removed.vi;         // no longer in the spreadsheet, so the page has to know its name
    });
    return pages;
  }
  // Levels and topics used to be saved by name.
  function settingsToIds(s) {
    const out = settings.known(s);
    if ("level" in out) { out.level = entries.levelNamed(out.level); if (!out.level) delete out.level; }
    if (Array.isArray(out.cats)) { const ids = entries.topicsNamed(out.cats); out.cats = ids.length || !out.cats.length ? ids : null; }
    return out;
  }

  // A whole hoc-tu-v1 object → the stores of the new database, with the settings split over the two databases.
  function fromOld(old) {
    const notes = readNotes(old.notes, Date.now()), s = settingsToIds(old.settings), app = {}, lexicon = { meta: Object.assign({}, old.meta) };
    Object.keys(s).forEach((k) => { (settings.isApp(k) ? app : lexicon)[k] = s[k]; });
    return { progress: progress.upgrade(old.progress), history: Object.assign({}, old.history), pages: notesToPages(notes), app, settings: lexicon };
  }
  // Is everything really there? Returns what's missing, or "".
  function missing(old, d) {
    const have = Object.keys(progress.upgrade(old.progress)).length;
    if (Object.keys(d.progress).length !== have) return "progress";
    if (Object.keys(old.history || {}).some((k) => d.history[k] !== old.history[k])) return "history";
    const notes = readNotes(old.notes);
    if (Object.keys(notes).some((id) => !d.pages[pageFor(id)] || !d.pages[pageFor(id)].text.includes(notes[id].text))) return "notes";
    return "";
  }
  // Memory → the old format, for when the new database can't be used. Notes whose page hasn't changed are kept exactly as they were.
  function toOld(data, old) {
    const before = readNotes((old || {}).notes), was = notesToPages(before), notes = Object.assign({}, before);
    Object.values(data.pages).forEach((p) => {
      if (was[p.id] && was[p.id].text === p.text) return;
      Object.keys(before).filter((id) => pageFor(id) === p.id).forEach((id) => { notes[id] = { text: "", updated: p.updated }; });
      const w = entries.wordsOn(p.id)[0] || entries.removedOn(p.id);
      notes[w ? w.id : p.id] = { text: p.text, updated: p.updated };
    });
    const s = Object.assign({}, data.settings, { level: entries.nameOfLevel(data.settings.level), cats: data.settings.cats && entries.namesOfTopics(data.settings.cats) });
    return { progress: data.progress, history: data.history, notes, meta: data.meta, settings: s };
  }

  HT.convert = { readNotes, pageFor, section, notesToPages, settingsToIds, fromOld, missing, toOld };
})();
