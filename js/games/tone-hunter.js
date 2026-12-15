/* Tone hunter: same letters, different tones. Pick the right spelling. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, $$, esc } = HT.dom, play = HT.session;
  const { shuffle, toneVariants } = window.Tones;
  function renderTone() {
    const { w } = play.current;
    const opts = shuffle([w.vi, ...toneVariants(w.vi, 3)]);
    play.current.opts = opts.map((v) => (v === w.vi ? w : { id: null, vi: v }));
    $("#stage").innerHTML = `
      <div class="qcard">${play.tag(w)}
        <div class="big">${esc(w.en)}</div>
        <p class="muted">Which spelling has the right tones?</p>
      </div>
      <div class="options">${opts.map((o, i) => `<button class="opt vi" data-i="${i}"><kbd>${i + 1}</kbd>${esc(o)}</button>`).join("")}</div>
      <div class="feedback" id="fb"></div>`;
    $(".options").onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) answerTone(+b.dataset.i); };
    $("#key-hint").textContent = "1–4: choose · Enter: next";
  }
  function answerTone(i) {
    const s = play.current;
    if (s.answered || play.tooSoon()) return;
    s.answered = true;
    const ok = s.opts[i].id === s.w.id;
    $$(".opt").forEach((b, j) => {
      if (s.opts[j].id === s.w.id) b.classList.add("right"); else if (j === i) b.classList.add("wrong");
      b.disabled = true;
    });
    play.record(s.w, { c: ok ? 1 : 0, options: s.opts.length, answerLang: "vi" }); s.i++; play.updateTop();
    play.feedback(ok, "", true);
  }

  HT.games.add("tone", { name: "Tone hunter", icon: "🎵", kind: "spot", skill: "tone", render: renderTone, onKey: play.keyOptions(answerTone),
    filterCards: (w) => toneVariants(w.vi, 3).length >= 3, noCards: "These words don't have enough tone variations — try other topics.",
    blurb: "Same letters, different tones. Find the correctly-marked spelling." });
})();
