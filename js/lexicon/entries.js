/* The words. The only file that reads window.WORDS, and the only one that knows how levels and topics are stored on a word.
   Ask through these functions rather than keeping a copy, so words can change while the app runs later on. */
(function () {
  "use strict";
  const HT = window.HocTu;
  const WORDS = window.WORDS || [];
  const BY_ID = new Map(WORDS.map((w) => [w.id, w]));
  const LEVELS = [...new Set(WORDS.map((w) => w.level))];

  const levelOf = (w) => w.level;
  const topicOf = (w) => w.cat;
  const topicKey = (w) => w.level + "|" + w.cat; // how a selected topic is saved in settings.cats
  const inLevel = (level) => (level === "All" ? WORDS : WORDS.filter((w) => w.level === level));
  function topicsFor(level) {
    const seen = new Map();
    inLevel(level).forEach((w) => {
      const k = topicKey(w);
      if (!seen.has(k)) seen.set(k, { key: k, level: w.level, cat: w.cat, n: 0 });
      seen.get(k).n++;
    });
    return [...seen.values()];
  }

  HT.entries = {
    all: () => WORDS,
    byId: (id) => BY_ID.get(id),
    atRow: (i) => WORDS[i], // only for very old data that was keyed by row number
    levels: () => LEVELS,
    info: () => window.WORDS_META, // { source, built, count }
    levelOf, topicOf, topicKey, topicsFor, inLevel,
  };
})();
