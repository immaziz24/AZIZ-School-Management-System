// Repairs public/plan-hub-admin.mjs, which was committed with leftover git merge markers (<<<<<<<, =======, >>>>>>>) and so failed to load.
// Keeps the newest version of the file (with the auto-prices code) and removes the markers and the older duplicate text.
// node scripts\fix-plan-hub-conflict.mjs   (safe to run twice)
import fs from 'node:fs';
const f = 'public/plan-hub-admin.mjs';
const raw = fs.readFileSync(f, 'utf8'); const crlf = raw.includes('\r\n'); const lines = raw.replace(/\r\n/g, '\n').split('\n');
const isMarker = (l) => /^(<{7}|={7}|>{7})( |$)/.test(l);
const clean = !lines.some(isMarker);
if (!clean) {
const first = lines.findIndex((l) => /^<{7}/.test(l));
const keep = lines.findIndex((l) => l.startsWith('// Auto prices: change the monthly price and the other three cycles move by the same percentage'));
if (keep < first) { console.error('STOP: the file does not look like the conflict I expected. Nothing was changed.'); process.exit(1); }
const out = [...lines.slice(0, first), ...lines.slice(keep).filter((l) => !isMarker(l))];
const text = out.join('\n');
if ((text.match(/export function installPlanBar/g) || []).length !== 1 || !/export function barNode/.test(text) || !/export async function viewPlanHub/.test(text) || !/installAutoPrices\(\);\n  const box/.test(text)) { console.error('STOP: the repaired file failed my checks. Nothing was changed.'); process.exit(1); }
fs.writeFileSync(f, crlf ? text.replace(/\n/g, '\r\n') : text); console.log(f + ': merge markers removed.');
} else console.log(f + ': no merge markers.');
// Browsers may have kept the broken file, so give the repaired one a new version number.
const rd = (p) => { const s = fs.readFileSync(p, 'utf8'); return { crlf: s.includes('\r\n'), s: s.replace(/\r\n/g, '\n') }; };
const bump = (p, from, to) => { if (!fs.existsSync(p)) return; const o = rd(p); if (o.s.includes(from)) { fs.writeFileSync(p, o.crlf ? o.s.split(from).join(to).replace(/\n/g, '\r\n') : o.s.split(from).join(to)); console.log(p + ': ' + from + ' -> ' + to); } };
for (const p of ['public/admin.mjs', 'public/admin.html', ...fs.readdirSync('tests').filter((x) => x.endsWith('.mjs')).map((x) => 'tests/' + x)]) { bump(p, 'plan-hub-admin.mjs?v=fp4-3', 'plan-hub-admin.mjs?v=fp4-4'); bump(p, 'admin.mjs?v=batch-145', 'admin.mjs?v=batch-146'); }
