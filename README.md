# IELTS Flash

My own flashcard app for IELTS vocabulary: a **word list** to read through the phrases and their examples,
and **flashcards** to review them with spaced repetition (15 new cards a day).
The first deck, *IELTS Topic Collocations*, has 304 phrases across 8 topics, each with two example sentences.
Works in the browser on laptop and phone.
Progress is saved to `data/progress.json` in this repository, so every device stays in step
and the commit history shows what I studied.

## Files

| Path | What it is |
|---|---|
| `index.html`, `style.css`, `app.js` | The app (plain HTML/CSS/JS, no build step) |
| `vocab/decks.json` | The list of decks the app loads, and the topics in each |
| `vocab/<deck>/<topic>.json` | The cards: `id`, `front` (phrase), `back` (meaning), `examples` (two sentences, each with `{{…}}` around the phrase), `topic` |
| `data/progress.json` | My study progress, written by the app |
| `grammar/` | Grammar notes (coming next) |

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
   { "id": "academic-words", "name": "Academic Word List", "topics": ["sublist-1", "sublist-2"] }
   ```
   A new deck shows up switched on under **What to study**; turn it off there if you don't want it yet.
3. Optional: give each new topic an emoji in `TOPIC_ICONS` at the top of `app.js` (otherwise it gets 📘).

Card `id`s must be unique across all decks (give each deck its own prefix, e.g. `awl-001`).
Never change a card's `id` once you have studied it: progress is linked to it.

## How to study

The app has two tabs at the bottom of the screen.

### Word list: go through the phrases

- Pick a topic (or *All topics*) and read each phrase with its meaning and both example sentences.
- Search finds a phrase by its words or its meaning.
- Turn on **Hide meanings** to test yourself: only the phrases show; tap one to see its meaning and examples.
- The label on each phrase comes from your flashcards: **New** (not in your flashcards yet),
  **Learning**, or **Known** (next review is 3 weeks or more away).
- Reading the word list does not change your flashcard schedule.

### Flashcards: review with spaced repetition

- **Fill the blank**: read the sentence and the meaning, say or type the missing phrase, then press *Show answer*.
  The blank is in one of the two example sentences, picked at random; the answer shows the other one.
- **Meaning**: see the phrase and recall what it means. The answer shows the meaning and both sentences.
- **Mixed**: either of the two, picked at random for each card.
- Open **What to study** on the home screen to change the card style or the topics.
  Tap a topic to turn it on or off (✓ = on). *Select all* / *Clear all* does a whole deck.
- Then rate yourself: **Again** (didn't know it: it comes back in a few cards), **Hard**, **Good**, **Easy**.
  Each button shows when you will see the card next.
- Laptop keys: `Enter` shows the answer, `1`–`4` rate it.
- The ✕ at the top left ends a session early. Every answer you gave is already saved.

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
   and press **Save and sync**. The dot in the top bar turns green when sync works.

The token is stored only in that browser. Don't enter it on a shared computer;
if a device is lost, delete the token on GitHub and create a new one.

## When it syncs

- When the app opens and when you come back to it (downloads the latest progress)
- At the end of each session, every 20 answers, and when you switch away from the app (uploads)
- Any time you tap the sync status in the top bar

If you study on two devices, the most recent answer for each card wins.

## Run it on your own computer

The app loads its card files over the web, so opening `index.html` straight from disk won't work.
From this folder run:

```
python -m http.server 8642
```

and open http://localhost:8642.
