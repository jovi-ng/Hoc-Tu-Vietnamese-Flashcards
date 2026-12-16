"""Permanent IDs, and the day each word was added. Saved in vocab/ids.json: commit it together with the spreadsheet.

IDs are never worked out from the text. Each spreadsheet row is matched to a saved meaning instead, so rewording a word,
fixing its spelling or moving it keeps its progress. The rules are in docs/data-model-v2.md ("IDs").

  meanings  id -> { entry, vi, en, level, topic, added?, gone? }   gone = no longer in the spreadsheet
  entries   id -> Vietnamese text (rows with the same text share one)
  levels, topics   id -> name
"""
import json
import os
import re
import secrets
import time
from collections import defaultdict

from .config import VOCAB_DIR

IDS_FILE = VOCAB_DIR / "ids.json"
PARTS = ("levels", "topics", "entries", "meanings")
ALSO = re.compile(r"\((?:also|same word as)\b[^)]*\)", re.I)   # 'sugar (also "road")' doesn't mean road
SMALL = {"a", "an", "the", "to", "of", "or", "and", "be", "is"}


def today() -> str:
    return time.strftime("%Y-%m-%d")  # local day, like history in the app


# ---------- the file ----------
def load_ids(path=None):
    """The saved list, or None if there isn't one yet. Stops if it can't be read: starting again would lose every date."""
    path = path or IDS_FILE
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if not all(isinstance(data[k], dict) for k in PARTS):
            raise ValueError("not an ID list")
        return data
    except (ValueError, KeyError, TypeError) as e:
        raise SystemExit(f"{path} can't be read ({e}).\nIt holds the IDs that keep your progress, so nothing was changed. "
                         "Restore it, for example with:  git checkout vocab/ids.json")


def save_ids(data, path=None):
    """One record per line, so changes are easy to read in git. Written in one step, so a crash can't leave half a file."""
    path = path or IDS_FILE
    dump = lambda v: json.dumps(v, ensure_ascii=False)
    body = ",\n".join(f'"{k}": {{\n' + ",\n".join(f"{dump(i)}: {dump(v)}" for i, v in data[k].items()) + "\n}" for k in PARTS)
    tmp = path.with_suffix(".tmp")
    tmp.write_text('{\n"version": 1,\n' + body + "\n}\n", encoding="utf-8")
    os.replace(tmp, path)


def starter_ids(old_words):
    """The first list, from the words already in data/words.js. Their IDs stay as they are, and they get no date."""
    data = {k: {} for k in PARTS}
    for w in old_words:
        if isinstance(w.get("id"), str) and "cat" in w:
            data["meanings"][w["id"]] = {"entry": entry_for(data, w["vi"]), "vi": w["vi"], "en": w["en"],
                                         "level": tag_for(data["levels"], w["level"]), "topic": tag_for(data["topics"], w["cat"])}
    return data


def new_id(taken, prefix="") -> str:
    while True:
        i = prefix + secrets.token_hex(5)
        if i not in taken:
            return i


def find(names, text):
    return next((i for i, n in names.items() if n.lower() == text.lower()), None)


def entry_for(data, vi):
    i = find(data["entries"], vi) or new_id(data["entries"], "e")
    data["entries"][i] = vi
    return i


def tag_for(tags, name):
    i = find(tags, name) or new_id(tags, "t")
    tags[i] = name
    return i


# ---------- matching rows to saved meanings ----------
def words_in(en) -> list:
    found = re.findall(r"\w+", ALSO.sub(" ", en).lower())
    return [w for w in found if w not in SMALL] or found


def covers(whole, part) -> bool:
    """Every word of part is in whole: 'bland' is part of 'light (colour); bland'."""
    p = words_in(part)
    return bool(p) and set(p) <= set(words_in(whole))


def overlap(a, b) -> bool:
    return bool(set(words_in(a)) & set(words_in(b)))


def in_order(whole, parts, en=lambda x: x):
    """Parts in the order they appear in the whole."""
    order = words_in(whole)
    return sorted(parts, key=lambda p: min(order.index(w) for w in words_in(en(p)) if w in order))


def match_same_vi(olds, news, log):
    """olds: [(id, record)] that left the sheet, news: rows that appeared, all with the same Vietnamese.
    Returns [(row, id or None, record whose date it takes)]. Rows that aren't returned are left for the next rule."""
    row_en, rec_en = (lambda r: r["en"]), (lambda o: o[1]["en"])
    if len(olds) == 1:
        (oid, rec), = olds
        if len(news) == 1:
            return [(news[0], oid, rec)]                                       # reworded
        parts = [r for r in news if covers(rec["en"], r["en"])]
        if parts:
            first, *rest = in_order(rec["en"], parts, row_en)
            if rest:
                log.append(f"split: {rec['vi']} = {rec['en']}. “{first['en']}” keeps the progress")
            return [(first, oid, rec)] + [(r, None, rec) for r in rest]
    elif len(news) == 1 and all(covers(news[0]["en"], o[1]["en"]) for o in olds):
        oid, rec = in_order(news[0]["en"], olds, rec_en)[0]                    # a split that was undone
        dates = [o[1].get("added") for o in olds]                              # the earliest; no date = starter deck
        log.append(f"joined: {rec['vi']} = {news[0]['en']}. It keeps the progress of “{rec['en']}”")
        return [(news[0], oid, {**rec, "added": None if None in dates else min(dates)})]
    out = []                                                                   # only pairs that can't be anything else
    for r in news:
        mine = [o for o in olds if overlap(o[1]["en"], r["en"])]
        if len(mine) == 1 and sum(overlap(mine[0][1]["en"], x["en"]) for x in news) == 1:
            out.append((r, *mine[0]))
    return out


