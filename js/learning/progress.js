/* Practice progress and review history. The only file that changes either of them.
   The strength maths is in learning/srs.js. */
(function () {
  "use strict";
  const HT = window.HocTu, { state, storage, entries } = HT, { save, touch } = state, { dayKey, today } = HT.dates;
  const SRS = window.SRS;

  // Bring old saved data up to date. Called once by app.js, before anything is shown.
  function init() {
    const data = state.data;
    // Older versions keyed progress by row number; move it to the stable word IDs.
    (function migrateNumericIds() {
      const keys = Object.keys(data.progress);
      if (!keys.length || !keys.every((k) => /^\d{1,5}$/.test(k))) return;
      const moved = {};
      keys.forEach((k) => { const w = entries.atRow(+k); if (w) moved[w.id] = data.progress[k]; });
      data.progress = moved;
      storage.write(data);
    })();
    // Progress from before the stability model only had a Leitner box: give it a stability (due dates are kept).
    (function migrateStability() {
      let n = 0;
      Object.values(data.progress).forEach((p) => { if (p && !(p.s > 0)) { p.s = SRS.sFromBox(p.box); p.box = SRS.boxFor(p.s); n++; } });
      if (n) storage.write(data);
    })();
  }
  const P = (id) => state.data.progress[id];

  // o = { kind, c, options?, answerLang?, prompt?, adjust? } (see SRS.update in learning/srs.js).
  // Returns an undo snapshot so a misclick can be taken back.
  function grade(id, o) {
    const prev = state.data.progress[id], d = today();
    const r = SRS.update(prev, o);
    state.data.progress[id] = r.p;
    touch();
    state.data.history[d] = (state.data.history[d] || 0) + 1;
    save();
    return { id, prev, day: d, ok: r.ok };
  }
  function ungrade(u) {
    if (u.prev) state.data.progress[u.id] = u.prev; else delete state.data.progress[u.id];
    if (state.data.history[u.day] > 1) state.data.history[u.day]--; else delete state.data.history[u.day];
    save();
  }
  const isNew = (w) => !P(w.id);
  const isDue = (w) => P(w.id) && P(w.id).due <= Date.now();
  const strength = (w) => { const p = P(w.id); return !p ? -1 : p.s > 0 ? SRS.boxFor(p.s) : p.box; }; // dots: always derived from s
  const classOf = (w) => SRS.classOf(P(w.id));

  function streak() {
    let n = 0;
    const d = new Date();
    if (!state.data.history[dayKey(d)]) d.setDate(d.getDate() - 1);
    while (state.data.history[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  // ---------- whole-set changes (backups, reset) ----------
  // Take these words' progress and these days' counts from a backup.
  function merge(b, ids, days) {
    ids.forEach((id) => { state.data.progress[id] = b.progress[id]; });
    days.forEach((d) => { state.data.history[d] = b.history[d]; });
    if (ids.length || days.length) touch();
    return save();
  }
  function replaceAll(progress, history) {
    state.data.progress = progress;
    state.data.history = history;
    return save();
  }

  HT.progress = {
    init, get: P, grade, ungrade, isNew, isDue, strength, classOf, streak, merge, replaceAll,
    all: () => state.data.progress,    // for reading only
    history: () => state.data.history, // for reading only
    reviewsOn: (day) => state.data.history[day] || 0,
  };
})();
