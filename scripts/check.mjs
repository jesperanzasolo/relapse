// Static checks run locally and in CI: syntax of every script and a sane manifest.
import { readFileSync, readdirSync, existsSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const root = new URL('..', import.meta.url).pathname;
const ext = join(root, 'extension');
let failed = false;
const fail = (msg) => { console.error('✗ ' + msg); failed = true; };
const pass = (msg) => console.log('✓ ' + msg);

// 1. JavaScript syntax
const tmp = mkdtempSync(join(tmpdir(), 'relapse-'));
const files = readdirSync(ext).filter((f) => f.endsWith('.js')).map((f) => join(ext, f));
const gs = join(tmp, 'Code.js');
copyFileSync(join(root, 'apps-script', 'Code.gs'), gs);
for (const f of [...files, gs]) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); pass('syntax ' + f.replace(root, '').replace(tmp, 'apps-script')); }
  catch (e) { fail('syntax ' + f + '\n' + e.stderr); }
}
rmSync(tmp, { recursive: true, force: true });

// 2. Manifest
let m;
try { m = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8')); pass('manifest is valid JSON'); }
catch (e) { fail('manifest.json: ' + e.message); process.exit(1); }
if (m.manifest_version !== 3) fail('manifest_version must be 3');
if (!/^\d+\.\d+\.\d+$/.test(m.version || '')) fail('version must look like 1.2.3');
const allowed = new Set(['storage', 'alarms']);
for (const p of m.permissions || []) if (!allowed.has(p)) fail('unexpected permission: ' + p + ' (update scripts/check.mjs and PRIVACY.md if intended)');
const refs = [m.background?.service_worker, m.action?.default_popup, m.options_page,
  ...(m.content_scripts || []).flatMap((c) => c.js || []),
  ...Object.values(m.icons || {}), ...Object.values(m.action?.default_icon || {})];
for (const r of refs.filter(Boolean)) if (!existsSync(join(ext, r))) fail('manifest points to a missing file: ' + r);

// 3. Changelog mentions the version
if (!readFileSync(join(root, 'CHANGELOG.md'), 'utf8').includes(`[${m.version}]`)) fail(`CHANGELOG.md has no entry for ${m.version}`);

if (failed) process.exit(1);
pass(`manifest checks (v${m.version})`);
