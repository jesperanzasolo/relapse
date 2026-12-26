// Google Sheets client and tracker logic. Loaded by the service worker with importScripts.
// Everything here talks to the Sheets API with the signed-in user's own token.
/* exported Tracker */

const Tracker = (() => {
  const API = 'https://sheets.googleapis.com/v4/spreadsheets';
  const TAB = 'Tracker';
  const FIRST_ROW = 5; // row 4 is the header
  const TEMPLATE_ROWS = 300;
  const HEADERS = ['Problem', 'Pattern', 'Last attempt', 'Result', 'Streak', 'Next review', 'Notes'];
  const RESULTS = { clean: '✅ Clean', shaky: '⚠️ Shaky', failed: '❌ Failed' };

  class SheetsError extends Error {
    constructor(message, extra = {}) { super(message); Object.assign(this, extra); }
  }

  // auth: { getToken(): Promise<string>, invalidate(token): Promise<void> }
  function create(auth) {
    async function request(url, { method = 'GET', body } = {}, retried = false) {
      const token = await auth.getToken();
      let res;
      try {
        res = await fetch(url, {
          method,
          headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
          body: body ? JSON.stringify(body) : undefined
        });
      } catch (e) {
        throw new SheetsError('Could not reach Google Sheets. Check your connection.');
      }
      if (res.status === 401 && !retried) {
        await auth.invalidate(token);
        return request(url, { method, body }, true);
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = (data.error && data.error.message) || `HTTP ${res.status}`;
        if (res.status === 401) throw new SheetsError('Your Google sign-in expired. Sign in again in relapse settings.', { needsSignIn: true });
        if (res.status === 403) throw new SheetsError('Google refused access to this Sheet. Make sure you can edit it with the account you signed in with.');
        if (res.status === 404) throw new SheetsError('Sheet not found. Connect it again in relapse settings.', { needsSetup: true });
        if (/Unable to parse range/i.test(msg)) throw new SheetsError(`This Sheet has no tab named ${TAB}. Reconnect it in relapse settings to add one.`, { needsSetup: true });
        throw new SheetsError(`Google Sheets error: ${msg}`);
      }
      return data;
    }

    const range = (a1) => encodeURIComponent(`${TAB}!${a1}`);

    // ---------- reading ----------

    async function readRows(id) {
      const fields = 'properties(title),spreadsheetUrl,sheets(properties(sheetId),data(rowData(values(userEnteredValue,effectiveValue,formattedValue,hyperlink,textFormatRuns))))';
      const data = await request(`${API}/${id}?includeGridData=true&ranges=${range(`A${FIRST_ROW}:G`)}&fields=${encodeURIComponent(fields)}`);
      const sheet = (data.sheets || [])[0] || {};
      const rowData = (sheet.data || [])[0]?.rowData || [];
      const rows = [];
      const formulaRows = []; // rows whose Next review cell holds a formula, named or not
      let firstEmpty = null;
      rowData.forEach((r, i) => {
        const v = r.values || [];
        const name = text(v[0]);
        const rowNum = FIRST_ROW + i;
        if (isFormula(v[5])) formulaRows.push(rowNum);
        if (!name) { if (firstEmpty === null) firstEmpty = rowNum; return; }
        const url = linkOf(v[0]);
        rows.push({
          row: rowNum,
          name,
          url,
          slug: slugFromUrl(url),
          pattern: text(v[1]),
          last: dateOf(v[2]),
          result: text(v[3]),
          streak: numberOf(v[4]),
          next: dateOf(v[5]),
          hasNextFormula: isFormula(v[5]),
          nextEmpty: isBlank(v[5]),
          notes: text(v[6])
        });
      });
      if (firstEmpty === null) firstEmpty = FIRST_ROW + rowData.length;
      return {
        rows, firstEmpty, formulaRows, sheetId: sheet.properties ? sheet.properties.sheetId : undefined,
        url: data.spreadsheetUrl, title: data.properties && data.properties.title
      };
    }

    function publicRow(x) {
      return {
        row: x.row, name: x.name, url: x.url, slug: x.slug, pattern: x.pattern,
        lastAttempt: x.last, result: x.result, streak: x.streak, nextReview: x.next
      };
    }

    async function listDue(id, today) {
      const { rows, url } = await readRows(id);
      const due = [], upcoming = [];
      rows.forEach((x) => {
        if (!isIso(x.next)) return;
        (x.next <= today ? due : upcoming).push(publicRow(x));
      });
      const rank = (x) => (x.result === RESULTS.failed ? 0 : x.result === RESULTS.shaky ? 1 : 2);
      due.sort((a, b) => rank(a) - rank(b) || (a.nextReview < b.nextReview ? -1 : 1));
      upcoming.sort((a, b) => (a.nextReview < b.nextReview ? -1 : a.nextReview > b.nextReview ? 1 : 0));
      return { ok: true, today, due, upcoming: upcoming.slice(0, 5), total: rows.length, sheetUrl: url };
    }

    async function lookup(id, slug) {
      if (!slug) return { ok: false, error: 'Missing problem' };
      const { rows } = await readRows(id);
      const x = rows.find((r) => r.slug === slug);
      return x ? { ok: true, found: true, row: publicRow(x) } : { ok: true, found: false };
    }

    // ---------- writing ----------

    async function log(id, req) {
      const key = String(req.result || '').toLowerCase();
      const label = RESULTS[key];
      if (!label) return { ok: false, error: 'Result must be clean, shaky or failed' };
      if (!req.slug) return { ok: false, error: 'Missing problem' };
      if (!isIso(req.date)) return { ok: false, error: 'Date must be YYYY-MM-DD' };

      const { rows, firstEmpty, formulaRows, sheetId } = await readRows(id);
      const existing = rows.find((r) => r.slug === req.slug);
      const note = String(req.note || '').trim();
      const prefix = shortDate(req.date);
      const raw = [], entered = [];
      let r, streak, nextFrom = null; // nextFrom: row to copy the Next review formula from, or 0 for the default

      if (existing) {
        r = existing.row;
        const old = Number(existing.streak) || 0;
        streak = key === 'clean' ? old + 1 : key === 'failed' ? 0 : old;
        if (req.pattern) raw.push(cell(`B${r}`, req.pattern));
        if (note) raw.push(cell(`G${r}`, `${prefix}: ${note}${existing.notes ? ' ' + existing.notes : ''}`));
        // Leave the Sheet's own Next review value alone (a formula, or text such as
        // "Retired"). Only an empty cell gets a formula.
        if (existing.nextEmpty) nextFrom = formulaSource(formulaRows, r);
      } else {
        r = firstEmpty;
        streak = key === 'clean' ? 1 : 0;
        const url = req.url || `https://neetcode.io/problems/${req.slug}/question?list=neetcode150`;
        const name = req.name || titleFromSlug(req.slug);
        entered.push(cell(`A${r}`, `=HYPERLINK("${esc(url)}","${esc(name)}")`));
        nextFrom = formulaSource(formulaRows, r);
        raw.push(cell(`B${r}`, req.pattern || ''));
        raw.push(cell(`G${r}`, note ? `${prefix}: ${note}` : ''));
      }
      entered.push(cell(`C${r}`, req.date));
      raw.push(cell(`D${r}`, label));
      raw.push(cell(`E${r}`, streak));

      await request(`${API}/${id}/values:batchUpdate`, { method: 'POST', body: { valueInputOption: 'RAW', data: raw } });
      if (nextFrom === 0 || (nextFrom && sheetId === undefined)) entered.push(cell(`F${r}`, nextReviewFormula(r)));
      await request(`${API}/${id}/values:batchUpdate`, { method: 'POST', body: { valueInputOption: 'USER_ENTERED', data: entered } });
      if (nextFrom && sheetId !== undefined) {
        // Same as dragging the formula down in Sheets: row references shift to the new row,
        // so the Sheet's own schedule (whatever it is) carries over.
        const col = 5; // F
        await request(`${API}/${id}:batchUpdate`, {
          method: 'POST',
          body: { requests: [{ copyPaste: {
            source: { sheetId, startRowIndex: nextFrom - 1, endRowIndex: nextFrom, startColumnIndex: col, endColumnIndex: col + 1 },
            destination: { sheetId, startRowIndex: r - 1, endRowIndex: r, startColumnIndex: col, endColumnIndex: col + 1 },
            pasteType: 'PASTE_FORMULA', pasteOrientation: 'NORMAL'
          } }] }
        });
      }

      const back = await request(`${API}/${id}/values/${range(`F${r}`)}?valueRenderOption=UNFORMATTED_VALUE`);
      const next = ((back.values || [])[0] || [])[0];
      return {
        ok: true, created: !existing, row: r, result: label, streak,
        nextReview: typeof next === 'number' ? serialToIso(next) : String(next == null ? '' : next)
      };
    }

    // ---------- connecting and creating ----------

    async function connect(input) {
      const id = parseSpreadsheetId(input);
      if (!id) return { ok: false, error: 'Paste the link to a Google Sheet (it contains /spreadsheets/d/).' };
      const meta = await request(`${API}/${id}?fields=${encodeURIComponent('properties(title),spreadsheetUrl,sheets(properties(sheetId,title))')}`);
      let added = false;
      if (!(meta.sheets || []).some((s) => s.properties.title === TAB)) {
        const res = await request(`${API}/${id}:batchUpdate`, {
          method: 'POST', body: { requests: [{ addSheet: { properties: { title: TAB, index: 0, gridProperties: { frozenRowCount: FIRST_ROW - 1 } } } }] }
        });
        await applyTemplate(id, res.replies[0].addSheet.properties.sheetId);
        added = true;
      }
      return { ok: true, id, title: meta.properties.title, url: meta.spreadsheetUrl, addedTab: added };
    }

    async function createSpreadsheet(title) {
      const s = await request(API, {
        method: 'POST',
        body: {
          properties: { title: title || 'relapse review tracker' },
          sheets: [{ properties: { title: TAB, gridProperties: { frozenRowCount: FIRST_ROW - 1, columnCount: HEADERS.length } } }]
        }
      });
      await applyTemplate(s.spreadsheetId, s.sheets[0].properties.sheetId);
      return { ok: true, id: s.spreadsheetId, title: s.properties.title, url: s.spreadsheetUrl, addedTab: true };
    }

    async function applyTemplate(id, sheetId) {
      const last = FIRST_ROW + TEMPLATE_ROWS - 1;
      const formulas = [];
      for (let r = FIRST_ROW; r <= last; r++) formulas.push([nextReviewFormula(r)]);
      await request(`${API}/${id}/values:batchUpdate`, {
        method: 'POST',
        body: {
          valueInputOption: 'USER_ENTERED',
          data: [
            { range: `${TAB}!A1:B2`, values: [['Today', '=TODAY()'], ['Due now', `=COUNTIFS(F${FIRST_ROW}:F,"<="&TODAY())`]] },
            { range: `${TAB}!A${FIRST_ROW - 1}:G${FIRST_ROW - 1}`, values: [HEADERS] },
            { range: `${TAB}!F${FIRST_ROW}:F${last}`, values: formulas }
          ]
        }
      });
      const grid = (r0, r1, c0, c1) => ({ sheetId, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c0, endColumnIndex: c1 });
      const rgb = (hex) => ({ red: parseInt(hex.slice(1, 3), 16) / 255, green: parseInt(hex.slice(3, 5), 16) / 255, blue: parseInt(hex.slice(5, 7), 16) / 255 });
      const data = (c) => grid(FIRST_ROW - 1, last, c, c + 1);
      const fill = (text, hex, index) => ({
        addConditionalFormatRule: { index, rule: { ranges: [data(3)], booleanRule: { condition: { type: 'TEXT_EQ', values: [{ userEnteredValue: text }] }, format: { backgroundColor: rgb(hex) } } } }
      });
      const width = (c0, c1, px) => ({ updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: c0, endIndex: c1 }, properties: { pixelSize: px }, fields: 'pixelSize' } });
      const dateFmt = (c, pattern) => ({ repeatCell: { range: c, cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern } } }, fields: 'userEnteredFormat.numberFormat' } });
      await request(`${API}/${id}:batchUpdate`, {
        method: 'POST',
        body: {
          requests: [
            { repeatCell: { range: grid(0, 2, 0, 1), cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } },
            dateFmt(grid(0, 1, 1, 2), 'ddd, mmm d'),
            {
              repeatCell: {
                range: grid(FIRST_ROW - 2, FIRST_ROW - 1, 0, HEADERS.length),
                cell: { userEnteredFormat: { backgroundColor: rgb('#37474f'), textFormat: { bold: true, foregroundColor: rgb('#ffffff') } } },
                fields: 'userEnteredFormat(backgroundColor,textFormat)'
              }
            },
            dateFmt(data(2), 'mmm d'),
            dateFmt(data(5), 'mmm d'),
            { repeatCell: { range: data(6), cell: { userEnteredFormat: { wrapStrategy: 'WRAP' } }, fields: 'userEnteredFormat.wrapStrategy' } },
            {
              setDataValidation: {
                range: data(3),
                rule: { condition: { type: 'ONE_OF_LIST', values: Object.values(RESULTS).map((v) => ({ userEnteredValue: v })) }, strict: true, showCustomUi: true }
              }
            },
            fill(RESULTS.clean, '#d9ead3', 0),
            fill(RESULTS.shaky, '#fff2cc', 1),
            fill(RESULTS.failed, '#f4cccc', 2),
            {
              addConditionalFormatRule: {
                index: 3,
                rule: {
                  ranges: [data(5)],
                  booleanRule: {
                    condition: { type: 'CUSTOM_FORMULA', values: [{ userEnteredValue: `=AND(ISNUMBER($F${FIRST_ROW}),$F${FIRST_ROW}<=TODAY())` }] },
                    format: { textFormat: { bold: true, foregroundColor: rgb('#c62828') } }
                  }
                }
              }
            },
            width(0, 1, 300), width(1, 2, 150), width(2, 6, 100), width(6, 7, 480)
          ]
        }
      });
    }

    return { listDue, lookup, log, connect, createSpreadsheet, readRows };
  }

  // ---------- pure helpers ----------

  function cell(a1, value) { return { range: `${TAB}!${a1}`, values: [[value]] }; }
  function text(c) { return c && c.formattedValue != null ? String(c.formattedValue).trim() : ''; }
  function numberOf(c) {
    const n = c && c.effectiveValue && c.effectiveValue.numberValue;
    return typeof n === 'number' ? n : (Number(text(c)) || 0);
  }
  function dateOf(c) {
    const n = c && c.effectiveValue && c.effectiveValue.numberValue;
    return typeof n === 'number' ? serialToIso(n) : text(c);
  }
  function linkOf(c) {
    if (!c) return '';
    if (c.hyperlink) return c.hyperlink;
    const f = c.userEnteredValue && c.userEnteredValue.formulaValue;
    const m = f && /HYPERLINK\(\s*"([^"]+)"/i.exec(f);
    if (m) return m[1];
    const run = (c.textFormatRuns || []).find((t) => t.format && t.format.link && t.format.link.uri);
    return run ? run.format.link.uri : '';
  }
  function slugFromUrl(url) {
    const m = /neetcode\.io\/problems\/([^/?#]+)/i.exec(url || '');
    return m ? m[1].toLowerCase() : '';
  }
  function parseSpreadsheetId(input) {
    const s = String(input || '').trim();
    const m = /\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/.exec(s);
    if (m) return m[1];
    return /^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : '';
  }
  // Sheets counts days from 1899-12-30.
  function serialToIso(n) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  // The nearest row above `row` with a Next review formula, else the nearest below,
  // else 0, meaning "use relapse's default formula".
  function formulaSource(formulaRows, row) {
    let above = 0, below = 0;
    for (const f of formulaRows) {
      if (f < row && f > above) above = f;
      if (f > row && (!below || f < below)) below = f;
    }
    return above || below || 0;
  }
  function isFormula(c) { return !!(c && c.userEnteredValue && c.userEnteredValue.formulaValue); }
  function isBlank(c) {
    if (!c) return true;
    const u = c.userEnteredValue;
    const hasValue = u && Object.keys(u).some((k) => u[k] !== '' && u[k] != null);
    return !hasValue && !c.formattedValue;
  }
  function isIso(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || ''); }
  function shortDate(iso) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const p = iso.split('-');
    return `${months[Number(p[1]) - 1]} ${Number(p[2])}`;
  }
  function titleFromSlug(slug) { return slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '); }
  function esc(s) { return String(s).replace(/"/g, '""'); }
  function nextReviewFormula(r) {
    return `=IF(OR(C${r}="",D${r}=""),"",IF(D${r}="${RESULTS.failed}",C${r}+1,IF(D${r}="${RESULTS.shaky}",C${r}+3,` +
      `IF(E${r}>=3,"Retired",C${r}+IF(E${r}<=1,7,14)))))`;
  }

  return { create, SheetsError, parseSpreadsheetId, serialToIso, nextReviewFormula, formulaSource, RESULTS, TAB };
})();

if (typeof module !== 'undefined') module.exports = Tracker;
