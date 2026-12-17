"use strict";

/*
  IELTS Flash: a small spaced-repetition flashcard app.
  Plain JavaScript, no build step, no libraries.

  - vocab/decks.json lists the decks. Each deck has an id, a name and a list of
    topics; the cards for a topic are in vocab/<deck id>/<topic>.json.
  - Two tabs: "Word list" to read through the phrases with their examples,
    and "Flashcards" to review them with spaced repetition.
  - Progress is saved in this browser after every answer, and synced to
    data/progress.json in your GitHub repository (see Settings in the app).
*/

// ---------- Things you might want to change ----------
const DEFAULT_NEW_PER_DAY = 15;   // new cards per day (also editable in Settings)
const AGAIN_GAP = 3;              // a card you miss comes back after this many other cards
const SYNC_EVERY = 20;            // during a long session, sync after this many answers
const PROGRESS_PATH = "data/progress.json";

// Emoji shown next to each topic. A topic not listed here gets the book.
const TOPIC_ICONS = {
  environment: "🌿", education: "🎓", technology: "💻", health: "🩺",
  work: "💼", cities: "🏙️", crime: "⚖️", government: "🏛️",
  media: "📺", travel: "✈️", globalisation: "🌍", family: "👪",
  science: "🔬", food: "🌾", culture: "🎭",
};
const DEFAULT_TOPIC_ICON = "📘";

// Card styles: their short names, and the line under the buttons on the home screen.
const MODE_NAMES = { cloze: "Fill the blank", meaning: "Meaning", mixed: "Mixed" };
const MODE_HELP = {
  cloze: "Read an example sentence and recall the missing phrase.",
  meaning: "See the phrase and recall what it means.",
  mixed: "A mix of both, picked at random for each card.",
};

const STORE = {
  progress: "ieltsflash.progress",
  settings: "ieltsflash.settings",
  github: "ieltsflash.github",
};

const state = {
  screen: "home",
  decks: [],            // [{ id, name, topics: [{ key: "deck-id/topic", name, cards: [...] }] }]
  cardsById: {},        // card: { id, front, back, examples: [two sentences], topic }
  progress: null,       // { version, cards: { [id]: record }, days: { "YYYY-MM-DD": answers } }
  settings: null,       // { mode: "cloze" | "meaning" | "mixed", newLimit, offTopics: [topic keys turned off],
                        //   tab: "home" | "words", wordTopic: topic key or "all", hideMeanings }
  session: null,
  answersSinceSync: 0,
  lastSyncAt: 0,
  lastSyncError: "",
};

const $ = (id) => document.getElementById(id);


// =====================================================================
// Dates (local calendar days, as "YYYY-MM-DD" strings)
// =====================================================================

function todayStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return todayStr(new Date(y, m - 1, d + n));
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

function emptyProgress() {
  return { version: 1, cards: {}, days: {} };
}

function saveProgress() {
  saveLocal(STORE.progress, state.progress);
}

function saveSettings() {
  saveLocal(STORE.settings, state.settings);
}


// =====================================================================
// Spaced repetition (a simple SM-2 variant)
//
// Each card you have seen has a record:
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
// Choosing cards
// =====================================================================

function allTopics() {
  return state.decks.flatMap((deck) => deck.topics);
}

// The keys ("deck-id/topic") of the topics ticked on the home screen.
// Settings remember the unticked ones, so a deck you add later starts ticked.
function selectedTopics() {
  const off = state.settings.offTopics;
  return allTopics().map((t) => t.key).filter((key) => !off.includes(key));
}

function newCardsStartedToday() {
  const today = todayStr();
  return Object.values(state.progress.cards).filter((r) => r.firstSeen === today).length;
}

function newCardsLeftToday() {
  return Math.max(0, state.settings.newLimit - newCardsStartedToday());
}

