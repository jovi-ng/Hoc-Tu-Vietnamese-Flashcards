/* Checks typed answers and gives credit for near misses. */
(function () {
  "use strict";
  const HT = window.HocTu, { entries } = HT;
  const { stripTones, stripAll, toneOf } = window.Tones, SRS = window.SRS;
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
    if (!realAnswers[lang]) realAnswers[lang] = new Set(entries.all().flatMap((w) => (lang === "en" ? englishAlts(w.en) : vietAlts(w.vi))));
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
  HT.answers = { norm, check };
})();
