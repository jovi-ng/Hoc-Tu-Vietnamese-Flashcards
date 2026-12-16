/* The list of games. Each game file adds itself; the home page shows them in the order they're loaded (index.html).
   Each game declares what kind of evidence its answers give (a task kind from SRS.CONFIG.kinds).
   The strength model only sees the kind and the credit, never the game, so new games need no new maths.
   Its format says which questions it needs (see learning/questions.js).
   To add a game: see "Adding a game" in CLAUDE.md. */
(function () {
  "use strict";
  const HT = window.HocTu;
  const GAMES = {};

  HT.games = {
    add(id, game) { GAMES[id] = game; },
    get: (id) => GAMES[id],
    all: () => GAMES,
  };
})();
