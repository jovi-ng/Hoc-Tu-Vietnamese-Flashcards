/* The live note editor, on a contenteditable div. Its text is always exactly the Markdown source.
   Also the editing helpers: wrapping in ** or *, continuing a list, indenting a list. */
(function () {
  "use strict";
  const HT = window.HocTu, { $ } = HT.dom, { LIST_RE, HR_RE } = HT.markdown, NOTE_MAX = HT.notes.MAX;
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
      root.innerHTML = HT.markdown.toHtml(text);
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
      if (text.length > NOTE_MAX && hi >= 0 && text.length > hist[hi].text.length) { // too long: take back what was typed
        const at = s - (text.length - hist[hi].text.length);
        restore(hist[hi]); setSel(at, at); return;
      }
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
        if (next.length > NOTE_MAX && next.length > t.length) return; // too long: only shortening is allowed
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
  HT.editor = Object.assign(ed, { wrapSelection, continueList, indentList });
})();
