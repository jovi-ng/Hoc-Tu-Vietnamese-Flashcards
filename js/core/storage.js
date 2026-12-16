/* Where the saved data is kept. The only file that uses IndexedDB, or knows the old localStorage key "hoc-tu-v1".
     hoc-tu         settings for the whole app
     hoc-tu:en-vi   one lexicon: a store for each kind of record, plus its own settings
   Everything is read into memory at start-up (core/state.js). After that only changed records are written.
   Emits "storage:stale" when another tab has saved something this tab hasn't seen. */
(function () {
  "use strict";
  const HT = window.HocTu, { events } = HT;
  const marker = () => crypto.getRandomValues(new Uint32Array(2)).join("-"); // a new one for every write
  const OLD_KEY = "hoc-tu-v1";
  const MOVED_KEY = "hoc-tu-moved"; // set once the data lives in IndexedDB, so a database that won't open isn't mistaken for a new one
  const LEXICON = "en-vi";
  const RECORDS = ["pages", "entries", "meanings", "relations", "patches", "tags", "layout"]; // what the user makes (docs/data-model-v2.md)
  const STORES = ["progress", "history", ...RECORDS];

  const done = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
  const finished = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onabort = () => rej(tx.error || new Error("Not saved")); });
  const noChanges = () => ({ clear: new Set(), puts: new Map(), adds: new Map() });

  // One database. Changes made together are written together; a failed write is kept and tried again with the next one.
  function database(name, stores) {
    let opening = null, version = null, wanted = noChanges(), saving = null, unsaved = false;
    function open() {
      if (!opening) {
        opening = new Promise((res, rej) => {
          const req = indexedDB.open(name, 1);
          req.onupgradeneeded = () => [...stores, "_info"].forEach((s) => req.result.createObjectStore(s));
          req.onerror = () => rej(req.error);
          req.onblocked = () => rej(new Error("Blocked by another tab"));
          req.onsuccess = () => {
            const db = req.result;
            db.onclose = () => { opening = null; };                        // closed by the browser: open it again next time
            db.onversionchange = () => { db.close(); opening = null; };
            res(db);
          };
        });
        opening.catch(() => { opening = null; });
      }
      return opening;
    }
    async function read() {
      const tx = (await open()).transaction([...stores, "_info"]), data = {};
      const [v, moved, ...all] = await Promise.all([done(tx.objectStore("_info").get("version")), done(tx.objectStore("_info").get("ready")),
        ...stores.flatMap((s) => [done(tx.objectStore(s).getAllKeys()), done(tx.objectStore(s).getAll())])]);
      stores.forEach((s, i) => { data[s] = {}; all[i * 2].forEach((k, j) => { data[s][k] = all[i * 2 + 1][j]; }); });
      version = v;
      return { data, ready: !!moved };
    }
    // Every write leaves a new version mark, so other tabs can tell that something changed.
    async function write(c) {
      const tx = (await open()).transaction([...stores, "_info"], "readwrite"), end = finished(tx);
      end.catch(() => { /* handled below */ });
      let stale = false, mine;
      try {
        const info = tx.objectStore("_info"), before = await done(info.get("version"));
        stale = before !== version;
        c.clear.forEach((s) => tx.objectStore(s).clear());
        c.puts.forEach(({ store, key, value }) => { if (value === undefined) tx.objectStore(store).delete(key); else tx.objectStore(store).put(value, key); });
        for (const { store, key, n } of c.adds.values()) { // counted inside the database, so two tabs can't overwrite each other
          const s = tx.objectStore(store), sum = ((await done(s.get(key))) || 0) + n;
          if (sum > 0) s.put(sum, key); else s.delete(key);
        }
        mine = marker();
        info.put(mine, "version");
        if (tx.commit) tx.commit();
      } catch (e) { try { tx.abort(); } catch (x) { /* already over */ } throw e; }
      await end;
      if (stale) events.emit("storage:stale"); else version = mine; // when stale, keep the old mark: there's still something to read
    }
    function flush() {
      if (!saving) {
        saving = Promise.resolve().then(async () => { // after the current code, so changes made together go together
          let ok = true;
          while (ok && (wanted.clear.size || wanted.puts.size || wanted.adds.size)) {
            const c = wanted; wanted = noChanges();
            try { await write(c); } catch (e) {
              ok = false;
              const newer = wanted; wanted = c;                             // keep it, with anything newer on top
              apply(newer);
            }
          }
          saving = null;
          unsaved = !ok;
          return ok;
        });
      }
      return saving;
    }
    const id = (store, key) => store + "\n" + key;
    const forget = (map, store) => map.forEach((x, k) => { if (x.store === store) map.delete(k); });
    function apply(c) {
      c.clear.forEach((s) => { wanted.clear.add(s); forget(wanted.puts, s); forget(wanted.adds, s); });
      c.puts.forEach((x, k) => wanted.puts.set(k, x));
      c.adds.forEach((x, k) => { const was = wanted.adds.get(k); wanted.adds.set(k, was ? { ...x, n: x.n + was.n } : x); });
    }
    return {
      open, read, flush,
      put(store, key, value) { wanted.puts.set(id(store, key), { store, key, value }); return flush(); }, // undefined removes it
      add(store, key, n) { const c = noChanges(); c.adds.set(id(store, key), { store, key, n }); apply(c); return flush(); },
      replace(store, all) {
        const c = noChanges(); c.clear.add(store); apply(c);
        Object.keys(all).forEach((key) => wanted.puts.set(id(store, key), { store, key, value: all[key] }));
        return flush();
      },
      idle: () => saving || Promise.resolve(!unsaved),
      changed: async () => (await done((await open()).transaction("_info").objectStore("_info").get("version"))) !== version,
      // Fill an empty database in one transaction: all of it is there afterwards, or none of it. Returns false if another tab already has.
      async fill(data) {
        const tx = (await open()).transaction([...stores, "_info"], "readwrite"), end = finished(tx);
        end.catch(() => { /* handled below */ });
        try {
          const info = tx.objectStore("_info");
          if (await done(info.get("ready"))) { tx.abort(); return false; }
          for (const s of stores) {
            const store = tx.objectStore(s), keys = Object.keys(data[s] || {});
            store.clear();
            keys.forEach((k) => store.put(data[s][k], k));
            if (await done(store.count()) !== keys.length) throw new Error(`Only part of ${s} was copied`);
          }
          info.put(Date.now(), "ready");
          info.put((version = marker()), "version");
        } catch (e) { try { tx.abort(); } catch (x) { /* already over */ } throw e; }
        await end;
        return true;
      },
    };
  }
  const app = database("hoc-tu", ["settings"]), lexicon = database("hoc-tu:" + LEXICON, [...STORES, "settings"]);

  // ---------- the old localStorage data ----------
  const local = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } } };
  function readOld() {
    try { const d = JSON.parse(local.get(OLD_KEY)); return d && typeof d === "object" ? d : null; } catch (e) { return null; }
  }

  // Part of the space the browser allows, in percent, or null if it won't say.
  async function usedPct() {
    try { const { usage, quota } = await navigator.storage.estimate(); return quota ? Math.min(100, (usage / quota) * 100) : null; } catch (e) { return null; }
  }

  HT.storage = { LEXICON, RECORDS, STORES, app, lexicon, usedPct, readOld, writeOld: (data) => local.set(OLD_KEY, JSON.stringify(data)),
    get moved() { return !!local.get(MOVED_KEY); }, markMoved: () => local.set(MOVED_KEY, "1") };
})();
