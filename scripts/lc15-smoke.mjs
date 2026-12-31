// Legal & Compliance Mark 05 Phase 15 (LC-051): smoke test of the live website after a deploy. Reads only; signs in to nothing; pays nothing.
// Run in cmd:  node scripts/lc15-smoke.mjs        (or: node scripts/lc15-smoke.mjs https://another-address)
const SITE = (process.argv[2] || 'https://azizschoolmanagementsystem.com').replace(/\/$/, '');
const FN = 'https://asia-south1-aziz-school-management-system.cloudfunctions.net';
const PAGES = ['/', '/features', '/pricing', '/about', '/contact', '/security', '/privacy', '/terms', '/register', '/refund-policy', '/delivery-policy', '/tuition-teacher', '/coaching-centre', '/exams', '/exams/wb-anm-gnm'];
let bad = 0; const ok = (good, what) => { console.log((good ? 'PASS  ' : 'FAIL  ') + what); if (!good) bad++; };
for (const p of PAGES) { const r = await fetch(SITE + p, { redirect: 'follow' }); const t = await r.text();
  ok(r.status === 200 && /<title>[^<]{10,}/.test(t) && /name="description"/.test(t) && /rel="canonical"/.test(t) && !/noindex/.test(t), p + '  ' + r.status + '  title, description, canonical, indexable');
  ok(/site\.js\?v=eh121-1/.test(t), p + '  has the new version'); }
const robots = await (await fetch(SITE + '/robots.txt')).text(); ok(/Disallow: \/admin/.test(robots) && /Disallow: \/account/.test(robots) && /Sitemap:/.test(robots), 'robots.txt keeps private areas out and names the sitemap');
const sm = await fetch(SITE + '/sitemap.xml'); const smt = await sm.text(); ok(sm.status === 200 && (smt.match(/<loc>/g) || []).length >= 15, 'sitemap.xml lists the public pages');
for (const p of ['/admin', '/account', '/app']) { const t = await (await fetch(SITE + p)).text(); ok(/noindex/.test(t), p + '  is not indexed'); }
for (const f of ['/.env', '/functions/index.js', '/firestore.rules', '/firebase.json']) { const r = await fetch(SITE + f); ok(r.status === 403 || r.status === 404, f + '  is not served (' + r.status + ')'); }
for (const ty of ['terms', 'privacy', 'refund', 'delivery']) { const r = await fetch(FN + '/publicPolicy?type=' + ty + '&lang=en'); ok(r.status === 200, 'publicPolicy ' + ty + '  ' + r.status); }
// Exam Hub Mark 01 (W001-W008): the new pages, their scripts, the header, and the live published count.
{ const t = await (await fetch(SITE + '/register')).text(); ok(/Exam Hub registration/.test(t) && /exam-register\.mjs\?v=eh-4/.test(t) && /href="\/tuition-teacher"/.test(t) && /href="\/coaching-centre"/.test(t), '/register  is Exam Hub registration with links to both business forms'); }
for (const [p, re] of [['/tuition-teacher', /data-reg-type="tuition"/], ['/coaching-centre', /data-reg-type="coaching"/], ['/exams/wb-anm-gnm', /exam-hub\.mjs/]]) { const t = await (await fetch(SITE + p)).text(); ok(re.test(t) && /href="\/exams"[^>]*>Exam Hub<\/a>/.test(t), p + '  has its own form or catalogue, and Exam Hub in the menu'); }
{ const r = await fetch(SITE + '/exam-hub'); const t = await r.text(); ok(r.status === 200 && /exam-app\.mjs\?v=eh-13/.test(t) && /noindex/.test(t), '/exam-hub  dashboard page is served and not indexed (' + r.status + ')'); }
{ const r = await fetch(SITE + '/login'); const t = await r.text(); ok(r.status === 200 && /login\.mjs\?v=lg-5/.test(t) && /noindex/.test(t), '/login  shared sign-in page is served and not indexed (' + r.status + ')'); }
{ const t = await (await fetch(SITE + '/features')).text(); ok(/<a class="btn" href="\/login">Sign in<\/a>/.test(t), '/features  header Sign in goes to /login'); }
for (const f of ['/exam-register.mjs', '/exam-hub.mjs', '/exam-app.mjs', '/register.mjs', '/login.mjs']) { const r = await fetch(SITE + f); ok(r.status === 200 && /javascript/.test(r.headers.get('content-type') || ''), f + '  is served (' + r.status + ')'); }
{ const r = await fetch(FN + '/examHub', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data: { action: 'catalogue' } }) }); const j = await r.json().catch(() => ({}));
  const ex = ((j.result || {}).exams || [])[0]; ok(r.status === 200 && ex && ex.id === 'wb-anm-gnm' && Number.isInteger(ex.published.total), 'examHub catalogue  ' + r.status + '  published papers: ' + (ex ? ex.published.total : '?')); }
// The webhook is not called here: a wrong-signature call raises a security alert for the owner. Its refusal is covered by tests/lc13-payments.emulator.test.mjs.
console.log(bad ? '\n' + bad + ' check(s) failed.' : '\nAll checks passed.'); process.exitCode = bad ? 1 : 0;
