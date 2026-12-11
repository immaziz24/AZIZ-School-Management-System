// Unified roadmap Phase 01: adds the sign-in follow-through scripts to the public pages and to the dashboards, and allows the four files.
// Run:  node scripts\apply-unified-phase01.mjs     (safe to run twice; changes only HTML tags and .htaccess)
import fs from 'node:fs';
import path from 'node:path';
const stop = (m) => { console.error('STOP: ' + m + ' Nothing more was changed.'); process.exit(1); };
const walk = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.') ? [] : walk(path.join(d, e.name))) : e.name.endsWith('.html') ? [path.join(d, e.name)] : []) : [];
const files = walk('public');
const BRIDGE = '<script type="module" src="/auth-bridge.mjs?v=ab-1"></script>'; const GUARD = '<script type="module" src="/session-guard.mjs?v=sg-1"></script>';
const plan = [];
for (const f of files) {
  const raw = fs.readFileSync(f, 'utf8'); const crlf = raw.includes('\r\n'); const s = raw.replace(/\r\n/g, '\n');
  const portal = /(institution|admin)\.mjs\?v=/.test(s); const isPublic = /\/site\.js\?v=/.test(s) && !portal;
  const tag = portal ? GUARD : isPublic ? BRIDGE : ''; if (!tag) continue;
  if (s.includes(tag.slice(0, 40))) { plan.push([f, 'already']); continue; }
  const i = s.lastIndexOf('</body>'); if (i < 0) stop('no closing body tag in ' + f + '.');
  plan.push([f, portal ? 'dashboard' : 'public', crlf, s.slice(0, i) + tag + '\n' + s.slice(i)]);
}
const dash = plan.filter((p) => p[1] === 'dashboard' || (p[1] === 'already' && false)).length;
if (!plan.some((p) => p[1] === 'public' || p[1] === 'already')) stop('found no public pages that load /site.js.');
if (!plan.some((p) => p[1] === 'dashboard' || p[1] === 'already')) stop('found no dashboard pages.');
for (const p of plan) { if (p[1] === 'already') { console.log(p[0] + ': already done'); continue; } fs.writeFileSync(p[0], p[2] ? p[3].replace(/\n/g, '\r\n') : p[3]); console.log(p[0] + ': ' + p[1] + ' script added'); }
const ht = '.htaccess'; if (!fs.existsSync(ht)) stop('.htaccess not found.');
const hr = fs.readFileSync(ht, 'utf8');
if (/session-guard\\\.mjs/.test(hr)) console.log('.htaccess: already allowed');
else { if (!hr.includes('gst-admin\\.mjs')) stop('could not find gst-admin\\.mjs in .htaccess.'); fs.writeFileSync(ht, hr.replace('gst-admin\\.mjs', 'gst-admin\\.mjs|session-logic\\.mjs|session-core\\.mjs|auth-bridge\\.mjs|session-guard\\.mjs')); console.log('.htaccess: allowed the four files'); }
console.log('Done.');
