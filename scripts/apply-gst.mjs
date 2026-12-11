// GST and Tax Settings wiring. node scripts\apply-gst.mjs   (safe to run twice; stops with a message if a file looks different)
import fs from 'node:fs';
const BLOCK = "\n// ---- GST and Tax Settings (phase08-gst) ----\n// Off by default. Settings live in platform-only documents with no browser rules. See functions/gst.js and gst-api.js.\nconst gstApi = require('./gst-api')({ db, Timestamp, requirePlatformAdmin, accessAudit, newEventId, today: () => billIstDay(Date.now()), HttpsError });\ngstApi06 = gstApi;\nexports.adminGstGet = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => gstApi.get(request));\nexports.adminGstSaveDraft = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => gstApi.saveDraft(request));\nexports.adminGstPreview = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => gstApi.preview(request));\nexports.adminGstDiscard = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => gstApi.discard(request));\nexports.adminGstPublish = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => gstApi.publish(request));\nexports.publicTaxInfo = onCall({ memory: '256MiB', timeoutSeconds: 30 }, () => gstApi.publicInfo());\n";
const rd = (f) => { const s = fs.readFileSync(f, 'utf8'); return { crlf: s.includes('\r\n'), s: s.replace(/\r\n/g, '\n') }; };
const wr = (f, o, s) => fs.writeFileSync(f, o.crlf ? s.replace(/\n/g, '\r\n') : s);
const stop = (m) => { console.error('STOP: ' + m + ' Nothing more was changed.'); process.exit(1); };
function patch(file, marker, edits) {
  const o = rd(file); let s = o.s; if (s.includes(marker)) { console.log(file + ': already done'); return; }
  for (const [from, to, label] of edits) { if (!s.includes(from)) stop('could not find ' + label + ' in ' + file + '.'); s = s.replace(from, to); }
  wr(file, o, s); console.log(file + ': updated');
}
patch('functions/index.js', 'phase08-gst', [
  ["const sub06 = require('./subscription');", "const sub06 = require('./subscription');\nlet gstApi06 = null; // phase08-gst: set further down\nconst gstFor06 = async (amount, service, state) => (gstApi06 ? gstApi06.forLine({ amount, service, customerStateCode: state }) : null);", 'the sub06 line'],
  ["    await invoices.doc(nextId).create({ period: nextPeriod, amount, dueOn: renewsOn, status: 'due', note: 'Made automatically' })",
   "    const g06 = typeof gstFor06 === 'function' ? await gstFor06(amount, months === 12 ? 'yearly' : months === 6 ? 'halfyearly' : months === 3 ? 'quarterly' : 'monthly', '') : null; // phase08-gst: null while GST is off\n    await invoices.doc(nextId).create({ period: nextPeriod, amount: g06 ? g06.total : amount, ...(g06 ? { gst: g06 } : {}), dueOn: renewsOn, status: 'due', note: 'Made automatically' })", 'the renewal invoice line'],
  ["// ---- Batch 8: bus location (feature 082) ----", BLOCK + "\n// ---- Batch 8: bus location (feature 082) ----", 'the Batch 8 marker']]);
patch('functions/pricingrev.js', 'phase08-gst', [
  ["  let mrr = 0; let addonMrr = 0;", "  let taxPaid = 0; // phase08-gst\n  let mrr = 0; let addonMrr = 0;", 'the mrr line'],
  ["      collected[type] += got; refunds += n(i.refunded);", "      collected[type] += got; refunds += n(i.refunded); if (i.gst && i.status === 'paid') taxPaid += n(i.gst.tax);", 'the collected line'],
  ["tax: 0, undatedPartPayments", "tax: Math.round(taxPaid * 100) / 100, undatedPartPayments", 'the tax field']]);
patch('public/pricing-revenue-admin.mjs', 'phase08-gst', [
  ["['GST', 'Not charged']", "['GST collected (already inside the amounts above)', c.tax ? rs(c.tax) : 'Not charged'] /* phase08-gst */", 'the GST row']]);
// screen: route, menu entry, plan-bar link
patch('public/admin.mjs', "name === 'gst'", [["    else if (name === 'planhub') {", "    else if (name === 'gst') { const m = await import('./gst-admin.mjs?v=gst-1'); await m.viewGst({ h, show, toast }); }\n    else if (name === 'planhub') {", 'the planhub route']]);
{ const f = 'public/admin.html'; const o = rd(f); let s = o.s;
  if (s.includes('data-r="gst"')) console.log(f + ': already has the menu entry');
  else { const m = s.match(/^([ \t]*)<a class="item" data-r="pricingrev" href="#\/pricingrev">Pricing revenue<\/a>/m); if (!m) stop('could not find the Pricing revenue menu line in ' + f + ' (run apply-phase07c first).');
    s = s.replace(m[0], m[0] + '\n' + m[1] + '<a class="item" data-r="gst" href="#/gst">GST and tax settings</a>'); wr(f, o, s); console.log(f + ': menu entry added'); } }
patch('public/plan-hub-admin.mjs', "'#/gst'", [
  ["'analytics', 'pricingrev']);", "'analytics', 'pricingrev', 'gst']);", 'the ROUTES list'],
  ["    (() => { const a = h('a', { href: '#/pricingrev' }, 'Revenue report');", "    (() => { const g = h('a', { href: '#/gst' }, 'GST and tax'); if (here === '#/gst') g.setAttribute('aria-current', 'page'); return g; })(),\n    (() => { const a = h('a', { href: '#/pricingrev' }, 'Revenue report');", 'the Revenue report link']]);
const bump = (file, from, to) => { if (!fs.existsSync(file)) return; const o = rd(file); if (o.s.includes(from)) { wr(file, o, o.s.split(from).join(to)); console.log(file + ': ' + from + ' -> ' + to); } };
for (const f of ['public/admin.html', 'public/admin.mjs', ...fs.readdirSync('tests').filter((x) => x.endsWith('.mjs')).map((x) => 'tests/' + x)]) { bump(f, 'admin.mjs?v=batch-144', 'admin.mjs?v=batch-145'); bump(f, 'plan-hub-admin.mjs?v=fp4-2', 'plan-hub-admin.mjs?v=fp4-3'); }
console.log('Done.');
