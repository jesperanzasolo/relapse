// Adds a "Log" button to NeetCode problem pages. NeetCode is a single-page app,
// so this watches the URL and shows the button only on /problems/<slug> pages.

(() => {
  const PATTERNS = [
    'Arrays & hashing', 'Two pointers', 'Sliding window', 'Stack', 'Monotonic stack',
    'Binary search', 'Linked list', 'Trees', 'Tries', 'Heap / priority queue',
    'Backtracking', 'Graphs', 'Advanced graphs', '1-D DP', '2-D DP', 'Greedy',
    'Intervals', 'Math & geometry', 'Bit manipulation'
  ];

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; }
    .fab { position: fixed; z-index: 2147483647; background: #2e7d32; color: #fff;
      border: none; border-radius: 22px; padding: 10px 16px; font-size: 14px; font-weight: 600; cursor: grab;
      box-shadow: 0 4px 14px rgba(0,0,0,.35); touch-action: none; user-select: none; }
    .fab:hover { background: #256628; }
    .fab.dragging { cursor: grabbing; opacity: .85; }
    .panel { position: fixed; z-index: 2147483647; width: 320px; max-height: calc(100vh - 16px); overflow: auto; background: #1e1f22;
      color: #e8e8e8; border: 1px solid #3a3b3f; border-radius: 12px; padding: 14px; font-size: 13px;
      box-shadow: 0 10px 30px rgba(0,0,0,.45); }
    .row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .title { font-weight: 700; font-size: 14px; }
    .x { background: none; border: none; color: #aaa; font-size: 18px; cursor: pointer; line-height: 1; }
    label { display: block; color: #aaa; font-size: 11px; margin: 8px 0 3px; text-transform: uppercase; letter-spacing: .04em; }
    input, select, textarea { width: 100%; background: #2b2d31; color: #e8e8e8; border: 1px solid #3a3b3f;
      border-radius: 6px; padding: 6px 8px; font-size: 13px; }
    textarea { resize: vertical; min-height: 54px; }
    .info { color: #bbb; font-size: 12px; margin-top: 2px; min-height: 16px; }
    .btns { display: flex; gap: 6px; margin-top: 12px; }
    .btns button { flex: 1; border: none; border-radius: 8px; padding: 9px 4px; font-size: 13px; font-weight: 600; cursor: pointer; color: #111; }
    .clean { background: #a5d6a7; } .shaky { background: #ffe082; } .failed { background: #ef9a9a; }
    .btns button:disabled { opacity: .5; cursor: default; }
    .status { margin-top: 10px; font-size: 12px; min-height: 16px; }
    .ok { color: #81c784; } .err { color: #ef9a9a; }
    a { color: #90caf9; }
    .foot { margin-top: 8px; font-size: 11px; color: #888; text-align: right; }
    .foot a { color: #888; cursor: pointer; }
  `;

  // The button floats over the page. The default spot sits above NeetCode's
  // bottom bar (Run / Submit); drag it anywhere and the spot is remembered.
  const DEFAULT_POS = { right: 18, bottom: 84 };
  const POS_KEY = 'fabPos';
  const MARGIN = 6;
  let pos = { ...DEFAULT_POS };

  let host = null, root = null, panelOpen = false, currentSlug = null, existing = null;

  function slugFromPath() {
    const m = location.pathname.match(/^\/problems\/([^\/?#]+)/);
    return m ? m[1].toLowerCase() : null;
  }

  function problemUrl(slug) {
    const list = new URLSearchParams(location.search).get('list') || 'neetcode150';
    return `https://neetcode.io/problems/${slug}/question?list=${encodeURIComponent(list)}`;
  }

  function titleFromSlug(slug) {
    return slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  function guessName(slug) {
    const t = (document.title || '').replace(/\s*[-|–]\s*NeetCode.*$/i, '').trim();
    if (t && !/^neetcode$/i.test(t)) return t;
    return titleFromSlug(slug);
  }

  function todayIso() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function niceDate(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return iso || '';
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function api(action, payload) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: 'api', action, payload }, (r) => {
          if (chrome.runtime.lastError) resolve({ ok: false, error: 'Extension was reloaded. Refresh this page.' });
          else resolve(r || { ok: false, error: 'No reply' });
        });
      } catch (e) {
        resolve({ ok: false, error: 'Extension was reloaded. Refresh this page.' });
      }
    });
  }

  function mount() {
    if (host) return;
    host = document.createElement('div');
    host.id = 'relapse-host';
    root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);

    const fab = document.createElement('button');
    fab.className = 'fab';
    fab.textContent = '✓ Log';
    fab.title = 'Log this attempt to your review tracker. Drag to move.';
    let suppressClick = false;
    fab.addEventListener('click', () => {
      if (suppressClick) { suppressClick = false; return; }
      panelOpen ? closePanel() : openPanel();
    });
    makeDraggable(fab, () => { suppressClick = true; });
    root.appendChild(fab);
    document.documentElement.appendChild(host);
    applyPos();
    loadPos();
  }

  function fabEl() { return root && root.querySelector('.fab'); }

  function clampPos(p) {
    const f = fabEl();
    const w = f ? f.offsetWidth : 80, h = f ? f.offsetHeight : 40;
    const maxRight = Math.max(MARGIN, window.innerWidth - w - MARGIN);
    const maxBottom = Math.max(MARGIN, window.innerHeight - h - MARGIN);
    return {
      right: Math.min(Math.max(MARGIN, p.right), maxRight),
      bottom: Math.min(Math.max(MARGIN, p.bottom), maxBottom)
    };
  }

  function applyPos() {
    const f = fabEl();
    if (!f) return;
    pos = clampPos(pos);
    f.style.right = pos.right + 'px';
    f.style.bottom = pos.bottom + 'px';
    placePanel();
  }

  function loadPos() {
    try {
      chrome.storage.local.get(POS_KEY, (r) => {
        const p = r && r[POS_KEY];
        if (p && Number.isFinite(p.right) && Number.isFinite(p.bottom)) { pos = { right: p.right, bottom: p.bottom }; applyPos(); }
      });
    } catch (e) { /* extension reloaded; keep the default */ }
  }

  function savePos() {
    try { chrome.storage.local.set({ [POS_KEY]: pos }); } catch (e) { /* ignore */ }
  }

  function resetPos() {
    pos = { ...DEFAULT_POS };
    applyPos();
    try { chrome.storage.local.remove(POS_KEY); } catch (e) { /* ignore */ }
  }

  // Pointer drag with a small threshold, so a plain click still opens the panel.
  function makeDraggable(fab, onDragEnd) {
    let start = null;
    fab.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      start = { x: e.clientX, y: e.clientY, right: pos.right, bottom: pos.bottom, moved: false };
      fab.setPointerCapture(e.pointerId);
    });
    fab.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!start.moved && Math.hypot(dx, dy) < 5) return;
      start.moved = true;
      fab.classList.add('dragging');
      pos = { right: start.right - dx, bottom: start.bottom - dy };
      applyPos();
    });
    const end = (e) => {
      if (!start) return;
      if (fab.hasPointerCapture && fab.hasPointerCapture(e.pointerId)) fab.releasePointerCapture(e.pointerId);
      fab.classList.remove('dragging');
      if (start.moved) { savePos(); onDragEnd(); }
      start = null;
    };
    fab.addEventListener('pointerup', end);
    fab.addEventListener('pointercancel', end);
  }

  // Opens the panel above the button, or below it when there isn't room above.
  function placePanel() {
    const p = root && root.querySelector('.panel');
    const f = fabEl();
    if (!p || !f) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    const right = Math.min(Math.max(8, pos.right), Math.max(8, vw - p.offsetWidth - 8));
    p.style.right = right + 'px';
    const fabTop = vh - pos.bottom - f.offsetHeight;
    if (fabTop - 8 >= p.offsetHeight + 8) {
      p.style.top = 'auto';
      p.style.bottom = (pos.bottom + f.offsetHeight + 8) + 'px';
    } else {
      p.style.bottom = 'auto';
      p.style.top = Math.max(8, Math.min(vh - pos.bottom + 8, vh - p.offsetHeight - 8)) + 'px';
    }
  }

  window.addEventListener('resize', () => applyPos());

  function unmount() {
    if (host) host.remove();
    host = root = null;
    panelOpen = false;
  }

  function closePanel() {
    const p = root && root.querySelector('.panel');
    if (p) p.remove();
    panelOpen = false;
  }

  function el(tag, attrs = {}, text) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text != null) e.textContent = text;
    return e;
  }

  async function openPanel() {
    closePanel();
    panelOpen = true;
    const slug = currentSlug;

    const panel = el('div', { class: 'panel' });
    const head = el('div', { class: 'row' });
    head.appendChild(el('div', { class: 'title' }, 'Log attempt'));
    const x = el('button', { class: 'x', title: 'Close' }, '×');
    x.addEventListener('click', closePanel);
    head.appendChild(x);
    panel.appendChild(head);

    const info = el('div', { class: 'info' }, 'Checking your tracker…');
    panel.appendChild(info);

    panel.appendChild(el('label', {}, 'Problem'));
    const name = el('input', { type: 'text' });
    name.value = guessName(slug);
    panel.appendChild(name);

    panel.appendChild(el('label', {}, 'Pattern'));
    const pattern = el('select');
    pattern.appendChild(el('option', { value: '' }, '(choose)'));
    PATTERNS.forEach((p) => pattern.appendChild(el('option', { value: p }, p)));
    panel.appendChild(pattern);

    panel.appendChild(el('label', {}, 'What tripped you up? (optional)'));
    const note = el('textarea', { placeholder: 'e.g. forgot the not-stack check' });
    panel.appendChild(note);

    const btns = el('div', { class: 'btns' });
    const choices = [['clean', '✅ Clean'], ['shaky', '⚠️ Shaky'], ['failed', '❌ Failed']];
    const buttons = choices.map(([key, label]) => {
      const b = el('button', { class: key }, label);
      b.addEventListener('click', () => save(key));
      btns.appendChild(b);
      return b;
    });
    panel.appendChild(btns);

    const status = el('div', { class: 'status' });
    panel.appendChild(status);
    const foot = el('div', { class: 'foot' });
    const reset = el('a', { title: 'Put the Log button back in its default spot' }, 'Reset button position');
    reset.addEventListener('click', (e) => { e.preventDefault(); resetPos(); });
    foot.appendChild(reset);
    panel.appendChild(foot);
    root.appendChild(panel);
    placePanel();
    note.focus();

    panel.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closePanel();
      e.stopPropagation(); // keep NeetCode's editor shortcuts from firing while typing here
    });
    panel.addEventListener('keyup', (e) => e.stopPropagation());
    panel.addEventListener('keypress', (e) => e.stopPropagation());

    const r = await api('lookup', { slug });
    if (!panelOpen || currentSlug !== slug) return;
    if (!r.ok) {
      info.textContent = '';
      showError(status, r);
      return;
    }
    existing = r.found ? r.row : null;
    if (existing) {
      name.value = existing.name;
      name.disabled = true;
      if (existing.pattern) {
        if (![...pattern.options].some((o) => o.value === existing.pattern)) {
          pattern.appendChild(el('option', { value: existing.pattern }, existing.pattern));
        }
        pattern.value = existing.pattern;
      }
      const next = existing.nextReview === 'Retired' ? 'retired' : `next review ${niceDate(existing.nextReview)}`;
      info.textContent = `In tracker: ${existing.result || 'no result'}, streak ${existing.streak || 0}, last ${niceDate(existing.lastAttempt)}, ${next}.`;
    } else {
      info.textContent = 'New problem. A row will be added.';
    }

    async function save(key) {
      if (!existing && !pattern.value) {
        status.className = 'status err';
        status.textContent = 'Pick a pattern for a new problem.';
        pattern.focus();
        return;
      }
      buttons.forEach((b) => (b.disabled = true));
      status.className = 'status';
      status.textContent = 'Saving…';
      const res = await api('log', {
        slug,
        name: name.value.trim() || titleFromSlug(slug),
        url: problemUrl(slug),
        pattern: pattern.value,
        result: key,
        note: note.value.trim(),
        date: todayIso()
      });
      buttons.forEach((b) => (b.disabled = false));
      if (!res.ok) return showError(status, res);
      const next = res.nextReview === 'Retired' ? 'Retired, nice work.' : `Next review ${niceDate(res.nextReview)}.`;
      status.className = 'status ok';
      status.textContent = `${res.created ? 'Added' : 'Logged'} ${res.result}, streak ${res.streak}. ${next}`;
      note.value = '';
      existing = { ...(existing || {}), name: name.value, pattern: pattern.value, result: res.result, streak: res.streak, lastAttempt: todayIso(), nextReview: res.nextReview };
      name.disabled = true;
      info.textContent = 'Saved to your tracker.';
    }
  }

  function showError(status, r) {
    status.className = 'status err';
    status.textContent = r.error || 'Something went wrong.';
    if (r.needsSetup) {
      status.appendChild(document.createTextNode(' '));
      const a = el('a', { href: '#' }, 'Open Settings');
      a.addEventListener('click', (e) => { e.preventDefault(); chrome.runtime.sendMessage({ type: 'openOptions' }); });
      status.appendChild(a);
    }
  }

  function sync() {
    const slug = slugFromPath();
    if (slug !== currentSlug) {
      currentSlug = slug;
      existing = null;
      closePanel();
    }
    if (slug) mount(); else unmount();
  }

  sync();
  setInterval(sync, 800);
})();
