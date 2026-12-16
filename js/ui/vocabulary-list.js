/* My Lexicon: the table of words, with search, filters, columns, strength, last review and notes. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, $$, esc } = HT.dom, { calDay, fmtDay } = HT.dates, { settings, entries, progress, events, notes, nav } = HT;
  const { get: P, isDue, strength, classOf } = progress, { levelOf, levelName, topicName } = entries, { speakBtn } = HT.audio;
  const { stripAll } = window.Tones, SRS = window.SRS;
  const MAX_BOX = SRS.CONFIG.intervals.length - 1; // dots shown (0–7)
  let browseLevel = "All";
  const BROWSE_COLS = ["Listen", "Vietnamese", "English", "Topic", "Strength", "Last review", "Notes", "Added"]; // hidden columns are saved by position, so new ones go last

  // ---------- days since last review ----------
  // Counted in calendar days (local time), so a word reviewed late last night shows "1 day" this morning.
  // Dev tool: open the app with ?dev in the URL to get buttons that push the counter forward.
  const DEV = /[?&]dev\b/.test(location.search);
  const DEV_KEY = "hoc-tu-dev-offset";
  let devOffset = 0;
  if (DEV) { try { devOffset = Math.max(0, parseInt(localStorage.getItem(DEV_KEY), 10) || 0); } catch (e) { /* ignore */ } }
  function daysSince(w) {
    const p = P(w.id);
    if (!p || !p.last) return null;                     // never reviewed
    return calDay(Date.now()) - calDay(p.last) + devOffset;
  }
  function ageCell(w) {
    const d = daysSince(w);
    if (d === null) return `<td class="age muted small" title="Not reviewed yet">—</td>`;
    const cls = d <= 2 ? "age-ok" : d <= 5 ? "age-warn" : "age-old";
    const label = d === 0 ? "today" : `${d} day${d === 1 ? "" : "s"}`;
    return `<td class="age ${cls}" data-days="${d}">${label}</td>`;
  }
  function renderDev() {
    const el = $("#dev-panel");
    if (!DEV) return;
    el.classList.remove("hidden");
    el.innerHTML = `<b class="small">Dev: day counter +${devOffset}</b>
      <button class="chip" data-dev="1">+1 day</button><button class="chip" data-dev="3">+3 days</button>
      <button class="chip" data-dev="7">+7 days</button><button class="chip" data-dev="0">Reset</button>`;
  }
  function setDevOffset(n) {
    devOffset = Math.max(0, n);
    try { localStorage.setItem(DEV_KEY, String(devOffset)); } catch (e) { /* ignore */ }
    renderDev(); drawTable();
  }
  $("#dev-panel").addEventListener("click", (e) => {
    const b = e.target.closest("[data-dev]"); if (!b) return;
    const n = +b.dataset.dev;
    setDevOffset(n === 0 ? 0 : devOffset + n);
  });

  // ---------- range filters (Strength, Last review) ----------
  // Typed as "3" (exactly 3), "1-2" (1 to 2) or "6+" (6 or more). Strength counts the dots shown (0–7, new = 0),
  // or, with Settings → Word strength = raw score, the days of stability (new words have no value).
  const rawStrength = () => settings.get("strengthView") === "raw";
  const COL_FILTERS = {
    4: { get label() { return rawStrength() ? "days stable" : "dots"; }, get hint() { return rawStrength() ? "e.g. 7-30" : "e.g. 3-4"; },
      value: (w) => (rawStrength() ? (P(w.id) ? P(w.id).s : null) : Math.max(0, strength(w))) },
    5: { label: "days", hint: "e.g. 1-2", value: (w) => daysSince(w) }, // never-reviewed words have no value
  };
  const colFilter = {}; // column index -> { open, text }
  function parseRange(text) {
    const t = text.replace(/\s+/g, "");
    if (!t) return null;                                   // empty: no filter
    let m;
    if ((m = t.match(/^(\d+)$/))) return [+m[1], +m[1]];
    if ((m = t.match(/^(\d+)[-–](\d+)$/))) return [Math.min(+m[1], +m[2]), Math.max(+m[1], +m[2])];
    if ((m = t.match(/^(\d+)\+$/))) return [+m[1], Infinity];
    return false;                                          // not understood
  }
  function activeFilters() {
    return Object.keys(colFilter).map((i) => [COL_FILTERS[i], parseRange(colFilter[i].text)]).filter(([, r]) => r);
  }

  function renderCols() {
    const hidden = settings.get("hiddenCols") || [];
    $("#browse-cols").innerHTML = `<span class="muted small">Columns:</span>` + BROWSE_COLS.map((c, i) => {
      const chip = `<button class="chip ${hidden.includes(i) ? "" : "on"}" data-col="${i}" aria-pressed="${!hidden.includes(i)}">${esc(c)}</button>`;
      const f = COL_FILTERS[i];
      if (!f) return chip;
      const st = colFilter[i] || { open: false, text: "" };
      const bad = parseRange(st.text) === false;
      // The chip and its "+" share one pill, so it's clear which column the filter belongs to.
      return `<span class="col-group ${st.open ? "open" : ""}" data-fgroup="${i}"><span class="col-pill ${hidden.includes(i) ? "" : "on"}">${chip}`
        + `<button class="col-plus" data-fcol="${i}" aria-expanded="${st.open}" title="${st.open ? "Clear filter" : "Filter " + esc(c)}" aria-label="Filter ${esc(c)}">+</button></span>`
        + `<span class="col-filter"><input type="text" inputmode="numeric" data-fin="${i}" class="${bad ? "bad" : ""}" maxlength="9" `
        + `placeholder="${f.hint}" value="${esc(st.text)}" aria-label="${esc(c)} range in ${f.label}" ${st.open ? "" : 'tabindex="-1"'} /><em>${f.label}</em></span></span>`;
    }).join("");
    const t = $("#browse-table");
    BROWSE_COLS.forEach((_, i) => t.classList.toggle("hide-c" + (i + 1), hidden.includes(i)));
  }
  function toggleFilter(i, open) {
    const st = colFilter[i] = colFilter[i] || { open: false, text: "" };
    st.open = open;
    if (!open) st.text = "";                               // closing the bubble clears its filter
    const g = $(`[data-fgroup="${i}"]`), inp = $("input", g), plus = $(".col-plus", g);
    g.classList.toggle("open", open);
    plus.setAttribute("aria-expanded", open);
    plus.title = open ? "Clear filter" : "Filter " + BROWSE_COLS[i];
    inp.tabIndex = open ? 0 : -1;
    if (open) setTimeout(() => inp.focus(), 180); else { inp.value = ""; inp.classList.remove("bad"); }
    drawTable();
  }
  $("#browse-cols").addEventListener("click", (e) => {
    const plus = e.target.closest("[data-fcol]");
    if (plus) { const i = +plus.dataset.fcol; return toggleFilter(i, !(colFilter[i] && colFilter[i].open)); }
    const b = e.target.closest("[data-col]"); if (!b) return;
    const i = +b.dataset.col, hidden = settings.get("hiddenCols") || [];
    settings.set({ hiddenCols: hidden.includes(i) ? hidden.filter((x) => x !== i) : [...hidden, i] });
    renderCols();
  });
  $("#browse-cols").addEventListener("input", (e) => {
    const inp = e.target.closest("[data-fin]"); if (!inp) return;
    colFilter[+inp.dataset.fin].text = inp.value;
    inp.classList.toggle("bad", parseRange(inp.value) === false);
    drawTable();
  });
  $("#browse-cols").addEventListener("keydown", (e) => {
    const inp = e.target.closest("[data-fin]");
    if (inp && e.key === "Escape") { toggleFilter(+inp.dataset.fin, false); $(`[data-fcol="${inp.dataset.fin}"]`).focus(); }
  });
  let added = { range: "any" }; // like the other filters here, not remembered; the home page keeps its own
  const showAdded = HT.addedFilter.mount($("#browse-added"), { get: () => added, set: (f) => { added = f; drawTable(); } });
  function renderBrowse() {
    renderCols();
    showAdded();
    renderDev();
    $("#browse-filters").innerHTML = [{ id: "All", name: "All" }, ...entries.levels()].map((l) => `<button class="chip ${l.id === browseLevel ? "on" : ""}" data-bl="${esc(l.id)}">${esc(l.name)}</button>`).join("")
      + `<button class="chip" data-bl="__due">Due now</button><button class="chip" data-bl="__weak">Struggling</button>`;
    drawTable();
  }
  function drawTable() {
    const q = stripAll($("#search").value.trim().toLowerCase());
    let rows = entries.all().filter((w) => browseLevel === "All" || levelOf(w) === browseLevel
      || (browseLevel === "__due" && isDue(w)) || (browseLevel === "__weak" && P(w.id) && P(w.id).wrong > P(w.id).right / 2));
    if (q) rows = rows.filter((w) => stripAll(w.vi.toLowerCase()).includes(q) || w.en.toLowerCase().includes(q) || topicName(w).toLowerCase().includes(q));
    const filters = activeFilters();
    filters.forEach(([f, [lo, hi]]) => { rows = rows.filter((w) => { const v = f.value(w); return v !== null && v >= lo && v <= hi; }); });
    const when = HT.addedFilter.describe(added);
    rows = rows.filter((w) => entries.addedIn(w, added));
    $("#browse-count").textContent = `${rows.length} word${rows.length === 1 ? "" : "s"}${filters.length ? " (filtered)" : ""}${when ? " · " + when : ""}`;
    const shown = rows.slice(0, 600);
    $("#browse-table tbody").innerHTML = shown.map((w) => {
      return `<tr><td>${speakBtn(w.vi)}</td><td class="vi">${esc(w.vi)}</td><td>${esc(w.en)}</td><td class="muted small">${esc(levelName(w))} · ${esc(topicName(w))}</td>
        <td>${strengthCell(w)}</td>${ageCell(w)}${noteCell(w)}<td class="muted small">${entries.addedOn(w) ? fmtDay(entries.addedOn(w)) : "Starter deck"}</td></tr>`;
    }).join("") + (rows.length > shown.length ? `<tr><td colspan="8" class="muted small">Showing first 600 — search to narrow down.</td></tr>` : "");
  }
  $("#browse-filters").addEventListener("click", (e) => {
    const b = e.target.closest("[data-bl]"); if (!b) return;
    browseLevel = b.dataset.bl;
    $$("#browse-filters .chip").forEach((c) => c.classList.toggle("on", c === b));
    drawTable();
  });
  $("#search").addEventListener("input", drawTable);

  const PENCIL = `<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.21a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>`;
  function noteCell(w) {
    const n = notes.text(entries.pageOf(w));              // one note per word, shown on each of its meanings
    const mark = n ? `<span class="note-mark has" title="${esc(n.length > 120 ? n.slice(0, 120) + "…" : n)}">Note</span>`
      : `<span class="note-mark" title="No note yet">—</span>`;
    return `<td class="note-cell">${mark}<button class="note-edit" data-note="${esc(w.id)}" title="${n ? "Edit note" : "Add a note"}" aria-label="${n ? "Edit" : "Add"} note for ${esc(w.vi)}">${PENCIL}</button></td>`;
  }
  let noteRow = null;                                     // the row whose note was opened last
  $("#browse-table").addEventListener("click", (e) => {
    const b = e.target.closest("[data-note]"); if (!b) return;
    const w = entries.byId(b.dataset.note); if (!w) return;
    noteRow = w.id;
    HT.noteWindow.open({ id: entries.pageOf(w), title: w.vi, subtitle: entries.meaningsOf(w).map((m) => m.en).join(" · ") }, b);
  });
  events.on("note:saved", () => {
    drawTable();                                          // refresh the Notes indicator
    const btn = $(`.note-edit[data-note="${noteRow}"]`); if (btn) btn.focus();
  });
  // Strength column: 7 dots, or the raw score (stability in days) when Settings → Word strength = raw.
  function strengthCell(w) {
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
  // My Lexicon tooltip: "Confident · stable ~12 days · 94% recall now"
  const CLASS_NAME = { new: "New", unconfident: "Unconfident", confident: "Confident", mastered: "Mastered" };
  function strengthTip(w) {
    const p = P(w.id);
    if (!p) return "New — not practised yet";
    const s = p.s, days = s < 1 ? `${Math.max(1, Math.round(s * 24))} hours` : `${Math.round(s)} day${Math.round(s) === 1 ? "" : "s"}`;
    return `${CLASS_NAME[classOf(w)]} · stable ~${days} · ${Math.round(SRS.recallNow(p) * 100)}% recall now`;
  }
  nav.page("browse", renderBrowse);
  // Settings → Word strength changed: the Strength filter means something else now, so clear it.
  function strengthViewChanged() { delete colFilter[4]; nav.refresh("browse"); }

  HT.vocabulary = { strengthViewChanged, daysSince, setDevOffset: (n) => DEV ? setDevOffset(n) : "open the app with ?dev first" };
})();
