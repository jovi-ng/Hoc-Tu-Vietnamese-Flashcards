"""One command to update the game after you edit the spreadsheet.

    python update.py            rebuild the word list + record audio for new words
    python update.py --watch    keep running; updates every time you save the spreadsheet

In VS Code: Ctrl+Shift+B runs "Update words". Terminal → Run Task… → "Watch spreadsheet" starts watch mode.

More options:
    --no-audio           skip audio this time
    --voice "Thái Sơn"   change voice (saved to config.json); add --match-voice to re-record old words
    --match-voice        re-record words recorded with a different voice
    --force-audio        re-record everything
    --list-voices        show VieNeu's preset voices
    --limit N            record at most N phrases (handy for testing a voice)

Settings live in config.json (spreadsheet path, voice, audio on/off).
"""
import argparse
import copy
import sys
import time
import zipfile

if sys.version_info < (3, 9):
    sys.exit("Please use Python 3.9 or newer.")
try:  # Windows terminals choke on Vietnamese characters otherwise
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

from tools.config import load_config, save_config, spreadsheet_path, ROOT
from tools.ids import load_ids, save_ids, starter_ids, assign, today
from tools.vocab import read_workbook, load_words_js, write_words_js, describe_changes, build_tags, load_parents
from tools.audio import AudioGenerator, sync_audio


def run_once(cfg, args, gen, should_stop=None):
    sheet = spreadsheet_path(cfg)
    print(f"\n[{time.strftime('%H:%M:%S')}] Reading {sheet.relative_to(ROOT) if sheet.is_relative_to(ROOT) else sheet}")
    rows, warnings = read_workbook(sheet)
    words, ids = [], None
    if rows:
        # The first run starts the list from the words already in the game, so they keep their IDs and get no date.
        ids = load_ids() or starter_ids(load_words_js())
        before = copy.deepcopy(ids)
        words, kept, unclear = assign(ids, rows, today() if ids["meanings"] else None)
        warnings += unclear
    for w in warnings[:15]:
        print(f"  ! {w}")
    if len(warnings) > 15:
        print(f"  ! …and {len(warnings) - 15} more warnings")
    if not words:
        return

    changes = describe_changes(before, words, ids) + kept
    for line in changes or ["no changes"]:
        print(f"  {line}")
    tags = build_tags(words, ids, load_parents())
    save_ids(ids)                                   # first, so a word can't be in the game without its ID being saved
    write_words_js(words, tags, ids, sheet)
    levels = [t["name"] for t in tags if t["kind"] == "level"]
    print(f"  Word list saved: {len(words)} words, {len(tags) - len(levels)} topics, levels: {', '.join(levels)}")

    if args.no_audio or not cfg.get("audio", True):
        print("  Audio skipped.")
    elif gen is None:
        print("  Audio skipped: VieNeu isn't installed (pip install vieneu). The game will use the browser voice.")
    else:
        finished = sync_audio(words, gen, force=args.force_audio, match_voice=args.match_voice,
                              prune=cfg.get("prune_audio", True), limit=args.limit, should_stop=should_stop)
        if not finished:
            return
    print("  ✓ Done. Refresh the game page to see the changes.")


def watch(cfg, args, gen):
    sheet = spreadsheet_path(cfg)
    print(f"Watching {sheet.name}: save it in Excel and the game updates. Press Ctrl+C to stop.")
    last = None

    def mtime():
        try:
            return sheet.stat().st_mtime
        except FileNotFoundError:  # Excel sometimes replaces the file while saving
            return None

    while True:
        m = mtime()
        if m is not None and m != last:
            time.sleep(1.0)  # let Excel finish writing
            if mtime() != m:
                continue
            try:
                # while recording audio, stop early if the sheet is saved again
                run_once(cfg, args, gen, should_stop=lambda: mtime() not in (m, None))
            except (PermissionError, OSError, KeyError, ValueError, zipfile.BadZipFile) as e:
                print(f"  Couldn't read the spreadsheet yet ({e}); retrying…")
                time.sleep(2)
                continue
            last = m
            args.force_audio = False  # a forced re-record only happens once
        time.sleep(1.5)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--watch", action="store_true", help="re-run every time the spreadsheet is saved")
    ap.add_argument("--no-audio", action="store_true", help="don't record audio this run")
    ap.add_argument("--voice", help="set the VieNeu voice (saved in config.json)")
    ap.add_argument("--match-voice", action="store_true", help="re-record words that use a different voice")
    ap.add_argument("--force-audio", action="store_true", help="re-record all audio")
    ap.add_argument("--list-voices", action="store_true", help="list VieNeu preset voices")
    ap.add_argument("--limit", type=int, help="record at most N phrases")
    args = ap.parse_args()

    cfg = load_config()
    if args.voice:
        cfg["voice"], cfg["ref_audio"] = args.voice, ""
        save_config(cfg)
        print(f"Voice set to {args.voice} (saved in config.json).")

    want_audio = cfg.get("audio", True) and not args.no_audio
    gen = AudioGenerator(cfg) if (want_audio or args.list_voices) and AudioGenerator.available() else None

    if args.list_voices:
        if gen is None:
            sys.exit("VieNeu isn't installed. Run:  pip install vieneu")
        for label, vid in gen.list_voices():
            print(f"  {vid:<18} {label}")
        print('\nPick one with:  python update.py --voice "<name>" --match-voice')
        return

    try:
        if args.watch:
            watch(cfg, args, gen)
        else:
            run_once(cfg, args, gen)
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
