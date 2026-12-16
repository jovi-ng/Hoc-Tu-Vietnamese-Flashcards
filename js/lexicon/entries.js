/* The words, levels and topics. The only file that reads window.WORDS and window.TAGS, and the only one that knows how
   levels, topics and dates are stored on a word. One word here is one meaning: đá (rock) and đá (to kick) are two, sharing an entry.
   Ask through these functions rather than keeping a copy, so words can change while the app runs later on. */
(function () {
  "use strict";
  const HT = window.HocTu, { events } = HT, { today, dayBack } = HT.dates;
  const WORDS = window.WORDS || [], TAGS = window.TAGS || [];
  let byId, byEntry, tags, levels;
  function index() {
    byId = new Map(WORDS.map((w) => [w.id, w]));
    byEntry = new Map();
    WORDS.forEach((w) => { if (w.entry) byEntry.set(w.entry, [...(byEntry.get(w.entry) || []), w]); });
    tags = new Map(TAGS.map((t) => [t.id, t]));
    levels = TAGS.filter((t) => t.kind === "level").sort((a, b) => a.order - b.order);
  }
  index();
  events.on("lexicon:changed", index); // nothing sends this yet; it's for words added while the app runs

  // ---------- levels and topics: referred to by ID, never by name ----------
  const name = (id, none) => (tags.has(id) ? tags.get(id).name : none);
  const levelOf = (w) => w.level || null;
  const topicOf = (w) => w.topic || null;
  const levelName = (w) => name(w.level, "Undetermined");
  const topicName = (w) => name(w.topic, "No topic");
  const parentOf = (topic) => (tags.has(topic) && tags.get(topic).parentId) || null;
  const inLevel = (level) => (level === "All" ? WORDS : WORDS.filter((w) => w.level === level));
  // The topics used in a level, in order: { id, name, level (name), n (words) }.
  function topicsFor(level) {
    const seen = new Map();
    inLevel(level).forEach((w) => {
      const id = topicOf(w);
      if (!seen.has(id)) seen.set(id, { id, name: topicName(w), level: levelName(w), n: 0 });
      seen.get(id).n++;
    });
    return [...seen.values()];
  }
  // The home page selection is still saved by name ("Basic", "Basic|Food"), so older backups keep working.
  const savedLevel = (saved) => (saved === "All" ? "All" : (levels.find((l) => l.name === saved) || {}).id || null);
  const levelToSave = (id) => name(id, "All");
  function savedTopics(saved) {
    const wanted = new Set(saved.map((s) => s.slice(s.indexOf("|") + 1)));
    return new Set(TAGS.filter((t) => t.kind === "topic" && wanted.has(t.name)).map((t) => t.id));
  }
  const topicToSave = (t) => t.level + "|" + t.name; // t is from topicsFor()

  // ---------- date added ----------
  const addedOn = (w) => w.added || null; // "2026-12-16", or null for the starter deck
  // filter = { range: "any" | "today" | "7" | "30" | "dates", from?, to? }. Days are compared as text, so time zones can't shift them.
  // Returns [first day, last day], or null when everything matches.
  function addedRange(filter) {
    const { range, from, to } = filter || {};
    if (range === "today") return [today(), today()];
    if (range === "7" || range === "30") return [dayBack(+range - 1), today()];
    if (range !== "dates" || !(from || to)) return null;
    if (!to) return [from, from];                         // just that one day
    if (!from) return ["", to];
    return from <= to ? [from, to] : [to, from];
  }
  // The only place that decides whether a word matches an Added filter.
  function addedIn(w, filter) {
    const r = addedRange(filter), day = addedOn(w);
    return !r || (day !== null && day >= r[0] && day <= r[1]);
  }

  HT.entries = {
    all: () => WORDS,
    byId: (id) => byId.get(id),
    atRow: (i) => WORDS[i], // only for very old data that was keyed by row number
    meaningsOf: (w) => byEntry.get(w.entry) || [w], // every meaning of the same word, this one included
    sameEntry: (a, b) => a === b || (!!a.entry && a.entry === b.entry),
    levels: () => levels, // [{ id, name }]
    info: () => window.WORDS_META, // { lexicon, source, built, count }
    levelOf, topicOf, levelName, topicName, parentOf, topicsFor, inLevel,
    savedLevel, levelToSave, savedTopics, topicToSave,
    addedOn, addedRange, addedIn,
  };
})();
