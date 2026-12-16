/* Match pairs: match six Vietnamese words with their meanings against the clock. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, esc } = HT.dom, play = HT.session;
  const { takeRound } = HT.questions, { speak } = HT.audio, { shuffle } = window.Tones;
  function matchRound() {
    const s = play.current;
    if (!s) return;
    if (!s.queue.length) return play.end(true);
    const round = takeRound(s.queue, 6); // [{ w, vi, en }], with no two that could be swapped
    if (round.length < 2) { s.queue = []; return play.end(true); }
    s.round = round; s.matched = 0; s.pick = null; s.errors = new Set();
    s.roundStart = s.shownAt = Date.now();
    const left = shuffle(round.slice()), right = shuffle(round.slice());
    $("#stage").innerHTML = `
      <div class="match-head"><span class="muted">Match each pair</span><span class="timer" id="timer">0.0s</span></div>
      <div class="match">
        <div class="col">${left.map((t) => `<button class="tile vi" data-id="${t.w.id}" data-side="vi">${esc(t.vi)}</button>`).join("")}</div>
        <div class="col">${right.map((t) => `<button class="tile" data-id="${t.w.id}" data-side="en">${esc(t.en.text)}${t.en.explain ? ` <small class="explain">(${esc(t.en.explain)})</small>` : ""}</button>`).join("")}</div>
      </div>`;
    play.updateTop();
    if (s.timer) clearInterval(s.timer);
    s.timer = setInterval(() => { const t = $("#timer"); if (t) t.textContent = ((Date.now() - s.roundStart) / 1000).toFixed(1) + "s"; }, 100);
    $(".match").onclick = (e) => { const b = e.target.closest(".tile"); if (b && !b.disabled) pickTile(b); };
    $("#key-hint").textContent = "Click a Vietnamese word, then its English meaning";
  }
  function pickTile(b) {
    const s = play.current;
    if (play.tooSoon()) return;
    const wordOf = (tile) => s.round.find((t) => t.w.id === tile.dataset.id).w;
    if (b.dataset.side === "vi") speak(wordOf(b).vi);
    if (!s.pick) { s.pick = b; b.classList.add("sel"); return; }
    if (s.pick === b) { b.classList.remove("sel"); s.pick = null; return; }
    if (s.pick.dataset.side === b.dataset.side) { s.pick.classList.remove("sel"); s.pick = b; b.classList.add("sel"); return; }
    const a = s.pick; s.pick = null; a.classList.remove("sel");
    const w = wordOf(a);
    if (a.dataset.id === b.dataset.id) {
      [a, b].forEach((x) => { x.classList.add("done"); x.disabled = true; });
      const left = s.round.length - s.matched;     // pairs still open, this one included: the last pair is a free pick
      s.matched++; s.i++;
      play.record(w, { c: s.errors.has(w.id) ? 0 : 1, options: left }); play.updateTop();
      if (s.matched === s.round.length) setTimeout(matchRound, 600);
    } else {
      [a, b].forEach((x) => { x.classList.add("shake"); setTimeout(() => x.classList.remove("shake"), 400); });
      s.errors.add(a.dataset.id); s.errors.add(b.dataset.id);
    }
  }

  HT.games.add("match", { name: "Match pairs", icon: "🧩", kind: "spot", format: "pairs", skill: "meaning", start: matchRound,
    blurb: "Race the clock to pair six Vietnamese words with their English meanings." });
})();
