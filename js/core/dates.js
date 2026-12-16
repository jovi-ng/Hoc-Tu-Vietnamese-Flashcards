/* Dates and days, always in local time. */
(function () {
  "use strict";
  const HT = window.HocTu;
  const DAY = 86400000;
  const two = (n) => String(n).padStart(2, "0");
  const dayKey = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; // yyyy-mm-dd
  const today = () => dayKey(new Date());
  const dayBack = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return dayKey(d); }; // the day n days ago
  // "2026-12-16" → "16 Dec 2026". new Date("2026-12-16") would read it as UTC and could be a day out.
  const fmtDay = (key) => { const [y, m, d] = key.split("-"); return new Date(+y, m - 1, +d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }); };
  const calDay = (t) => { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
  const fmtDate = (t) => new Date(t).toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const daysAgo = (t) => { const d = calDay(Date.now()) - calDay(t); return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };

  HT.dates = { DAY, dayKey, today, dayBack, fmtDay, calDay, fmtDate, daysAgo };
})();
