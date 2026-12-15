/* Multiple choice: pick the right answer from four. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, $$, esc } = HT.dom, play = HT.session;
  const { entries } = HT, { levelOf, topicOf } = entries, { norm } = HT.answers, { speakBtn } = HT.audio;
  const { shuffle } = window.Tones;
  function distractors(w, n, field) {
    const same = entries.all().filter((x) => topicOf(x) === topicOf(w) && x.id !== w.id && x[field] !== w[field]);
    const lvl = entries.all().filter((x) => levelOf(x) === levelOf(w) && topicOf(x) !== topicOf(w) && x[field] !== w[field]);
    const picks = [], seen = new Set([norm(w[field])]);
    for (const x of shuffle(same).concat(shuffle(lvl))) {
      if (picks.length >= n) break;
      if (seen.has(norm(x[field]))) continue;
      seen.add(norm(x[field])); picks.push(x);
    }
    return picks;
  }
  function renderChoice() {
    const { w, dir } = play.current;
    const field = dir === "vi-en" ? "en" : "vi";
    const opts = shuffle([w, ...distractors(w, 3, field)]);
    play.current.opts = opts;
    $("#stage").innerHTML = `
      <div class="qcard">${play.tag(w)}
        ${dir === "vi-en" ? `<div class="big vi">${esc(w.vi)}</div>${speakBtn(w.vi)}` : `<div class="big">${esc(w.en)}</div>`}
        <p class="muted">${dir === "vi-en" ? "What does this mean?" : "How do you say this in Vietnamese?"}</p>
      </div>
      <div class="options">${opts.map((o, i) => `<button class="opt ${field === "vi" ? "vi" : ""}" data-i="${i}"><kbd>${i + 1}</kbd>${esc(o[field])}</button>`).join("")}</div>
      <div class="feedback" id="fb"></div>`;
    $(".options").onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) answerChoice(+b.dataset.i); };
    $("#key-hint").textContent = "1–4: choose · Enter: next · S: listen";
  }
  function answerChoice(i) {
    const s = play.current;
    if (s.answered || play.tooSoon()) return;
    s.answered = true;
    const field = s.dir === "vi-en" ? "en" : "vi";
    const ok = s.opts[i].id === s.w.id || s.opts[i][field] === s.w[field];
    $$(".opt").forEach((b, j) => {
      if (s.opts[j].id === s.w.id) b.classList.add("right");
      else if (j === i) b.classList.add("wrong");
      b.disabled = true;
    });
    play.record(s.w, { c: ok ? 1 : 0, options: s.opts.length, answerLang: field }); s.i++; play.updateTop();
    play.feedback(ok, "", false);
  }

  HT.games.add("choice", { name: "Multiple choice", icon: "🎯", kind: "spot", skill: "meaning", render: renderChoice, onKey: play.keyOptions(answerChoice),
    blurb: "Pick the right meaning from four. Distractors come from the same topic." });
})();
