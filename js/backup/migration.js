/* Moves the saved data from the old localStorage format into the database, once. Nothing is ever removed from the old place.
   A copy is downloaded first. The move itself is a single step: if the browser is closed halfway, nothing has moved and it starts again.
   Returns what happened: "ready" | "moved" | "old" (couldn't move: carrying on with the old data) | "lost" (the database won't open). */
(function () {
  "use strict";
  const HT = window.HocTu, { state, storage, convert, backup } = HT;
  const hasData = (old) => !!old && ["progress", "history", "notes"].some((k) => Object.keys(old[k] || {}).length);

  async function start(defaults) {
    let old = null, happened = "ready";
    try {
      await state.load(defaults, async () => {               // only called while the database is still empty
        old = storage.readOld();
        const d = old ? convert.fromOld(old) : {};
        if (hasData(old)) {
          const gone = convert.missing(old, d);
          if (gone) throw new Error(`Some ${gone} would be lost`);
          backup.downloadOld(old);
        }
        await storage.app.fill({ settings: d.app || {} });
        if (await storage.lexicon.fill(d) && hasData(old)) happened = "moved"; // false: another tab was first
      });
      storage.markMoved();
      return happened;
    } catch (e) {
      console.warn("Học Từ: the database can't be used", e);
      if (storage.moved) return "lost";                      // the old data is out of date by now, so don't show it as if it's current
      old = storage.readOld() || {};
      state.loadOld(defaults, convert.fromOld(old), (data) => convert.toOld(data, old));
      return "old";
    }
  }

  HT.migration = { start };
})();
