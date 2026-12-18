# IELTS Flash

My own flashcard app for IELTS vocabulary and grammar. Each deck has two parts: a **word list** to study the cards
and their examples, and **flashcards** to review them with spaced repetition (15 new cards a day).
Two decks so far:

- *IELTS Topic Collocations*: 304 phrases across 8 topics, each with two example sentences and a photo.
- *IELTS Grammar*: 144 patterns across the 12 grammar topics (tenses, articles, countable nouns, agreement,
  conditionals, relative clauses, the passive, comparatives, hedging, linking, noun phrases, reporting).
  Each card is a pattern, its rule with the usual mistake, two IELTS-style sentences and a photo of one of them.

Works in the browser on laptop and phone.
Progress is saved to `data/progress.json` in this repository, so every device stays in step
and the commit history shows what I studied.

## Files

| Path | What it is |
|---|---|
| `index.html`, `style.css`, `app.js` | The app (plain HTML/CSS/JS, no build step) |
| `vocab/decks.json` | The list of decks the app loads: id, name, a short `about` line (optional) and the topics |
| `vocab/<deck>/<topic>.json` | The cards: `id`, `front` (phrase), `back` (meaning), `examples` (two sentences, each with `{{…}}` around the phrase), `topic`, and optionally `pic` and `credit` (a photo) |
| `vocab/grammar/<topic>.json` | The grammar deck's cards: same fields, with `front` the pattern and `back` the rule |
| `pics/<deck>/<card id>.jpg` | The cards' photos (720 × 450, about 50 KB each) |
| `data/progress.json` | My study progress, written by the app |
| `grammar/` | Longer grammar notes (coming next) |

A card looks like this:

```json
{
  "id": "env-002",
  "front": "pose a serious threat to",
  "back": "to be a big danger to something",
  "examples": [
    "Rising sea levels {{pose a serious threat to}} low-lying coastal cities.",
    "Invasive species {{pose a serious threat to}} native wildlife on many islands."
  ],
  "topic": "environment"
}
```

### Adding a deck

1. Make a folder `vocab/<deck-id>/` (e.g. `vocab/academic-words/`) with one JSON file per topic.
2. Add the deck to `vocab/decks.json`:
   ```json
   { "id": "academic-words", "name": "Academic Word List", "about": "The 570 word families of academic English.", "topics": ["sublist-1", "sublist-2"] }
   ```
   The deck gets its own tile on the home page. Once there are two decks or more, the home page also offers
   **Study all decks together**: one flashcard round with cards from every deck.
   Two optional fields change the words the app uses for the deck: `"unit"` is what a card is called in counts
   (default `"phrase"`; the grammar deck says `"pattern"`), and `"clue"` is what the back of a card is called
   (default `"Meaning"`; the grammar deck says `"Rule"`).
3. Optional: give each new topic an emoji in `TOPIC_ICONS` at the top of `app.js` (otherwise it gets 📘).
   A topic id like `relative-clauses` is shown as "Relative clauses".

Card `id`s must be unique across all decks (give each deck its own prefix, e.g. `awl-001`).
Never change a card's `id` once you have studied it: progress is linked to it.

### A clue next to the blank

When the missing words could be guessed in more than one way, add a clue after `|` inside the marks.
The clue is shown in brackets next to the gap and nowhere else:

```json
"The number of cyclists in London {{has doubled|double}} since 2010."
```

shows *The number of cyclists in London _____ (double) since 2010.* and the answer is *has doubled*.
The grammar deck uses this for verb forms and word order (`{{have never tried|never / try}}`).
If a card's meaning or rule names the missing words (*Use who for people* for *People _____ volunteer*),
Fill the blank hides it behind a **Show the rule** button so it doesn't give the answer away.

### Photos

A card can have a photo that shows what the phrase means, or the scene of one of its example sentences
(a speed camera for *act as a deterrent*). Two extra fields:

```json
  "pic": "pics/topic-collocations/env-002.jpg",
  "credit": "Author · CC BY-SA 4.0 · https://commons.wikimedia.org/wiki/File:…"
```

Only use free-licence photos (CC0, public domain, CC BY, CC BY-SA, e.g. from Wikimedia Commons), never
photos from Google Images or stock sites. `credit` is what the licence asks for: the author, the licence and
a link to the photo's page. The app shows it in small print under the photo.
The photos keep their own licences; the MIT licence covers the code and the cards' text.

## How to study

The home page shows **Your decks**. Each deck's tile has its progress (phrases learned, cards to review today)
and two buttons: **Word list** and **Review** (or **Flashcards** when nothing is waiting).
On a deck's page, the switch at the top moves between the two parts, and the topic chips under it
(*All*, 🌿 *Environment*, …) pick what you see in both. Once you have missed a phrase in Review,
an **⚠️ Often missed** chip collects those phrases.

