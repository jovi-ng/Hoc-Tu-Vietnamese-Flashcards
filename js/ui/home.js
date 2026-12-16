/* Home page: level, topics, the Added filter, practice options, and the list of games. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, esc, plural } = HT.dom, { today } = HT.dates, { settings, entries, progress, selection, games, nav } = HT;
  const { isNew, isDue, streak } = progress, { sampleVoice } = HT.audio, play = HT.session, SRS = window.SRS;
  // The selection is saved by name; entries.js turns it into IDs.
  const showAdded = HT.addedFilter.mount($("#opt-added"), { get: () => settings.get("added"), set: (added) => { settings.set({ added }); renderHome(); } });
  function renderHome() {
    const s = settings.all(), level = entries.savedLevel(s.level);
    $("#streak span").textContent = streak();
    const levels = [{ id: "All", name: "All levels" }, ...entries.levels()];
    $("#levels").innerHTML = levels.map((l) => {
      const ws = entries.inLevel(l.id);
      const learned = ws.filter((w) => !isNew(w)).length;
      const pct = Math.round((learned / ws.length) * 100) || 0;
      return `<button class="level ${level === l.id ? "active" : ""}" data-level="${esc(l.id)}">
        <b>${esc(l.name)}</b><span>${ws.length} words · ${pct}% seen</span>
        <i style="--p:${pct}%"></i></button>`;
    }).join("");
    const cats = entries.topicsFor(level);
    const sel = s.cats ? entries.savedTopics(s.cats) : null;
    if (sel) settings.set({ cats: cats.filter((c) => sel.has(c.id)).map(entries.topicToSave) }, { save: false });
    const picked = cats.filter((c) => !sel || sel.has(c.id)).length;
    $("#categories").innerHTML = cats.map((c) => {
      const due = entries.inLevel(level).filter((w) => entries.topicOf(w) === c.id && isDue(w)).length;
      const on = !sel || sel.has(c.id);
      return `<button class="chip ${on ? "on" : ""}" data-cat="${esc(c.id)}">${esc(c.name)}${s.level === "All" ? ` <em>${esc(c.level)}</em>` : ""}
        <span class="n">${c.n}</span>${due ? `<span class="due">${due}</span>` : ""}</button>`;
    }).join("");
    const words = selection.selectedWords();
    const added = HT.addedFilter.describe(s.added); // named here, so a forgotten filter is easy to notice
    $("#cat-summary").textContent = `${sel ? `${picked} of ${cats.length} selected` : `all ${cats.length}`} · ${plural(words.length, "word")}${added ? " · " + added : ""}`;
    showAdded();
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
    settings.set({ level: entries.levelToSave(b.dataset.level), cats: null }); renderHome();
  });
  $("#categories").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat]"); if (!b) return;
    const s = settings.all();
    const all = entries.topicsFor(entries.savedLevel(s.level));
    let set = s.cats ? entries.savedTopics(s.cats) : null;
    // first click from "all selected" focuses that one topic
    if (!set) set = new Set([b.dataset.cat]);
    else if (set.has(b.dataset.cat)) set.delete(b.dataset.cat); else set.add(b.dataset.cat);
    settings.set({ cats: set.size === all.length || set.size === 0 ? null : all.filter((c) => set.has(c.id)).map(entries.topicToSave) });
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
