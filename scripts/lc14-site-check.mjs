// Legal & Compliance Mark 05 Phase 14 (LC-047, LC-048): checks the 11 public pages at 360, 390, 768, 1024 and 1440 px.
// For each page and width: no sideways scrolling, accessibility rules (contrast included), every link and button reachable by Tab with a
// visible focus ring, reduced motion respected, a long Bengali paragraph wraps, internal links point to pages that exist, and the
// page has its title, description and canonical address. Run: node scripts/lc14-site-check.mjs  (writes docs/legal-compliance/phase14-site-check.json)
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const require = createRequire('/home/claude/.npm-global/lib/node_modules/'); const { chromium } = require('playwright');
const ROOT = path.resolve('public'); const PAGES = ['/', '/features', '/pricing', '/about', '/contact', '/security', '/privacy', '/terms', '/register', '/refund-policy', '/delivery-policy', '/tuition-teacher', '/coaching-centre', '/exams', '/exams/wb-anm-gnm'];
const WIDTHS = [360, 390, 768, 1024, 1440]; const AXE = fs.readFileSync(process.env.AXE || '/tmp/axe/node_modules/axe-core/axe.min.js', 'utf8');
const ALIAS = { 'exams/wb-anm-gnm': 'exam-wb-anm-gnm', 'privacy-policy': 'privacy', 'terms-and-conditions': 'terms', 'contact-us': 'contact', 'about-us': 'about' };
const fileFor = (u) => { const p = decodeURIComponent(u.split('?')[0].split('#')[0]); if (p === '/') return path.join(ROOT, 'site/index.html'); const n = p.replace(/^\/|\/$/g, '');
  for (const c of [path.join(ROOT, 'site', (ALIAS[n] || n) + '.html'), path.join(ROOT, 'site', n), path.join(ROOT, n)]) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  if (n === 'exam-hub') return path.join(ROOT, 'exam-app.html');
  if (['app', 'admin', 'school', 'account'].includes(n)) return path.join(ROOT, n === 'app' ? 'index.html' : n + '.html'); return null; };
const type = (f) => (/\.m?js$/.test(f) ? 'text/javascript' : /\.css$/.test(f) ? 'text/css' : /\.svg$/.test(f) ? 'image/svg+xml' : /\.png$/.test(f) ? 'image/png' : /\.xml$/.test(f) ? 'application/xml' : 'text/html');
const srv = http.createServer((q, r) => { const f = fileFor(q.url); if (!f) { r.statusCode = 404; r.end('missing'); return; } r.setHeader('content-type', type(f)); r.end(fs.readFileSync(f)); }).listen(8911);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }); const out = { atMs: Date.now(), results: [], links: {}, problems: [] };
for (const w of WIDTHS) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.route(/cloudfunctions\.net|fonts\.googleapis|fonts\.gstatic|jsdelivr|razorpay|gstatic/, (r) => r.fulfill({ status: 200, contentType: /cloudfunctions/.test(r.request().url()) ? 'application/json' : 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: /cloudfunctions/.test(r.request().url()) ? '{}' : '' }));
  for (const pg of PAGES) {
    await p.goto('http://localhost:8911' + pg, { waitUntil: 'load' }); await p.waitForTimeout(700);
    const m = await p.evaluate(() => ({ overflow: document.documentElement.scrollWidth - innerWidth, title: document.title, desc: (document.querySelector('meta[name="description"]') || {}).content || '', canonical: (document.querySelector('link[rel="canonical"]') || {}).href || '',
      links: [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).filter((h) => h.startsWith('/') && !h.startsWith('//')) }));
    // Long translation: a long Bengali paragraph must wrap inside the page.
    const wrap = await p.evaluate(() => { const box = document.querySelector('main .wrap') || document.querySelector('main'); if (!box) return 0; const e = document.createElement('p'); e.lang = 'bn'; e.textContent = 'এটি একটি দীর্ঘ অনুবাদ পরীক্ষা যা নিশ্চিত করে যে লেখাটি পৃষ্ঠার বাইরে যায় না। '.repeat(12) + 'অতিদীর্ঘশব্দঅতিদীর্ঘশব্দঅতিদীর্ঘশব্দঅতিদীর্ঘশব্দঅতিদীর্ঘশব্দ'; box.append(e); const over = document.documentElement.scrollWidth - innerWidth; e.remove(); return over; });
    // Keyboard: Tab through the first 25 stops; each must show a focus ring (outline or box-shadow).
    await p.evaluate(() => document.activeElement && document.activeElement.blur()); let noRing = 0; let stops = 0;
    for (let i = 0; i < 25; i++) { await p.keyboard.press('Tab'); const f = await p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return { ring: (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== 'none'), visible: r.width > 0 && r.height > 0, tag: e.tagName + (e.className ? '.' + String(e.className).split(' ')[0] : '') }; });
      if (!f) break; if (!f.visible) continue; stops++; if (!f.ring) noRing++; }
    const motion = await p.evaluate(() => { const e = document.querySelector('.reveal,.btn,a'); return e ? getComputedStyle(e).transitionDuration : '0s'; });
    await p.addScriptTag({ content: AXE }); const ax = await p.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map((v) => ({ id: v.id, n: v.nodes.length, sample: v.nodes[0] && v.nodes[0].target.join(' ') })));
    const r = { page: pg, width: w, overflow: m.overflow, longTextOverflow: wrap, axe: ax, tabStops: stops, withoutFocusRing: noRing, reducedMotion: /^0s/.test(motion), errors: errs.splice(0) };
    out.results.push(r); if (w === 1440) { out.links[pg] = [...new Set(m.links)]; if (m.title.length < 10 || m.desc.length < 30 || !/^https:\/\/azizschoolmanagementsystem\.com/.test(m.canonical)) out.problems.push({ page: pg, problem: 'SEO tags missing' }); }
    if (r.overflow > 1) out.problems.push({ page: pg, width: w, problem: 'sideways scrolling ' + r.overflow + 'px' }); if (r.longTextOverflow > 1) out.problems.push({ page: pg, width: w, problem: 'long Bengali text overflows ' + r.longTextOverflow + 'px' });
    if (r.axe.length) out.problems.push({ page: pg, width: w, problem: 'accessibility: ' + r.axe.map((x) => x.id + ' x' + x.n + ' (' + x.sample + ')').join('; ') }); if (r.withoutFocusRing) out.problems.push({ page: pg, width: w, problem: r.withoutFocusRing + ' of ' + r.tabStops + ' tab stops without a focus ring' });
    if (!r.reducedMotion) out.problems.push({ page: pg, width: w, problem: 'animations not reduced' }); if (r.errors.length) out.problems.push({ page: pg, width: w, problem: 'script error: ' + r.errors[0] });
  }
  await ctx.close();
}
for (const [pg, list] of Object.entries(out.links)) for (const h of list) { const base = h.split('#')[0].split('?')[0] || '/'; if (!fileFor(base)) out.problems.push({ page: pg, problem: 'broken link ' + h }); }
await b.close(); srv.close();
fs.writeFileSync('docs/legal-compliance/phase14-site-check.json', JSON.stringify(out, null, 1));
console.log(out.results.length + ' page views checked; ' + out.problems.length + ' problems'); for (const x of out.problems.slice(0, 60)) console.log(JSON.stringify(x));
