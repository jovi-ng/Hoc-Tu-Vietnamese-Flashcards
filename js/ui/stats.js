/* Progress page: totals, bars per level, and the last 14 days. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, esc } = HT.dom, { dayKey } = HT.dates, { entries, progress, nav } = HT;
  const { get: P, isNew, isDue, classOf, streak } = progress;
  function renderStats() {
    const seen = entries.all().filter((w) => !isNew(w));
    const mastered = seen.filter((w) => classOf(w) === "mastered");
    const right = seen.reduce((a, w) => a + P(w.id).right, 0), tot = seen.reduce((a, w) => a + P(w.id).seen, 0);
    const tiles = [
      [entries.all().length, "words in deck"], [seen.length, "words seen"], [mastered.length, "mastered"],
      [tot ? Math.round((right / tot) * 100) + "%" : "–", "overall accuracy"], [streak() + " 🔥", "day streak"], [entries.all().filter(isDue).length, "due now"],
    ];
    $("#stat-tiles").innerHTML = tiles.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join("");
    $("#level-bars").innerHTML = entries.levelChoices().map((l) => {
      const ws = entries.inLevel(l.id);
      const n = { new: 0, unconfident: 0, confident: 0, mastered: 0 };
      ws.forEach((w) => n[classOf(w)]++);
      const pc = (x) => (x / ws.length) * 100;
      return `<div class="lbar"><div class="lbar-label"><b>${esc(l.name)}</b><span class="muted small">${n.mastered} mastered · ${n.confident} confident · ${n.unconfident} unconfident · ${n.new} new</span></div>
        <div class="stack"><i class="m" style="width:${pc(n.mastered)}%"></i><i class="c" style="width:${pc(n.confident)}%"></i><i class="l" style="width:${pc(n.unconfident)}%"></i></div></div>`;
    }).join("") + `<div class="legend"><span><i class="m"></i>mastered (stable 30+ days)</span><span><i class="c"></i>confident (7+ days)</span><span><i class="l"></i>unconfident</span><span><i></i>new</span></div>`;
    const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (13 - i)); return d; });
    const vals = days.map((d) => progress.reviewsOn(dayKey(d)));
    const max = Math.max(10, ...vals);
    HT.backupPanel.renderDataStatus();
    $("#history").innerHTML = days.map((d, i) => `<div class="col" title="${d.toDateString()}: ${vals[i]} reviews">
      <span class="v">${vals[i] || ""}</span><i style="height:${(vals[i] / max) * 100}%"></i>
      <span class="d">${d.toLocaleDateString("en-AU", { weekday: "narrow" })}</span></div>`).join("");
  }
  nav.page("stats", renderStats);
})();
