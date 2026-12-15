const $ = (id) => document.getElementById(id);

chrome.storage.sync.get({ url: '', token: '' }, (s) => {
  $('url').value = s.url;
  $('token').value = s.token;
});

$('save').addEventListener('click', async () => {
  const url = $('url').value.trim();
  const token = $('token').value.trim();
  const st = $('status');
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(url)) {
    st.className = 'err';
    st.textContent = 'The URL should look like https://script.google.com/macros/s/…/exec';
    return;
  }
  await chrome.storage.sync.set({ url, token });
  st.className = '';
  st.textContent = 'Testing…';
  chrome.runtime.sendMessage({ type: 'api', action: 'ping' }, (r) => {
    if (r && r.ok) {
      st.className = 'ok';
      st.textContent = 'Connected to your sheet. ';
      const a = document.createElement('a');
      a.href = r.sheetUrl; a.target = '_blank'; a.textContent = 'Open it';
      st.appendChild(a);
    } else {
      st.className = 'err';
      st.textContent = (r && r.error) || 'Could not connect.';
    }
  });
});
