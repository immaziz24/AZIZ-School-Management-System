// Mobile Experience 2.0, batch M1: the public website header, the mobile menu panel and the phone hero.
// These are static checks on the files; the layout itself was checked in a real browser at 15 screen widths.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const pages = ['index', 'features', 'pricing', 'security', 'about', 'contact', 'privacy', 'terms', 'register', 'tuition-teacher', 'coaching-centre', 'exams', 'exam-wb-anm-gnm'];
const css = read('public/site/site.css');
const js = read('public/site/site.js');

test('every public page, the registration page included, loads the same new stylesheet and menu script', () => {
  for (const p of pages) {
    const html = read('public/site/' + p + '.html');
    assert.match(html, /\/site\.css\?v=eh121-1/, p);
    assert.match(html, /<script type="module" src="\/site\.js\?v=eh121-1"><\/script>/, p);
    assert.doesNotMatch(html, /batch-57/, p);
    assert.match(html, /<button class="burger"[^>]*aria-controls="site-links"/, p);
  }
  assert.doesNotMatch(read('public/site/register.html'), /<script>\(function\(\)\{var b=document\.querySelector\('\.burger'\)/);
});

test('no page blocks pinch-to-zoom', () => {
  for (const p of pages) assert.doesNotMatch(read('public/site/' + p + '.html'), /user-scalable\s*=\s*no|maximum-scale\s*=\s*1(?![.\d]*[1-9])/i, p);
});

test('the header sits above the page so the open menu is never covered', () => {
  assert.match(css, /header\{position:sticky;top:0;z-index:50\}/);
  assert.match(css, /@media\(max-width:1180px\)\{[\s\S]*?\.links,\.links\.open\{position:fixed;/);
  assert.match(css, /\.links\.open\{visibility:visible;opacity:1/);
  assert.match(css, /body\.menu-open\{overflow:hidden\}/);
  assert.match(css, /\.links a,\.btn\{white-space:nowrap\}/);
});

test('the menu script locks scrolling, moves and traps focus, and closes on Escape, a link or a wider window', () => {
  assert.match(js, /matchMedia\('\(max-width: 1180px\)'\)/);
  assert.match(js, /document\.body\.classList\.toggle\('menu-open', open\)/);
  assert.match(js, /aria-label', open \? 'Close menu' : 'Open menu'/);
  assert.match(js, /event\.key === 'Escape'[\s\S]*restoreFocus: true/);
  assert.match(js, /event\.key !== 'Tab'/);
  assert.match(js, /menuQuery\.addEventListener\('change', \(\) => setMenu\(false\)\)/);
});

test('phones skip the WebGL scene and reduced motion still turns it off', () => {
  assert.match(js, /if \(canvas && small\) \{ document\.body\.classList\.add\('no3d', 'mobile3d'\); canvas\.remove\(\); \}/);
  assert.match(js, /if \(!canvas \|\| reduced \|\| small\) return;/);
  assert.match(css, /body\.mobile3d \.orb\{display:none\}/);
});

test('the contact form uses the real support address and the dashboard preview is labelled as sample data', () => {
  assert.doesNotMatch(js, /example-saas/);
  assert.match(js, /support@azizschoolmanagementsystem\.com/);
  assert.match(read('public/site/index.html'), /<span class="sample-note">Illustrative sample data<\/span>/);
});

test('the navigation buttons the other tests rely on are unchanged on every page', () => {
  for (const p of pages) assert.match(read('public/site/' + p + '.html'), /href="\/login">Sign in<\/a><a class="btn" href="\/register">Registration<\/a><a class="btn gold-bg" href="\/contact\?topic=demo">Book a demo<\/a>/, p);
});

test('tablets and desktop mode keep Features, Pricing and Sign in in the bar; normal phone view keeps them in the menu', () => {
  // Exam Hub Mark 01 (W002): Registration also stays in the bar on phones (the other quick links hide under 700px).
  for (const p of pages) assert.match(read('public/site/' + p + '.html'), /<div class="quick"><a href="\/features"( class=on)?>Features<\/a><a href="\/pricing"( class=on)?>Pricing<\/a><a class="btn" href="\/login">Sign in<\/a><a class="btn quick-reg" href="\/register">Registration<\/a><\/div>\r?\n<button class="burger"/, p);
  assert.match(css, /@media\(max-width:699px\)\{\r?\n  \.quick\{display:flex;[^}]*\}\r?\n  \.quick a:not\(\.quick-reg\)\{display:none\}/);
  assert.match(css, /\.quick\{display:none\}/);
  assert.match(css, /@media\(min-width:700px\) and \(max-width:1180px\)\{\r?\n  \.quick\{display:flex;/);
});
