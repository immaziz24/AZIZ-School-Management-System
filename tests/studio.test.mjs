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
test('the 26 templates (20 numbered plus 6 classic profile cards) in 4 collections and 14 sizes match the agreed list', async () => {
  const poster = await import('../public/poster.mjs'); const biz = await import('../public/bizcard.mjs');
  assert.deepEqual([...Object.keys(card.THEMES), ...Object.keys(poster.POSTERS), ...Object.keys(biz.BIZCARDS)], lib.STUDIO_THEMES);
  const all = { ...poster.POSTERS, ...biz.BIZCARDS }; assert.equal(Object.keys(all).length, 20);
  assert.deepEqual(Object.values(all).map((t) => t.n).sort(), Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(2, '0')));
  const count = (c) => Object.values(all).filter((t) => t.collection === c).length;
  assert.deepEqual([count('promo'), count('card'), count('profile'), count('admission')], [8, 6, 3, 3]);
  assert.equal(Object.keys(poster.POSTERS).filter((k) => k in card.THEMES).length, 0, 'poster keys must not clash with classic themes');
  assert.deepEqual(lib.STUDIO_SIZES, [...Object.keys(card.SIZES), ...Object.keys(biz.CARD_FORMATS)]);
  assert.deepEqual(Object.values(card.SIZES).map((s) => s.w + 'x' + s.h), ['1080x1080', '1080x1440', '1080x1350', '1080x1920', '1920x1080', '1800x1200', '1600x1200', '2000x1000', '2480x3508', '3508x2480']);
  assert.equal(poster.POSTER_FORMATS.length + Object.keys(biz.CARD_FORMATS).length, 14);
  assert.equal(poster.isPoster('royal'), true); assert.equal(poster.isPoster('obsidian'), false); assert.equal(poster.isPoster('__proto__'), false); assert.equal(biz.isBizCard('__proto__'), false);
  const exact = { obsidian: ['#080808', '#191919', '#D5B775', '#F5F1E8'], midnight: ['#071222', '#172D4C', '#DFBF7D', '#F4F6FA'], emerald: ['#061C18', '#174638', '#D8BC83', '#F2F5EE'], ivory: ['#F9F5EA', '#E4DAC8', '#80633D', '#24211D'], burgundy: ['#230D18', '#582639', '#E2BD86', '#FFF5ED'], platinum: ['#13151A', '#353A43', '#C8CDD6', '#F4F5F7'] };
  for (const [k, v] of Object.entries(exact)) assert.deepEqual([card.THEMES[k].bg, card.THEMES[k].surface, card.THEMES[k].accent, card.THEMES[k].text], v, k);
});
test('business cards print at 300 DPI with the right physical size, bleed and a multi-page PDF', async () => {
  const biz = await import('../public/bizcard.mjs');
  assert.deepEqual(['card_in', 'card_us', 'card_eu', 'card_v'].map((f) => { const z = biz.cardSize(f); return z.w + 'x' + z.h; }), ['1063x591', '1050x600', '1004x650', '591x1063']);
  const b = biz.cardSize('card_in', { bleed: true }); assert.equal(b.w, 1063 + 2 * 35); assert.equal(b.mmW, 96); assert.equal(b.mmH, 56);
  const m = biz.cardSize('card_in', { bleed: true, marks: true }); assert.equal(m.mmW, 108);
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]); const pdf = new TextDecoder('latin1').decode(biz.pagesToPdf([{ jpeg, w: 10, h: 6, mmW: 90, mmH: 50 }, { jpeg, w: 10, h: 6, mmW: 90, mmH: 50 }]));
  assert.match(pdf, /\/Count 2/); assert.equal((pdf.match(/\/MediaBox \[0 0 255\.118 141\.732\]/g) || []).length, 2); assert.match(pdf, /%%EOF$/);
  const pb = new TextDecoder('latin1').decode(biz.pagesToPdf([{ jpeg, w: 10, h: 6, mmW: 108, mmH: 68, trimMm: 9, bleedMm: 6 }]));
  assert.match(pb, /\/TrimBox \[25\.512 25\.512 280\.63 167\.244\]/); assert.match(pb, /\/BleedBox \[17\.008 17\.008 289\.134 175\.748\]/);
});
test('business cards only show the public email, never the account email', async () => {
  const biz = await import('../public/bizcard.mjs');
  const m = card.buildCardModel({ email: 'owner-login@private.test', fullName: 'Rina Das' }, { pro: { name: 'Rina Das', publicEmail: 'hello@rina.test' }, design: { show: { email: true } } });
  assert.equal(biz.cardContent(m).email, 'hello@rina.test');
  const m2 = card.buildCardModel({ email: 'owner-login@private.test' }, { pro: { name: 'Rina Das' }, design: { show: { email: true } } });
  assert.equal(biz.cardContent(m2).email, ''); assert.equal(JSON.stringify(m2).includes('owner-login'), false);
});
test('admission posters never invent a headline', async () => {
  const poster = await import('../public/poster.mjs');
  const none = poster.posterContent({ name: 'Rina' });
  for (const k of ['admissions', 'home', 'batch']) { const h = poster.headlineOf(k, none); assert.equal(h.text, ''); assert.ok(h.missing); }
  assert.equal(poster.headlineOf('admissions', poster.posterContent({ admission: 'Limited seats' })).text, 'LIMITED SEATS');
  assert.equal(poster.headlineOf('home', poster.posterContent({ services: ['Home tuition'] })).text, 'HOME TUITION AVAILABLE');
  assert.equal(poster.headlineOf('batch', poster.posterContent({ newBatch: 'Class 9 · 5 Jan' })).sub, 'Class 9 · 5 Jan');
});
test('V2 designer options are allowlisted and clamped on the server', () => {
  const r = lib.checkStudio({ pro: { name: 'Rina' }, centre: { newBatch: 'Class 9 Science starts 5 January' + 'x'.repeat(200) }, design: { theme: 'bc_navy', size: 'card_v', headFont: 'Comic Sans', bodyFont: 'Inter', nameScale: 9, infoScale: 0, phoneScale: '1.1', portraitScale: 3, spacing: -1, cropMode: 'nose', logoPos: 'up', footer: 'neon', bleed: 'yes', marks: true, cardPhoto: false, show: { whatsapp: false, website: true } } });
  const d = r.clean.design; assert.equal(d.theme, 'bc_navy'); assert.equal(d.size, 'card_v'); assert.equal(d.headFont, ''); assert.equal(d.bodyFont, 'Inter');
  assert.equal(d.nameScale, 1.2); assert.equal(d.infoScale, 0.85); assert.equal(d.phoneScale, 1.1); assert.equal(d.portraitScale, 1.15); assert.equal(d.spacing, 0.8);
  assert.equal(d.cropMode, 'auto'); assert.equal(d.logoPos, 'auto'); assert.equal(d.footer, ''); assert.equal(d.bleed, false); assert.equal(d.marks, true); assert.equal(d.cardPhoto, false);
  assert.equal(d.show.whatsapp, false); assert.equal(d.show.website, true); assert.equal(d.show.name, true); assert.equal(r.clean.centre.newBatch.length, 120);
});
test('background removal: MODNet licence recorded, guided refinement removes specks and halos', async () => {
  const bg = await import('../public/bg-remove.mjs');
  assert.equal(bg.BG_MODEL.licence, 'Apache-2.0'); assert.match(bg.BG_MODEL.weights, /huggingface\.co\/Xenova\/modnet/);
  assert.deepEqual(bg.modelInputSize(1200, 1600), [512, 672]);
  const W = 64; const H = 64; const rgba = new Uint8ClampedArray(W * H * 4); const low = new Float32Array(16 * 16);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) { const i = (y * W + x) * 4; const inside = (x - 32) ** 2 + (y - 36) ** 2 < 20 ** 2; rgba[i] = inside ? 30 : 240; rgba[i + 1] = inside ? 40 : 240; rgba[i + 2] = inside ? 90 : 240; rgba[i + 3] = 255; }
  for (let y = 0; y < 16; y += 1) for (let x = 0; x < 16; x += 1) low[y * 16 + x] = (x * 4 - 32) ** 2 + (y * 4 - 36) ** 2 < 20 ** 2 ? 1 : 0;
  low[0] = 1; // an isolated speck in the corner
  const r = bg.refineCutout(rgba, W, H, low, 16, 16, { strength: 0.5, softness: 0.3 });
  assert.equal(r.rgba[3], 0, 'corner speck removed'); assert.ok(r.specksRemoved > 0);
  assert.equal(r.rgba[(36 * W + 32) * 4 + 3], 255, 'centre of the person is solid');
  assert.ok(r.coverage > 0.2 && r.coverage < 0.5);
  // no white halo: edge pixels that stay visible are not brighter than the person's own colour by much
  let worst = 0; for (let i = 0; i < W * H; i += 1) { const a = r.rgba[i * 4 + 3]; if (a > 20 && a < 235) worst = Math.max(worst, r.rgba[i * 4]); } assert.ok(worst < 140, 'edge colour decontaminated, got ' + worst);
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
  const ht = read('.htaccess'); assert.match(ht, /profile-studio\\\.mjs/); assert.match(ht, /profile-card\\\.mjs/); assert.match(ht, /poster\\\.mjs/); assert.match(ht, /bg-remove\\\.mjs/); assert.match(ht, /bizcard\\\.mjs/); assert.match(ht, /qr\\\.mjs/);
  const ui = read('public/profile-studio.mjs'); for (const w of ['Save Profile', 'Upload Photo', 'Edit Photo', 'Preview Full Screen', 'Download PNG', 'Download JPG', 'Download PDF', 'Share Profile Card', 'Reset Design']) assert.ok(ui.includes(w), w);
});

