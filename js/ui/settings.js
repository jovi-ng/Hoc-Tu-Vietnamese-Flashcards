/* The settings menu (gear, top right), built from SETTINGS_MENU. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, esc, trapTab } = HT.dom, { settings, nav } = HT, { sampleVoice } = HT.audio;
  // The menu is built from SETTINGS_MENU: add a field here and it appears, saved as settings.get(key)
  // (give it a default in SETTINGS, core/state.js). Field types: select, toggle, range, button.
  //   { key, type, label, hint?, options (array or function → [[value, text]]), min/max/step/fmt (range),
  //     run (button), disabled?() , apply?(value) — runs after a change (and live while a range slider moves) }
  // Ideas for later sections: Appearance (dark mode, text size), Your data (move export/import here), more voices.
  const SETTINGS_MENU = [
    { title: "Audio", fields: [
      { key: "voice", type: "select", label: "Voice",
        options: () => [["recorded", HT.audio.hasRecorded ? `Recorded: ${HT.audio.recordedVoice}` : "Recorded (none yet)"], ["browser", "Browser voice"]],
        disabled: () => !HT.audio.hasRecorded, apply: () => sampleVoice() },
      { key: "volume", type: "range", label: "Volume", min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + "%" },
      { key: "speed", type: "range", label: "Speed", min: 0.5, max: 1.5, step: 0.05, fmt: (v) => v.toFixed(2) + "×",
        hint: "Recorded audio keeps its pitch when slowed down." },
      { key: "audio", type: "toggle", label: "Auto-play Vietnamese audio" },
      { type: "button", label: "▶ Test voice", run: () => sampleVoice() },
    ] },
    { title: "Display", fields: [
      { key: "strengthView", type: "select", label: "Word strength in My Lexicon",
        options: [["dots", "7 dots"], ["raw", "Raw score (days stable)"]],
        hint: "Raw score is the stability: about how many days until you'd likely forget the word.",
        apply: () => HT.vocabulary.strengthViewChanged() },
    ] },
  ];
  const settingsOpen = () => !$("#settings-overlay").classList.contains("hidden");
  function settingField(f, si, fi) {
    const id = `set-${si}-${fi}`, v = settings.get(f.key), dis = f.disabled && f.disabled() ? "disabled" : "";
    const hint = f.hint ? `<small>${esc(f.hint)}</small>` : "";
    if (f.type === "button") return `<div class="set-field"><button class="secondary" data-set="${si}-${fi}">${esc(f.label)}</button></div>`;
    if (f.type === "toggle") return `<label class="set-field"><span class="set-row">${esc(f.label)}<input type="checkbox" id="${id}" data-set="${si}-${fi}" ${v ? "checked" : ""} ${dis} /></span>${hint}</label>`;
    if (f.type === "range") return `<label class="set-field" for="${id}"><span class="set-row">${esc(f.label)}<output>${esc(f.fmt ? f.fmt(v) : v)}</output></span>
      <input type="range" id="${id}" data-set="${si}-${fi}" min="${f.min}" max="${f.max}" step="${f.step}" value="${v}" ${dis} />${hint}</label>`;
    const opts = typeof f.options === "function" ? f.options() : f.options;
    return `<label class="set-field" for="${id}">${esc(f.label)}<select id="${id}" data-set="${si}-${fi}" ${dis}>`
      + opts.map(([val, txt]) => `<option value="${esc(val)}" ${String(v) === String(val) ? "selected" : ""}>${esc(txt)}</option>`).join("") + `</select>${hint}</label>`;
  }
  function renderSettings() {
    $("#settings-body").innerHTML = SETTINGS_MENU.map((s, si) => `<section class="set-section"><h3>${esc(s.title)}</h3>`
      + s.fields.map((f, fi) => settingField(f, si, fi)).join("") + `</section>`).join("");
  }
  const fieldOf = (el) => { const [si, fi] = el.dataset.set.split("-").map(Number); return SETTINGS_MENU[si].fields[fi]; };
  function setSetting(f, el, final) {
    const v = f.type === "toggle" ? el.checked : f.type === "range" ? +el.value : el.value;
    settings.set({ [f.key]: v }, { save: final });
    if (f.type === "range") el.parentElement.querySelector("output").textContent = f.fmt ? f.fmt(v) : v;
    if (final) nav.refresh("home");
    if (f.apply) f.apply(v);
  }
  $("#settings-body").addEventListener("input", (e) => { if (e.target.type === "range") setSetting(fieldOf(e.target), e.target, false); });
  $("#settings-body").addEventListener("change", (e) => { if (e.target.dataset.set) setSetting(fieldOf(e.target), e.target, true); });
  $("#settings-body").addEventListener("click", (e) => { const b = e.target.closest("button[data-set]"); if (b) fieldOf(b).run(); });
  let settingsOpener = null;
  function openSettings() {
    settingsOpener = document.activeElement;
    renderSettings();
    $("#settings-overlay").classList.remove("hidden");
    $("#settings-btn").setAttribute("aria-expanded", "true");
    $("#settings-close").focus();
  }
  function closeSettings() {
    $("#settings-overlay").classList.add("hidden");
    $("#settings-btn").setAttribute("aria-expanded", "false");
    if (settingsOpener && settingsOpener.focus) settingsOpener.focus();
  }
  $("#settings-btn").onclick = () => (settingsOpen() ? closeSettings() : openSettings());
  $("#settings-close").onclick = closeSettings;
  $("#settings-overlay").addEventListener("mousedown", (e) => { if (e.target === e.currentTarget) closeSettings(); });
  $("#settings-overlay").addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.stopPropagation(); closeSettings(); }
    if (e.key === "Tab") trapTab(e, $(".drawer"));
  });

  HT.settingsMenu = { isOpen: settingsOpen };
})();
