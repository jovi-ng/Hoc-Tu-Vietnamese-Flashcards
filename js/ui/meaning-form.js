/* The small window for adding or editing one meaning. Opened from the entry window (ui/word-details.js). */
(function () {
  "use strict";
  const HT = window.HocTu, { $, esc, trapTab, toast } = HT.dom, { entries, edits, state } = HT;
  const overlay = $("#meaning-overlay");
  let word = null, adding = false, before = "", done = null, sure = false;

  const read = () => ({ gloss: $("#mf-gloss").value.split("\n"), explain: $("#mf-explain").value, level: $("#mf-level").value, topic: $("#mf-topic").value });
  const dirty = () => JSON.stringify(read()) !== before;
  const options = (list, none, chosen) => [{ id: "", name: none }, ...list].map((t) => `<option value="${esc(t.id)}" ${t.id === (chosen || "") ? "selected" : ""}>${esc(t.name)}</option>`).join("");
  const say = (text) => { $("#mf-status").textContent = text; };

  // w: the meaning to edit, or with add, any meaning of the word that gets a new one.
  // after(id) runs once it's closed: id is the meaning to return to, or null if it's gone or nothing was added.
  function open(w, { add = false, after } = {}) {
    if (state.usingOld) return toast("Meanings can't be changed until your data has moved to the new storage.");
    word = w; adding = add; done = after; sure = false;
    const v = add ? { gloss: [], explain: "", level: null, topic: null } : edits.values(w);
    $("#mf-title").textContent = add ? `Add a meaning to ${w.vi}` : `Edit this meaning of ${w.vi}`;
    $("#mf-gloss").value = v.gloss.join("\n");
    $("#mf-explain").value = v.explain;
    $("#mf-level").innerHTML = options(entries.levels(), "Undetermined", v.level);
    $("#mf-topic").innerHTML = options(entries.topics(), "No topic", v.topic);
    const undo = $("#mf-undo"), own = !add && edits.isOwn(w);
    undo.classList.toggle("hidden", add || !(own || edits.isChanged(w)));
    undo.textContent = own ? "Remove meaning" : "Reset to starter deck";
    $("#mf-save").textContent = add ? "Add meaning" : "Save";
    say("");
    before = JSON.stringify(read());
    overlay.classList.remove("hidden");
    $("#mf-gloss").focus();
  }
  function close(id) {
    overlay.classList.add("hidden");
    word = null;
    if (done) done(id);
  }
  const cancel = () => close(adding ? null : word.id);
  async function report(saving, text) {
    toast((await saving) ? text : "Couldn't save the change. Export a backup from the Progress page before closing.");
  }
  function save() {
    const v = read(), c = edits.clean(v);
    if (!c.gloss.length && !c.explain) { say("Write a translation or an explanation first."); return $("#mf-gloss").focus(); }
    if (adding) { const r = edits.add(word, v); close(r.id); return report(r.saving, "Đã lưu! Meaning added."); }
    if (!dirty()) return cancel();
    const saving = edits.edit(word, v);
    close(word.id);
    report(saving, "Đã lưu! Meaning saved.");
  }
  // Removing or resetting takes a second press on the same button.
  function undo() {
    const own = edits.isOwn(word);
    if (!sure) {
      sure = true;
      $("#mf-undo").textContent = own ? "Yes, remove it" : "Yes, reset it";
      return say(own ? "This meaning will leave your lexicon and the games." : "Your changes to this meaning will be lost.");
    }
    const saving = own ? edits.remove(word) : edits.reset(word);
    close(own ? null : word.id);
    report(saving, own ? "Meaning removed." : "Back to the starter deck's version.");
  }
  $("#mf-save").onclick = save;
  $("#mf-cancel").onclick = cancel;
  $("#mf-undo").onclick = undo;
  overlay.addEventListener("input", () => say(""));
  overlay.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Escape") { e.preventDefault(); if (dirty()) say("You have unsaved changes. Press Save or Cancel."); else cancel(); }
    else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
    else if (e.key === "Enter" && e.target.id === "mf-explain") e.preventDefault(); // one line
    else if (e.key === "Tab") trapTab(e, overlay);
  });

  HT.meaningForm = { open };
})();
