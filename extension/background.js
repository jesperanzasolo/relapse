// Talks to the Apps Script web app. Content script, popup and settings all go through here,
// so only this file makes network requests.

const DEFAULTS = { url: '', token: '' };

async function getSettings() {
  return chrome.storage.sync.get(DEFAULTS);
}

async function call(action, extra = {}) {
  const { url, token } = await getSettings();
  if (!url || !token) {
    return { ok: false, needsSetup: true, error: 'Not set up yet. Open the extension Settings.' };
  }
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      // text/plain keeps this a "simple" request, which Apps Script handles best.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token, action, ...extra })
    });
  } catch (e) {
    return { ok: false, error: 'Could not reach the web app. Check your connection and the URL.' };
  }
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    return {
      ok: false,
      error: `Unexpected reply (HTTP ${res.status}). Check the web app URL ends in /exec and access is "Anyone".`
    };
  }
}

async function refreshBadge() {
  const r = await call('due');
  if (r && r.ok) {
    const n = r.due.length;
    await chrome.action.setBadgeText({ text: n ? String(n) : '' });
    await chrome.action.setBadgeBackgroundColor({ color: '#c62828' });
    await chrome.storage.local.set({ lastDue: r, lastDueAt: Date.now() });
  }
  return r;
}

function ensureAlarm() {
  chrome.alarms.get('due', (a) => {
    if (!a) chrome.alarms.create('due', { periodInMinutes: 60 });
  });
}

chrome.runtime.onInstalled.addListener(async (details) => {
  ensureAlarm();
  const { url, token } = await getSettings();
  if (details.reason === 'install' && (!url || !token)) chrome.runtime.openOptionsPage();
  else refreshBadge();
});

chrome.runtime.onStartup.addListener(() => {
  ensureAlarm();
  refreshBadge();
});

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === 'due') refreshBadge();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && (changes.url || changes.token)) refreshBadge();
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'api') {
    const p = msg.action === 'due' ? refreshBadge() : call(msg.action, msg.payload || {});
    p.then(async (r) => {
      if (msg.action === 'log' && r && r.ok) await refreshBadge();
      sendResponse(r);
    }).catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true; // keep the channel open for the async reply
  }
  if (msg && msg.type === 'openOptions') {
    chrome.runtime.openOptionsPage();
  }
  return false;
});
