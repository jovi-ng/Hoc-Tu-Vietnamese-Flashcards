/* Switches between pages. Each page registers its own render function with page(). */
(function () {
  "use strict";
  const HT = window.HocTu, { $$ } = HT.dom, { events } = HT, { speak } = HT.audio, play = HT.session;
  const pages = {};
  let current = "home";
  function page(name, render) { pages[name] = render; }
  function show(view) {
    $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + view));
    $$(".topnav button").forEach((b) => b.classList.toggle("active", b.dataset.nav === view));
    if (pages[view]) pages[view]();
    window.scrollTo(0, 0);
    current = view;
    events.emit("view:shown", view);
  }
  // Redraw a page, if it's the one being shown.
  function refresh(view) { if (current === view) pages[view](); }
  document.addEventListener("click", (e) => {
    const link = e.target.closest("[data-nav]");
    if (link) { if (play.current) play.end(false); show(link.dataset.nav); }
    const say = e.target.closest("[data-say]");
    if (say) { e.stopPropagation(); speak(say.dataset.say); }
  });
  events.on("view:show", show); // games/session.js asks for "play" and "results"

  HT.nav = { page, show, refresh, get view() { return current; } };
})();
