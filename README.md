# Học Từ: Vietnamese flashcards

A flashcard game built from your Vietnamese vocabulary spreadsheet. It's plain HTML, CSS and JavaScript with no build step, plus one Python script that keeps the game in sync with the spreadsheet.

## First-time setup

1. Open this folder in VS Code (`File → Open Folder…`) and install the suggested extensions: **Live Server** and **Python**.
2. Open a terminal (`Terminal → New Terminal`) and set up Python:
   ```bash
   python -m venv .venv
   # Windows:  .venv\Scripts\activate        macOS/Linux:  source .venv/bin/activate
   pip install -r requirements.txt
   ```
   When VS Code asks whether to use the new `.venv` environment, say yes. You can also pick it from the Python version in the status bar.
   `requirements.txt` includes VieNeu for the Southern voice. If you don't want recorded audio, run `pip install openpyxl` instead.
3. Right-click `index.html` → **Open with Live Server**. It opens at `http://127.0.0.1:8800`, the **practice address**, with a PRACTICE DATA badge. Load pretend data there with `python3 tools/make_practice_backup.py` (Progress → Your data → import).
4. Study at the **study address**, `http://127.0.0.1:5500`, served by `tools/study.sh` from a separate, stable copy of the code:
   ```bash
   git worktree add -b study ../hoc-tu-study <tested branch>
   ln -s "$PWD/audio" ../hoc-tu-study/audio
   tools/study.sh
   ```
   Edits in this folder never reach it until you bring in a tested branch: `git -C ../hoc-tu-study merge --ff-only <branch>`. Each address keeps its own progress; backups move data between them.
5. Turn on the safety gate, which runs quick checks before every commit: `git config core.hooksPath tools/hooks`.

## Adding words or topics: the whole workflow

1. Edit **`vocab/Vietnamese_Vocabulary.xlsx`** and save it.
2. Press **Ctrl+Shift+B** in VS Code (or run `python update.py`).

That's it. The script:
- rebuilds the word list and tells you what changed (`+ 3 new words: xịn, đỉnh, …`, `+ new topic: Basic › Slang`),
- warns about problems such as English with no Vietnamese, or duplicate rows,
- records Southern audio for the **new words only**, and deletes audio for words you removed,
- keeps your progress, even when you reword a word, fix its spelling, or split one row into two. Each word has a permanent ID in `vocab/ids.json`, with the day it was added. **Keep that file with the spreadsheet** (commit both).

Live Server reloads the game automatically when the word list changes.

### Even easier: watch mode
Run **Terminal → Run Task… → Watch spreadsheet** (or `python update.py --watch`) and leave it running. Every time you press save in Excel, the game updates by itself. If you save again while audio is still recording, it picks up your edits first and then carries on recording.
To start watching automatically whenever you open the folder, see the comment in `.vscode/tasks.json`.

### Spreadsheet rules
Same layout as now:
- **Each sheet is a level.** `1 · Basic`, `2 · Medium`… The number sets the order and is hidden in the game. Add a sheet such as `4 · Expert` and a new level appears.
- **Column A = Vietnamese, column B = English.** The header row is optional.
- **A row with only column A filled starts a new topic**, e.g. `Slang (12)`. The `(12)` count is optional and ignored, so you don't need to keep it accurate.
- Blank rows are fine. Hidden sheets are skipped.

Moving a word to another topic keeps its progress, and so does changing its Vietnamese or its English (one at a time). If the script can't tell what a row used to be, it warns you and treats it as new.

- **`/` separates interchangeable answers**: `rock / stone`. Any of them is accepted.
- **Brackets hold an explanation**: `just (recently)`. A row with only brackets, like `(books)`, is a word with no direct translation.
- **Give a separate meaning its own row**: đá = `rock / stone`, and đá = `to kick`.

