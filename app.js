// Health log app. Loaded by index.html; the page's Content-Security-Policy allows only this file as script.
// On every change: bump APP_VERSION (and CACHE in sw.js to match) and set APP_DATE to the release date.
const APP_VERSION = 'v6';
const APP_DATE = '7 Dec 2026';
const KEY = 'healthlog.v1';
const FIELDS = ['fast','alc','kg','fat','sbp','dbp','pos','plank','dist','s','m','ms','f','fs','odd'];
/* M and F: default-on daily toggles. A start date is stored on the phone as a marker on that day (ms / fs = 1);
   from then on every day counts as on unless that day is switched off (m / f = 0). Nothing else is stored. */
const RUNS = [{k:'m', start:'ms', label:'M'}, {k:'f', start:'fs', label:'F'}];

/* ---------- storage: everything lives in this browser on this phone (localStorage). Nothing is sent anywhere. ---------- */
let db = {};                 // date -> record, the working copy everything renders from
const cache = {
  get(){ try{ return JSON.parse(localStorage.getItem(KEY) || 'null') }catch(e){ return null } },
  set(v){ try{ localStorage.setItem(KEY, JSON.stringify(v)); return true }catch(e){ return false } }
};
const sorted = () => Object.values(db).sort((a,b) => a.d < b.d ? -1 : 1);
function setSync(cls, text){ const el = $('sync'); el.className = 'sync ' + cls; el.querySelector('span').textContent = text }
function lastBackup(){ try{ return localStorage.getItem(KEY + '.backup') }catch(e){ return null } }
function syncNote(){
  const b = lastBackup(), n = Object.keys(db).length;
  if(!n){ setSync('', 'On this phone'); return }
  const days = b ? Math.floor((Date.now() - +b)/864e5) : null;
  if(days === null || days > 30) setSync('busy', days === null ? 'No backup yet' : `Backup ${days} days old`);
  else setSync('ok', 'On this phone');
}
function save(){
  if(!cache.set(db)) setSync('off', 'Not saved: phone storage full or blocked');
  else syncNote();
}
function refresh(){
  if(current === 'log'){ renderRecent(); if(!formDirty) loadForm(fDate.value) }
  else ({summary:renderSummary, odd:renderOdd, history:renderHistory})[current]();
}
function connect(){
  db = cache.get() || {};
  $('importBox').hidden = Object.keys(db).length > 0;
  if(navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // ask Chrome not to evict it
  syncNote(); refresh();
}
/* in-page confirm */
function ask(msg, yes = 'OK'){
  return new Promise(res => {
    const dlg = $('ask'); $('askMsg').textContent = msg; $('askYes').textContent = yes;
    const done = v => { dlg.close(); res(v) };
    $('askYes').onclick = () => done(true); $('askNo').onclick = () => done(false); dlg.oncancel = () => res(false);
    dlg.showModal();
  });
}

/* ---------- dates ---------- */
const iso = d => new Date(d.getTime() - d.getTimezoneOffset()*6e4).toISOString().slice(0,10);
const today = () => iso(new Date());
const D = s => new Date(s + 'T12:00:00');
const addDays = (s,n) => { const d = D(s); d.setDate(d.getDate()+n); return iso(d) };
const monday = s => { const d = D(s); d.setDate(d.getDate() - ((d.getDay()+6)%7)); return iso(d) };
const fmtD = s => D(s).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
const fmtShort = s => D(s).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
const fmtMon = s => D(s).toLocaleDateString('en-GB',{month:'short',year:'numeric'});
const r1 = v => Math.round(v*10)/10;
const has = v => v !== undefined && v !== null && v !== '';

/* ---------- tabs ---------- */
let current = 'log';
document.querySelectorAll('nav.tabs button').forEach(b => b.onclick = () => show(b.dataset.tab));
function show(t){
  current = t;
  document.querySelectorAll('nav.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t));
  document.querySelectorAll('section[id^=tab-]').forEach(s => s.hidden = s.id !== 'tab-'+t);
  ({log:renderLog, summary:renderSummary, odd:renderOdd, history:renderHistory})[t]();
  window.scrollTo(0,0);
}

/* ---------- LOG ---------- */
const $ = id => document.getElementById(id);
const fDate = $('f-date');
let shownToday = today();               // the "today" the form was last pointed at
const goDay = d => { if(!d || d > today()) d = today(); fDate.value = d; loadForm(d) };
fDate.value = today(); fDate.max = today();
fDate.onchange = () => goDay(fDate.value);
$('dPrev').onclick = () => goDay(addDays(fDate.value, -1));
$('dNext').onclick = () => goDay(addDays(fDate.value, 1));
$('dToday').onclick = () => goDay(today());
// keep the current day active: if the app was left on today and the date rolls over, follow it
function checkRollover(){
  const t = today(); if(t === shownToday) return;
  fDate.max = t; $('o-date').max = t;
  $('sub').textContent = new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
  if(fDate.value === shownToday) goDay(t);
  shownToday = t;
}
document.addEventListener('visibilitychange', () => { if(!document.hidden) checkRollover() });
window.addEventListener('focus', checkRollover); setInterval(checkRollover, 60000);
$('clearDay').onclick = async () => {
  const d = fDate.value; if(!db[d] || !(await ask('Clear everything logged for ' + fmtD(d) + '? An Odd note for that day is kept.', 'Clear'))) return;
  if(db[d].odd) db[d] = {d, odd: db[d].odd}; else delete db[d];
  save(d); loadForm(d); renderRecent(); $('saveStatus').textContent = 'Cleared ' + fmtD(d);
};
function dayLabel(d){
  const t = today();
  if(d === t) return 'Today';
  if(d === addDays(t, -1)) return 'Yesterday';
  return D(d).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'short'});
}
document.querySelectorAll('[data-step]').forEach(b => b.onclick = () => {
  const [k,n] = b.dataset.step.split(':'); const el = $('f-'+k);
  const base = el.value === '' ? (parseFloat(el.placeholder)||0) : parseFloat(el.value); el.value = Math.max(0, base + +n);
});
let formDirty = false;
['f-fast','f-alc','f-kg','f-fat','f-sbp','f-dbp','f-pos','f-s','f-m','f-f'].forEach(id => $(id).addEventListener('input', () => formDirty = true));
document.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => formDirty = true));
function loadForm(d){
  formDirty = false;
  const r = db[d] || {};   // blank = not recorded; hints are grey placeholders only
  const DEF_FAST = 13, DEF_ALC = 0;
  $('f-fast').value = has(r.fast) ? r.fast : '';
  $('f-fast').placeholder = DEF_FAST;
  $('f-alc').value = has(r.alc) ? r.alc : '';
  $('f-alc').placeholder = DEF_ALC;
  const lastKg = sorted().filter(x => x.d < d && has(x.kg)).pop();
  $('f-kg').value = has(r.kg) ? r.kg : '';
  $('f-kg').placeholder = lastKg ? 'last ' + lastKg.kg : 'optional';
  $('f-s').checked = !!r.s;
  RUNS.forEach(it => { const st = startOf(it), shown = !!st && d >= st;
    $('w-' + it.k).hidden = !shown; $('f-' + it.k).checked = shown && isOn(it, d, st) });
  $('mfRow').hidden = RUNS.every(it => $('w-' + it.k).hidden);
  ['fat','sbp','dbp'].forEach(k => $('f-'+k).value = has(r[k]) ? r[k] : '');
  $('f-pos').value = r.pos || '';
  $('moreBox').open = has(r.fat) || has(r.sbp) || !!r.s;
  $('occSummary').textContent = [r.s ? 'Y/P' : '', has(r.sbp) ? `BP ${r.sbp}/${r.dbp}` : '', has(r.fat) ? `${r.fat}% fat` : ''].filter(Boolean).join(' · ');
  const isToday = d === today(), logged = db[d] && Object.keys(db[d]).some(k => !['d','odd','ms','fs'].includes(k));
  $('dLabel').textContent = dayLabel(d);
  $('dNext').disabled = isToday; $('dToday').hidden = isToday;
  $('clearDay').hidden = !logged;
  $('saveBtn').textContent = logged ? 'Update' : 'Save';
  $('saveStatus').textContent = isToday ? (logged ? 'Today is logged. Update it any time today.' : '')
                                        : (logged ? 'Editing ' + fmtD(d) : 'Nothing logged for ' + fmtD(d) + ' yet');
}
function renderLog(){ loadForm(fDate.value); renderRecent(); }
$('saveBtn').onclick = () => {
  const d = fDate.value; if(!d) return;
  const r = Object.assign({}, db[d] || {}, {d});
  const num = id => { const v = $(id).value.trim(); return v === '' ? undefined : +v };
  const set = (k,v) => { if(has(v)) r[k] = v; else delete r[k] };
  const kg = num('f-kg'); set('fast', num('f-fast')); set('alc', num('f-alc')); set('kg', kg === undefined ? undefined : Math.round(kg*2)/2);
  set('fat', num('f-fat')); set('sbp', num('f-sbp')); set('dbp', num('f-dbp'));
  set('pos', $('f-pos').value || undefined);
  set('s', $('f-s').checked ? 1 : undefined);
  RUNS.forEach(it => { if(!$('w-' + it.k).hidden) set(it.k, $('f-' + it.k).checked ? undefined : 0) });
  if(Object.keys(r).length === 1) delete db[d]; else db[d] = r;
  save(d); formDirty = false;
  loadForm(d);
  const time = new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
  $('saveStatus').textContent = d === today() ? `Saved at ${time} ✓  Update it any time today.` : `Saved ${fmtD(d)} ✓`;
  renderRecent();
};
function renderRecent(){
  const rows = sorted().slice(-7).reverse();
  $('recent').innerHTML = '<h2>Last entries</h2><div class="tablewrap"><table><thead><tr><th>Date</th><th class="n">Fasted</th><th class="n">A</th><th class="n">kg</th><th>Y/P</th></tr></thead><tbody>' +
    rows.map(r => `<tr data-d="${r.d}"><td>${fmtD(r.d)}</td><td class="n">${has(r.fast)?r.fast:''}</td><td class="n">${has(r.alc)?r.alc:''}</td><td class="n">${has(r.kg)?r.kg:''}</td><td>${r.s?'●':''}</td></tr>`).join('') +
    '</tbody></table></div>';
  $('recent').querySelectorAll('tr[data-d]').forEach(tr => tr.onclick = () => { goDay(tr.dataset.d); window.scrollTo(0,0) });
}

