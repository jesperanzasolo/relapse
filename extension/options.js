const $ = (id) => document.getElementById(id);

function api(action, payload) {
  return new Promise((resolve) =>
    chrome.runtime.sendMessage({ type: 'api', action, payload }, (r) => resolve(r || { ok: false, error: 'No reply' }))
  );
}

function say(text, cls = '') {
  $('status').className = cls;
  $('status').textContent = text;
}

async function busy(button, fn) {
  const buttons = document.querySelectorAll('button');
  buttons.forEach((b) => (b.disabled = true));
  try { return await fn(); } finally { buttons.forEach((b) => (b.disabled = false)); }
}

async function render() {
  const s = await api('status');
  $('needsClientId').hidden = !s.clientIdMissing;
  $('account').hidden = !!s.clientIdMissing;
  $('signedOut').hidden = !!s.signedIn;
  $('signedIn').hidden = !s.signedIn;
  $('sheetSection').hidden = !s.signedIn;
  const has = !!s.spreadsheetId;
  $('current').hidden = !has;
  $('choose').hidden = has;
  if (has) {
    $('sheetLink').textContent = s.sheetTitle || 'your Sheet';
    $('sheetLink').href = s.sheetUrl || `https://docs.google.com/spreadsheets/d/${s.spreadsheetId}/edit`;
  }
  return s;
}

function done(r, okText) {
  if (r.ok) say(okText, 'ok'); else say(r.error || 'Something went wrong.', 'err');
  return render();
}

$('signin').addEventListener('click', () => busy(null, async () => {
  say('Opening Google sign-in…');
  done(await api('signin'), 'Signed in. Now pick your tracker Sheet.');
}));

$('signout').addEventListener('click', () => busy(null, async () => {
  done(await api('signout'), 'Signed out.');
}));

$('connect').addEventListener('click', () => busy(null, async () => {
  say('Connecting…');
  const r = await api('connect', { sheet: $('sheetInput').value });
  done(r, r.addedTab ? 'Connected. Added a Tracker tab to your Sheet.' : 'Connected to your Sheet. You\'re all set.');
}));

$('create').addEventListener('click', () => busy(null, async () => {
  say('Creating your Sheet…');
  done(await api('create', {}), 'Created your tracker Sheet. You\'re all set.');
}));

$('disconnect').addEventListener('click', () => busy(null, async () => {
  await api('disconnect');
  say('');
  render();
}));

render();