## Settings: `config.json`
```json
{
  "spreadsheet": "vocab/Vietnamese_Vocabulary.xlsx",
  "audio": true,
  "voice": "Thục Đoan",
  "ref_audio": "",
  "vieneu_mode": "v3turbo",
  "prune_audio": true
}
```
- `spreadsheet` can point anywhere, e.g. a OneDrive copy: `"C:/Users/you/OneDrive/Vietnamese.xlsx"`. Leave it empty to use whichever single `.xlsx` is in `vocab/`.
- `audio: false` turns recording off. The game then uses the browser voice.
- `ref_audio` is a 3–5 second `.wav` of a real Southern speaker (with their permission). If set, every word is recorded in that voice instead of the preset `voice`.

## Southern voice (VieNeu-TTS)
[VieNeu-TTS](https://github.com/pnnbao97/VieNeu-TTS) is a free, open-source Vietnamese text-to-speech model that runs offline on your CPU and has Southern voices. Recordings are saved once in `audio/`, so the game never has to wait for them.

- **The first full recording** of about 2,300 phrases takes very roughly 30–60 minutes. After that, updates only record new words, which takes seconds.
- The first run also downloads the model, once.
- Install [ffmpeg](https://ffmpeg.org/download.html) for small MP3s instead of WAVs (`winget install ffmpeg` / `brew install ffmpeg`). This is optional.

**Changing voice:**
```bash
python update.py --list-voices                     # all presets
python update.py --voice "Thái Sơn" --limit 20 --match-voice   # audition on 20 words
python update.py --match-voice                     # happy? re-record the rest
```
Southern presets include **Thục Đoan, Mỹ Duyên, Kim Thanh, Thùy Dung** (female) and **Thái Sơn, Minh Triết, Đức Trí** (male). Names can change between VieNeu versions, so check `--list-voices`.

| Command | What it does |
|---|---|
| `python update.py` | update words + record audio for new words |
| `python update.py --watch` | keep updating whenever the spreadsheet is saved |
| `--no-audio` | skip audio this run |
| `--voice NAME` | change voice (saved to config.json) |
| `--match-voice` | re-record words that were recorded with a different voice |
| `--force-audio` | re-record everything |
| `--limit N` | record at most N phrases |
| `--list-voices` | list VieNeu voices |

In the game, **Settings → Voice** switches between your recordings and the browser voice. Words without a recording always fall back to the browser voice.

> Southern Vietnamese merges the hỏi and ngã tones, so "mả" and "mã" sound the same. That's how the accent works, so in Tone hunter you tell those two apart by spelling.

**Browser voice:** these voices are Northern-accented. If you hear nothing, install a Vietnamese voice: Windows → Settings → Time & language → Speech → Add voices; macOS → System Settings → Accessibility → Spoken Content → System voice → Manage voices.

## Game modes
| Mode | What it does |
|---|---|
| 🃏 Flashcards | Flip, then rate it **Again / Hard / Good / Easy**. Spaced repetition (1, 3, 7, 14, 30, 60, 120 days) decides when it returns. |
| 🎯 Multiple choice | Four options. Wrong answers come from the same topic. |
| ⌨️ Type it | English accepts any one translation. Answering with another meaning of the word gets another try. Vietnamese needs the right tones, and an on-screen bar adds ă â đ ê ô ơ ư and tone marks. |
| 🎵 Tone hunter | Four spellings that differ only in tone marks. Pick the right one. |
| 🧩 Match pairs | Match six Vietnamese and English pairs against the clock. |

**Keyboard:** `Space` flip · `1–4` rate or choose · `Enter` next · `S` listen · `Esc` end.
Progress is saved in your browser. **Progress → Export** makes a backup.

## Files
```
vocab/                  your spreadsheet (edit this), and ids.json (written by update.py: don't edit or delete)
config.json             settings
update.py               the one command
tools/                  update.py's helpers (vocab.py reads the sheet, audio.py records), study.sh / dev.sh,
                        make_practice_backup.py, hooks/pre-commit (the safety gate)
index.html, css/        the game's page and styling
js/                     the game's code, one folder per part (games/, notes/, ui/…)
docs/                   design documents
data/words.js           generated word list (don't edit)
data/audio.js, audio/   generated recordings (don't edit)
```
