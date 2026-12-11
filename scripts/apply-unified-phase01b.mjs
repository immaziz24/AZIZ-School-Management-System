// Phase 01 part B: new version tag so browsers load the updated auth-bridge.mjs. Safe to run twice.
import fs from 'node:fs'; import path from 'node:path';
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.') ? [] : walk(path.join(d, e.name))) : e.name.endsWith('.html') ? [path.join(d, e.name)] : []);
let n = 0;
for (const f of walk('public')) { const raw = fs.readFileSync(f, 'utf8'); if (raw.includes('auth-bridge.mjs?v=ab-1')) { fs.writeFileSync(f, raw.replace(/auth-bridge\.mjs\?v=ab-1/g, 'auth-bridge.mjs?v=ab-2')); n++; } }
console.log('pages updated: ' + n); if (!n && !walk('public').some((f) => fs.readFileSync(f, 'utf8').includes('ab-2'))) { console.error('STOP: no page loads auth-bridge.mjs.'); process.exit(1); }
