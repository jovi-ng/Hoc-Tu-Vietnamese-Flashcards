# Data model v2

The design for how Học Từ will store words, notes and progress. **Partly built:** `data/words.js`
and `vocab/ids.json` already have entries, meanings, tags and dates. Saved data still uses the single `hoc-tu-v1` object
described in `CLAUDE.md`. Next come storage and migration, then custom words, levels, links and the topic graph.

## Lexicon
A lexicon is one learning direction: an origin language you know and a language you're learning. It owns its vocabulary,
notes, relations and progress, and shares nothing with other lexicons. The only one for now is English → Vietnamese (`en-vi`).

## Records
```js
lexicon   { id: "en-vi", origin: "en", learning: "vi", settings }

// Everything below belongs to one lexicon, so no record needs a language field.
entry     { id, text: "đường", kind: "word" | "phrase", source: "deck" | "user" }
meaning   { id, entryId, gloss: ["sugar"], explain: "", examples?: [{ text, translation? }], pos?,
            level: tagId | null, topic: tagId | null, tags: [tagId], added? }
tag       { id, kind: "level" | "topic" | "tag", name, parentId?, order?, color?, movedTo? }
relation  { id, from: meaningId, to: meaningId, type: "synonym" | "antonym" | "related" }
page      { id, title, text }                      // Markdown. A word's page uses its entry ID; others are random.
patch     { id, ...only what the user changed }    // the user's changes to a deck meaning or tag
layout    { [topicId]: { x, y, open } }            // node positions in the topic graph
progress  { [meaningId]: { s, box, due, seen, right, wrong, last, lapsed? } }   // same shape as v1
history   { "YYYY-MM-DD": count }                  // same as v1
```
User-owned records also carry `updated`, and `deleted` when removed, so "newest wins" merging keeps working.

## Rules
- **`added` is the local day a record was created** ("2026-12-16"), set once and never changed by editing. Deck words take it from
  `vocab/ids.json`; words from before the list existed have none ("Starter deck"). Joining two records keeps the earliest.
- **Entry = one spelling. Meaning = one sense of it.** đá is one entry with two meanings: rock, and to kick.
- **Progress belongs to a meaning.** Knowing one sense says nothing about another.
- **`gloss` lists interchangeable answers**; the first is shown on cards. Test: if you know one, do you automatically know the
  other? If not, it's another meaning.
- **`explain` describes a meaning** that has no gloss (cuốn: "classifier for books") or whose gloss isn't specific enough
  ("you": "to a slightly older man").
- **Levels and topics are tags** with their own field, because a meaning has at most one of each. `level: null` is shown as
  "Undetermined". Levels have an order. Topics form a tree through `parentId`, and don't depend on a level.
- **`synonym` is strict:** use it only when both words could answer the same question. Otherwise use `related`.
- **Links between notes aren't stored.** They're read from `[[...]]` in the note text.

## IDs
- IDs are permanent and never calculated from the text. New ones are random.
- The existing `sha1(vi|en)` word IDs become meaning IDs as they are, so progress needs no conversion.
- `update.py` keeps every ID in a committed file, `vocab/ids.json`, and matches spreadsheet rows to it:

| Change in the sheet | Result |
|---|---|
| None, or the row moved | same ID |
| One old row and one new row with the same Vietnamese, or the same English | reworded: same ID |
| One old row split into several with the same Vietnamese, each covering part of the old English | the first keeps the ID, the rest are new |
| Several old rows joined into one that covers them all (an undone split) | the first one's ID |
| Row deleted | the ID is remembered, in case the row returns |
| Anything else | new ID and a warning |

## Deck and user data
`data/words.js` is the read-only starter deck. The user's own records are a layer on top, combined in memory when the app
loads, so rebuilding the deck never overwrites them. Changes to a deck record are saved as a patch with only the changed
fields, so later corrections in the sheet still apply.

## Storage
One IndexedDB database per lexicon, plus a small one for app-wide settings. Everything is read into memory at start-up;
writes touch only changed records. Tested on `file://` in Firefox 160: data survives a restart.

## Migration from v1
1. Download a safety backup.
2. Copy progress and history unchanged.
3. Turn notes into pages. If several meanings of one word have notes, join them under a heading for each meaning.
4. Compare counts before marking the migration as done. On any mismatch, keep using v1 and say so.
5. Leave `hoc-tu-v1` in place.

Backup format 4 names its lexicon and includes every record type above. Formats 2 and 3 still import, through the same
note conversion.
