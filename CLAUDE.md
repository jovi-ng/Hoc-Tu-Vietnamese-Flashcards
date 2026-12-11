# Học Từ: Vietnamese flashcards

Flashcard game for learning Vietnamese (**Southern dialect**), built from a vocabulary spreadsheet.
Static web app (plain HTML/CSS/JS, no framework, no build step) plus a Python updater.

## Layout
- `vocab/Vietnamese_Vocabulary.xlsx`: source of truth for all words. Each sheet is a level (`1 · Basic`). Column A = Vietnamese, B = English. A row with only column A filled starts a topic (`Family (32)`).
- `update.py` + `tools/` (`config.py`, `vocab.py`, `audio.py`): rebuild `data/words.js` from the sheet and record audio for new words with VieNeu-TTS.
- `config.json`: user settings (spreadsheet path, voice, audio on/off).
- `index.html`, `css/style.css`, `js/tones.js` (tone-mark helpers), `js/app.js` (all game logic).
- Generated, **never hand-edit**: `data/words.js`, `data/audio.js`, `audio/`.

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
- **Escape anything from the spreadsheet** with `esc()` before inserting it into HTML.

## Testing changes
- After JS/CSS edits: open the game, try every mode (Flashcards, Multiple choice, Type it, Tone hunter, Match pairs), the Word list and Progress pages, and check the browser console for errors.
- After Python edits: `python update.py --no-audio` should print "no changes" on an unchanged sheet.
- Don't run a full audio recording (~30–60 min) unless asked. For audio tests use `--limit 5`.
