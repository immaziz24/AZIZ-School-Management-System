// Runs inside the Firebase emulator. Do not run by hand: use  node scripts\run-emulator-tests.mjs
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
const sorted = fs.readFileSync('docs/fourplan-failure-sort.txt', 'utf8').split('Real failures:')[0].replace('Need emulator:', '');
const listed = sorted.split('\n').map((s) => s.trim()).filter(Boolean);
const extra = fs.readdirSync('tests').filter((f) => /emulator/i.test(f));
const files = [...new Set([...listed, ...extra])].filter((f) => fs.existsSync('tests/' + f)).sort();
const rows = []; let n = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'tests/' + f], { encoding: 'utf8', timeout: 400000, env: process.env });
  const pass = Number((r.stdout.match(/^# pass (\d+)/m) || [])[1] || 0); const fail = Number((r.stdout.match(/^# fail (\d+)/m) || [])[1] || 0); const skip = Number((r.stdout.match(/^# skipped (\d+)/m) || [])[1] || 0);
  const ok = r.status === 0 && fail === 0 && pass > 0; rows.push({ f, pass, fail, skip, ok });
  const msg = ok ? '' : (r.stdout + r.stderr).split('\n').filter((l) => /error:|Error|expected|actual/.test(l)).slice(0, 3).map((l) => l.trim().slice(0, 140)).join(' / ');
  console.log((ok ? 'PASS ' : 'FAIL ') + f + ' (' + pass + '/' + fail + (skip ? ', skipped ' + skip : '') + ') ' + msg); if (!ok) rows.at(-1).msg = msg; n++;
}
const tp = rows.reduce((a, r) => a + r.pass, 0), tf = rows.reduce((a, r) => a + r.fail, 0), bad = rows.filter((r) => !r.ok);
let md = '# Emulator test report\n\nGenerated ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC. Files: ' + rows.length + '. Tests passed: **' + tp + '**. Failed: **' + tf + '**. Files with a problem: **' + bad.length + '**.\n\n| File | Passed | Failed | Result |\n|---|---|---|---|\n' + rows.map((r) => '| ' + r.f + ' | ' + r.pass + ' | ' + r.fail + ' | ' + (r.ok ? 'PASS' : 'FAIL') + ' |').join('\n') + '\n\n' + (bad.length ? '## Problems\n\n' + bad.map((r) => '- ' + r.f + ': ' + (r.msg || 'see output')).join('\n') + '\n' : '');
fs.writeFileSync('docs/fourplan-emulator-report.md', md); fs.writeFileSync('docs/fourplan-emulator-problems.txt', bad.map((r) => r.f + ' | ' + (r.msg || '')).join('\n') + '\n');
console.log('\nEmulator tests: ' + tp + ' passed, ' + tf + ' failed, ' + bad.length + ' file(s) with a problem. Report: docs\\fourplan-emulator-report.md');
