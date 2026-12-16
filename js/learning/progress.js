/* Practice progress and review history. The only file that changes either of them.
   The strength maths is in learning/srs.js. */
(function () {
  "use strict";
  const HT = window.HocTu, { state, entries } = HT, { touch } = state, { dayKey, today } = HT.dates;
  const SRS = window.SRS;

  // Progress from older versions, brought up to date. Returns a new object; used when old data is moved or imported.
  function upgrade(old) {
    const out = {}, keys = Object.keys(old || {});
    const byRow = keys.length && keys.every((k) => /^\d{1,5}$/.test(k)); // once keyed by row number instead of word ID
    keys.forEach((k) => {
      const w = byRow ? entries.atRow(+k) : { id: k }, p = old[k];
      if (!w || !p || typeof p !== "object") return;
      out[w.id] = Object.assign({}, p);
      // From before the stability model there's only a Leitner box: give it a stability (due dates are kept).
      if (!(p.s > 0)) { out[w.id].s = SRS.sFromBox(p.box); out[w.id].box = SRS.boxFor(out[w.id].s); }
    });
    return out;
  }
  const P = (id) => state.data.progress[id];

  // o = { kind, c, options?, answerLang?, prompt?, adjust? } (see SRS.update in learning/srs.js).
  // Returns an undo snapshot so a misclick can be taken back.
  function grade(id, o) {
    const prev = P(id), d = today();
    const r = SRS.update(prev, o);
    touch();
    state.put("progress", id, r.p);
    state.add("history", d, 1);
    return { id, prev, day: d, ok: r.ok };
  }
  function ungrade(u) {
    state.put("progress", u.id, u.prev);
    state.add("history", u.day, -1);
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
    ids.forEach((id) => state.put("progress", id, b.progress[id]));
    days.forEach((d) => state.put("history", d, b.history[d]));
    if (ids.length || days.length) touch();
  }
  const replaceAll = (progress, history) => state.replace({ progress, history });

  HT.progress = {
    upgrade, get: P, grade, ungrade, isNew, isDue, strength, classOf, streak, merge, replaceAll,
    all: () => state.data.progress,    // for reading only
    history: () => state.data.history, // for reading only
    reviewsOn: (day) => state.data.history[day] || 0,
  };
})();
