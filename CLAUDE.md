# Học Từ: Vietnamese flashcards

Flashcard game for learning Vietnamese (**Southern dialect**), built from a vocabulary spreadsheet.
Static web app (plain HTML/CSS/JS, no framework, no build step) plus a Python updater.

## Where the project is heading
Long-term goal: an Obsidian-like app for language learning, with linked notes, custom words, a topic graph, a graph of linked words, and games drawn from the user's own lexicon. English → Vietnamese is the only focus for now.

| Stage | Status |
|---|---|
| 1. Split `app.js` into modules | done (branch `modular-foundation`) |
| 2. Meanings: permanent IDs, date added, one word with several meanings, fairer questions | built (branch `meanings`); left: the user's review of the `(also "…")` and `;` rows |
| 3. Lexicon storage: IndexedDB, migration, backup format 4 | done (branch `lexicon-storage`) |
| 4. Custom levels, custom words, `[[links]]`, relations | **started** (branch `update-UI`): adding and editing meanings. Left: custom levels (4a), new words and examples (4b), `[[links]]` (4c), relations (4d), the Relations view (4e) |
| 5. Topic graph: canvas of topics, filters, colours | planned |

**Before working on a stage, read** `dev-notes/Foundation/Stage overview.md` (the promises P1–P14 between stages) and that stage's note. Game behaviour for meanings is in `dev-notes/Word Relationship Interactions.md`; the record shapes are in `docs/data-model-v2.md`. Features not built yet have notes in `dev-notes/In development/`, including `Custom levels.md`, `Topic graph.md` and `Relation graph.md`. Update the stage's note and this table when one is finished.

Decided with the user; don't reopen without a reason:
- A lexicon is one learning direction. No swapping directions, and no third language inside a lexicon.
- Strength belongs to a meaning. Notes belong to a word, and standalone pages are allowed.
- The spreadsheet is the starter deck. The user's own words and edits are saved in the browser, never in the sheet. Editing a deck meaning saves a patch on top, so later corrections in the sheet still arrive. Deck meanings can be edited or reset, not deleted.
- A true answer that isn't the one asked for gets another try and isn't scored. In Type it, a word with no direct translation is turned around, with a label.
- A level is a special tag, at most one per meaning; none is shown as "Undetermined". Topics form a tree, one per meaning.
- Each meaning has an `added` day, set once and never changed by editing. Existing words have none and show as "Starter deck". Merging keeps the earliest date. Deck dates live in `vocab/ids.json`, not in IndexedDB or backups.
- The same Added menu (Today, Last 7 days, Last 30 days, chosen dates) is used on the home page, in My Lexicon and in the graph, with one matching rule: `entries.addedIn()`.
- Graph filters (date and level) hide words, never topics. A count of hidden words sits under the title, and the edit menu shows hidden words faded but still pickable.
- Graph nodes are coloured dots when zoomed out, titles closer in, and list their words when the title is clicked. Only what's in view is drawn. One colour per topic, automatic or chosen, and lines blend from parent to child. With a filter on, dots with no matches are hollow and the rest fade relative to the topic with the most matches.
- The relation graph shows word entries, not topics, and is separate from the topic graph. Its lines come from `[[links]]` in notes, read from the text and never saved. Synonyms and antonyms appear too, in another colour with a switch, and standalone pages have a different shape.
- A note is read first. Editing it asks "Would you like to edit this note?", then opens a separate, nearly full-screen editor.

**Editing the spreadsheet is safe**, as long as `update.py` runs after each round of edits and `vocab/ids.json` is committed with the sheet. `update.py` prints what it matched ("kept", "split", "joined", "renamed") and warns when it can't tell. Split a `;` row in one save, so both halves keep the old date.

