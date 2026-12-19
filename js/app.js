/* Học Từ — Vietnamese flashcards.
   Starts the app: reads the saved data (moving it from the old storage the first time), then shows the home page.
   Plain JavaScript, no build step. How the files fit together: "Code structure" in CLAUDE.md. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, toast } = HT.dom, { state, settings, entries, progress, games, nav, events, vocabulary } = HT;
  const levels = entries.levels(), firstLevel = levels.length ? levels[0].id : "All";
  const stop = (html) => { $("#app").innerHTML = `<div class="panel">${html}</div>`; $(".topbar").inert = true; };

  async function start() {
    const happened = await HT.migration.start({ level: firstLevel });
    if (state.data) events.emit("lexicon:changed");       // now your own changes to the words are known
    if (happened === "lost") stop("<h2>Your saved data couldn't be opened</h2><p>Nothing has been changed. Close other tabs with Học Từ, then reload this page. If it keeps happening, restart your browser.</p>");
    else if (!entries.all().length) stop("<h2>No words loaded</h2><p>Run <code>python update.py</code> to create <code>data/words.js</code>.</p>");
    else {
      if (!entries.isLevel(settings.get("level"))) settings.set({ level: firstLevel }, { save: false });
      nav.show("home");
      if (happened === "moved") toast("Your progress and notes moved to new storage. A safety copy was downloaded.");
    }
    document.body.inert = false;                          // index.html starts inert, so nothing can be clicked before the data is there
  }
  // The practice address (port 8800, Live Server) has its own pretend data: say so, so it's never mistaken for the real thing.
  if (location.port === "8800") document.body.insertAdjacentHTML("beforeend", '<div class="practice-badge" aria-hidden="true">PRACTICE DATA</div>');

  // Another tab changed something: redraw the page, unless it's a practice session.
  events.on("state:reloaded", () => { if (["home", "browse", "stats"].includes(nav.view)) nav.refresh(nav.view); });

  // Handy for debugging in the console, and used by the test pages (wait for ready first).
  window.__hocTu = {
    ready: start(),
    check: HT.answers.check, grade: progress.grade, GAMES: games.all(), undoLast: HT.session.undo,
    get store() { return state.data; },
    get session() { return HT.session.current; },
    saved: () => HT.convert.toOld(state.data),            // everything in the old format
    daysSince: (vi) => { const w = entries.all().find((x) => x.vi === String(vi).normalize("NFC")); return w ? vocabulary.daysSince(w) : undefined; },
    setDevOffset: vocabulary.setDevOffset,
  };
})();
