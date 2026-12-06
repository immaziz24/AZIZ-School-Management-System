// Mark 5, batch C2 (SA-246 to SA-250): growth numbers, satisfaction scores and testimonials. Pure rules first, then checks on the server functions. Synthetic numbers only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const G = new Function(pure('growth rules') + '\nreturn { gwSettingsClean, gwCac, gwLtv, gwGeo, gwNps, gwNpsCheck, gwTestimonialCheck, gwMonthOfMs };')();
const M = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];

test('SA-246: cost to win one account is spend divided by new paying accounts, month by month and overall, and is blank when nobody was won', () => {
  const c = G.gwCac(M, { '2026-10': 3000, '2026-11': 1000, '2026-12': 500 }, { '2026-10': 3, '2026-11': 0, '2026-12': 1 });
  assert.equal(c.rows[3].cac, 1000); assert.equal(c.rows[4].cac, null); assert.equal(c.rows[5].cac, 500); assert.equal(c.rows[0].cac, null);
  assert.deepEqual(c.total, { spend: 4500, newPaying: 4, cac: 1125 });
  assert.equal(G.gwCac(M, {}, {}).total.cac, null);
});
test('SA-247: lifetime value gives what was really paid and the expected value, and the ratio, payback and verdict follow the cost to win', () => {
  const l = G.gwLtv({ arps: 1000, lifetimeMonths: 24, totalRevenue: 90000, paying: 8, churned: 2, cac: 2000 });
  assert.equal(l.observed, 9000); assert.equal(l.projected, 24000); assert.equal(l.ratio, 12); assert.equal(l.paybackMonths, 2); assert.match(l.verdict, /Healthy/);
  assert.match(G.gwLtv({ arps: 100, lifetimeMonths: 10, totalRevenue: 0, paying: 1, churned: 0, cac: 2000 }).verdict, /costs more/);
  assert.match(G.gwLtv({ arps: 500, lifetimeMonths: 6, totalRevenue: 0, paying: 1, churned: 0, cac: 2000 }).verdict, /Thin/);
  const none = G.gwLtv({ arps: 0, lifetimeMonths: 24, totalRevenue: 0, paying: 0, churned: 0, cac: null }); assert.equal(none.observed, null); assert.equal(none.projected, null); assert.equal(none.ratio, null); assert.equal(none.paybackMonths, null);
});
test('SA-247: the expected lifetime must be a whole number of months from 1 to 120 and defaults to 24', () => {
  assert.deepEqual(G.gwSettingsClean({}), { ok: true, settings: { lifetimeMonths: 24 } }); assert.deepEqual(G.gwSettingsClean({ lifetimeMonths: '36' }), { ok: true, settings: { lifetimeMonths: 36 } });
  for (const bad of [0, 121, 2.5, 'abc', -3]) assert.equal(G.gwSettingsClean({ lifetimeMonths: bad }).ok, false);
});
test('SA-248: accounts are counted by place with the last three months set against the three before, tidy spelling, and "Not given" for blanks', () => {
  const schools = [{ state: 'bihar', district: 'Patna', month: '2026-12' }, { state: 'Bihar ', district: 'patna', month: '2026-11' }, { state: 'Bihar', district: 'Gaya', month: '2026-08' }, { state: '', district: '', month: '2026-12' }, { state: 'Jharkhand', district: 'Ranchi', month: '2025-01' }];
  const g = G.gwGeo(schools, [{ type: 'tuition', locality: ' Kolkata ', month: '2026-12' }, { type: 'coaching', locality: 'kolkata', month: '2026-07' }, { type: 'tuition', locality: 'Howrah', month: '2026-07' }], M);
  assert.equal(g.states[0].name, 'Bihar'); assert.equal(g.states[0].total, 3); assert.equal(g.states[0].last3, 2); assert.equal(g.states[0].before3, 1); assert.equal(g.states[0].changePct, 100);
  assert.ok(g.states.some((s) => s.name === 'Not given')); const jh = g.states.find((s) => s.name === 'Jharkhand'); assert.equal(jh.total, 1); assert.equal(jh.last3, 0); assert.equal(jh.changePct, null);
  assert.equal(g.districts[0].name, 'Patna, Bihar'); assert.equal(g.tuition.length, 2); assert.equal(g.coaching.length, 1); assert.equal(g.coaching[0].name, 'Kolkata'); assert.equal(g.tuition.find((x) => x.name === 'Kolkata').total, 1);
  assert.deepEqual(G.gwGeo([], [], M), { states: [], districts: [], tuition: [], coaching: [] });
});
test('SA-249: NPS is promoters minus detractors as a percent, voided and invalid answers are ignored, and a small sample is flagged', () => {
  const n = G.gwNps([{ score: 10 }, { score: 9 }, { score: 8 }, { score: 6 }, { score: 0, voided: true }, { score: 11 }, { score: 'x' }]);
  assert.deepEqual([n.responses, n.promoters, n.passives, n.detractors, n.nps], [4, 2, 1, 1, 25]); assert.match(n.note, /Fewer than 10/);
  assert.equal(G.gwNps([]).nps, null); assert.match(G.gwNps([]).note, /No answers/);
  assert.equal(G.gwNps(Array.from({ length: 10 }, () => ({ score: 3 }))).nps, -100); assert.equal(G.gwNps(Array.from({ length: 10 }, () => ({ score: 3 }))).note, '');
});
test('SA-249: a recorded score needs a name, a whole 0 to 10 score, a known way of asking and a real date that is not in the future', () => {
  const ok = { from: 'ABCD School', score: '9', channel: 'phone', date: '2026-12-05', comment: 'Good' };
  assert.deepEqual(G.gwNpsCheck(ok, '2026-12-06'), { ok: true, clean: { from: 'ABCD School', score: 9, channel: 'phone', date: '2026-12-05', comment: 'Good' } });
  for (const bad of [{ from: 'A' }, { score: 11 }, { score: 4.5 }, { score: '' }, { channel: 'pigeon' }, { date: '2026-02-30' }, { date: '2026-12-07' }]) assert.equal(G.gwNpsCheck({ ...ok, ...bad }, '2026-12-06').ok, false);
});
test('SA-250: a testimonial can be saved as a draft, but is only approved when the person agreed and how is written down', () => {
  const t = { quote: 'It saved us hours every week.', person: 'Rina Das', role: 'Principal', org: 'ABCD School' };
  assert.equal(G.gwTestimonialCheck(t).clean.status, 'draft'); assert.equal(G.gwTestimonialCheck({ ...t, status: 'approved' }).ok, false); assert.equal(G.gwTestimonialCheck({ ...t, status: 'approved', consent: true }).ok, false);
  assert.equal(G.gwTestimonialCheck({ ...t, status: 'approved', consent: true, consentNote: 'WhatsApp on 5 Dec' }).ok, true);
  for (const bad of [{ quote: 'short' }, { person: 'R' }, { org: '' }, { status: 'public' }]) assert.equal(G.gwTestimonialCheck({ ...t, ...bad }).ok, false);
});
test('months are worked out in India time', () => { assert.equal(G.gwMonthOfMs(Date.UTC(2026, 11, 31, 20, 0)), '2027-01'); assert.equal(G.gwMonthOfMs(0), '1970-01'); });

