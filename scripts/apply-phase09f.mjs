// Makes browsers load the NEW admin.mjs (with the new screens) instead of an old saved copy. node scripts\apply-phase09f.mjs (safe to run twice)
import fs from 'node:fs';
let changed = 0;
for (const f of ['public/admin.html', 'public/admin']) {
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) continue;
  const raw = fs.readFileSync(f, 'utf8'); const out = raw.replace(/admin\.mjs\?v=([A-Za-z0-9._-]+)/g, (m, v) => (v.endsWith('-p9') ? m : 'admin.mjs?v=' + v + '-p9'));
  if (out !== raw) { fs.writeFileSync(f, out); changed++; console.log(f + ': admin.mjs version changed'); } else console.log(f + ': already done or no tag');
}
if (!changed) console.log('Nothing to change.');
