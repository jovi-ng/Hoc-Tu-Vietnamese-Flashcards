/* Keys during practice. Each game adds its own with onKey. */
(function () {
  "use strict";
  const HT = window.HocTu, { games, nav } = HT, { speak } = HT.audio, play = HT.session;
  document.addEventListener("keydown", (e) => {
    if (nav.view !== "play" || !play.current || HT.settingsMenu.isOpen()) return;
    const typing = e.target.tagName === "INPUT" && !e.target.readOnly;
    if (e.key === "Escape") return play.end(true);
    if (typing) return;
    if ((e.key === "z" || e.key === "Z") && !e.ctrlKey && !e.metaKey) return play.undo();
    if ((e.key === "s" || e.key === "S") && play.current.w) return speak(play.current.w.vi);
    const g = games.get(play.current.mode);
    if (g.onKey) g.onKey(e);
  });
})();
