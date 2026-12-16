/* Backup files: export, check, merge and replace, plus deciding when a reminder is due.
   No page code here: the banner and the import window are in ui/backup-panel.js. Emits "backup:exported". */
(function () {
  "use strict";
  const HT = window.HocTu, { state, settings, storage, events, entries, progress, notes, convert, records } = HT;
  const { plural } = HT.dom, { DAY, today } = HT.dates, SRS = window.SRS;
  // Backup file: { app: "hoc-tu", format: 4, lexicon, exportedAt, progress, history, settings, and every kind of record }.
  // Formats 2 and 3 (notes per meaning, levels by name) and older ones (a plain dump, no "format") can still be imported: see convert.js.
  const BACKUP_FORMAT = 4;
  const BACKUP_EVERY = 7 * DAY;           // remind after a week of changes that aren't in a backup
  const SNOOZE = 2 * DAY;
  let usedPct = null;                     // part of the space the browser allows, or null if it won't say
  async function checkSpace() { usedPct = await storage.usedPct(); return usedPct; }
  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  const fileStamp = () => { const d = new Date(); return `${today()}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`; };
  function exportBackup(prefix) {
    const data = { app: "hoc-tu", format: BACKUP_FORMAT, lexicon: storage.LEXICON, exportedAt: new Date().toISOString(),
      progress: progress.all(), history: progress.history(), settings: settings.all() };
    records.RECORDS.forEach((s) => { data[s] = state.data[s]; });
    download(`${prefix || "hoc-tu-backup"}-${fileStamp()}.json`, JSON.stringify(data, null, 1), "application/json");
    state.setMeta({ lastBackup: Date.now(), since: 0, snoozeUntil: 0 });
    events.emit("backup:exported");
  }

  // A copy of the old localStorage data, just before it's moved to the database.
  function downloadOld(old) {
    const data = { app: "hoc-tu", format: 3, exportedAt: new Date().toISOString(), progress: old.progress || {}, history: old.history || {}, notes: old.notes || {}, settings: old.settings || {} };
    download(`hoc-tu-safety-before-move-${fileStamp()}.json`, JSON.stringify(data, null, 1), "application/json");
  }

  // Check a backup file and turn it into clean data. Throws with a readable message if it isn't one.
  function readBackup(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("That file isn't a Học Từ backup.");
    if (data.app && data.app !== "hoc-tu") throw new Error("That file isn't a Học Từ backup.");
    if (data.format > BACKUP_FORMAT) throw new Error("That backup was made by a newer version of Học Từ.");
    if (data.format >= 4 && data.lexicon !== storage.LEXICON) throw new Error("That backup is for a different language.");
    if (!data.progress || typeof data.progress !== "object") throw new Error("That file isn't a Học Từ backup.");
    let raw = data.progress;
    const keys = Object.keys(raw);
    if (keys.length && keys.every((k) => /^\d{1,5}$/.test(k))) {           // very old backups keyed by row number
      const moved = {}; keys.forEach((k) => { const w = entries.atRow(+k); if (w) moved[w.id] = raw[k]; }); raw = moved;
    }
    const num = (x) => (Number.isFinite(+x) && +x >= 0 ? +x : 0);
    const words = {};
    Object.keys(raw).forEach((id) => {
      const p = raw[id];
      if (!p || typeof p !== "object" || !Number.isFinite(+p.box)) return;
      const s = num(p.s) > 0 ? Math.min(num(p.s), SRS.CONFIG.maxS) : SRS.sFromBox(p.box);
      words[id] = { s, box: SRS.boxFor(s), due: num(p.due), seen: num(p.seen), right: num(p.right), wrong: num(p.wrong) };
      if (num(p.last)) words[id].last = num(p.last);
      if (num(p.lapsed)) words[id].lapsed = num(p.lapsed);
    });
    const history = {};
    Object.keys(data.history || {}).forEach((d) => { if (/^\d{4}-\d{2}-\d{2}$/.test(d) && num(data.history[d])) history[d] = num(data.history[d]); });
    const exported = Date.parse(data.exportedAt);
    const old = !(data.format >= 4), kept = {};
    let oldNotes = null;
    if (!old) records.RECORDS.forEach((s) => { if (data[s] && typeof data[s] === "object") kept[s] = records.clean(s, data[s]); });
    else if (data.notes) { oldNotes = convert.readNotes(data.notes, 0); kept.pages = convert.notesToPages(oldNotes); }
    const s = data.settings && typeof data.settings === "object" ? data.settings : {};
    // records holds only the kinds this file can contain, so replacing never clears the others.
    return { progress: words, history, records: kept, oldNotes, settings: old ? convert.settingsToIds(s) : settings.known(s), exportedAt: Number.isFinite(exported) ? exported : 0 };
  }
  // Old notes belong to a meaning. For a word with several, the page may already be joined or edited, so an old note never replaces it:
  // it's skipped if the page contains it, and otherwise added under its heading.
  function mergeOldNotes(b) {
    const mine = notes.all(), out = records.merge(mine, b.records.pages);
    Object.keys(b.records.pages).forEach((page) => {
      const p = mine[page];
      if (!p || !p.text || entries.wordsOn(page).length < 2) return;
      delete out[page];
      const extra = Object.keys(b.oldNotes).filter((id) => convert.pageFor(id) === page && b.oldNotes[id].text && !p.text.includes(b.oldNotes[id].text));
      if (extra.length) out[page] = Object.assign({}, p, { text: [p.text, ...extra.map((id) => convert.section(id, b.oldNotes[id].text))].join("\n\n"), updated: Date.now() });
    });
    return out;
  }
  // "Newest wins" merge: per word for progress (by last review), per record (by last edit), per day for history (higher count).
  // plan.records = { pages: { id: the record to save }, … }
  function planMerge(b) {
    const plan = { progress: [], records: {}, history: [] };
    Object.keys(b.progress).forEach((id) => {
      const mine = progress.get(id);
      if (!mine || (b.progress[id].last || 0) > (mine.last || 0)) plan.progress.push(id);
    });
    Object.keys(b.records).forEach((s) => { plan.records[s] = s === "pages" && b.oldNotes ? mergeOldNotes(b) : records.merge(state.data[s], b.records[s]); });
    // A removed note this device never had isn't worth mentioning, or keeping.
    const pages = plan.records.pages || {};
    Object.keys(pages).forEach((id) => { const mine = notes.all()[id]; if (!pages[id].text && !(mine && mine.text)) delete pages[id]; });
    Object.keys(b.history).forEach((d) => { if (b.history[d] > progress.reviewsOn(d)) plan.history.push(d); });
    return plan;
  }
  function applyMerge(b, plan) {
    progress.merge(b, plan.progress, plan.history);
    Object.keys(plan.records).forEach((s) => Object.keys(plan.records[s]).forEach((id) => { state.put(s, id, plan.records[s][id]); state.touch(); }));
    events.emit("lexicon:changed");
  }
  function applyReplace(b) {
    state.replace(Object.assign({ progress: b.progress, history: b.history }, b.records)); // a backup from before notes existed leaves your notes alone
    events.emit("lexicon:changed");
    settings.set(b.settings);
    state.setMeta({ since: 0, snoozeUntil: 0 }); // this device now matches the backup file
  }

  // Notes as one Markdown file for Obsidian: # level, ## topic, then a callout per word holding the note.
  // Returns how many notes were exported, and how many belong to words no longer in the spreadsheet.
  function exportNotes() {
    const tree = new Map(), seen = new Set(); let count = 0;
    entries.all().forEach((w) => {
      const page = entries.pageOf(w);
      if (seen.has(page) || !notes.text(page)) return;       // one callout per word, under its first meaning
      seen.add(page);
      const level = entries.levelName(w), topic = entries.topicName(w);
      if (!tree.has(level)) tree.set(level, new Map());
      const cats = tree.get(level);
      if (!cats.has(topic)) cats.set(topic, []);
      cats.get(topic).push(w); count++;
    });
    const orphans = notes.count() - count;                   // notes for words no longer in the spreadsheet
    if (!count) return { count, orphans };
    const lines = ["# Học Từ notes", "", `Exported ${today()} · ${plural(count, "note")}`, ""];
    tree.forEach((cats, level) => {
      lines.push(`## ${level}`, "");
      cats.forEach((ws, cat) => {
        lines.push(`### ${cat}`, "");
        ws.forEach((w) => {
          lines.push(`> [!note] ${w.vi} — ${entries.meaningsOf(w).map((m) => m.en).join(" · ")}`);
          notes.text(entries.pageOf(w)).split(/\r?\n/).forEach((l) => lines.push(l ? `> ${l}` : ">"));
          lines.push("");
        });
      });
    });
    download(`hoc-tu-notes-${today()}.md`, lines.join("\n"), "text/markdown");
    return { count, orphans };
  }

  // Does the user need telling? The save failed, storage is nearly full, or a backup is due.
  function backupNeed() {
    const m = state.meta, now = Date.now();
    if (state.saveFailed) return { kind: "fail" };
    if (state.usingOld) return now >= m.snoozeUntil ? { kind: "old" } : null;
    const pct = usedPct || 0;
    if (pct >= 80 && now >= m.snoozeUntil) return { kind: "full", pct };
    if (m.since && now - m.since >= BACKUP_EVERY && now >= m.snoozeUntil) return { kind: "due" };
    return null;
  }
  HT.backup = { SNOOZE, exportBackup, readBackup, planMerge, applyMerge, applyReplace, exportNotes, downloadOld, checkSpace, backupNeed };
})();