function buildQueue() {
  const today = todayStr();
  const chosen = selectedTopics();
  const topics = allTopics().filter((t) => chosen.includes(t.key));

  // Reviews: every seen card that is due today or earlier, in random order.
  const reviews = [];
  for (const topic of topics) {
    for (const card of topic.cards) {
      const rec = state.progress.cards[card.id];
      if (rec && rec.due <= today) reviews.push(card.id);
    }
  }
  shuffle(reviews);

  // New cards: in file order, taking one from each topic in turn.
  const pools = topics.map((t) => t.cards.filter((c) => !state.progress.cards[c.id]));
  const fresh = [];
  const limit = newCardsLeftToday();
  while (fresh.length < limit && pools.some((p) => p.length)) {
    for (const pool of pools) {
      if (pool.length && fresh.length < limit) fresh.push(pool.shift().id);
    }
  }

  // Mix new cards in among the reviews.
  const queue = [];
  let r = 0, n = 0;
  while (r < reviews.length || n < fresh.length) {
    const pickNew = n < fresh.length &&
      (r >= reviews.length || Math.random() < (fresh.length - n) / (fresh.length - n + reviews.length - r));
    queue.push(pickNew ? fresh[n++] : reviews[r++]);
  }
  return queue;
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}


// =====================================================================
// Cloze helpers: "Rising sea levels {{pose a serious threat to}} cities."
// =====================================================================

function parseCloze(example) {
  const match = example.match(/^(.*?)\{\{(.+?)\}\}(.*)$/);
  if (!match) return { before: example, answer: "", after: "" };
  return { before: match[1], answer: match[2], after: match[3] };
}

// Each card has two example sentences (older cards had one, in "example").
function examplesOf(card) {
  return card.examples || [card.example];
}

// A sentence with the phrase highlighted instead of blanked out.
function markedSentence(example, className) {
  const { before, answer, after } = parseCloze(example);
  return el("p", { class: className }, before, el("mark", {}, answer), after);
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


// =====================================================================
// GitHub sync
//
// The progress file lives at data/progress.json in your repository.
// Syncing = download it, merge it with this device's progress (for each
// card, the most recent answer wins), and upload the result if anything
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
  const out = emptyProgress();
  for (const src of [a, b]) {
    if (!src) continue;
    for (const [id, rec] of Object.entries(src.cards || {})) {
      const current = out.cards[id];
      if (!current || (rec.reviewedAt || "") > (current.reviewedAt || "")) out.cards[id] = rec;
    }
    for (const [day, count] of Object.entries(src.days || {})) {
      out.days[day] = Math.max(out.days[day] || 0, count);
    }
  }
  return out;
}

// One card per line, sorted, so the file and its history are easy to read on GitHub.
function progressToText(progress, updatedAt) {
  const cardLines = Object.keys(progress.cards).sort().map((id) => {
    const r = progress.cards[id];
    const tidy = {
      due: r.due, interval: r.interval, ease: r.ease, reps: r.reps,
      lapses: r.lapses, firstSeen: r.firstSeen, reviewedAt: r.reviewedAt,
    };
    return `    ${JSON.stringify(id)}: ${JSON.stringify(tidy)}`;
  });
  const dayLines = Object.keys(progress.days).sort()
    .map((day) => `    ${JSON.stringify(day)}: ${progress.days[day]}`);
  return [
    "{",
    '  "version": 1,',
    `  "updatedAt": ${JSON.stringify(updatedAt)},`,
    '  "cards": {',
    cardLines.join(",\n"),
    "  },",
    '  "days": {',
    dayLines.join(",\n"),
    "  }",
    "}",
    "",
  ].join("\n");
}

function sameProgress(a, b) {
  if (!a || !b) return false;
  return progressToText(a, "") === progressToText(b, "");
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

function syncNow() {
  if (!syncPromise) syncPromise = runSync().finally(() => { syncPromise = null; });
  return syncPromise;
}

async function runSync() {
  const cfg = githubConfig();
  if (!cfg) {
    setSyncStatus("local", "On this device only", "Set up GitHub in Settings to sync between devices");
    return false;
  }
  setSyncStatus("busy", "Syncing…");
  const answersCounted = state.answersSinceSync;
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
    state.answersSinceSync = Math.max(0, state.answersSinceSync - answersCounted);
    state.lastSyncAt = Date.now();
    state.lastSyncError = "";
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    setSyncStatus("ok", `Synced ${time}`, `Saved to ${cfg.owner}/${cfg.repo} (${cfg.branch})`);
    if (state.screen === "home") renderHome();
    return true;
  } catch (err) {
    state.lastSyncError = err instanceof TypeError ? "no internet connection" : err.message;
    setSyncStatus("error", "Sync failed", state.lastSyncError);
    return false;
  }
}

