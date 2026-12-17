# IELTS Flash

My own flashcard app for IELTS vocabulary: about 300 phrases and collocations across 8 topics,
studied with spaced repetition (15 new cards a day). Works in the browser on laptop and phone.
Progress is saved to `data/progress.json` in this repository, so every device stays in step
and the commit history shows what I studied.

## Files

| Path | What it is |
|---|---|
| `index.html`, `style.css`, `app.js` | The app (plain HTML/CSS/JS, no build step) |
| `vocab/decks.json` | The list of topics the app loads |
| `vocab/<topic>.json` | The cards: `id`, `front` (phrase), `back` (meaning), `example` (with `{{…}}` for the blank), `topic` |
| `data/progress.json` | My study progress, written by the app |
| `grammar/` | Grammar notes (coming next) |

To add a topic: create `vocab/<topic>.json` and add its name to `vocab/decks.json`.
Never change a card's `id` once you have studied it: progress is linked to it.

## How to study

- **Fill the blank**: read the sentence and the meaning, say or type the missing phrase, then press *Show answer*.
- **Phrase → meaning**: see the phrase and recall what it means.
- Then rate yourself: **Again** (didn't know it: it comes back in a few cards), **Hard**, **Good**, **Easy**.
  Each button shows when you will see the card next.
- Laptop keys: `Enter` shows the answer, `1`–`4` rate it.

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
