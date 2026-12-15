/* Flashcards: flip the card, then rate how well you knew it. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, esc } = HT.dom, play = HT.session;
  const { settings } = HT, { speak, speakBtn } = HT.audio, SRS = window.SRS;
  function renderFlash() {
    const { w, dir } = play.current;
    const front = dir === "vi-en" ? `<div class="big vi">${esc(w.vi)}</div>${speakBtn(w.vi)}` : `<div class="big">${esc(w.en)}</div>`;
    const back = dir === "vi-en" ? `<div class="big">${esc(w.en)}</div>` : `<div class="big vi">${esc(w.vi)}</div>${speakBtn(w.vi)}`;
    $("#stage").innerHTML = `
      <div class="flip" id="flip" tabindex="0">
        <div class="face front">${play.tag(w)}${front}<p class="tap">tap or press space to flip</p></div>
        <div class="face back">${play.tag(w)}<div class="small-q">${esc(dir === "vi-en" ? w.vi : w.en)}</div>${back}</div>
      </div>
      <div class="rate hidden" id="rate">
        <button data-q="0" class="r0"><b>Again</b><span>1</span></button>
        <button data-q="1" class="r1"><b>Hard</b><span>2</span></button>
        <button data-q="2" class="r2"><b>Good</b><span>3</span></button>
        <button data-q="3" class="r3"><b>Easy</b><span>4</span></button>
      </div>`;
    $("#flip").onclick = flipCard;
    $("#rate").onclick = (e) => { const b = e.target.closest("[data-q]"); if (b) rateFlash(+b.dataset.q); };
    $("#key-hint").textContent = "Space: flip · 1–4: rate · S: listen";
  }
  function flipCard() {
    const f = $("#flip"); if (!f) return;
    f.classList.toggle("flipped");
    if (f.classList.contains("flipped")) {
      play.current.shownAt = Date.now();
      $("#rate").classList.remove("hidden");
      if (settings.get("audio") && play.current.dir === "en-vi") speak(play.current.w.vi);
    }
  }
  function rateFlash(q) {
    if (!$("#flip").classList.contains("flipped") || play.current.locked || play.tooSoon()) return;
    play.current.locked = true;
    const ok = play.record(play.current.w, { c: SRS.CONFIG.ratingCredit[q], answerLang: play.current.dir === "vi-en" ? "en" : "vi" });
    if (!ok) { play.current.queue.splice(Math.min(3, play.current.queue.length), 0, play.current.w); play.current.undo.requeued = true; } // see it again soon
    else play.current.i++;
    play.next();
  }
  function keyFlash(e) {
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!$("#flip").classList.contains("flipped")) flipCard(); else rateFlash(2); }
    if (["1", "2", "3", "4"].includes(e.key)) rateFlash(+e.key - 1);
  }

  HT.games.add("flash", { name: "Flashcards", icon: "🃏", kind: "reveal", skill: "meaning", render: renderFlash, onKey: keyFlash,
    blurb: "Flip, then rate how well you knew it. Spaced repetition decides when you see it again." });
})();