test('V3 premium engine: every template has its own premium design, nothing is invented and new settings are kept', async () => {
  const P = await import('../public/premium.mjs'); const poster = await import('../public/poster.mjs'); const biz = await import('../public/bizcard.mjs');
  for (const k of [...Object.keys(poster.POSTERS), ...Object.keys(card.THEMES)]) assert.equal(P.isPremiumPoster(k), true, k);
  for (const k of Object.keys(biz.BIZCARDS)) assert.equal(P.isPremiumCard(k), true, k);
  assert.equal(P.isPremiumPoster('__proto__'), false); assert.equal(P.isPremiumCard('__proto__'), false);
  // every template differs from every other in at least two design choices
  const sig = (L) => [L.bg, L.deco, L.backdrop, L.comp, L.side, L.rows, L.bar, L.base.join(), L.accent];
  const keys = Object.keys(P.LOOKS); for (let i = 0; i < keys.length; i += 1) for (let j = i + 1; j < keys.length; j += 1) { const a = sig(P.LOOKS[keys[i]]); const b = sig(P.LOOKS[keys[j]]); assert.ok(a.filter((v, x) => v !== b[x]).length >= 2, keys[i] + ' vs ' + keys[j]); }
  const C = P.premiumContent({ name: 'Rina Das' }); for (const k of ['centre', 'designation', 'phone', 'email', 'website', 'address', 'admission', 'exp']) assert.equal(C[k], '', k);
  assert.deepEqual(C.subjects, []); assert.deepEqual(C.quals, []);
  assert.equal(P.FRONT_DEF.email, false); assert.equal(P.BACK_DEF.qr, true);
  const r = lib.checkStudio({ pro: { name: 'Rina Das' }, design: { photoBright: 99, photoShadow: -5, photoFeather: 4, photoSide: 'right', cardFront: { email: true, bogus: true, phone: 'x' }, cardBack: { qr: false } } });
  assert.equal(r.clean.design.photoBright, 30); assert.equal(r.clean.design.photoShadow, 0); assert.equal(r.clean.design.photoFeather, 4); assert.equal(r.clean.design.photoSide, 'right');
  assert.deepEqual(r.clean.design.cardFront, { email: true }); assert.deepEqual(r.clean.design.cardBack, { qr: false });
  assert.equal(lib.checkStudio({ pro: { name: 'Rina Das' }, design: { photoSide: 'up' } }).clean.design.photoSide, 'auto');
});
test('V3 fonts are bundled with their licences and served by the host', () => {
  for (const f of ['cardo-700.woff', 'cardo-400.woff', 'cardo-400i.woff', 'montserrat-var.woff', 'dmsans-var.woff', 'OFL-Cardo.txt', 'OFL-Montserrat.txt', 'OFL-DMSans.txt']) assert.ok(readFileSync(new URL('../public/fonts/' + f, import.meta.url)).length > 500, f);
  const ht = read('.htaccess'); assert.match(ht, /premium\\\.mjs/); assert.match(ht, /\^fonts\/\(\[a-z0-9-\]\+\\\.woff\)\$ public\/fonts\/\$1/);
  const ui = read('public/profile-studio.mjs'); assert.ok(!ui.includes("'20 templates"), 'template count is computed'); for (const w of ['Photo look', 'On the front', 'On the back', 'Soften cut-out edge']) assert.ok(ui.includes(w), w);
  assert.match(read('public/profile-studio.mjs'), /premium\.mjs\?v=pr-2/); assert.match(read('public/bizcard.mjs'), /premium\.mjs\?v=pr-2/);
  assert.match(read('public/academic-ui.mjs'), /profile-studio\.mjs\?v=ps-8-dirty/); assert.match(read('public/institution.html'), /institution\.mjs\?v=tc-4[1-9]/);
});
