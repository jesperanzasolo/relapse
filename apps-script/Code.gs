/**
 * relapse: Apps Script web app that turns a Google Sheet into a spaced-repetition
 * review tracker for the relapse Chrome extension.
 *
 * Setup (once), from a Google Sheet you own:
 *   1. Extensions > Apps Script. Replace the starter code with this file. Save.
 *   2. Pick "setup" in the function menu and press Run. Approve the access prompt.
 *      setup() builds the "Tracker" tab if the Sheet has none, then prints a token
 *      in the Execution log. Copy it.
 *   3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 *      Deploy and copy the web app URL (ends in /exec).
 *   4. Paste the URL and token into the extension's Settings page.
 *
 * The Sheet itself stays private. The web app answers only requests that carry the token.
 * Source and docs: https://github.com/jesperanzasolo/relapse
 */

var SHEET_NAME = 'Tracker';
var FIRST_ROW = 5;          // row 4 is the header
var NUM_COLS = 7;           // A..G
var RESULTS = {
  clean: '✅ Clean',
  shaky: '⚠️ Shaky',
  failed: '❌ Failed'
};

var HEADERS = ['Problem', 'Pattern', 'Last attempt', 'Result', 'Streak', 'Next review', 'Notes'];
var TEMPLATE_ROWS = 300;    // rows that get the dropdown and the Next review formula

// Run once from the editor. Builds the Tracker tab if needed, makes a random token and prints it.
function setup() {
  var ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName(SHEET_NAME)) buildTracker_(ss);
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
  PropertiesService.getScriptProperties().setProperty('TOKEN', token);
  Logger.log('Your token: ' + token);
  return token;
}

// Run if you ever need to see the token again.
function showToken() {
  Logger.log('Your token: ' + PropertiesService.getScriptProperties().getProperty('TOKEN'));
}

function doGet() {
  return json_({ ok: true, message: 'relapse is running. Use the extension to talk to it.' });
}

function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var token = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!token) return json_({ ok: false, error: 'No token set. Run setup() in the Apps Script editor.' });
    if (req.token !== token) return json_({ ok: false, error: 'Wrong token. Check the extension settings.' });

    switch (req.action) {
      case 'ping':   return json_({ ok: true, sheetUrl: SpreadsheetApp.getActive().getUrl() });
      case 'due':    return json_(listDue_());
      case 'lookup': return json_(lookup_(req.slug));
      case 'log':    return json_(log_(req));
      default:       return json_({ ok: false, error: 'Unknown action' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

// ---------- actions ----------

function lookup_(slug) {
  if (!slug) return { ok: false, error: 'Missing slug' };
  var rows = readRows_();
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].slug === slug) return { ok: true, found: true, row: publicRow_(rows[i]) };
  }
  return { ok: true, found: false };
}

function log_(req) {
  var key = String(req.result || '').toLowerCase();
  var label = RESULTS[key];
  if (!label) return { ok: false, error: 'Result must be clean, shaky or failed' };
  if (!req.slug) return { ok: false, error: 'Missing slug' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(req.date || '')) return { ok: false, error: 'Date must be YYYY-MM-DD' };

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getSheet_();
    var rows = readRows_();
    var existing = null;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].slug === req.slug) { existing = rows[i]; break; }
    }

    var note = String(req.note || '').trim();
    var datePrefix = shortDate_(req.date);
    var r, streak, created = false;

    if (existing) {
      r = existing.row;
      var old = Number(existing.streak) || 0;
      streak = key === 'clean' ? old + 1 : key === 'failed' ? 0 : old;
      if (req.pattern) sheet.getRange(r, 2).setValue(req.pattern);
      if (note) {
        var prev = String(existing.why || '').trim();
        sheet.getRange(r, 7).setValue(datePrefix + ': ' + note + (prev ? ' ' + prev : ''));
      }
    } else {
      r = firstEmptyRow_(sheet);
      created = true;
      streak = key === 'clean' ? 1 : 0;
      var url = req.url || ('https://neetcode.io/problems/' + req.slug + '/question?list=neetcode150');
      var name = req.name || titleFromSlug_(req.slug);
      sheet.getRange(r, 1).setFormula('=HYPERLINK("' + esc_(url) + '","' + esc_(name) + '")');
      sheet.getRange(r, 2).setValue(req.pattern || '');
      sheet.getRange(r, 7).setValue(note ? datePrefix + ': ' + note : '');
      sheet.getRange(r, 6).setFormula(nextReviewFormula_(r));
    }

    var tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
    sheet.getRange(r, 3).setValue(Utilities.parseDate(req.date, tz, 'yyyy-MM-dd')).setNumberFormat('mmm d');
    sheet.getRange(r, 4).setValue(label);
    sheet.getRange(r, 5).setValue(streak);
    if (!sheet.getRange(r, 6).getFormula()) sheet.getRange(r, 6).setFormula(nextReviewFormula_(r));

    SpreadsheetApp.flush();
    var next = sheet.getRange(r, 6).getValue();
    return {
      ok: true,
      created: created,
      row: r,
      result: label,
      streak: streak,
      nextReview: isDate_(next) ? isoDate_(next) : String(next)
    };
  } finally {
    lock.releaseLock();
  }
}

