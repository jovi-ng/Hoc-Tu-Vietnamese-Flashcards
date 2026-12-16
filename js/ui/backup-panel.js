/* Progress → Your data (export, import, reset) and the reminder banner at the top of the app. */
(function () {
  "use strict";
  const HT = window.HocTu, { $, esc, plural, toast } = HT.dom, { fmtDate, daysAgo } = HT.dates, { state, events, progress, notes, backup, nav } = HT;
  const { SNOOZE, exportBackup, readBackup, planMerge, applyMerge, applyReplace, checkSpace, backupNeed } = backup, { ask } = HT.dialog;
  $("#export").onclick = () => { exportBackup(); toast("Backup downloaded. Keep it somewhere safe."); };
  $("#import").onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = "";     // so picking the same file again still works
    if (!f) return;
    let b;
    try { b = readBackup(JSON.parse(await f.text())); }
    catch (err) { return toast(err instanceof SyntaxError ? "That file isn't a Học Từ backup." : err.message); }
    const plan = planMerge(b);
    const size = (o) => Object.keys(o || {}).length;
    const nNotes = Object.values(b.records.pages || {}).filter((p) => p.text).length;
    const planNotes = size(plan.records.pages), planOther = Object.keys(plan.records).reduce((n, s) => n + (s === "pages" ? 0 : size(plan.records[s])), 0);
    const changes = plan.progress.length + planNotes + planOther;
    const other = planOther ? ` and <b>${plural(planOther, "other change")}</b> (your words, levels and topics)` : "";
    const html = `<p>${b.exportedAt ? `Backup from <b>${esc(fmtDate(b.exportedAt))}</b>` : "An older backup (no date saved)"}, containing:</p>
      <ul class="dlg-list"><li>progress for <b>${plural(Object.keys(b.progress).length, "word")}</b></li>
        <li><b>${b.records.pages ? plural(nNotes, "note") : "no notes"}</b></li><li>review history for <b>${plural(Object.keys(b.history).length, "day")}</b></li></ul>
      <p><b>Merge</b> (recommended) keeps the newest version of each word and note.
        ${changes ? `It would add or update <b>${plural(plan.progress.length, "word")}</b> and <b>${plural(planNotes, "note")}</b>${other}.` : "Everything in it is already here or older, so nothing would change."}
        Nothing newer on this device is lost.</p>
      <p><b>Replace</b> makes this device match the backup exactly. A safety copy of your current data downloads first.</p>`;
    const choice = await ask("Import backup", html, [
      { label: "Merge", cls: "primary", value: "merge" }, { label: "Replace", cls: "danger", value: "replace" }, { label: "Cancel", cls: "ghost", value: null }]);
    if (choice === "merge") {
      applyMerge(b, plan);
      nav.refresh("stats"); toast(changes ? `Merged: ${plural(plan.progress.length, "word")} and ${plural(planNotes, "note")} updated.` : "Nothing to merge. You're already up to date.");
    } else if (choice === "replace") {
      exportBackup("hoc-tu-safety-before-import");
      applyReplace(b);
      nav.refresh("stats"); toast("Replaced with the backup. A safety copy of your old data was downloaded.");
    }
  };
  $(".file-btn").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#import").click(); } });
  $("#reset").onclick = async () => {
    const ok = await ask("Reset all progress?", `<p>This clears practice progress and review history for every word. Your <b>notes</b> and settings are kept.</p>
      <p>A safety copy downloads first, so you can undo this by importing it.</p>`,
      [{ label: "Reset progress", cls: "danger", value: true }, { label: "Cancel", cls: "ghost", value: null }]);
    if (!ok) return;
    exportBackup("hoc-tu-safety-before-reset");
    progress.replaceAll({}, {}); nav.refresh("stats"); toast("Progress reset. A safety copy was downloaded.");
  };

  $("#export-notes").onclick = () => {
    const { count, orphans } = backup.exportNotes();
    if (!count) return toast("You don't have any notes yet. Add one from My Lexicon.");
    toast(`Exported ${plural(count, "note")} for Obsidian.` + (orphans > 0 ? ` (${orphans} for removed words skipped.)` : ""));
  };

  function renderDataStatus() {
    const m = state.meta;
    $("#data-status").innerHTML = [
      `Last backup: <b>${m.lastBackup ? esc(daysAgo(m.lastBackup)) : "never"}</b>`,
      `<b>${plural(notes.count(), "note")}</b>`,
    ].join(" · ") + `<span id="data-space"></span>`;
    checkSpace().then((pct) => {
      const el = $("#data-space");
      if (el && pct !== null) el.innerHTML = ` · Storage: <b class="${pct >= 80 ? "warn" : ""}">${pct < 1 ? "under 1" : Math.round(pct)}% used</b>`;
    });
  }

  function renderBackupBanner() {
    const el = $("#backup-banner");
    if (!el) return;
    const need = $("#view-play").classList.contains("active") ? null : backupNeed();   // never interrupt a practice session
    el.classList.toggle("hidden", !need);
    if (!need) return;
    const m = state.meta;
    const msg = need.kind === "fail" ? "<b>Your browser isn't saving new changes, probably because its storage is full.</b> Export a backup now, before closing this page, then free up some disk space."
      : need.kind === "old" ? "<b>Your data couldn't be moved to the new storage.</b> Nothing is lost: the app is still using the old one, and tries again each time it starts. Exporting a backup is a good idea."
      : need.kind === "full" ? `<b>Storage is ${Math.round(need.pct)}% full.</b> Export a backup so nothing gets lost if it fills up.`
      : `<b>Time for a backup.</b> ${m.lastBackup ? `Your last one was ${esc(daysAgo(m.lastBackup))}` : "You haven't made one yet"}, and you've studied since then.`;
    el.className = "backup-banner " + (need.kind === "fail" ? "bad" : "");
    el.innerHTML = `<span>${msg}</span><span class="row gap"><button class="primary" data-bk="export">Export backup</button>`
      + (need.kind === "fail" ? "" : `<button class="ghost" data-bk="later">Remind me later</button>`) + `</span>`;
  }
  $("#backup-banner").addEventListener("click", (e) => {
    const b = e.target.closest("[data-bk]"); if (!b) return;
    if (b.dataset.bk === "export") { exportBackup(); toast("Backup downloaded. Keep it somewhere safe."); }
    else { state.setMeta({ snoozeUntil: Date.now() + SNOOZE }); renderBackupBanner(); }
  });
  events.on("storage:failed", renderBackupBanner);
  events.on("storage:ok", renderBackupBanner);
  events.on("view:shown", renderBackupBanner);
  events.on("backup:exported", () => { renderBackupBanner(); if (nav.view === "stats") renderDataStatus(); });

  HT.backupPanel = { renderDataStatus };
})();
