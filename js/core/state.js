/* The saved data while the app runs, and the settings.
   Each part has one owner that changes it: progress and history → learning/progress.js, pages → notes/notes.js,
   settings and meta → this file. Other files ask the owner and never write here directly.
   Owners change records with put(), add() and replace(): memory first, then only that record is saved.
   Emits "storage:failed" and "storage:ok" when saving stops or starts working, and "state:reloaded" after reading another tab's changes. */
(function () {
  "use strict";
  const HT = window.HocTu, { storage, events } = HT, { STORES } = storage;
  // Saved for the whole app, and saved with the lexicon. A new setting goes in one of these and then works everywhere.
  const APP = { audio: false, voice: "recorded", volume: 1, speed: 1, hiddenCols: [], strengthView: "dots" };
  const LEXICON = { level: "All", cats: null, direction: "vi-en", size: "20", pool: "smart", // level and cats hold tag IDs
    added: { range: "any", from: "", to: "" } }; // home page's Added filter: see addedRange() in lexicon/entries.js
  const META = { lastBackup: 0, since: 0, snoozeUntil: 0 }; // backup reminders
  let data = null, failed = false, old = null, changes = 0;

  // d = { progress, history, pages, …, app: {settings}, settings: {lexicon settings and meta} }
  function use(d, defaults) {
    data = { meta: Object.assign({}, META, d.settings.meta), settings: Object.assign({}, APP, LEXICON, defaults, d.app, d.settings) };
    delete data.settings.meta;
    STORES.forEach((s) => { data[s] = d[s] || {}; });
  }
  let defaults = {};
  async function read() {
    const [a, l] = await Promise.all([storage.app.read(), storage.lexicon.read()]);
    return { ready: l.ready, d: Object.assign(l.data, { app: a.data.settings }) };
  }
  // Called once by app.js. start(old) decides what an empty database begins with (backup/migration.js).
  async function load(first, start) {
    defaults = first;
    let r = await read();
    if (!r.ready) { await start(); r = await read(); }
    use(r.d, defaults);
  }
  // The data couldn't be moved to the database: carry on with the old format. toOld turns memory back into it.
  function loadOld(first, d, toOld) { defaults = first; old = toOld; use(d, first); }

  function saved(ok) {
    if (!ok && !failed) { failed = true; events.emit("storage:failed"); } else if (ok && failed) { failed = false; events.emit("storage:ok"); }
    return ok;
  }
  const keep = (write) => { changes++; return old ? Promise.resolve(saved(storage.writeOld(old(data)))) : write().then(saved); };

  // All three return a promise: true once it's saved, false if the browser refused.
  function put(store, id, value) {
    if (value === undefined) delete data[store][id]; else data[store][id] = value;
    return keep(() => storage.lexicon.put(store, id, value));
  }
  function add(store, id, n) {
    const sum = (data[store][id] || 0) + n;
    if (sum > 0) data[store][id] = sum; else delete data[store][id];
    return keep(() => storage.lexicon.add(store, id, n));
  }
  function replace(all) {
    Object.keys(all).forEach((s) => { data[s] = all[s]; });
    return keep(() => Promise.all(Object.keys(all).map((s) => storage.lexicon.replace(s, all[s]))).then((r) => r.every(Boolean)));
  }
  function setMeta(m) {
    Object.assign(data.meta, m);
    return keep(() => storage.lexicon.put("settings", "meta", Object.assign({}, data.meta)));
  }
  // Something changed that isn't in a backup yet: start the reminder clock.
  function touch() { if (!data.meta.since) setMeta({ since: Date.now() }); }

  // Another tab saved something: read it all again, unless this tab has changes it couldn't save.
  let reloading = null;
  function reload() {
    if (old || !data) return Promise.resolve();
    if (!reloading) reloading = (async () => {
      try {
        for (let tries = 0; tries < 5; tries++) {
          if (!(await storage.lexicon.idle()) || !(await storage.app.idle())) return;
          const before = changes, r = await read();
          if (before !== changes) continue;                  // something changed here meanwhile: read again
          use(r.d, defaults);
          events.emit("state:reloaded");
          return;
        }
      } catch (e) { /* the next save will report it */ } finally { reloading = null; }
    })();
    return reloading;
  }
  async function catchUp() {
    if (old || !data) return;
    try { if (await storage.lexicon.changed() || await storage.app.changed()) await reload(); } catch (e) { /* as above */ }
  }
  events.on("storage:stale", () => { setTimeout(reload); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) catchUp(); });
  window.addEventListener("focus", catchUp);

  HT.state = {
    load, loadOld, put, add, replace, touch, setMeta, catchUp,
    get data() { return data; },
    get saveFailed() { return failed; },
    get usingOld() { return !!old; },
    get meta() { return data.meta; },
  };
  HT.settings = {
    get: (key) => data.settings[key],
    all: () => data.settings, // for reading only
    known: (s) => Object.fromEntries(Object.keys(s || {}).filter((k) => k in APP || k in LEXICON).map((k) => [k, s[k]])),
    isApp: (key) => key in APP,
    // save: false keeps a change in memory until the next save (a slider while it's being dragged)
    set(values, { save = true } = {}) {
      Object.assign(data.settings, values);
      if (!save) return Promise.resolve(true);
      return keep(() => Promise.all(Object.keys(values).map((k) => (k in APP ? storage.app : storage.lexicon).put("settings", k, values[k]))).then((r) => r.every(Boolean)));
    },
  };
})();