function listDue_() {
  var tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var rows = readRows_();
  var due = [], upcoming = [];
  rows.forEach(function (x) {
    if (!(isDate_(x.next))) return;
    var n = isoDate_(x.next);
    var item = publicRow_(x);
    if (n <= today) due.push(item); else upcoming.push(item);
  });
  var rank = function (x) { return x.result === RESULTS.failed ? 0 : x.result === RESULTS.shaky ? 1 : 2; };
  due.sort(function (a, b) { return rank(a) - rank(b) || (a.nextReview < b.nextReview ? -1 : 1); });
  upcoming.sort(function (a, b) { return a.nextReview < b.nextReview ? -1 : a.nextReview > b.nextReview ? 1 : 0; });
  return {
    ok: true,
    today: today,
    due: due,
    upcoming: upcoming.slice(0, 5),
    total: rows.length,
    sheetUrl: SpreadsheetApp.getActive().getUrl()
  };
}

// ---------- sheet template ----------

// Lays out an empty Tracker tab: summary cells, header row, result dropdown,
// Next review formula and highlighting for due rows.
function buildTracker_(ss) {
  var sheet = ss.getSheets().length === 1 && ss.getSheets()[0].getLastRow() === 0
    ? ss.getSheets()[0].setName(SHEET_NAME)
    : ss.insertSheet(SHEET_NAME, 0);
  var last = FIRST_ROW + TEMPLATE_ROWS - 1;

  sheet.getRange('A1:B2').setValues([['Today', '=TODAY()'], ['Due now', '=COUNTIFS(F' + FIRST_ROW + ':F,"<="&TODAY())']]);
  sheet.getRange('A1:A2').setFontWeight('bold');
  sheet.getRange('B1').setNumberFormat('ddd, mmm d');

  sheet.getRange(FIRST_ROW - 1, 1, 1, NUM_COLS).setValues([HEADERS])
    .setFontWeight('bold').setFontColor('#ffffff').setBackground('#37474f');
  sheet.setFrozenRows(FIRST_ROW - 1);

  var formulas = [];
  for (var r = FIRST_ROW; r <= last; r++) formulas.push([nextReviewFormula_(r)]);
  sheet.getRange(FIRST_ROW, 6, TEMPLATE_ROWS, 1).setFormulas(formulas);
  sheet.getRange(FIRST_ROW, 3, TEMPLATE_ROWS, 1).setNumberFormat('mmm d');
  sheet.getRange(FIRST_ROW, 6, TEMPLATE_ROWS, 1).setNumberFormat('mmm d');
  sheet.getRange(FIRST_ROW, 7, TEMPLATE_ROWS, 1).setWrap(true);

  var results = [RESULTS.clean, RESULTS.shaky, RESULTS.failed];
  sheet.getRange(FIRST_ROW, 4, TEMPLATE_ROWS, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(results, true).setAllowInvalid(false).build());

  var d = sheet.getRange(FIRST_ROW, 4, TEMPLATE_ROWS, 1);
  var f = sheet.getRange(FIRST_ROW, 6, TEMPLATE_ROWS, 1);
  sheet.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(RESULTS.clean).setBackground('#d9ead3').setRanges([d]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(RESULTS.shaky).setBackground('#fff2cc').setRanges([d]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(RESULTS.failed).setBackground('#f4cccc').setRanges([d]).build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=AND(ISNUMBER($F' + FIRST_ROW + '),$F' + FIRST_ROW + '<=TODAY())')
      .setFontColor('#c62828').setBold(true).setRanges([f]).build()
  ]);

  sheet.setColumnWidth(1, 300);
  sheet.setColumnWidth(2, 150);
  sheet.setColumnWidths(3, 4, 100);
  sheet.setColumnWidth(7, 480);
  return sheet;
}