### Word list: study the phrases

- Each phrase is shown with its photo, its meaning and both example sentences, grouped by topic.
  **Pictures** turns the photos off (also on the flashcards). With **Meanings** off, the photo stays hidden
  too until you tap the card, since it gives the meaning away.
- **Mark as learned** when you know a phrase. The line under the chips counts them ("12 of 38 learned").
  Phrases you mark come first when Review gives you new cards.
- Turn off **Meanings** to test yourself: tap a card to see its meaning. **Examples** works the same way.
  **Hide learned** leaves only the phrases you are still working on. Search finds a phrase by its words or meaning.
- 🔊 next to a phrase or sentence reads it aloud. **Play all** reads the list card by card: the phrase,
  then its meaning and examples if they are switched on. **Slow voice** reads more slowly.
- Reading the word list does not change your review schedule.

### Flashcards: review, practise and exercises

- **Review** is the spaced repetition: the cards that are due, plus up to 15 new ones a day.
  Rate each card **Again** (it comes back in a few cards), **Hard**, **Good** or **Easy**;
  each button shows when you will see the card next. Getting a card right the first time also marks it as learned.
  When you are done, *Learn 15 more new cards* adds more for today.
- **Practise** goes through every card of the topic in a free round (**Again** / **Got it**) and does not change
  the review schedule. **Skip learned** leaves out the phrases you have marked.
- **Exercises** are rounds of 10, made from the cards of the topic. They don't change the review schedule either.
  Pick one kind or **Mixed**:
  - **Fill in the blank**: an example sentence with the phrase missing; pick it from four phrases.
  - **Pick the meaning**: a phrase; pick its meaning from four.
  - **Build the phrase**: an example sentence with the phrase missing; tap its words in the right order
    (only phrases of three words or more).
  - **Listening**: hear an example sentence (tap the big button); pick the phrase you heard.

  *Show me* gives the answer. One you get wrong comes back once later in the round.
- **Auto-play** reads the answer aloud when you turn a card (the whole sentence, or the phrase and its meaning),
  reads the sentence after you answer an exercise, and plays each Listening sentence by itself.
- The photo appears on the answer side of each card and after each exercise, never on the front.
- The card front (in Review and Practise) can be **Fill the blank** (read a sentence and the meaning, say or type the missing phrase;
  the answer shows the other example), **Meaning** (see the phrase, recall what it means) or **Mixed**.
  In the grammar deck the same modes work with patterns: fill the gap in a sentence (with the rule as the clue),
  or see the pattern and recall its rule. In its exercises, *Fill in the blank* asks which pattern fits the sentence.
- Laptop keys: `Enter` shows the answer, `1`–`4` rate it in Review, `1` / `2` (or `←` / `→`) in Practise;
  in Exercises `1`–`4` choose and `Enter` goes on. `P` plays the sentence or phrase on the card.
- Every answer is saved as you give it, so you can leave a round at any time.

### The voice

The app reads aloud with the browser's own voices, so it needs no sound files and works offline on most devices.
Each device has its own voices: pick one in **Settings → Voice** on each (British voices are listed first,
and *Automatic* picks the best British one there is). If a device has no English voice, the 🔊 buttons,
Play all, Auto-play and Listening are hidden; add a voice in the device's speech settings.

## One-time setup on GitHub

1. Create a repository on github.com (e.g. `ieltsflash`) and upload these files to it.
2. Turn on the website: repository **Settings → Pages → Build and deployment → Deploy from a branch**,
   branch `main`, folder `/ (root)`. After a minute the app is at `https://<username>.github.io/<repo>/`.
   (GitHub Pages is free for public repositories; private ones need a paid plan.)
3. Create a token so the app can save progress:
   github.com → your photo → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
   - Repository access: **Only select repositories** → this repository
   - Permissions → Repository permissions → **Contents: Read and write**
   - Choose an expiry date (e.g. one year) and copy the token.
4. Open the app on each device, tap **⚙**, check username / repository / branch, paste the token,
   and press **Save and sync**. The dot in the sync label at the top turns green when sync works.

The token is stored only in that browser. Don't enter it on a shared computer;
if a device is lost, delete the token on GitHub and create a new one.

## When it syncs

- When the app opens and when you come back to it (downloads the latest progress)
- At the end of each round, every 20 answers, about 15 seconds after you mark phrases as learned,
  and when you switch away from the app (uploads)
- Any time you tap the sync label at the top

If you study on two devices, the most recent answer (or learned mark) for each card wins.

## Run it on your own computer

The app loads its card files over the web, so opening `index.html` straight from disk won't work.
From this folder run:

```
python -m http.server 8642
```

and open http://localhost:8642.
