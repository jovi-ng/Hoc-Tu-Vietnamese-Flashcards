/* Học Từ — Vietnamese flashcards
   Plain JavaScript, no build step. Data comes from data/words.js (window.WORDS). */
(function () {
  "use strict";
  const { stripTones, stripAll, toneVariants, applyTone, toneOf, shuffle } = window.Tones;
  const SRS = window.SRS; // strength model, js/srs.js
  const WORDS = window.WORDS || [];
  const BY_ID = new Map(WORDS.map((w) => [w.id, w]));
  const LEVELS = [...new Set(WORDS.map((w) => w.level))];
  const DAY = 86400000;
  const MAX_BOX = SRS.CONFIG.intervals.length - 1; // dots shown in My Lexicon (0–7)
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- storage ----------
  const KEY = "hoc-tu-v1";
  const store = load();
  function load() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* storage unavailable */ }
    return {
      progress: s.progress || {},          // id -> {s, box, due, seen, right, wrong, last, lapsed?} (see js/srs.js)
      history: s.history || {},            // yyyy-mm-dd -> reviews
      notes: normaliseNotes(s.notes, Date.now()), // id -> { text, updated }; text "" marks a deleted note (for merging)
      meta: Object.assign({ lastBackup: 0, since: 0, snoozeUntil: 0 }, s.meta || {}), // backup reminders
      settings: Object.assign({ level: LEVELS[0] || "All", cats: null, direction: "vi-en", size: "20", pool: "smart", audio: false, voice: "recorded", hiddenCols: [],
        volume: 1, speed: 1, strengthView: "dots" }, s.settings || {}), // last line: settings menu (SETTINGS_MENU)
    };
  }
  // Notes used to be plain strings; now each is { text, updated } so backups can be merged by "newest wins".
  function normaliseNotes(raw, fallbackTime) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    Object.keys(raw).forEach((id) => {
      const v = raw[id];
      if (typeof v === "string") { if (v.trim()) out[id] = { text: v.normalize("NFC"), updated: fallbackTime || 0 }; }
      else if (v && typeof v.text === "string") out[id] = { text: v.text.normalize("NFC"), updated: +v.updated || 0 };
    });
    return out;
  }
  // Older versions keyed progress by row number; move it to the stable word IDs.
  (function migrateNumericIds() {
    const keys = Object.keys(store.progress);
    if (!keys.length || !keys.every((k) => /^\d{1,5}$/.test(k))) return;
    const moved = {};
    keys.forEach((k) => { const w = WORDS[+k]; if (w) moved[w.id] = store.progress[k]; });
    store.progress = moved;
    try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* ignore */ }
  })();
  // Progress from before the stability model only had a Leitner box: give it a stability (due dates are kept).
  (function migrateStability() {
    let n = 0;
    Object.values(store.progress).forEach((p) => { if (p && !(p.s > 0)) { p.s = SRS.sFromBox(p.box); p.box = SRS.boxFor(p.s); n++; } });
    if (n) try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* ignore */ }
  })();
  // Returns false when the browser refuses to save (usually storage full); a warning banner then stays up.
  let saveFailed = false;
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(store));
      if (saveFailed) { saveFailed = false; renderBackupBanner(); }
      return true;
    } catch (e) {
      saveFailed = true; renderBackupBanner();
      return false;
    }
  }
  // Something changed that isn't in a backup yet: start the reminder clock.
  function touch() { if (!store.meta.since) store.meta.since = Date.now(); }
  const today = () => new Date().toLocaleDateString("en-CA"); // yyyy-mm-dd, local time
  const P = (id) => store.progress[id];

  // ---------- spaced repetition ----------
  // o = { kind, c, options?, answerLang?, prompt?, adjust? } (see SRS.update in js/srs.js).
  // Returns an undo snapshot so a misclick can be taken back.
  function grade(id, o) {
    const prev = store.progress[id], d = today();
    const r = SRS.update(prev, o);
    store.progress[id] = r.p;
    touch();
    store.history[d] = (store.history[d] || 0) + 1;
    save();
    return { id, prev, day: d, ok: r.ok };
  }
  function ungrade(u) {
    if (u.prev) store.progress[u.id] = u.prev; else delete store.progress[u.id];
    if (store.history[u.day] > 1) store.history[u.day]--; else delete store.history[u.day];
    save();
  }
  const isNew = (w) => !P(w.id);
  const isDue = (w) => P(w.id) && P(w.id).due <= Date.now();
  const strength = (w) => { const p = P(w.id); return !p ? -1 : p.s > 0 ? SRS.boxFor(p.s) : p.box; }; // dots: always derived from s
  const classOf = (w) => SRS.classOf(P(w.id));

  function streak() {
    let n = 0;
    const d = new Date();
    if (!store.history[d.toLocaleDateString("en-CA")]) d.setDate(d.getDate() - 1);
    while (store.history[d.toLocaleDateString("en-CA")]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  // ---------- selection ----------
  const catKey = (w) => w.level + "|" + w.cat;
  function catsForLevel(level) {
    const seen = new Map();
    WORDS.forEach((w) => {
      if (level !== "All" && w.level !== level) return;
      const k = catKey(w);
      if (!seen.has(k)) seen.set(k, { key: k, level: w.level, cat: w.cat, n: 0 });
      seen.get(k).n++;
    });
    return [...seen.values()];
  }
  function selectedWords() {
    const s = store.settings;
    const cats = s.cats ? new Set(s.cats) : null;
    return WORDS.filter((w) => (s.level === "All" || w.level === s.level) && (!cats || cats.has(catKey(w))));
  }
  function buildPool(words, size, pool) {
    const n = Number(size);
    let out;
    if (pool === "new") out = words.filter(isNew);
    else if (pool === "review") out = shuffle(words.filter((w) => !isNew(w)));
    else if (pool === "weak") out = words.filter((w) => !isNew(w)).sort((a, b) => (SRS.recallNow(P(a.id)) - SRS.recallNow(P(b.id))) || (P(b.id).wrong - P(a.id).wrong));
    else if (pool === "all") out = shuffle(words.slice());
    else {
      const due = words.filter(isDue).sort((a, b) => P(a.id).due - P(b.id).due);
      out = due.concat(words.filter(isNew));
    }
    return shuffle(out.slice(0, n));
  }

  // ---------- answer checking ----------
  const norm = (s) => s.normalize("NFC").toLowerCase().replace(/[“”"'’.!?…]/g, "").replace(/\s+/g, " ").trim();
  function englishAlts(en) {
    const base = en.replace(/\([^)]*\)/g, " ");
    const alts = base.split(/[\/;,]| or /).map(norm).filter(Boolean);
    const extra = [];
    alts.forEach((a) => {
      const m = a.match(/^(to|a|an|the)\s+(.+)$/);
      if (m) extra.push(m[2]);
    });
    return [...new Set([norm(base), ...alts, ...extra])];
  }
  function vietAlts(vi) {
    const base = vi.replace(/\([^)]*\)/g, " ");
    return [...new Set([norm(base), ...base.split(/[\/;,]/).map(norm).filter(Boolean)])];
  }
  function lev(a, b) {
    const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  // A near miss that is really another word ("con cò" for "con bò", "police" for "polite") isn't a typo.
  // Everything in the word list that could be typed as an answer, per language; built on first use.
  const realAnswers = {};
  const bare = (s) => s.replace(/^(to|a|an|the)\s+/, "");
  function isOtherWord(x, lang) {
    if (!realAnswers[lang]) realAnswers[lang] = new Set(WORDS.flatMap((w) => (lang === "en" ? englishAlts(w.en) : vietAlts(w.vi))));
    return realAnswers[lang].has(x) || (lang === "en" && realAnswers[lang].has(bare(x)));
  }
  const pluralOnly = (a, b) => a + "s" === b || b + "s" === a; // friend / friends is still a near miss
  // Score a typed answer. Returns { ok, c, note }: c is the credit from 0 to 1 (see TEXT_CREDIT), ok = c ≥ pass mark.
  const TEXT_CREDIT = { exact: 1, hoiNga: 0.75, typo: 0.6, toneBase: 0.2, toneSpread: 0.2, accents: 0.15 };
  function check(input, w, answerLang) {
    const x = norm(input);
    const res = (c, note) => ({ ok: c >= SRS.CONFIG.passCredit, c, note: note || "" });
    if (!x) return res(0);
    const different = () => res(0, `“${x}” is a different word.`);
    if (answerLang === "en") {
      const alts = englishAlts(w.en);
      if (alts.includes(x) || alts.includes(bare(x))) return res(TEXT_CREDIT.exact);
      const near = x.length > 4 ? alts.filter((a) => lev(a, x) <= 1) : [];
      if (!near.length) return res(0);
      if (isOtherWord(x, "en") && !near.some((a) => pluralOnly(a, x))) return different();
      return res(TEXT_CREDIT.typo, "Close enough — watch the spelling.");
    }
    let best = res(0);
    const keep = (r) => { if (r.c > best.c) best = r; };
    for (const a of vietAlts(w.vi)) {
      if (a === x) return res(TEXT_CREDIT.exact);
      if (stripTones(a) === stripTones(x)) {
        // Same letters, some tones wrong. Compare syllable by syllable.
        const as = a.split(" "), xs = x.split(" ");
        const wrong = as.map((sy, i) => [toneOf(sy), toneOf(xs[i] || "")]).filter(([t1, t2]) => t1 !== t2);
        if (wrong.every(([t1, t2]) => (t1 === 3 && t2 === 4) || (t1 === 4 && t2 === 3)))
          keep(res(TEXT_CREDIT.hoiNga, "Watch the hỏi/ngã spelling (they sound the same in the South)."));
        else keep(res(TEXT_CREDIT.toneBase + TEXT_CREDIT.toneSpread * (1 - wrong.length / as.length), "Right letters — check your tones."));
      } else if (stripAll(a) === stripAll(x)) keep(res(TEXT_CREDIT.accents, "Right letters — check your accents and tones."));
      else if (x.length > 4 && lev(a, x) <= 1) {
        if (!isOtherWord(x, "vi")) keep(res(TEXT_CREDIT.typo, "Close enough — watch the spelling."));
        else if (!best.c) best = different();
      }
    }
    return best;
  }

  // ---------- audio ----------
  let viVoice = null, warnedVoice = false;
  function pickVoice() {
    if (!("speechSynthesis" in window)) return;
    const vs = speechSynthesis.getVoices();
    viVoice = vs.find((v) => /^vi/i.test(v.lang)) || null;
  }
  if ("speechSynthesis" in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  // Recorded audio (from scripts/generate_audio.py) comes first; the browser voice is the fallback.
  const RECORDED = (window.AUDIO && window.AUDIO.files) || {};
  const HAS_RECORDED = Object.keys(RECORDED).length > 0;
  const player = new Audio();
  function speak(text) {
    const file = RECORDED[text];
    if (file && store.settings.voice !== "browser") {
      if ("speechSynthesis" in window) speechSynthesis.cancel();
      player.pause();
      player.src = "audio/" + encodeURIComponent(file);
      player.currentTime = 0;
      player.volume = store.settings.volume;
      player.playbackRate = player.defaultPlaybackRate = store.settings.speed;
      player.play().catch(() => speakBrowser(text));
      return;
    }
    speakBrowser(text);
  }
  function speakBrowser(text) {
    player.pause();
    if (!("speechSynthesis" in window)) return toast("Speech isn't supported in this browser.");
    if (!viVoice && !warnedVoice) { warnedVoice = true; toast("No Vietnamese voice found — install one in your OS settings for proper pronunciation."); }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/\([^)]*\)/g, ""));
    u.lang = "vi-VN"; if (viVoice) u.voice = viVoice;
    u.rate = 0.85 * store.settings.speed; u.volume = store.settings.volume;
    speechSynthesis.speak(u);
  }
  const speakBtn = (text) => `<button class="speak" data-say="${esc(text)}" title="Listen (S)" aria-label="Listen">🔊</button>`;

  // ---------- navigation ----------
  function show(view) {
    $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + view));
    $$(".topnav button").forEach((b) => b.classList.toggle("active", b.dataset.nav === view));
    if (view === "home") renderHome();
    if (view === "browse") renderBrowse();
    if (view === "stats") renderStats();
    window.scrollTo(0, 0);
    current.view = view;
    renderBackupBanner();
  }
  document.addEventListener("click", (e) => {
    const nav = e.target.closest("[data-nav]");
    if (nav) { if (session) endSession(false); show(nav.dataset.nav); }
    const say = e.target.closest("[data-say]");
    if (say) { e.stopPropagation(); speak(say.dataset.say); }
  });
  const current = { view: "home" };

  // ---------- home ----------
  function renderHome() {
    const s = store.settings;
    $("#streak span").textContent = streak();
    const levels = ["All", ...LEVELS];
    $("#levels").innerHTML = levels.map((l) => {
      const ws = l === "All" ? WORDS : WORDS.filter((w) => w.level === l);
      const learned = ws.filter((w) => !isNew(w)).length;
      const pct = Math.round((learned / ws.length) * 100) || 0;
      return `<button class="level ${s.level === l ? "active" : ""}" data-level="${esc(l)}">
        <b>${esc(l === "All" ? "All levels" : l)}</b><span>${ws.length} words · ${pct}% seen</span>
        <i style="--p:${pct}%"></i></button>`;
    }).join("");
    const cats = catsForLevel(s.level);
    const valid = new Set(cats.map((c) => c.key));
    if (s.cats) s.cats = s.cats.filter((k) => valid.has(k));
    const sel = s.cats ? new Set(s.cats) : null;
    $("#categories").innerHTML = cats.map((c) => {
      const ws = WORDS.filter((w) => catKey(w) === c.key);
      const due = ws.filter(isDue).length;
      const on = !sel || sel.has(c.key);
      return `<button class="chip ${on ? "on" : ""}" data-cat="${esc(c.key)}">${esc(c.cat)}${s.level === "All" ? ` <em>${esc(c.level)}</em>` : ""}
        <span class="n">${c.n}</span>${due ? `<span class="due">${due}</span>` : ""}</button>`;
    }).join("");
    const words = selectedWords();
    $("#cat-summary").textContent = sel ? `${sel.size} of ${cats.length} selected · ${words.length} words` : `all ${cats.length} · ${words.length} words`;
    const meta = window.WORDS_META;
    $("#hero-sub").textContent = `Pick a level and some topics, then choose a mode.` + (meta ? ` · ${WORDS.length} words, updated ${meta.built}` : "");
    $("#due-count").textContent = WORDS.filter(isDue).length;
    $("#new-count").textContent = words.filter(isNew).length;
    $("#today-count").textContent = store.history[today()] || 0;
    $("#opt-direction").value = s.direction;
    $("#opt-size").value = s.size;
    $("#opt-pool").value = s.pool;
    $("#opt-audio").checked = s.audio;
    $("#opt-voice").value = HAS_RECORDED ? s.voice : "browser";
    $("#opt-voice").disabled = !HAS_RECORDED;
    $("#opt-voice option[value=recorded]").textContent = HAS_RECORDED
      ? `Recorded: ${window.AUDIO.voice || "VieNeu"} (${Object.keys(RECORDED).length} words)`
      : "Recorded (none yet, see README)";
  }
  $("#levels").addEventListener("click", (e) => {
    const b = e.target.closest("[data-level]"); if (!b) return;
    store.settings.level = b.dataset.level; store.settings.cats = null; save(); renderHome();
  });
  $("#categories").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat]"); if (!b) return;
    const s = store.settings;
    const all = catsForLevel(s.level).map((c) => c.key);
    let set = new Set(s.cats || all);
    // first click from "all selected" focuses that one topic
    if (!s.cats) set = new Set([b.dataset.cat]);
    else if (set.has(b.dataset.cat)) set.delete(b.dataset.cat); else set.add(b.dataset.cat);
    s.cats = set.size === all.length || set.size === 0 ? null : [...set];
    save(); renderHome();
  });
  $("#cat-all").onclick = () => { store.settings.cats = null; save(); renderHome(); };
  $("#cat-none").onclick = () => { store.settings.cats = []; save(); renderHome(); };
  [["#opt-direction", "direction"], ["#opt-size", "size"], ["#opt-pool", "pool"]].forEach(([sel, k]) =>
    $(sel).addEventListener("change", (e) => { store.settings[k] = e.target.value; save(); }));
  $("#opt-audio").addEventListener("change", (e) => { store.settings.audio = e.target.checked; save(); });
  $("#opt-voice").addEventListener("change", (e) => { store.settings.voice = e.target.value; save(); speak(Object.keys(RECORDED)[0] || "xin chào"); });

  // ---------- session ----------
  let session = null;
  function startSession(mode, forcedCards) {
    const s = store.settings;
    const words = selectedWords();
    if (store.settings.cats && store.settings.cats.length === 0) return toast("Pick at least one topic.");
    let cards = forcedCards || buildPool(words, s.size, s.pool);
    if (!cards.length) {
      if (s.pool === "smart" || s.pool === "review" || s.pool === "weak") {
        cards = shuffle(words.slice()).slice(0, Number(s.size));
        toast("Nothing due here — practising a random mix instead.");
      } else return toast("No words match those settings.");
    }
    const g = GAMES[mode];
    if (g.filterCards) {
      cards = cards.filter(g.filterCards);
      if (cards.length < 1) return toast(g.noCards || "None of these words work in this game — try other topics.");
    }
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
  const modeName = (m) => GAMES[m].name;

  function updateTop() {
    const s = session;
    $("#progress-bar").style.width = Math.min(100, (s.i / s.total) * 100) + "%";
    $("#score").textContent = `${s.right} / ${s.done}`;
  }
  function dirFor() {
    const d = store.settings.direction;
    return d === "mix" ? (Math.random() < 0.5 ? "vi-en" : "en-vi") : d;
  }
  // Every game reports an answer here: o = { c (credit 0–1), options?, answerLang?, prompt? }.
  // The game's task kind comes from GAMES; the strength maths is in js/srs.js. Returns whether it counts as right.
  function record(w, o) {
    const s = session, g = GAMES[s.mode];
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
    s.w = s.queue.shift(); s.dir = dirFor(); s.locked = false; s.answered = false; s.shownAt = Date.now();
    updateTop();
    GAMES[s.mode].render();
    if (store.settings.audio && (s.dir === "vi-en" || s.mode === "tone") && s.mode !== "tone") speak(s.w.vi);
  }
  const tag = (w) => `<div class="card-tag">${esc(w.level)} · ${esc(w.cat)}</div>`;

  // Flashcards
  function renderFlash() {
    const { w, dir } = session;
    const front = dir === "vi-en" ? `<div class="big vi">${esc(w.vi)}</div>${speakBtn(w.vi)}` : `<div class="big">${esc(w.en)}</div>`;
    const back = dir === "vi-en" ? `<div class="big">${esc(w.en)}</div>` : `<div class="big vi">${esc(w.vi)}</div>${speakBtn(w.vi)}`;
    $("#stage").innerHTML = `
      <div class="flip" id="flip" tabindex="0">
        <div class="face front">${tag(w)}${front}<p class="tap">tap or press space to flip</p></div>
        <div class="face back">${tag(w)}<div class="small-q">${esc(dir === "vi-en" ? w.vi : w.en)}</div>${back}</div>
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
      session.shownAt = Date.now();
      $("#rate").classList.remove("hidden");
      if (store.settings.audio && session.dir === "en-vi") speak(session.w.vi);
    }
  }
  function rateFlash(q) {
    if (!$("#flip").classList.contains("flipped") || session.locked || tooSoon()) return;
    session.locked = true;
    const ok = record(session.w, { c: SRS.CONFIG.ratingCredit[q], answerLang: session.dir === "vi-en" ? "en" : "vi" });
    if (!ok) { session.queue.splice(Math.min(3, session.queue.length), 0, session.w); session.undo.requeued = true; } // see it again soon
    else session.i++;
    next();
  }

  // Multiple choice
  function distractors(w, n, field) {
    const same = WORDS.filter((x) => x.cat === w.cat && x.id !== w.id && x[field] !== w[field]);
    const lvl = WORDS.filter((x) => x.level === w.level && x.cat !== w.cat && x[field] !== w[field]);
    const picks = [], seen = new Set([norm(w[field])]);
    for (const x of shuffle(same).concat(shuffle(lvl))) {
      if (picks.length >= n) break;
      if (seen.has(norm(x[field]))) continue;
      seen.add(norm(x[field])); picks.push(x);
    }
    return picks;
  }
  function renderChoice() {
    const { w, dir } = session;
    const field = dir === "vi-en" ? "en" : "vi";
    const opts = shuffle([w, ...distractors(w, 3, field)]);
    session.opts = opts;
    $("#stage").innerHTML = `
      <div class="qcard">${tag(w)}
        ${dir === "vi-en" ? `<div class="big vi">${esc(w.vi)}</div>${speakBtn(w.vi)}` : `<div class="big">${esc(w.en)}</div>`}
        <p class="muted">${dir === "vi-en" ? "What does this mean?" : "How do you say this in Vietnamese?"}</p>
      </div>
      <div class="options">${opts.map((o, i) => `<button class="opt ${field === "vi" ? "vi" : ""}" data-i="${i}"><kbd>${i + 1}</kbd>${esc(o[field])}</button>`).join("")}</div>
      <div class="feedback" id="fb"></div>`;
    $(".options").onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) answerChoice(+b.dataset.i); };
    $("#key-hint").textContent = "1–4: choose · Enter: next · S: listen";
  }
  function answerChoice(i) {
    const s = session;
    if (s.answered || tooSoon()) return;
    s.answered = true;
    const field = s.dir === "vi-en" ? "en" : "vi";
    const ok = s.opts[i].id === s.w.id || s.opts[i][field] === s.w[field];
    $$(".opt").forEach((b, j) => {
      if (s.opts[j].id === s.w.id) b.classList.add("right");
      else if (j === i) b.classList.add("wrong");
      b.disabled = true;
    });
    record(s.w, { c: ok ? 1 : 0, options: s.opts.length, answerLang: field }); s.i++; updateTop();
    feedback(ok, "", false);
  }
  function feedback(ok, note, isTone) {
    const s = session, w = s.w;
    $("#fb").innerHTML = `<div class="fb ${ok ? "ok" : "bad"}">
      <b>${ok ? "Đúng rồi! ✓" : "Chưa đúng ✗"}</b>${note ? `<span>${esc(note)}</span>` : ""}
      <div class="ans"><span class="vi">${esc(w.vi)}</span> ${speakBtn(w.vi)} = ${esc(w.en)}</div>
      <button class="primary" id="next">Next →</button></div>`;
    $("#next").onclick = next;
    if (!ok || store.settings.audio || isTone) speak(w.vi);
    $("#next").focus();
  }

  // Typing
  function renderType() {
    const { w, dir } = session;
    const ansLang = dir === "vi-en" ? "en" : "vi";
    $("#stage").innerHTML = `
      <div class="qcard">${tag(w)}
        ${dir === "vi-en" ? `<div class="big vi">${esc(w.vi)}</div>${speakBtn(w.vi)}` : `<div class="big">${esc(w.en)}</div>`}
        <p class="muted">Type the ${ansLang === "en" ? "English" : "Vietnamese"}${ansLang === "en" ? " (any one meaning is fine)" : ""}</p>
      </div>
      <form class="typebox" id="typeform" autocomplete="off">
        <input id="answer" class="${ansLang === "vi" ? "vi" : ""}" placeholder="${ansLang === "vi" ? "Gõ tiếng Việt…" : "Type in English…"}" autocapitalize="off" spellcheck="false" />
        <button class="primary">Check</button>
      </form>
      ${ansLang === "vi" ? accentBar() : ""}
      <button class="link center-block" id="giveup">I don't know — show me</button>
      <div class="feedback" id="fb"></div>`;
    const inp = $("#answer");
    inp.focus();
    $("#typeform").onsubmit = (e) => {
      e.preventDefault();
      if (session.answered) return next();
      const r = check(inp.value, w, ansLang);
      if (!r.ok && !inp.value.trim()) return;
      submitType(r);
    };
    $("#giveup").onclick = () => { if (!session.answered) submitType({ ok: false, c: 0, note: "" }); };
    if (ansLang === "vi") bindAccentBar(inp);
    $("#key-hint").textContent = ansLang === "vi" ? "Enter: check / next · Tone buttons change the last word you typed" : "Enter: check / next";
  }
  function submitType(r) {
    const s = session;
    s.answered = true;
    $("#answer").readOnly = true;
    $("#answer").classList.add(r.ok ? "right" : "wrong");
    record(s.w, { c: r.c, answerLang: s.dir === "vi-en" ? "en" : "vi" }); s.i++; updateTop();
    feedback(r.ok, r.note);
    $("#giveup").remove();
  }
  function accentBar() {
    const tones = [["ngang", "a", 0], ["huyền", "à", 1], ["sắc", "á", 2], ["hỏi", "ả", 3], ["ngã", "ã", 4], ["nặng", "ạ", 5]];
    const letters = ["ă", "â", "đ", "ê", "ô", "ơ", "ư"];
    return `<div class="accent-bar">
      <div>${letters.map((l) => `<button type="button" data-ins="${l}">${l}</button>`).join("")}</div>
      <div>${tones.map(([n, ex, t]) => `<button type="button" data-tone="${t}" title="${n}">${ex}<small>${n}</small></button>`).join("")}</div>
    </div>`;
  }
  function bindAccentBar(inp) {
    $(".accent-bar").addEventListener("mousedown", (e) => e.preventDefault()); // keep focus in input
    $(".accent-bar").addEventListener("click", (e) => {
      const ins = e.target.closest("[data-ins]"), tn = e.target.closest("[data-tone]");
      if (inp.readOnly) return;
      const pos = inp.selectionStart ?? inp.value.length;
      if (ins) {
        inp.value = inp.value.slice(0, pos) + ins.dataset.ins + inp.value.slice(pos);
        inp.setSelectionRange(pos + 1, pos + 1);
      } else if (tn) {
        const before = inp.value.slice(0, pos), after = inp.value.slice(pos);
        const m = before.match(/([^\s]+)$/);
        if (!m) return;
        const changed = applyTone(m[1], +tn.dataset.tone);
        const nb = before.slice(0, before.length - m[1].length) + changed;
        inp.value = nb + after; inp.setSelectionRange(nb.length, nb.length);
      }
      inp.focus();
    });
  }

  // Tone hunter
  function renderTone() {
    const { w } = session;
    const opts = shuffle([w.vi, ...toneVariants(w.vi, 3)]);
    session.opts = opts.map((v) => (v === w.vi ? w : { id: null, vi: v }));
    $("#stage").innerHTML = `
      <div class="qcard">${tag(w)}
        <div class="big">${esc(w.en)}</div>
        <p class="muted">Which spelling has the right tones?</p>
      </div>
      <div class="options">${opts.map((o, i) => `<button class="opt vi" data-i="${i}"><kbd>${i + 1}</kbd>${esc(o)}</button>`).join("")}</div>
      <div class="feedback" id="fb"></div>`;
    $(".options").onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) answerTone(+b.dataset.i); };
    $("#key-hint").textContent = "1–4: choose · Enter: next";
  }
  function answerTone(i) {
    const s = session;
    if (s.answered || tooSoon()) return;
    s.answered = true;
    const ok = s.opts[i].id === s.w.id;
    $$(".opt").forEach((b, j) => {
      if (s.opts[j].id === s.w.id) b.classList.add("right"); else if (j === i) b.classList.add("wrong");
      b.disabled = true;
    });
    record(s.w, { c: ok ? 1 : 0, options: s.opts.length, answerLang: "vi" }); s.i++; updateTop();
    feedback(ok, "", true);
  }

  // Match pairs
  function matchRound() {
    const s = session;
    if (!s) return;
    if (!s.queue.length) return endSession(true);
    const round = s.queue.splice(0, 6);
    if (round.length < 2) { s.queue = []; return endSession(true); }
    s.round = round; s.matched = 0; s.pick = null; s.errors = new Set();
    s.roundStart = s.shownAt = Date.now();
    const left = shuffle(round.slice()), right = shuffle(round.slice());
    $("#stage").innerHTML = `
      <div class="match-head"><span class="muted">Match each pair</span><span class="timer" id="timer">0.0s</span></div>
      <div class="match">
        <div class="col">${left.map((w) => `<button class="tile vi" data-id="${w.id}" data-side="vi">${esc(w.vi)}</button>`).join("")}</div>
        <div class="col">${right.map((w) => `<button class="tile" data-id="${w.id}" data-side="en">${esc(w.en)}</button>`).join("")}</div>
      </div>`;
    updateTop();
    if (s.timer) clearInterval(s.timer);
    s.timer = setInterval(() => { const t = $("#timer"); if (t) t.textContent = ((Date.now() - s.roundStart) / 1000).toFixed(1) + "s"; }, 100);
    $(".match").onclick = (e) => { const b = e.target.closest(".tile"); if (b && !b.disabled) pickTile(b); };
    $("#key-hint").textContent = "Click a Vietnamese word, then its English meaning";
  }
  function pickTile(b) {
    const s = session;
    if (tooSoon()) return;
    if (b.dataset.side === "vi") speak(BY_ID.get(b.dataset.id).vi);
    if (!s.pick) { s.pick = b; b.classList.add("sel"); return; }
    if (s.pick === b) { b.classList.remove("sel"); s.pick = null; return; }
    if (s.pick.dataset.side === b.dataset.side) { s.pick.classList.remove("sel"); s.pick = b; b.classList.add("sel"); return; }
    const a = s.pick; s.pick = null; a.classList.remove("sel");
    const w = BY_ID.get(a.dataset.id);
    if (a.dataset.id === b.dataset.id) {
      [a, b].forEach((x) => { x.classList.add("done"); x.disabled = true; });
      const left = s.round.length - s.matched;     // pairs still open, this one included: the last pair is a free pick
      s.matched++; s.i++;
      record(w, { c: s.errors.has(w.id) ? 0 : 1, options: left }); updateTop();
      if (s.matched === s.round.length) setTimeout(matchRound, 600);
    } else {
      [a, b].forEach((x) => { x.classList.add("shake"); setTimeout(() => x.classList.remove("shake"), 400); });
      s.errors.add(a.dataset.id); s.errors.add(b.dataset.id);
    }
  }

  // ---------- games ----------
  // Each game declares what kind of evidence its answers give (a task kind from SRS.CONFIG.kinds).
  // The strength model only sees the kind and the credit, never the game, so new games need no new maths.
  // To add a game: see "Adding a game" in CLAUDE.md.
  function keyFlash(e) {
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!$("#flip").classList.contains("flipped")) flipCard(); else rateFlash(2); }
    if (["1", "2", "3", "4"].includes(e.key)) rateFlash(+e.key - 1);
  }
  const keyOptions = (answer) => (e) => {
    if (["1", "2", "3", "4"].includes(e.key) && !session.answered) answer(+e.key - 1);
    else if (e.key === "Enter" && session.answered) { e.preventDefault(); next(); }
  };
  function keyType(e) { if (e.key === "Enter" && session.answered) { e.preventDefault(); next(); } }
  const GAMES = {
    flash: { name: "Flashcards", icon: "🃏", kind: "reveal", skill: "meaning", render: renderFlash, onKey: keyFlash,
      blurb: "Flip, then rate how well you knew it. Spaced repetition decides when you see it again." },
    choice: { name: "Multiple choice", icon: "🎯", kind: "spot", skill: "meaning", render: renderChoice, onKey: keyOptions(answerChoice),
      blurb: "Pick the right meaning from four. Distractors come from the same topic." },
    type: { name: "Type it", icon: "⌨️", kind: "produce", skill: "meaning", render: renderType, onKey: keyType,
      blurb: "Type the answer. Tones count — a toneless match is flagged as “check your tones”." },
    tone: { name: "Tone hunter", icon: "🎵", kind: "spot", skill: "tone", render: renderTone, onKey: keyOptions(answerTone),
      filterCards: (w) => toneVariants(w.vi, 3).length >= 3, noCards: "These words don't have enough tone variations — try other topics.",
      blurb: "Same letters, different tones. Find the correctly-marked spelling." },
    match: { name: "Match pairs", icon: "🧩", kind: "spot", skill: "meaning", start: matchRound,
      blurb: "Race the clock to pair six Vietnamese words with their English meanings." },
  };
  $("#modes").innerHTML = Object.keys(GAMES).map((id) => {
    const g = GAMES[id];
    return `<button class="mode" data-mode="${id}"><span class="mode-ico">${g.icon}</span><b>${esc(g.name)}</b>
      <span>${esc(g.blurb)}</span><em class="kind">${esc(SRS.CONFIG.kinds[g.kind].label)}</em></button>`;
  }).join("");
  $("#modes").addEventListener("click", (e) => { const b = e.target.closest("[data-mode]"); if (b) startSession(b.dataset.mode); });

  // ---------- keyboard ----------
  document.addEventListener("keydown", (e) => {
    if (current.view !== "play" || !session || settingsOpen()) return;
    const typing = e.target.tagName === "INPUT" && !e.target.readOnly;
    if (e.key === "Escape") return endSession(true);
    if (typing) return;
    if ((e.key === "z" || e.key === "Z") && !e.ctrlKey && !e.metaKey) return undoLast();
    if ((e.key === "s" || e.key === "S") && session.w) return speak(session.w.vi);
    const g = GAMES[session.mode];
    if (g.onKey) g.onKey(e);
  });

  // ---------- settings menu (gear, top right) ----------
  // The menu is built from SETTINGS_MENU: add a field here and it appears, saved in store.settings[key]
  // (give it a default in load()). Field types: select, toggle, range, button.
  //   { key, type, label, hint?, options (array or function → [[value, text]]), min/max/step/fmt (range),
  //     run (button), disabled?() , apply?(value) — runs after a change (and live while a range slider moves) }
  // Ideas for later sections: Appearance (dark mode, text size), Your data (move export/import here), more voices.
  const SETTINGS_MENU = [
    { title: "Audio", fields: [
      { key: "voice", type: "select", label: "Voice",
        options: () => [["recorded", HAS_RECORDED ? `Recorded: ${window.AUDIO.voice || "VieNeu"}` : "Recorded (none yet)"], ["browser", "Browser voice"]],
        disabled: () => !HAS_RECORDED, apply: () => sampleVoice() },
      { key: "volume", type: "range", label: "Volume", min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + "%" },
      { key: "speed", type: "range", label: "Speed", min: 0.5, max: 1.5, step: 0.05, fmt: (v) => v.toFixed(2) + "×",
        hint: "Recorded audio keeps its pitch when slowed down." },
      { key: "audio", type: "toggle", label: "Auto-play Vietnamese audio" },
      { type: "button", label: "▶ Test voice", run: () => sampleVoice() },
    ] },
    { title: "Display", fields: [
      { key: "strengthView", type: "select", label: "Word strength in My Lexicon",
        options: [["dots", "7 dots"], ["raw", "Raw score (days stable)"]],
        hint: "Raw score is the stability: about how many days until you'd likely forget the word.",
        apply: () => { delete colFilter[4]; if (current.view === "browse") renderBrowse(); } },
    ] },
  ];
  const sampleVoice = () => speak(Object.keys(RECORDED)[0] || "xin chào");
  const settingsOpen = () => !$("#settings-overlay").classList.contains("hidden");
  function settingField(f, si, fi) {
    const id = `set-${si}-${fi}`, v = store.settings[f.key], dis = f.disabled && f.disabled() ? "disabled" : "";
    const hint = f.hint ? `<small>${esc(f.hint)}</small>` : "";
    if (f.type === "button") return `<div class="set-field"><button class="secondary" data-set="${si}-${fi}">${esc(f.label)}</button></div>`;
    if (f.type === "toggle") return `<label class="set-field"><span class="set-row">${esc(f.label)}<input type="checkbox" id="${id}" data-set="${si}-${fi}" ${v ? "checked" : ""} ${dis} /></span>${hint}</label>`;
    if (f.type === "range") return `<label class="set-field" for="${id}"><span class="set-row">${esc(f.label)}<output>${esc(f.fmt ? f.fmt(v) : v)}</output></span>
      <input type="range" id="${id}" data-set="${si}-${fi}" min="${f.min}" max="${f.max}" step="${f.step}" value="${v}" ${dis} />${hint}</label>`;
    const opts = typeof f.options === "function" ? f.options() : f.options;
    return `<label class="set-field" for="${id}">${esc(f.label)}<select id="${id}" data-set="${si}-${fi}" ${dis}>`
      + opts.map(([val, txt]) => `<option value="${esc(val)}" ${String(v) === String(val) ? "selected" : ""}>${esc(txt)}</option>`).join("") + `</select>${hint}</label>`;
  }
  function renderSettings() {
    $("#settings-body").innerHTML = SETTINGS_MENU.map((s, si) => `<section class="set-section"><h3>${esc(s.title)}</h3>`
      + s.fields.map((f, fi) => settingField(f, si, fi)).join("") + `</section>`).join("");
  }
  const fieldOf = (el) => { const [si, fi] = el.dataset.set.split("-").map(Number); return SETTINGS_MENU[si].fields[fi]; };
  function setSetting(f, el, final) {
    const v = f.type === "toggle" ? el.checked : f.type === "range" ? +el.value : el.value;
    store.settings[f.key] = v;
    if (f.type === "range") el.parentElement.querySelector("output").textContent = f.fmt ? f.fmt(v) : v;
    if (final) { save(); if (current.view === "home") renderHome(); }
    if (f.apply) f.apply(v);
  }
  $("#settings-body").addEventListener("input", (e) => { if (e.target.type === "range") setSetting(fieldOf(e.target), e.target, false); });
  $("#settings-body").addEventListener("change", (e) => { if (e.target.dataset.set) setSetting(fieldOf(e.target), e.target, true); });
  $("#settings-body").addEventListener("click", (e) => { const b = e.target.closest("button[data-set]"); if (b) fieldOf(b).run(); });
  let settingsOpener = null;
  function openSettings() {
    settingsOpener = document.activeElement;
    renderSettings();
    $("#settings-overlay").classList.remove("hidden");
    $("#settings-btn").setAttribute("aria-expanded", "true");
    $("#settings-close").focus();
  }
  function closeSettings() {
    $("#settings-overlay").classList.add("hidden");
    $("#settings-btn").setAttribute("aria-expanded", "false");
    if (settingsOpener && settingsOpener.focus) settingsOpener.focus();
  }
  $("#settings-btn").onclick = () => (settingsOpen() ? closeSettings() : openSettings());
  $("#settings-close").onclick = closeSettings;
  $("#settings-overlay").addEventListener("mousedown", (e) => { if (e.target === e.currentTarget) closeSettings(); });
  $("#settings-overlay").addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.stopPropagation(); closeSettings(); }
    if (e.key === "Tab") trapTab(e, $(".drawer"));
  });

  // ---------- browse ----------
  let browseLevel = "All";
  const BROWSE_COLS = ["Listen", "Vietnamese", "English", "Topic", "Strength", "Last review", "Notes"];

  // ---------- days since last review ----------
  // Counted in calendar days (local time), so a word reviewed late last night shows "1 day" this morning.
  // Dev tool: open the app with ?dev in the URL to get buttons that push the counter forward.
  const DEV = /[?&]dev\b/.test(location.search);
  const DEV_KEY = "hoc-tu-dev-offset";
  let devOffset = 0;
  if (DEV) { try { devOffset = Math.max(0, parseInt(localStorage.getItem(DEV_KEY), 10) || 0); } catch (e) { /* ignore */ } }
  const calDay = (t) => { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
  function daysSince(w) {
    const p = P(w.id);
    if (!p || !p.last) return null;                     // never reviewed
    return calDay(Date.now()) - calDay(p.last) + devOffset;
  }
  function ageCell(w) {
    const d = daysSince(w);
    if (d === null) return `<td class="age muted small" title="Not reviewed yet">—</td>`;
    const cls = d <= 2 ? "age-ok" : d <= 5 ? "age-warn" : "age-old";
    const label = d === 0 ? "today" : `${d} day${d === 1 ? "" : "s"}`;
    return `<td class="age ${cls}" data-days="${d}">${label}</td>`;
  }
  function renderDev() {
    const el = $("#dev-panel");
    if (!DEV) return;
    el.classList.remove("hidden");
    el.innerHTML = `<b class="small">Dev: day counter +${devOffset}</b>
      <button class="chip" data-dev="1">+1 day</button><button class="chip" data-dev="3">+3 days</button>
      <button class="chip" data-dev="7">+7 days</button><button class="chip" data-dev="0">Reset</button>`;
  }
  function setDevOffset(n) {
    devOffset = Math.max(0, n);
    try { localStorage.setItem(DEV_KEY, String(devOffset)); } catch (e) { /* ignore */ }
    renderDev(); drawTable();
  }
  $("#dev-panel").addEventListener("click", (e) => {
    const b = e.target.closest("[data-dev]"); if (!b) return;
    const n = +b.dataset.dev;
    setDevOffset(n === 0 ? 0 : devOffset + n);
  });

  // ---------- range filters (Strength, Last review) ----------
  // Typed as "3" (exactly 3), "1-2" (1 to 2) or "6+" (6 or more). Strength counts the dots shown (0–7, new = 0),
  // or, with Settings → Word strength = raw score, the days of stability (new words have no value).
  const rawStrength = () => store.settings.strengthView === "raw";
  const COL_FILTERS = {
    4: { get label() { return rawStrength() ? "days stable" : "dots"; }, get hint() { return rawStrength() ? "e.g. 7-30" : "e.g. 3-4"; },
      value: (w) => (rawStrength() ? (P(w.id) ? P(w.id).s : null) : Math.max(0, strength(w))) },
    5: { label: "days", hint: "e.g. 1-2", value: (w) => daysSince(w) }, // never-reviewed words have no value
  };
  const colFilter = {}; // column index -> { open, text }
  function parseRange(text) {
    const t = text.replace(/\s+/g, "");
    if (!t) return null;                                   // empty: no filter
    let m;
    if ((m = t.match(/^(\d+)$/))) return [+m[1], +m[1]];
    if ((m = t.match(/^(\d+)[-–](\d+)$/))) return [Math.min(+m[1], +m[2]), Math.max(+m[1], +m[2])];
    if ((m = t.match(/^(\d+)\+$/))) return [+m[1], Infinity];
    return false;                                          // not understood
  }
  function activeFilters() {
    return Object.keys(colFilter).map((i) => [COL_FILTERS[i], parseRange(colFilter[i].text)]).filter(([, r]) => r);
  }

  function renderCols() {
    const hidden = store.settings.hiddenCols || [];
    $("#browse-cols").innerHTML = `<span class="muted small">Columns:</span>` + BROWSE_COLS.map((c, i) => {
      const chip = `<button class="chip ${hidden.includes(i) ? "" : "on"}" data-col="${i}" aria-pressed="${!hidden.includes(i)}">${esc(c)}</button>`;
      const f = COL_FILTERS[i];
      if (!f) return chip;
      const st = colFilter[i] || { open: false, text: "" };
      const bad = parseRange(st.text) === false;
      // The chip and its "+" share one pill, so it's clear which column the filter belongs to.
      return `<span class="col-group ${st.open ? "open" : ""}" data-fgroup="${i}"><span class="col-pill ${hidden.includes(i) ? "" : "on"}">${chip}`
        + `<button class="col-plus" data-fcol="${i}" aria-expanded="${st.open}" title="${st.open ? "Clear filter" : "Filter " + esc(c)}" aria-label="Filter ${esc(c)}">+</button></span>`
        + `<span class="col-filter"><input type="text" inputmode="numeric" data-fin="${i}" class="${bad ? "bad" : ""}" maxlength="9" `
        + `placeholder="${f.hint}" value="${esc(st.text)}" aria-label="${esc(c)} range in ${f.label}" ${st.open ? "" : 'tabindex="-1"'} /><em>${f.label}</em></span></span>`;
    }).join("");
    const t = $("#browse-table");
    BROWSE_COLS.forEach((_, i) => t.classList.toggle("hide-c" + (i + 1), hidden.includes(i)));
  }
  function toggleFilter(i, open) {
    const st = colFilter[i] = colFilter[i] || { open: false, text: "" };
    st.open = open;
    if (!open) st.text = "";                               // closing the bubble clears its filter
    const g = $(`[data-fgroup="${i}"]`), inp = $("input", g), plus = $(".col-plus", g);
    g.classList.toggle("open", open);
    plus.setAttribute("aria-expanded", open);
    plus.title = open ? "Clear filter" : "Filter " + BROWSE_COLS[i];
    inp.tabIndex = open ? 0 : -1;
    if (open) setTimeout(() => inp.focus(), 180); else { inp.value = ""; inp.classList.remove("bad"); }
    drawTable();
  }
  $("#browse-cols").addEventListener("click", (e) => {
    const plus = e.target.closest("[data-fcol]");
    if (plus) { const i = +plus.dataset.fcol; return toggleFilter(i, !(colFilter[i] && colFilter[i].open)); }
    const b = e.target.closest("[data-col]"); if (!b) return;
    const i = +b.dataset.col, hidden = store.settings.hiddenCols || [];
    store.settings.hiddenCols = hidden.includes(i) ? hidden.filter((x) => x !== i) : [...hidden, i];
    save(); renderCols();
  });
  $("#browse-cols").addEventListener("input", (e) => {
    const inp = e.target.closest("[data-fin]"); if (!inp) return;
    colFilter[+inp.dataset.fin].text = inp.value;
    inp.classList.toggle("bad", parseRange(inp.value) === false);
    drawTable();
  });
  $("#browse-cols").addEventListener("keydown", (e) => {
    const inp = e.target.closest("[data-fin]");
    if (inp && e.key === "Escape") { toggleFilter(+inp.dataset.fin, false); $(`[data-fcol="${inp.dataset.fin}"]`).focus(); }
  });
  function renderBrowse() {
    renderCols();
    renderDev();
    $("#browse-filters").innerHTML = ["All", ...LEVELS].map((l) => `<button class="chip ${l === browseLevel ? "on" : ""}" data-bl="${esc(l)}">${esc(l)}</button>`).join("")
      + `<button class="chip" data-bl="__due">Due now</button><button class="chip" data-bl="__weak">Struggling</button>`;
    drawTable();
  }
  function drawTable() {
    const q = stripAll($("#search").value.trim().toLowerCase());
    let rows = WORDS.filter((w) => browseLevel === "All" || w.level === browseLevel
      || (browseLevel === "__due" && isDue(w)) || (browseLevel === "__weak" && P(w.id) && P(w.id).wrong > P(w.id).right / 2));
    if (q) rows = rows.filter((w) => stripAll(w.vi.toLowerCase()).includes(q) || w.en.toLowerCase().includes(q) || w.cat.toLowerCase().includes(q));
    const filters = activeFilters();
    filters.forEach(([f, [lo, hi]]) => { rows = rows.filter((w) => { const v = f.value(w); return v !== null && v >= lo && v <= hi; }); });
    $("#browse-count").textContent = `${rows.length} word${rows.length === 1 ? "" : "s"}${filters.length ? " (filtered)" : ""}`;
    const shown = rows.slice(0, 600);
    $("#browse-table tbody").innerHTML = shown.map((w) => {
      return `<tr><td>${speakBtn(w.vi)}</td><td class="vi">${esc(w.vi)}</td><td>${esc(w.en)}</td><td class="muted small">${esc(w.level)} · ${esc(w.cat)}</td>
        <td>${strengthCell(w)}</td>${ageCell(w)}${noteCell(w)}</tr>`;
    }).join("") + (rows.length > shown.length ? `<tr><td colspan="7" class="muted small">Showing first 600 — search to narrow down.</td></tr>` : "");
  }
  $("#browse-filters").addEventListener("click", (e) => {
    const b = e.target.closest("[data-bl]"); if (!b) return;
    browseLevel = b.dataset.bl;
    $$("#browse-filters .chip").forEach((c) => c.classList.toggle("on", c === b));
    drawTable();
  });
  $("#search").addEventListener("input", drawTable);

  // ---------- notes ----------
  // The user's own notes per word: store.notes[id] = { text, updated }. Text is Obsidian-style Markdown.
  const noteText = (id) => (store.notes[id] && store.notes[id].text) || "";
  const noteCount = () => Object.keys(store.notes).filter((id) => store.notes[id].text).length;
  const NOTE_MAX = 5000;

  // ----- Markdown, styled as you type (like Obsidian's Live Preview) -----
  // The editor's text is always exactly the Markdown source. Each line is a <div>; markers such as ** or #
  // sit in <span class="mk"> and are only shown on the line(s) being edited.
  const LIST_RE = /^([ \t]*)([-*+]|(\d{1,9})([.)]))[ \t]+(.*)$/;
  const LIST_PARTS = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+)(.*)$/;
  const HR_RE = /^ {0,3}([-*_])([ \t]*\1){2,}[ \t]*$/;
  const HEAD_RE = /^( {0,3}#{1,6}[ \t]+)(.*)$/;     // "#tag" without a space stays plain text, as in Obsidian

  // Inline: **bold** / __bold__, *italic* / _italic_, ==highlight==. Placeholders keep markers out of later
  // patterns; everything is escaped before the few tags we add, so typed HTML is shown as text.
  function mdInline(s) {
    const marks = [];
    const M = (x) => "" + (marks.push(x) - 1) + "";
    const T = (x) => "" + x + "";
    const t = s
      .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, (_, a) => M("**") + T("b") + a + T("/b") + M("**"))
      .replace(/(^|[^\p{L}\p{N}_])__(?=\S)(.+?)(?<=\S)__(?![\p{L}\p{N}_])/gu, (_, p, a) => p + M("__") + T("b") + a + T("/b") + M("__"))
      .replace(/==(?=\S)(.+?)(?<=\S)==/g, (_, a) => M("==") + T("h") + a + T("/h") + M("=="))
      .replace(/\*(?=\S)(.+?)(?<=\S)\*/g, (_, a) => M("*") + T("i") + a + T("/i") + M("*"))
      .replace(/(^|[^\p{L}\p{N}_])_(?=\S)(.+?)(?<=\S)_(?![\p{L}\p{N}_])/gu, (_, p, a) => p + M("_") + T("i") + a + T("/i") + M("_"));
    const TAG = { b: "strong", i: "em", h: "mark" };
    return esc(t)
      .replace(/(\d+)/g, (_, i) => `<span class="mk">${esc(marks[i])}</span>`)
      .replace(/(\/?)(\w)/g, (_, c, n) => `<${c}${TAG[n]}>`);
  }
  // What each line is, using its neighbours (a "---" or "===" under text makes that text a heading).
  function classifyLines(lines) {
    const kind = lines.map(() => ({ type: "p" }));
    lines.forEach((line, i) => {
      const k = kind[i];
      if (!line.trim()) { k.type = "blank"; return; }
      const under = i > 0 && kind[i - 1].type === "p" && line.match(/^ {0,3}(=+|-+)[ \t]*$/);
      if (under) {
        k.type = "setext";
        for (let j = i - 1; j >= 0 && kind[j].type === "p"; j--) kind[j] = { type: "h", level: under[1][0] === "=" ? 1 : 2, setext: true };
        return;
      }
      if (HR_RE.test(line)) { k.type = "hr"; return; }
      const h = line.match(HEAD_RE);
      if (h) { kind[i] = { type: "h", level: h[1].trim().length, m: h }; return; }
      const li = line.match(LIST_PARTS);
      if (li) kind[i] = { type: "li", m: li, ordered: /\d/.test(li[2]) };
    });
    return kind;
  }
  function renderLine(line, k) {
    let cls = "ln", html;
    if (k.type === "h") { cls += ` h h${k.level}`; html = k.setext ? mdInline(line) : `<span class="mk">${esc(k.m[1])}</span>${mdInline(k.m[2])}`; }
    else if (k.type === "hr") { cls += " hr"; html = `<span class="mk">${esc(line)}</span>`; }
    else if (k.type === "setext") { cls += " setext"; html = `<span class="mk keep">${esc(line)}</span>`; }
    else if (k.type === "li") {
      const [, ind, mark, gap, rest] = k.m;
      cls += " li";
      html = `<span class="ind">${esc(ind)}</span><span class="${k.ordered ? "num" : "bul"}">${esc(mark + gap)}</span>${mdInline(rest)}`;
    } else html = mdInline(line);
    return `<div class="${cls}">${html || "<br>"}</div>`;
  }

  // ----- the live editor -----
  const ed = (() => {
    const root = $("#note-text");
    let composing = false, hist = [], hi = -1, lastKind = "", lastT = 0;

    // Read the text back out of the DOM (also copes with whatever the browser produced mid-edit).
    function readLines(nodes) {
      const lines = []; let open = false;
      nodes.forEach((n) => {
        if (n.nodeType === 1 && n.tagName === "DIV") { lines.push(n.textContent); open = false; }
        else if (n.nodeType === 1 && n.tagName === "BR") { if (!open) lines.push(""); open = false; }
        else { if (!open) { lines.push(""); open = true; } lines[lines.length - 1] += n.textContent; }
      });
      return lines;
    }
    const clean = (s) => s.replace(/ /g, " ").replace(/​/g, "");
    const getText = () => clean(readLines([...root.childNodes]).join("\n"));
    function offsetOf(node, off) {
      const r = document.createRange();
      r.selectNodeContents(root);
      try { r.setEnd(node, off); } catch (e) { return 0; }
      return clean(readLines([...r.cloneContents().childNodes]).join("\n")).length;
    }
    function getSel() {
      const sel = window.getSelection();
      if (!sel.rangeCount || !root.contains(sel.anchorNode)) { const n = getText().length; return [n, n]; }
      const a = offsetOf(sel.anchorNode, sel.anchorOffset), b = offsetOf(sel.focusNode, sel.focusOffset);
      return [Math.min(a, b), Math.max(a, b)];
    }
    function pointAt(offset) {
      const divs = root.children;
      let left = offset;
      for (let i = 0; i < divs.length; i++) {
        const len = divs[i].textContent.length;
        if (left <= len || i === divs.length - 1) {
          const w = document.createTreeWalker(divs[i], NodeFilter.SHOW_TEXT);
          let n, last = null;
          while ((n = w.nextNode())) { last = n; if (left <= n.length) return [n, left]; left -= n.length; }
          return last ? [last, last.length] : [divs[i], 0];
        }
        left -= len + 1;
      }
      return [root, 0];
    }
    function setSel(a, b) {
      const sel = window.getSelection(), [an, ao] = pointAt(a), [bn, bo] = pointAt(b);
      sel.setBaseAndExtent(an, ao, bn, bo);
      markActive();
    }
    function render(text) {
      const lines = text.split("\n"), kind = classifyLines(lines);
      root.innerHTML = lines.map((l, i) => renderLine(l, kind[i])).join("");
      root.classList.toggle("empty", !text);
    }
    // Lines touched by the selection show their Markdown markers; all others look finished.
    function markActive() {
      const divs = [...root.children];
      let first = -1, last = -1;
      if (document.activeElement === root) {
        const sel = window.getSelection();
        if (sel.rangeCount && root.contains(sel.anchorNode)) {
          const [a, b] = getSel(), text = getText();
          first = text.slice(0, a).split("\n").length - 1;
          last = text.slice(0, b).split("\n").length - 1;
        }
      }
      divs.forEach((d, i) => d.classList.toggle("active", i >= first && i <= last));
    }
    function record(kind) {
      const [s, e] = getSel(), st = { text: getText(), s, e }, now = Date.now();
      if (hi >= 0 && hist[hi].text === st.text) { hist[hi] = st; return; }
      if (kind === "type" && lastKind === "type" && now - lastT < 1000 && hi > 0) hist[hi] = st;
      else { hist = hist.slice(0, hi + 1); hist.push(st); if (hist.length > 300) hist.shift(); hi = hist.length - 1; }
      lastKind = kind; lastT = now;
    }
    function restore(st) { render(st.text); setSel(st.s, st.e); changed(); lastKind = ""; }
    // After the browser edits the DOM: re-read the text, rebuild the lines, put the cursor back.
    function normalise(kind) {
      const [s, e] = getSel();
      let text = getText();
      if (text.length > NOTE_MAX) { if (hi >= 0) restore(hist[hi]); return; }
      render(text); setSel(s, e);
      record(kind); changed();
    }
    const changed = () => root.dispatchEvent(new CustomEvent("notechange"));

    // A textarea-like interface, so the list/format helpers work on this editor too.
    const api = {
      root,
      get value() { return getText(); },
      set value(v) { render(v); hist = []; hi = -1; lastKind = ""; record("load"); },
      get selectionStart() { return getSel()[0]; },
      get selectionEnd() { return getSel()[1]; },
      setSelectionRange(a, b) { setSel(a, b); },
      setRangeText(rep, s, e, mode) {
        const t = getText(), next = t.slice(0, s) + rep + t.slice(e);
        if (next.length > NOTE_MAX) return;
        render(next);
        if (mode === "select") setSel(s, s + rep.length); else setSel(s + rep.length, s + rep.length);
      },
      dispatchEvent() { record("cmd"); changed(); },  // helpers call this after editing
      focus() { root.focus(); },
      undo() { if (hi > 0) restore(hist[--hi]); },
      redo() { if (hi < hist.length - 1) restore(hist[++hi]); },
      insert(text) { const [s, e] = getSel(); api.setRangeText(text, s, e, "end"); api.dispatchEvent(); },
      markActive,
    };

    root.addEventListener("compositionstart", () => { composing = true; });
    root.addEventListener("compositionend", () => { composing = false; normalise("type"); });
    root.addEventListener("input", (e) => { if (!composing && !e.isComposing) normalise(/^delete/.test(e.inputType || "") ? "del" : "type"); });
    root.addEventListener("beforeinput", (e) => {
      const t = e.inputType || "";
      if (t === "historyUndo") { e.preventDefault(); api.undo(); }
      else if (t === "historyRedo") { e.preventDefault(); api.redo(); }
      else if (t.startsWith("format") || t === "insertFromDrop" || t === "insertParagraph" || t === "insertLineBreak") {
        e.preventDefault();
        if (t === "insertParagraph" || t === "insertLineBreak") api.insert("\n");
      }
    });
    // Plain text only on paste / copy / cut, so the stored note stays pure Markdown.
    root.addEventListener("paste", (e) => { e.preventDefault(); api.insert(clean((e.clipboardData.getData("text/plain") || "").replace(/\r\n?/g, "\n"))); });
    root.addEventListener("copy", (e) => { const [s, x] = getSel(); if (s === x) return; e.preventDefault(); e.clipboardData.setData("text/plain", getText().slice(s, x)); });
    root.addEventListener("cut", (e) => { const [s, x] = getSel(); if (s === x) return; e.preventDefault(); e.clipboardData.setData("text/plain", getText().slice(s, x)); api.setRangeText("", s, x, "end"); api.dispatchEvent(); });
    root.addEventListener("dragstart", (e) => e.preventDefault());
    document.addEventListener("selectionchange", () => { if (!$("#note-overlay").classList.contains("hidden")) markActive(); });
    root.addEventListener("blur", () => [...root.children].forEach((d) => d.classList.remove("active"))); // not editing: show it finished
    root.addEventListener("focus", markActive);
    return api;
  })();

  const PENCIL = `<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.21a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>`;
  function noteCell(w) {
    const n = noteText(w.id);
    const mark = n ? `<span class="note-mark has" title="${esc(n.length > 120 ? n.slice(0, 120) + "…" : n)}">Note</span>`
      : `<span class="note-mark" title="No note yet">—</span>`;
    return `<td class="note-cell">${mark}<button class="note-edit" data-note="${esc(w.id)}" title="${n ? "Edit note" : "Add a note"}" aria-label="${n ? "Edit" : "Add"} note for ${esc(w.vi)}">${PENCIL}</button></td>`;
  }
  let noteWord = null, noteOpener = null;
  const noteDirty = () => noteWord && ed.value !== noteText(noteWord.id);
  function openNote(w, opener) {
    noteWord = w; noteOpener = opener;
    $("#note-title").textContent = w.vi;
    $("#note-en").textContent = w.en;
    $("#note-confirm").classList.add("hidden");
    $("#note-overlay").classList.remove("hidden");
    document.body.classList.add("modal-open");
    ed.value = noteText(w.id);
    $("#note-status").textContent = noteText(w.id) ? "" : "No note yet";
    setTimeout(() => { ed.focus(); const n = ed.value.length; ed.setSelectionRange(n, n); }, 30);
  }
  function closeNote() {
    $("#note-overlay").classList.add("hidden");
    $("#note-overlay").classList.remove("confirming");
    $("#note-confirm").classList.add("hidden");
    document.body.classList.remove("modal-open");
    noteWord = null;
    if (noteOpener && document.contains(noteOpener)) noteOpener.focus();
  }
  function saveNote() {
    const id = noteWord.id, text = ed.value.trim(), had = !!noteText(id);
    // An empty note removes it. A deleted note keeps an empty entry with its time, so merging an older backup can't bring it back.
    if (text) store.notes[id] = { text, updated: Date.now() };
    else if (had) store.notes[id] = { text: "", updated: Date.now() };
    if (text || had) touch();
    const ok = save();
    closeNote();
    drawTable();                                          // refresh the Notes indicator
    const btn = $(`.note-edit[data-note="${id}"]`); if (btn) btn.focus();
    if (!ok) return toast("Couldn't save: browser storage is full. Export a backup from the Progress page.");
    toast(text ? "Đã lưu! Note saved." : had ? "Note removed." : "Nothing to save.");
  }
  // Leaving edit mode by the overlay, ×, Cancel or Esc: ask first if there are unsaved changes.
  function requestClose() {
    if (!noteDirty()) return closeNote();
    $("#note-confirm").classList.remove("hidden");
    $("#note-overlay").classList.add("confirming");
    $("#confirm-save").focus();
  }
  // Obsidian-style shortcuts: wrap the selection in a marker, or unwrap it if it's already wrapped.
  function wrapSelection(mark) {
    const t = ed, v = t.value;
    const a = t.selectionStart, b = t.selectionEnd, m = mark.length;
    if (v.slice(a - m, a) === mark && v.slice(b, b + m) === mark) {
      t.setRangeText(v.slice(a, b), a - m, b + m, "select");
    } else {
      t.setRangeText(mark + v.slice(a, b) + mark, a, b, "select");
      t.setSelectionRange(a + m, b + m);
    }
    t.dispatchEvent();
  }
  // List editing like Obsidian: Enter continues a list (or ends it on an empty item), Tab / Shift+Tab indent list lines.
  const lineAt = (v, pos) => { const s = v.lastIndexOf("\n", pos - 1) + 1; let e = v.indexOf("\n", pos); if (e < 0) e = v.length; return [s, e]; };
  const listItem = (line) => (HR_RE.test(line) ? null : line.match(LIST_RE));
  function continueList(t) {
    const v = t.value, a = t.selectionStart;
    if (a !== t.selectionEnd) return false;
    const [s, e] = lineAt(v, a), m = listItem(v.slice(s, e));
    if (!m || a < e - m[5].length) return false;          // only when the cursor is in the item's text
    if (!m[5].trim()) {                                   // empty item: step out one level, or end the list
      if (m[1]) { const cut = m[1].match(/^(\t| {1,4})/)[1].length; t.setRangeText("", s, s + cut, "end"); t.setSelectionRange(a - cut, a - cut); }
      else t.setRangeText("", s, e, "end");
    } else {
      const marker = m[3] ? `${+m[3] + 1}${m[4]}` : m[2];
      t.setRangeText(`\n${m[1]}${marker} `, a, a, "end");
    }
    t.dispatchEvent();
    return true;
  }
  function indentList(t, outdent) {
    const v = t.value, a = t.selectionStart, b = t.selectionEnd;
    const s = lineAt(v, a)[0], e = lineAt(v, b > a && v[b - 1] === "\n" ? b - 1 : b)[1];
    const lines = v.slice(s, e).split("\n");
    if (!listItem(lines[0])) return false;               // Tab behaves normally outside lists
    let da = 0, db = 0;
    const next = lines.map((l, i) => {
      if (!outdent) { if (i === 0) da = 1; db += 1; return "\t" + l; }
      const m = l.match(/^(\t| {1,4})/); if (!m) return l;
      if (i === 0) da = -m[1].length; db -= m[1].length; return l.slice(m[1].length);
    });
    t.setRangeText(next.join("\n"), s, e, "end");
    t.setSelectionRange(Math.max(s, a + da), Math.max(s, b + db));
    t.dispatchEvent();
    return true;
  }
  $("#browse-table").addEventListener("click", (e) => {
    const b = e.target.closest("[data-note]"); if (!b) return;
    const w = BY_ID.get(b.dataset.note); if (w) openNote(w, b);
  });
  ed.root.addEventListener("notechange", () => {
    $("#note-status").textContent = noteDirty() ? "Unsaved changes" : "";
  });
  $("#note-overlay").addEventListener("mousedown", (e) => {
    if (e.target !== e.currentTarget) return;           // only clicks on the dark backdrop itself
    if (!$("#note-confirm").classList.contains("hidden")) return;
    requestClose();
  });
  $("#note-close").onclick = requestClose;
  $("#note-cancel").onclick = requestClose;
  $("#note-save").onclick = saveNote;
  $("#confirm-save").onclick = saveNote;
  $("#confirm-discard").onclick = closeNote;
  $("#confirm-back").onclick = () => { $("#note-confirm").classList.add("hidden"); $("#note-overlay").classList.remove("confirming"); ed.focus(); };
  $("#note-overlay").addEventListener("keydown", (e) => {
    const confirming = !$("#note-confirm").classList.contains("hidden");
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (e.key === "Escape") { e.preventDefault(); if (confirming) $("#confirm-back").click(); else requestClose(); return; }
    if (confirming) { if (e.key === "Tab") trapTab(e, $("#note-confirm")); return; }
    if (mod && e.key === "Enter") { e.preventDefault(); saveNote(); return; }
    if (e.target === ed.root && !e.altKey && !e.isComposing) {
      if (mod && k === "z") { e.preventDefault(); return e.shiftKey ? ed.redo() : ed.undo(); }
      if (mod && k === "y") { e.preventDefault(); return ed.redo(); }
      if (mod && k === "b" && !e.shiftKey) { e.preventDefault(); return wrapSelection("**"); }
      if (mod && k === "i" && !e.shiftKey) { e.preventDefault(); return wrapSelection("*"); }
      if (mod && k === "h" && e.shiftKey) { e.preventDefault(); return wrapSelection("=="); }
      if (mod && k === "u") { e.preventDefault(); return; }          // no underline in Markdown
      if (e.key === "Enter" && !mod) { e.preventDefault(); if (e.shiftKey || !continueList(ed)) ed.insert("\n"); return; }
      if (e.key === "Tab" && !mod && indentList(ed, e.shiftKey)) { e.preventDefault(); return; }
    }
    if (e.key === "Tab") trapTab(e, $(".note-window"));
  });
  // Keep keyboard focus inside an open window.
  function trapTab(e, box) {
    const f = $$("button, input, select, textarea, [tabindex='0'], [contenteditable='true']", box).filter((el) => el.offsetParent !== null && !el.disabled);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  // Strength column: 7 dots, or the raw score (stability in days) when Settings → Word strength = raw.
  function strengthCell(w) {
    const cls = classOf(w), tip = esc(strengthTip(w));
    if (rawStrength()) {
      const p = P(w.id);
      const txt = !p ? "—" : p.s < 1 ? `${Math.max(1, Math.round(p.s * 24))} h` : `${p.s < 10 ? p.s.toFixed(1) : Math.round(p.s)} d`;
      return `<span class="raw ${cls}" title="${tip}">${txt}</span>`;
    }
    const b = strength(w);
    const dots = Array.from({ length: MAX_BOX }, (_, i) => `<i class="${i < b ? "on" : ""}"></i>`).join("");
    return `<span class="dots ${cls}" title="${tip}">${dots}</span>`;
  }
  // My Lexicon tooltip: "Confident · stable ~12 days · 94% recall now"
  const CLASS_NAME = { new: "New", unconfident: "Unconfident", confident: "Confident", mastered: "Mastered" };
  function strengthTip(w) {
    const p = P(w.id);
    if (!p) return "New — not practised yet";
    const s = p.s, days = s < 1 ? `${Math.max(1, Math.round(s * 24))} hours` : `${Math.round(s)} day${Math.round(s) === 1 ? "" : "s"}`;
    return `${CLASS_NAME[classOf(w)]} · stable ~${days} · ${Math.round(SRS.recallNow(p) * 100)}% recall now`;
  }

  // ---------- stats ----------
  function renderStats() {
    const seen = WORDS.filter((w) => !isNew(w));
    const mastered = seen.filter((w) => classOf(w) === "mastered");
    const right = seen.reduce((a, w) => a + P(w.id).right, 0), tot = seen.reduce((a, w) => a + P(w.id).seen, 0);
    const tiles = [
      [WORDS.length, "words in deck"], [seen.length, "words seen"], [mastered.length, "mastered"],
      [tot ? Math.round((right / tot) * 100) + "%" : "–", "overall accuracy"], [streak() + " 🔥", "day streak"], [WORDS.filter(isDue).length, "due now"],
    ];
    $("#stat-tiles").innerHTML = tiles.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join("");
    $("#level-bars").innerHTML = LEVELS.map((l) => {
      const ws = WORDS.filter((w) => w.level === l);
      const n = { new: 0, unconfident: 0, confident: 0, mastered: 0 };
      ws.forEach((w) => n[classOf(w)]++);
      const pc = (x) => (x / ws.length) * 100;
      return `<div class="lbar"><div class="lbar-label"><b>${esc(l)}</b><span class="muted small">${n.mastered} mastered · ${n.confident} confident · ${n.unconfident} unconfident · ${n.new} new</span></div>
        <div class="stack"><i class="m" style="width:${pc(n.mastered)}%"></i><i class="c" style="width:${pc(n.confident)}%"></i><i class="l" style="width:${pc(n.unconfident)}%"></i></div></div>`;
    }).join("") + `<div class="legend"><span><i class="m"></i>mastered (stable 30+ days)</span><span><i class="c"></i>confident (7+ days)</span><span><i class="l"></i>unconfident</span><span><i></i>new</span></div>`;
    const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (13 - i)); return d; });
    const vals = days.map((d) => store.history[d.toLocaleDateString("en-CA")] || 0);
    const max = Math.max(10, ...vals);
    renderDataStatus();
    $("#history").innerHTML = days.map((d, i) => `<div class="col" title="${d.toDateString()}: ${vals[i]} reviews">
      <span class="v">${vals[i] || ""}</span><i style="height:${(vals[i] / max) * 100}%"></i>
      <span class="d">${d.toLocaleDateString("en-AU", { weekday: "narrow" })}</span></div>`).join("");
  }
  // ---------- your data: backups, import, reminders ----------
  // Backup file: { app: "hoc-tu", format: 3, exportedAt, progress, history, notes, settings }.
  // Format 3 added stability (progress[id].s, .lapsed). Format 2 and older backups (plain dump of the store, no "format")
  // can still be imported: their stability is worked out from the box.
  const BACKUP_FORMAT = 3;
  const BACKUP_EVERY = 7 * DAY;           // remind after a week of changes that aren't in a backup
  const SNOOZE = 2 * DAY;
  const STORAGE_BUDGET = 2500000;         // characters; a cautious estimate of the browser's ~5 MB localStorage limit
  const storageUsed = () => { try { return (localStorage.getItem(KEY) || JSON.stringify(store)).length; } catch (e) { return JSON.stringify(store).length; } };
  const storagePct = () => Math.min(100, (storageUsed() / STORAGE_BUDGET) * 100);
  const fmtDate = (t) => new Date(t).toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const daysAgo = (t) => { const d = calDay(Date.now()) - calDay(t); return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  const fileStamp = () => { const d = new Date(); return `${today()}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`; };
  function exportBackup(prefix) {
    const data = { app: "hoc-tu", format: BACKUP_FORMAT, exportedAt: new Date().toISOString(),
      progress: store.progress, history: store.history, notes: store.notes, settings: store.settings };
    download(`${prefix || "hoc-tu-backup"}-${fileStamp()}.json`, JSON.stringify(data, null, 1), "application/json");
    Object.assign(store.meta, { lastBackup: Date.now(), since: 0, snoozeUntil: 0 });
    save(); renderBackupBanner();
    if (current.view === "stats") renderDataStatus();
  }

  // Check a backup file and turn it into clean data. Throws with a readable message if it isn't one.
  function readBackup(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("That file isn't a Học Từ backup.");
    if (data.app && data.app !== "hoc-tu") throw new Error("That file isn't a Học Từ backup.");
    if (data.format > BACKUP_FORMAT) throw new Error("That backup was made by a newer version of Học Từ.");
    if (!data.progress || typeof data.progress !== "object") throw new Error("That file isn't a Học Từ backup.");
    let raw = data.progress;
    const keys = Object.keys(raw);
    if (keys.length && keys.every((k) => /^\d{1,5}$/.test(k))) {           // very old backups keyed by row number
      const moved = {}; keys.forEach((k) => { const w = WORDS[+k]; if (w) moved[w.id] = raw[k]; }); raw = moved;
    }
    const num = (x) => (Number.isFinite(+x) && +x >= 0 ? +x : 0);
    const progress = {};
    Object.keys(raw).forEach((id) => {
      const p = raw[id];
      if (!p || typeof p !== "object" || !Number.isFinite(+p.box)) return;
      const s = num(p.s) > 0 ? Math.min(num(p.s), SRS.CONFIG.maxS) : SRS.sFromBox(p.box);
      progress[id] = { s, box: SRS.boxFor(s), due: num(p.due), seen: num(p.seen), right: num(p.right), wrong: num(p.wrong) };
      if (num(p.last)) progress[id].last = num(p.last);
      if (num(p.lapsed)) progress[id].lapsed = num(p.lapsed);
    });
    const history = {};
    Object.keys(data.history || {}).forEach((d) => { if (/^\d{4}-\d{2}-\d{2}$/.test(d) && num(data.history[d])) history[d] = num(data.history[d]); });
    const exported = Date.parse(data.exportedAt);
    return { progress, history, notes: normaliseNotes(data.notes, 0), hasNotes: !!data.notes,
      settings: data.settings && typeof data.settings === "object" ? data.settings : {}, exportedAt: Number.isFinite(exported) ? exported : 0 };
  }
  // "Newest wins" merge: per word for progress (by last review), per note (by last edit), per day for history (higher count).
  function planMerge(b) {
    const plan = { progress: [], notes: [], history: [] };
    Object.keys(b.progress).forEach((id) => {
      const mine = store.progress[id];
      if (!mine || (b.progress[id].last || 0) > (mine.last || 0)) plan.progress.push(id);
    });
    Object.keys(b.notes).forEach((id) => {
      const mine = store.notes[id], theirs = b.notes[id];
      if (mine ? theirs.updated > mine.updated && theirs.text !== mine.text : theirs.text) plan.notes.push(id);
    });
    Object.keys(b.history).forEach((d) => { if (b.history[d] > (store.history[d] || 0)) plan.history.push(d); });
    return plan;
  }
  function applyMerge(b, plan) {
    plan.progress.forEach((id) => { store.progress[id] = b.progress[id]; });
    plan.notes.forEach((id) => { store.notes[id] = b.notes[id]; });
    plan.history.forEach((d) => { store.history[d] = b.history[d]; });
    if (plan.progress.length || plan.notes.length || plan.history.length) touch();
  }
  function applyReplace(b) {
    store.progress = b.progress;
    store.history = b.history;
    if (b.hasNotes) store.notes = b.notes;             // a backup from before notes existed leaves your notes alone
    store.settings = Object.assign(store.settings, b.settings);
    Object.assign(store.meta, { since: 0, snoozeUntil: 0 }); // this device now matches the backup file
  }

  // ---------- small dialog (import preview, reset) ----------
  let dlgResolve = null, dlgOpener = null;
  function ask(title, html, buttons) {
    dlgOpener = document.activeElement;
    $("#dlg-title").textContent = title;
    $("#dlg-body").innerHTML = html;
    $("#dlg-buttons").innerHTML = buttons.map((b, i) => `<button class="${b.cls}" data-dlg="${i}">${esc(b.label)}</button>`).join("");
    $("#dlg-overlay").classList.remove("hidden");
    document.body.classList.add("modal-open");
    setTimeout(() => $("#dlg-buttons button").focus(), 30);
    return new Promise((res) => { dlgResolve = (i) => res(i === null ? null : buttons[i].value); });
  }
  function closeDlg(i) {
    $("#dlg-overlay").classList.add("hidden");
    document.body.classList.remove("modal-open");
    const r = dlgResolve; dlgResolve = null;
    if (dlgOpener && document.contains(dlgOpener)) dlgOpener.focus();
    if (r) r(i);
  }
  $("#dlg-buttons").addEventListener("click", (e) => { const b = e.target.closest("[data-dlg]"); if (b) closeDlg(+b.dataset.dlg); });
  $("#dlg-overlay").addEventListener("mousedown", (e) => { if (e.target === e.currentTarget) closeDlg(null); });
  $("#dlg-overlay").addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); closeDlg(null); }
    if (e.key === "Tab") trapTab(e, $("#dlg-overlay .dlg"));
  });

  $("#export").onclick = () => { exportBackup(); toast("Backup downloaded. Keep it somewhere safe."); };
  $("#import").onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = "";     // so picking the same file again still works
    if (!f) return;
    let b;
    try { b = readBackup(JSON.parse(await f.text())); }
    catch (err) { return toast(err instanceof SyntaxError ? "That file isn't a Học Từ backup." : err.message); }
    const plan = planMerge(b);
    const nNotes = Object.keys(b.notes).filter((id) => b.notes[id].text).length;
    const changes = plan.progress.length + plan.notes.length;
    const html = `<p>${b.exportedAt ? `Backup from <b>${esc(fmtDate(b.exportedAt))}</b>` : "An older backup (no date saved)"}, containing:</p>
      <ul class="dlg-list"><li>progress for <b>${plural(Object.keys(b.progress).length, "word")}</b></li>
        <li><b>${b.hasNotes ? plural(nNotes, "note") : "no notes"}</b></li><li>review history for <b>${plural(Object.keys(b.history).length, "day")}</b></li></ul>
      <p><b>Merge</b> (recommended) keeps the newest version of each word and note.
        ${changes ? `It would add or update <b>${plural(plan.progress.length, "word")}</b> and <b>${plural(plan.notes.length, "note")}</b>.` : "Everything in it is already here or older, so nothing would change."}
        Nothing newer on this device is lost.</p>
      <p><b>Replace</b> makes this device match the backup exactly. A safety copy of your current data downloads first.</p>`;
    const choice = await ask("Import backup", html, [
      { label: "Merge", cls: "primary", value: "merge" }, { label: "Replace", cls: "danger", value: "replace" }, { label: "Cancel", cls: "ghost", value: null }]);
    if (choice === "merge") {
      applyMerge(b, plan);
      save(); renderStats(); toast(changes ? `Merged: ${plural(plan.progress.length, "word")} and ${plural(plan.notes.length, "note")} updated.` : "Nothing to merge. You're already up to date.");
    } else if (choice === "replace") {
      exportBackup("hoc-tu-safety-before-import");
      applyReplace(b);
      save(); renderStats(); toast("Replaced with the backup. A safety copy of your old data was downloaded.");
    }
  };
  $(".file-btn").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#import").click(); } });
  $("#reset").onclick = async () => {
    const ok = await ask("Reset all progress?", `<p>This clears practice progress and review history for every word. Your <b>notes</b> and settings are kept.</p>
      <p>A safety copy downloads first, so you can undo this by importing it.</p>`,
      [{ label: "Reset progress", cls: "danger", value: true }, { label: "Cancel", cls: "ghost", value: null }]);
    if (!ok) return;
    exportBackup("hoc-tu-safety-before-reset");
    store.progress = {}; store.history = {}; save(); renderStats(); toast("Progress reset. A safety copy was downloaded.");
  };

  // Notes as one Markdown file for Obsidian: # level, ## topic, then a callout per word holding the note.
  $("#export-notes").onclick = () => {
    const tree = new Map(); let count = 0;
    WORDS.forEach((w) => {
      const t = noteText(w.id); if (!t) return;
      if (!tree.has(w.level)) tree.set(w.level, new Map());
      const cats = tree.get(w.level);
      if (!cats.has(w.cat)) cats.set(w.cat, []);
      cats.get(w.cat).push(w); count++;
    });
    const orphans = noteCount() - count;                   // notes for words no longer in the spreadsheet
    if (!count) return toast("You don't have any notes yet. Add one from My Lexicon.");
    const lines = ["# Học Từ notes", "", `Exported ${today()} · ${plural(count, "note")}`, ""];
    tree.forEach((cats, level) => {
      lines.push(`## ${level}`, "");
      cats.forEach((ws, cat) => {
        lines.push(`### ${cat}`, "");
        ws.forEach((w) => {
          lines.push(`> [!note] ${w.vi} — ${w.en}`);
          noteText(w.id).split(/\r?\n/).forEach((l) => lines.push(l ? `> ${l}` : ">"));
          lines.push("");
        });
      });
    });
    download(`hoc-tu-notes-${today()}.md`, lines.join("\n"), "text/markdown");
    toast(`Exported ${plural(count, "note")} for Obsidian.` + (orphans > 0 ? ` (${orphans} for removed words skipped.)` : ""));
  };

  function renderDataStatus() {
    const m = store.meta, pct = storagePct();
    $("#data-status").innerHTML = [
      `Last backup: <b>${m.lastBackup ? esc(daysAgo(m.lastBackup)) : "never"}</b>`,
      `<b>${plural(noteCount(), "note")}</b>`,
      `Storage: <b class="${pct >= 80 ? "warn" : ""}">${pct < 1 ? "under 1" : Math.round(pct)}% used</b>`,
    ].join(" · ");
  }

  // Banner at the top of the app: save failed, storage nearly full, or a backup is due.
  function backupNeed() {
    const m = store.meta, now = Date.now();
    if (saveFailed) return { kind: "fail" };
    const pct = storagePct();
    if (pct >= 80 && now >= m.snoozeUntil) return { kind: "full", pct };
    if (m.since && now - m.since >= BACKUP_EVERY && now >= m.snoozeUntil) return { kind: "due" };
    return null;
  }
  function renderBackupBanner() {
    const el = $("#backup-banner");
    if (!el) return;
    const need = $("#view-play").classList.contains("active") ? null : backupNeed();   // never interrupt a practice session
    el.classList.toggle("hidden", !need);
    if (!need) return;
    const m = store.meta;
    const msg = need.kind === "fail" ? "<b>Your browser's storage is full, so new changes aren't being saved.</b> Export a backup now, then shorten some long notes to free up space."
      : need.kind === "full" ? `<b>Storage is ${Math.round(need.pct)}% full.</b> Export a backup so nothing gets lost if it fills up.`
      : `<b>Time for a backup.</b> ${m.lastBackup ? `Your last one was ${esc(daysAgo(m.lastBackup))}` : "You haven't made one yet"}, and you've studied since then.`;
    el.className = "backup-banner " + (need.kind === "fail" ? "bad" : "");
    el.innerHTML = `<span>${msg}</span><span class="row gap"><button class="primary" data-bk="export">Export backup</button>`
      + (need.kind === "fail" ? "" : `<button class="ghost" data-bk="later">Remind me later</button>`) + `</span>`;
  }
  $("#backup-banner").addEventListener("click", (e) => {
    const b = e.target.closest("[data-bk]"); if (!b) return;
    if (b.dataset.bk === "export") { exportBackup(); toast("Backup downloaded. Keep it somewhere safe."); }
    else { store.meta.snoozeUntil = Date.now() + SNOOZE; save(); renderBackupBanner(); }
  });

  // ---------- toast ----------
  let toastT;
  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 3200);
  }

  // ---------- go ----------
  if (!WORDS.length) {
    $("#app").innerHTML = `<div class="panel"><h2>No words loaded</h2><p>Run <code>python scripts/build_words.py your_file.xlsx</code> to create <code>data/words.js</code>.</p></div>`;
  } else {
    if (!LEVELS.includes(store.settings.level) && store.settings.level !== "All") store.settings.level = LEVELS[0];
    show("home");
  }
  window.__hocTu = { check, grade, store, GAMES, undoLast, get session() { return session; }, daysSince: (vi) => { const w = WORDS.find((x) => x.vi === String(vi).normalize("NFC")); return w ? daysSince(w) : undefined; }, setDevOffset: (n) => DEV ? setDevOffset(n) : "open the app with ?dev first" }; // handy for debugging in the console
})();
