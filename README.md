# Health log

A small offline web app for logging daily health measures and seeing summaries: hours fasted, A units,
weight, BP, body fat, Y/P and odd days. Built to be installed on an Android phone's home screen.

## Privacy: this repo holds code only

- **No health data is stored here, ever.** The app starts empty. Records are imported on the phone and kept in
  that phone's browser storage. Nothing is sent to any server.
- `tools/check_no_data.py` runs before every commit (`.githooks/pre-commit`) and on every push (GitHub Actions).
  It refuses any file not on its allowed list, any full calendar date from 2010–2039, anything that looks like
  saved records, and words from a private marker list that is kept outside the repo.
- The page cannot send data anywhere: its Content-Security-Policy blocks every network request and every
  outside script, image or font. The tests try to send data out and check that nothing leaves.
- Tests use fake records dated 2001, generated in memory (`tests/app.test.js`).

## Install on Android

1. Open the GitHub Pages address in Chrome.
2. Menu (⋮) → **Install app** (or **Add to Home screen**).
3. Open it from the home screen. On the **Log** tab, **Choose file** and pick your history file.

It then works with no connection. When online it picks up new versions automatically.

## Backups

The data lives only in Chrome's storage for this app. Clearing Chrome's site data, or uninstalling Chrome,
removes it. Use **History → Export backup** regularly. The file goes to **Downloads**; keep a copy somewhere
safe. **Restore backup** loads one back.

## Development

```bash
git config core.hooksPath .githooks
```

```bash
node tests/app.test.js
```

Screenshots from the test go to `$SHOTS` if set, which must be a folder outside the repo.