function setSyncStatus(kind, text, detail) {
  const el = $("sync-status");
  el.dataset.state = kind;
  el.textContent = text;
  el.title = detail ? `${detail}\n(click to sync now)` : "Click to sync now";
}


// =====================================================================
// Screens
// =====================================================================

function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

function show(screen) {
  state.screen = screen;
  document.body.dataset.screen = screen;
  for (const section of document.querySelectorAll(".screen")) {
    section.hidden = section.id !== `screen-${screen}`;
  }
  for (const button of document.querySelectorAll(".tabbar button")) {
    button.classList.toggle("active", button.dataset.tab === screen);
  }
  window.scrollTo(0, 0);
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function titleCase(name) {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function topicIcon(name) {
  return TOPIC_ICONS[name] || DEFAULT_TOPIC_ICON;
}

// A thin bar filled to done/total.
function progressBar(done, total) {
  const fill = el("i");
  fill.style.width = `${total ? Math.round((100 * done) / total) : 0}%`;
  return el("span", { class: "bar" }, fill);
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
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

// ---------- Home ----------

function renderHome() {
  const today = todayStr();
  const chosen = selectedTopics();
  let due = 0, unseen = 0, seen = 0, total = 0;

  const list = $("deck-list");
  list.replaceChildren();
  for (const deck of state.decks) {
    const topicBoxes = [];
    let deckSeen = 0, deckTotal = 0, deckTicked = 0;

    for (const topic of deck.topics) {
      const on = chosen.includes(topic.key);
      let topicSeen = 0;
      for (const card of topic.cards) {
        const rec = state.progress.cards[card.id];
        if (rec) topicSeen++;
        if (on && rec && rec.due <= today) due++;
        if (on && !rec) unseen++;
      }
      deckSeen += topicSeen;
      deckTotal += topic.cards.length;
      if (on) deckTicked++;

      // A topic is a pill you tap to turn on or off (a hidden checkbox inside a label).
      const box = el("input", { type: "checkbox" });
      box.checked = on;
      box.addEventListener("change", () => setTopics([topic.key], box.checked));
      topicBoxes.push(el("label", { class: "topic", title: `${topicSeen} of ${topic.cards.length} studied` },
        box, `${topicIcon(topic.name)} ${titleCase(topic.name)}`));
    }
    seen += deckSeen;
    total += deckTotal;

    // One button turns all of a deck's topics on, or all off when they are all on already.
    const allOn = deckTicked === deck.topics.length;
    const allButton = el("button", { type: "button", class: "link" }, allOn ? "Clear all" : "Select all");
    allButton.addEventListener("click", () => setTopics(deck.topics.map((t) => t.key), !allOn));
    list.append(el("div", { class: "deck" },
      el("div", { class: "deck-head" }, el("span", {}, deck.name), allButton),
      el("div", { class: "deck-progress" }, progressBar(deckSeen, deckTotal), el("small", {}, `${deckSeen} / ${deckTotal} studied`)),
      el("div", { class: "topics" }, ...topicBoxes)));
  }

  const newToday = Math.min(newCardsLeftToday(), unseen);
  $("greeting").textContent = `${greeting()} 👋`;
  $("stat-seen").textContent = seen;
  $("stat-total").textContent = total;
  $("stat-streak").textContent = streak();

  const count = due + newToday;
  $("start-btn").disabled = count === 0;
  $("start-btn").hidden = count === 0;
  if (chosen.length === 0) {
    $("hero-title").textContent = "Pick a topic to start";
    $("start-note").textContent = "Open “What to study” below and tap a topic.";
    $("options").open = true;
  } else if (count === 0) {
    $("hero-title").textContent = "All done for today 🎉";
    $("start-note").textContent = "Come back tomorrow for your next reviews.";
  } else {
    const minutes = Math.max(1, Math.round((due * 8 + newToday * 20) / 60));
    $("hero-title").textContent = `${plural(count, "card")} for today`;
    const parts = [];
    if (due) parts.push(plural(due, "review"));
    if (newToday) parts.push(`${newToday} new`);
    parts.push(`about ${plural(minutes, "minute")}`);
    $("start-note").textContent = parts.join(" · ");
  }

  // "What to study": the card style buttons, and a one-line summary shown while it is folded.
  for (const radio of document.querySelectorAll('input[name="mode"]')) {
    radio.checked = radio.value === state.settings.mode;
  }
  $("mode-help").textContent = MODE_HELP[state.settings.mode];
  const allCount = allTopics().length;
  const topicText = chosen.length === allCount ? `all ${allCount} topics` : `${chosen.length} of ${allCount} topics`;
  $("options-summary").textContent = `${MODE_NAMES[state.settings.mode]} · ${topicText}`;

  const hardest = Object.entries(state.progress.cards)
    .filter(([id, rec]) => rec.lapses > 0 && state.cardsById[id])
    .sort((a, b) => b[1].lapses - a[1].lapses)
    .slice(0, 5);
  $("hard-section").hidden = hardest.length === 0;
  $("hard-list").replaceChildren(...hardest.map(([id, rec]) =>
    el("li", {}, el("span", {}, state.cardsById[id].front), el("small", { class: "badge" }, `missed ${rec.lapses}×`))));
}

function setTopics(keys, on) {
  const off = new Set(state.settings.offTopics);
  for (const key of keys) {
    if (on) off.delete(key); else off.add(key);
  }
  state.settings.offTopics = [...off];
  saveSettings();
  renderHome();
}

function showHome() {
  renderHome();
  show("home");
}

// ---------- Word list ----------
// Read through the phrases of one topic (or all), with meanings and examples.
// "Hide meanings" shows only the phrases: tap one to check yourself.

// The topic menu: "All topics", then each deck's topics.
function buildTopicPicker() {
  $("word-topic").replaceChildren(
    el("option", { value: "all" }, "All topics"),
    ...state.decks.map((deck) => el("optgroup", { label: deck.name },
      ...deck.topics.map((t) => el("option", { value: t.key }, `${topicIcon(t.name)} ${titleCase(t.name)}`)))));
  const saved = state.settings.wordTopic;
  if (saved !== "all" && !allTopics().some((t) => t.key === saved)) {
    state.settings.wordTopic = allTopics()[0]?.key || "all";
  }
}

// New = not in your flashcards yet; Learning = next review within 3 weeks; Known = 3 weeks or more.
function cardStatus(id) {
  const rec = state.progress.cards[id];
  if (!rec) return "New";
  return rec.interval >= 21 ? "Known" : "Learning";
}

function renderWords() {
  const topicKey = state.settings.wordTopic;
  const query = normalise($("word-search").value);
  const cards = allTopics()
    .filter((t) => topicKey === "all" || t.key === topicKey)
    .flatMap((t) => t.cards)
    .filter((c) => !query || normalise(c.front).includes(query) || normalise(c.back).includes(query));

  $("word-topic").value = topicKey;
  $("word-hide").checked = state.settings.hideMeanings;
  $("word-list").classList.toggle("hide-meanings", state.settings.hideMeanings);

  // "38 phrases · 5 learning · 1 known"
  const counts = { Learning: 0, Known: 0 };
  for (const card of cards) counts[cardStatus(card.id)]++;
  const parts = [plural(cards.length, "phrase")];
  if (counts.Learning) parts.push(`${counts.Learning} learning`);
  if (counts.Known) parts.push(`${counts.Known} known`);
  $("word-count").textContent = parts.join(" · ");

  $("word-list").replaceChildren(...cards.map(wordItem));
  if (!cards.length) $("word-list").append(el("li", { class: "word-empty" }, "No phrases match your search."));
}

function wordItem(card) {
  const status = cardStatus(card.id);
  const item = el("li", { class: "word" },
    el("div", { class: "word-head" },
      el("span", { class: "word-phrase" }, card.front),
      el("span", { class: `status ${status.toLowerCase()}` }, status)),
    el("div", { class: "word-body" },
      el("p", { class: "word-meaning" }, card.back),
      ...examplesOf(card).map((ex) => markedSentence(ex, "word-example"))));
  item.addEventListener("click", () => item.classList.toggle("open"));
  return item;
}

function showWords() {
  renderWords();
  show("words");
}

// The tab bar: remember the last tab, so the app opens where you left off.
function openTab(tab) {
  state.settings.tab = tab;
  saveSettings();
  if (tab === "words") showWords(); else showHome();
}

// ---------- Study ----------

function startSession() {
  const queue = buildQueue();
  if (!queue.length) return;
  state.session = { queue, card: null, mode: null, example: 0, isNew: false, revealed: false, answered: 0, newCards: 0, misses: 0 };
  show("study");
  nextCard();
}

function nextCard() {
  const s = state.session;
  const id = s.queue.shift();
  if (!id) {
    finishSession();
    return;
  }
  s.card = state.cardsById[id];
  s.isNew = !state.progress.cards[id];
  s.mode = state.settings.mode === "mixed"
    ? (Math.random() < 0.5 ? "cloze" : "meaning")
    : state.settings.mode;
  // Which example sentence gets the blank: picked at random, so you see both over time.
  s.example = Math.floor(Math.random() * examplesOf(s.card).length);
  s.revealed = false;
  renderCard();
}

function renderCard() {
  const s = state.session;
  const card = s.card;
  const { before, after } = parseCloze(examplesOf(card)[s.example]);

  // The bar at the top fills as you go. Cards you miss come back, so the total can grow.
  const left = s.queue.length + 1;
  $("study-count").textContent = `${left} left`;
  $("study-bar").style.width = `${Math.round((100 * s.answered) / (s.answered + left))}%`;
  $("study-topic").textContent = `${topicIcon(card.topic)} ${titleCase(card.topic)}`;
  $("study-new").hidden = !s.isNew;

  const front = $("card-front");
  if (s.mode === "cloze") {
    front.replaceChildren(
      el("p", { class: "sentence" }, before, el("span", { class: "blank", id: "blank" }, "_____"), after),
      el("p", { class: "clue" }, el("b", {}, "Meaning"), card.back));
  } else {
    front.replaceChildren(
      el("p", { class: "phrase" }, card.front),
      el("p", { class: "prompt" }, "What does it mean?"));
  }

  // Replay the slide-in animation for each new card.
  const box = $("card");
  box.classList.remove("enter");
  void box.offsetWidth;
  box.classList.add("enter");

  const cloze = s.mode === "cloze";
  $("answer-form").hidden = !cloze;
  $("hint-btn").hidden = !cloze;
  $("answer-input").value = "";
  $("card-back").hidden = true;
  $("card-back").replaceChildren();
  $("show-btn").hidden = false;
  $("rate-buttons").hidden = true;

  // Put the cursor in the answer box on laptops (not on phones, where it would pop up the keyboard).
  if (cloze && matchMedia("(pointer: fine)").matches) $("answer-input").focus();
}

function showHint() {
  const s = state.session;
  if (!s || s.revealed) return;
  $("blank").textContent = letterHint(parseCloze(examplesOf(s.card)[s.example]).answer);
}

function reveal() {
  const s = state.session;
  if (!s || s.revealed) return;
  s.revealed = true;
  const card = s.card;
  const examples = examplesOf(card);
  const back = $("card-back");

  if (s.mode === "cloze") {
    // Fill the blank, show the dictionary form and whether the typed answer was right,
    // then the other example sentence.
    const { answer } = parseCloze(examples[s.example]);
    $("blank").replaceWith(el("mark", {}, answer));
    back.append(el("p", { class: "label" }, "Phrase"), el("p", { class: "answer-phrase" }, card.front));
    const typed = $("answer-input").value.trim();
    if (typed) {
      back.append(normalise(typed) === normalise(answer)
        ? el("p", { class: "check check-right" }, "✓ Correct")
        : el("p", { class: "check check-wrong" }, `✗ You typed: ${typed}`));
    }
    const others = examples.filter((_, i) => i !== s.example);
    if (others.length) {
      back.append(el("p", { class: "label" }, "Another example"), ...others.map((ex) => markedSentence(ex, "example")));
    }
  } else {
    document.querySelector("#card-front .prompt").remove();
    back.append(
      el("p", { class: "label" }, "Meaning"),
      el("p", { class: "meaning" }, card.back),
      el("p", { class: "label" }, "Examples"),
      ...examples.map((ex) => markedSentence(ex, "example")));
  }

  // Show when each button would schedule the card next.
  const today = todayStr();
  for (const button of document.querySelectorAll("#rate-buttons button")) {
    const next = schedule(state.progress.cards[card.id], button.dataset.rating, today);
    button.querySelector("small").textContent = formatInterval(next.interval);
  }

  $("answer-input").blur();
  $("answer-form").hidden = true;
  $("hint-btn").hidden = true;
  back.hidden = false;
  $("show-btn").hidden = true;
  $("rate-buttons").hidden = false;
}

function answer(rating) {
  const s = state.session;
  if (!s || !s.revealed) return;
  const today = todayStr();
  const id = s.card.id;

  state.progress.cards[id] = schedule(state.progress.cards[id], rating, today);
  state.progress.days[today] = (state.progress.days[today] || 0) + 1;
  saveProgress();

  s.answered++;
  if (s.isNew) s.newCards++;
  if (rating === "again") {
    s.misses++;
    s.queue.splice(Math.min(AGAIN_GAP, s.queue.length), 0, id);
  }

  state.answersSinceSync++;
  if (state.answersSinceSync >= SYNC_EVERY) syncNow();
  nextCard();
}

async function finishSession() {
  const s = state.session;
  state.session = null;
  if (!s || s.answered === 0) {
    showHome();
    return;
  }

  // "Remembered" = the share of answers that were not Again.
  const days = streak();
  $("done-answered").textContent = s.answered;
  $("done-new").textContent = s.newCards;
  $("done-score").textContent = `${Math.round((100 * (s.answered - s.misses)) / s.answered)}%`;
  $("done-summary").textContent = days > 1
    ? `🔥 ${days}-day streak. Keep it going!`
    : "Day 1 of your streak. Come back tomorrow to keep it going!";
  show("done");

  const status = $("done-sync");
  if (!githubConfig()) {
    status.textContent = "Progress saved on this device. Set up GitHub in Settings to sync with your other devices.";
    return;
  }
  status.textContent = "Saving to GitHub…";
  const ok = await syncNow();
  status.textContent = ok
    ? "Progress saved to GitHub."
    : `Saved on this device, but GitHub sync failed: ${state.lastSyncError}`;
}

// ---------- Settings ----------

function openSettings() {
  const saved = loadLocal(STORE.github, {}) || {};
  const guess = guessRepo();
  $("set-new-limit").value = state.settings.newLimit;
  $("set-owner").value = saved.owner || guess.owner;
  $("set-repo").value = saved.repo || guess.repo;
  $("set-branch").value = saved.branch || "main";
  $("set-token").value = "";
  $("set-token").placeholder = saved.token ? "Saved on this device (leave empty to keep it)" : "Paste your token here";
  $("forget-token").hidden = !saved.token;
  $("settings-msg").textContent = "";
  show("settings");
}

async function saveSettingsForm(event) {
  event.preventDefault();
  const limit = parseInt($("set-new-limit").value, 10);
  state.settings.newLimit = Number.isFinite(limit) ? Math.min(100, Math.max(0, limit)) : DEFAULT_NEW_PER_DAY;
  saveSettings();

  const saved = loadLocal(STORE.github, {}) || {};
  saveLocal(STORE.github, {
    owner: $("set-owner").value.trim(),
    repo: $("set-repo").value.trim(),
    branch: $("set-branch").value.trim() || "main",
    token: $("set-token").value.trim() || saved.token || "",
  });
  $("set-token").value = "";
  $("forget-token").hidden = !githubConfig();

  const msg = $("settings-msg");
  if (!githubConfig()) {
    msg.textContent = "Saved. Fill in username, repository and token to sync with GitHub.";
    setSyncStatus("local", "On this device only");
    return;
  }
  msg.textContent = "Saved. Syncing with GitHub…";
  const ok = await syncNow();
  msg.textContent = ok ? "Saved and synced with GitHub. ✓" : `Saved, but sync failed: ${state.lastSyncError}`;
}

function forgetToken() {
  const saved = loadLocal(STORE.github, {}) || {};
  saveLocal(STORE.github, { ...saved, token: "" });
  $("forget-token").hidden = true;
  $("set-token").placeholder = "Paste your token here";
  $("settings-msg").textContent = "Token removed from this device. Progress is still saved here.";
  setSyncStatus("local", "On this device only");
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
    topics: await Promise.all(deck.topics.map(async (topic) => ({
      key: `${deck.id}/${topic}`,
      name: topic,
      cards: await fetchJson(`vocab/${deck.id}/${topic}.json`),
    }))),
  })));
  state.cardsById = {};
  for (const topic of allTopics()) {
    for (const card of topic.cards) {
      if (state.cardsById[card.id]) console.warn(`Two cards share the id ${card.id}; give one a new id.`);
      state.cardsById[card.id] = card;
    }
  }
}

