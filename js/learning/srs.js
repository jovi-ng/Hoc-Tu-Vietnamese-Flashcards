/* Học Từ — word strength model (spaced repetition).
   Pure functions, no DOM: learning/progress.js calls SRS.update() for every graded answer.

   Each word has a stability `s` in days: how long until the chance of recalling it drops to 90%.
   - Forgetting curve: R(t) = 1 / (1 + t / (9·s)), so R = 0.9 exactly when t = s. A word is due when t = s.
   - Box (dots, 0–7) and class (unconfident / confident / mastered) are read off `s`. They never depend on a game.
   - `lapsed` (time of a first miss on a confident word) stays until a correct answer at least half a day later.
   - Games only describe the evidence an answer gives: a task kind (spot, reveal, build, produce) and a credit c (0–1).
   See dev-notes/Reference/Strength and spaced repetition.md for the reasoning. */
(function () {
  "use strict";
  const DAY = 86400000;

  const CONFIG = {
    intervals: [0, 1, 3, 7, 14, 30, 60, 120], // box k ⇔ s ≥ intervals[k] (days)
    confidentAt: 7,     // s ≥ 7 days → confident (box 3+)
    masteredAt: 30,     // s ≥ 30 days → mastered (box 5+)
    passCredit: 0.5,    // credit ≥ this counts as a correct answer
    relearnMs: 10 * 60000, // after a miss, ask again in 10 minutes
    lapseCheckDays: 1,  // after a first miss on a confident word, check it again ~1 day later before trusting it
    maxS: 3650,
    gain: {
      a: 1.6,           // s' = s · (1 + a · m · g(R) · s^-decay)
      decay: 0.15,      // diminishing returns for already-stable words
      k: 3,             // spacing effect steepness: g(R) = (e^(k(1−R)) − 1) / (e^(0.1k) − 1)
      gMax: 3,
    },
    loss: {
      unconfidentKeep: 0.3, unconfidentMax: 0.5, // s < confidentAt: s' = min(0.3·s, 0.5)
      slipKeep: 0.75,   // confident word missed while R was high: probably a slip
      forgotKeep: 0.35, // confident word missed while overdue: really forgotten
      lapseTo: 0.5,     // second miss in a row → back to unconfident
      minS: 0.1,
    },
    newFail: 0.2,       // first ever answer wrong
    // Task kinds. weight = how much a full-credit answer counts. ceiling = highest s this kind can reach.
    // first = starting s (days) for a correct first answer, scaled by credit and modifiers.
    kinds: {
      spot:    { label: "Spot",    weight: 0.5, guess: true, ceiling: 14,   first: 0.75 }, // recognition: pick from options
      reveal:  { label: "Reveal",  weight: 1.0,               ceiling: null, first: 2 },    // self-rated recall (flashcards)
      build:   { label: "Build",   weight: 0.7,               ceiling: 29,   first: 1 },    // assemble from given pieces
      produce: { label: "Produce", weight: 1.0,               ceiling: null, first: 2 },    // type or say it from nothing
    },
    ratingCredit: [0, 0.5, 0.8, 1.0], // Reveal: Again, Hard, Good, Easy
    modifiers: { answerInEnglish: 0.8, audioPrompt: 1.1, adjustMin: 0.8, adjustMax: 1.2 },
  };

  const round2 = (x) => Math.round(x * 100) / 100;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  function retrievability(s, elapsedDays) {
    if (!(s > 0)) return 0;
    return 1 / (1 + Math.max(0, elapsedDays) / (9 * s));
  }
  // Recall chance right now for a progress entry (1 for a word never reviewed).
  function recallNow(p, now) {
    if (!p || !(p.s > 0)) return 1;
    return retrievability(p.s, ((now || Date.now()) - (p.last || 0)) / DAY);
  }
  function boxFor(s) {
    const iv = CONFIG.intervals;
    let b = 0;
    for (let k = 0; k < iv.length; k++) if (s >= iv[k]) b = k;
    return b;
  }
  // "new" | "unconfident" | "confident" | "mastered"
  function classOf(p) {
    if (!p) return "new";
    const s = p.s > 0 ? p.s : CONFIG.intervals[p.box] || 0;
    return s >= CONFIG.masteredAt ? "mastered" : s >= CONFIG.confidentAt ? "confident" : "unconfident";
  }
  // Stability for an entry saved before this model existed (only had a Leitner box).
  const sFromBox = (box) => Math.max(0.5, CONFIG.intervals[clamp(Math.round(+box) || 0, 0, CONFIG.intervals.length - 1)]);

  // How much a correct answer of this kind counts (before the spacing effect).
  function weightFor(o) {
    const kind = CONFIG.kinds[o.kind];
    if (!kind) throw new Error("Unknown task kind: " + o.kind);
    let m = kind.weight * clamp(o.c, 0, 1);
    if (kind.guess) m *= o.options > 1 ? 1 - 1 / o.options : 0; // pure-chance evidence is worth less
    if (o.answerLang === "en") m *= CONFIG.modifiers.answerInEnglish;
    if (o.prompt === "audio") m *= CONFIG.modifiers.audioPrompt;
    if (o.adjust) m *= clamp(o.adjust, CONFIG.modifiers.adjustMin, CONFIG.modifiers.adjustMax);
    return m;
  }
  function spacing(R) {
    const { k, gMax } = CONFIG.gain;
    return Math.min(gMax, (Math.exp(k * (1 - R)) - 1) / (Math.exp(0.1 * k) - 1));
  }

  /* Apply one answer to a progress entry and return the new entry (the input is not changed).
     o = { kind, c (0–1 credit), options?, answerLang?: "vi"|"en", prompt?: "text"|"audio", adjust? }
     Returns { p, ok, before, after } where before/after are classes. */
  function update(prev, o, now) {
    now = now || Date.now();
    const kind = CONFIG.kinds[o.kind];
    if (!kind) throw new Error("Unknown task kind: " + o.kind);
    const c = clamp(+o.c || 0, 0, 1);
    const ok = c >= CONFIG.passCredit;
    const p = prev ? Object.assign({}, prev) : { box: 0, due: 0, seen: 0, right: 0, wrong: 0 };
    const isNew = !prev;
    if (!isNew && !(p.s > 0)) p.s = sFromBox(p.box);
    const before = isNew ? "new" : classOf(p);
    const R = isNew ? 1 : recallNow(p, now);
    const L = CONFIG.loss;
    let s = p.s;

    p.seen = (p.seen || 0) + 1;
    if (ok) {
      p.right = (p.right || 0) + 1;
      const m = weightFor(o);
      if (isNew) s = Math.max(0.25, kind.first * (m / kind.weight)); // credit × modifiers, guess-adjusted
      else s = s * (1 + CONFIG.gain.a * m * spacing(R) * Math.pow(s, -CONFIG.gain.decay));
      if (kind.ceiling != null && s > kind.ceiling) s = Math.max(p.s || 0, kind.ceiling);
      if (p.lapsed && (now - p.lapsed) / DAY < CONFIG.lapseCheckDays / 2) {
        // Right after a miss you've just seen the answer, so this proves little: check again tomorrow.
        p.due = now + Math.min(s, CONFIG.lapseCheckDays) * DAY;
      } else {
        delete p.lapsed;
        p.due = now + s * DAY;
      }
    } else {
      p.wrong = (p.wrong || 0) + 1;
      if (isNew) s = CONFIG.newFail;
      else {
        const confident = s >= CONFIG.confidentAt;
        const keep = confident ? clamp(L.forgotKeep + 0.8 * (R - 0.5), L.forgotKeep, L.slipKeep) : L.unconfidentKeep;
        if (c > 0) {
          // Partial credit (e.g. right letters, wrong tones): a smaller loss, and it never counts as a lapse.
          s = s * (keep + c * (1 - keep));
        } else if (confident && p.lapsed) {
          s = L.lapseTo;                       // second miss in a row: it really is forgotten
          delete p.lapsed;
        } else if (confident) {
          s = s * keep; p.lapsed = now;        // first miss: maybe a slip, keep most of it (time of the miss)
        } else {
          s = Math.min(s * keep, L.unconfidentMax);
        }
        s = Math.max(L.minS, s);
      }
      p.due = now + CONFIG.relearnMs;
    }
    p.s = round2(clamp(s, L.minS, CONFIG.maxS));
    p.box = boxFor(p.s);
    p.last = now;
    return { p, ok, before, after: classOf(p) };
  }

  window.SRS = { CONFIG, DAY, update, retrievability, recallNow, boxFor, classOf, sFromBox, weightFor };
})();
