/* The words, levels and topics. The only file that reads window.WORDS, window.TAGS and window.REMOVED, and the only one that knows how
   levels, topics and dates are stored on a word. One word here is one meaning: đá (rock) and đá (to kick) are two, sharing an entry.
   Ask through these functions rather than keeping a copy, so words can change while the app runs later on. */
(function () {
  "use strict";
  const HT = window.HocTu, { events } = HT, { today, dayBack } = HT.dates;
  const WORDS = window.WORDS || [], TAGS = window.TAGS || [], REMOVED = window.REMOVED || [];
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
  const isLevel = (id) => id === "All" || levels.some((l) => l.id === id);

  // ---------- words and their pages ----------
  // All meanings of a word share one page, and its ID is the entry's ID.
  const pageOf = (w) => w.entry || w.id;
  const wordsOn = (page) => byEntry.get(page) || [];
  // The word a meaning ID belongs to, also when it's no longer in the spreadsheet. Undefined if it was never known.
  const everKnown = (id) => byId.get(id) || REMOVED.find((w) => w.id === id);
  const removedOn = (page) => REMOVED.find((w) => w.entry === page);

  // ---------- selections saved by name ("Basic", "Basic|Food"), before they were saved by ID ----------
  const levelNamed = (n) => (n === "All" ? "All" : (levels.find((l) => l.name === n) || {}).id || null);
  function topicsNamed(saved) {
    const wanted = new Set(saved.map((s) => String(s).slice(String(s).indexOf("|") + 1)));
    return TAGS.filter((t) => t.kind === "topic" && wanted.has(t.name)).map((t) => t.id);
  }
  const nameOfLevel = (id) => name(id, "All");
  const namesOfTopics = (ids) => topicsFor("All").filter((t) => ids.includes(t.id)).map((t) => t.level + "|" + t.name);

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
    isLevel, pageOf, wordsOn, everKnown, removedOn, levelNamed, topicsNamed, nameOfLevel, namesOfTopics,
    addedOn, addedRange, addedIn,
  };
})();
