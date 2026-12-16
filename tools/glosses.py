"""Split the English column into glosses (interchangeable answers) and an explanation (the part in brackets).

    rock / stone                -> ["rock", "stone"], ""
    just (recently)             -> ["just"], "recently"
    (books)                     -> [], "books"
    shape; picture              -> left whole until it's been reviewed: it may be two meanings
"""
import re

BRACKETS = re.compile(r"\(([^()]*)\)")
WORD_ENDING = re.compile(r"(\w+)\((\w+)\)")                  # relative(ly), main(ly)

# Two rows whose halves share a word that no rule can spot. Writing both in full in the sheet makes these unnecessary.
SHARED = {"wheat / egg noodles", "coconut cream / milk"}


def split_outside(text, sep):
    """Split on sep, but not inside brackets."""
    parts, depth = [""], 0
    for ch in text:
        depth += (ch == "(") - (ch == ")")
        if ch == sep and depth <= 0:
            parts.append("")
        else:
            parts[-1] += ch
    return [re.sub(r"\s+", " ", p).strip() for p in parts if p.strip()]


def read_english(en):
    """Return (gloss list, explanation)."""
    if len(split_outside(en, ";")) > 1:
        return [en], ""
    m = WORD_ENDING.search(en)
    if m:
        return [en[:m.start()] + m[1] + en[m.end():], en[:m.start()] + m[1] + m[2] + en[m.end():]], ""
    explain = "; ".join(x.strip() for x in BRACKETS.findall(en) if x.strip())
    bare = re.sub(r"\s+([?!])(?=\s|$)", r"\1", re.sub(r"\s+", " ", BRACKETS.sub(" ", en)).strip())
    parts = split_outside(bare, "/")
    if bare in SHARED or shares_words(parts):
        return [bare], explain
    if parts and parts[0].startswith("to "):                 # to draw / paint
        parts = [p if p.startswith("to ") or p in ("must", "can") else "to " + p for p in parts]
    return list(dict.fromkeys(parts)), explain


def shares_words(parts) -> bool:
    """'a glass / cup of' and 'to go to school / class' lean on each other's words, so they can't be taken apart."""
    if len(parts) < 2:
        return False
    first, last = parts[0].split(), parts[-1].split()
    return (len(last) > 1 and last[-1] == "of" and first[-1] != "of") or (first[0] == "to" and "to" in first[2:-1] and len(last) == 1)
