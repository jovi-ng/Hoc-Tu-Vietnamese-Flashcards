/* Which words to practise: the chosen level and topics, then due, new, weak… */
(function () {
  "use strict";
  const HT = window.HocTu, { settings, entries } = HT, { topicKey } = entries, { isNew, isDue, get: P } = HT.progress;
  const { shuffle } = window.Tones, SRS = window.SRS;
  function selectedWords() {
    const s = settings.all();
    const cats = s.cats ? new Set(s.cats) : null;
    return entries.inLevel(s.level).filter((w) => !cats || cats.has(topicKey(w)));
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

  HT.selection = { selectedWords, buildPool };
})();