def assign(data, rows, day):
    """Give every row its id, entry, level and topic IDs and date, and bring the list up to date.
    Returns (words, messages, warnings)."""
    meanings, log, warnings = data["meanings"], [], []
    was_tags = {k: {i: {m for m, r in meanings.items() if r[k[:-1]] == i and not r.get("gone")} for i in data[k]} for k in ("levels", "topics")}
    key = lambda r: (r["vi"].lower(), r["en"].lower())
    by_text = {}
    for mid, r in meanings.items():                                            # a word in the sheet wins over a removed one
        if key(r) not in by_text or meanings[by_text[key(r)]].get("gone"):
            by_text[key(r)] = mid

    given, date_from, respelt = {}, {}, {}                                     # row number -> id, dated record, old record
    for n, row in enumerate(rows):
        if key(row) in by_text:
            given[n] = by_text[key(row)]
            date_from[n] = meanings[given[n]]
    used = set(given.values())
    left = {m: r for m, r in meanings.items() if m not in used and not r.get("gone")}
    fresh = {n: row for n, row in enumerate(rows) if n not in given}

    for field, other in (("vi", "en"), ("en", "vi")):                          # same Vietnamese first, then same English
        groups = defaultdict(lambda: ([], []))
        for m, r in left.items():
            groups[r[field].lower()][0].append((m, r))
        for n, row in fresh.items():
            groups[row[field].lower()][1].append({**row, "n": n})
        for olds, news in groups.values():
            if not olds or not news:
                continue
            if field == "vi":
                found = match_same_vi(olds, news, log)
            else:
                found = [(news[0], *olds[0])] if len(olds) == len(news) == 1 else []
            for row, oid, rec in found:
                n = row["n"]
                given[n], date_from[n] = oid or new_id(meanings), rec
                if oid is None:
                    meanings[given[n]] = {}                                    # reserve it
                elif rec[other] != row[other]:
                    log.append(f"kept: {rec['vi']} = {rec['en']} → {row['vi']} = {row['en']}")
                if field == "en":
                    respelt[n] = rec
                fresh.pop(n)
                left.pop(oid, None)
            if field == "vi" and len(found) < len(news) and any(m in left for m, _ in olds):
                old = ", ".join(f"“{r['en']}”" for m, r in olds if m in left)
                warnings.append(f"{news[0]['vi']}: can't tell which row replaced {old}, so its progress wasn't carried over")
            elif field == "en" and not found:
                warnings.append(f"“{news[0]['en']}”: can't tell which word replaced {', '.join(r['vi'] for _, r in olds)}, so progress wasn't carried over")
    for n in fresh:
        given[n] = new_id(meanings)
        meanings[given[n]] = {}

    texts = {row["vi"].lower() for row in rows}
    for n, rec in respelt.items():                                             # a corrected spelling is still the same entry
        row = rows[n]
        if rec["vi"].lower() not in texts and not find(data["entries"], row["vi"]):
            data["entries"][rec["entry"]] = row["vi"]

    # Levels and topics: the same name, or else a renamed one that still has most of its words.
    ids = [given[n] for n in range(len(rows))]
    tags = {}
    for kind, field in (("levels", "level"), ("topics", "cat")):
        members = defaultdict(set)
        for mid, row in zip(ids, rows):
            members[row[field]].add(mid)
        current = {name.lower() for name in members}
        for name, has in members.items():
            if find(data[kind], name):
                continue
            gone = [(len(has & was), i) for i, was in was_tags[kind].items() if data[kind][i].lower() not in current and len(has & was) * 2 > len(was)]
            if gone:
                i = max(gone)[1]
                log.append(f"renamed: {data[kind][i]} → {name}")
                data[kind][i] = name
        tags[kind] = {name: tag_for(data[kind], name) for name in members}

    words = []
    for n, (mid, row) in enumerate(zip(ids, rows)):
        added = date_from[n].get("added") if n in date_from else day
        rec = {"entry": entry_for(data, row["vi"]), "vi": row["vi"], "en": row["en"],
               "level": tags["levels"][row["level"]], "topic": tags["topics"][row["cat"]]}
        if added:
            rec["added"] = added
        meanings[mid] = rec
        words.append({"id": mid, **rec})
    current = set(ids)
    for mid, rec in meanings.items():
        if mid not in current:
            rec["gone"] = True                                                 # remembered, in case the row returns
    return words, log, warnings
