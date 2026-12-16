/* The entry window. It has three views (data-view on the overlay):
     entry   the meanings, then buttons for the page (your note) and the relations
     page    the same, with the note below it, to read
     edit    only the editor, filling most of the screen; reached after "Would you like to edit this note?"
   It opens a target { id, title, details, subtitle }, so it doesn't need to know what a word is. details is ready-made HTML
   (<li> cells); without it there's nothing to show first, so the page opens straight away.
   Emits "note:saved" with the id once a note is saved, and "note:closed" when the window closes. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, trapTab, toast } = HT.dom, { events, notes } = HT, ed = HT.editor;
  const overlay = $("#note-overlay"), win = $(".note-window"), ask = $("#note-ask"), confirm = $("#note-confirm");
  let target = null, opener = null; // what the open note belongs to, and the button to return to
  let leaveTo = "page";             // where to go after "Save your changes?": back to the page, or close
  const view = () => overlay.dataset.view;
  const noteDirty = () => target && view() === "edit" && ed.value !== notes.text(target.id);

  // ---------- reading ----------
  function openNote(t, from) {
    opener = from;
    fill(t);
    win.classList.toggle("no-details", !t.details);
    overlay.classList.remove("hidden");
    document.body.classList.add("modal-open");
    show(t.details ? "entry" : "page");
    win.scrollTop = 0;
  }
  function fill(t) {
    target = t;
    $("#note-title").textContent = t.title;
    $("#note-subtitle").textContent = t.subtitle || "";
    $("#note-meanings").innerHTML = t.details || "";
  }
  // The same target with new details: only the top changes, so the view, an open editor and the scroll position stay.
  function update(t) { if (target && target.id === t.id) fill(t); }
  function show(v) {
    const text = notes.text(target.id), first = text.split("\n").map((l) => l.replace(/^[\s#>*+-]+|[*=]{2}/g, "").trim()).find(Boolean);
    overlay.dataset.view = v;
    closeSmall();
    $("#note-kind").textContent = v === "edit" ? "Editing note" : target.details ? "Entry" : "Page";
    $("#note-peek").textContent = first || `Write your notes about ${target.title}`;
    $("#note-page").setAttribute("aria-expanded", v === "page");
    if (v === "edit") return;
    $("#note-read-text").innerHTML = text ? HT.markdown.toHtml(text) : `<p class="muted">No note yet.</p>`;
    $("#note-edit").textContent = text ? "Edit note" : "Write a note";
    if (v === "entry") return $("#note-page").focus();
    $("#note-edit").focus({ preventScroll: true });
    // With many meanings the note starts below what's visible: bring it up, under the word.
    const box = win.getBoundingClientRect(), top = $("#note-read").getBoundingClientRect().top;
    if (top > box.bottom - 180) win.scrollTop += top - box.top - $(".note-head").offsetHeight - 8;
  }
  function closeNote() {
    overlay.classList.add("hidden");
    closeSmall();
    document.body.classList.remove("modal-open");
    target = null;
    if (opener && document.contains(opener)) opener.focus(); else if (overlay.contains(document.activeElement)) document.activeElement.blur();
    events.emit("note:closed");
  }
  // Page shows the note, or hides it again. With no note there's nothing to read, so it goes straight to the question.
  $("#note-page").onclick = () => { if (view() === "page") show("entry"); else if (notes.text(target.id)) show("page"); else askToEdit(); };
  $("#note-relations").onclick = () => toast("Relations are coming soon."); // stage 4: a graph of the words linked through notes

  // ---------- the two small windows on top ----------
  function openSmall(box, button) { box.classList.remove("hidden"); overlay.classList.add("confirming"); $(button).focus(); }
  function closeSmall() { [ask, confirm].forEach((b) => b.classList.add("hidden")); overlay.classList.remove("confirming"); }
  const smallOpen = () => [ask, confirm].find((b) => !b.classList.contains("hidden"));

  function askToEdit() {
    const has = !!notes.text(target.id);
    $("#note-ask-title").textContent = has ? "Would you like to edit this note?" : "Would you like to write a note?";
    $("#note-ask-text").textContent = has ? `Your note for ${target.title} opens in the editor. Nothing changes until you save.` : `${target.title} doesn't have one yet.`;
    $("#ask-edit").textContent = has ? "Edit note" : "Write note";
    openSmall(ask, "#ask-edit");
  }
  $("#note-edit").onclick = askToEdit;
  $("#note-read-text").onclick = () => { if (window.getSelection().isCollapsed) askToEdit(); }; // selecting text to copy isn't a click
  $("#ask-edit").onclick = edit;
  $("#ask-no").onclick = () => { closeSmall(); $(view() === "page" ? "#note-edit" : "#note-page").focus(); };

  // ---------- editing ----------
  function edit() {
    ed.value = notes.text(target.id);
    $("#note-status").textContent = "";
    show("edit");
    ed.focus();
    const n = ed.value.length; ed.setSelectionRange(n, n);
  }
  function leave(to) {
    if (to === "close") closeNote(); else show(target.details && !notes.text(target.id) ? "entry" : "page");
  }
  async function saveNote(to) {
    const id = target.id, text = ed.value.trim(), had = !!notes.text(id);
    const saving = notes.set(id, text);
    events.emit("note:saved", id);                        // My Lexicon refreshes its Notes column
    leave(to);
    if (!(await saving)) return toast("Couldn't save your note. Export a backup from the Progress page before closing.");
    toast(text ? "Đã lưu! Note saved." : had ? "Note removed." : "Nothing to save.");
  }
  // Leaving the editor: ask first if there are unsaved changes.
  function requestLeave(to) {
    if (!noteDirty()) return leave(to);
    leaveTo = to;
    openSmall(confirm, "#confirm-save");
  }
  const keepEditing = () => { closeSmall(); ed.focus(); };
  ed.root.addEventListener("notechange", () => {
    $("#note-status").textContent = noteDirty() ? "Unsaved changes" : "";
  });
  overlay.addEventListener("mousedown", (e) => {
    if (e.target === overlay && !smallOpen()) requestLeave("close"); // only clicks on the dark backdrop itself
  });
  $("#note-close").onclick = () => requestLeave("close");
  $("#note-cancel").onclick = () => requestLeave("page");
  $("#note-save").onclick = () => saveNote("page");
  $("#confirm-save").onclick = () => saveNote(leaveTo);
  $("#confirm-discard").onclick = () => leave(leaveTo);
  $("#confirm-back").onclick = keepEditing;
  overlay.addEventListener("keydown", (e) => {
    const small = smallOpen(), mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (e.key === "Escape") {
      e.preventDefault();
      if (small) $(small === ask ? "#ask-no" : "#confirm-back").click(); else requestLeave(view() === "edit" ? "page" : "close");
      return;
    }
    if (small) { if (e.key === "Tab") trapTab(e, small); return; }
    if (mod && e.key === "Enter") { e.preventDefault(); if (view() === "edit") saveNote("page"); return; }
    if (e.target === ed.root && !e.altKey && !e.isComposing) {
      if (mod && k === "z") { e.preventDefault(); return e.shiftKey ? ed.redo() : ed.undo(); }
      if (mod && k === "y") { e.preventDefault(); return ed.redo(); }
      if (mod && k === "b" && !e.shiftKey) { e.preventDefault(); return ed.wrapSelection("**"); }
      if (mod && k === "i" && !e.shiftKey) { e.preventDefault(); return ed.wrapSelection("*"); }
      if (mod && k === "h" && e.shiftKey) { e.preventDefault(); return ed.wrapSelection("=="); }
      if (mod && k === "u") { e.preventDefault(); return; }          // no underline in Markdown
      if (e.key === "Enter" && !mod) { e.preventDefault(); if (e.shiftKey || !ed.continueList(ed)) ed.insert("\n"); return; }
      if (e.key === "Tab" && !mod && ed.indentList(ed, e.shiftKey)) { e.preventDefault(); return; }
    }
    if (e.key === "Tab") trapTab(e, win);
  });
  HT.noteWindow = { open: openNote, update };
})();
