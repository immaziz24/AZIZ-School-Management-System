// Tells which failing tests were ALREADY failing before the four-plan work (old) and which are new.
// Run:  node scripts\compare-base.mjs [commit]      default commit a8e5374 (before Phase 08). Changes nothing in your project.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const base = process.argv[2] || 'a8e5374';
const sh = (c, a, o = {}) => spawnSync(c, a, { encoding: 'utf8', shell: process.platform === 'win32', ...o });
const txt = fs.readFileSync('docs/fourplan-failure-sort.txt', 'utf8'); const real = txt.split('Real failures:')[1].split('\n').map((l) => l.split(' | ')[0].trim()).filter(Boolean);
const dir = path.resolve('..', '_base_check');
if (fs.existsSync(dir)) sh('git', ['worktree', 'remove', '--force', dir]);
let r = sh('git', ['worktree', 'add', '--detach', dir, base]); if (r.status !== 0) { console.error('STOP: could not check out ' + base + ': ' + (r.stderr || r.stdout)); process.exit(1); }
for (const d of ['', 'functions']) { const src = path.resolve(d, 'node_modules'); const dst = path.join(dir, d, 'node_modules'); if (fs.existsSync(src) && !fs.existsSync(dst)) { try { fs.symlinkSync(src, dst, 'junction'); } catch (e) { /* ignore */ } } }
const run = (cwd, f) => { const x = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'tests/' + f], { cwd, encoding: 'utf8', timeout: 300000 }); return !(x.status !== 0 || /^# fail [1-9]/m.test(x.stdout)); };
const out = [];
for (const f of real) { const here = run(process.cwd(), f); const then = fs.existsSync(path.join(dir, 'tests', f)) ? run(dir, f) : null; out.push([f, then === null ? 'file did not exist then' : then ? 'PASSED before: NEW failure' : 'also failed before: OLD']); console.log(f.padEnd(34) + out.at(-1)[1] + (here ? '  (passes now)' : '')); }
sh('git', ['worktree', 'remove', '--force', dir]);
fs.writeFileSync('docs/fourplan-failure-compare.txt', 'Compared with commit ' + base + '\n' + out.map((o) => o.join(' | ')).join('\n') + '\n');
console.log('\nNEW failures (mine to fix): ' + out.filter((o) => /NEW/.test(o[1])).map((o) => o[0]).join(', '));
