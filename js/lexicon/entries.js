/* The words, levels and topics. The only file that reads window.WORDS, window.TAGS and window.REMOVED, and the only one that knows how
   levels, topics and dates are stored on a word. One word here is one meaning: đá (rock) and đá (to kick) are two, sharing an entry.
   The list is the spreadsheet's words, with your own changes and added meanings (lexicon/edits.js) on top.
   Ask through these functions rather than keeping a copy: the words change while the app runs ("lexicon:changed"). */
(function () {
  "use strict";
  const HT = window.HocTu, { events, state } = HT, { today, dayBack } = HT.dates;
  const WORDS = window.WORDS || [], TAGS = window.TAGS || [], REMOVED = window.REMOVED || [];
  const DECK = new Map(WORDS.map((w) => [w.id, w]));
  const NONE = "none"; // stands for "Undetermined" or "No topic" in a selection
  let words = WORDS, byId, byEntry, tags, levels;

  // ---------- your changes on top of the spreadsheet ----------
  // The English as one line, as in the spreadsheet: "rock / stone (hard)". No brackets inside the brackets.
  const english = (gloss, explain) => [gloss.join(" / "), explain && `(${explain.replace(/[()]/g, "")})`].filter(Boolean).join(" ");
  function patched(w, p) {
    const gloss = (w.gloss || []).filter((g) => !(p.dropGloss || []).includes(g));
    (p.addGloss || []).forEach((g) => { if (!gloss.includes(g)) gloss.push(g); });
    const out = Object.assign({}, w, { gloss });
    ["explain", "level", "topic"].forEach((k) => { if (k in p) out[k] = p[k]; });
    if (p.dropGloss || p.addGloss || "explain" in p) out.en = english(gloss, out.explain || "");
    return out;
  }
  function build() {
    const { meanings = {}, patches = {}, entries: own = {} } = state.data || {};
    const added = Object.values(meanings).filter((m) => !m.deleted).sort((a, b) => (a.id < b.id ? -1 : 1));
    const changed = WORDS.some((w) => patches[w.id] && !patches[w.id].deleted);
    if (!added.length && !changed) return WORDS;
    const list = changed ? WORDS.map((w) => { const p = patches[w.id]; return p && !p.deleted ? patched(w, p) : w; }) : WORDS.slice();
    const last = new Map(list.map((w, i) => [w.entry, i])), after = new Map(), rest = [];
    added.forEach((m) => {
      const at = last.get(m.entryId), word = at !== undefined ? list[at] : REMOVED.find((w) => w.entry === m.entryId);
      const vi = word ? word.vi : own[m.entryId] && !own[m.entryId].deleted ? own[m.entryId].text : "";
      if (!vi) return;                                     // its word isn't known on this device
      const gloss = m.gloss || [], explain = m.explain || "";
      const w = { id: m.id, entry: m.entryId, vi, en: english(gloss, explain), gloss, explain, level: m.level || null, topic: m.topic || null, added: m.added, own: true };
      if (at === undefined) rest.push(w); else after.set(at, [...(after.get(at) || []), w]);
    });
    return list.flatMap((w, i) => (after.has(i) ? [w, ...after.get(i)] : [w])).concat(rest); // next to the word's other meanings
  }
  function index() {
    words = build();
    byId = new Map(words.map((w) => [w.id, w]));
    byEntry = new Map();
    words.forEach((w) => { if (w.entry) byEntry.set(w.entry, [...(byEntry.get(w.entry) || []), w]); });
    tags = new Map(TAGS.map((t) => [t.id, t]));
    levels = TAGS.filter((t) => t.kind === "level").sort((a, b) => a.order - b.order);
  }
  index();
  events.on("lexicon:changed", index);
  // The saved data was read again (another tab): only a change to the words matters here.
  let last = "";
  const mine = () => { const { meanings, patches, entries: own } = state.data; return JSON.stringify([meanings, patches, own]); };
  events.on("lexicon:changed", () => { if (state.data) last = mine(); });
  events.on("state:reloaded", () => { if (mine() !== last) events.emit("lexicon:changed"); });

  // ---------- levels and topics: referred to by ID, never by name ----------
  const name = (id, none) => (tags.has(id) ? tags.get(id).name : none);
  const levelOf = (w) => w.level || null;
  const topicOf = (w) => w.topic || null;
  const levelName = (w) => name(w.level, "Undetermined");
  const topicName = (w) => name(w.topic, "No topic");
  const parentOf = (topic) => (tags.has(topic) && tags.get(topic).parentId) || null;
  // For selections, where "no level" and "no topic" can be chosen too.
  const levelKey = (w) => levelOf(w) || NONE;
  const topicKey = (w) => topicOf(w) || NONE;
  const inLevel = (level) => (level === "All" ? words : words.filter((w) => levelKey(w) === level));
  const levelChoices = () => (words.some((w) => !levelOf(w)) ? [...levels, { id: NONE, name: "Undetermined" }] : levels);
  const topics = () => TAGS.filter((t) => t.kind === "topic").sort((a, b) => a.name.localeCompare(b.name));
  // The topics used in a level, in order: { id, name, level (name), n (words) }.
  function topicsFor(level) {
    const seen = new Map();
    inLevel(level).forEach((w) => {
      const id = topicKey(w);
      if (!seen.has(id)) seen.set(id, { id, name: topicName(w), level: levelName(w), n: 0 });
      seen.get(id).n++;
    });
    return [...seen.values()];
  }
  const isLevel = (id) => id === "All" || levelChoices().some((l) => l.id === id);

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
    all: () => words,
    inDeck: (id) => DECK.get(id), // the spreadsheet's own version of a meaning
    byId: (id) => byId.get(id),
    atRow: (i) => WORDS[i], // only for very old data that was keyed by row number
    meaningsOf: (w) => byEntry.get(w.entry) || [w], // every meaning of the same word, this one included
    sameEntry: (a, b) => a === b || (!!a.entry && a.entry === b.entry),
    levels: () => levels, // [{ id, name }]
    levelChoices, levelKey, topicKey, topics, // levelChoices: also "Undetermined", if any word has no level
    info: () => window.WORDS_META, // { lexicon, source, built, count }
    levelOf, topicOf, levelName, topicName, parentOf, topicsFor, inLevel,
    isLevel, pageOf, wordsOn, everKnown, removedOn, levelNamed, topicsNamed, nameOfLevel, namesOfTopics,
    addedOn, addedRange, addedIn,
  };
})();
