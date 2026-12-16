/* Checks and merges the records a user makes (pages, entries, meanings, relations, patches, tags, layout).
   Everything in a backup file passes through clean(): only known fields with sensible values get in. Shapes: docs/data-model-v2.md. */
(function () {
  "use strict";
  const HT = window.HocTu, { RECORDS } = HT.storage, { dayKey } = HT.dates;
  // Each check returns the cleaned value, or undefined to leave the field out.
  const text = (v) => (typeof v === "string" ? v.normalize("NFC") : undefined);
  const id = (v) => (typeof v === "string" && /^[\w-]{1,64}$/.test(v) ? v : undefined);
  const idOrNull = (v) => (v === null ? null : id(v));
  const number = (v) => (Number.isFinite(v) ? v : undefined);
  const yes = (v) => (v === true ? true : undefined);
  const oneOf = (...all) => (v) => (all.includes(v) ? v : undefined);
  const list = (check) => (v) => (Array.isArray(v) ? v.map(check).filter((x) => x !== undefined) : undefined);
  const example = (v) => {
    if (!v || text(v.text) === undefined) return undefined;
    return text(v.translation) === undefined ? { text: text(v.text) } : { text: text(v.text), translation: text(v.translation) };
  };
  // A colour ends up in the page's styling: a palette name or a # colour, nothing else.
  const colour = (v) => (typeof v === "string" && /^(#[0-9a-f]{3}|#[0-9a-f]{6}|[a-z]{1,20}(-[a-z0-9]{1,10})?)$/i.test(v) ? v : undefined);
  // A real calendar day: "2026-02-31" isn't one.
  const day = (v) => {
    const m = typeof v === "string" && v.match(/^(\d{4})-(\d\d)-(\d\d)$/);
    return m && dayKey(new Date(+m[1], m[2] - 1, +m[3])) === v ? v : undefined;
  };
  const word = { explain: text, examples: list(example), level: idOrNull, topic: idOrNull, tags: list(id) };
  const tag = { name: text, parentId: idOrNull, order: number, color: colour, movedTo: idOrNull };
  const SHAPES = {
    pages: { text, title: text },
    entries: { text, kind: oneOf("word", "phrase"), source: oneOf("deck", "user") },
    meanings: { entryId: id, gloss: list(text), pos: text, ...word },
    relations: { from: id, to: id, type: oneOf("synonym", "antonym", "related") },
    patches: { addGloss: list(text), dropGloss: list(text), ...word, ...tag },     // of a meaning, a level or a topic
    tags: { kind: oneOf("level", "topic", "tag"), ...tag },
    layout: { x: number, y: number, open: (v) => (typeof v === "boolean" ? v : undefined) },
  };
  const NEEDS = { pages: ["text"], entries: ["text"], meanings: ["entryId"], relations: ["from", "to", "type"], patches: [], tags: ["kind", "name"], layout: ["x", "y"] };

  function clean(store, raw) {
    const out = {};
    Object.keys(raw && typeof raw === "object" ? raw : {}).forEach((key) => {
      const r = raw[key];
      if (!id(key) || !r || typeof r !== "object") return;
      const rec = { id: key };
      Object.entries({ ...SHAPES[store], updated: number, added: day, deleted: yes }).forEach(([field, check]) => {
        const v = field in r ? check(r[field]) : undefined;
        if (v !== undefined) rec[field] = v;
      });
      if (rec.deleted || NEEDS[store].every((f) => f in rec)) out[key] = rec;
    });
    return out;
  }

  const same = (x, y) => [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => k === "updated" || JSON.stringify(x[k]) === JSON.stringify(y[k]));
  // The records of theirs to save here: the newest edit wins, but the earliest "added" day always stays.
  function merge(mine, theirs) {
    const out = {};
    Object.keys(theirs).forEach((key) => {
      const a = mine[key], b = theirs[key];
      if (!a) { out[key] = b; return; }
      const newest = (b.updated || 0) > (a.updated || 0) ? b : a, days = [a.added, b.added].filter(Boolean).sort();
      const rec = Object.assign({}, newest);
      if (days.length) rec.added = days[0];
      if (!same(rec, a)) out[key] = rec;
    });
    return out;
  }

  HT.records = { RECORDS, clean, merge };
})();
