// Phase 10: runs every test and checks, then writes docs/fourplan-test-report.md and docs/fourplan-schema.md from the real code.
// Run:  node scripts\phase10-handover.mjs      (takes a few minutes; changes only the two files in docs\)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const now = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
const sh = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8', timeout: 600000, shell: process.platform === 'win32' });
const walk = (d, ok) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.') ? [] : walk(path.join(d, e.name), ok)) : ok(e.name) ? [path.join(d, e.name)] : [])) : [];
// ---- 1. checks ----
const checks = [];
const add = (name, ok, note) => { checks.push({ name, ok, note }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (note ? '  (' + note + ')' : '')); };
const jsFiles = [...walk('functions', (n) => n.endsWith('.js')), ...walk('public', (n) => n.endsWith('.mjs') || n.endsWith('.js')), ...walk('scripts', (n) => n.endsWith('.mjs'))];
const syntaxBad = jsFiles.filter((f) => spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' }).status !== 0);
add('Every JavaScript file has valid syntax (' + jsFiles.length + ' files)', !syntaxBad.length, syntaxBad.slice(0, 5).join(', '));
const marker = [...jsFiles, ...walk('public', (n) => n.endsWith('.html')), ...walk('docs', (n) => n.endsWith('.md'))].filter((f) => /^(<{7} |>{7} )/m.test(fs.readFileSync(f, 'utf8')));
add('No leftover merge-conflict markers', !marker.length, marker.slice(0, 5).join(', '));
const rb = fs.existsSync('firestore.rules') ? fs.statSync('firestore.rules').size : 0; add('Firestore rules size under 256,000 bytes', rb > 0 && rb < 256000, rb + ' bytes');
const br = sh('git', ['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim(); const dirty = sh('git', ['status', '--porcelain']).stdout.trim().split('\n').filter(Boolean);
add('Git: branch ' + br + ', ' + dirty.length + ' uncommitted file(s)', true, 'information only');
// ---- 2. tests ----
const tests = walk('tests', (n) => n.endsWith('.test.mjs')).sort(); const emu = tests.filter((f) => /emulator/i.test(f)); const unit = tests.filter((f) => !emu.includes(f));
const rows = [];
for (const f of unit) {
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', f], { encoding: 'utf8', timeout: 300000 });
  const pass = Number((r.stdout.match(/^# pass (\d+)/m) || [])[1] || 0); const fail = Number((r.stdout.match(/^# fail (\d+)/m) || [])[1] || 0);
  rows.push({ f: f.replace(/\\/g, '/'), pass, fail, ok: r.status === 0 && fail === 0 && pass > 0 }); console.log((rows.at(-1).ok ? 'PASS ' : 'FAIL ') + f + ' (' + pass + '/' + fail + ')');
}
const tp = rows.reduce((a, r) => a + r.pass, 0), tf = rows.reduce((a, r) => a + r.fail, 0);
let md = '# Four-plan commercial management: test report\n\nGenerated ' + now + ' on the owner\'s computer by `node scripts\\phase10-handover.mjs`.\n\n';
md += '## Result\n\n- Test files run: ' + rows.length + '. Tests passed: **' + tp + '**. Tests failed: **' + tf + '**. Files with a problem: **' + rows.filter((r) => !r.ok).length + '**.\n';
md += '- Emulator test files (' + emu.length + ') are NOT run by this script. They need `firebase emulators:exec` and are run separately: ' + (emu.map((f) => '`' + f.replace(/\\/g, '/') + '`').join(', ') || 'none') + '.\n\n';
md += '## Checks\n\n| Check | Result | Note |\n|---|---|---|\n' + checks.map((c) => '| ' + c.name + ' | ' + (c.ok ? 'PASS' : 'FAIL') + ' | ' + (c.note || '') + ' |').join('\n') + '\n\n';
md += '## Test files\n\n| File | Passed | Failed | Result |\n|---|---|---|---|\n' + rows.map((r) => '| ' + r.f + ' | ' + r.pass + ' | ' + r.fail + ' | ' + (r.ok ? 'PASS' : 'FAIL') + ' |').join('\n') + '\n\n';
md += '## Not tested by this report (be honest about it)\n\n- Browser end-to-end tests, screenshots at 360, 390, 768 and desktop widths, keyboard focus and contrast checks: not automated yet. Do them by hand on a staging copy (see docs/fourplan-release-checklist.md).\n- Razorpay refunds and autopay cancellation in test mode: not tried yet.\n- Production migration: not run and not approved.\n- Enforce mode of the access guard: never tried on real traffic.\n';
fs.mkdirSync('docs', { recursive: true }); fs.writeFileSync('docs/fourplan-test-report.md', md); console.log('Wrote docs/fourplan-test-report.md');
// ---- 3. schema ----
const idx = fs.readFileSync('functions/index.js', 'utf8'); const fnFiles = walk('functions', (n) => n.endsWith('.js') && n !== 'index.js'); const src = [idx, ...fnFiles.map((f) => fs.readFileSync(f, 'utf8'))].join('\n');
const paths = new Set(); for (const m of src.matchAll(/\b(?:doc|collection|collectionGroup)\(\s*['`]([A-Za-z0-9_\/{}$.\-]+)/g)) { let p = m[1].replace(/\$\{[^}]*\}/g, '{id}'); if (/^[a-z]/i.test(p) && !p.includes('..')) paths.add(p); }
const roots = {}; for (const p of paths) { const r = p.split('/')[0]; (roots[r] ||= []).push(p); }
const exp = [...idx.matchAll(/^exports\.(\w+)\s*=\s*(onCall|onSchedule|onRequest|onDocument\w+|onObject\w+)/gm)].map((m) => [m[1], m[2]]);
const kind = (t) => (t === 'onCall' ? 'callable' : t === 'onSchedule' ? 'scheduled' : t === 'onRequest' ? 'web address' : 'trigger');
let sc = '# Four-plan commercial management: data and function reference\n\nGenerated ' + now + ' from the real code by `node scripts\\phase10-handover.mjs`. It lists every database path and every Cloud Function found in the code. Write rules for new collections: **Cloud Functions only** (no browser rule), because the Firestore rules file is close to its size limit.\n\n';
sc += '## Main database paths ranked by how many paths each root has\n\n';
for (const [r, ps] of Object.entries(roots).sort((a, b) => b[1].length - a[1].length)) sc += '- **' + r + '**: ' + [...new Set(ps)].sort().slice(0, 12).map((p) => '`' + p + '`').join(', ') + (ps.length > 12 ? ' and ' + (ps.length - 12) + ' more' : '') + '\n';
sc += '\n## Documents added for the four-plan work\n\n| Path | What it holds | Written by |\n|---|---|---|\n| platformConfig/entitlementMode | access guard mode: off, shadow (Watch only) or enforce | Super Admin screen "Access control" |\n| platformConfig/trialSettings | published free-trial lengths, version, history | "Trial, custom plans, approvals" |\n| platformConfig/featureApprovals | dependency-list approval and per-feature ready marks | same screen |\n| platformConfig/gst (published copy) | GST settings: on/off, rate, GSTIN, state | "GST and tax settings" |\n| plans/{planId} | the four plans and custom plans (custom: `custom: true`, `basedOn`) | plan tools |\n| schools/{id}/billing/main | school plan, status, monthly price, special-price flag | billing callables |\n| schools/{id}/billing/price | agreed price per plan and cycle (protects existing agreements) | price tools |\n| schools/{id}/invoices/{id} | invoices; `gst` object, `amountBeforeTax`, `refunded`, `refundHold` | billing callables and `invoiceGstStamp` |\n| platformRefunds, platformCancellations, platformReactivations | refunds, cancellations, reactivations | refunds screen callables |\n| platformAlerts, platformAlertCounters, platformEntitlementStats | access-guard alerts and daily counts | access guard |\n| platformAudit | audit trail of Super Admin actions (before and after values) | every sensitive callable |\n\n';
sc += '## Cloud Functions found (' + exp.length + ')\n\n| Name | Type |\n|---|---|\n' + exp.sort((a, b) => a[0].localeCompare(b[0])).map(([n, t]) => '| ' + n + ' | ' + kind(t) + ' |').join('\n') + '\n';
fs.writeFileSync('docs/fourplan-schema.md', sc); console.log('Wrote docs/fourplan-schema.md (' + paths.size + ' paths, ' + exp.length + ' functions)');
console.log('\nTests passed ' + tp + ', failed ' + tf + '. Checks failed: ' + checks.filter((c) => !c.ok).length + '.');
process.exit(tf || checks.some((c) => !c.ok) ? 1 : 0);
