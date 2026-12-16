/* A word's details: its strength, and its entry in the note window, with a cell for each meaning to edit and one to add another. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, esc } = HT.dom, { settings, entries, progress, meanings, edits, events } = HT, SRS = window.SRS;
  const { get: P, strength, classOf } = progress;
  const MAX_BOX = SRS.CONFIG.intervals.length - 1;        // dots shown (0–7)
  const CLASS_NAME = { new: "New", unconfident: "Unconfident", confident: "Confident", mastered: "Mastered" };
  const PENCIL = `<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.21a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>`;
  const rawStrength = () => settings.get("strengthView") === "raw";
  const recall = (p) => `${Math.round(SRS.recallNow(p) * 100)}% recall now`;

  // Tooltip: "Confident · stable ~12 days · 94% recall now"
  function strengthTip(w) {
    const p = P(w.id);
    if (!p) return "New — not practised yet";
    const s = p.s, days = s < 1 ? `${Math.max(1, Math.round(s * 24))} hours` : `${Math.round(s)} day${Math.round(s) === 1 ? "" : "s"}`;
    return `${CLASS_NAME[classOf(w)]} · stable ~${days} · ${recall(p)}`;
  }
  // 7 dots, or the raw score (stability in days) when Settings → Word strength = raw.
  function strengthHtml(w) {
    const cls = classOf(w), tip = esc(strengthTip(w));
    if (rawStrength()) {
      const p = P(w.id);
      const txt = !p ? "—" : p.s < 1 ? `${Math.max(1, Math.round(p.s * 24))} h` : `${p.s < 10 ? p.s.toFixed(1) : Math.round(p.s)} d`;
      return `<span class="raw ${cls}" title="${tip}">${txt}</span>`;
    }
    const b = strength(w);
    const dots = Array.from({ length: MAX_BOX }, (_, i) => `<i class="${i < b ? "on" : ""}"></i>`).join("");
    return `<span class="dots ${cls}" title="${tip}">${dots}</span>`;
  }

  // One cell per meaning: what it means, its glosses, its topic and its progress, with a pencil to edit it.
  function meaningCell(w, i, all) {
    const l = meanings.label(w, { full: true }), p = P(w.id), gloss = [l.text, ...l.also];
    const row = (name, html) => `<div><dt>${name}</dt><dd>${html}</dd></div>`;
    return `<li class="meaning-cell">
      <p class="eyebrow">Meaning${all.length > 1 ? " " + (i + 1) : ""}${edits.isOwn(w) ? " · added by you" : edits.isChanged(w) ? " · edited" : ""}</p>
      <button class="note-edit" data-meaning="${esc(w.id)}" title="Edit this meaning" aria-label="Edit this meaning: ${esc(l.text)}">${PENCIL}</button>
      <p class="meaning-main">${esc(l.text)}</p>
      <dl>${row("Gloss", meanings.hasGloss(w) ? esc(gloss.join(", ")) : `<span class="muted">No direct translation</span>`)}
        ${l.explain ? row("Explanation", esc(l.explain)) : ""}
        ${row("Topic", `${esc(entries.levelName(w))} · ${esc(entries.topicName(w))}`)}
        ${row("Progress", `${strengthHtml(w)} <span>${CLASS_NAME[classOf(w)]}${p ? " · " + recall(p) : ""}</span>`)}</dl>
    </li>`;
  }
  const ADD_CELL = `<li><button class="meaning-add" id="meaning-add"><span aria-hidden="true">+</span>Add a meaning</button></li>`;

  let page = null;                                        // the word whose entry is open
  function entry() {
    const ws = entries.wordsOn(page);
    return { id: page, title: ws[0].vi, subtitle: ws.map((m) => meanings.label(m, { full: true }).text).join(" · "), details: ws.map(meaningCell).join("") + ADD_CELL };
  }
  function openWord(w, from) { page = entries.pageOf(w); HT.noteWindow.open(entry(), from); }
  events.on("note:closed", () => { page = null; });
  events.on("lexicon:changed", () => { if (page && entries.wordsOn(page).length) HT.noteWindow.update(entry()); });
  // Back to the cell that was edited or added; with nothing to return to, the + button.
  const focusCell = (id) => { const b = [...$("#note-meanings").querySelectorAll("[data-meaning]")].find((x) => x.dataset.meaning === id) || $("#meaning-add"); if (b) b.focus(); };
  $("#note-meanings").addEventListener("click", (e) => {
    const b = e.target.closest("[data-meaning]");
    if (b) HT.meaningForm.open(entries.byId(b.dataset.meaning), { after: focusCell });
    else if (e.target.closest("#meaning-add")) HT.meaningForm.open(entries.wordsOn(page)[0], { add: true, after: focusCell });
  });

  HT.wordDetails = { MAX_BOX, rawStrength, strengthHtml, openWord, PENCIL };
})();
