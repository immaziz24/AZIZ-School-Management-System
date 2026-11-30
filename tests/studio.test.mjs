// Tests for the Tuition profile studio: server validation, privacy (account email never on the card), the card model, and the wiring of the new files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import nodeCrypto from 'node:crypto';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = read('functions/index.js');
const grab = (n) => { const m = src.match(new RegExp('// --- ' + n + ' rules begin[\\s\\S]*?// --- ' + n + ' rules end ---')); assert.ok(m, n + ' block missing'); return m[0]; };
const code = 'class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }\n' + grab('institution') + grab('studio');
const lib = new Function('nodeCrypto', code + '\n; return { checkStudio, checkStudioImage, STUDIO_THEMES, STUDIO_SIZES };')(nodeCrypto);
const card = await import('../public/profile-card.mjs');

const ok = (pro = {}, extra = {}) => lib.checkStudio({ pro: { name: 'Rina Das', ...pro }, centre: {}, design: {}, ...extra });

test('only the teacher name is required; everything else is optional', () => {
  const r = lib.checkStudio({ pro: { name: 'Rina Das' } });
  assert.equal(r.ok, true);
  assert.equal(lib.checkStudio({ pro: { name: 'R' } }).errors['pro.name'].length > 0, true);
  assert.equal(lib.checkStudio({}).ok, false);
});
test('phones, email, PIN, year and web addresses are checked', () => {
  assert.ok(ok({ mobile: 'abc' }).errors['pro.mobile']);
  assert.ok(ok({ publicEmail: 'nope' }).errors['pro.publicEmail']);
  assert.ok(ok({ experienceYears: 99 }).errors['pro.experienceYears']);
  assert.ok(ok({}, { centre: { pin: '12' } }).errors['centre.pin']);
  assert.ok(ok({}, { centre: { estYear: 1800 } }).errors['centre.estYear']);
  assert.ok(ok({}, { centre: { website: 'javascript:alert(1)' } }).errors['centre.website']);
  assert.ok(ok({}, { centre: { mapsUrl: 'ftp://x.com/a' } }).errors['centre.mapsUrl']);
  assert.equal(ok({}, { centre: { website: 'https://example.com', instagram: '@rina.das' } }).ok, true);
});
test('design values come from an allowlist and are clamped', () => {
  const r = lib.checkStudio({ pro: { name: 'Rina' }, design: { theme: 'hacked', font: 'x', size: 'huge', portraitSize: 9, portraitX: 900, align: 'up', border: 'wild', qrTarget: 'x', bg: '#12', accent: '#d5b775' } });
  assert.ok(r.errors['design.bg']);
  assert.equal(r.clean.design.theme, 'obsidian'); assert.equal(r.clean.design.font, 'cormorant'); assert.equal(r.clean.design.size, 'portrait');
  assert.equal(r.clean.design.portraitSize, 0.5); assert.equal(r.clean.design.portraitX, 50); assert.equal(r.clean.design.align, 'left'); assert.equal(r.clean.design.border, 'fine'); assert.equal(r.clean.design.accent, '#D5B775');
});
test('the card themes, poster templates and seven sizes match the agreed list', async () => {
  const poster = await import('../public/poster.mjs');
  assert.deepEqual(lib.STUDIO_THEMES, ['obsidian', 'midnight', 'emerald', 'ivory', 'burgundy', 'platinum', 'imperial', 'signature', 'royal']);
  assert.deepEqual([...Object.keys(card.THEMES), ...Object.keys(poster.POSTERS)], lib.STUDIO_THEMES);
  assert.deepEqual(lib.STUDIO_SIZES, Object.keys(card.SIZES));
  assert.deepEqual(Object.values(card.SIZES).map((s) => s.w + 'x' + s.h), ['1080x1080', '1080x1440', '1080x1350', '1080x1920', '1920x1080', '2480x3508', '3508x2480']);
  assert.equal(poster.isPoster('royal'), true); assert.equal(poster.isPoster('obsidian'), false); assert.equal(poster.isPoster('__proto__'), false);
  const exact = { obsidian: ['#080808', '#191919', '#D5B775', '#F5F1E8'], midnight: ['#071222', '#172D4C', '#DFBF7D', '#F4F6FA'], emerald: ['#061C18', '#174638', '#D8BC83', '#F2F5EE'], ivory: ['#F9F5EA', '#E4DAC8', '#80633D', '#24211D'], burgundy: ['#230D18', '#582639', '#E2BD86', '#FFF5ED'], platinum: ['#13151A', '#353A43', '#C8CDD6', '#F4F5F7'] };
  for (const [k, v] of Object.entries(exact)) assert.deepEqual([card.THEMES[k].bg, card.THEMES[k].surface, card.THEMES[k].accent, card.THEMES[k].text], v, k);
});
test('poster settings are clamped and background removal is on by default', () => {
  const r = lib.checkStudio({ pro: { name: 'Rina' }, design: { theme: 'royal', size: 'portrait34', posterZoom: 9, posterX: -900, posterY: 'x' } });
  assert.equal(r.clean.design.theme, 'royal'); assert.equal(r.clean.design.size, 'portrait34'); assert.equal(r.clean.design.bgRemove, true);
  assert.equal(r.clean.design.posterZoom, 2.5); assert.equal(r.clean.design.posterX, -50); assert.equal(r.clean.design.posterY, 0);
  assert.equal(lib.checkStudio({ pro: { name: 'Rina' }, design: { bgRemove: false } }).clean.design.bgRemove, false);
});
test('poster content never invents text', async () => {
  const poster = await import('../public/poster.mjs');
  const c = poster.posterContent({ name: 'Rina Das', subjects: [], classes: '', phone: '' });
  assert.equal(c.admission, ''); assert.equal(c.rows.length, 0); assert.equal(c.phone, ''); assert.equal(c.location, '');
});
test('visibility switches, lists and crop are cleaned', () => {
  const r = lib.checkStudio({ pro: { name: 'Rina', services: ['Offline tuition', 'Teleport'], days: ['Mon', 'Funday'], subjects: 'Maths, Maths, Physics', admission: 'Admissions open' }, design: { show: { qr: true, contact: false, junk: true } }, photoCrop: { z: 99, cx: -3, cy: 'x', shape: 'square' } });
  assert.deepEqual(r.clean.pro.services, ['Offline tuition']); assert.deepEqual(r.clean.pro.days, ['Mon']); assert.deepEqual(r.clean.pro.subjects, ['Maths', 'Physics']);
  assert.equal(r.clean.design.show.qr, true); assert.equal(r.clean.design.show.contact, false); assert.equal('junk' in r.clean.design.show, false);
  assert.equal(r.clean.design.show.email, false);
  assert.deepEqual(r.clean.photoCrop, { z: 4, cx: 0, cy: 0.5, shape: 'square' });
  assert.ok(ok({ admission: 'Free for all' }).errors['pro.admission']);
});
test('pictures must be real images within the size limit', () => {
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 1)]).toString('base64');
  assert.equal(lib.checkStudioImage('data:image/jpeg;base64,' + jpg, 700 * 1024, 'photograph').ok, true);
  assert.ok(lib.checkStudioImage('data:image/png;base64,' + jpg, 700 * 1024, 'photograph').error);
  assert.ok(lib.checkStudioImage('data:image/gif;base64,AAAA', 700 * 1024, 'photograph').error);
  assert.ok(lib.checkStudioImage('data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(900 * 1024, 1)]).toString('base64'), 700 * 1024, 'photograph').error);
  assert.ok(lib.checkStudioImage('<script>', 100, 'logo').error);
});
test('the callables are owner-only, tuition-only, validate before any write and never touch the account email', () => {
  const s = src.slice(src.indexOf('exports.institutionStudioGet'), src.indexOf('// Centre logo for receipts'));
  assert.match(s, /requireMember\(request, request\.data, \['owner'\]\)/); assert.match(s, /requireMember\(request, data, \['owner'\]\)/);
  assert.equal((s.match(/type !== 'tuition'/g) || []).length, 2);
  assert.ok(s.indexOf('checkStudio(data.values)') < s.indexOf('batch.set'));
  assert.ok(s.indexOf('checkStudioImage(photoIn') < s.indexOf('db.batch()'));
  assert.doesNotMatch(s, /ownerEmail|\.email/);
});
test('the card never shows the registered email, empty fields or "undefined"', () => {
  const m = card.buildCardModel({ email: 'secret@account.com', fullName: 'Rina Das', tuitionName: 'Das Tuition', mobile: '+91 98300 12345' }, { pro: { name: '' }, centre: {}, design: {} });
  assert.equal(JSON.stringify(m).includes('secret@account.com'), false);
  assert.equal(JSON.stringify(m).includes('undefined'), false); assert.equal(JSON.stringify(m).includes('null'), false);
  assert.equal(m.name, 'Rina Das'); assert.equal(m.centre, 'Das Tuition'); assert.equal(m.phone, '+91 98300 12345'); assert.equal(m.email, '');
  const e = card.buildCardModel({ email: 'secret@account.com' }, { pro: { name: 'A B', publicEmail: 'pub@x.com' }, design: { show: { email: true } } });
  assert.equal(e.email, 'pub@x.com');
  const off = card.buildCardModel({}, { pro: { name: 'A B', publicEmail: 'pub@x.com', mobile: '+91 98300 12345', bio: 'Hello' }, design: { show: { contact: false, bio: false } } });
  assert.equal(off.phone, ''); assert.equal(off.bio, ''); assert.equal(off.email, '');
});
test('classes are shown as ranges, and a QR is only built for an approved address', () => {
  assert.equal(card.compactClasses(['Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 10', 'KG 1']), 'KG 1, Class 5–8, Class 10');
  const q = card.buildCardModel({}, { pro: { name: 'A B', whatsapp: '9830012345' }, centre: { website: 'https://example.com' }, design: { qrTarget: 'whatsapp', show: { qr: true } } });
  assert.equal(q.qrText, 'https://wa.me/919830012345');
  assert.equal(card.buildCardModel({}, { pro: { name: 'A B' }, centre: { website: 'https://example.com' }, design: { show: { qr: false } } }).qrText, '');
  assert.equal(card.buildCardModel({}, { pro: { name: 'A B' }, centre: { website: 'https://example.com/' + 'x'.repeat(200) }, design: { show: { qr: true } } }).qrTooLong, true);
});
test('a crop never stretches the picture or leaves a gap', () => {
  const r = card.coverRect(900, 1200, 400, 400, { z: 1, cx: 0.5, cy: 0.5 }); assert.ok(Math.abs(r.vw / r.vh - 1) < 1e-9);
  const edge = card.coverRect(900, 1200, 400, 500, { z: 3, cx: 0, cy: 1 }); assert.ok(edge.sx >= 0 && edge.sy + edge.vh <= 1200 + 1e-9);
});
test('the studio is wired into Settings and the host whitelists the new files', () => {
  const ac = read('public/academic-ui.mjs'); assert.match(ac, /profile-studio\.mjs/);
  const ht = read('.htaccess'); assert.match(ht, /profile-studio\\\.mjs/); assert.match(ht, /profile-card\\\.mjs/); assert.match(ht, /poster\\\.mjs/); assert.match(ht, /bg-remove\\\.mjs/);
  const ui = read('public/profile-studio.mjs'); for (const w of ['Save Profile', 'Upload Photo', 'Edit Photo', 'Preview Full Screen', 'Download PNG', 'Download JPG', 'Download PDF', 'Share Profile Card', 'Reset Design']) assert.ok(ui.includes(w), w);
});
