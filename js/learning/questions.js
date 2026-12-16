/* Turns a meaning into a fair question. Games show what they're given here and never read the words themselves.
   A game says what it asks for in its format: "flip" | "options" | "typed" | "tones" | "pairs". */
(function () {
  "use strict";
  const HT = window.HocTu, { entries, meanings } = HT, { label, conflicts, sharesGloss, hasGloss, needsMeaning, others } = meanings;
  const { trueElsewhere } = HT.answers, { shuffle, toneVariants } = window.Tones;
  const OPTIONS = 3;      // wrong options to aim for. Fewer is fine: the strength model gives less credit for fewer choices.
  const TILE_MAX = 40;    // the longest explanation that fits on a Match pairs tile
  const flip = (side) => (side === "vi-en" ? "en-vi" : "vi-en");

  // Wrong options: same topic first, then topics with the same parent, the same level, anywhere.
  // None of them may be right too, and no two may be the same.
  function wrongOptions(w, n, side) {
    const topic = entries.topicOf(w), parent = entries.parentOf(topic), level = entries.levelOf(w);
    const nearness = (x) => (topic && entries.topicOf(x) === topic ? 0 : parent && entries.parentOf(entries.topicOf(x)) === parent ? 1
      : level && entries.levelOf(x) === level ? 2 : 3);
    const groups = [[], [], [], []];
    // English options are all translations or all explanations, or the odd one out would stand out.
    entries.all().forEach((x) => { if (x !== w && !needsMeaning(x) && (side === "en-vi" || hasGloss(x) === hasGloss(w))) groups[nearness(x)].push(x); });
    const picks = [];
    for (const g of groups) {
      if (picks.length >= n) break;
      for (const x of shuffle(g)) {
        if (picks.length >= n) break;
        if (!conflicts(w, x) && !picks.some((p) => conflicts(p, x))) picks.push(x);
      }
    }
    return picks;
  }
  // Text for a set of English options or tiles. Explanations appear only when they're needed to tell two apart.
  function englishOptions(ws) {
    const explain = ws.some((a, i) => ws.some((b, j) => i < j && sharesGloss(a, b)));
    return ws.map((w) => { const l = label(w); return { id: w.id, text: l.text, explain: explain ? l.explain : "" }; });
  }

  // One side of one card, or { not: why } if it can't be a fair question.
  function trySide(w, format, side) {
    const q = { w, side, hint: "", notice: "", options: null };
    if (side === "vi-en") {
      const more = others(w), topic = entries.topicOf(w);
      if (more.length) {
        if (!topic || more.some((m) => entries.topicOf(m) === topic)) return { not: "This word has several meanings, so it's asked from the English" };
        q.hint = `1 of ${more.length + 1} meanings · ${entries.topicName(w)}`; // the topic, never the explanation: that could give it away
      }
      if (format === "typed" && !hasGloss(w)) return { not: "No direct translation, so type the Vietnamese" };
      q.ask = { lang: "vi", text: w.vi, explain: "" };
    } else {
      const l = label(w);
      q.ask = { lang: "en", text: l.text, explain: l.explain };
    }
    if (format === "options") {
      const wrong = wrongOptions(w, OPTIONS, side);
      if (!wrong.length) return { not: side === "vi-en" ? "Asked from the English, because nothing else fits as a wrong answer" : "Asked from the Vietnamese, because nothing else fits as a wrong answer" };
      const all = shuffle([w, ...wrong]);
      q.options = side === "vi-en" ? englishOptions(all) : all.map((x) => ({ id: x.id, text: x.vi, explain: "" }));
    }
    if (format === "tones") {
      const wrong = toneVariants(w.vi, OPTIONS + 2).filter((v) => !trueElsewhere(meanings.norm(v), w, "vi")).slice(0, OPTIONS);
      if (wrong.length < OPTIONS) return { not: "Not enough tones to choose from" };
      q.options = shuffle([{ id: w.id, text: w.vi, explain: "" }, ...wrong.map((v) => ({ id: null, text: v, explain: "" }))]);
    }
    return q;
  }
  // The question for a card: the chosen side if it's fair, otherwise the other side with a notice, otherwise null (skip the card).
  // { w, side, ask: { lang, text, explain }, hint, notice, options: [{ id, text, explain }] | null }
  function buildQuestion(w, game, side) {
    if (needsMeaning(w)) return null;
    const format = game.format;
    if (format === "tones") side = "en-vi";
    const first = trySide(w, format, side);
    if (!first.not) return first;
    if (format === "tones") return null;
    const second = trySide(w, format, flip(side));
    return second.not ? null : Object.assign(second, { notice: first.not });
  }
  function canAsk(w, game) {
    if (game.format !== "pairs") return !!buildQuestion(w, game, "vi-en");
    return !needsMeaning(w) && (hasGloss(w) || label(w).text.length <= TILE_MAX);
  }
  // Take up to n words that can share a Match pairs round out of the queue. The others wait for a later round.
  function takeRound(queue, n) {
    const ws = [];
    for (let i = 0; i < queue.length && ws.length < n;) {
      if (ws.some((x) => conflicts(x, queue[i]))) i++; else ws.push(...queue.splice(i, 1));
    }
    const english = englishOptions(ws);
    return ws.map((w, i) => ({ w, vi: w.vi, en: english[i] }));
  }

  HT.questions = { buildQuestion, canAsk, takeRound };
})();
