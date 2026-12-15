/* Home page: level, topics, practice options, and the list of games. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, esc } = HT.dom, { today } = HT.dates, { settings, entries, progress, selection, games, nav } = HT;
  const { isNew, isDue, streak } = progress, { topicKey } = entries, { sampleVoice } = HT.audio, play = HT.session, SRS = window.SRS;
  function renderHome() {
    const s = settings.all();
    $("#streak span").textContent = streak();
    const levels = ["All", ...entries.levels()];
    $("#levels").innerHTML = levels.map((l) => {
      const ws = entries.inLevel(l);
      const learned = ws.filter((w) => !isNew(w)).length;
      const pct = Math.round((learned / ws.length) * 100) || 0;
      return `<button class="level ${s.level === l ? "active" : ""}" data-level="${esc(l)}">
        <b>${esc(l === "All" ? "All levels" : l)}</b><span>${ws.length} words · ${pct}% seen</span>
        <i style="--p:${pct}%"></i></button>`;
    }).join("");
    const cats = entries.topicsFor(s.level);
    const valid = new Set(cats.map((c) => c.key));
    if (s.cats) settings.set({ cats: s.cats.filter((k) => valid.has(k)) }, { save: false });
    const sel = s.cats ? new Set(s.cats) : null;
    $("#categories").innerHTML = cats.map((c) => {
      const ws = entries.all().filter((w) => topicKey(w) === c.key);
      const due = ws.filter(isDue).length;
      const on = !sel || sel.has(c.key);
      return `<button class="chip ${on ? "on" : ""}" data-cat="${esc(c.key)}">${esc(c.cat)}${s.level === "All" ? ` <em>${esc(c.level)}</em>` : ""}
        <span class="n">${c.n}</span>${due ? `<span class="due">${due}</span>` : ""}</button>`;
    }).join("");
    const words = selection.selectedWords();
    $("#cat-summary").textContent = sel ? `${sel.size} of ${cats.length} selected · ${words.length} words` : `all ${cats.length} · ${words.length} words`;
    const meta = entries.info();
    $("#hero-sub").textContent = `Pick a level and some topics, then choose a mode.` + (meta ? ` · ${entries.all().length} words, updated ${meta.built}` : "");
    $("#due-count").textContent = entries.all().filter(isDue).length;
    $("#new-count").textContent = words.filter(isNew).length;
    $("#today-count").textContent = progress.reviewsOn(today());
    $("#opt-direction").value = s.direction;
    $("#opt-size").value = s.size;
    $("#opt-pool").value = s.pool;
    $("#opt-audio").checked = s.audio;
    $("#opt-voice").value = HT.audio.hasRecorded ? s.voice : "browser";
    $("#opt-voice").disabled = !HT.audio.hasRecorded;
    $("#opt-voice option[value=recorded]").textContent = HT.audio.hasRecorded
      ? `Recorded: ${HT.audio.recordedVoice} (${HT.audio.recordedCount} words)`
      : "Recorded (none yet, see README)";
  }
  $("#levels").addEventListener("click", (e) => {
    const b = e.target.closest("[data-level]"); if (!b) return;
    settings.set({ level: b.dataset.level, cats: null }); renderHome();
  });
  $("#categories").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat]"); if (!b) return;
    const s = settings.all();
    const all = entries.topicsFor(s.level).map((c) => c.key);
    let set = new Set(s.cats || all);
    // first click from "all selected" focuses that one topic
    if (!s.cats) set = new Set([b.dataset.cat]);
    else if (set.has(b.dataset.cat)) set.delete(b.dataset.cat); else set.add(b.dataset.cat);
    settings.set({ cats: set.size === all.length || set.size === 0 ? null : [...set] });
    renderHome();
  });
  $("#cat-all").onclick = () => { settings.set({ cats: null }); renderHome(); };
  $("#cat-none").onclick = () => { settings.set({ cats: [] }); renderHome(); };
  [["#opt-direction", "direction"], ["#opt-size", "size"], ["#opt-pool", "pool"]].forEach(([sel, k]) =>
    $(sel).addEventListener("change", (e) => { settings.set({ [k]: e.target.value }); }));
  $("#opt-audio").addEventListener("change", (e) => { settings.set({ audio: e.target.checked }); });
  $("#opt-voice").addEventListener("change", (e) => { settings.set({ voice: e.target.value }); sampleVoice(); });

  $("#modes").innerHTML = Object.keys(games.all()).map((id) => {
    const g = games.get(id);
    return `<button class="mode" data-mode="${id}"><span class="mode-ico">${g.icon}</span><b>${esc(g.name)}</b>
      <span>${esc(g.blurb)}</span><em class="kind">${esc(SRS.CONFIG.kinds[g.kind].label)}</em></button>`;
  }).join("");
  $("#modes").addEventListener("click", (e) => { const b = e.target.closest("[data-mode]"); if (b) play.start(b.dataset.mode); });

  nav.page("home", renderHome);
})();
