"""Make a backup full of pretend data, to load at the practice address (http://127.0.0.1:8800).

    python3 tools/make_practice_backup.py [out.json]     default: practice-backup.json in this folder (not committed)

Then in the practice copy: Progress → Your data → import it. Never import it at the study address (port 5500).
It holds progress for about 200 words (new, unconfident, confident and mastered), 60 days of history, a few notes,
one edited deck meaning and one meaning of your own. The same file every time (fixed random seed), dated from today.
"""
import json, pathlib, random, sys, time
from datetime import date, timedelta

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from tools.vocab import load_words_js

DAY = 86400000
INTERVALS = [0, 1, 3, 7, 14, 30, 60, 120]  # SRS.CONFIG.intervals in js/learning/srs.js


def box_for(s):
    return max(k for k, iv in enumerate(INTERVALS) if s >= iv)


def main():
    words = load_words_js()
    if not words:
        sys.exit("No words: run python update.py --no-audio first.")
    rnd, now = random.Random(7), int(time.time() * 1000)
    out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent / "practice-backup.json")

    progress = {}
    for w in rnd.sample(words, min(200, len(words))):
        s = rnd.choice([0.5, 1, 2, 4, 9, 15, 25, 40, 70, 130])
        last = now - int(rnd.uniform(0, 1.6) * s * DAY)       # some due, some not
        seen = rnd.randint(1, 25)
        right = rnd.randint(seen // 2, seen)
        progress[w["id"]] = {"s": s, "box": box_for(s), "due": last + int(s * DAY), "seen": seen, "right": right, "wrong": seen - right, "last": last}

    history = {(date.today() - timedelta(days=d)).isoformat(): rnd.randint(5, 60) for d in range(60) if rnd.random() < 0.75}

    first = {}
    for w in words:
        first.setdefault(w["entry"], w)
    noted = list(first.values())[:5]
    pages = {w["entry"]: {"id": w["entry"], "text": f"Practice note for **{w['vi']}**.\n\n- example line\n- [[{noted[0]['vi']}]]", "updated": now} for w in noted}
    pages["practice-page"] = {"id": "practice-page", "title": "Practice page", "text": "A standalone page, not tied to a word.", "added": date.today().isoformat(), "updated": now}

    edited, owner = words[1], words[2]
    patches = {edited["id"]: {"id": edited["id"], "addGloss": ["practice gloss"], "updated": now}}
    meanings = {"upractice01": {"id": "upractice01", "entryId": owner["entry"], "gloss": ["practice meaning"], "explain": "made by make_practice_backup.py",
                                "level": owner.get("level"), "topic": owner.get("topic"), "added": date.today().isoformat(), "updated": now}}

    data = {"app": "hoc-tu", "format": 4, "lexicon": "en-vi", "exportedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "progress": progress, "history": history, "settings": {}, "pages": pages, "entries": {}, "meanings": meanings,
            "relations": {}, "patches": patches, "tags": {}, "layout": {}}
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Wrote {out}: {len(progress)} words with progress, {len(history)} days, {len(pages)} pages. Import it at http://127.0.0.1:8800 only.")


if __name__ == "__main__":
    main()
