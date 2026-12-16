/* What a meaning says: its glosses, its explanation, how it looks on a card, and whether two meanings could answer the same question.
   Works for a word with no gloss, no explanation, no level or no topic. The rules: docs/data-model-v2.md. */
(function () {
  "use strict";
  const HT = window.HocTu, { entries, events } = HT;
  const SYNONYMS = []; // pairs of meaning IDs; stays empty until relations can be saved
  const norm = (s) => s.normalize("NFC").toLowerCase().replace(/[“”"'’.!?…]/g, "").replace(/\s+/g, " ").trim();
  const bare = (s) => s.replace(/^(to|a|an|the)\s+/, "");
  const noBrackets = (s) => s.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const inBrackets = (s) => (s.match(/\([^)]*\)/g) || []).map((x) => x.slice(1, -1)).join("; ");
  const textOf = (w) => w.en || (w.gloss || []).join(" / ");

  // ---------- accepted answers ----------
  function englishAlts(en) {
    const base = noBrackets(en);
    const alts = base.split(/[\/;,]| or /).map(norm).filter(Boolean);
    return [norm(base), ...alts, ...alts.map(bare)].filter(Boolean);
  }
  const englishAnswers = (w) => [...new Set([...englishAlts(textOf(w)), ...(w.gloss || []).flatMap(englishAlts)])];
  function vietAnswers(w) {
    const base = noBrackets(w.vi);
    return [...new Set([norm(base), ...base.split(/[\/;,]/).map(norm)])].filter(Boolean);
  }

  // ---------- can two meanings be told apart? ----------
  // A meaning as [{ answers, exact, explain }]. exact keeps "to", so "to fly" (bay) and "fly" (con ruồi) differ. Usually one part. A “;” row that hasn't been reviewed has one for each side:
  // "you (same age); friend" → you / same age, and friend.
  const part = (glosses, explain) => ({ explain, answers: new Set(glosses.flatMap(englishAlts)),
    exact: new Set(glosses.flatMap((g) => noBrackets(g).split(/[\/;,]| or /)).map((a) => norm(a).replace(/^(a|an|the)\s+/, "")).filter(Boolean)) });
  let cache = new WeakMap();
  events.on("lexicon:changed", () => { cache = new WeakMap(); });
  function parts(w) {
    if (cache.has(w)) return cache.get(w);
    const gloss = w.gloss && w.gloss.length ? w.gloss : w.gloss && w.explain ? [] : [textOf(w)];
    const whole = gloss.length === 1 && /[;(]/.test(gloss[0]);
    const list = whole ? gloss[0].split(/;(?![^(]*\))/).map((p) => part([p], inBrackets(p))) : [part(gloss, w.explain || "")];
    if (!whole) englishAnswers(w).forEach((x) => list[0].answers.add(x)); // everything typing accepts: "not" for "right? / or not?"
    const out = { list, viet: vietAnswers(w) };
    cache.set(w, out);
    return out;
  }
  const differ = (a, b) => !!a && !!b && norm(a) !== norm(b);
  const common = (a, b) => { for (const x of a) if (b.has(x)) return true; return false; };
  const sharesGloss = (a, b) => parts(a).list.some((p) => parts(b).list.some((q) => common(p.answers, q.answers)));
  // Could both be right? Same word, synonyms, or a shared gloss with no explanations to tell them apart.
  // Cautious, for choosing wrong options: "fly" counts as a gloss of "to fly", because typing it is accepted.
  // With "exact" it's strict, for telling someone their answer was also right.
  function conflicts(a, b, synonyms = SYNONYMS, match = "answers") {
    if (entries.sameEntry(a, b)) return true;
    if (synonyms.some(([x, y]) => (x === a.id && y === b.id) || (x === b.id && y === a.id))) return true;
    if (parts(a).viet.some((v) => parts(b).viet.includes(v))) return true;
    if (parts(a).list.some((p) => parts(b).list.some((q) => common(p[match], q[match]) && !differ(p.explain, q.explain)))) return true;
    const x = label(a), y = label(b);
    return norm(x.text + x.explain) === norm(y.text + y.explain);
  }

  // ---------- how it looks ----------
  // An explanation can contain the word itself: "long things, plants: cây viết". Blank it out where that's the answer.
  function hideWord(text, w) {
    const word = noBrackets(w.vi).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return word ? text.replace(new RegExp(`(?<![\\p{L}])${word}(?![\\p{L}])`, "giu"), "___") : text;
  }
  // { text: the main gloss, explain, also: [other glosses] }. full: after answering, when nothing needs hiding.
  function label(w, { full = false } = {}) {
    const gloss = w.gloss || [textOf(w)], explain = w.explain || "";
    if (full) return gloss.length ? { text: gloss[0], explain, also: gloss.slice(1) } : { text: `(${explain})`, explain: "", also: [] };
    const hidden = hideWord(explain, w);
    // phở (noodle soup): the gloss is the Vietnamese word, so only the explanation is worth showing
    if (!gloss.length) return { text: `(${hidden})`, explain: "", also: [] }; // in brackets, so (books) isn't taken for sách
    if (explain &&  norm(gloss[0]) === norm(w.vi)) return { text: hidden, explain: "", also: [] };
    return { text: gloss[0].replace(/\([^)]*\)/g, (b) => hideWord(b, w)), explain: hidden, also: gloss.slice(1) };
  }
  const hasGloss = (w) => (w.gloss ? w.gloss.length > 0 : !!noBrackets(textOf(w)));
  const needsMeaning = (w) => !hasGloss(w) && !w.explain; // a word you haven't finished yet: stays out of games
  const others = (w) => entries.meaningsOf(w).filter((m) => m !== w && !needsMeaning(m)); // the word's other meanings

  const alsoFits = (a, b) => conflicts(a, b, SYNONYMS, "exact");

  HT.meanings = { alsoFits, norm, bare, englishAnswers, vietAnswers, sharesGloss, conflicts, label, hasGloss, needsMeaning, others };
})();
