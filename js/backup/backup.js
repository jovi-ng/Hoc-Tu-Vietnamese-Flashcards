/* Backup files: export, check, merge and replace, plus deciding when a reminder is due.
   No page code here: the banner and the import window are in ui/backup-panel.js. Emits "backup:exported". */
(function () {
  "use strict";
  const HT = window.HocTu, { state, settings, storage, events, entries, progress, notes } = HT;
  const { plural } = HT.dom, { DAY, today } = HT.dates, SRS = window.SRS;
  // Backup file: { app: "hoc-tu", format: 3, exportedAt, progress, history, notes, settings }.
  // Format 3 added stability (progress[id].s, .lapsed). Format 2 and older backups (plain dump of the store, no "format")
  // can still be imported: their stability is worked out from the box.
  const BACKUP_FORMAT = 3;
  const BACKUP_EVERY = 7 * DAY;           // remind after a week of changes that aren't in a backup
  const SNOOZE = 2 * DAY;
  const STORAGE_BUDGET = 2500000;         // characters; a cautious estimate of the browser's ~5 MB localStorage limit
  const storageUsed = () => storage.used(state.data);
  const storagePct = () => Math.min(100, (storageUsed() / STORAGE_BUDGET) * 100);
  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  const fileStamp = () => { const d = new Date(); return `${today()}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`; };
  function exportBackup(prefix) {
    const data = { app: "hoc-tu", format: BACKUP_FORMAT, exportedAt: new Date().toISOString(),
      progress: progress.all(), history: progress.history(), notes: notes.all(), settings: settings.all() };
    download(`${prefix || "hoc-tu-backup"}-${fileStamp()}.json`, JSON.stringify(data, null, 1), "application/json");
    state.setMeta({ lastBackup: Date.now(), since: 0, snoozeUntil: 0 });
    events.emit("backup:exported");
  }

  // Check a backup file and turn it into clean data. Throws with a readable message if it isn't one.
  function readBackup(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("That file isn't a Học Từ backup.");
    if (data.app && data.app !== "hoc-tu") throw new Error("That file isn't a Học Từ backup.");
    if (data.format > BACKUP_FORMAT) throw new Error("That backup was made by a newer version of Học Từ.");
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
    return { progress: words, history, notes: notes.normalise(data.notes, 0), hasNotes: !!data.notes,
      settings: data.settings && typeof data.settings === "object" ? data.settings : {}, exportedAt: Number.isFinite(exported) ? exported : 0 };
  }
  // "Newest wins" merge: per word for progress (by last review), per note (by last edit), per day for history (higher count).
  function planMerge(b) {
    const plan = { progress: [], notes: [], history: [] };
    Object.keys(b.progress).forEach((id) => {
      const mine = progress.get(id);
      if (!mine || (b.progress[id].last || 0) > (mine.last || 0)) plan.progress.push(id);
    });
    Object.keys(b.notes).forEach((id) => {
      const mine = notes.all()[id], theirs = b.notes[id];
      if (mine ? theirs.updated > mine.updated && theirs.text !== mine.text : theirs.text) plan.notes.push(id);
    });
    Object.keys(b.history).forEach((d) => { if (b.history[d] > progress.reviewsOn(d)) plan.history.push(d); });
    return plan;
  }
  function applyMerge(b, plan) {
    progress.merge(b, plan.progress, plan.history);
    notes.merge(b.notes, plan.notes);
  }
  function applyReplace(b) {
    progress.replaceAll(b.progress, b.history);
    if (b.hasNotes) notes.replaceAll(b.notes);           // a backup from before notes existed leaves your notes alone
    settings.set(b.settings);
    state.setMeta({ since: 0, snoozeUntil: 0 }); // this device now matches the backup file
  }

  // Notes as one Markdown file for Obsidian: # level, ## topic, then a callout per word holding the note.
  // Returns how many notes were exported, and how many belong to words no longer in the spreadsheet.
  function exportNotes() {
    const tree = new Map(); let count = 0;
    entries.all().forEach((w) => {
      const t = notes.text(w.id); if (!t) return;
      if (!tree.has(entries.levelOf(w))) tree.set(entries.levelOf(w), new Map());
      const cats = tree.get(entries.levelOf(w));
      if (!cats.has(entries.topicOf(w))) cats.set(entries.topicOf(w), []);
      cats.get(entries.topicOf(w)).push(w); count++;
    });
    const orphans = notes.count() - count;                   // notes for words no longer in the spreadsheet
    if (!count) return { count, orphans };
    const lines = ["# Học Từ notes", "", `Exported ${today()} · ${plural(count, "note")}`, ""];
    tree.forEach((cats, level) => {
      lines.push(`## ${level}`, "");
      cats.forEach((ws, cat) => {
        lines.push(`### ${cat}`, "");
        ws.forEach((w) => {
          lines.push(`> [!note] ${w.vi} — ${w.en}`);
          notes.text(w.id).split(/\r?\n/).forEach((l) => lines.push(l ? `> ${l}` : ">"));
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
    const pct = storagePct();
    if (pct >= 80 && now >= m.snoozeUntil) return { kind: "full", pct };
    if (m.since && now - m.since >= BACKUP_EVERY && now >= m.snoozeUntil) return { kind: "due" };
    return null;
  }
  HT.backup = { SNOOZE, exportBackup, readBackup, planMerge, applyMerge, applyReplace, exportNotes, storagePct, backupNeed };
})();
