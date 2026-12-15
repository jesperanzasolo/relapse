const $ = (id) => document.getElementById(id);
let sheetUrl = '';

function api(action, payload) {
  return new Promise((resolve) =>
    chrome.runtime.sendMessage({ type: 'api', action, payload }, (r) => resolve(r || { ok: false, error: 'No reply' }))
  );
}

function parse(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function nice(iso) {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? parse(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : iso;
}

function icon(result) {
  if (/Failed/.test(result)) return '❌';
  if (/Shaky/.test(result)) return '⚠️';
  if (/Clean/.test(result)) return '✅';
  return '•';
}

function item(x, today, isDue) {
  const li = document.createElement('li');
  const ic = document.createElement('span'); ic.className = 'icon'; ic.textContent = icon(x.result);
  const main = document.createElement('div'); main.className = 'main';
  const name = document.createElement('div'); name.className = 'name'; name.textContent = x.name;
  const meta = document.createElement('div'); meta.className = 'meta';
  meta.textContent = `${x.pattern || ''}${x.pattern ? ' · ' : ''}streak ${x.streak || 0}`;
  main.append(name, meta);
  const when = document.createElement('span'); when.className = 'when';
  if (isDue) {
    const days = Math.round((parse(today) - parse(x.nextReview)) / 86400000);
    when.textContent = days <= 0 ? 'today' : `${days}d late`;
    if (days > 0) when.classList.add('late');
  } else {
    when.textContent = nice(x.nextReview);
  }
  li.append(ic, main, when);
  li.title = x.url || '';
  li.addEventListener('click', () => { if (x.url) chrome.tabs.create({ url: x.url }); });
  return li;
}

function render(r) {
  const due = $('due'), up = $('upcoming');
  due.replaceChildren(); up.replaceChildren();
  $('msg').className = 'muted';
  if (!r || !r.ok) {
    $('msg').className = 'err';
    $('msg').textContent = (r && r.error) || 'Could not load.';
    if (r && r.needsSetup) {
      const a = document.createElement('a');
      a.href = '#'; a.textContent = ' Open settings';
      a.addEventListener('click', (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); });
      $('msg').appendChild(a);
    }
    $('count').textContent = '';
    return;
  }
  sheetUrl = r.sheetUrl || sheetUrl;
  $('count').textContent = r.due.length ? `(${r.due.length})` : '';
  $('msg').textContent = r.due.length ? '' : 'Nothing due. Go do new problems.';
  $('msg').hidden = !!r.due.length;
  r.due.forEach((x) => due.appendChild(item(x, r.today, true)));
  $('upcomingWrap').hidden = !r.upcoming || !r.upcoming.length;
  (r.upcoming || []).forEach((x) => up.appendChild(item(x, r.today, false)));
}

async function load() {
  const cached = await chrome.storage.local.get(['lastDue']);
  if (cached.lastDue) render(cached.lastDue);
  render(await api('due'));
}

$('refresh').addEventListener('click', load);
$('settings').addEventListener('click', (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); });
$('sheet').addEventListener('click', (e) => {
  e.preventDefault();
  if (sheetUrl) chrome.tabs.create({ url: sheetUrl });
  else chrome.runtime.openOptionsPage();
});
load();
