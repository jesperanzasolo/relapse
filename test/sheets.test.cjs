// Runs extension/sheets.js against an in-memory fake of the Google Sheets API. No network, no dependencies.
const assert = require('assert');
const vm = require('vm'); const ctx = { fetch: (...a) => global.fetch(...a), encodeURIComponent, URL, console }; vm.createContext(ctx); vm.runInContext(require('fs').readFileSync(require('path').join(__dirname, '..', 'extension', 'sheets.js'), 'utf8') + '\n;this.Tracker = Tracker;', ctx); const T = ctx.Tracker;
const iso2serial = (s) => Math.round((Date.UTC(...((p) => [p[0], p[1] - 1, p[2]])(s.split('-').map(Number))) - Date.UTC(1899, 11, 30)) / 86400000);
const books = {}; let nextId = 1; let calls = [];
function newBook(tabs) { const id = 'BOOK' + (nextId++) + 'xxxxxxxxxxxxxxxxxxxxxx'; books[id] = { title: 'My sheet', tabs: tabs.map((t, i) => ({ title: t, sheetId: i, cells: {} })) }; return id; }
const col = (a1) => a1.match(/^([A-Z]+)(\d+)$/);
function setCell(tab, a1, v, mode) {
  if (mode === 'USER_ENTERED' && typeof v === 'string') {
    if (v.startsWith('=')) return (tab.cells[a1] = { formula: v });
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return (tab.cells[a1] = { value: iso2serial(v) });
  }
  tab.cells[a1] = { value: v };
}
function evalCell(tab, a1) {
  const c = tab.cells[a1]; if (!c) return null;
  if (c.formula) {
    let m = /^=HYPERLINK\("([^"]+)","([^"]+)"\)$/.exec(c.formula);
    if (m) return { userEnteredValue: { formulaValue: c.formula }, formattedValue: m[2].replace(/""/g, '"'), hyperlink: m[1], effectiveValue: { stringValue: m[2] } };
    m = /^=IF\(OR\(C(\d+)=/.exec(c.formula);
    if (m) {
      const r = m[1]; const C = tab.cells['C' + r]?.value, D = tab.cells['D' + r]?.value, E = Number(tab.cells['E' + r]?.value || 0);
      let v = '';
      if (C != null && C !== '' && D) v = D === T.RESULTS.failed ? C + 1 : D === T.RESULTS.shaky ? C + 3 : E >= 3 ? 'Retired' : C + (E <= 1 ? 7 : 14);
      return { userEnteredValue: { formulaValue: c.formula }, effectiveValue: typeof v === 'number' ? { numberValue: v } : { stringValue: v }, formattedValue: typeof v === 'number' ? 'D' + v : v };
    }
    return { userEnteredValue: { formulaValue: c.formula }, formattedValue: '' };
  }
  const v = c.value;
  return { userEnteredValue: {}, effectiveValue: typeof v === 'number' ? { numberValue: v } : { stringValue: v }, formattedValue: v === '' ? '' : String(v) };
}
function parseRange(r) { const [t, a] = decodeURIComponent(r).split('!'); return { t, a }; }
global.fetch = async (url, opts = {}) => {
  calls.push((opts.method || 'GET') + ' ' + url.slice(0, 90));
  const u = new URL(url); const body = opts.body ? JSON.parse(opts.body) : null;
  const ok = (d) => ({ ok: true, status: 200, json: async () => d });
  const err = (s, m) => ({ ok: false, status: s, json: async () => ({ error: { message: m } }) });
  let m;
  if (u.pathname === '/v4/spreadsheets' && opts.method === 'POST') {
    const id = newBook([body.sheets[0].properties.title]); books[id].title = body.properties.title;
    return ok({ spreadsheetId: id, properties: { title: body.properties.title }, spreadsheetUrl: 'https://x/' + id, sheets: [{ properties: { sheetId: 0 } }] });
  }
  if ((m = /^\/v4\/spreadsheets\/([^/:]+)\/values:batchUpdate$/.exec(u.pathname))) {
    const b = books[m[1]];
    for (const d of body.data) {
      const { t, a } = parseRange(d.range); const tab = b.tabs.find((x) => x.title === t);
      const [s, e] = a.split(':'); const [, c0, r0] = col(s);
      d.values.forEach((row, i) => row.forEach((v, j) => setCell(tab, String.fromCharCode(c0.charCodeAt(0) + j) + (Number(r0) + i), v, body.valueInputOption)));
    }
    return ok({});
  }
  if ((m = /^\/v4\/spreadsheets\/([^/:]+)\/values\/(.+)$/.exec(u.pathname))) {
    const { t, a } = parseRange(m[2]); const tab = books[m[1]].tabs.find((x) => x.title === t);
    const ev = evalCell(tab, a); const v = ev ? (ev.effectiveValue.numberValue ?? ev.effectiveValue.stringValue) : undefined;
    return ok({ values: v === undefined || v === '' ? [] : [[v]] });
  }
  if ((m = /^\/v4\/spreadsheets\/([^/:]+):batchUpdate$/.exec(u.pathname))) {
    const b = books[m[1]]; const replies = [];
    for (const r of body.requests) {
      if (r.addSheet) { const sid = b.tabs.length + 10; b.tabs.unshift({ title: r.addSheet.properties.title, sheetId: sid, cells: {} }); replies.push({ addSheet: { properties: { sheetId: sid } } }); }
      else replies.push({});
      JSON.stringify(r); // structural only
    }
    b.lastRequests = body.requests;
    return ok({ replies });
  }
  if ((m = /^\/v4\/spreadsheets\/([^/:]+)$/.exec(u.pathname))) {
    const b = books[m[1]]; if (!b) return err(404, 'not found');
    if (u.searchParams.get('includeGridData')) {
      const { t } = parseRange(u.searchParams.get('ranges')); const tab = b.tabs.find((x) => x.title === t);
      if (!tab) return err(400, 'Unable to parse range: ' + t);
      const rows = Object.keys(tab.cells).map((k) => Number(col(k)[2])).filter((r) => r >= 5);
      const last = rows.length ? Math.max(...rows) : 4; const rowData = [];
      for (let r = 5; r <= last; r++) rowData.push({ values: 'ABCDEFG'.split('').map((c) => evalCell(tab, c + r) || {}) });
      return ok({ properties: { title: b.title }, spreadsheetUrl: 'https://x/' + m[1], sheets: [{ data: [{ rowData }] }] });
    }
    return ok({ properties: { title: b.title }, spreadsheetUrl: 'https://x/' + m[1], sheets: b.tabs.map((x) => ({ properties: { title: x.title, sheetId: x.sheetId } })) });
  }
  return err(500, 'unhandled ' + url);
};
let tokenN = 0, invalidated = 0;
const client = T.create({ getToken: async () => 'tok' + tokenN, invalidate: async () => { invalidated++; tokenN++; } });
(async () => {
  // Existing sheet shaped like his: Tracker tab with one row
  const id = newBook(['Tracker', 'How it works']);
  const tab = books[id].tabs[0];
  setCell(tab, 'A5', '=HYPERLINK("https://neetcode.io/problems/anagram-groups/question?list=neetcode150","Group Anagrams")', 'USER_ENTERED');
  setCell(tab, 'B5', 'Arrays & hashing'); setCell(tab, 'C5', iso2serial('2026-12-13')); setCell(tab, 'D5', '⚠️ Shaky'); setCell(tab, 'E5', 1);
  for (let r = 5; r <= 30; r++) setCell(tab, 'F' + r, T.nextReviewFormula(r), 'USER_ENTERED');
  setCell(tab, 'G5', 'Dec 13: tuple key');
  const c = await client.connect('https://docs.google.com/spreadsheets/d/' + id + '/edit#gid=0');
  assert(c.ok && !c.addedTab && c.id === id, 'connect existing');
  let due = await client.listDue(id, '2026-12-16');
  assert.equal(due.due.length, 1); assert.equal(due.due[0].slug, 'anagram-groups'); assert.equal(due.due[0].nextReview, '2026-12-16');
  let lk = await client.lookup(id, 'anagram-groups'); assert(lk.found && lk.row.streak === 1 && lk.row.lastAttempt === '2026-12-13');
  let r1 = await client.log(id, { slug: 'anagram-groups', result: 'clean', note: 'easy', date: '2026-12-16' });
  assert(r1.ok && !r1.created && r1.streak === 2 && r1.nextReview === '2026-12-30', JSON.stringify(r1));
  assert.equal(tab.cells.G5.value, 'Dec 16: easy Dec 13: tuple key');
  let r2 = await client.log(id, { slug: 'binary-search', name: 'Binary Search', pattern: 'Binary search', url: 'https://neetcode.io/problems/binary-search/question?list=neetcode150', result: 'failed', note: 'l <= r', date: '2026-12-16' });
  assert(r2.ok && r2.created && r2.row === 6 && r2.streak === 0 && r2.nextReview === '2026-12-17', JSON.stringify(r2));
  let r3 = await client.log(id, { slug: 'binary-search', result: 'shaky', date: '2026-12-17' });
  assert(r3.row === 6 && r3.streak === 0 && r3.nextReview === '2026-12-20', JSON.stringify(r3));
  // three cleans -> retired
  await client.log(id, { slug: 'binary-search', result: 'clean', date: '2026-12-20' });
  await client.log(id, { slug: 'binary-search', result: 'clean', date: '2026-12-27' });
  let r4 = await client.log(id, { slug: 'binary-search', result: 'clean', date: '2027-01-10' });
  assert(r4.streak === 3 && r4.nextReview === 'Retired', JSON.stringify(r4));
  due = await client.listDue(id, '2026-12-31'); assert.equal(due.due.length, 1); assert.equal(due.total, 2);
  // new user: create
  const cr = await client.createSpreadsheet(); assert(cr.ok && cr.addedTab);
  const nb = books[cr.id]; assert(nb.tabs[0].cells.A4.value === 'Problem' && nb.tabs[0].cells.F304.formula, 'template');
  assert(nb.lastRequests.length === 15, 'template requests ' + nb.lastRequests.length);
  let r5 = await client.log(cr.id, { slug: 'two-integer-sum', name: 'Two Sum', pattern: 'Arrays & hashing', result: 'clean', date: '2026-12-16' });
  assert(r5.created && r5.row === 5 && r5.nextReview === '2026-12-23', JSON.stringify(r5));
  // sheet without Tracker tab gets one
  const id3 = newBook(['Sheet1']); const c3 = await client.connect(id3); assert(c3.addedTab && books[id3].tabs[0].title === 'Tracker');
  // errors
  await assert.rejects(client.listDue('NOPEnopeNOPEnopeNOPEnope', '2026-12-16'), /Sheet not found/);
  const id4 = newBook(['Sheet1']); await assert.rejects(client.listDue(id4, '2026-12-16'), /no tab named Tracker/);
  assert.equal((await client.connect('hello')).ok, false);
  assert.equal(T.serialToIso(46371), '2026-12-15');
  console.log('all passed;', calls.length, 'requests');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
