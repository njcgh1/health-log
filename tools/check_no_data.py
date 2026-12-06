#!/usr/bin/env python3
"""Refuse to commit anything that could be personal health data.

This repo holds the app's CODE only. Real data lives on the phone (browser storage) and in backup
files kept outside the repo. This check runs before every commit (.githooks/pre-commit) and on every
push (GitHub Actions), and fails if:

  1. a file is not on the ALLOWED list below (data files, exports, screenshots, CSVs... are all refused);
  2. a file is larger than its size limit;
  3. a text file contains a full calendar date from 2010 to 2039 (every real record carries one;
     test data uses 2001 and is generated in memory, never saved);
  4. a text file looks like saved records ("alc": 2, "kg": 68.5 ...);
  5. a text file contains a private marker from a list kept OUTSIDE the repo
     (~/.config/health-log/private-markers.txt, or $HEALTH_PRIVATE_MARKERS). The list is never committed,
     because the markers themselves would be personal.

Usage:  check_no_data.py --staged      (pre-commit: checks the staged version of each file)
        check_no_data.py --tracked     (CI / manual: checks every tracked file)
"""
import os, re, subprocess, sys

ALLOWED = {               # path -> max bytes
    '.gitignore': 4_000,
    '.githooks/pre-commit': 4_000,
    '.github/workflows/check.yml': 4_000,
    'tools/check_no_data.py': 12_000,
    'tests/app.test.js': 40_000,
    'README.md': 20_000,
    'CLAUDE.md': 20_000,
    'index.html': 40_000,
    'app.js': 100_000,
    'sw.js': 6_000,
    'manifest.webmanifest': 3_000,
    'icons/icon.svg': 6_000,
    'icons/icon-192.png': 60_000,
    'icons/icon-512.png': 150_000,
}
BINARY = {'icons/icon-192.png', 'icons/icon-512.png'}
SELF = 'tools/check_no_data.py'

DATE_ISO = re.compile(r'\b20[1-3]\d[-/.](0[1-9]|1[0-2])[-/.](0[1-9]|[12]\d|3[01])\b')
DATE_US = re.compile(r'\b(0?[1-9]|1[0-2])/(0?[1-9]|[12]\d|3[01])/(1\d|2\d|3\d|20[1-3]\d)\b')
RECORD = re.compile(r'"(fast|alc|kg|fat|sbp|dbp|plank|dist|s|odd)"\s*:\s*("|-?\d)')


def markers():
    path = os.environ.get('HEALTH_PRIVATE_MARKERS') or os.path.expanduser('~/.config/health-log/private-markers.txt')
    try:
        with open(path, encoding='utf-8') as f:
            return [l.strip().lower() for l in f if l.strip() and not l.startswith('#')]
    except OSError:
        return None


def git(*args):
    return subprocess.run(['git', *args], capture_output=True, check=True).stdout


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else '--staged'
    if mode == '--staged':
        names = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z').decode().split('\0')
        read = lambda p: git('show', ':' + p)
    else:
        names = git('ls-files', '-z').decode().split('\0')
        read = lambda p: open(p, 'rb').read()
    names = [n for n in names if n]
    mk = markers()
    problems = []
    for p in names:
        if p not in ALLOWED:
            problems.append(f'{p}: not on the allowed list (only app code may be committed)')
            continue
        data = read(p)
        if len(data) > ALLOWED[p]:
            problems.append(f'{p}: {len(data):,} bytes, over its {ALLOWED[p]:,}-byte limit')
        if p in BINARY:
            if not data.startswith(b'\x89PNG'):
                problems.append(f'{p}: expected a PNG icon')
            continue
        text = data.decode('utf-8', errors='replace')
        if p == SELF:          # this file describes the patterns, it holds no data
            continue
        for rx, what in ((DATE_ISO, 'a calendar date'), (DATE_US, 'a calendar date'), (RECORD, 'a saved record')):
            m = rx.search(text)
            if m:
                line = text.count('\n', 0, m.start()) + 1
                problems.append(f'{p}:{line}: contains {what} ({m.group(0)!r})')
        for word in mk or []:
            if word in text.lower():
                line = text.lower().count('\n', 0, text.lower().index(word)) + 1
                problems.append(f'{p}:{line}: contains a private marker (not shown here)')
    if problems:
        print('BLOCKED: possible personal data. Nothing has been committed.\n  ' + '\n  '.join(problems))
        return 1
    note = '' if mk is not None else ' (private marker list not found on this machine: generic checks only)'
    print(f'check_no_data: {len(names)} file(s) OK{note}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