## Layout
- `vocab/Vietnamese_Vocabulary.xlsx`: source of truth for all words. Each sheet is a level (`1 · Basic`). Column A = Vietnamese, B = English. A row with only column A filled starts a topic (`Family (32)`).
- `update.py` + `tools/` (`config.py`, `vocab.py`, `ids.py`, `glosses.py`, `audio.py`): rebuild `data/words.js` from the sheet and record audio for new words with VieNeu-TTS.
- Dev tools in `tools/`: `study.sh` and `dev.sh` (the two addresses, see Stored data), `make_practice_backup.py` (pretend data), `hooks/pre-commit` (the safety gate). `.claude/hooks/protect_files.py` stops Claude from editing `data/words.js`, `data/audio.js` and `vocab/ids.json`.
- `vocab/ids.json`: permanent IDs of meanings, entries, levels and topics, and the day each word was added. Written by `update.py`; **never hand-edit, delete or rebuild it**.
- `vocab/topics.json` (optional, doesn't exist yet): `{ "Fruits": "Food" }` gives a topic a parent.
- `config.json`: user settings (spreadsheet path, voice, audio on/off).
- `index.html`, `css/style.css`, `js/` (see Code structure).
- `docs/data-model-v2.md`: the data model (partly built). Read it before changing how words or saved data are stored.
- Generated, **never hand-edit**: `data/words.js`, `data/audio.js`, `audio/`.
- `dev-notes/`: the developer's personal Obsidian vault (feature notes, test harness). Git-ignored; never commit it.

## Code structure
Plain `<script>` files. Each is one IIFE that adds its public functions to `window.HocTu` (`HocTu.progress = { … }`). **Each layer may only use the ones above it:**

| Layer | Files |
|---|---|
| `js/core/` | `dom` ($, esc, toast), `dates`, `events` (on/emit), `storage` (IndexedDB), `state` (saved data in memory, settings), `audio` |
| `js/languages/` | `vi-tones` (tone-mark helpers) |
| `js/lexicon/` | `entries` (the words, levels, topics, dates), `meanings` (glosses, `label()`, `conflicts()`), `edits` (your own changes to meanings) |
| `js/learning/` | `srs` (strength maths, no DOM), `progress`, `selection` (which words to practise), `answers` (`check()`), `questions` (`buildQuestion()`, `takeRound()`) |
| `js/games/`, `js/notes/` | `registry`, `session`, one file per game · `notes`, `markdown`, `editor`, `note-window` |
| `js/backup/` | `convert` (old format ↔ new), `records` (check and merge user records), `backup` (export, import, merge, reminders), `migration` (the move from localStorage). No page code. |
| `js/ui/` | `navigation`, `dialog`, `settings`, `keyboard`, `added-filter`, `home`, `meaning-form`, `word-details` (strength, meaning cells, `openWord()`), `vocabulary-list` (My Lexicon), `stats`, `backup-panel` |
| `js/app.js` | start-up only |

- **One owner per kind of data:** progress and history → `learning/progress.js`, pages (notes) → `notes/notes.js`, your own meanings and patches → `lexicon/edits.js`, settings and meta → `core/state.js`. Others call the owner's functions; `all()` is for reading only.
- **Only `lexicon/entries.js`** reads `window.WORDS`, `window.TAGS`, `window.REMOVED` or a word's `level`/`topic`/`added`. Use `entries.all()`, `levelOf(w)`/`topicOf(w)` (IDs), `levelName(w)`/`topicName(w)` (to show), `addedOn(w)`, `addedIn(w, filter)`, and don't keep copies.
- **`entries.all()` is the sheet plus the user's changes**, rebuilt on `lexicon:changed`: `edits.js` patches deck meanings and adds new ones. `entries.inDeck(id)` is the sheet's own version. Don't mutate words. In selections, `"none"` (`levelKey`, `topicKey`) stands for Undetermined or No topic.
- **Anything worked out from the words** (lookups, caches) must be cleared on the `lexicon:changed` event.
- **Only `core/storage.js`** uses IndexedDB or knows the `hoc-tu-v1` key. Owners save with `state.put(store, id, value)`, `state.add()` (counts) and `state.replace()`. Memory changes at once; the returned promise says whether it was saved.
- **Don't read saved data while a file loads.** It isn't there until `migration.start()` finishes in `app.js`, and the page is `inert` until then. Adding event listeners is fine.
- **A lower layer that needs something from a higher one emits an event** (`storage:failed`, `state:reloaded`, `view:show`, `view:shown`, `note:saved`, `note:closed`, `backup:exported`).
- New file: add a `<script>` tag in `index.html`, inside its layer. New page: `nav.page(name, render)`.
- Check with `python3 dev-notes/test-harness/check_structure.py`.

## Commands
```bash
source .venv/bin/activate          # Python venv (Linux)
python update.py                   # rebuild words + record audio for new words
python update.py --no-audio        # rebuild words only (fast; use this when testing)
python update.py --watch           # auto-update on spreadsheet save
tools/study.sh                     # the study copy at http://127.0.0.1:5500 (real data)
tools/dev.sh                       # this folder at http://127.0.0.1:8800 (practice data; Live Server uses the same port)
python3 tools/make_practice_backup.py   # pretend data to import at 8800
git config core.hooksPath tools/hooks   # turn on the safety gate (once per clone)
```
The game must also work when `index.html` is opened directly (`file://`).

## Hard rules
- **Keep `file://` working:** no `fetch()`, no ES modules (`import`/`export`), no build tools. Data is loaded with `<script>` tags that set `window.WORDS`, `window.TAGS`, `window.REMOVED` (words no longer in the sheet), `window.WORDS_META` and `window.AUDIO`.
- **No new runtime dependencies** in the browser. Google Fonts is the only external request, and the app must still work offline without it.
- **IDs are permanent and looked up in `vocab/ids.json`, never calculated** (`tools/ids.py`). A word's `id` is its meaning's ID, and progress is keyed by it. Notes are keyed by `entry`, which all meanings of a word share. Old IDs happen to be a hash of `vi|en`; new ones are random, and the user's own meanings start with `u`. Matching rules: `docs/data-model-v2.md`, tests: `dev-notes/test-harness/test_ids.py`.
- **Audio files are keyed by** `sha1(vietnamese text)[:12]` (`tools/audio.py`). `data/audio.js` maps Vietnamese text to a file name. Words without audio fall back to the browser `speechSynthesis` voice.
- **Normalise Vietnamese strings to NFC.** Tone logic in `js/languages/vi-tones.js` works on NFD internally. Southern Vietnamese merges hỏi/ngã in speech, but spelling still distinguishes them.
- **User-facing text:** English UI; Vietnamese for praise and feedback ("Đúng rồi!").
- **Escape anything from the spreadsheet** with `esc()` before inserting it into HTML. The same goes for meanings the user types, and for notes: `mdInline()` escapes first and only adds `<strong>`, `<em>` and `<mark>`.
- **Notes are stored as raw Markdown** (Obsidian syntax), never as HTML. They're rendered only for display.

## Stored data
Two IndexedDB databases, both read into memory at start-up (`state.data`). Only changed records are written.
- `hoc-tu` → `settings`: whole-app settings (`volume, speed, voice, audio, hiddenCols, strengthView`).
- `hoc-tu:en-vi` (one per lexicon) → `progress`, `history`, `pages`, `entries`, `meanings`, `relations`, `patches`, `tags`, `layout`, and `settings` (`level` and `cats` as tag IDs, `added, direction, size, pool`, and `meta` for backup reminders). `meanings` and `patches` are written by `edits.js`. Nothing creates the other kinds yet, but storage and backups already handle them.
- `_info` in each holds `ready` (set once the first fill is complete) and `version` (changes on every write, so other tabs notice).

Shapes: `docs/data-model-v2.md`. Notes to remember:
- `progress[id] = { s, box, due, seen, right, wrong, last, lapsed? }`, `history["YYYY-MM-DD"] = count`. `s` = stability in days (source of truth); `box` (0–7) is derived from it with `SRS.boxFor`.
- `pages[id] = { id, text, updated, title?, added?, deleted? }`. **A word's page uses its entry ID** (`entries.pageOf(w)`), so all its meanings share one. A deleted page keeps its record with `text: ""`, so merges don't bring it back.
- Records the user makes have `added` (set once, never changed), `updated`, and `deleted` when removed.
- Call `state.touch()` after any change the user would want backed up.
- **Two tabs:** review counts are added inside the database, and a tab rereads everything when it's returned to or notices another tab's write (`state:reloaded`).
- **A failed write** stays queued and goes with the next one. The red banner shows until then.

**The move from localStorage** (`backup/migration.js`) happens once: a safety copy downloads, then everything is written in one transaction. `hoc-tu-v1` is never changed or removed. If the move fails, the app runs on the old format and tries again at the next start (`state.usingOld`). If the database won't open *after* the move, the app stops instead of showing the outdated copy.

Backups (Progress → Your data) use `{ app: "hoc-tu", format: 4, lexicon: "en-vi", exportedAt, progress, history, settings, pages, entries, … }`. Formats 2 and 3 still import through `convert.js`, the same code as the move. If the shape changes, bump `BACKUP_FORMAT` and keep `readBackup()` able to read older files. Every record passes through `records.clean()`, which drops unknown fields: **a new field must be added to `SHAPES` there, or backups lose it.** Merge is "newest wins": per word by `last`, per record by `updated`, per day by the higher count, except that `added` keeps the earliest day. An old note never replaces the page of a word with several meanings: it's added under a heading, or skipped if it's already there.

`http://localhost:8000` and `file://` are different origins with separate storage. Backups are the only way to move data between them. On `file://`, Firefox also keeps separate storage for each file path, so moving or renaming the project folder makes saved data seem to disappear: export a backup first.

**Two addresses, so unfinished code never touches real data:**
- **Real study data lives at `127.0.0.1:5500`,** served by `tools/study.sh` from `../hoc-tu-study`, a git worktree on branch `study`. It only changes when a tested branch is brought in (`git -C ../hoc-tu-study merge --ff-only <branch>`). The branch must include the storage move (stage 3), or the old code would read `hoc-tu-v1` and ignore the database. **Never open, test or migrate data there.**
- **Practice data lives at port 8800** (Live Server, or `tools/dev.sh`), with a PRACTICE DATA badge. Load pretend data with `tools/make_practice_backup.py`. Manual checks happen here; automated tests use their own throwaway Firefox profiles.
- `localhost` and `127.0.0.1` are different origins with separate data.
- **Before any change to storage, migration or backups, remind the user to export a backup** from the study address.

## Entry window
The pencil in My Lexicon calls `wordDetails.openWord(w)`. `data-view` on `#note-overlay` says what's showing:
- `entry`: a cell per meaning, two to a row, then a `+` cell, then the **Page** and **Relations** buttons. The whole window scrolls, with the word on top.
- `page`: the same, with the note below to read.
- `edit`: only the editor. Saving or cancelling returns to reading.

Keep in mind:
- **`note-window.js` knows nothing about words.** It opens `{ id, title, subtitle, details }`, where `details` is ready-made HTML. Without `details` (a standalone page) the page opens straight away. `noteWindow.update()` refreshes the top without touching an open editor.
- **`meaning-form.js` asks, `lexicon/edits.js` saves.** A new field on a meaning needs: `values()`, `clean()` and `edit()` in `edits.js`, `build()` and `patched()` in `entries.js`, `SHAPES` in `records.js`, and the form.
- Glosses are typed one per line, because some contain commas.
- Meanings can't be changed while `state.usingOld` is true: the old format has no place for them.
- **Relations is only a button for now.** Plan: a list and a small graph in stage 4, the full graph in stage 5.

## My Lexicon
- Columns are listed in `BROWSE_COLS`. To add one, update the `<th>` in `index.html`, the row template in `drawTable()`, add a `#browse-table.hide-cN` CSS rule, and bump the `colspan` of the "Showing first 600" row.
- Range filters (`+` in the Strength / Last review chips) are configured in `COL_FILTERS` and parsed by `parseRange()` (`3`, `1-2`, `6+`).
- The note editor (`js/notes/editor.js`) is a home-made live Markdown editor on a `contenteditable` div. Each line is a `<div class="ln">` whose `textContent` must equal that source line exactly. Markers sit in `<span class="mk">` and show only on `.active` lines. Don't re-render during IME composition (Vietnamese Telex/VNI). It has its own undo stack. `mdInline()` in `markdown.js` contains invisible private-use characters: edit around them, and never retype or copy the function by eye.

## Strength and games
Strength is a forgetting-curve model (stability `s`, recall `R = 1/(1 + t/9s)`, due when `t = s`). Full reasoning and equations: `dev-notes/Reference/Strength and spaced repetition.md`; game registry: `dev-notes/Features/Game framework.md`.
- **Games never read the words themselves.** They show `play.current.q`, made by `buildQuestion(w, game, side)`: the prompt, any hint, the options, and a `notice` when the card was turned around. Draw it with `play.askHtml(q)` and `play.englishHtml(w)`. Match pairs uses `takeRound()`.
- **A true answer is never marked wrong.** `check()` returns `again: true` for another meaning of the word, or another word for the same English: show the note, score nothing, let them retry.
- **The model never knows game names.** Games declare a task kind (`spot` recognition, `reveal` self-rated recall, `build` assemble from pieces, `produce` type/say from nothing) and report a credit `c` from 0 to 1. Dots and classes (unconfident < 7 days ≤ confident < 30 days ≤ mastered) depend only on `s`.
- **Adding a game:** create `js/games/<name>.js` that calls `HT.games.add(id, { … })`, and add its `<script>` tag (games appear on the home page in that order). Fields: (`name, icon, blurb, kind, format, skill, render` or `start`, optional `onKey`, `noCards`). `format` says which questions it needs: `flip`, `options`, `typed`, `tones`, `pairs`. The mode card is generated. Use `HT.session` (`play.current`, `play.next()`, `play.feedback()`). Report each answer with `play.record(w, { c, options?, answerLang?, prompt? })`, never by writing `progress` directly. Use the shared scorers: `check()` for typed text, `ok ? 1 : 0` with `options` for choices, `SRS.CONFIG.ratingCredit[q]` for ratings. Guard answer handlers with `play.tooSoon()`. Nothing in `srs.js` should need to change.
- **New kind of evidence?** Add it to `SRS.CONFIG.kinds` (weight, ceiling, first) rather than special-casing a game. Keep `adjust` for small per-game tweaks (clamped 0.8–1.2).
- **Changing the point system:** edit numbers in `SRS.CONFIG` (`js/learning/srs.js`) only. Then run `dev-notes/test-harness/s.html?step=unit` (update the expected values there) and re-run the simulation numbers in the dev note. Changing `intervals`, `confidentAt` or `masteredAt` moves everyone's dots and classes, but needs no data migration because they're derived from `s`. Changing the *stored shape* of `progress` needs a conversion in `progress.upgrade()`, a `readBackup()` update and a `BACKUP_FORMAT` bump.
- **Type it near misses** are scored in `check()` with `TEXT_CREDIT` (hỏi/ngã swap, typo, tones, accents). Credit ≥ `SRS.CONFIG.passCredit` (0.5) counts as right; lower credit is a partial miss with a smaller loss. A one-letter slip that spells another word's real answer (`con cò` for `con bò`) is wrong, not a typo (`isOtherWord()`). Order: right → true but not this one → different word → typo.
- **Undo** (`Z`) restores the snapshot `grade()` returns; keep `grade()` the only writer of `progress` during play so undo stays correct.

## Settings menu
The gear (top right) opens a drawer generated from `SETTINGS_MENU` in `js/ui/settings.js`. To add a setting, add a field there (`key, type: select|toggle|range|button, label, hint?, options|min/max/step/fmt|run, disabled?(), apply?(value)`) and a default for the key in `APP` or `LEXICON` (`js/core/state.js`). No HTML is needed, and values are read with `settings.get(key)`, changed with `settings.set({ … })`, and included in backups automatically. Group new things into sections (e.g. Appearance, Your data). Dark mode should swap the CSS variables in `:root` rather than adding per-element rules. Test with `dev-notes/test-harness/set.html`.

## Testing changes
- **Safety gate:** every commit runs `tools/hooks/pre-commit`: the structure check, `test_ids.py` (when `tools/`, `update.py` or `vocab/` changed), the sheet rule (the spreadsheet is committed with `vocab/ids.json` and `data/words.js`), and the smoke test (when `js/`, `css/`, `index.html` or `data/` changed). **Never use `git commit --no-verify`. If the safety gate fails, fix the problem or ask the user.**
- **Quick check:** `python3 dev-notes/test-harness/smoke.py` clicks through every game and page in about 5 seconds.
- **Backups:** `d.html?step=roundtrip` exports everything saved, wipes, imports and compares the databases store by store. A field the app saves but `SHAPES` doesn't list fails it.
- **Any JS change:** `python3 dev-notes/test-harness/run_all.py .` runs every test page in headless Firefox (about 2 minutes). For a change that shouldn't alter behaviour, also compare with the old version: `git archive HEAD | tar x -C <old dir>`, link `audio` into it, then `run_all.py . --compare <old dir>` must report 0 differences.
- Strength/game changes: run `dev-notes/test-harness/s.html` steps `unit`, `play`, `undo`, `browse`, `stats`, `backup`. It POSTs its PASS/FAIL log to `/log`, and `dev-notes/test-harness/logserver.py` saves it to a file, so you get text instead of screenshots (see `dev-notes/Reference/Testing.md`).
- After JS/CSS edits: open the game, try every mode (Flashcards, Multiple choice, Type it, Tone hunter, Match pairs), the My Lexicon and Progress pages, and check the browser console for errors.
- Open the app with `?dev` to get buttons that push the My Lexicon "Last review" counter forward (display only; offset stored in `hoc-tu-dev-offset`).
- Meanings, questions and the Added filter: `m.html` steps `rules` (every word in every game), `play`, `added`, `saved`.
- Storage, the move and backups: `d.html` steps `move`, `broken`, `tabs`, `backup`, `limit`. Test pages must wait for `__hocTu.ready`; `__hocTu.saved()` gives everything in the old format.
- The entry window: `n.html` steps `entry` (views, notes, focus) and `meanings` (edit, add, reset, remove, layout, backup, restart). `n.html?step=look&word=đá&page=1` only opens it, for a screenshot.
- For notes, also check: typing, Enter/Tab in lists, undo, paste, saving, the "Save your changes?" prompt, and typing with a Vietnamese input method.
- No Node or Chrome here. Headless Firefox screenshots of scripted test pages work well: see `dev-notes/Reference/Testing.md` and `dev-notes/test-harness/`.
- After Python edits: `python update.py --no-audio` should print "no changes" on an unchanged sheet, and `python dev-notes/test-harness/test_ids.py` should report 0 failed.
- Don't run a full audio recording (~30–60 min) unless asked. For audio tests use `--limit 5`.