test('SA-246 to SA-250: the two owner functions check the owner, never take a reason box, write an audit entry for every change, and keep new code before the invoice block', () => {
  const at = src.indexOf('exports.adminGrowth = onCall'); const set = src.indexOf('exports.adminGrowthSet = onCall'); const end = src.indexOf('// --- messaging rules begin');
  assert.ok(at > 0 && set > at && end > set, 'growth code sits before the invoice pdf block');
  const code = src.slice(at, end); assert.match(code.slice(0, 300), /requirePlatformAdmin\(request\)/); assert.match(code.slice(code.indexOf('exports.adminGrowthSet')), /requirePlatformAdmin\(request\)/);
  for (const a of ['growth-settings', 'growth-nps-added', 'growth-nps-voided', 'growth-testimonial-saved', 'growth-testimonial-status']) assert.match(code, new RegExp("adminAudit\\(uid, email, '" + a + "'"));
  assert.doesNotMatch(code, /d\.reason|data\.reason/, 'no reason box for the owner');
  assert.doesNotMatch(code, /\.delete\(\)/, 'answers are voided, never deleted');
});
test('the build reads only spend on marketing and commissions, skips voided expenses, and counts only paying and active tuition and coaching accounts', () => {
  const b = src.slice(src.indexOf('async function gwBuild'), src.indexOf('exports.adminGrowth = onCall'));
  assert.match(b, /x\.voided === true \|\| \(x\.category !== 'marketing' && x\.category !== 'commission'\)/); assert.match(b, /mkPaidPlan\(i\.planId\) && i\.status === 'active'/); assert.match(b, /registration\/main/);
});
