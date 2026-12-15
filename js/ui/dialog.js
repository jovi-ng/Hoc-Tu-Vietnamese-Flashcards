/* A small question window: ask(title, html, buttons) resolves with the chosen button's value, or null. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, esc, trapTab } = HT.dom;
  let dlgResolve = null, dlgOpener = null;
  function ask(title, html, buttons) {
    dlgOpener = document.activeElement;
    $("#dlg-title").textContent = title;
    $("#dlg-body").innerHTML = html;
    $("#dlg-buttons").innerHTML = buttons.map((b, i) => `<button class="${b.cls}" data-dlg="${i}">${esc(b.label)}</button>`).join("");
    $("#dlg-overlay").classList.remove("hidden");
    document.body.classList.add("modal-open");
    setTimeout(() => $("#dlg-buttons button").focus(), 30);
    return new Promise((res) => { dlgResolve = (i) => res(i === null ? null : buttons[i].value); });
  }
  function closeDlg(i) {
    $("#dlg-overlay").classList.add("hidden");
    document.body.classList.remove("modal-open");
    const r = dlgResolve; dlgResolve = null;
    if (dlgOpener && document.contains(dlgOpener)) dlgOpener.focus();
    if (r) r(i);
  }
  $("#dlg-buttons").addEventListener("click", (e) => { const b = e.target.closest("[data-dlg]"); if (b) closeDlg(+b.dataset.dlg); });
  $("#dlg-overlay").addEventListener("mousedown", (e) => { if (e.target === e.currentTarget) closeDlg(null); });
  $("#dlg-overlay").addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); closeDlg(null); }
    if (e.key === "Tab") trapTab(e, $("#dlg-overlay .dlg"));
  });

  HT.dialog = { ask };
})();
