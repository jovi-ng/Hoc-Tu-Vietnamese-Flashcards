/* The note window: opens a note, saves it, and asks before losing changes.
   It opens a target { id, title, subtitle }, so it doesn't need to know what a word is.
   Emits "note:saved" with the id once a note is saved and the window has closed. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, trapTab, toast } = HT.dom, { events, notes } = HT, ed = HT.editor;
  let target = null, opener = null; // what the open note belongs to, and the button to return to
  const noteDirty = () => target && ed.value !== notes.text(target.id);
  function openNote(t, from) {
    target = t; opener = from;
    $("#note-title").textContent = t.title;
    $("#note-en").textContent = t.subtitle;
    $("#note-confirm").classList.add("hidden");
    $("#note-overlay").classList.remove("hidden");
    document.body.classList.add("modal-open");
    ed.value = notes.text(t.id);
    $("#note-status").textContent = notes.text(t.id) ? "" : "No note yet";
    setTimeout(() => { ed.focus(); const n = ed.value.length; ed.setSelectionRange(n, n); }, 30);
  }
  function closeNote() {
    $("#note-overlay").classList.add("hidden");
    $("#note-overlay").classList.remove("confirming");
    $("#note-confirm").classList.add("hidden");
    document.body.classList.remove("modal-open");
    target = null;
    if (opener && document.contains(opener)) opener.focus();
  }
  async function saveNote() {
    const id = target.id, text = ed.value.trim(), had = !!notes.text(id);
    const saving = notes.set(id, text);
    closeNote();
    events.emit("note:saved", id);                        // My Lexicon refreshes its Notes column
    if (!(await saving)) return toast("Couldn't save your note. Export a backup from the Progress page before closing.");
    toast(text ? "Đã lưu! Note saved." : had ? "Note removed." : "Nothing to save.");
  }
  // Leaving edit mode by the overlay, ×, Cancel or Esc: ask first if there are unsaved changes.
  function requestClose() {
    if (!noteDirty()) return closeNote();
    $("#note-confirm").classList.remove("hidden");
    $("#note-overlay").classList.add("confirming");
    $("#confirm-save").focus();
  }
  ed.root.addEventListener("notechange", () => {
    $("#note-status").textContent = noteDirty() ? "Unsaved changes" : "";
  });
  $("#note-overlay").addEventListener("mousedown", (e) => {
    if (e.target !== e.currentTarget) return;           // only clicks on the dark backdrop itself
    if (!$("#note-confirm").classList.contains("hidden")) return;
    requestClose();
  });
  $("#note-close").onclick = requestClose;
  $("#note-cancel").onclick = requestClose;
  $("#note-save").onclick = saveNote;
  $("#confirm-save").onclick = saveNote;
  $("#confirm-discard").onclick = closeNote;
  $("#confirm-back").onclick = () => { $("#note-confirm").classList.add("hidden"); $("#note-overlay").classList.remove("confirming"); ed.focus(); };
  $("#note-overlay").addEventListener("keydown", (e) => {
    const confirming = !$("#note-confirm").classList.contains("hidden");
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (e.key === "Escape") { e.preventDefault(); if (confirming) $("#confirm-back").click(); else requestClose(); return; }
    if (confirming) { if (e.key === "Tab") trapTab(e, $("#note-confirm")); return; }
    if (mod && e.key === "Enter") { e.preventDefault(); saveNote(); return; }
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
    if (e.key === "Tab") trapTab(e, $(".note-window"));
  });
  HT.noteWindow = { open: openNote };
})();
