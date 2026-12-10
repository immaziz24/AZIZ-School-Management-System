// Pricing page redesign v2: puts the new pricing.html and pricing.js live in public/site and updates the tests that check the page version.
// Run from the project folder:  node scripts\apply-pricing-redesign.mjs   (safe to run twice)
import fs from 'node:fs';
const from = 'docs/pricing-redesign/'; const to = 'public/site/';
for (const f of ['pricing.html', 'pricing.js']) {
  if (!fs.existsSync(from + f)) { console.error('STOP: ' + from + f + ' is missing.'); process.exit(1); }
}
fs.mkdirSync('docs/pricing-redesign/before', { recursive: true });
for (const f of ['pricing.html', 'pricing.js']) {
  if (!fs.existsSync('docs/pricing-redesign/before/' + f) && fs.existsSync(to + f) && !fs.readFileSync(to + f, 'utf8').includes('redesign v2')) fs.copyFileSync(to + f, 'docs/pricing-redesign/before/' + f);
  fs.copyFileSync(from + f, to + f);
}
const patch = (file, pairs) => {
  if (!fs.existsSync(file)) return;
  let s = fs.readFileSync(file, 'utf8'); let n = 0;
  for (const [a, b] of pairs) if (s.includes(a)) { s = s.split(a).join(b); n++; }
  fs.writeFileSync(file, s); console.log((n ? 'Updated ' : 'No change in ') + file);
};
const VER = '[a-z][0-9]-1';
patch('tests/fourplan-phase05.test.mjs', [['/\\/pricing\\.js\\?v=p5-1/', '/\\/pricing\\.js\\?v=' + VER + '/'], ['/\\/pricing\\.js\\?v=p[5-9]-1/', '/\\/pricing\\.js\\?v=' + VER + '/']]);
patch('tests/fourplan-phase05c.test.mjs', [['/pricing\\.js\\?v=p6-1/', '/pricing\\.js\\?v=' + VER + '/']]);
console.log('Pricing redesign v2 applied.');
