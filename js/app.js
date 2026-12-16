/* Học Từ — Vietnamese flashcards.
   Starts the app: loads the saved data, lets each part bring it up to date, then shows the home page.
   Plain JavaScript, no build step. How the files fit together: "Code structure" in CLAUDE.md. */
(function () {
  "use strict";
  const HT = window.HocTu, { $ } = HT.dom, { state, settings, entries, progress, notes, games, nav, vocabulary } = HT;
  const levels = entries.levels();

  state.load({ level: levels.length ? levels[0].name : "All" });
  notes.init();
  progress.init();

  if (!entries.all().length) {
    $("#app").innerHTML = `<div class="panel"><h2>No words loaded</h2><p>Run <code>python update.py</code> to create <code>data/words.js</code>.</p></div>`;
  } else {
    if (!entries.savedLevel(settings.get("level"))) settings.set({ level: levels.length ? levels[0].name : "All" }, { save: false });
    nav.show("home");
  }

  // Handy for debugging in the console, and used by the test pages.
  window.__hocTu = {
    check: HT.answers.check, grade: progress.grade, store: state.data, GAMES: games.all(), undoLast: HT.session.undo,
    get session() { return HT.session.current; },
    daysSince: (vi) => { const w = entries.all().find((x) => x.vi === String(vi).normalize("NFC")); return w ? vocabulary.daysSince(w) : undefined; },
    setDevOffset: vocabulary.setDevOffset,
  };
})();
