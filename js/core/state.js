/* The saved data while the app runs, and the settings.
   Each part has one owner that changes it: progress and history → learning/progress.js, notes → notes/notes.js,
   settings and meta → this file. Other files ask the owner and never write here directly. */
(function () {
  "use strict";
  const HT = window.HocTu, { storage, events } = HT;
  const SETTINGS = { level: "All", cats: null, direction: "vi-en", size: "20", pool: "smart", audio: false, voice: "recorded", hiddenCols: [],
    volume: 1, speed: 1, strengthView: "dots", // this line: settings menu (ui/settings.js)
    added: { range: "any", from: "", to: "" } }; // home page's Added filter: see addedRange() in lexicon/entries.js
  let data = null, failed = false;

  // Called once by app.js before anything reads saved data.
  function load(defaults) {
    const s = storage.read();
    data = {
      progress: s.progress || {},          // id -> {s, box, due, seen, right, wrong, last, lapsed?} (see learning/srs.js)
      history: s.history || {},            // yyyy-mm-dd -> reviews
      notes: s.notes || {},                // id -> { text, updated }; text "" marks a deleted note (for merging)
      meta: Object.assign({ lastBackup: 0, since: 0, snoozeUntil: 0 }, s.meta || {}), // backup reminders
      settings: Object.assign({}, SETTINGS, defaults, s.settings || {}),
    };
  }
  // Returns false when the browser refuses to save; the red banner (ui/backup-panel.js) listens for that.
  function save() {
    const ok = storage.write(data);
    if (!ok) { failed = true; events.emit("storage:failed"); }
    else if (failed) { failed = false; events.emit("storage:ok"); }
    return ok;
  }
  // Something changed that isn't in a backup yet: start the reminder clock.
  function touch() { if (!data.meta.since) data.meta.since = Date.now(); }

  HT.state = {
    load, save, touch,
    get data() { return data; },
    get saveFailed() { return failed; },
    get meta() { return data.meta; },
    setMeta(changes) { Object.assign(data.meta, changes); return save(); },
  };
  HT.settings = {
    get: (key) => data.settings[key],
    all: () => data.settings, // for reading only
    // save: false keeps a change in memory until the next save (a slider while it's being dragged)
    set(changes, { save: keep = true } = {}) { Object.assign(data.settings, changes); return keep ? save() : true; },
  };
})();
