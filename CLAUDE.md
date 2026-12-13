# Học Từ: Vietnamese flashcards

Flashcard game for learning Vietnamese (**Southern dialect**), built from a vocabulary spreadsheet.
Static web app (plain HTML/CSS/JS, no framework, no build step) plus a Python updater.

## Layout
- `vocab/Vietnamese_Vocabulary.xlsx`: source of truth for all words. Each sheet is a level (`1 · Basic`). Column A = Vietnamese, B = English. A row with only column A filled starts a topic (`Family (32)`).
- `update.py` + `tools/` (`config.py`, `vocab.py`, `audio.py`): rebuild `data/words.js` from the sheet and record audio for new words with VieNeu-TTS.
- `config.json`: user settings (spreadsheet path, voice, audio on/off).
- `index.html`, `css/style.css`, `js/tones.js` (tone-mark helpers), `js/app.js` (all game logic).
- Generated, **never hand-edit**: `data/words.js`, `data/audio.js`, `audio/`.
- `dev-notes/`: the developer's personal Obsidian vault (feature notes, test harness). Git-ignored; never commit it.

## Commands
```bash
source .venv/bin/activate          # Python venv (Linux)
python update.py                   # rebuild words + record audio for new words
python update.py --no-audio        # rebuild words only (fast; use this when testing)
python update.py --watch           # auto-update on spreadsheet save
python -m http.server 8000         # serve the game at http://localhost:8000
```
The game must also work when `index.html` is opened directly (`file://`).

## Hard rules
- **Keep `file://` working:** no `fetch()`, no ES modules (`import`/`export`), no build tools. Data is loaded with `<script>` tags that set `window.WORDS`, `window.WORDS_META` and `window.AUDIO`.
- **No new runtime dependencies** in the browser. Google Fonts is the only external request, and the app must still work offline without it.
- **Word IDs are stable hashes** of `vi|en` (`tools/vocab.py: word_id`). Progress in localStorage (`hoc-tu-v1`) is keyed by these IDs. Never switch to row-index IDs, and never change the hash without writing a migration in `app.js` (see `migrateNumericIds`).
- **Audio files are keyed by** `sha1(vietnamese text)[:12]` (`tools/audio.py`). `data/audio.js` maps Vietnamese text to a file name. Words without audio fall back to the browser `speechSynthesis` voice.
- **Normalise Vietnamese strings to NFC.** Tone logic in `js/tones.js` works on NFD internally. Southern Vietnamese merges hỏi/ngã in speech, but spelling still distinguishes them.
- **User-facing text:** English UI; Vietnamese for praise and feedback ("Đúng rồi!").
- **Escape anything from the spreadsheet** with `esc()` before inserting it into HTML. The same goes for user notes: `mdInline()` escapes first and only adds `<strong>`, `<em>` and `<mark>`.
- **Notes are stored as raw Markdown** (Obsidian syntax), never as HTML. They're rendered only for display.

## Stored data
localStorage key `hoc-tu-v1`, written by `save()` (which returns `false` when storage is full and shows a red banner):
- `progress[id] = { box, due, seen, right, wrong, last }`, `history["YYYY-MM-DD"] = count`
- `notes[id] = { text, updated }`. `text: ""` marks a deleted note and must be kept so merges don't bring it back. `normaliseNotes()` migrates old plain-string notes.
- `meta = { lastBackup, since, snoozeUntil }` for backup reminders. Call `touch()` after any change the user would want backed up.
- `settings` (including `hiddenCols` for the Word list).

Backups (Progress → Your data) use `{ app: "hoc-tu", format: 2, exportedAt, progress, history, notes, settings }`. If the shape changes, bump `BACKUP_FORMAT` and keep `readBackup()` able to read older files. Merge is "newest wins": per word by `last`, per note by `updated`, per day by the higher count.

`http://localhost:8000` and `file://` are different origins with separate storage. Backups are the only way to move data between them.

## Word list
- Columns are listed in `BROWSE_COLS`. To add one, update the `<th>` in `index.html`, the row template in `drawTable()`, add a `#browse-table.hide-cN` CSS rule, and bump the `colspan` of the "Showing first 600" row.
- Range filters (`+` in the Strength / Last review chips) are configured in `COL_FILTERS` and parsed by `parseRange()` (`3`, `1-2`, `6+`).
- The note editor (`const ed`) is a home-made live Markdown editor on a `contenteditable` div. Each line is a `<div class="ln">` whose `textContent` must equal that source line exactly. Markers sit in `<span class="mk">` and show only on `.active` lines. Don't re-render during IME composition (Vietnamese Telex/VNI). It has its own undo stack.

## Testing changes
- After JS/CSS edits: open the game, try every mode (Flashcards, Multiple choice, Type it, Tone hunter, Match pairs), the Word list and Progress pages, and check the browser console for errors.
- Open the app with `?dev` to get buttons that push the Word list "Last review" counter forward (display only; offset stored in `hoc-tu-dev-offset`).
- For notes, also check: typing, Enter/Tab in lists, undo, paste, saving, the "Save your changes?" prompt, and typing with a Vietnamese input method.
- No Node or Chrome here. Headless Firefox screenshots of scripted test pages work well: see `dev-notes/Reference/Testing.md` and `dev-notes/test-harness/`.
- After Python edits: `python update.py --no-audio` should print "no changes" on an unchanged sheet.
- Don't run a full audio recording (~30–60 min) unless asked. For audio tests use `--limit 5`.
