/* The Added menu: practise or show words by the day they were added. Used on the home page and in My Lexicon.
   What matches is decided by entries.addedIn(), never here. */
(function () {
  "use strict";
  const HT = window.HocTu, { $ } = HT.dom, { fmtDay } = HT.dates, { entries } = HT;
  const CHOICES = [["any", "Any time"], ["today", "Today"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["dates", "Choose dates…"]];

  // Build the menu inside box. get() returns the filter, set(filter) keeps a new one. Returns a function that shows the current filter:
  // call it whenever the page is drawn (not while files load, because saved data isn't there yet).
  function mount(box, { get, set }) {
    box.classList.add("added-filter");
    box.innerHTML = `<label>Added <select>${CHOICES.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></label>
      <span class="added-dates"><label>From <input type="date" data-day="from" /></label><label>To <input type="date" data-day="to" title="Leave empty for just one day" /></label></span>`;
    const menu = $("select", box), dates = $(".added-dates", box), days = [...box.querySelectorAll("[data-day]")];
    function show() {
      const f = get() || {};
      menu.value = CHOICES.some(([v]) => v === f.range) ? f.range : "any";
      dates.classList.toggle("on", menu.value === "dates");
      box.classList.toggle("wide", menu.value === "dates");
      days.forEach((d) => { const v = f[d.dataset.day] || ""; if (d.value !== v) d.value = v; });
    }
    box.addEventListener("change", () => {
      set({ range: menu.value, from: days[0].value, to: days[1].value });
      show();
    });
    return show;
  }
  // "added in the last 7 days", or "" when the filter is off
  function describe(filter) {
    const r = entries.addedRange(filter);
    if (!r) return "";
    if (filter.range === "today") return "added today";
    if (filter.range !== "dates") return `added in the last ${filter.range} days`;
    const [from, to] = r;
    return from === to ? `added on ${fmtDay(from)}` : !from ? `added up to ${fmtDay(to)}` : `added ${fmtDay(from)} to ${fmtDay(to)}`;
  }

  HT.addedFilter = { mount, describe };
})();
