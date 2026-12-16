/* Pages: the notes you write. pages[id] = { id, text, updated, title?, added?, deleted? }. Text is Obsidian-style Markdown, never HTML.
   A word's page uses the ID of its entry, so a word has only one page, whatever its meanings. The only file that changes pages. */
(function () {
  "use strict";
  const HT = window.HocTu, { state } = HT, { today } = HT.dates;
  const MAX = 20000; // characters in one page

  const all = () => state.data.pages; // for reading only
  const text = (id) => (all()[id] && all()[id].text) || "";
  const count = () => Object.keys(all()).filter((id) => all()[id].text).length;
  // An empty page is removed, but keeps a record with its time, so merging an older backup can't bring it back.
  // Returns a promise: false if the browser couldn't save it.
  function set(id, t) {
    const was = all()[id];
    if (!t && !text(id)) return Promise.resolve(true);
    const page = Object.assign({ added: today() }, was, { id, text: t, updated: Date.now() });
    if (was && !was.added) delete page.added;            // from before dates were kept: a later day would be wrong
    if (t) delete page.deleted; else page.deleted = true;
    state.touch();
    return state.put("pages", id, page);
  }

  HT.notes = { MAX, text, count, set, all };
})();
