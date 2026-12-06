# Health log – instructions for Claude

A personal health log: one-page offline web app (`index.html`, `app.js`, `sw.js`, `manifest.webmanifest`, `icons/`),
served by GitHub Pages and installed on the owner's Android phone.

## The data rule (most important)

This repo is or may become **public**. It must never contain the owner's health data, in any form:
no data files, exports or backups, no real records pasted into code or tests, no screenshots of the app showing
real data, no note texts, no column names from older apps.

- First thing in every clone: `git config core.hooksPath .githooks` (the pre-commit data check). Never bypass it
  (`--no-verify`), and never edit `tools/check_no_data.py` to let a blocked file through; tell the owner instead.
- Tests use only the fake 2001 records generated in `tests/app.test.js`. Never load real data into a test,
  even temporarily. Screenshots go to a folder outside the repo (`SHOTS=...`).
- Real data files (the history JSON, backups, the original CSVs) stay outside this repo's folder.
- The private marker list lives at `~/.config/health-log/private-markers.txt` on the machine, never in the repo.
  If it is missing, ask the owner before committing anything that touches text content.
- Before every push, list the files changed and the check's output for the owner.
- **Network block:** `index.html` carries a Content-Security-Policy (`connect-src 'none'`, scripts only from
  `app.js`, no outside hosts), so the page cannot send data anywhere. Never loosen it, add an outside host or
  inline script, or load a library from a CDN; the tests check that nothing leaves the page.

## Working on it

- Propose before implementing; wait for the owner's OK. On every change to the app, bump `APP_VERSION` and set
  `APP_DATE` at the top of `app.js` (shown at the foot of the app), and bump `CACHE` in `sw.js` to the same
  version so phones pick it up. The tests check the two versions match.
- Android is the target platform. Give Android steps by default.
- No personal details (names, household, what particular records mean) in this repo either: it may be public.
  Owner-specific context belongs in the owner's private project notes, not here.
