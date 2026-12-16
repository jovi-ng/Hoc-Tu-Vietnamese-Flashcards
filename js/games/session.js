/* One practice session: the queue of cards, the score, undo, and the results page.
   Games use this: current (with the card's question in current.q), record(), next(), feedback(), tooSoon(), updateTop(),
   askHtml(), englishHtml(), tag(), end(). */
(function () {
  "use strict";
  const HT = window.HocTu, { $, esc, toast } = HT.dom, { settings, entries, events, games } = HT;
  const { speak, speakBtn } = HT.audio, { grade, ungrade, streak } = HT.progress, { selectedWords, buildPool } = HT.selection;
  const { buildQuestion, canAsk } = HT.questions, { label } = HT.meanings;
  const { shuffle } = window.Tones;
  const show = (view) => events.emit("view:show", view); // ui/navigation.js does the switching
  let session = null;
  function startSession(mode, forcedCards) {
    const s = settings.all();
    const words = selectedWords();
    if (s.cats && s.cats.length === 0) return toast("Pick at least one topic.");
    if (!forcedCards && !words.length) return toast(entries.addedRange(s.added) ? "No words here were added in that time. Change “Added” to practise more." : "No words match those settings.");
    let cards = forcedCards || buildPool(words, s.size, s.pool);
    if (!cards.length) {
      if (s.pool === "smart" || s.pool === "review" || s.pool === "weak") {
        cards = shuffle(words.slice()).slice(0, Number(s.size));
        toast("Nothing due here — practising a random mix instead.");
      } else return toast("No words match those settings.");
    }
    const g = games.get(mode);
    cards = cards.filter((w) => canAsk(w, g));
    if (cards.length < 1) return toast(g.noCards || "None of these words work in this game — try other topics.");
    session = { mode, cards, queue: cards.slice(), i: 0, right: 0, done: 0, missed: new Map(), start: Date.now(), total: cards.length, locked: false, undo: null };
    show("play");
    showUndo(false);
    if (g.start) return g.start();
    next();
  }
  function endSession(showResults = true) {
    if (!session) return;
    if (session.timer) clearInterval(session.timer);
    const s = session; session = null;
    showUndo(false);
    if (!showResults) return;
    const secs = Math.round((Date.now() - s.start) / 1000);
    const acc = s.done ? Math.round((s.right / s.done) * 100) : 0;
    $("#res-acc").textContent = acc + "%";
    $("#res-n").textContent = s.total;
    $("#res-time").textContent = secs >= 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : secs + "s";
    $("#res-title").textContent = acc >= 90 ? "Xuất sắc! 🎉" : acc >= 70 ? "Giỏi lắm! 👏" : acc >= 40 ? "Cố lên! 💪" : "Từ từ thôi 🌱";
    $("#res-sub").textContent = `${modeName(s.mode)} · ${s.right} of ${s.done} answers right`;
    const missed = [...s.missed.values()];
    $("#res-missed").innerHTML = missed.length ? `<h3>Words to revisit</h3><ul class="missed">${missed.map((w) =>
      `<li>${speakBtn(w.vi)}<b>${esc(w.vi)}</b><span>${esc(w.en)}</span></li>`).join("")}</ul>` : `<p class="muted">No mistakes. Nice.</p>`;
    $("#res-missed-btn").style.display = missed.length ? "" : "none";
    $("#res-again").onclick = () => startSession(s.mode);
    $("#res-missed-btn").onclick = () => startSession(s.mode === "match" && missed.length < 3 ? "flash" : s.mode, shuffle(missed));
    show("results");
    $("#streak span").textContent = streak();
  }
  $("#quit").onclick = () => endSession(true);
  const modeName = (m) => games.get(m).name;

  function updateTop() {
    const s = session;
    $("#progress-bar").style.width = Math.min(100, (s.i / s.total) * 100) + "%";
    $("#score").textContent = `${s.right} / ${s.done}`;
  }
  function dirFor() {
    const d = settings.get("direction");
    return d === "mix" ? (Math.random() < 0.5 ? "vi-en" : "en-vi") : d;
  }
  // Every game reports an answer here: o = { c (credit 0–1), options?, answerLang?, prompt? }.
  // The game's task kind comes from games/registry.js; the strength maths is in learning/srs.js. Returns whether it counts as right.
  function record(w, o) {
    const s = session, g = games.get(s.mode);
    const wasMissed = s.missed.has(w.id);
    const u = grade(w.id, Object.assign({ kind: g.kind, adjust: g.adjust }, o));
    s.done++;
    if (u.ok) s.right++; else s.missed.set(w.id, w);
    s.undo = Object.assign(u, { w, wasMissed, requeued: false });
    showUndo(true);
    return u.ok;
  }
  // Undo the last answer (a misclick): strength goes back to what it was and the card counts as skipped.
  function showUndo(on) { $("#undo").classList.toggle("hidden", !on); }
  function undoLast() {
    const s = session, u = s && s.undo;
    if (!u) return;
    ungrade(u);
    s.done--;
    if (u.ok) s.right--; else if (!u.wasMissed) s.missed.delete(u.w.id);
    if (u.requeued) { const k = s.queue.indexOf(u.w); if (k >= 0) s.queue.splice(k, 1); s.i++; }
    s.undo = null; showUndo(false); updateTop();
    const fb = $("#fb .fb");
    if (fb && s.w === u.w) {
      fb.className = "fb skip";
      fb.querySelector("b").textContent = "Skipped — strength unchanged";
      const note = fb.querySelector("b + span"); if (note) note.remove();
    } else toast(`Undone: “${u.w.vi}” is back to how it was.`);
  }
  $("#undo").onclick = undoLast;
  // Misclick guard: ignore answers in the first moment after a card (or a flipped card) appears.
  const MISCLICK_MS = 250;
  const tooSoon = () => !session || Date.now() - (session.shownAt || 0) < MISCLICK_MS;
  function next() {
    const s = session;
    if (!s) return;
    if (!s.queue.length) return endSession(true);
    // Two meanings of one word are never asked in a row (the first would give the second away), unless nothing else is left.
    const k = s.w ? s.queue.findIndex((w) => !entries.sameEntry(w, s.w)) : 0;
    s.w = s.queue.splice(Math.max(0, k), 1)[0];
    s.q = buildQuestion(s.w, games.get(s.mode), dirFor());
    if (!s.q) { s.total--; return next(); }
    s.dir = s.q.side; s.locked = false; s.answered = false; s.shownAt = Date.now();
    updateTop();
    games.get(s.mode).render();
    if (settings.get("audio") && s.dir === "vi-en") speak(s.w.vi);
  }
  const tag = (w) => `<div class="card-tag">${esc(entries.levelName(w))} · ${esc(entries.topicName(w))}</div>`;
  const small = (text) => (text ? `<div class="explain">${esc(text)}</div>` : "");
  // The question on a card: the word or its English, with any hint, explanation or reason it was turned around.
  function askHtml(q) {
    const { lang, text, explain } = q.ask;
    return `<div class="big ${lang === "vi" ? "vi" : ""}">${esc(text)}</div>${lang === "vi" ? speakBtn(text) : ""}${small(explain || q.hint)}`
      + (q.notice ? `<div class="notice">${esc(q.notice)}</div>` : "");
  }
  // The full English once it's been answered: main gloss, explanation, other glosses.
  function englishHtml(w, big) {
    const l = label(w, { full: true });
    return `${big ? `<div class="big">${esc(l.text)}</div>` : esc(l.text)}${l.explain ? ` <span class="explain">(${esc(l.explain)})</span>` : ""}`
      + (l.also.length ? ` <span class="explain">Also: ${l.also.map(esc).join(", ")}</span>` : "");
  }
  // The result box under a question, with the right answer and a Next button.
  function feedback(ok, note, isTone) {
    const s = session, w = s.w;
    $("#fb").innerHTML = `<div class="fb ${ok ? "ok" : "bad"}">
      <b>${ok ? "Đúng rồi! ✓" : "Chưa đúng ✗"}</b>${note ? `<span>${esc(note)}</span>` : ""}
      <div class="ans"><span class="vi">${esc(w.vi)}</span> ${speakBtn(w.vi)} = ${englishHtml(w)}</div>
      <button class="primary" id="next">Next →</button></div>`;
    $("#next").onclick = next;
    if (!ok || settings.get("audio") || isTone) speak(w.vi);
    $("#next").focus();
  }

  // Keyboard for games where you pick an option: 1–4 to answer, Enter for the next card.
  const keyOptions = (answer) => (e) => {
    if (["1", "2", "3", "4"].includes(e.key) && !session.answered) answer(+e.key - 1);
    else if (e.key === "Enter" && session.answered) { e.preventDefault(); next(); }
  };

  HT.session = {
    get current() { return session; }, // null when not practising
    start: startSession, end: endSession, next, record, undo: undoLast, feedback, tooSoon, updateTop, tag, askHtml, englishHtml, keyOptions,
  };
})();
