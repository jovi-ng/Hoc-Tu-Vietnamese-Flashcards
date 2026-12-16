/* Tone hunter: same letters, different tones. Pick the right spelling. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, $$, esc } = HT.dom, play = HT.session;
  function renderTone() {
    const { w, q } = play.current;
    const opts = play.current.opts = q.options;
    $("#stage").innerHTML = `
      <div class="qcard">${play.tag(w)}${play.askHtml(q)}
        <p class="muted">Which spelling has the right tones?</p>
      </div>
      <div class="options">${opts.map((o, i) => `<button class="opt vi" data-i="${i}"><kbd>${i + 1}</kbd>${esc(o.text)}</button>`).join("")}</div>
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

  HT.games.add("tone", { name: "Tone hunter", icon: "🎵", kind: "spot", format: "tones", skill: "tone", render: renderTone, onKey: play.keyOptions(answerTone),
    noCards: "These words don't have enough tone variations — try other topics.",
    blurb: "Same letters, different tones. Find the correctly-marked spelling." });
})();
