/* Multiple choice: pick the right answer from four. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, $$, esc } = HT.dom, play = HT.session;
  function renderChoice() {
    const { w, dir, q } = play.current;
    const opts = play.current.opts = q.options;
    $("#stage").innerHTML = `
      <div class="qcard">${play.tag(w)}${play.askHtml(q)}
        <p class="muted">${dir === "vi-en" ? "What does this mean?" : "How do you say this in Vietnamese?"}</p>
      </div>
      <div class="options">${opts.map((o, i) => `<button class="opt ${dir === "en-vi" ? "vi" : ""}" data-i="${i}"><kbd>${i + 1}</kbd><span>${esc(o.text)}${o.explain ? ` <small class="explain">(${esc(o.explain)})</small>` : ""}</span></button>`).join("")}</div>
      <div class="feedback" id="fb"></div>`;
    $(".options").onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) answerChoice(+b.dataset.i); };
    $("#key-hint").textContent = "1–4: choose · Enter: next · S: listen";
  }
  function answerChoice(i) {
    const s = play.current;
    if (s.answered || play.tooSoon()) return;
    s.answered = true;
    const ok = s.opts[i].id === s.w.id;
    $$(".opt").forEach((b, j) => {
      if (s.opts[j].id === s.w.id) b.classList.add("right");
      else if (j === i) b.classList.add("wrong");
      b.disabled = true;
    });
    play.record(s.w, { c: ok ? 1 : 0, options: s.opts.length, answerLang: s.dir === "vi-en" ? "en" : "vi" }); s.i++; play.updateTop();
    play.feedback(ok, "", false);
  }

  HT.games.add("choice", { name: "Multiple choice", icon: "🎯", kind: "spot", format: "options", skill: "meaning", render: renderChoice, onKey: play.keyOptions(answerChoice),
    blurb: "Pick the right meaning from four. Distractors come from the same topic." });
})();
