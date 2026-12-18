"use strict";

/*
  IELTS Flash: phrases and collocations for IELTS, learned with spaced repetition.
  Plain JavaScript, no build step, no libraries.

  The part of the address after "#" says which page is open:
    #/                  Your decks
    #/d/<deck>          a deck's Word list: read the phrases with their examples, mark the ones you know
    #/d/<deck>/cards    a deck's Flashcards: Review (spaced repetition), Practise (free rounds) or Exercises
    #/d/<deck>/review   the same, opened on Review with all topics
    #/mix               flashcards from every deck together (offered once there are two decks or more)
    #/settings          new cards per day, GitHub sync

  - vocab/decks.json lists the decks. Each deck has an id, a name, an optional "about" line and a
    list of topics; the cards for a topic are in vocab/<deck id>/<topic>.json. Optional: "unit"
    (what a card is called, default "phrase") and "clue" (what its back is called, default "Meaning").
  - Your progress (the review schedule, and the phrases you marked as learned) is saved in this
    browser after every answer, and synced to data/progress.json in your GitHub repository.
  - Narration (the 🔊 buttons, Play all, Auto-play, the Listening exercise) uses the browser's
    own English voices, so it needs no audio files. The voice is picked in Settings.
*/

// ---------- Things you might want to change ----------
const DEFAULT_NEW_PER_DAY = 15;   // new cards per day (also editable in Settings)
const AGAIN_GAP = 3;              // a card you miss comes back after this many other cards
const SYNC_EVERY = 20;            // during a long session, sync after this many answers
const MARK_SYNC_DELAY = 15000;    // after marking phrases as learned, sync once you stop for this long (ms)
const PROGRESS_PATH = "data/progress.json";

// Emoji shown next to each topic. A topic not listed here gets the book.
const TOPIC_ICONS = {
  environment: "🌿", education: "🎓", technology: "💻", health: "🩺",
  work: "💼", cities: "🏙️", crime: "⚖️", government: "🏛️",
  media: "📺", travel: "✈️", globalisation: "🌍", family: "👪",
  science: "🔬", food: "🌾", culture: "🎭",
  // the IELTS Grammar deck
  tenses: "⏳", articles: "🔤", "countable-nouns": "🔢", agreement: "🤝",
  conditionals: "🔀", "relative-clauses": "🔗", passive: "🔄", comparatives: "📊",
  hedging: "🤔", linking: "🧩", "noun-phrases": "🧱", reporting: "💬",
};
const DEFAULT_TOPIC_ICON = "📘";

// What the front of a flashcard shows.
const MODE_NAMES = { cloze: "Fill the blank", meaning: "Meaning", mixed: "Mixed" };

// The line under the Review / Practise / Exercises switch.
const STUDY_HELP = {
  review: "Cards come back just before you would forget them. A few minutes a day is enough.",
  practise: "Free rounds through every card. They don't change your review schedule.",
  exercises: "Short exercises made from your cards. They don't change your review schedule.",
};

// Exercises, made from the cards themselves (see makeExercise).
const EXERCISES = {
  blank: "Fill in the blank",     // an example sentence with the phrase missing: pick it from four
  meaning: "Pick the meaning",    // a phrase: pick its meaning from four
  build: "Build the phrase",      // an example sentence with the phrase missing: put its words in order
  listen: "Listening",            // hear an example sentence: pick the phrase you heard (needs a voice)
};
const EXERCISE_ROUND = 10;        // exercises in one round

const DEFAULT_SETTINGS = {
  mode: "cloze",           // card front: "cloze", "meaning" or "mixed"
  study: "review",         // flashcards: "review", "practise" or "exercises"
  exercise: "mixed",       // exercises: "mixed" or one of the EXERCISES
  newLimit: DEFAULT_NEW_PER_DAY,
  meanings: true,          // word list: show the meanings
  examples: true,          // word list: show the example sentences
  hideLearned: false,      // word list: hide the phrases marked as learned
  skipLearned: false,      // practise: leave out the phrases marked as learned
  voice: "",               // narration: the chosen voice (its voiceURI), or "" for the best British one
  slow: false,             // narration: read more slowly
  autoplay: false,         // flashcards: read the answer aloud when it is shown
  pictures: true,          // show the cards' photos (word list and answers)
  topic: {},               // the topic picked on each deck's page: { deck id: topic name, "all" or "missed" }
};

const STORE = {
  progress: "ieltsflash.progress",
  settings: "ieltsflash.settings",
  github: "ieltsflash.github",
};

const state = {
  decks: [],               // [{ id, name, about, topics: [{ name, cards: [...] }] }]
  cardsById: {},           // card: { id, front, back, examples: [two sentences], topic, deck }
  progress: null,          // { version, cards: { [id]: record }, learned: { [id]: { on, at } }, days: { "YYYY-MM-DD": answers } }
  settings: null,          // see DEFAULT_SETTINGS
  page: { name: "home" },  // { name: "home" | "deck" | "mix" | "settings" | "missing", deck, view: "list" | "cards" }
  mixFilter: "all",        // the deck picked on the mixed page
  search: "",              // the word list's search box
  round: null,             // the flashcard round on screen (see buildRound)
  extraNew: 0,             // extra new cards asked for with "Learn more" since the app was opened
  changes: 0,              // answers and marks not synced yet
  lastSyncAt: 0,
  lastSyncError: "",
  sync: { kind: "local", text: "This device only", detail: "" },
  movedInApp: false,       // true once you have gone from one page to another, so "Back" can go back
};

const app = document.getElementById("app");
const $ = (selector) => app.querySelector(selector);