// Older versions saved the *ticked* topics by name ("environment").
// Turn that into the list of unticked topic keys used now.
function upgradeSettings() {
  const old = state.settings.topics;
  if (Array.isArray(old)) {
    state.settings.offTopics = allTopics().filter((t) => !old.includes(t.name)).map((t) => t.key);
  }
  if ("topics" in state.settings) {
    delete state.settings.topics;
    saveSettings();
  }
}

function bindEvents() {
  $("brand").addEventListener("click", () => (state.session ? finishSession() : openTab("home")));
  $("settings-btn").addEventListener("click", openSettings);
  $("sync-status").addEventListener("click", () => syncNow());
  $("start-btn").addEventListener("click", startSession);
  $("show-btn").addEventListener("click", reveal);
  $("hint-btn").addEventListener("click", showHint);
  $("end-btn").addEventListener("click", finishSession);
  $("done-home").addEventListener("click", () => openTab("home"));
  $("settings-form").addEventListener("submit", saveSettingsForm);
  $("settings-back").addEventListener("click", () => openTab(state.settings.tab));
  for (const button of document.querySelectorAll(".tabbar button")) {
    button.addEventListener("click", () => openTab(button.dataset.tab));
  }
  $("word-topic").addEventListener("change", () => {
    state.settings.wordTopic = $("word-topic").value;
    saveSettings();
    renderWords();
    window.scrollTo(0, 0);
  });
  $("word-search").addEventListener("input", renderWords);
  $("word-hide").addEventListener("change", () => {
    state.settings.hideMeanings = $("word-hide").checked;
    saveSettings();
    renderWords();
  });
  $("forget-token").addEventListener("click", forgetToken);
  $("answer-form").addEventListener("submit", (e) => { e.preventDefault(); reveal(); });

  for (const button of document.querySelectorAll("#rate-buttons button")) {
    button.addEventListener("click", () => answer(button.dataset.rating));
  }
  for (const radio of document.querySelectorAll('input[name="mode"]')) {
    radio.addEventListener("change", () => {
      state.settings.mode = radio.value;
      saveSettings();
      renderHome();
    });
  }

  // Keyboard shortcuts while studying.
  document.addEventListener("keydown", (e) => {
    const s = state.session;
    if (!s || state.screen !== "study" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.activeElement === $("answer-input")) return;   // typing an answer: Enter submits the form
    if (!s.revealed) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); reveal(); }
      return;
    }
    const ratings = { 1: "again", 2: "hard", 3: "good", 4: "easy" };
    if (ratings[e.key]) { e.preventDefault(); answer(ratings[e.key]); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); answer("good"); }
  });

  // Save to GitHub when you leave the app; fetch the latest when you come back.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      if (state.answersSinceSync > 0) syncNow();
    } else if (!state.session && Date.now() - state.lastSyncAt > 60 * 1000) {
      syncNow().then(() => { if (state.screen === "home") renderHome(); });
    }
  });
}

async function init() {
  state.settings = {
    mode: "cloze", newLimit: DEFAULT_NEW_PER_DAY, offTopics: [],
    tab: "home", wordTopic: "", hideMeanings: false,
    ...loadLocal(STORE.settings, {}),
  };
  state.progress = loadLocal(STORE.progress, null) || emptyProgress();
  bindEvents();

  try {
    await loadDecks();
  } catch (err) {
    const box = $("load-error");
    box.textContent = `Could not load the cards: ${err.message}. ` +
      "If you opened index.html straight from your disk, run it through a web server instead (see README).";
    box.hidden = false;
    $("start-btn").disabled = true;
    return;
  }

  upgradeSettings();
  buildTopicPicker();
  if (state.settings.tab === "words") showWords(); else showHome();
  syncNow();   // pull the latest progress from GitHub (does nothing if not set up)
}

init();
