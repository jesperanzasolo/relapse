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
    let n = /^=IF\(OR\(C(\d+)="",D\d+=""\),"",IF\(REGEXMATCH/.exec(c.formula);
    if (n) { // the Dec 26 schedule: failed +2, shaky +3, clean +7/+14, retired at streak 3 or after Jan 10
      const r = n[1]; const C = tab.cells['C' + r]?.value, D = String(tab.cells['D' + r]?.value || ''), E = Number(tab.cells['E' + r]?.value || 0);
      let v = '';
      if (C != null && C !== '' && D) {
        const inc = E <= 1 ? 7 : 14;
        v = /Failed/.test(D) ? C + 2 : /Shaky/.test(D) ? C + 3 : (E >= 3 || C + inc > iso2serial('2027-01-10')) ? 'Retired' : C + inc;
      }
      return { userEnteredValue: { formulaValue: c.formula }, effectiveValue: typeof v === 'number' ? { numberValue: v } : { stringValue: v }, formattedValue: typeof v === 'number' ? 'D' + v : v };
    }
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
  const typed = typeof v === 'number' ? { numberValue: v } : { stringValue: v };
  return { userEnteredValue: v === '' ? {} : typed, effectiveValue: typed, formattedValue: v === '' ? '' : String(v) };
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
      if (r.copyPaste) {
        const { source: src, destination: dst, pasteType } = r.copyPaste;
        assert.equal(pasteType, 'PASTE_FORMULA');
        const t = b.tabs.find((x) => x.sheetId === src.sheetId);
        const colL = String.fromCharCode(65 + src.startColumnIndex);
        const from = t.cells[colL + (src.startRowIndex + 1)]; const delta = dst.startRowIndex - src.startRowIndex;
        const to = colL + (dst.startRowIndex + 1);
        if (from && from.formula) t.cells[to] = { formula: from.formula.replace(/\b([A-G])(\d+)\b/g, (_, a, d) => a + (Number(d) + delta)) };
        else if (from) t.cells[to] = { value: from.value }; else delete t.cells[to];
        replies.push({});
      } else if (r.addSheet) { const sid = b.tabs.length + 10; b.tabs.unshift({ title: r.addSheet.properties.title, sheetId: sid, cells: {} }); replies.push({ addSheet: { properties: { sheetId: sid } } }); }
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
      return ok({ properties: { title: b.title }, spreadsheetUrl: 'https://x/' + m[1], sheets: [{ properties: { sheetId: tab.sheetId }, data: [{ rowData }] }] });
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

  // A Sheet whose owner changed the schedule: rows 5-6 hold a custom formula, row 7 holds
  // the text "Retired", and rows 8-30 still have the old formula prefilled. New rows must
  // copy the custom formula from the row above, not relapse's default.
  const custom = (r) => `=IF(OR(C${r}="",D${r}=""),"",IF(REGEXMATCH(D${r},"Failed"),C${r}+2,IF(REGEXMATCH(D${r},"Shaky"),C${r}+3,` +
    `IF(OR(E${r}>=3,C${r}+IF(E${r}<=1,7,14)>DATE(2027,1,10)),"Retired",C${r}+IF(E${r}<=1,7,14)))))`;
  const id5 = newBook(['Tracker']); const t5 = books[id5].tabs[0];
  const addRow = (r, slug, name, date, result, streak) => {
    setCell(t5, 'A' + r, `=HYPERLINK("https://neetcode.io/problems/${slug}/question?list=neetcode150","${name}")`, 'USER_ENTERED');
    setCell(t5, 'C' + r, iso2serial(date)); setCell(t5, 'D' + r, result); setCell(t5, 'E' + r, streak);
  };
  addRow(5, 'is-anagram', 'Valid Anagram', '2026-12-10', '✅ Clean', 2); setCell(t5, 'F5', 'Retired');
  addRow(6, 'car-fleet', 'Car Fleet', '2026-12-14', '✅ Clean', 1); setCell(t5, 'F6', custom(6), 'USER_ENTERED');
  addRow(7, 'min-stack', 'Min Stack', '2026-12-20', '⚠️ Shaky', 0); setCell(t5, 'F7', custom(7), 'USER_ENTERED');
  addRow(8, 'two-integer-sum', 'Two Sum', '2026-12-01', '✅ Clean', 1); // F8 left empty
  for (let r = 9; r <= 30; r++) setCell(t5, 'F' + r, T.nextReviewFormula(r), 'USER_ENTERED');
  // new row lands on row 9 and gets the custom formula from row 7, shifted to row 9
  const n1 = await client.log(id5, { slug: 'koko-eating-bananas', name: 'Koko Eating Bananas', result: 'failed', date: '2026-12-26' });
  assert(n1.created && n1.row === 9, JSON.stringify(n1));
  assert.equal(t5.cells.F9.formula, custom(9));
  assert.equal(n1.nextReview, '2026-12-28', 'failed comes back in 2 days under the custom rule');
  // a clean whose next review would land after Jan 10 retires under the custom rule
  const n2 = await client.log(id5, { slug: 'daily-temperatures', name: 'Daily Temperatures', result: 'clean', date: '2027-01-05' });
  assert(n2.row === 10 && n2.nextReview === 'Retired', JSON.stringify(n2));
  assert.equal(t5.cells.F10.formula, custom(10));
  // an existing row's text value stays as it is
  const n3 = await client.log(id5, { slug: 'is-anagram', result: 'clean', date: '2026-12-26' });
  assert(n3.row === 5 && n3.nextReview === 'Retired' && t5.cells.F5.value === 'Retired' && !t5.cells.F5.formula, JSON.stringify(n3) + JSON.stringify(t5.cells.F5));
  // an existing row's formula stays as it is
  await client.log(id5, { slug: 'car-fleet', result: 'shaky', date: '2026-12-26' });
  assert.equal(t5.cells.F6.formula, custom(6));
  // an existing row with an empty Next review gets the nearest formula above
  const n4 = await client.log(id5, { slug: 'two-integer-sum', result: 'shaky', date: '2026-12-26' });
  assert.equal(t5.cells.F8.formula, custom(8)); assert.equal(n4.nextReview, '2026-12-29');
  // no formula anywhere: relapse's default
  const id6 = newBook(['Tracker']);
  const n5 = await client.log(id6, { slug: 'two-integer-sum', name: 'Two Sum', result: 'failed', date: '2026-12-26' });
  assert.equal(books[id6].tabs[0].cells.F5.formula, T.nextReviewFormula(5)); assert.equal(n5.nextReview, '2026-12-27');
  // where the formula comes from
  assert.equal(T.formulaSource([6, 7, 9, 10], 8), 7);
  assert.equal(T.formulaSource([9, 10], 8), 9);
  assert.equal(T.formulaSource([], 8), 0);
  console.log('all passed;', calls.length, 'requests');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
