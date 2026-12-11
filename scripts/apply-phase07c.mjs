// Phase 07 fix: the Pricing revenue screen belongs in the Super Admin side menu under the route "pricingrev" (the existing pricingrev test expects it).
// Run after apply-phase07b.mjs.  node scripts\apply-phase07c.mjs   (safe to run twice)
import fs from 'node:fs';
const rd = (f) => { const s = fs.readFileSync(f, 'utf8'); return { crlf: s.includes('\r\n'), s: s.replace(/\r\n/g, '\n') }; };
const wr = (f, o, s) => fs.writeFileSync(f, o.crlf ? s.replace(/\n/g, '\r\n') : s);
const stop = (m) => { console.error('STOP: ' + m + ' Nothing more was changed.'); process.exit(1); };
// 1. side menu entry
{ const f = 'public/admin.html'; const o = rd(f); let s = o.s;
  if (s.includes('data-r="pricingrev"')) console.log(f + ': already has the menu entry');
  else { const m = s.match(/^([ \t]*)<a class="item" data-r="behaviour" href="#\/behaviour">User behaviour<\/a>/m); if (!m) stop('could not find the "User behaviour" menu line in ' + f + '.');
    s = s.replace(m[0], m[1] + '<a class="item" data-r="pricingrev" href="#/pricingrev">Pricing revenue</a>\n' + m[0]); wr(f, o, s); console.log(f + ': menu entry added'); } }
// 2. route name and plan-bar link use the same name
for (const f of ['public/admin.mjs', 'public/plan-hub-admin.mjs']) { const o = rd(f); const s = o.s.split('pricingrevenue').join('pricingrev'); if (s !== o.s) { wr(f, o, s); console.log(f + ': route renamed to pricingrev'); } }
{ const f = 'public/admin.mjs'; const o = rd(f); let s = o.s;
  if (!s.includes("name === 'pricingrev'")) { const a = "    else if (name === 'planhub') {"; if (!s.includes(a)) stop('could not find the planhub route in ' + f + '.');
    s = s.replace(a, "    else if (name === 'pricingrev') { const m = await import('./pricing-revenue-admin.mjs?v=p7b-1'); await m.viewPricingRevenue({ h, show, toast }); }\n" + a); wr(f, o, s); console.log(f + ': route added'); } else console.log(f + ': route ok'); }
// 3. cache bump so browsers load the new admin.mjs
for (const f of ['public/admin.html', ...fs.readdirSync('tests').filter((x) => x.endsWith('.mjs')).map((x) => 'tests/' + x)]) { const o = rd(f); const s = o.s.split('admin.mjs?v=batch-143').join('admin.mjs?v=batch-144').split('admin.mjs?v=batch-142').join('admin.mjs?v=batch-144'); if (s !== o.s) { wr(f, o, s); console.log(f + ': admin.mjs version bumped'); } }
console.log('Done.');
