// Legal & Compliance Mark 05 Phase 13 (LC-044) and Part 15: no secret, private key or server credential is in any file the website serves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../public/', import.meta.url));
const files = []; (function walk(d) { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) { if (n !== 'node_modules' && n !== 'fonts') walk(p); } else if (/\.(m?js|html|css|json|txt|xml|webmanifest)$/.test(n)) files.push(p); } })(root);
const BAD = [[/rzp_live_[A-Za-z0-9]{6,}/, 'a live Razorpay key id'], [/-----BEGIN (RSA |EC )?PRIVATE KEY-----/, 'a private key'], [/"private_key"\s*:/, 'a service-account key'], [/\bsk_(live|test)_[A-Za-z0-9]{10,}/, 'a secret key'],
  [/key_secret\s*[:=]\s*['"][A-Za-z0-9]{12,}/i, 'a Razorpay key secret'], [/\bre_[A-Za-z0-9]{20,}\b/, 'a Resend API key'], [/whsec_[A-Za-z0-9]{10,}/, 'a webhook secret'], [/\bAIza[0-9A-Za-z_-]{35}\b/, 'a Google key outside the Firebase web config (that one is public by design)']];
test('LC-044: no secrets in the website files', () => {
  assert.ok(files.length > 50, 'files found: ' + files.length);
  for (const f of files) { const t = readFileSync(f, 'utf8'); for (const [re, what] of BAD) { if (/^a Google key/.test(what) && /apiKey\s*:/.test(t)) continue; assert.doesNotMatch(t, re, what + ' in ' + f.slice(root.length)); } }
});
test('LC-048: private areas stay out of search engines; the sitemap lists the public pages', () => {
  const robots = readFileSync(join(root, 'robots.txt'), 'utf8'); for (const p of ['/app', '/admin', '/account', '/institution', '/teacher', '/pay', '/verify', '/track', '/timetable']) assert.match(robots, new RegExp('Disallow: ' + p + '\\b'), p);
  const sm = readFileSync(join(root, 'sitemap.xml'), 'utf8'); for (const p of ['/', '/features', '/pricing', '/about', '/contact', '/privacy', '/terms', '/refund-policy', '/delivery-policy', '/security', '/register']) assert.ok(sm.includes('<loc>https://azizschoolmanagementsystem.com' + (p === '/' ? '/' : p) + '</loc>'), p);
  for (const f of ['index.html', 'admin.html', 'account.html', 'institution.html', 'teacher.html', 'pay.html', 'verify.html', 'track.html', 'timetable.html']) assert.match(readFileSync(join(root, f), 'utf8'), /<meta name="robots" content="noindex/, f);
  for (const f of ['index', 'features', 'pricing', 'about', 'contact', 'privacy', 'terms', 'refund-policy', 'delivery-policy', 'security', 'register']) { const t = readFileSync(join(root, 'site', f + '.html'), 'utf8');
    assert.match(t, /<title>[^<]{10,}<\/title>/, f); assert.match(t, /<meta name="description" content="[^"]{30,}"/, f); assert.match(t, /<link rel="canonical" href="https:\/\/azizschoolmanagementsystem\.com/, f); assert.doesNotMatch(t, /noindex/, f); }
});
