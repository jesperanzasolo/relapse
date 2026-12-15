// Static checks run locally and in CI: syntax of every script and a sane manifest.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const ext = join(root, 'extension');
let failed = false;
const fail = (msg) => { console.error('✗ ' + msg); failed = true; };
const pass = (msg) => console.log('✓ ' + msg);

// 1. JavaScript syntax
const files = readdirSync(ext).filter((f) => f.endsWith('.js')).map((f) => join(ext, f));
for (const f of files) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); pass('syntax ' + f.replace(root, '')); }
  catch (e) { fail('syntax ' + f + '\n' + e.stderr); }
}

// Shell scripts
for (const f of readdirSync(join(root, 'scripts')).filter((f) => f.endsWith('.sh'))) {
  try { execFileSync('bash', ['-n', join(root, 'scripts', f)], { stdio: 'pipe' }); pass('syntax scripts/' + f); }
  catch (e) { fail('syntax scripts/' + f + '\n' + e.stderr); }
}

// 2. Manifest
let m;
try { m = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8')); pass('manifest is valid JSON'); }
catch (e) { fail('manifest.json: ' + e.message); process.exit(1); }
if (m.manifest_version !== 3) fail('manifest_version must be 3');
if (!/^\d+\.\d+\.\d+$/.test(m.version || '')) fail('version must look like 1.2.3');
const allowed = new Set(['storage', 'alarms', 'identity']);
for (const p of m.permissions || []) if (!allowed.has(p)) fail('unexpected permission: ' + p + ' (update scripts/check.mjs and PRIVACY.md if intended)');
const refs = [m.background?.service_worker, m.action?.default_popup, m.options_page,
  ...(m.content_scripts || []).flatMap((c) => c.js || []),
  ...Object.values(m.icons || {}), ...Object.values(m.action?.default_icon || {})];
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
if (!m.oauth2 || !/\.apps\.googleusercontent\.com$/.test(m.oauth2.client_id || '')) fail('oauth2.client_id must end in .apps.googleusercontent.com');
if (JSON.stringify(m.oauth2?.scopes) !== JSON.stringify([SHEETS_SCOPE])) fail('oauth2.scopes must be exactly [' + SHEETS_SCOPE + '] (update PRIVACY.md if intended)');
if (!m.key) fail('manifest key is missing: it keeps the extension ID fixed for the OAuth client');
for (const r of refs.filter(Boolean)) if (!existsSync(join(ext, r))) fail('manifest points to a missing file: ' + r);

// 3. Changelog mentions the version
if (!readFileSync(join(root, 'CHANGELOG.md'), 'utf8').includes(`[${m.version}]`)) fail(`CHANGELOG.md has no entry for ${m.version}`);

if (failed) process.exit(1);
pass(`manifest checks (v${m.version})`);
