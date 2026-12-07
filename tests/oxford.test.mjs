// Oxford Royal, Phase 2: static checks on the files. The theme must stay inside the signed-in screens and be off by default.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const css = read('public/oxford-royal.css');
const mjs = read('public/oxford-royal.mjs');

// Rule selectors outside @media blocks and inside them, without comments.
function selectors(text) {
  const bare = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const re = /([^{}]+)\{/g; let m;
  while ((m = re.exec(bare))) { const s = m[1].trim(); if (s && !s.startsWith('@')) out.push(s); }
  return out;
}

test('every style rule is scoped to the Oxford Royal attribute', () => {
  const bad = [];
  for (const group of selectors(css)) for (const part of group.split(',')) { if (!part.trim().startsWith('[data-theme="oxford-royal"]')) bad.push(part.trim()); }
  assert.deepEqual(bad, []);
});

test('the colour tokens match the roadmap', () => {
  for (const hex of ['#142C50', '#2457A7', '#C5A15A', '#F4F7FC', '#FFFFFF', '#E8EFFB', '#182C46', '#64748B', '#DCE4EF', '#1B468C', '#294A76', '#DCE6F5', '#15803D', '#E8F5EC', '#B45309', '#FFF4DE', '#B91C1C', '#FDECEC', '#7C3AED', '#0D9488']) assert.ok(css.includes(hex), hex);
});

test('gold is never used as a text colour', () => {
  assert.ok(!/[^-]color:var\(--az-accent\)/.test(css));
  assert.ok(!/[^-]color:#C5A15A/i.test(css));
});

test('the theme is off for everybody by default and only a preview switch can turn it on', () => {
  assert.match(mjs, /export const ENABLED = \[\];/);
  assert.match(mjs, /oxford=1|get\('oxford'\)/);
});

test('the attribute is set only when signed in and removed otherwise', () => {
  assert.match(mjs, /setAttribute\('data-theme', 'oxford-royal'\)/);
  assert.match(mjs, /removeAttribute\('data-theme'\)/);
  assert.match(mjs, /const active = !!on && oxfordWanted\(portal\)/);
});

test('the school app switches it from the signed-in state and the tuition and coaching app from the portal', () => {
  const ui = read('public/ui.mjs');
  assert.match(ui, /oxfordOn\(signedIn, 'school'\)/);
  const inst = read('public/institution.mjs');
  assert.match(inst, /oxfordOn\(true, inst\.type\)/);
  assert.match(inst, /function signInPanel\(note = ''\) \{\n  oxfordOn\(false\);/);
});

test('the new files are allowed by .htaccess and linked, with matching version tags', () => {
  const ht = read('.htaccess');
  assert.match(ht, /oxford-royal\\\.mjs\|oxford-royal\\\.css/);
  assert.match(read('public/index.html'), /oxford-royal\.css\?v=or-1/);
  assert.match(read('public/institution.html'), /oxford-royal\.css\?v=or-1/);
  assert.equal((read('public/index.html').match(/ui\.mjs\?v=batch-96/g) || []).length, 2);
  assert.match(read('public/institution.html'), /institution\.mjs\?v=tc-47/);
  assert.match(read('public/sw.js'), /aziz-shell-v9/);
});

test('the public website, Super Admin and school public pages do not use the theme', () => {
  for (const p of ['public/site/site.css', 'public/site/site.js', 'public/admin.html', 'public/admin.mjs', 'public/school.html', 'public/school.mjs', 'public/sign-in.css', 'public/tuition-obsidian.css'])
    assert.ok(!/oxford/i.test(read(p)), p);
  for (const p of ['index', 'features', 'pricing', 'security', 'about', 'contact', 'privacy', 'terms', 'register']) assert.ok(!/oxford/i.test(read('public/site/' + p + '.html')), p);
});

test('no backend, rules or Android files are part of this change', () => {
  assert.ok(!/oxford/i.test(read('firestore.rules')));
  assert.ok(!/oxford/i.test(read('storage.rules')));
});
