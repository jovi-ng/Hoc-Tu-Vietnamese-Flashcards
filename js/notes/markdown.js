/* Markdown, styled as you type (like Obsidian's Live Preview). Text in, HTML out: no page, no words, no saved data.
   Markers such as ** or # sit in <span class="mk"> and are only shown on the line(s) being edited. */
(function () {
  "use strict";
  const HT = window.HocTu, { esc } = HT.dom;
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

  // A whole note: one <div class="ln"> per line, whose text is exactly that line of the source.
  function toHtml(text) {
    const lines = text.split("\n"), kind = classifyLines(lines);
    return lines.map((l, i) => renderLine(l, kind[i])).join("");
  }

  HT.markdown = { toHtml, LIST_RE, HR_RE };
})();
