// Fixes two things the tests found after the GST batch:
// 1. .htaccess did not allow gst-admin.mjs, so the live site would answer 404 for the GST screen.
// 2. The pricing page lost the sentence the existing pricingrev test (and the published refund policy) requires.
// node scripts\fix-gst-served.mjs   (safe to run twice)
import fs from 'node:fs';
const rd = (f) => { const s = fs.readFileSync(f, 'utf8'); return { crlf: s.includes('\r\n'), s: s.replace(/\r\n/g, '\n') }; };
const wr = (f, o, s) => fs.writeFileSync(f, o.crlf ? s.replace(/\n/g, '\r\n') : s);
const stop = (m) => { console.error('STOP: ' + m + ' Nothing more was changed.'); process.exit(1); };
{ const f = '.htaccess'; const o = rd(f);
  if (/gst-admin\\\.mjs/.test(o.s)) console.log(f + ': gst-admin.mjs already allowed');
  else { if (!o.s.includes('pricing-revenue-admin\\.mjs')) stop('could not find pricing-revenue-admin\\.mjs in ' + f + '.'); wr(f, o, o.s.replace('pricing-revenue-admin\\.mjs', 'pricing-revenue-admin\\.mjs|gst-admin\\.mjs')); console.log(f + ': gst-admin.mjs allowed'); } }
{ const f = 'public/site/pricing.html'; const o = rd(f);
  if (/setup fee is not refunded once setup work has started/i.test(o.s)) console.log(f + ': refund sentence already there');
  else { const a = '<div id="plan-cards"></div>'; if (!o.s.includes(a)) stop('could not find the plan cards in ' + f + '.');
    wr(f, o, o.s.replace(a, a + '\n<p class="note center" id="refund-note">Refunds: the setup fee is not refunded once setup work has started, and subscription already paid is not refunded.</p>')); console.log(f + ': refund sentence added'); } }
// browsers keep the pricing page a short time; nothing to bump for html.
console.log('Done.');
