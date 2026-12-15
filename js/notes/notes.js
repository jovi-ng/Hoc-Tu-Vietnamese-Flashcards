/* The user's notes: data.notes[id] = { text, updated }. Text is Obsidian-style Markdown, never HTML.
   The only file that changes notes. */
(function () {
  "use strict";
  const HT = window.HocTu, { state } = HT, { save, touch } = state;
  const MAX = 5000; // characters in one note

  // Notes used to be plain strings; now each is { text, updated } so backups can be merged by "newest wins".
  function normalise(raw, fallbackTime) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    Object.keys(raw).forEach((id) => {
      const v = raw[id];
      if (typeof v === "string") { if (v.trim()) out[id] = { text: v.normalize("NFC"), updated: fallbackTime || 0 }; }
      else if (v && typeof v.text === "string") out[id] = { text: v.text.normalize("NFC"), updated: +v.updated || 0 };
    });
    return out;
  }
  // Called once by app.js, before anything reads a note.
  function init() { state.data.notes = normalise(state.data.notes, Date.now()); }
  const text = (id) => (state.data.notes[id] && state.data.notes[id].text) || "";
  const count = () => Object.keys(state.data.notes).filter((id) => state.data.notes[id].text).length;
  // An empty note removes it. A deleted note keeps an empty entry with its time, so merging an older backup can't bring it back.
  function set(id, t) {
    const had = !!text(id);
    if (t || had) { state.data.notes[id] = { text: t, updated: Date.now() }; touch(); }
    return save();
  }
  // Take these notes from a backup.
  function merge(notes, ids) {
    ids.forEach((id) => { state.data.notes[id] = notes[id]; });
    if (ids.length) touch();
    return save();
  }
  function replaceAll(notes) { state.data.notes = notes; return save(); }

  HT.notes = { MAX, init, normalise, text, count, set, merge, replaceAll,
    all: () => state.data.notes }; // for reading only
})();