// ---------- helpers ----------

function getSheet_() {
  var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('No tab named ' + SHEET_NAME);
  return sheet;
}

function readRows_() {
  var sheet = getSheet_();
  var last = sheet.getLastRow();
  if (last < FIRST_ROW) return [];
  var n = last - FIRST_ROW + 1;
  var range = sheet.getRange(FIRST_ROW, 1, n, NUM_COLS);
  var values = range.getValues();
  var formulas = sheet.getRange(FIRST_ROW, 1, n, 1).getFormulas();
  var rich = sheet.getRange(FIRST_ROW, 1, n, 1).getRichTextValues();
  var out = [];
  for (var i = 0; i < n; i++) {
    var name = String(values[i][0] || '').trim();
    if (!name) continue;
    var url = '';
    var m = /HYPERLINK\(\s*"([^"]+)"/i.exec(formulas[i][0] || '');
    if (m) url = m[1];
    if (!url && rich[i][0]) url = rich[i][0].getLinkUrl() || '';
    out.push({
      row: FIRST_ROW + i,
      name: name,
      url: url,
      slug: slugFromUrl_(url),
      pattern: values[i][1],
      last: values[i][2],
      result: values[i][3],
      streak: values[i][4],
      next: values[i][5],
      why: values[i][6]
    });
  }
  return out;
}

function publicRow_(x) {
  return {
    row: x.row,
    name: x.name,
    url: x.url,
    slug: x.slug,
    pattern: x.pattern,
    lastAttempt: isDate_(x.last) ? isoDate_(x.last) : String(x.last || ''),
    result: x.result,
    streak: x.streak,
    nextReview: isDate_(x.next) ? isoDate_(x.next) : String(x.next || '')
  };
}

function firstEmptyRow_(sheet) {
  var last = Math.max(sheet.getLastRow(), FIRST_ROW);
  var col = sheet.getRange(FIRST_ROW, 1, last - FIRST_ROW + 1, 1).getValues();
  for (var i = 0; i < col.length; i++) {
    if (String(col[i][0]).trim() === '') return FIRST_ROW + i;
  }
  return last + 1;
}

function nextReviewFormula_(r) {
  return '=IF(OR(C' + r + '="",D' + r + '=""),"",IF(D' + r + '="' + RESULTS.failed + '",C' + r + '+1,' +
    'IF(D' + r + '="' + RESULTS.shaky + '",C' + r + '+3,IF(E' + r + '>=3,"Retired",C' + r +
    '+IF(E' + r + '<=1,7,14)))))';
}

function slugFromUrl_(url) {
  var m = /neetcode\.io\/problems\/([^\/?#]+)/i.exec(url || '');
  return m ? m[1].toLowerCase() : '';
}

function titleFromSlug_(slug) {
  return slug.split('-').map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(' ');
}

function isoDate_(d) {
  return Utilities.formatDate(d, SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyy-MM-dd');
}

function shortDate_(iso) {
  var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var p = iso.split('-');
  return months[Number(p[1]) - 1] + ' ' + Number(p[2]);
}

function esc_(s) {
  return String(s).replace(/"/g, '""');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function isDate_(x) {
  return Object.prototype.toString.call(x) === '[object Date]' && !isNaN(x.getTime());
}
