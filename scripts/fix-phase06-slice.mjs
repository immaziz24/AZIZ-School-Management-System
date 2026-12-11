// Phase 06 follow-up: moves the new lifecycle helpers out of the nightly-job block so the older billing tests can still run that block,
// and teaches those tests about the helpers. Safe to run twice:  node scripts\fix-phase06-slice.mjs
import fs from 'node:fs';
const file = 'functions/index.js'; let s = fs.readFileSync(file, 'utf8');
const nl = s.includes('\r\n') ? '\r\n' : '\n';
const a = s.indexOf('// phase06-wired'); const job = s.indexOf('const addMonths = '); const end = s.indexOf('async function billSchool(');
if (a < 0 || job < 0 || end < 0) { console.error('STOP: run apply-phase06-wire.mjs and apply-phase06-gaps.mjs first.'); process.exit(1); }
if (a < job) console.log('index.js: helpers already outside the nightly block.');
else { const block = s.slice(a, end); s = s.slice(0, a) + s.slice(end); const j = s.indexOf('const addMonths = '); s = s.slice(0, j) + block + s.slice(j); fs.writeFileSync(file, s); console.log('index.js: helpers moved.'); }
const t = 'tests/billing2.test.mjs';
if (fs.existsSync(t)) {
  let x = fs.readFileSync(t, 'utf8');
  if (x.includes('SUB06')) console.log(t + ': already updated.');
  else {
    x = x.replace(/new Function\('db', jobSrc \+ '\\nreturn billSchool;'\)\((\w+(?:\.\w+)?)\)/g, (m, d) => "new Function('db', 'sub06', 'applyPendingUpgrade06', jobSrc + '\\nreturn billSchool;')(" + d + ', SUB06, async () => false)');
    x = x.replace("import { readFileSync } from 'node:fs';", "import { readFileSync } from 'node:fs';\nimport { createRequire } from 'node:module';\nconst SUB06 = createRequire(import.meta.url)('../functions/subscription.js');");
    fs.writeFileSync(t, x); console.log(t + ': updated.');
  }
}
