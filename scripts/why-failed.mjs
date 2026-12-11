// Sorts failing test files into: needs the emulator / real failure. Prints the first error of each real failure. Changes nothing.
// Run:  node scripts\why-failed.mjs
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
const files = fs.readdirSync('tests').filter((f) => f.endsWith('.test.mjs')).sort();
const emu = [], real = [];
for (const f of files) {
  if (/emulator/i.test(f)) continue;
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'tests/' + f], { encoding: 'utf8', timeout: 300000 });
  const fail = Number((r.stdout.match(/^# fail (\d+)/m) || [])[1] || 0); if (r.status === 0 && !fail) continue;
  const text = r.stdout + '\n' + r.stderr;
  if (/emulator|FIRESTORE_EMULATOR_HOST|ECONNREFUSED|127\.0\.0\.1:8080|initializeTestEnvironment|connect ECONNREFUSED/i.test(text)) { emu.push(f); continue; }
  const msg = (text.match(/error: ['"`]?([^\n]{0,160})/i) || text.match(/(Error[^\n]{0,160})/) || [])[1] || 'see output';
  real.push([f, fail, msg.trim()]);
}
console.log('\nNEED THE EMULATOR (' + emu.length + '): not a real failure, run them with firebase emulators:exec\n  ' + emu.join('\n  '));
console.log('\nREAL FAILURES (' + real.length + '):'); for (const [f, n, m] of real) console.log('  ' + f + '  (' + n + ' failed)  ' + m);
fs.writeFileSync('docs/fourplan-failure-sort.txt', 'Need emulator:\n' + emu.join('\n') + '\n\nReal failures:\n' + real.map((r) => r.join(' | ')).join('\n') + '\n');
