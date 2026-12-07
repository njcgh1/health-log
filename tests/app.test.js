// End-to-end check of the app in headless Chromium.
//
// DATA RULE: tests use FAKE records generated here, in memory, dated in 2001. Real data is never read,
// copied or saved by this file, and nothing it produces is written inside the repo
// (screenshots go to $SHOTS, which must be outside the repo, or nowhere).
//
// Run:  node tests/app.test.js          (needs Playwright; uses the system Chromium)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = process.env.SHOTS ? path.resolve(process.env.SHOTS) : null;
if (SHOTS && (SHOTS + path.sep).startsWith(ROOT + path.sep)) throw new Error('SHOTS must be outside the repo');

/* ---------- fake data: one year in 2001, deterministic ---------- */
function fakeHistory() {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out = [];
  for (let i = 0; i < 365; i++) {
    const d = new Date(Date.UTC(2001, 0, 1 + i)).toISOString().slice(0, 10);
    const r = { d, fast: 12 + Math.floor(rnd() * 6), alc: Math.floor(rnd() * 4) };
    if (i % 4 === 0) r.kg = 70 + Math.round(rnd() * 6) / 2;
    if (i % 30 === 0) { r.sbp = 115 + Math.floor(rnd() * 20); r.dbp = 70 + Math.floor(rnd() * 12); r.pos = i % 60 ? 'Lying' : 'Sitting'; }
    if (rnd() < 0.1) r.s = 1;
    if (i === 100) r.odd = 'fake note';
    out.push(r);
  }
  return out;
}

/* ---------- tiny static server for the repo's own files ---------- */
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
  const file = path.resolve(ROOT, rel);
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

let failed = 0;
const check = (ok, what) => { console.log((ok ? '  ok   ' : '  FAIL ') + what); if (!ok) failed++; };