/* ---------- aggregation ---------- */
function groupBy(rows, keyFn, field){
  const m = new Map();
  rows.forEach(r => { if(!has(r[field])) return; const k = keyFn(r.d); const g = m.get(k) || {sum:0,n:0}; g.sum += +r[field]; g.n++; m.set(k,g) });
  return [...m.entries()].sort((a,b)=>a[0]<b[0]?-1:1).map(([k,g]) => ({x:k, sum:g.sum, n:g.n, avg:g.sum/g.n}));
}
const monthKey = s => s.slice(0,7) + '-01';
function between(rows, from, to){ return rows.filter(r => r.d >= from && r.d <= to) }
const mean = a => a.length ? a.reduce((s,v)=>s+v,0)/a.length : null;

/* Y/P by year: count, change on the previous year, average gap */
function renderYpYears(all, t){
  const days = all.filter(r => r.s).map(r => r.d), byY = new Map();
  days.forEach((d,i) => { const y = d.slice(0,4), g = byY.get(y) || {n:0, gaps:[]}; g.n++; if(i) g.gaps.push((D(d) - D(days[i-1]))/864e5); byY.set(y, g) });
  if(!byY.size){ $('yp-years').innerHTML = ''; return }
  let prev = null, rows = '';
  [...byY.entries()].forEach(([y,g]) => {
    const part = y === t.slice(0,4), d = prev === null ? null : g.n - prev;
    rows += `<tr><td>${y}${part?' <span style="color:var(--text3)">to date</span>':''}</td><td class="n"><b>${g.n}</b></td><td class="n">${d===null||part?'<span style="color:var(--text3)">—</span>':(d>0?'+':d<0?'−':'')+Math.abs(d)}</td><td class="n">${g.gaps.length?Math.round(mean(g.gaps)):''}</td></tr>`;
    prev = g.n;
  });
  $('yp-years').innerHTML = `<div class="tablewrap" style="margin-top:12px"><table><thead><tr><th>Year</th><th class="n">Y/P</th><th class="n">vs previous year</th><th class="n">Average gap (days)</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

/* M and F running durations */
function startOf(it){ const r = sorted().find(x => x[it.start]); return r ? r.d : null }
function isOn(it, d, st){ st = st || startOf(it); return !!st && d >= st && !(db[d] && db[d][it.k] === 0) }
const spanDays = (a, b) => Math.round((D(b) - D(a))/864e5) + 1;
/* Calendar length of a run, both ends included: whole months first (a month from the 31st ends on the
   last day of a shorter month), then the days left over. */
function ymd(from, to){
  const a = D(from), e = D(addDays(to, 1));
  const plus = n => { const x = new Date(a.getFullYear(), a.getMonth() + n, 1, 12); x.setDate(Math.min(a.getDate(), new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return x };
  let months = (e.getFullYear() - a.getFullYear())*12 + (e.getMonth() - a.getMonth());
  while(months > 0 && plus(months) > e) months--;
  return {y: Math.floor(months/12), m: months % 12, d: Math.round((e - plus(months))/864e5)};
}
const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function ymdText(r){ const x = ymd(r.from, r.to); return [x.y && pl(x.y,'year'), x.m && pl(x.m,'month'), (x.d || (!x.y && !x.m)) && pl(x.d,'day')].filter(Boolean).join(', ') }
function ymdBig(r){ const x = ymd(r.from, r.to); return [x.y && `${x.y}<small>y</small>`, x.m && `${x.m}<small>m</small>`, (x.d || (!x.y && !x.m)) && `${x.d}<small>d</small>`].filter(Boolean).join(' ') }
function runsOf(it){
  const st = startOf(it), t = today(); if(!st || st > t) return null;
  const offs = sorted().filter(r => r.d >= st && r.d <= t && r[it.k] === 0).map(r => r.d);
  const runs = []; let cur = st;
  offs.forEach(o => { if(o > cur) runs.push({from:cur, to:addDays(o,-1)}); cur = addDays(o, 1) });
  if(cur <= t) runs.push({from:cur, to:t});
  runs.forEach(r => r.len = spanDays(r.from, r.to));
  const last = runs[runs.length-1];
  return {st, runs, offs, current: last && last.to === t ? last : null, longest: runs.reduce((a,r) => !a || r.len > a.len ? r : a, null)};
}
function setStart(it, d){
  const touched = [];
  sorted().forEach(r => { if(r[it.start]){ delete db[r.d][it.start]; touched.push(r.d); if(Object.keys(db[r.d]).length === 1) delete db[r.d] } });
  if(d){ db[d] = Object.assign({}, db[d] || {d}, {[it.start]: 1}); touched.push(d) }
  save(...touched); renderSummary();
}
function renderRuns(){
  const el = $('runs'); el.innerHTML = '';
  RUNS.forEach(it => {
    const ru = runsOf(it), box = document.createElement('div'); box.className = 'run';
    if(!ru){
      box.innerHTML = `<h3>${it.label}</h3><div class="meta">Not started yet. Set the date it began; every day since then counts as on.</div>`;
    } else {
      const c = ru.current, lg = ru.longest;
      box.innerHTML = `<h3>${it.label}</h3>
        <div class="big">${c ? `${ymdBig(c)} <small>running</small>` : `Off<small> today</small>`}</div>
        <div class="meta">${c ? 'since ' + fmtD(c.from) : ''}${lg && ru.runs.length > 1 ? ` · longest ${ymdText(lg)} (${fmtD(lg.from)} – ${fmtD(lg.to)})` : ''} · ${ru.offs.length ? `${ru.offs.length} day${ru.offs.length===1?'':'s'} off` : 'no days off'} · started ${fmtD(ru.st)}</div>
        <ol>${ru.runs.slice().reverse().map(r => `<li><span>${fmtD(r.from)} – ${r.to === today() ? 'today' : fmtD(r.to)}</span><b>${ymdText(r)}</b></li>`).join('')}</ol>`;
    }
    const ss = document.createElement('div'); ss.className = 'setstart';
    ss.innerHTML = `<span>${ru ? 'Change start date' : 'Start date'}</span><input type="date" max="${today()}" value="${ru ? ru.st : ''}" aria-label="${it.label} start date"><button class="btn ghost small">Set</button>`;
    ss.querySelector('button').onclick = async () => {
      const v = ss.querySelector('input').value; if(!v) return;
      if(ru && !(await ask(`Move the ${it.label} start date to ${fmtD(v)}? Days switched off are kept.`, 'Move'))) return;
      setStart(it, v);
    };
    box.appendChild(ss); el.appendChild(box);
  });
}

/* blood pressure in numbers: average per period + change, and a fitted trend per year */
function slopePerYear(rows, k){
  const xs = rows.map(r => D(r.d).getTime()/(365.25*864e5)), ys = rows.map(r => r[k]);
  const mx = mean(xs), my = mean(ys); let num = 0, den = 0;
  xs.forEach((x,i) => { num += (x-mx)*(ys[i]-my); den += (x-mx)**2 });
  return den ? num/den : 0;
}
function renderBpTrend(bpR){
  const el = $('bp-trend');
  if(!bpR.length){ el.innerHTML = ''; return }
  const spanDays = (D(bpR[bpR.length-1].d) - D(bpR[0].d))/864e5;
  // period size follows the range: month / quarter / year
  const per = range && range <= 120 ? 'month' : range && range <= 400 ? 'quarter' : 'year';
  const key = d => per === 'month' ? d.slice(0,7) : per === 'quarter' ? d.slice(0,4) + ' Q' + (Math.floor((+d.slice(5,7)-1)/3)+1) : d.slice(0,4);
  const label = k => per === 'month' ? fmtMon(k + '-01') : k;
  const groups = new Map(); bpR.forEach(r => { const k = key(r.d); (groups.get(k) || groups.set(k, []).get(k)).push(r) });
  const sign = v => v > 0 ? '+' + v : v < 0 ? '−' + Math.abs(v) : '0';
  const chg = (v, prev) => { if(prev === null) return '<span style="color:var(--text3)">—</span>'; const d = Math.round(v - prev); return `<span class="${d>0?'up':d<0?'down':''}">${sign(d)}</span>` };
  let prevS = null, prevD = null, rows = '';
  [...groups.entries()].forEach(([k, g]) => {
    const s = mean(g.map(r=>r.sbp)), d = mean(g.map(r=>r.dbp));
    const lo = g.filter(r=>r.pos==='Lying').length, si = g.filter(r=>r.pos==='Sitting').length;
    rows += `<tr><td>${label(k)}</td><td class="n">${g.length}</td><td class="n"><b>${Math.round(s)}/${Math.round(d)}</b></td><td class="n">${chg(s,prevS)} / ${chg(d,prevD)}</td><td class="n">${Math.min(...g.map(r=>r.sbp))}–${Math.max(...g.map(r=>r.sbp))}</td><td style="color:var(--text2)">${[lo?lo+' lying':'', si?si+' sitting':''].filter(Boolean).join(', ')}</td></tr>`;
    prevS = s; prevD = d;
  });
  const first = groups.values().next().value, last = [...groups.values()].pop();
  let head = `<div><div class="k">Average, selected range</div><div class="v">${Math.round(mean(bpR.map(r=>r.sbp)))}/${Math.round(mean(bpR.map(r=>r.dbp)))}</div></div>`;
  if(bpR.length >= 3 && spanDays >= 60){
    const ss = slopePerYear(bpR,'sbp'), sd = slopePerYear(bpR,'dbp');
    const f = v => `<span class="${v>0.5?'up':v<-0.5?'down':''}">${sign(r1(v))}</span>`;
    head += `<div><div class="k">Trend (fitted line)</div><div class="v">${f(ss)} / ${f(sd)} <small style="font-size:12px;font-weight:500;color:var(--text2)">mmHg per year</small></div></div>`;
  }
  if(groups.size > 1){
    const a = mean(first.map(r=>r.sbp)), b = mean(last.map(r=>r.sbp)), c = mean(first.map(r=>r.dbp)), e = mean(last.map(r=>r.dbp));
    head += `<div><div class="k">First ${per} → latest ${per}</div><div class="v">${Math.round(a)}/${Math.round(c)} → ${Math.round(b)}/${Math.round(e)}</div></div>`;
  }
  el.innerHTML = `<div class="headline">${head}</div><div class="tablewrap"><table><thead><tr><th>${per[0].toUpperCase()+per.slice(1)}</th><th class="n">Readings</th><th class="n">Average</th><th class="n">Change</th><th class="n">Systolic range</th><th>Position</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

/* ---------- SUMMARY ---------- */
let range = 365;
$('rangeChips').querySelectorAll('button').forEach(b => b.onclick = () => {
  range = +b.dataset.r;
  $('rangeChips').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
  renderSummary();
});
function tile(k, v, d){ return `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="d">${d||'&nbsp;'}</div></div>` }
function renderSummary(){
  const all = sorted(); const t = today();
  const last = n => between(all, addDays(t, -n+1), t);
  // tiles
  const w7 = last(7).filter(r => has(r.alc));
  const alc7 = w7.reduce((s,r)=>s+r.alc,0), dry7 = w7.filter(r=>r.alc===0).length;
  const f30 = last(30).filter(r => has(r.fast)).map(r=>r.fast);
  const kgs = all.filter(r => has(r.kg)); const kgL = kgs[kgs.length-1];
  const kgOld = kgs.filter(r => r.d <= addDays(t,-90)).pop();
  const bps = all.filter(r => has(r.sbp)); const bpL = bps[bps.length-1];
  const bp90 = bps.filter(r => r.d >= addDays(t,-89));
  const ypDays = all.filter(r => r.s).map(r => r.d);
  const ypLast = ypDays[ypDays.length-1];
  const sinceYp = ypLast ? Math.round((D(t) - D(ypLast))/864e5) : null;
  const yThis = ypDays.filter(d => d.startsWith(t.slice(0,4)));
  const gapsThis = []; ypDays.forEach((d,i) => { if(i && d.startsWith(t.slice(0,4))) gapsThis.push((D(d) - D(ypDays[i-1]))/864e5) });
  const alcTag = alc7 <= 14 ? `<span class="tag good">✓ within 14</span>` : `<span class="tag bad">▲ over 14</span>`;
  let h = '';
  h += tile('A, last 7 days', `${r1(alc7)}<small> units</small>`, w7.length ? `${alcTag} · ${dry7} dry day${dry7===1?'':'s'}` : 'nothing logged');
  h += tile('Fasting, last 30 days', f30.length ? `${r1(mean(f30))}<small> h avg</small>` : '—', f30.length ? `${Math.round(100*f30.filter(v=>v>=16).length/f30.length)}% of days ≥ 16 h` : '');
  h += tile('Weight', kgL ? `${kgL.kg}<small> kg</small>` : '—', kgL ? `${fmtShort(kgL.d)}` + (kgOld ? ` · ${kgL.kg-kgOld.kg>=0?'+':''}${r1(kgL.kg-kgOld.kg)} vs 3 months ago` : '') : '');
  h += tile('BP', bpL ? `${bpL.sbp}/${bpL.dbp}` : '—', bpL ? `${fmtShort(bpL.d)}${bpL.pos?' · '+bpL.pos.toLowerCase():''}` + (bp90.length>1 ? ` · 90-day avg ${Math.round(mean(bp90.map(r=>r.sbp)))}/${Math.round(mean(bp90.map(r=>r.dbp)))}` : '') : '');
  h += tile('Y/P', sinceYp === null ? '—' : `${sinceYp}<small> day${sinceYp===1?'':'s'} since</small>`, `${yThis.length} this year` + (gapsThis.length ? ` · average gap ${Math.round(mean(gapsThis))} days` : ''));
  RUNS.forEach(it => { const ru = runsOf(it); if(!ru) return; const c = ru.current;
    h += tile(it.label, c ? ymdBig(c) : 'Off', c ? 'running since ' + fmtD(c.from) : 'off today'); });
  $('tiles').innerHTML = h;
  renderRuns();

  // range filter
  const from = range ? addDays(t, -range) : all[0].d;
  const rows = between(all, from, t);

  // weekly alcohol (only well-covered weeks)
  const wk = groupBy(rows, monday, 'alc').filter(g => g.n >= 5).map(g => ({x:g.x, y:r1(g.sum), tip:`Week of ${fmtShort(g.x)}: <b>${r1(g.sum)} units</b> (${g.n} days)`}));
  bar($('c-alc'), wk, {ref:14, days:7, from, color:'--s1', fmtX:range && range<=365 ? fmtShort : fmtMon});
  const am = groupBy(rows, monthKey, 'alc').map(g => ({x:g.x, y:r1(g.avg), tip:`${fmtMon(g.x)}: <b>${r1(g.avg)} units/day</b> (${g.n} days logged)`}));
  bar($('c-alcm'), am, {from, color:'--s1', fmtX:fmtMon});
  const fw = groupBy(rows, monday, 'fast').map(g => ({x:g.x, y:r1(g.avg), tip:`Week of ${fmtShort(g.x)}: <b>${r1(g.avg)} h</b> avg`}));
  line($('c-fast'), [{name:'Hours fasted', color:'--s1', pts:fw}], {ref:16, fmtX:range && range<=365 ? fmtShort : fmtMon});
  const kgPts = rows.filter(r=>has(r.kg)).map(r => ({x:r.d, y:r.kg, tip:`${fmtD(r.d)}: <b>${r.kg} kg</b>`}));
  const kgM = groupBy(rows, s => s.slice(0,7)+'-15', 'kg').map(g => ({x:g.x, y:r1(g.avg), tip:`${fmtMon(g.x)} average: <b>${r1(g.avg)} kg</b>`}));
  line($('c-kg'), [{name:'Readings', color:'--s1', pts:kgPts, dots:true, faint:true},{name:'Monthly average', color:'--s1', pts:kgM}], {fmtX:fmtMon});
  const bpR = rows.filter(r=>has(r.sbp));
  const bpTip = r => `${fmtD(r.d)}: <b>${r.sbp}/${r.dbp}</b>${r.pos?' · '+r.pos.toLowerCase():''}`;
  line($('c-bp'), [
    {name:'Systolic', color:'--s1', pts:bpR.map(r=>({x:r.d,y:r.sbp,tip:bpTip(r)})), dots:true},
    {name:'Diastolic', color:'--s2', pts:bpR.map(r=>({x:r.d,y:r.dbp,tip:bpTip(r)})), dots:true}], {fmtX:fmtMon, legend:true});
  renderBpTrend(bpR);
  line($('c-fat'), [{name:'Body fat %', color:'--s1', pts:rows.filter(r=>has(r.fat)).map(r=>({x:r.d,y:r.fat,tip:`${fmtD(r.d)}: <b>${r.fat}%</b>`})), dots:true}], {fmtX:fmtMon});
  const sm = groupBy(rows.map(r => ({d:r.d, s:r.s?1:0})), monthKey, 's').map(g => ({x:g.x, y:g.sum, tip:`${fmtMon(g.x)}: <b>${g.sum}</b>`}));
  bar($('c-s'), sm, {from, color:'--s1', fmtX:fmtMon});
  renderYpYears(all, t);
  const hist = (f,u) => groupBy(rows, monthKey, f).filter(g=>g.sum>0).map(g => ({x:g.x, y:r1(g.sum), tip:`${fmtMon(g.x)}: <b>${r1(g.sum)}${u}</b>`}));
  bar($('c-plank'), hist('plank',''), {from, color:'--s1', fmtX:fmtMon, empty:'No plank records in this period'});
  bar($('c-dist'), hist('dist',''), {from, color:'--s1', fmtX:fmtMon, empty:'No distance records in this period'});
}

/* ---------- tiny SVG charts ---------- */
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
function niceScale(min, max, ticks=4){
  if(min === max){ min -= 1; max += 1 }
  const span = max - min, step0 = span / ticks, mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1,2,2.5,5,10].map(m=>m*mag).find(s => s >= step0);
  const lo = Math.floor(min/step)*step, hi = Math.ceil(max/step)*step;
  const out = []; for(let v=lo; v<=hi+1e-9; v+=step) out.push(+v.toFixed(6));
  return out;
}
function frame(el, H=180){
  const W = el.clientWidth || 600, m = {l:34, r:8, t:10, b:22};
  return {W, H, m, iw:W-m.l-m.r, ih:H-m.t-m.b};
}
function axes(f, yt, ys, xticks){
  let s = '';
  yt.forEach(v => { const y = ys(v); s += `<line x1="${f.m.l}" x2="${f.W-f.m.r}" y1="${y}" y2="${y}" stroke="${css('--grid')}"/><text x="${f.m.l-6}" y="${y+3.5}" text-anchor="end">${v}</text>` });
  xticks.forEach(([x,l]) => s += `<text x="${x}" y="${f.H-4}" text-anchor="middle">${l}</text>`);
  return s;
}
function timeTicks(f, x0, x1, xpos, fmt){
  const nT = Math.max(2, Math.floor(f.iw/85)); const out = []; let last = '';
  for(let i=0;i<nT;i++){ const t = x0 + (x1-x0)*(i+0.5)/nT; const l = fmt(iso(new Date(t))); if(l!==last){ out.push([xpos(t), l]); last = l } }
  return out;
}
function attachTip(el, svg, f, targets){
  let tip = el.querySelector('.tip'); if(!tip){ tip = document.createElement('div'); tip.className = 'tip'; el.appendChild(tip) }
  const hl = svg.querySelector('.hl');
  const move = e => {
    const rect = svg.getBoundingClientRect(); const px = (e.touches?e.touches[0].clientX:e.clientX) - rect.left;
    let best = null, bd = 1e9; targets.forEach(t => { const d = Math.abs(t.x - px); if(d < bd){ bd = d; best = t } });
    if(!best || bd > 40){ tip.style.opacity = 0; if(hl) hl.setAttribute('opacity',0); return }
    tip.innerHTML = best.tip; tip.style.left = Math.min(Math.max(best.x, 70), f.W-70) + 'px'; tip.style.top = best.y + 'px'; tip.style.opacity = 1;
    if(hl){ hl.setAttribute('x1',best.x); hl.setAttribute('x2',best.x); hl.setAttribute('opacity',1) }
  };
  svg.onmousemove = move; svg.ontouchstart = move; svg.ontouchmove = move;
  svg.onmouseleave = () => { tip.style.opacity = 0; if(hl) hl.setAttribute('opacity',0) };
}
function bar(el, pts, o={}){
  if(!pts.length){ el.innerHTML = `<div class="empty">${o.empty||'No data in this period'}</div>`; return }
  const f = frame(el);
  const ymax = Math.max(...pts.map(p=>p.y), o.ref||0, 1);
  const yt = niceScale(0, ymax); const top = yt[yt.length-1];
  const ys = v => f.m.t + f.ih * (1 - v/top);
  const per = (o.days||30)*864e5;
  const x0 = D(o.from && o.from > pts[0].x ? o.from : pts[0].x).getTime(), x1 = Math.max(D(pts[pts.length-1].x).getTime() + per, x0 + per);
  const xt_ = t => f.m.l + f.iw*(t-x0)/(x1-x0);
  const bw = f.iw*per/(x1-x0), w = Math.max(1, Math.min(bw - (bw > 4 ? 2 : 0.5), 28));
  const xs = i => xt_(D(pts[i].x).getTime() + per/2);
  const col = css(o.color||'--s1');
  let s = axes(f, yt, ys, timeTicks(f, x0, x1, xt_, o.fmtX));
  s += `<line class="hl" y1="${f.m.t}" y2="${f.m.t+f.ih}" stroke="${css('--text3')}" opacity="0" stroke-dasharray="2 3"/>`;
  pts.forEach((p,i) => { const y = ys(p.y), h = f.m.t+f.ih - y; if(h<=0) return;
    const rad = Math.min(4, w/2, h);
    s += `<path d="M${xs(i)-w/2},${f.m.t+f.ih} V${y+rad} Q${xs(i)-w/2},${y} ${xs(i)-w/2+rad},${y} H${xs(i)+w/2-rad} Q${xs(i)+w/2},${y} ${xs(i)+w/2},${y+rad} V${f.m.t+f.ih} Z" fill="${col}"/>` });
  if(o.ref) s += `<line x1="${f.m.l}" x2="${f.W-f.m.r}" y1="${ys(o.ref)}" y2="${ys(o.ref)}" stroke="${css('--text2')}" stroke-dasharray="5 4" stroke-width="1.2"/>`;
  s += `<line x1="${f.m.l}" x2="${f.W-f.m.r}" y1="${f.m.t+f.ih}" y2="${f.m.t+f.ih}" stroke="${css('--line')}"/>`;
  el.innerHTML = `<svg viewBox="0 0 ${f.W} ${f.H}" height="${f.H}" role="img">${s}</svg>`;
  attachTip(el, el.querySelector('svg'), f, pts.map((p,i) => ({x:xs(i), y:ys(p.y), tip:p.tip})));
}
function line(el, series, o={}){
  const allPts = series.flatMap(s => s.pts);
  if(!allPts.length){ el.innerHTML = '<div class="empty">No readings in this period</div>'; return }
  const f = frame(el);
  const xsAll = allPts.map(p => D(p.x).getTime());
  let x0 = Math.min(...xsAll), x1 = Math.max(...xsAll); if(x0 === x1){ x0 -= 864e5*15; x1 += 864e5*15 }
  const vals = allPts.map(p=>p.y).concat(o.ref?[o.ref]:[]);
  const pad = (Math.max(...vals)-Math.min(...vals))*0.08 || 1;
  const yt = niceScale(Math.min(...vals)-pad, Math.max(...vals)+pad);
  const ys = v => f.m.t + f.ih * (1 - (v-yt[0])/(yt[yt.length-1]-yt[0]));
  const xs = s => f.m.l + f.iw * (D(s).getTime()-x0)/(x1-x0);
  let s = axes(f, yt, ys, timeTicks(f, x0, x1, t => f.m.l + f.iw*(t-x0)/(x1-x0), o.fmtX));
  s += `<line class="hl" y1="${f.m.t}" y2="${f.m.t+f.ih}" stroke="${css('--text3')}" opacity="0" stroke-dasharray="2 3"/>`;
  if(o.ref) s += `<line x1="${f.m.l}" x2="${f.W-f.m.r}" y1="${ys(o.ref)}" y2="${ys(o.ref)}" stroke="${css('--text2')}" stroke-dasharray="5 4" stroke-width="1.2"/>`;
  const surf = css('--card');
  series.forEach(se => {
    const c = css(se.color);
    if(se.dots){
      const r = se.pts.length > 150 ? 2.5 : 4;
      se.pts.forEach(p => s += `<circle cx="${xs(p.x)}" cy="${ys(p.y)}" r="${r}" fill="${c}" ${se.faint?'opacity=".35"':`stroke="${surf}" stroke-width="1.5"`}/>`);
    } else {
      s += `<path d="${se.pts.map((p,i)=>(i?'L':'M')+xs(p.x).toFixed(1)+','+ys(p.y).toFixed(1)).join('')}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
  });
  const legend = o.legend ? `<div class="legend">${series.map(se=>`<span><i style="background:${css(se.color)}"></i>${se.name}</span>`).join('')}</div>` : '';
  el.innerHTML = legend + `<svg viewBox="0 0 ${f.W} ${f.H}" height="${f.H}" role="img">${s}</svg>`;
  const svg = el.querySelector('svg');
  // hover targets: one per x (prefer the non-dot series tip when present)
  const byX = new Map(); series.forEach(se => se.pts.forEach(p => { if(!byX.has(p.x) || !se.dots) byX.set(p.x, {x:xs(p.x), y:ys(p.y) + (legend?24:0), tip:p.tip}) }));
  attachTip(el, svg, f, [...byX.values()]);
}

/* ---------- ODD ---------- */
$('o-date').value = today(); $('o-date').max = today();
$('oddSave').onclick = () => {
  const d = $('o-date').value, t = $('o-txt').value.trim(); if(!d) return;
  db[d] = Object.assign({}, db[d] || {d}, {odd: t || 'yes'}); save(d);
  $('o-txt').value = ''; $('oddStatus').textContent = 'Saved ' + fmtD(d) + ' ✓'; renderOdd();
};
function renderOdd(){
  const rows = sorted().filter(r => r.odd).reverse();
  $('oddCount').textContent = `Odd days (${rows.length})`;
  $('oddList').innerHTML = rows.length ? rows.map(r => `<li><span class="date">${fmtD(r.d)}</span><span class="txt">${r.odd === 'yes' ? '<span style="color:var(--text3)">no detail</span>' : esc(r.odd)}</span><button class="btn ghost small" data-del="${r.d}">Remove</button></li>`).join('') : '<li class="empty">None recorded</li>';
  $('oddList').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const d = b.dataset.del; if(!(await ask('Remove the odd note for ' + fmtD(d) + '?', 'Remove'))) return;
    delete db[d].odd; if(Object.keys(db[d]).length === 1) delete db[d]; save(d); renderOdd();
  });
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* ---------- HISTORY ---------- */
let histN = 60;
$('moreRows').onclick = () => { histN += 120; renderHistory() };
function renderHistory(){
  const b = lastBackup(); if(!$('histStatus').textContent) $('histStatus').textContent = b ? 'Last backup: ' + fmtD(iso(new Date(+b))) : 'No backup yet. Export one now and then.';
  const rows = sorted().reverse(); const v = (r,k) => has(r[k]) ? r[k] : '';
  $('histBody').innerHTML = rows.slice(0, histN).map(r => `<tr data-d="${r.d}"><td>${fmtD(r.d)}</td><td class="n">${v(r,'fast')}</td><td class="n">${v(r,'alc')}</td><td class="n">${v(r,'kg')}</td><td class="n">${v(r,'fat')}</td><td class="n">${has(r.sbp)?r.sbp+'/'+r.dbp:''}</td><td>${r.s?'●':''}</td>${RUNS.map(it => `<td>${r[it.k]===0?'off':isOn(it,r.d)?'●':''}</td>`).join('')}<td>${r.odd?esc(r.odd):''}</td></tr>`).join('');
  $('moreRows').hidden = histN >= rows.length;
  $('histBody').querySelectorAll('tr').forEach(tr => tr.onclick = () => { fDate.value = tr.dataset.d; show('log') });
}
function download(name, text, type){
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const backupText = () => JSON.stringify(sorted());
const csvText = () => ['date',...FIELDS].join(',') + '\n' + sorted().map(r => [r.d,...FIELDS.map(k => has(r[k]) ? `"${String(r[k]).replace(/"/g,'""')}"` : '')].join(',')).join('\n');
function markBackedUp(msg){
  try{ localStorage.setItem(KEY + '.backup', String(Date.now())) }catch(e){}
  $('histStatus').textContent = msg; syncNote();
}
// Android's share sheet lets the owner pick where a file goes: Google Drive, Files, Gmail... Chrome will not
// share .json files, so a shared backup is a .txt file with the same contents (Restore accepts either).
// The page itself still sends nothing: the chosen app receives the file from Android.
function canShareFile(){
  try{ return !!(navigator.canShare && navigator.canShare({files:[new File(['x'], 't.txt', {type:'text/plain'})]})) }catch(e){ return false }
}
async function shareFile(name, text, type){
  const file = new File([text], name, {type});
  try{ await navigator.share({files:[file], title:name}); return true }
  catch(e){ if(e && e.name !== 'AbortError') $('histStatus').textContent = 'Could not open the share options: saved to Downloads instead.'; return e && e.name === 'AbortError' ? null : false }
}
$('shareJson').onclick = async () => {
  const r = await shareFile(`health-backup-${today()}.txt`, backupText(), 'text/plain');
  if(r === true) markBackedUp('Backup handed to the app you chose ✓');
  else if(r === false){ download(`health-backup-${today()}.json`, backupText(), 'application/json'); markBackedUp('Backup saved to Downloads ✓') }
};
$('expJson').onclick = () => { download(`health-backup-${today()}.json`, backupText(), 'application/json'); markBackedUp('Backup saved to Downloads ✓') };
$('expCsv').onclick = async () => {
  if(canShareFile()){ const r = await shareFile(`health-${today()}.csv`, csvText(), 'text/csv'); if(r !== false) return }
  download(`health-${today()}.csv`, csvText(), 'text/csv');
};
if(!canShareFile()) $('shareJson').hidden = true;
async function importFile(file, statusEl){
  if(!file) return;
  let rows; try{ rows = JSON.parse(await file.text()) }catch(e){ rows = null }
  if(!Array.isArray(rows) || !rows.length || !rows.every(r => r && /^\d{4}-\d\d-\d\d$/.test(r.d))){ statusEl.textContent = 'That file is not a Health log history or backup.'; return }
  const n = Object.keys(db).length;
  if(n && !(await ask(`Replace all ${n} days currently stored with ${rows.length} days from this file?`, 'Replace'))) return;
  const before = new Set(Object.keys(db).map(d => d.slice(0,4)));
  db = {}; rows.forEach(r => { const c = {}; FIELDS.forEach(k => { if(has(r[k])) c[k] = r[k] }); db[r.d] = Object.assign(c, {d: r.d}) });
  save(...rows.map(r => r.d), ...[...before].map(y => y + '-01-01'));
  statusEl.textContent = `Loaded ${rows.length} days ✓`;
  $('importBox').hidden = true; refresh();
}
$('impJson').onchange = e => importFile(e.target.files[0], $('histStatus'));
$('impFirst').onchange = e => importFile(e.target.files[0], $('impStatus'));

/* ---------- boot ---------- */
$('sub').textContent = new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => current==='summary' && renderSummary(), 150) });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => current==='summary' && renderSummary());
new MutationObserver(() => current==='summary' && renderSummary()).observe(document.documentElement, {attributes:true, attributeFilter:['data-theme']});
renderLog();
connect();
$('ver').textContent = `Health log ${APP_VERSION} · ${APP_DATE}`;
if('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
