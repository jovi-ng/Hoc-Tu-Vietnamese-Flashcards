/* Type it: type the answer, with buttons for Vietnamese letters and tones. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, esc } = HT.dom, play = HT.session;
  const { check } = HT.answers, { applyTone } = window.Tones;
  function renderType() {
    const { w, dir, q } = play.current;
    const ansLang = dir === "vi-en" ? "en" : "vi";
    $("#stage").innerHTML = `
      <div class="qcard">${play.tag(w)}${play.askHtml(q)}
        <p class="muted">Type the ${ansLang === "en" ? "English" : "Vietnamese"}${ansLang === "en" ? " (any one translation is fine)" : ""}</p>
      </div>
      <form class="typebox" id="typeform" autocomplete="off">
        <input id="answer" class="${ansLang === "vi" ? "vi" : ""}" placeholder="${ansLang === "vi" ? "Gõ tiếng Việt…" : "Type in English…"}" autocapitalize="off" spellcheck="false" />
        <button class="primary">Check</button>
      </form>
      ${ansLang === "vi" ? accentBar() : ""}
      <button class="link center-block" id="giveup">I don't know — show me</button>
      <div class="feedback" id="fb"></div>`;
    const inp = $("#answer");
    inp.focus();
    $("#typeform").onsubmit = (e) => {
      e.preventDefault();
      if (play.current.answered) return play.next();
      const r = check(inp.value, w, ansLang);
      if (!r.ok && !inp.value.trim()) return;
      if (r.again) return tryAgain(r.note);
      submitType(r);
    };
    $("#giveup").onclick = () => { if (!play.current.answered) submitType({ ok: false, c: 0, note: "" }); };
    if (ansLang === "vi") bindAccentBar(inp);
    $("#key-hint").textContent = ansLang === "vi" ? "Enter: check / next · Tone buttons change the last word you typed" : "Enter: check / next";
  }
  // A true answer that this card doesn't want: say so and let them try again. Nothing is scored.
  function tryAgain(note) {
    $("#fb").innerHTML = `<div class="fb again"><b>Cũng đúng!</b><span>${esc(note)}</span></div>`;
    $("#answer").select();
  }
  function submitType(r) {
    const s = play.current;
    s.answered = true;
    $("#answer").readOnly = true;
    $("#answer").classList.add(r.ok ? "right" : "wrong");
    play.record(s.w, { c: r.c, answerLang: s.dir === "vi-en" ? "en" : "vi" }); s.i++; play.updateTop();
    play.feedback(r.ok, r.note);
    $("#giveup").remove();
  }
  function accentBar() {
    const tones = [["ngang", "a", 0], ["huyền", "à", 1], ["sắc", "á", 2], ["hỏi", "ả", 3], ["ngã", "ã", 4], ["nặng", "ạ", 5]];
    const letters = ["ă", "â", "đ", "ê", "ô", "ơ", "ư"];
    return `<div class="accent-bar">
      <div>${letters.map((l) => `<button type="button" data-ins="${l}">${l}</button>`).join("")}</div>
      <div>${tones.map(([n, ex, t]) => `<button type="button" data-tone="${t}" title="${n}">${ex}<small>${n}</small></button>`).join("")}</div>
    </div>`;
  }
  function bindAccentBar(inp) {
    $(".accent-bar").addEventListener("mousedown", (e) => e.preventDefault()); // keep focus in input
    $(".accent-bar").addEventListener("click", (e) => {
      const ins = e.target.closest("[data-ins]"), tn = e.target.closest("[data-tone]");
      if (inp.readOnly) return;
      const pos = inp.selectionStart ?? inp.value.length;
      if (ins) {
        inp.value = inp.value.slice(0, pos) + ins.dataset.ins + inp.value.slice(pos);
        inp.setSelectionRange(pos + 1, pos + 1);
      } else if (tn) {
        const before = inp.value.slice(0, pos), after = inp.value.slice(pos);
        const m = before.match(/([^\s]+)$/);
        if (!m) return;
        const changed = applyTone(m[1], +tn.dataset.tone);
        const nb = before.slice(0, before.length - m[1].length) + changed;
        inp.value = nb + after; inp.setSelectionRange(nb.length, nb.length);
      }
      inp.focus();
    });
  }
  function keyType(e) { if (e.key === "Enter" && play.current.answered) { e.preventDefault(); play.next(); } }

  HT.games.add("type", { name: "Type it", icon: "⌨️", kind: "produce", format: "typed", skill: "meaning", render: renderType, onKey: keyType,
    blurb: "Type the answer. Tones count — a toneless match is flagged as “check your tones”." });
})();
