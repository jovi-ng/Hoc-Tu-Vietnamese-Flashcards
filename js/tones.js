// Vietnamese tone utilities: strip tones, compare, and generate wrong-tone variants.
(function () {
  const TONES = ["", "̀", "́", "̉", "̃", "̣"]; // ngang, huyền, sắc, hỏi, ngã, nặng
  const TONE_RE = /[̣̀́̉̃]/g;
  const VOWELS = "aeiouy";
  const QUALITY = /[̛̂̆]/; // circumflex, breve, horn

  // Remove only tone marks (keeps â, ê, ô, ơ, ư, ă).
  function stripTones(s) {
    return s.normalize("NFD").replace(TONE_RE, "").normalize("NFC");
  }
  // Remove every diacritic (for loose search).
  function stripAll(s) {
    return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").normalize("NFC");
  }

  // Split a decomposed syllable into "letters" = base char + its combining marks.
  function letters(nfd) {
    const out = [];
    for (const ch of nfd) {
      if (/[̀-ͯ]/.test(ch) && out.length) out[out.length - 1] += ch;
      else out.push(ch);
    }
    return out;
  }

  // Where should a tone go in this (toneless, NFD) syllable? Returns letter index or -1.
  function tonePosition(ls) {
    const base = ls.map((l) => l[0].toLowerCase());
    let idx = base.map((b, i) => (VOWELS.includes(b) ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) return -1;
    // "qu" and "gi" + vowel: the u / i belongs to the consonant
    if (idx.length > 1 && ((base[0] === "q" && base[idx[0]] === "u") || (base[0] === "g" && base[idx[0]] === "i" && idx[0] === 1)))
      idx = idx.slice(1);
    const withQuality = idx.filter((i) => QUALITY.test(ls[i]));
    if (withQuality.length) return withQuality[withQuality.length - 1]; // ươ → ơ
    if (idx.length === 1) return idx[0];
    const endsWithConsonant = !VOWELS.includes(base[base.length - 1]);
    if (endsWithConsonant) return idx[idx.length - 1];
    const pair = base[idx[0]] + base[idx[1]];
    if (idx.length === 2 && ["oa", "oe", "uy"].includes(pair)) return idx[1];
    if (idx.length === 3) return idx[1];
    return idx[0];
  }

  // Analyse one syllable → {ls, pos, tone}
  function analyse(syl) {
    const ls = letters(syl.normalize("NFD"));
    let pos = -1, tone = 0;
    ls.forEach((l, i) => {
      const m = l.match(TONE_RE);
      if (m) { pos = i; tone = TONES.indexOf(m[0]); }
    });
    const clean = ls.map((l) => l.replace(TONE_RE, ""));
    if (pos < 0) pos = tonePosition(clean);
    return { ls: clean, pos, tone };
  }

  function withTone(a, tone) {
    if (a.pos < 0) return a.ls.join("").normalize("NFC");
    return a.ls.map((l, i) => (i === a.pos ? l + TONES[tone] : l)).join("").normalize("NFC");
  }

  // Build up to n wrong-tone variants of a Vietnamese word/phrase.
  function toneVariants(text, n = 3) {
    const parts = text.split(/(\s+|[\/,;()?!.…-])/); // keep separators
    const syls = parts.map((p, i) => ({ p, i })).filter(({ p }) => /[a-zA-ZÀ-ỹđĐ]/.test(p));
    const analysed = syls.map(({ p, i }) => ({ i, a: analyse(p) })).filter((s) => s.a.pos >= 0);
    const out = new Set();
    if (!analysed.length) return [];
    let guard = 0;
    while (out.size < n && guard++ < 200) {
      const copy = parts.slice();
      // change 1 syllable (sometimes 2 for longer phrases)
      const k = analysed.length > 2 && Math.random() < 0.35 ? 2 : 1;
      const picks = shuffle(analysed.slice()).slice(0, k);
      for (const s of picks) {
        let t;
        do { t = Math.floor(Math.random() * 6); } while (t === s.a.tone);
        copy[s.i] = matchCase(parts[s.i], withTone(s.a, t));
      }
      const v = copy.join("");
      if (v !== text) out.add(v);
    }
    return [...out];
  }

  function matchCase(orig, s) {
    return orig[0] && orig[0] === orig[0].toUpperCase() && orig[0] !== orig[0].toLowerCase()
      ? s[0].toUpperCase() + s.slice(1) : s;
  }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Put tone t (0–5) on a single syllable, replacing any existing tone.
  function applyTone(syl, t) {
    const a = analyse(syl);
    return a.pos < 0 ? syl : matchCase(syl, withTone(a, t));
  }

  // Tone of one syllable: 0 ngang, 1 huyền, 2 sắc, 3 hỏi, 4 ngã, 5 nặng.
  function toneOf(syl) { return analyse(syl).tone; }

  window.Tones = { stripTones, stripAll, toneVariants, applyTone, toneOf, shuffle };
})();
