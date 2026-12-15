/* Dates and days, always in local time. */
(function () {
  "use strict";
  const HT = window.HocTu;
  const DAY = 86400000;
  const dayKey = (d) => d.toLocaleDateString("en-CA"); // yyyy-mm-dd
  const today = () => dayKey(new Date());
  const calDay = (t) => { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
  const fmtDate = (t) => new Date(t).toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const daysAgo = (t) => { const d = calDay(Date.now()) - calDay(t); return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };

  HT.dates = { DAY, dayKey, today, calDay, fmtDate, daysAgo };
})();
