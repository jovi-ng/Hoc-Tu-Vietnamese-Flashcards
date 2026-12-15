/* Small helpers for the page: finding elements, escaping text, the toast message. */
(function () {
  "use strict";
  const HT = (window.HocTu = window.HocTu || {}); // every file adds its own part here; see "Code structure" in CLAUDE.md
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

  // Keep keyboard focus inside an open window.
  function trapTab(e, box) {
    const f = $$("button, input, select, textarea, [tabindex='0'], [contenteditable='true']", box).filter((el) => el.offsetParent !== null && !el.disabled);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  // A short message at the bottom of the screen.
  let toastT;
  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 3200);
  }

  HT.dom = { $, $$, esc, plural, trapTab, toast };
})();
