/* Checks typed answers and gives credit for near misses. */
(function () {
  "use strict";
  const HT = window.HocTu, { entries, events, meanings } = HT, { norm, bare, englishAnswers, vietAnswers } = meanings;
  const { stripTones, stripAll, toneOf } = window.Tones, SRS = window.SRS;
  function lev(a, b) {
    const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  // Typed text → the meanings it answers, per language; built on first use. It tells apart a true answer to another card,
  // a different word ("con cò" for "con bò", "police" for "polite") and a typo.
  let lookup = {};
  events.on("lexicon:changed", () => { lookup = {}; });
  function meaningsFor(x, lang) {
    if (!lookup[lang]) {
      const map = lookup[lang] = new Map();
      entries.all().forEach((w) => (lang === "en" ? englishAnswers(w) : vietAnswers(w)).forEach((a) => { if (!map.has(a)) map.set(a, []); map.get(a).push(w); }));
    }
    return lookup[lang].get(x) || (lang === "en" && lookup[lang].get(bare(x))) || [];
  }
  const isOtherWord = (x, lang) => meaningsFor(x, lang).length > 0;
  // True, but not what this card asks: another meaning of the same word, or another word for the same English.
  const trueElsewhere = (x, w, lang) => meaningsFor(x, lang).find((m) => m !== w && m.id !== w.id
    && (lang === "en" ? entries.sameEntry(m, w) : meanings.alsoFits(m, w)));
  const pluralOnly = (a, b) => a + "s" === b || b + "s" === a; // friend / friends is still a near miss
  // Score a typed answer. Returns { ok, c, note, match }: c is the credit from 0 to 1 (see TEXT_CREDIT), ok = c ≥ pass mark.
  // match = the meaning that was answered. With again: true the answer is true but not this one: let them retry, and score nothing.
  // The order matters: right → true but not this one → a different word → a typo.
  const TEXT_CREDIT = { exact: 1, hoiNga: 0.75, typo: 0.6, toneBase: 0.2, toneSpread: 0.2, accents: 0.15 };
  function check(input, w, answerLang) {
    const x = norm(input);
    const res = (c, note) => ({ ok: c >= SRS.CONFIG.passCredit, c, note: note || "", match: c ? w : null });
    const again = (match, note) => ({ ok: false, c: 0, note, match, again: true });
    if (!x) return res(0);
    const different = () => res(0, `“${x}” is a different word.`);
    if (answerLang === "en") {
      const alts = englishAnswers(w);
      if (alts.includes(x) || alts.includes(bare(x))) return res(TEXT_CREDIT.exact);
      const other = trueElsewhere(x, w, "en");
      if (other) return again(other, `That's another meaning of ${w.vi}. Try the one about ${entries.topicName(w)}.`);
      const near = x.length > 4 ? alts.filter((a) => lev(a, x) <= 1) : [];
      if (!near.length) return res(0);
      if (isOtherWord(x, "en") && !near.some((a) => pluralOnly(a, x))) return different();
      return res(TEXT_CREDIT.typo, "Close enough — watch the spelling.");
    }
    const alts = vietAnswers(w);
    if (alts.includes(x)) return res(TEXT_CREDIT.exact);
    const other = trueElsewhere(x, w, "vi");
    if (other) return again(other, "Also right! This card wants another word.");
    let best = res(0);
    const keep = (r) => { if (r.c > best.c) best = r; };
    for (const a of alts) {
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

  HT.answers = { check, trueElsewhere };
})();
