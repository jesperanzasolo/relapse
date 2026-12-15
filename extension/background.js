// Service worker. Owns Google sign-in and every network request; the content script,
// popup and settings page all send it messages.
importScripts('sheets.js');

const SETTINGS = { spreadsheetId: '', sheetTitle: '', sheetUrl: '' };

function clientIdMissing() {
  const id = (chrome.runtime.getManifest().oauth2 || {}).client_id || '';
  return !id || id.startsWith('YOUR_');
}

async function getToken(interactive) {
  if (clientIdMissing()) {
    throw new Tracker.SheetsError('Add your OAuth client ID to extension/manifest.json first (see the README).', { needsSetup: true });
  }
  try {
    const r = await chrome.identity.getAuthToken({ interactive });
    const token = typeof r === 'string' ? r : r && r.token;
    if (!token) throw new Error('no token');
    return token;
  } catch (e) {
    throw new Tracker.SheetsError(
      interactive ? `Google sign-in didn't finish: ${e.message || e}` : 'Not signed in. Sign in with Google in relapse settings.',
      { needsSignIn: true }
    );
  }
}

const sheets = Tracker.create({
  getToken: () => getToken(false),
  invalidate: (token) => chrome.identity.removeCachedAuthToken({ token })
});

function todayIso() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function requireSheet() {
  const s = await chrome.storage.sync.get(SETTINGS);
  if (!s.spreadsheetId) throw new Tracker.SheetsError('Pick your tracker Sheet in relapse settings.', { needsSetup: true });
  return s.spreadsheetId;
}

async function saveSheet(r) {
  await chrome.storage.sync.set({ spreadsheetId: r.id, sheetTitle: r.title, sheetUrl: r.url });
  return r;
}

async function signedIn() {
  if (clientIdMissing()) return false;
  try { await getToken(false); return true; } catch (e) { return false; }
}

const actions = {
  async status() {
    const s = await chrome.storage.sync.get(SETTINGS);
    return { ok: true, clientIdMissing: clientIdMissing(), signedIn: await signedIn(), ...s };
  },
  async signin() {
    await getToken(true);
    refreshBadge();
    return { ok: true };
  },
  async signout() {
    let token = null;
    try { token = await getToken(false); } catch (e) { /* already signed out */ }
    if (token) {
      await chrome.identity.removeCachedAuthToken({ token });
      await fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `token=${encodeURIComponent(token)}`
      }).catch(() => {});
    }
    if (chrome.identity.clearAllCachedAuthTokens) await chrome.identity.clearAllCachedAuthTokens();
    await chrome.storage.local.remove(['lastDue', 'lastDueAt']);
    await chrome.action.setBadgeText({ text: '' });
    return { ok: true };
  },
  async connect({ sheet }) {
    const r = await sheets.connect(sheet);
    if (r.ok) { await saveSheet(r); refreshBadge(); }
    return r;
  },
  async create({ title }) {
    const r = await saveSheet(await sheets.createSpreadsheet(title));
    refreshBadge();
    return r;
  },
  async disconnect() {
    await chrome.storage.sync.set(SETTINGS);
    await chrome.storage.local.remove(['lastDue', 'lastDueAt']);
    await chrome.action.setBadgeText({ text: '' });
    return { ok: true };
  },
  async due() { return refreshBadge(); },
  async lookup({ slug }) { return sheets.lookup(await requireSheet(), slug); },
  async log(req) {
    const r = await sheets.log(await requireSheet(), req);
    if (r.ok) refreshBadge();
    return r;
  }
};

async function run(action, payload) {
  const fn = actions[action];
  if (!fn) return { ok: false, error: 'Unknown action' };
  try {
    return await fn(payload || {});
  } catch (e) {
    return { ok: false, error: e.message || String(e), needsSetup: !!(e.needsSetup || e.needsSignIn) };
  }
}

async function refreshBadge() {
  let r;
  try {
    r = await sheets.listDue(await requireSheet(), todayIso());
  } catch (e) {
    return { ok: false, error: e.message || String(e), needsSetup: !!(e.needsSetup || e.needsSignIn) };
  }
  const n = r.due.length;
  await chrome.action.setBadgeText({ text: n ? String(n) : '' });
  await chrome.action.setBadgeBackgroundColor({ color: '#c62828' });
  await chrome.storage.local.set({ lastDue: r, lastDueAt: Date.now() });
  return r;
}

function ensureAlarm() {
  chrome.alarms.get('due', (a) => {
    if (!a) chrome.alarms.create('due', { periodInMinutes: 60 });
  });
}

chrome.runtime.onInstalled.addListener(async (details) => {
  ensureAlarm();
  const { spreadsheetId } = await chrome.storage.sync.get(SETTINGS);
  if (details.reason === 'install' && !spreadsheetId) chrome.runtime.openOptionsPage();
  else refreshBadge();
});

chrome.runtime.onStartup.addListener(() => {
  ensureAlarm();
  refreshBadge();
});

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === 'due') refreshBadge();
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'api') {
    run(msg.action, msg.payload).then(sendResponse);
    return true; // keep the channel open for the async reply
  }
  if (msg && msg.type === 'openOptions') chrome.runtime.openOptionsPage();
  return false;
});