(async () => {
  await new Promise(r => server.listen(0, r));
  const url = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async name => SHOTS && page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true });

  console.log('Health log app test (fake 2001 data)');
  await page.goto(url);
  check(await page.isVisible('#importBox'), 'empty app asks for a history file');
  const ver = await page.textContent('#ver');
  const swCache = (fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').match(/CACHE = 'health-log-(v\d+)'/) || [])[1];
  check(/^Health log v\d+ · \d{1,2} [A-Z][a-z]{2} \d{4}$/.test(ver), `version and date shown (${ver})`);
  check(ver.includes(' ' + swCache + ' '), 'app version matches the offline cache version in sw.js');
  check(!(await page.evaluate(() => document.querySelector('#moreBox').open)), 'Occasional card starts closed on an empty day');
  await page.click('#moreBox summary');
  check(await page.isVisible('#f-sbp'), 'Occasional card opens with a tap');
  const tall = await page.evaluate(() => document.querySelector('#moreBox summary').getBoundingClientRect().height);
  check(tall >= 56, `Occasional header is a large tap target (${Math.round(tall)}px)`);
  await page.click('#moreBox summary');
  await shot('1-empty');

  const fake = fakeHistory();
  await page.setInputFiles('#impFirst', { name: 'fake-history.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fake)) });
  await page.waitForFunction(() => document.querySelector('#impStatus').textContent.includes('Loaded'));
  check((await page.textContent('#impStatus')).includes(String(fake.length)), `imports ${fake.length} fake days`);

  await page.fill('#f-alc', '3'); await page.click('#saveBtn');
  check((await page.textContent('#saveStatus')).startsWith('Saved'), 'saves today');
  await page.reload();
  check(await page.inputValue('#f-alc') === '3', 'today survives a reload');
  check(await page.isHidden('#importBox'), 'import prompt gone once data exists');
  await shot('2-log');

  await page.click('nav button[data-tab=summary]');
  await page.click('#rangeChips button[data-r="0"]');
  check(await page.locator('#c-kg svg').count() === 1, 'summary draws the weight chart');
  check((await page.textContent('#yp-years')).includes('2001'), 'Y/P yearly table');
  check((await page.textContent('#bp-trend')).includes('Average'), 'BP numbers');
  await shot('3-summary');

  // M and F: default-on toggles with a start date set in the app (fake 2001 dates)
  check((await page.textContent('#runs')).includes('Not started'), 'M and F start out not started');
  const mStart = page.locator('#runs .run').nth(0).locator('input[type=date]');
  await mStart.fill('2001-03-01');
  await page.locator('#runs .run').nth(0).locator('button').click();
  await page.waitForFunction(() => document.querySelector('#runs .run').textContent.includes('started 1 Mar 2001'));
  check((await page.locator('#runs .run').nth(1).textContent()).includes('Not started'), 'F still not started');
  await page.click('nav button[data-tab=log]');
  check(await page.isVisible('#w-m') && await page.isChecked('#f-m'), 'M on by default today');
  check(await page.isHidden('#w-f'), 'F hidden until it has a start date');
  await page.fill('#f-date', '2001-02-20'); await page.dispatchEvent('#f-date', 'change');
  check(await page.isHidden('#mfRow'), 'no M toggle before its start date');
  await page.fill('#f-date', '2001-06-10'); await page.dispatchEvent('#f-date', 'change');
  check(await page.isChecked('#f-m'), 'M on for a past day by default');
  await page.click('label[for=f-m]'); await page.click('#saveBtn');
  await page.click('nav button[data-tab=summary]');
  const mText = await page.locator('#runs .run').nth(0).textContent();
  check(mText.includes('1 Mar 2001 – 9 Jun 2001') && mText.includes('3 months, 9 days'), 'run before the day off: 3 months, 9 days');
  // calendar arithmetic, both ends included (fake dates; 2004 is a leap year)
  const cases = await page.evaluate(() => [['2001-03-01','2001-03-01'], ['2001-03-01','2001-03-31'], ['2001-01-31','2001-02-28'],
    ['2001-01-31','2001-03-01'], ['2003-03-01','2004-02-29'], ['2004-02-29','2005-02-27'], ['2001-09-01','2003-12-06']].map(([a,b]) => ymdText({from:a, to:b})));
  const want = ['1 day', '1 month', '1 month, 1 day', '1 month, 2 days', '1 year', '1 year', '2 years, 3 months, 6 days'];   // a month from 31 Jan ends 28 Feb
  check(JSON.stringify(cases) === JSON.stringify(want), 'years, months and days are calendar-correct' + (JSON.stringify(cases) === JSON.stringify(want) ? '' : ': ' + JSON.stringify(cases)));
  check(mText.includes('since 11 Jun 2001') && mText.includes('1 day off'), 'current run restarts after the day off');
  check((await page.textContent('#tiles')).includes('running since 11 Jun 2001'), 'M running-duration figure at the top');
  await page.click('#dToday').catch(() => {});

  await page.click('nav button[data-tab=odd]');
  check((await page.textContent('#oddList')).includes('fake note'), 'odd days list');

  await page.click('nav button[data-tab=history]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#expJson')]);
  const tmp = path.join(os.tmpdir(), 'health-log-test-' + process.pid + '.json');
  await dl.saveAs(tmp);
  const back = JSON.parse(fs.readFileSync(tmp, 'utf8')); fs.unlinkSync(tmp);
  check(back.length === fake.length + 1, 'backup export holds every day');
  check(await page.isHidden('#shareJson'), '"Back up to…" hidden where there is no share sheet');

  // Share sheet (Android): stand in for navigator.share, capture the file it is given
  await page.addInitScript(() => {
    window.__shared = [];
    navigator.canShare = d => !!(d && d.files);
    navigator.share = async d => { if (window.__cancel) throw new DOMException('cancelled', 'AbortError');
      const f = d.files[0]; window.__shared.push({ name: f.name, type: f.type, text: await f.text() }); };
  });
  await page.reload();
  await page.click('nav button[data-tab=history]');
  check(await page.isVisible('#shareJson'), '"Back up to…" shown where the phone can share');
  await page.click('#shareJson');
  await page.waitForFunction(() => window.__shared.length === 1);
  const shared = await page.evaluate(() => window.__shared[0]);
  check(shared.name.endsWith('.txt') && shared.type === 'text/plain', 'shared backup is a .txt file (Chrome will not share .json)');
  check(JSON.parse(shared.text).length === fake.length + 1, 'shared backup holds every day');
  check((await page.textContent('#histStatus')).includes('app you chose'), 'backup time recorded after sharing');
  await page.evaluate(() => { window.__cancel = true; document.querySelector('#histStatus').textContent = ''; });
  await page.click('#shareJson'); await page.waitForTimeout(200);
  check(await page.evaluate(() => window.__shared.length) === 1 && (await page.textContent('#histStatus')) === '', 'cancelling the share sheet does nothing');
  await page.setInputFiles('#impJson', { name: shared.name, mimeType: 'text/plain', buffer: Buffer.from(shared.text) });
  await page.click('#askYes');
  await page.waitForFunction(() => document.querySelector('#histStatus').textContent.includes('Loaded'));
  check((await page.textContent('#histStatus')).includes(String(fake.length + 1)), 'restores from the .txt backup');

  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 5000 }).catch(() => {});
  if (!(await page.evaluate(() => !!(navigator.serviceWorker && navigator.serviceWorker.controller)))) { await page.reload(); await page.waitForTimeout(500); }
  await ctx.setOffline(true);
  await page.reload();
  check(await page.isVisible('#tab-log'), 'opens with no connection');
  check(await page.inputValue('#f-alc') === '3', 'data still there offline');
  await ctx.setOffline(false);

  check(errors.length === 0, 'no script errors' + (errors.length ? ': ' + errors.join(' | ') : ''));

  // Network block: the page must be unable to send anything anywhere (other site, or its own address)
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content', { timeout: 1000 }).catch(() => null);
  check(!!csp && csp.includes("connect-src 'none'") && csp.includes("default-src 'none'"), 'network block present');
  const leaked = [];
  // a request counts as leaked if it completed, or failed for any reason other than the policy blocking it
  ctx.on('requestfinished', r => { if (!r.url().startsWith(url)) leaked.push(r.url()); });
  ctx.on('requestfailed', r => { if (!r.url().startsWith(url) && r.failure().errorText !== 'csp') leaked.push(r.url() + ' (' + r.failure().errorText + ')'); });
  const tries = await page.evaluate(async () => {
    const out = {};
    for (const [k, u] of [['other site', 'https://example.com/x'], ['own address', location.origin + '/x']]) {
      try { await fetch(u, { method: 'POST', body: 'test' }); out[k] = 'sent'; } catch (e) { out[k] = 'blocked'; }
    }
    try { navigator.sendBeacon('https://example.com/b', 'test'); } catch (e) {}   // judged below by what reaches the network
    const img = await new Promise(r => { const i = new Image(); i.onload = () => r('sent'); i.onerror = () => r('blocked'); i.src = 'https://example.com/p.png?x=1'; });
    out.image = img;
    return out;
  });
  for (const [k, v] of Object.entries(tries)) check(v === 'blocked', `sending to ${k} is blocked`);
  await page.waitForTimeout(800);
  check(leaked.length === 0, 'no request left the page for another server' + (leaked.length ? ': ' + leaked.join(', ') : ''));
  await browser.close(); server.close();
  console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