// Small line icons (from the Feather set).
const svg = (size, body) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON = {
  gear: svg(22, '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
  list: svg(18, '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>'),
  cards: svg(18, '<rect x="3" y="7" width="14" height="14" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v12"/>'),
  shuffle: svg(18, '<polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/>'),
  check: svg(16, '<polyline points="20 6 9 17 4 12"/>'),
  sound: svg(18, '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>'),
  play: svg(16, '<polygon points="6 4 20 12 6 20 6 4" fill="currentColor"/>'),
  stop: svg(16, '<rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor"/>'),
};

// The app's logo: a white bolt on a rounded square.
function logo(size) {
  return `<svg class="logo" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="rgba(255,255,255,.18)"/><path d="M18 5 9 18h6l-2 9 9-13h-6z" fill="#fff"/></svg>`;
}


// =====================================================================
// Dates (local calendar days, as "YYYY-MM-DD" strings)
// =====================================================================

function todayStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function toDate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addDays(dateStr, n) {
  const date = toDate(dateStr);
  date.setDate(date.getDate() + n);
  return todayStr(date);
}

function daysUntil(dateStr) {
  return Math.round((toDate(dateStr) - toDate(todayStr())) / 86400000);
}


// =====================================================================
// Saving in this browser
// =====================================================================

function loadLocal(key, fallback) {
  try {
    const text = localStorage.getItem(key);
    return text ? JSON.parse(text) : fallback;
  } catch {
    return fallback;
  }
}

function saveLocal(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

// A progress object with every part present (older files have no "learned").
function fullProgress(p) {
  return { version: 1, cards: p?.cards || {}, learned: p?.learned || {}, days: p?.days || {} };
}

function saveProgress() {
  saveLocal(STORE.progress, state.progress);
}

function saveSettings() {
  saveLocal(STORE.settings, state.settings);
}

function loadSettings() {
  const saved = loadLocal(STORE.settings, {}) || {};
  const s = { ...DEFAULT_SETTINGS, ...saved, topic: { ...saved.topic } };
  // Older versions had a tab bar and a "What to study" list: keep what still makes sense.
  if (saved.hideMeanings) s.meanings = false;
  if (typeof saved.wordTopic === "string" && saved.wordTopic.includes("/")) {
    const [deckId, topic] = saved.wordTopic.split("/");
    if (!s.topic[deckId]) s.topic[deckId] = topic;
  }
  for (const old of ["offTopics", "tab", "wordTopic", "hideMeanings", "topics"]) delete s[old];
  return s;
}


// =====================================================================
// Spaced repetition (a simple SM-2 variant)
//
// Each card you have reviewed has a record:
//   interval   days until the next review (0 = still learning, show again today)
//   ease       how fast the interval grows (starts at 2.5, never below 1.3)
//   due        the day it should be reviewed next
//   reps       how many times you answered it correctly
//   lapses     how many times you pressed "Again" (your trickiest phrases)
//   firstSeen  the day you first studied it
//   reviewedAt exact time of the last answer (used to merge phone + laptop)
// =====================================================================

function schedule(record, rating, today) {
  const c = record
    ? { ...record }
    : { interval: 0, ease: 2.5, reps: 0, lapses: 0 };
  const learning = !c.interval;   // new card, or one you missed last time

  if (rating === "again") {
    c.lapses += 1;
    if (!learning) c.ease = Math.max(1.3, c.ease - 0.2);
    c.interval = 0;
  } else if (learning) {
    c.interval = rating === "easy" ? 4 : 1;
    if (rating === "easy") c.ease += 0.15;
    c.reps += 1;
  } else {
    const ivl = c.interval;
    if (rating === "hard") {
      c.ease = Math.max(1.3, c.ease - 0.15);
      c.interval = Math.max(ivl + 1, Math.round(ivl * 1.2));
    } else if (rating === "good") {
      c.interval = Math.max(ivl + 1, Math.round(ivl * c.ease));
    } else if (rating === "easy") {
      c.ease += 0.15;
      c.interval = Math.max(ivl + 2, Math.round(ivl * c.ease * 1.3));
    }
    c.reps += 1;
  }

  c.ease = Math.round(c.ease * 100) / 100;
  c.due = addDays(today, c.interval);
  c.firstSeen = c.firstSeen || today;
  c.reviewedAt = new Date().toISOString();
  return c;
}

function formatInterval(days) {
  if (days === 0) return "today";
  if (days < 30) return `${days}d`;
  if (days < 365) return `${(days / 30).toFixed(1).replace(".0", "")}mo`;
  return `${(days / 365).toFixed(1).replace(".0", "")}y`;
}


// =====================================================================
// "Learned" marks
//
// In the word list you mark the phrases you know. Answering a card right the first
// time in a flashcard round marks it too. Marks are separate from the review schedule;
// marked phrases you have not reviewed yet are the first new cards in Review.
// =====================================================================

function isLearned(id) {
  return !!state.progress.learned[id]?.on;
}

function setLearned(id, on) {
  state.progress.learned[id] = { on, at: new Date().toISOString() };
  saveProgress();
  state.changes++;
}


// =====================================================================
// Choosing cards
// =====================================================================

function cardsOf(deck) {
  return deck.topics.flatMap((t) => t.cards);
}

function allCards() {
  return state.decks.flatMap(cardsOf);
}

// Cards you have pressed "Again" on, most often missed first.
function missedCards(cards) {
  const lapses = (c) => state.progress.cards[c.id]?.lapses || 0;
  return cards.filter((c) => lapses(c) > 0).sort((a, b) => lapses(b) - lapses(a));
}

function newCardsStartedToday() {
  const today = todayStr();
  return Object.values(state.progress.cards).filter((r) => r.firstSeen === today).length;
}

function newCardsLeftToday() {
  return Math.max(0, state.settings.newLimit + state.extraNew - newCardsStartedToday());
}

// What Review has waiting among these cards: reviews that are due, and the new cards allowed today.
function reviewPlan(cards) {
  const today = todayStr();
  const due = [];
  const unseen = [];
  for (const card of cards) {
    const rec = state.progress.cards[card.id];
    if (!rec) unseen.push(card);
    else if (rec.due <= today) due.push(card);
  }

  // New cards: the ones you marked as learned first, then the others in file order,
  // taking one from each topic in turn.
  const limit = newCardsLeftToday();
  const fresh = unseen.filter((c) => isLearned(c.id)).slice(0, limit);
  const pools = {};
  for (const card of unseen) {
    if (!isLearned(card.id)) (pools[`${card.deck}/${card.topic}`] ||= []).push(card);
  }
  const lists = Object.values(pools);
  while (fresh.length < limit && lists.some((p) => p.length)) {
    for (const pool of lists) {
      if (pool.length && fresh.length < limit) fresh.push(pool.shift());
    }
  }
  return { due, fresh, unseen };
}

function toReview(cards) {
  const { due, fresh } = reviewPlan(cards);
  return due.length + fresh.length;
}

// "Next review tomorrow: 12 cards."
function upcoming(cards) {
  const today = todayStr();
  const dues = cards.map((c) => state.progress.cards[c.id]?.due).filter((d) => d && d > today);
  if (!dues.length) return "";
  const first = dues.reduce((a, b) => (a < b ? a : b));
  const n = dues.filter((d) => d === first).length;
  const days = daysUntil(first);
  return `Next review ${days <= 1 ? "tomorrow" : `in ${days} days`}: ${plural(n, "card")}.`;
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// Spread the new cards in among the reviews.
function mixIn(reviews, fresh) {
  const out = [];
  let r = 0, n = 0;
  while (r < reviews.length || n < fresh.length) {
    const pickNew = n < fresh.length &&
      (r >= reviews.length || Math.random() < (fresh.length - n) / (fresh.length - n + reviews.length - r));
    out.push(pickNew ? fresh[n++] : reviews[r++]);
  }
  return out;
}


// =====================================================================
// Text helpers. Example sentences mark the phrase for the blank:
// "Rising sea levels {{pose a serious threat to}} cities."
// A blank can also give a clue after "|", shown next to the gap only:
// "The number of cyclists {{has doubled|double}} since 2010."  ->  _____ (double)
// =====================================================================

function esc(text) {
  return String(text).replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

function parseCloze(example) {
  const match = example.match(/^(.*?)\{\{(.+?)\}\}(.*)$/);
  if (!match) return { before: example, answer: "", after: "", cue: "" };
  const [answer, cue = ""] = match[2].split("|");
  return { before: match[1], answer: answer.trim(), after: match[3], cue: cue.trim() };
}

// The gap in a sentence, with its clue if it has one.
function blankHTML(answer, cue, hint) {
  return `<span class="blank">${hint ? esc(letterHint(answer)) : "_____"}</span>${cue ? ` <span class="cue">(${esc(cue)})</span>` : ""}`;
}

// What the back of a card is called: "Meaning" for phrases, or the deck's own word
// ("clue" in decks.json; the grammar deck says "Rule").
function clueLabel(card) {
  return state.decks.find((d) => d.id === card.deck).clue;
}

// Does the back of the card name the missing words? ("Use who for people" for "People _____ volunteer…")
// Then fill the blank shows it only when you ask.
function clueGivesAway(card, answer) {
  const words = (text) => ` ${normalise(text).replace(/[^\p{L}\p{N}']+/gu, " ").trim()} `;
  return words(card.back).includes(words(answer));
}

// Each card has two example sentences (older cards had one, in "example").
function examplesOf(card) {
  return card.examples || [card.example];
}

// A sentence with the phrase highlighted.
function markedHTML(example) {
  const { before, answer, after } = parseCloze(example);
  return `${esc(before)}<mark>${esc(answer)}</mark>${esc(after)}`;
}

// ——— Photos. A card can have pic ("pics/<deck>/<card id>.jpg", a file in this repository)
// and credit ("author · licence · link to the photo's page"), which the photo's licence asks for. ———

const PHOTO_SITES = { "commons.wikimedia.org": "Wikimedia Commons", "www.flickr.com": "Flickr", "flickr.com": "Flickr" };

function hasPic(card) {
  return state.settings.pictures && /^pics\/[\w./-]+\.(jpe?g|png|webp)$/i.test(card.pic || "");
}

// The photo, then its credit in small print: "Photo: author · licence · Wikimedia Commons" (a link).
function picHTML(card) {
  if (!hasPic(card)) return "";
  const parts = (card.credit || "").split(" · ").map((s) => s.trim()).filter(Boolean);
  let link = "";
  if (/^https:\/\/[^\s"'<>]+$/.test(parts[parts.length - 1] || "")) {
    const url = parts.pop();
    const host = new URL(url).hostname;
    link = `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(PHOTO_SITES[host] || host)}</a>`;
  }
  const credit = parts.length || link ? `<p class="credit">Photo: ${[...parts.map(esc), link].filter(Boolean).join(" · ")}</p>` : "";
  return `<figure class="pic"><img src="${esc(card.pic)}" alt="${esc(card.back)}" loading="lazy" decoding="async"></figure>${credit}`;
}

// Start loading the photo of the card that is coming, so the answer shows it at once.
function preloadPic(card) {
  if (card && hasPic(card)) new Image().src = card.pic;
}

function letterHint(answer) {
  // "pose a serious threat to" -> "p___ a s_____ t_____ t_"
  return answer.replace(/\p{L}+/gu, (word) => word[0] + "_".repeat(word.length - 1));
}

function normalise(text) {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[.,!?;:"]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function titleCase(name) {
  // "relative-clauses" -> "Relative clauses"
  return name.charAt(0).toUpperCase() + name.slice(1).replace(/-/g, " ");
}

function topicIcon(name) {
  return TOPIC_ICONS[name] || DEFAULT_TOPIC_ICON;
}

function topicName(name) {
  return `${topicIcon(name)} ${titleCase(name)}`;
}

function percent(done, total) {
  return total ? Math.round((100 * done) / total) : 0;
}

function streak() {
  const days = state.progress.days;
  let day = todayStr();
  if (!days[day]) day = addDays(day, -1);   // today not studied yet: count up to yesterday
  let count = 0;
  while (days[day]) {
    count++;
    day = addDays(day, -1);
  }
  return count;
}


// =====================================================================
// Exercises, made from the cards with no extra writing. Each one is an object:
//   blank    { type, sentence: { text, before, after, inSentence }, answer, choices }
//   listen   { type, sentence, answer, choices }   (the same as blank, but you hear the sentence)
//   meaning  { type, answer, choices }
//   build    { type, sentence, answer, tiles }   (tiles: the phrase's words, mixed up)
// plus what you did: picked (the choice you tapped), placed (tiles in order), done, ok.
// =====================================================================

// The other cards of the card's deck, the same topic first: their phrases and
// meanings are the wrong answers to choose from.
function otherCards(card) {
  const deck = state.decks.find((d) => d.id === card.deck);
  const others = shuffle(cardsOf(deck).filter((c) => c.id !== card.id));
  return others.sort((a, b) => (a.topic === card.topic ? 0 : 1) - (b.topic === card.topic ? 0 : 1));
}

// Up to n different texts from a list, leaving out any that match one to avoid.
function pickTexts(texts, avoid, n) {
  const out = [];
  for (const text of texts) {
    if (!avoid(text) && !out.some((t) => normalise(t) === normalise(text))) out.push(text);
    if (out.length === n) break;
  }
  return out;
}

// One exercise of this type for a card, or null if the card can't make it.
function makeExercise(type, card) {
  const others = otherCards(card);
  const base = { type, picked: null, placed: [], done: false, ok: false };

  if (type === "meaning") {
    const wrong = pickTexts(others.map((c) => c.back), (t) => normalise(t) === normalise(card.back), 3);
    if (wrong.length < 3) return null;
    return { ...base, answer: card.back, choices: shuffle([card.back, ...wrong]) };
  }

  // The other two use an example sentence: try them both, in a random order.
  for (const example of shuffle([...examplesOf(card)])) {
    const { before, answer, after, cue } = parseCloze(example);
    const sentence = { text: example, before, after, cue, inSentence: answer };
    if (type === "blank" || type === "listen") {
      // The choices are phrases as you learn them (the sentence may use another form, like "poses").
      const wrong = pickTexts(others.map((c) => c.front),
        (t) => normalise(t) === normalise(card.front) || normalise(example).includes(normalise(t)), 3);
      if (wrong.length === 3) return { ...base, sentence, answer: card.front, choices: shuffle([card.front, ...wrong]) };
    } else if (type === "build") {
      const words = answer.split(/\s+/);
      if (words.length < 3 || new Set(words).size < 2) continue;   // two words are too easy to put in order
      let tiles = shuffle([...words]);
      while (tiles.join(" ") === words.join(" ")) tiles = shuffle([...words]);
      return { ...base, sentence, answer: words.join(" "), tiles };
    }
  }
  return null;
}

// The exercise types a card can make.
function exerciseTypesFor(card, allowed) {
  return allowed.filter((type) => (type !== "listen" || canSpeak()) && makeExercise(type, card));
}


// =====================================================================
// Narration: the browser's own English voices read phrases and sentences
// aloud (the Web Speech API), so there are no audio files. Each device has
// its own voices; the one you pick in Settings is kept on that device.
// =====================================================================

const ACCENTS = { GB: "British", US: "American", AU: "Australian", CA: "Canadian", IE: "Irish", NZ: "New Zealand", IN: "Indian", ZA: "South African" };
const SAMPLE_SENTENCE = "Rising sea levels pose a serious threat to low-lying coastal cities.";

const speech = {
  ok: "speechSynthesis" in window,
  voices: [],         // this device's English voices, British first
  checked: false,     // true once the browser has listed its voices (it can take a moment)
  run: 0,             // goes up each time something new starts, so an older one stops
  button: null,       // the play button lit up while it speaks
  current: null,      // the sentence being spoken (kept, or some browsers lose its "end" event)
  playAll: null,      // Play all in the word list: { ids: [card ids], i }
};

function accentOf(voice) {
  const region = (voice.lang.split(/[-_]/)[1] || "").toUpperCase();
  return ACCENTS[region] || "Other English";
}

function loadVoices() {
  if (!speech.ok) return;
  const all = speechSynthesis.getVoices();
  if (!all.length) return;
  speech.checked = true;
  // Natural-sounding voices first (their names say so), within each accent.
  const rank = (v) => (/natural|online|google|enhanced|premium|siri/i.test(v.name) ? 0 : 1);
  const order = Object.values(ACCENTS);
  const accentRank = (v) => (order.includes(accentOf(v)) ? order.indexOf(accentOf(v)) : order.length);
  speech.voices = all.filter((v) => /^en([-_]|$)/i.test(v.lang))
    .sort((a, b) => accentRank(a) - accentRank(b) || rank(a) - rank(b) || a.name.localeCompare(b.name));
}

// False only when we know this device has no English voice.
function canSpeak() {
  return speech.ok && !(speech.checked && !speech.voices.length);
}

// The voice picked in Settings, or the best British one.
function currentVoice() {
  return speech.voices.find((v) => v.voiceURI === state.settings.voice) || speech.voices[0] || null;
}

function lightButton(button) {
  speech.button?.classList.remove("on");
  speech.button = button || null;
  speech.button?.classList.add("on");
}

// Read some texts one after another, lighting a play button meanwhile, then call done.
function say(texts, button, done) {
  if (!canSpeak()) return;
  speech.run++;
  const run = speech.run;
  if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
  lightButton(button);
  const voice = currentVoice();
  const next = (i) => {
    if (run !== speech.run) return;   // something else started, or it was stopped
    if (i >= texts.length) {
      lightButton(null);
      done?.();
      return;
    }
    const u = new SpeechSynthesisUtterance(texts[i]);
    if (voice) u.voice = voice;
    u.lang = voice?.lang || "en-GB";
    u.rate = state.settings.slow ? 0.7 : 0.95;
    u.onend = () => setTimeout(() => next(i + 1), 250);
    u.onerror = (e) => { if (run === speech.run && !/interrupt|cancel/.test(e.error)) stopSpeech(); };
    speech.current = u;
    speechSynthesis.speak(u);
  };
  next(0);
}

// Stop whatever is being read, Play all too.
function stopSpeech() {
  speech.run++;
  if (speech.ok && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
  lightButton(null);
  if (speech.playAll) {
    speech.playAll = null;
    app.querySelectorAll(".card.on").forEach((el) => el.classList.remove("on"));
    const b = $('[data-act="play-all"]');
    if (b) b.innerHTML = playAllLabel();
  }
}

// A sentence as it is read: without the {{ }} marks.
function plainSentence(example) {
  const { before, answer, after } = parseCloze(example);
  return before + answer + after;
}

// A small play button that reads a text. Nothing when this device has no English voice.
function playHTML(text, label, extra = "") {
  if (!canSpeak()) return "";
  return `<button class="play${extra}" type="button" data-act="say" data-text="${esc(text)}" aria-label="${label}" title="${label}">${ICON.sound}</button>`;
}

// An example sentence with the phrase highlighted, and its play button.
function sentenceHTML(example) {
  return `<div class="srow"><p class="sentence">${markedHTML(example)}</p>${playHTML(plainSentence(example), "Listen to the sentence")}</div>`;
}

// A phrase (class "phrase" or "wp") with its play button.
function phraseHTML(card, cls) {
  return `<div class="prow"><p class="${cls}">${esc(card.front)}</p>${playHTML(card.front, "Listen to the phrase")}</div>`;
}

// ——— Play all (word list): each card as shown, the phrase, then its meaning and examples if they are on ———

function playAllLabel() {
  return speech.playAll ? `${ICON.stop} Stop` : `${ICON.play} Play all`;
}

function startPlayAll() {
  const ids = [...app.querySelectorAll("#sections .card")].map((el) => el.dataset.id);
  if (!ids.length) return;
  stopSpeech();
  speech.playAll = { ids, i: 0 };
  $('[data-act="play-all"]').innerHTML = playAllLabel();
  playAllStep();
}

function playAllStep() {
  const p = speech.playAll;
  app.querySelectorAll(".card.on").forEach((el) => el.classList.remove("on"));
  if (!p) return;
  if (p.i >= p.ids.length) {
    stopSpeech();
    return;
  }
  const card = state.cardsById[p.ids[p.i++]];
  const el = document.getElementById(`w-${card.id}`);
  if (el) {
    el.classList.add("on");
    el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  const texts = [card.front];
  if (state.settings.meanings) texts.push(card.back);
  if (state.settings.examples) texts.push(...examplesOf(card).map(plainSentence));
  say(texts, el?.querySelector(".play"), () => setTimeout(() => { if (speech.playAll === p) playAllStep(); }, 500));
}

// ——— Flashcards: the answer, read aloud when Auto-play is on ———

// Fill the blank: the whole sentence. Meaning: the phrase and what it means.
function sayAnswer(card) {
  const r = state.round;
  const texts = r.mode === "cloze" ? [plainSentence(examplesOf(card)[r.example])] : [card.front, card.back];
  say(texts, $("#flash .play"));
}

// An exercise: the sentence it used (or, for "Pick the meaning", the phrase and its meaning).
function sayExercise(card) {
  const x = state.round.ex;
  say(x.sentence ? [plainSentence(x.sentence.text)] : [card.front, card.back], $("#stage .play"));
}

if (speech.ok) {
  loadVoices();
  speechSynthesis.addEventListener("voiceschanged", () => {
    const before = canSpeak();
    loadVoices();
    if (state.page.name === "settings") fillVoices();
    else if (before !== canSpeak() && state.decks.length) rerender();   // no English voice after all: hide the buttons
  });
}


// =====================================================================
// GitHub sync
//
// The progress file lives at data/progress.json in your repository.
// Syncing = download it, merge it with this device's progress (for each
// card, the most recent change wins), and upload the result if anything
// changed. Each upload is one commit, so GitHub keeps your full history.
// =====================================================================

function githubConfig() {
  const c = loadLocal(STORE.github, null);
  if (!c || !c.owner || !c.repo || !c.token) return null;
  return { ...c, branch: c.branch || "main" };
}

function guessRepo() {
  // On GitHub Pages the address is https://<owner>.github.io/<repo>/
  const host = location.hostname;
  if (!host.endsWith(".github.io")) return { owner: "", repo: "" };
  const owner = host.split(".")[0];
  const first = location.pathname.split("/").filter(Boolean)[0];
  return { owner, repo: first && !first.includes(".") ? first : host };
}

function mergeProgress(a, b) {
  const out = fullProgress(null);
  for (const src of [a, b]) {
    if (!src) continue;
    for (const [id, rec] of Object.entries(src.cards || {})) {
      const current = out.cards[id];
      if (!current || (rec.reviewedAt || "") > (current.reviewedAt || "")) out.cards[id] = rec;
    }
    for (const [id, mark] of Object.entries(src.learned || {})) {
      const current = out.learned[id];
      if (!current || (mark.at || "") > (current.at || "")) out.learned[id] = mark;
    }
    for (const [day, count] of Object.entries(src.days || {})) {
      out.days[day] = Math.max(out.days[day] || 0, count);
    }
  }
  return out;
}

// One card per line, sorted, so the file and its history are easy to read on GitHub.
function progressToText(progress, updatedAt) {
  const lines = (obj, tidy) => Object.keys(obj).sort()
    .map((key) => `    ${JSON.stringify(key)}: ${JSON.stringify(tidy(obj[key]))}`)
    .join(",\n");
  const cardLines = lines(progress.cards, (r) => ({
    due: r.due, interval: r.interval, ease: r.ease, reps: r.reps,
    lapses: r.lapses, firstSeen: r.firstSeen, reviewedAt: r.reviewedAt,
  }));
  const learnedLines = lines(progress.learned, (m) => ({ on: m.on, at: m.at }));
  const dayLines = lines(progress.days, (n) => n);
  return [
    "{",
    '  "version": 1,',
    `  "updatedAt": ${JSON.stringify(updatedAt)},`,
    '  "cards": {', cardLines, "  },",
    '  "learned": {', learnedLines, "  },",
    '  "days": {', dayLines, "  }",
    "}",
    "",
  ].join("\n");
}

function sameProgress(a, b) {
  if (!a || !b) return false;
  return progressToText(a, "") === progressToText(fullProgress(b), "");
}

function toBase64(text) {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(base64) {
  const binary = atob(base64.replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(binary, (ch) => ch.charCodeAt(0)));
}

async function githubRequest(cfg, method, body) {
  let url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${PROGRESS_PATH}`;
  if (method === "GET") url += `?ref=${encodeURIComponent(cfg.branch)}`;
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${cfg.token}`,
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (body) headers["Content-Type"] = "application/json";
  return fetch(url, { method, headers, cache: "no-store", body: body ? JSON.stringify(body) : undefined });
}

async function githubError(res) {
  let detail = "";
  try { detail = (await res.json()).message || ""; } catch { /* no JSON body */ }
  const hints = {
    401: "the token is wrong or has expired",
    403: "the token is not allowed to write to this repository",
    404: "repository or branch not found, or the token cannot see it",
  };
  const err = new Error(`GitHub ${res.status}: ${hints[res.status] || detail || res.statusText}`);
  err.conflict = res.status === 409 || (res.status === 422 && /sha/i.test(detail));
  return err;
}

async function pullRemote(cfg) {
  const res = await githubRequest(cfg, "GET");
  if (res.status === 404) return { data: null, sha: null };   // file not created yet
  if (!res.ok) throw await githubError(res);
  const json = await res.json();
  return { data: JSON.parse(fromBase64(json.content)), sha: json.sha };
}

async function pushRemote(cfg, progress, sha) {
  const answers = progress.days[todayStr()] || 0;
  const body = {
    message: `Study progress ${todayStr()} (${answers} answers today)`,
    content: toBase64(progressToText(progress, new Date().toISOString())),
    branch: cfg.branch,
  };
  if (sha) body.sha = sha;
  const res = await githubRequest(cfg, "PUT", body);
  if (!res.ok) throw await githubError(res);
}

let syncPromise = null;
let syncTimer = 0;

function syncNow() {
  clearTimeout(syncTimer);
  if (!syncPromise) syncPromise = runSync().finally(() => { syncPromise = null; });
  return syncPromise;
}

// Sync a little later, so marking several phrases in a row makes one commit, not many.
function syncSoon() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, MARK_SYNC_DELAY);
}

async function runSync() {
  const cfg = githubConfig();
  if (!cfg) {
    setSyncStatus("local", "This device only", "Set up GitHub in Settings to sync between devices");
    return false;
  }
  setSyncStatus("busy", "Syncing…");
  const changesCounted = state.changes;
  try {
    for (let attempt = 1; ; attempt++) {
      const remote = await pullRemote(cfg);
      // Merge into whatever is in memory *now*, so answers given during the download are kept.
      state.progress = mergeProgress(state.progress, remote.data);
      saveProgress();
      const snapshot = state.progress;
      if (sameProgress(snapshot, remote.data)) break;          // nothing new to upload
      try {
        await pushRemote(cfg, snapshot, remote.sha);
        break;
      } catch (err) {
        if (err.conflict && attempt < 3) continue;              // another device saved first: retry
        throw err;
      }
    }
    state.changes = Math.max(0, state.changes - changesCounted);
    state.lastSyncAt = Date.now();
    state.lastSyncError = "";
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    setSyncStatus("ok", `Synced ${time}`, `Saved to ${cfg.owner}/${cfg.repo} (${cfg.branch})`);
    afterSync();
    return true;
  } catch (err) {
    state.lastSyncError = err instanceof TypeError ? "no internet connection" : err.message;
    setSyncStatus("error", "Sync failed", state.lastSyncError);
    return false;
  }
}

// Show progress from your other devices. A flashcard round you have started is left alone.
function afterSync() {
  const { name, view } = state.page;
  if (name === "home" || (name === "deck" && view === "list")) {
    rerender();
  } else if (view === "cards") {
    const r = state.round;
    if (!r || (!r.answered && !r.rev && !r.typed && !r.hint && !r.clue && !r.ex?.done && !r.ex?.placed.length)) {
      state.round = null;
      rerender();
    } else {
      refreshCounts();
    }
  }
}

function setSyncStatus(kind, text, detail = "") {
  state.sync = { kind, text, detail };
  for (const pill of app.querySelectorAll(".syncp")) pill.outerHTML = syncPillHTML();
}

function syncPillHTML() {
  const { kind, text, detail } = state.sync;
  const title = detail ? `${detail}\n(tap to sync now)` : "Tap to sync now";
  return `<button class="syncp" type="button" data-act="sync" data-state="${kind}" title="${esc(title)}">${esc(text)}</button>`;
}


// =====================================================================
// Pages
// =====================================================================

function decodePart(part) {
  try { return decodeURIComponent(part); } catch { return ""; }
}

function route() {
  const [a, b, c] = location.hash.replace(/^#\/?/, "").split("/").map(decodePart);
  if (state.round?.answered && state.changes) syncNow();   // leaving a round: save it
  stopSpeech();
  state.round = null;
  state.search = "";

  if (a === "d" && b) {
    const deck = state.decks.find((d) => d.id === b);
    state.page = deck
      ? { name: "deck", deck, view: c === "cards" || c === "review" ? "cards" : "list" }
      : { name: "missing" };
    if (deck && c === "review") {
      // From "Review" on the deck's tile: everything waiting in the deck.
      state.settings.study = "review";
      state.settings.topic[deck.id] = "all";
      saveSettings();
    }
  } else if (a === "mix" && state.decks.length > 1) {
    state.page = { name: "mix", view: "cards" };
    if (b === "review") {
      state.settings.study = "review";
      state.mixFilter = "all";
      saveSettings();
    }
  } else if (a === "settings") {
    state.page = { name: "settings" };
  } else {
    state.page = { name: "home" };
  }
  render();
  window.scrollTo(0, 0);
}

function render() {
  const p = state.page;
  document.body.classList.toggle("cards", p.view === "cards");
  document.body.classList.toggle("nomeaning", !state.settings.meanings);
  document.body.classList.toggle("noex", !state.settings.examples);

  if (p.name === "home") {
    app.innerHTML = homeHTML();
    document.title = "IELTS Flash";
  } else if (p.name === "deck" || p.name === "mix") {
    app.innerHTML = studyPageHTML();
    document.title = `${p.name === "mix" ? "All decks" : p.deck.name} · IELTS Flash`;
    // Scroll each row of chips (topics, exercise types) so the picked one is in view.
    for (const row of app.querySelectorAll(".chips, .dtypes")) {
      const picked = row.querySelector('[aria-pressed="true"]');
      row.scrollLeft = picked.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft -
        (row.clientWidth - picked.offsetWidth) / 2;
    }
    if (p.view === "cards") renderStage();
  } else if (p.name === "settings") {
    app.innerHTML = settingsHTML();
    document.title = "Settings · IELTS Flash";
    fillSettings();
  } else {
    app.innerHTML = missingHTML();
    document.title = "IELTS Flash";
  }
}

// Draw the page again in place, keeping the scroll position (and the search box, if you are typing).
function rerender() {
  const y = window.scrollY;
  const searching = document.activeElement?.dataset?.input === "search";
  render();
  window.scrollTo(0, y);
  if (searching) {
    const box = $('[data-input="search"]');
    box.focus({ preventScroll: true });
    box.setSelectionRange(box.value.length, box.value.length);
  }
}

// The row at the top of every page: an optional back link, the sync status and the settings button.
function topHTML(left = "") {
  const gear = state.page.name === "settings" ? ""
    : `<a class="gear" href="#/settings" aria-label="Settings" title="Settings">${ICON.gear}</a>`;
  return `<nav class="top">${left || "<span></span>"}<span class="topr">${syncPillHTML()}${gear}</span></nav>`;
}

// ---------- Home: your decks ----------

function homeHTML() {
  const cards = allCards();
  const studied = cards.filter((c) => state.progress.cards[c.id]).length;
  const days = streak();
  return `
<header class="hero home">
  <div class="wrap">
    ${topHTML()}
    <h1 class="brand">${logo(56)}IELTS Flash</h1>
    <p class="tag">Phrases, collocations and grammar for IELTS Writing and Speaking</p>
    <p class="motto">Read a topic in the word list, then review it with flashcards. A few minutes every day is enough.</p>
    <div class="stats">
      <span>🔥 <b>${days}</b> day streak</span>
      <span>📚 <b>${studied}</b> of ${cards.length} cards studied</span>
    </div>
  </div>
</header>
<main class="wrap shelf">
  ${state.decks.length > 1 ? mixTileHTML(cards) : ""}
  <h2 class="shead">Your decks</h2>
  <div class="tiles">
    ${state.decks.map(deckTileHTML).join("")}
    <div class="tile add">
      <span class="plus" aria-hidden="true">+</span>
      <p class="addt">Add a deck</p>
      <p class="tmeta">Put a folder of topic files in <code>vocab/</code> and add one line to <code>vocab/decks.json</code>. The README shows how.</p>
    </div>
  </div>
</main>
<footer class="wrap"><p>Your progress is kept in this browser${githubConfig() ? " and synced to GitHub" : ""}. <a href="#/settings">Settings</a></p></footer>`;
}

function deckTileHTML(deck) {
  const cards = cardsOf(deck);
  const learned = cards.filter((c) => isLearned(c.id)).length;
  const waiting = toReview(cards);
  const href = `#/d/${encodeURIComponent(deck.id)}`;
  return `
<article class="tile">
  <a class="cover" href="${href}" tabindex="-1" aria-hidden="true">${deck.topics.slice(0, 8).map((t) => `<span>${topicIcon(t.name)}</span>`).join("")}</a>
  <div class="tbody">
    <p class="tsrc">${plural(deck.topics.length, "topic")} · ${plural(cards.length, deck.unit)}</p>
    <h3 class="tt"><a href="${href}">${esc(deck.name)}</a></h3>
    ${deck.about ? `<p class="ten">${esc(deck.about)}</p>` : ""}
    <div class="tprog">
      <div class="pbar"><i style="width:${percent(learned, cards.length)}%"></i></div>
      <span>${learned} / ${cards.length} learned${waiting ? ` · <b class="duen">${waiting} to review today</b>` : ""}</span>
    </div>
    <div class="tacts">
      <a class="tbtn" href="${href}">${ICON.list} Word list</a>
      ${waiting
        ? `<a class="tbtn pri" href="${href}/review">Review <span class="cn">${waiting}</span></a>`
        : `<a class="tbtn pri" href="${href}/cards">${ICON.cards} Flashcards</a>`}
    </div>
  </div>
</article>`;
}

function mixTileHTML(cards) {
  const waiting = toReview(cards);
  return `
<a class="mixt" href="#/mix${waiting ? "/review" : ""}">
  <span class="mxi">${ICON.shuffle}</span>
  <span class="mxb"><span class="mxt">Study all decks together</span><span class="mxs">Flashcards from every deck in one round.</span></span>
  <span class="tbtn pri">${waiting ? `Review <span class="cn">${waiting}</span>` : "Flashcards"}</span>
</a>`;
}

// ---------- A deck's page (or the mixed page): Word list and Flashcards ----------

function pageBase() {
  return state.page.name === "mix" ? "#/mix" : `#/d/${encodeURIComponent(state.page.deck.id)}`;
}

// The chips under the header: [key, label, number of cards].
function filterOptions() {
  if (state.page.name === "mix") {
    return [["all", "All", allCards().length], ...state.decks.map((d) => [d.id, d.name, cardsOf(d).length])];
  }
  const deck = state.page.deck;
  const options = [["all", "All", cardsOf(deck).length],
    ...deck.topics.map((t) => [t.name, topicName(t.name), t.cards.length])];
  const missed = missedCards(cardsOf(deck)).length;
  if (missed) options.push(["missed", "⚠️ Often missed", missed]);
  return options;
}

function currentFilter() {
  const saved = state.page.name === "mix" ? state.mixFilter : state.settings.topic[state.page.deck.id];
  return filterOptions().some(([key]) => key === saved) ? saved : "all";
}

function setFilter(key) {
  if (state.page.name === "mix") state.mixFilter = key;
  else state.settings.topic[state.page.deck.id] = key;
  saveSettings();
  state.round = null;
  const top = $(".hero").offsetHeight;   // keep the chips in view, at the start of the list
  rerender();
  if (window.scrollY > top) window.scrollTo(0, top);
}

// The cards of the topic (or deck) picked in the chips.
function pageCards() {
  const filter = currentFilter();
  if (state.page.name === "mix") {
    return state.decks.filter((d) => filter === "all" || d.id === filter).flatMap(cardsOf);
  }
  const deck = state.page.deck;
  if (filter === "all") return cardsOf(deck);
  if (filter === "missed") return missedCards(cardsOf(deck));
  return deck.topics.find((t) => t.name === filter).cards;
}

function studyPageHTML() {
  const p = state.page;
  const filter = currentFilter();
  let title;
  if (p.name === "mix") {
    title = `<p class="from">Every deck, mixed together</p><h1 class="ht">All decks</h1>`;
  } else {
    const view = (v, icon, label) => `<button data-act="view" data-view="${v}" aria-pressed="${p.view === v}">${icon} ${label}</button>`;
    title = `
    <p class="from">${plural(p.deck.topics.length, "topic")} · ${plural(cardsOf(p.deck).length, p.deck.unit)}</p>
    <h1 class="ht">${esc(p.deck.name)}</h1>
    ${p.deck.about ? `<p class="sub">${esc(p.deck.about)}</p>` : ""}
    <div class="seg tabs" role="group" aria-label="View">${view("list", ICON.list, "Word list")}${view("cards", ICON.cards, "Flashcards")}</div>`;
  }
  const chips = filterOptions().map(([key, label, n]) =>
    `<button class="chip" data-act="filter" data-key="${esc(key)}" aria-pressed="${key === filter}">${esc(label)} <span class="cn">${n}</span></button>`).join("");
  return `
<header class="hero">
  <div class="wrap">
    ${topHTML('<a class="back" href="#/">← All decks</a>')}
    ${title}
  </div>
</header>
<div class="bar">
  <nav class="chips" aria-label="${p.name === "mix" ? "Decks" : "Topics"}">${chips}</nav>
  <p class="count" id="count">${countHTML()}</p>
</div>
${p.view === "cards" ? flashShellHTML() : wordListHTML()}
<footer class="wrap"><p>${p.view === "cards"
    ? "Your answers are saved as you go."
    : "Reading the word list does not change your review schedule."} <a href="#/settings">Settings</a></p></footer>`;
}

// "12 of 38 learned · 15 to review"
function countHTML() {
  const cards = pageCards();
  const learned = cards.filter((c) => isLearned(c.id)).length;
  const waiting = toReview(cards);
  return `<span class="meter" aria-hidden="true"><i style="width:${percent(learned, cards.length)}%"></i></span>` +
    `<span>${learned} of ${cards.length} learned</span>` +
    (waiting ? `<span>·</span><a class="due" href="${pageBase()}/cards" data-act="go-review">${waiting} to review</a>` : "");
}

// ---------- Word list ----------

function wordListHTML() {
  const s = state.settings;
  const toggle = (opt, label) => `<button class="vt" data-act="toggle" data-opt="${opt}" aria-pressed="${s[opt]}">${label}</button>`;
  // Listening: read the list aloud, card by card (only when this device has an English voice).
  const voice = canSpeak() ? `<div class="vplay">
      <button class="vt plain all" data-act="play-all">${playAllLabel()}</button>
      ${toggle("slow", "Slow voice")}
    </div>` : "";
  return `
<main class="wrap list">
  <div class="vopts" role="group" aria-label="What to show">
    ${toggle("meanings", "Meanings")}${toggle("examples", "Examples")}${toggle("hideLearned", "Hide learned")}
    ${cardsOf(state.page.deck).some((c) => c.pic) ? toggle("pictures", "Pictures") : ""}
    <input class="search" type="search" data-input="search" placeholder="Search phrases" aria-label="Search phrases" value="${esc(state.search)}">
  </div>
  ${voice}
  ${s.meanings ? "" : '<p class="hint">Meanings are hidden. Say what each phrase means, then tap the card to check.</p>'}
  <div id="sections">${sectionsHTML()}</div>
</main>`;
}

function sectionsHTML() {
  const deck = state.page.deck;
  const filter = currentFilter();
  const groups = filter === "missed"
    ? [["⚠️ Often missed", pageCards()]]
    : deck.topics.filter((t) => filter === "all" || t.name === filter).map((t) => [topicName(t.name), t.cards]);
  const query = normalise(state.search);
  const shown = (c) => (!query || normalise(c.front).includes(query) || normalise(c.back).includes(query)) &&
    !(state.settings.hideLearned && isLearned(c.id));

  const html = groups.map(([title, cards]) => {
    const list = cards.filter(shown);
    if (!list.length) return "";
    return `<section><h2>${esc(title)} <span class="cn">${list.length}</span></h2><div class="grid">${list.map(wordCardHTML).join("")}</div></section>`;
  }).join("");
  if (html) return html;
  return `<p class="empty">${query
    ? "No phrases match your search."
    : "Every phrase here is marked as learned. Turn off “Hide learned” to see them again."}</p>`;
}

function wordCardHTML(card) {
  const learned = isLearned(card.id);
  const rec = state.progress.cards[card.id];
  let when = "";
  if (rec) {
    const days = daysUntil(rec.due);
    when = days <= 0 ? "Review today" : days === 1 ? "Review tomorrow" : `Review in ${formatInterval(days)}`;
  }
  return `
<article class="card${learned ? " done" : ""}" id="w-${esc(card.id)}" data-id="${esc(card.id)}" data-act="peek">
  ${picHTML(card)}
  ${phraseHTML(card, "wp")}
  <p class="wm">${esc(card.back)}</p>
  <p class="peek">Tap to show the meaning</p>
  <div class="ex">${examplesOf(card).map(sentenceHTML).join("")}</div>
  <div class="foot">
    <button class="learn" data-act="mark" data-id="${esc(card.id)}" aria-pressed="${learned}">${ICON.check} ${learned ? "Learned" : "Mark as learned"}</button>
    ${when ? `<span class="when">${when}</span>` : ""}
  </div>
</article>`;
}

// ---------- Flashcards ----------

function studyButtonsHTML() {
  const study = state.settings.study;
  const waiting = toReview(pageCards());
  return `<button data-act="study" data-study="review" aria-pressed="${study === "review"}">Review${waiting ? ` <span class="cn">${waiting}</span>` : ""}</button>` +
    `<button data-act="study" data-study="practise" aria-pressed="${study === "practise"}">Practise</button>` +
    `<button data-act="study" data-study="exercises" aria-pressed="${study === "exercises"}">Exercises</button>`;
}

function flashShellHTML() {
  const s = state.settings;
  let bar;
  // Auto-play: read the answer aloud (only when this device has an English voice).
  const auto = canSpeak()
    ? `<button class="vt" data-act="toggle" data-opt="autoplay" aria-pressed="${s.autoplay}" title="Read the answer aloud">Auto-play</button>` : "";
  if (s.study === "exercises") {
    // Which exercise: Mixed, or one type (Listening needs a voice).
    const picked = pickedExercise();
    const types = ["mixed", ...Object.keys(EXERCISES)].filter((t) => t !== "listen" || canSpeak()).map((t) =>
      `<button class="chip" data-act="exercise" data-type="${t}" aria-pressed="${picked === t}">${t === "mixed" ? "Mixed" : EXERCISES[t]}</button>`).join("");
    bar = `<div class="dtypes" role="group" aria-label="Exercise">${types}</div>
    <div class="opts">${auto}<button class="vt plain" data-act="reshuffle">${ICON.shuffle} New round</button></div>`;
  } else {
    const modes = Object.keys(MODE_NAMES).map((m) =>
      `<button data-act="mode" data-mode="${m}" aria-pressed="${s.mode === m}">${MODE_NAMES[m]}</button>`).join("");
    bar = `<div class="seg2 modes" role="group" aria-label="Card front">${modes}</div>
    ${s.study === "practise" ? `<div class="opts">
      <button class="vt" data-act="toggle" data-opt="skipLearned" aria-pressed="${s.skipLearned}">Skip learned</button>
      ${auto}<button class="vt plain" data-act="reshuffle">${ICON.shuffle} Reshuffle</button>
    </div>` : auto ? `<div class="opts">${auto}</div>` : ""}`;
  }
  const listen = canSpeak() ? " · P to listen" : "";
  const keys = {
    review: `Keys: Enter to show the answer · 1 Again · 2 Hard · 3 Good · 4 Easy${listen}`,
    practise: `Keys: Enter to show the answer · 1 or ← Again · 2 or → Got it${listen}`,
    exercises: `Keys: 1 to 4 to choose · Enter for the next one${listen}`,
  };
  return `
<section class="wrap fc" aria-label="Flashcards">
  <div class="seg2 study" id="study-buttons" role="group" aria-label="How to study">${studyButtonsHTML()}</div>
  <p class="smode">${STUDY_HELP[s.study]}</p>
  <div class="fcbar">${bar}</div>
  <p class="prog" id="prog"></p>
  <div class="pbar"><i id="pfill"></i></div>
  <div id="stage"></div>
  <p class="keys">${keys[s.study]}</p>
</section>`;
}

// The exercise type picked in the chips, or "mixed" (also when it is Listening and there is no voice).
function pickedExercise() {
  const t = state.settings.exercise;
  return t in EXERCISES && (t !== "listen" || canSpeak()) ? t : "mixed";
}

// A flashcard round: the card ids to go through, in order. A card you miss is put back a few cards later.
function buildRound(onlyIds) {
  const kind = onlyIds ? "practise" : state.settings.study;
  let queue;
  const exerciseTypes = {};   // exercises: the type each card gets
  stopSpeech();
  if (onlyIds) {
    queue = shuffle([...onlyIds]);
  } else if (kind === "review") {
    const { due, fresh } = reviewPlan(pageCards());
    queue = mixIn(shuffle(due.map((c) => c.id)), fresh.map((c) => c.id));
  } else if (kind === "exercises") {
    // Ten random cards, each with an exercise it can make.
    const picked = pickedExercise();
    const allowed = picked === "mixed" ? Object.keys(EXERCISES) : [picked];
    queue = [];
    for (const card of shuffle([...pageCards()])) {
      const types = exerciseTypesFor(card, allowed);
      if (!types.length) continue;
      exerciseTypes[card.id] = types[Math.floor(Math.random() * types.length)];
      queue.push(card.id);
      if (queue.length === EXERCISE_ROUND) break;
    }
  } else {
    queue = shuffle(pageCards().filter((c) => !(state.settings.skipLearned && isLearned(c.id))).map((c) => c.id));
  }
  state.round = {
    kind, queue, pos: 0, total: queue.length,
    answered: 0, newCards: 0, misses: 0, got: 0, tricky: new Set(),
    rev: false, mode: "cloze", example: 0, typed: "", hint: false, clue: false, syncText: "", syncError: false,
    exerciseTypes, ex: null,
  };
  if (queue.length) startCard();
  return state.round;
}

function currentCard() {
  const r = state.round;
  return r && state.cardsById[r.queue[r.pos]];
}

// Pick the card style and which example sentence gets the blank.
function startCard() {
  const r = state.round;
  const card = currentCard();
  r.rev = false;
  r.typed = "";
  r.hint = false;
  r.clue = false;
  r.mode = state.settings.mode === "mixed" ? (Math.random() < 0.5 ? "cloze" : "meaning") : state.settings.mode;
  r.example = Math.floor(Math.random() * examplesOf(card).length);
  // An exercise is made fresh each time, so a card that comes back looks a little different.
  if (r.kind === "exercises") r.ex = makeExercise(r.exerciseTypes[card.id], card);
  preloadPic(card);
}

function renderStage() {
  const stage = $("#stage");
  if (!stage) return;
  const r = state.round || buildRound();
  const left = r.queue.length - r.pos;

  // The line and bar above the card.
  if (r.kind === "review") {
    $("#prog").textContent = left > 0 ? `${plural(left, "card")} to go${r.answered ? ` · ${r.answered} done` : ""}` : "";
    $("#pfill").style.width = `${percent(r.pos, r.queue.length)}%`;
  } else if (r.kind === "exercises") {
    $("#prog").textContent = !r.total ? "" : left > 0 ? `${r.got} of ${r.total} right · ${left} to go` : "Round complete";
    $("#pfill").style.width = `${percent(r.pos, r.queue.length)}%`;
  } else {
    $("#prog").textContent = !r.total ? "" : left > 0 ? `${r.got} of ${r.total} got it · ${left} to go` : "Round complete";
    $("#pfill").style.width = `${percent(r.got, r.total)}%`;
  }

  if (left <= 0) {
    stage.innerHTML = endHTML();
    return;
  }
  const card = currentCard();
  stage.innerHTML = r.kind === "exercises" ? exerciseHTML(card) : flashHTML(card) + judgeHTML(card);

  // Put the cursor in the answer box on laptops (not on phones, where it would pop up the keyboard).
  const input = $("#answer-input");
  if (input && matchMedia("(pointer: fine)").matches) input.focus({ preventScroll: true });

  // Listening with Auto-play on: play the sentence once when the exercise appears.
  const x = r.ex;
  if (r.kind === "exercises" && x?.type === "listen" && !x.done && !x.played && state.settings.autoplay &&
      navigator.userActivation?.hasBeenActive !== false) {
    x.played = true;
    say([plainSentence(x.sentence.text)], $("#stage .play"));
  }
}

function flashHTML(card) {
  const r = state.round;
  const rec = state.progress.cards[card.id];
  const tag = r.kind !== "review" ? "" : !rec ? '<span class="stag new">New</span>' : !rec.interval ? '<span class="stag">Learning</span>' : "";
  const head = cardHeadHTML(card, tag);
  const examples = examplesOf(card);
  const { before, answer, after, cue } = parseCloze(examples[r.example]);
  const label = clueLabel(card);

  if (!r.rev && r.mode === "cloze") {
    const clue = r.clue || !clueGivesAway(card, answer)
      ? `<p class="clue"><b>${esc(label)}</b>${esc(card.back)}</p>`
      : `<button class="hintb" type="button" data-act="clue">📖 Show the ${esc(label.toLowerCase())}</button>`;
    return `
<div class="flash" id="flash">${head}
  <div class="front">
    <p class="sentence">${esc(before)}${blankHTML(answer, cue, r.hint)}${esc(after)}</p>
    ${clue}
    <form class="answer" data-form="answer">
      <input id="answer-input" value="${esc(r.typed)}" placeholder="Type the missing words (optional)" aria-label="Your answer" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done">
    </form>
    ${r.hint ? "" : '<button class="hintb" type="button" data-act="hint">💡 Show first letters</button>'}
  </div>
</div>`;
  }
  if (!r.rev) {
    const ask = label === "Meaning" ? "What does it mean?" : `What is the ${label.toLowerCase()}?`;
    return `
<div class="flash" id="flash" data-act="flip" role="button" tabindex="0" aria-label="Show the answer">${head}
  <div class="front">
    ${phraseHTML(card, "phrase")}
    <p class="tap">${esc(ask)} Think of it, then tap to check.</p>
  </div>
</div>`;
  }

  // The answer: for "fill the blank" the completed sentence first, and whether your typed answer was right.
  let top = "";
  let others = examples;
  if (r.mode === "cloze") {
    const typed = r.typed.trim();
    const check = !typed ? ""
      : normalise(typed) === normalise(answer) ? '<p class="check ok">✓ Correct</p>'
      : `<p class="check no">✗ You typed: ${esc(typed)}</p>`;
    top = `${sentenceHTML(examples[r.example])}${check}<hr>`;
    others = examples.filter((_, i) => i !== r.example);
  }
  return `
<div class="flash rev" id="flash">${head}
  <div class="ans">
    ${top}
    ${phraseHTML(card, "phrase")}
    <p class="meaning">${esc(card.back)}</p>
    ${picHTML(card)}
    ${others.length ? `<div class="ex">${others.map(sentenceHTML).join("")}</div>` : ""}
  </div>
</div>`;
}

function judgeHTML(card) {
  const r = state.round;
  if (!r.rev) return '<div class="judge one"><button class="got" data-act="flip">Show answer</button></div>';
  if (r.kind === "practise") {
    return '<div class="judge"><button class="again" data-act="practise" data-ok="0">Again</button>' +
      '<button class="got" data-act="practise" data-ok="1">Got it</button></div>';
  }
  // Each button shows when you would see the card again.
  const rec = state.progress.cards[card.id];
  const today = todayStr();
  const buttons = [["again", "Again"], ["hard", "Hard"], ["good", "Good"], ["easy", "Easy"]].map(([rating, name]) =>
    `<button class="${rating}" data-act="grade" data-rating="${rating}"><b>${name}</b><small>${formatInterval(schedule(rec, rating, today).interval)}</small></button>`);
  return `<div class="judge four">${buttons.join("")}</div>`;
}

// The top line of a card: its topic (and deck, on the mixed page), and a tag.
function cardHeadHTML(card, tag) {
  const deckName = state.page.name === "mix" ? `${esc(state.decks.find((d) => d.id === card.deck).name)} · ` : "";
  return `<div class="fhead"><p class="ftop">${deckName}${topicName(card.topic)}</p>${tag}</div>`;
}

// ---------- Exercises on screen ----------

function exerciseHTML(card) {
  const x = state.round.ex;
  const head = cardHeadHTML(card, `<span class="stag">${EXERCISES[x.type]}</span>`);
  // The example sentence with a gap, filled in (with a play button) once you have answered.
  let sentence = "";
  if (x.sentence && x.done) sentence = sentenceHTML(x.sentence.text);
  else if (x.sentence) sentence = `<p class="sentence">${esc(x.sentence.before)}${blankHTML("", x.sentence.cue)}${esc(x.sentence.after)}</p>`;

  let body;
  if (x.type === "build") {
    const placed = x.placed.map((k, i) =>
      `<button class="wt" data-act="untile" data-i="${i}"${x.done ? ' aria-disabled="true"' : ""}>${esc(x.tiles[k])}</button>`).join("");
    const waiting = x.tiles.map((word, k) =>
      (x.placed.includes(k) ? "" : `<button class="wt" data-act="tile" data-k="${k}">${esc(word)}</button>`)).join("");
    body = `${sentence}<p class="clue"><b>Meaning</b>${esc(card.back)}</p>
      ${x.done && !x.placed.length ? "" : `<div class="wline${x.done ? (x.ok ? " ok" : " no") : ""}" aria-label="Your phrase">${placed}</div>`}
      ${x.done ? "" : `<div class="wtiles">${waiting}</div><p class="tap">Tap the words in order. Tap a placed word to send it back.</p>`}`;
  } else {
    const choices = x.choices.map((text, k) => {
      const mark = !x.done ? "" : text === x.answer ? " ok" : k === x.picked ? " no" : "";
      return `<button class="choice${mark}" data-act="pick" data-k="${k}"${x.done ? ' aria-disabled="true"' : ""}><span class="kn" aria-hidden="true">${k + 1}</span><span>${esc(text)}</span></button>`;
    }).join("");
    if (x.type === "meaning") {
      body = `<div class="front">${phraseHTML(card, "phrase")}${x.done ? "" : `<p class="tap">${clueLabel(card) === "Meaning" ? "What does it mean?" : `What is the ${esc(clueLabel(card).toLowerCase())}?`}</p>`}</div>`;
    } else if (x.type === "listen" && !x.done) {
      // Listening: the sentence is not shown until you answer.
      body = `<div class="front listen">${playHTML(plainSentence(x.sentence.text), "Listen to the sentence", " big")}
        <p class="tap">Listen to the sentence, then pick the phrase you heard.</p></div>`;
    } else {
      body = `${sentence}${x.done ? "" : '<p class="tap">Pick the phrase that fills the gap.</p>'}`;
    }
    body += `<div class="choices${x.type === "meaning" ? " long" : ""}">${choices}</div>`;
  }

  // Once answered: right or not, then the whole card (the other example, if one was used above).
  let answer = "";
  if (x.done) {
    const said = x.ok ? `${ICON.check} Right` : x.picked === -1 ? "Here it is" : "Not quite";
    const examples = examplesOf(card).filter((ex) => ex !== x.sentence?.text);
    answer = `
  <div class="ans">
    <p class="verdict${x.ok ? "" : " no"}">${said}</p>
    ${x.type === "meaning" ? "" : `${phraseHTML(card, "phrase")}<p class="meaning">${esc(card.back)}</p>`}
    ${picHTML(card)}
    <div class="ex">${examples.map(sentenceHTML).join("")}</div>
  </div>`;
  }
  const button = x.done
    ? '<button class="got" data-act="ex-next">Next</button>'
    : '<button class="sec" data-act="ex-show">Show me</button>';
  return `<div class="flash exq">${head}${body}${answer}</div><div class="judge one">${button}</div>`;
}

function exerciseDone(ok, picked) {
  const x = state.round?.ex;
  if (!x || x.done) return;
  x.done = true;
  x.ok = ok;
  x.picked = picked;
  // A little buzz on phones that support it (allowed only after you have tapped the page).
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ok ? 12 : [20, 40, 20]);
  renderStage();
  if (state.settings.autoplay) sayExercise(currentCard());
}

function pickChoice(k) {
  const x = state.round?.ex;
  if (!x || x.done || !x.choices || x.choices[k] === undefined) return;
  exerciseDone(x.choices[k] === x.answer, k);
}

// Build the phrase: tap a word to place it; when all are placed, check the order.
function placeTile(k) {
  const x = state.round?.ex;
  if (!x || x.done || !x.tiles || x.placed.includes(k)) return;
  x.placed.push(k);
  if (x.placed.length === x.tiles.length) exerciseDone(x.placed.map((i) => x.tiles[i]).join(" ") === x.answer, 0);
  else renderStage();
}

function unplaceTile(i) {
  const x = state.round?.ex;
  if (!x || x.done) return;
  x.placed.splice(i, 1);
  renderStage();
}

// On to the next exercise. One you got wrong comes back once, a few cards later.
function nextExercise() {
  const r = state.round;
  if (!r?.ex?.done) return;
  const id = r.queue[r.pos];
  if (!r.tricky.has(id)) {
    if (r.ex.ok) r.got++;
    else {
      r.tricky.add(id);
      putBack(r, id);
    }
  }
  r.answered++;
  nextCard();
}

function endHTML() {
  const r = state.round;
  const box = (icon, title, text, buttons, sync) => `
<div class="endbox">
  ${icon ? `<p class="ebig" aria-hidden="true">${icon}</p>` : ""}
  <p class="et">${title}</p>
  <p>${text}</p>
  ${sync ? `<p class="syncst${r.syncError ? " err" : ""}" id="round-sync">${esc(r.syncText)}</p>` : ""}
  ${buttons ? `<div class="endb">${buttons}</div>` : ""}
</div>`;

  if (r.kind === "review") {
    const cards = pageCards();
    const { unseen } = reviewPlan(cards);
    const more = unseen.length
      ? `<button class="got" data-act="more-new">Learn ${plural(Math.min(unseen.length, state.settings.newLimit || 10), "more new card")}</button>` : "";
    const practise = '<button class="sec" data-act="study" data-study="practise">Practise freely</button>' +
      '<button class="sec" data-act="study" data-study="exercises">Do some exercises</button>';
    const next = upcoming(cards);
    if (!r.answered) {
      const notStarted = unseen.length ? ` ${plural(unseen.length, "phrase")} you haven't started yet.` : "";
      return box("🍵", "Nothing to review", `${next || "You have no cards waiting."}${notStarted}`, more + practise, false);
    }
    const score = percent(r.answered - r.misses, r.answered);
    const days = streak();
    const streakText = days > 1 ? `🔥 ${days}-day streak!` : "Day 1 of your streak: come back tomorrow.";
    return box("🎉", "Done for now", `You answered ${plural(r.answered, "card")} and remembered ${score}%. ${streakText} ${next}`, more + practise, true);
  }

  if (r.kind === "exercises") {
    if (!r.total) {
      return box("", "No exercises here", "“Build the phrase” needs phrases of three words or more. Pick another exercise or topic.", "", false);
    }
    const t = r.tricky.size;
    return box(t ? "💪" : "🎉", "Round complete",
      `${r.got} of ${r.total} right the first time.${t ? ` ${t === 1 ? "One" : t} came back for another try.` : ""}`,
      '<button class="got" data-act="reshuffle">New round</button><button class="sec" data-act="study" data-study="review">Back to review</button>',
      false);
  }

  if (!r.total) {
    return box("", "No cards here", "Every phrase here is marked as learned. Turn off “Skip learned” or pick another topic.", "", false);
  }
  const t = r.tricky.size;
  return box(t ? "💪" : "🎉", "Round complete",
    `You went through all ${plural(r.total, "card")}. ${t ? `${plural(t, "card")} needed another try.` : "You got every card on the first try."}`,
    `${t ? `<button class="got" data-act="tricky">Go over the ${t} tricky one${t === 1 ? "" : "s"}</button>` : ""}<button class="sec" data-act="reshuffle">New round</button>`,
    false);
}

function reveal() {
  const r = state.round;
  if (!r || r.rev || !currentCard()) return;
  const input = $("#answer-input");
  if (input) r.typed = input.value;
  r.rev = true;
  renderStage();
  if (state.settings.autoplay) sayAnswer(currentCard());
}

function giveHint() {
  const r = state.round;
  if (!r || r.rev) return;
  r.hint = true;
  renderStage();
}

function showClue() {
  const r = state.round;
  if (!r || r.rev) return;
  r.clue = true;
  renderStage();
}

// A card you missed goes back into the round a few cards later.
function putBack(r, id) {
  const left = r.queue.length - r.pos - 1;
  r.queue.splice(r.pos + 1 + Math.min(AGAIN_GAP, left), 0, id);
}

// Review: rate how well you knew it.
function grade(rating) {
  const r = state.round;
  if (!r || !r.rev || r.kind !== "review") return;
  const card = currentCard();
  const today = todayStr();
  const before = state.progress.cards[card.id];

  state.progress.cards[card.id] = schedule(before, rating, today);
  state.progress.days[today] = (state.progress.days[today] || 0) + 1;
  if (rating === "again") {
    r.misses++;
    r.tricky.add(card.id);
    putBack(r, card.id);
  } else if (!r.tricky.has(card.id) && !isLearned(card.id)) {
    setLearned(card.id, true);
  }
  saveProgress();

  r.answered++;
  if (!before) r.newCards++;
  state.changes++;
  if (state.changes >= SYNC_EVERY) syncNow();
  nextCard();
}

// Practise: just "Again" or "Got it". The review schedule is not touched.
function practiseAnswer(ok) {
  const r = state.round;
  if (!r || !r.rev || r.kind !== "practise") return;
  const card = currentCard();
  if (ok) {
    r.got++;
    if (!r.tricky.has(card.id) && !isLearned(card.id)) setLearned(card.id, true);
  } else {
    r.tricky.add(card.id);
    putBack(r, card.id);
  }
  r.answered++;
  nextCard();
}

function nextCard() {
  const r = state.round;
  stopSpeech();
  r.pos++;
  const finished = r.pos >= r.queue.length;
  if (!finished) startCard();
  renderStage();
  refreshCounts();
  if (finished) finishRound();
}

// The round is over: save it to GitHub, and say so under the summary.
async function finishRound() {
  const r = state.round;
  const show = (text, error = false) => {
    r.syncText = text;
    r.syncError = error;
    const line = $("#round-sync");
    if (line && state.round === r) {
      line.textContent = text;
      line.classList.toggle("err", error);
    }
  };
  if (!state.changes) return;
  if (!githubConfig()) {
    show("Progress saved on this device. Set up GitHub in Settings to sync with your other devices.");
    return;
  }
  show("Saving to GitHub…");
  const ok = await syncNow();
  show(ok ? "Progress saved to GitHub ✓" : `Saved on this device, but GitHub sync failed: ${state.lastSyncError}`, !ok);
}

// Keep "15 to review" and the Review button's number current during a round.
function refreshCounts() {
  const count = $("#count");
  if (count) count.innerHTML = countHTML();
  const buttons = $("#study-buttons");
  if (buttons) buttons.innerHTML = studyButtonsHTML();
}

// ---------- Settings ----------

function settingsHTML() {
  return `
<header class="hero slim">
  <div class="wrap narrow">
    ${topHTML('<a class="back" href="#/" data-act="back">← Back</a>')}
    <h1 class="ht">Settings</h1>
  </div>
</header>
<main class="wrap set">
  <form data-form="settings">
    <section>
      <h2>Study</h2>
      <label class="field short"><span>New cards per day</span>
        <input id="set-new-limit" type="number" min="0" max="100" inputmode="numeric"></label>
      <p class="fine">New phrases added to Review each day, across all decks. Phrases you marked as learned in the word list come first.</p>
    </section>
    <section>
      <h2>Voice</h2>
      <p class="fine">The 🔊 buttons, Play all and Auto-play read phrases and sentences aloud with this device's own voices.
        Each device has different ones, so pick one on each.</p>
      <div class="vrow" id="voice-row">
        <label class="field"><span>Voice</span><select id="set-voice"></select></label>
        <button class="vt plain" type="button" data-act="test-voice">${ICON.play} Listen</button>
      </div>
      <p class="fine" id="voice-note"></p>
    </section>
    <section>
      <h2>GitHub sync</h2>
      <p class="fine">Your progress is saved to <code>data/progress.json</code> in your GitHub repository,
        so your phone and laptop stay in step. The token is stored only in this browser.</p>
      <div class="fields">
        <label class="field"><span>GitHub username (owner)</span>
          <input id="set-owner" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        <label class="field"><span>Repository name</span>
          <input id="set-repo" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        <label class="field"><span>Branch</span>
          <input id="set-branch" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="main"></label>
        <label class="field"><span>Personal access token</span>
          <input id="set-token" type="password" autocomplete="off" spellcheck="false"></label>
      </div>
      <details class="help">
        <summary>How do I get a token?</summary>
        <ol>
          <li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub → new fine-grained token</a>.</li>
          <li>Repository access: <b>Only select repositories</b>, and pick this app's repository.</li>
          <li>Permissions: <b>Contents</b> → <b>Read and write</b>.</li>
          <li>Generate the token, copy it and paste it above.</li>
        </ol>
      </details>
    </section>
    <div class="savebar"><button class="got" type="submit">Save and sync</button></div>
    <p id="settings-msg" class="msg" role="status"></p>
    <button id="forget-token" class="linkb" type="button" data-act="forget-token">Remove the token from this device</button>
  </form>
</main>`;
}

function fillSettings() {
  const saved = loadLocal(STORE.github, {}) || {};
  const guess = guessRepo();
  $("#set-new-limit").value = state.settings.newLimit;
  $("#set-owner").value = saved.owner || guess.owner;
  $("#set-repo").value = saved.repo || guess.repo;
  $("#set-branch").value = saved.branch || "main";
  $("#set-token").placeholder = saved.token ? "Saved on this device (leave empty to keep it)" : "Paste your token here";
  $("#forget-token").hidden = !saved.token;
  fillVoices();
}

// The voice list: "Automatic", then this device's English voices grouped by accent.
function fillVoices() {
  const select = $("#set-voice");
  if (!select) return;
  const note = $("#voice-note");
  $("#voice-row").hidden = !canSpeak();
  if (!speech.ok) {
    note.textContent = "This browser can't read aloud. Try Chrome, Edge or Safari.";
    return;
  }
  if (!canSpeak()) {
    note.textContent = "No English voice found on this device. Add one in your device's speech or text-to-speech settings, then reload the page.";
    return;
  }
  const groups = {};
  for (const v of speech.voices) (groups[accentOf(v)] ||= []).push(v);
  const auto = speech.voices[0] ? `Automatic (${speech.voices[0].name})` : "Automatic";
  select.innerHTML = `<option value="">${esc(auto)}</option>` + Object.entries(groups).map(([accent, voices]) =>
    `<optgroup label="${esc(accent)}">${voices.map((v) => `<option value="${esc(v.voiceURI)}">${esc(v.name)}</option>`).join("")}</optgroup>`).join("");
  select.value = speech.voices.some((v) => v.voiceURI === state.settings.voice) ? state.settings.voice : "";
  note.textContent = groups.British
    ? "British voices come first: most IELTS recordings use British English."
    : "There is no British English voice on this device. You can add one in your device's speech settings.";
}

async function saveSettingsForm() {
  const limit = parseInt($("#set-new-limit").value, 10);
  state.settings.newLimit = Number.isFinite(limit) ? Math.min(100, Math.max(0, limit)) : DEFAULT_NEW_PER_DAY;
  saveSettings();

  const saved = loadLocal(STORE.github, {}) || {};
  saveLocal(STORE.github, {
    owner: $("#set-owner").value.trim(),
    repo: $("#set-repo").value.trim(),
    branch: $("#set-branch").value.trim() || "main",
    token: $("#set-token").value.trim() || saved.token || "",
  });
  $("#set-token").value = "";
  $("#forget-token").hidden = !githubConfig();

  const msg = $("#settings-msg");
  if (!githubConfig()) {
    msg.textContent = "Saved. Fill in username, repository and token to sync with GitHub.";
    setSyncStatus("local", "This device only", "Set up GitHub in Settings to sync between devices");
    return;
  }
  msg.textContent = "Saved. Syncing with GitHub…";
  const ok = await syncNow();
  if (state.page.name === "settings") {
    msg.textContent = ok ? "Saved and synced with GitHub. ✓" : `Saved, but sync failed: ${state.lastSyncError}`;
  }
}

function forgetToken() {
  const saved = loadLocal(STORE.github, {}) || {};
  saveLocal(STORE.github, { ...saved, token: "" });
  $("#forget-token").hidden = true;
  $("#set-token").placeholder = "Paste your token here";
  $("#settings-msg").textContent = "Token removed from this device. Progress is still saved here.";
  setSyncStatus("local", "This device only", "Set up GitHub in Settings to sync between devices");
}

function missingHTML() {
  return `
<header class="hero slim"><div class="wrap">${topHTML('<a class="back" href="#/">← All decks</a>')}<h1 class="ht">Deck not found</h1></div></header>
<main class="wrap"><p class="lead">This deck isn't here. Check its id in <code>vocab/decks.json</code>.</p></main>`;
}


// =====================================================================
// Taps, typing and keys
// =====================================================================

function onClick(event) {
  const el = event.target.closest("[data-act]");
  if (!el || !app.contains(el)) return;
  const s = state.settings;

  switch (el.dataset.act) {
    case "back":
      if (state.movedInApp) { event.preventDefault(); history.back(); }
      break;
    case "view":
      location.hash = el.dataset.view === "cards" ? `${pageBase()}/cards` : pageBase();
      break;
    case "filter":
      setFilter(el.dataset.key);
      break;
    case "toggle":
      s[el.dataset.opt] = !s[el.dataset.opt];
      saveSettings();
      if (el.dataset.opt === "skipLearned") state.round = null;
      rerender();
      break;
    case "peek":            // a word card: with meanings hidden, tap to show it
      el.classList.toggle("open");
      break;
    case "mark":
      setLearned(el.dataset.id, !isLearned(el.dataset.id));
      syncSoon();
      rerender();
      break;
    case "go-review":       // "15 to review" under the chips
      s.study = "review";
      saveSettings();
      if (state.page.view === "cards") {
        event.preventDefault();
        state.round = null;
        rerender();
      }
      break;
    case "study":           // Review / Practise
      s.study = el.dataset.study;
      saveSettings();
      state.round = null;
      rerender();
      break;
    case "mode":            // card front: Fill the blank / Meaning / Mixed
      s.mode = el.dataset.mode;
      saveSettings();
      if (state.round && !state.round.rev && currentCard()) startCard();
      rerender();
      break;
    case "flip":
      reveal();
      break;
    case "hint":
      giveHint();
      break;
    case "clue":
      showClue();
      break;
    case "grade":
      grade(el.dataset.rating);
      break;
    case "exercise":        // which exercise: Mixed or one type
      s.exercise = el.dataset.type;
      saveSettings();
      state.round = null;
      rerender();
      break;
    case "pick":
      pickChoice(Number(el.dataset.k));
      break;
    case "tile":
      placeTile(Number(el.dataset.k));
      break;
    case "untile":
      unplaceTile(Number(el.dataset.i));
      break;
    case "ex-show":
      exerciseDone(false, -1);
      break;
    case "ex-next":
      nextExercise();
      break;
    case "practise":
      practiseAnswer(el.dataset.ok === "1");
      break;
    case "more-new":
      state.extraNew += s.newLimit || 10;
      state.round = null;
      rerender();
      break;
    case "reshuffle":
      state.round = null;
      rerender();
      break;
    case "tricky":
      buildRound([...state.round.tricky]);
      rerender();
      break;
    case "say":             // a play button: read its text (tap again to stop)
      if (el.classList.contains("on")) stopSpeech();
      else {
        stopSpeech();
        say([el.dataset.text], el);
      }
      break;
    case "play-all":
      if (speech.playAll) stopSpeech();
      else startPlayAll();
      break;
    case "test-voice":
      say([SAMPLE_SENTENCE], el);
      break;
    case "sync":
      syncNow();
      break;
    case "forget-token":
      forgetToken();
      break;
  }
}

function onInput(event) {
  const target = event.target;
  if (target.dataset.input === "search") {
    state.search = target.value;
    $("#sections").innerHTML = sectionsHTML();
  } else if (target.id === "set-voice") {
    state.settings.voice = target.value;
    saveSettings();
    say([SAMPLE_SENTENCE], $('[data-act="test-voice"]'));
  } else if (target.id === "answer-input" && state.round) {
    state.round.typed = target.value;
  }
}

function onSubmit(event) {
  event.preventDefault();
  const form = event.target.dataset.form;
  if (form === "answer") reveal();
  else if (form === "settings") saveSettingsForm();
}

// Keys while a flashcard is on screen.
function onKey(event) {
  const r = state.round;
  if (!r || !$("#stage") || !currentCard() || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest?.("input, textarea, select")) return;   // typing: Enter in the answer box submits it
  const key = event.key;
  const enter = key === "Enter" || key === " ";
  if (enter && event.target.closest?.("button, a")) return;         // a focused button handles Enter itself

  if (key === "p" || key === "P") {                                 // play the sentence or phrase on the card
    const play = $("#stage .play");
    if (play) { event.preventDefault(); play.click(); }
    return;
  }
  if (r.kind === "exercises") {
    if (!r.ex.done && /^[1-4]$/.test(key)) { event.preventDefault(); pickChoice(Number(key) - 1); }
    else if (r.ex.done && enter) { event.preventDefault(); nextExercise(); }
    return;
  }
  if (!r.rev) {
    if (enter) { event.preventDefault(); reveal(); }
    return;
  }
  if (r.kind === "review") {
    const rating = { 1: "again", 2: "hard", 3: "good", 4: "easy" }[key] || (enter ? "good" : "");
    if (rating) { event.preventDefault(); grade(rating); }
  } else if (key === "1" || key === "ArrowLeft") {
    event.preventDefault();
    practiseAnswer(false);
  } else if (key === "2" || key === "ArrowRight" || enter) {
    event.preventDefault();
    practiseAnswer(true);
  }
}

function bindEvents() {
  app.addEventListener("click", onClick);
  app.addEventListener("input", onInput);
  app.addEventListener("submit", onSubmit);
  document.addEventListener("keydown", onKey);
  // A photo that can't load (e.g. offline) is hidden with its credit, instead of a broken picture.
  app.addEventListener("error", (event) => {
    if (event.target.tagName === "IMG") event.target.closest(".pic")?.classList.add("broken");
  }, true);
  window.addEventListener("hashchange", () => {
    state.movedInApp = true;
    route();
  });

  // Save to GitHub when you leave the app; fetch the latest when you come back.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      if (state.changes > 0) syncNow();
    } else if (Date.now() - state.lastSyncAt > 60 * 1000) {
      syncNow();
    }
  });
}


// =====================================================================
// Start-up
// =====================================================================

async function fetchJson(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${url} (${res.status})`);
  return res.json();
}

async function loadDecks() {
  const list = await fetchJson("vocab/decks.json");
  state.decks = await Promise.all(list.map(async (deck) => ({
    id: deck.id,
    name: deck.name,
    about: deck.about || "",
    unit: deck.unit || "phrase",    // what a card is called in counts: "304 phrases", "144 patterns"
    clue: deck.clue || "Meaning",   // what the back of a card is called: "Meaning", "Rule"
    topics: await Promise.all(deck.topics.map(async (topic) => ({
      name: topic,
      cards: (await fetchJson(`vocab/${deck.id}/${topic}.json`)).map((card) => ({ ...card, deck: deck.id })),
    }))),
  })));
  state.cardsById = {};
  for (const card of allCards()) {
    if (state.cardsById[card.id]) console.warn(`Two cards share the id ${card.id}; give one a new id.`);
    state.cardsById[card.id] = card;
  }
}

async function init() {
  state.settings = loadSettings();
  saveSettings();
  state.progress = fullProgress(loadLocal(STORE.progress, null));
  bindEvents();

  try {
    await loadDecks();
  } catch (err) {
    app.innerHTML = `<main class="wrap"><p class="lead error">Could not load the cards: ${esc(err.message)}.
      If you opened index.html straight from your disk, run it through a web server instead (see README).</p></main>`;
    return;
  }

  route();
  syncNow();   // pull the latest progress from GitHub (does nothing if not set up)
}

init();
