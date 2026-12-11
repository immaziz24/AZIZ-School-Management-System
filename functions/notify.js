'use strict';
// Phase 08: notifications for tuition and coaching. A daily check (and a "Refresh" button) builds a worklist: fee reminders, pause/resume and promotion
// messages, session renewal and long-pause follow-ups. Each item is made once (a fixed ID from what it is about), so refreshing never doubles it.
// Sending is done by the owner through free links (WhatsApp, SMS, copy) and logged. No paid channel is switched on by this code.
const crypto = require('crypto');
const KINDS = { dueSoon: 'Fee due soon', overdue: 'Fee overdue', pause: 'Pause confirmation', resume: 'Resume confirmation', promotion: 'Promotion', renewal: 'Session renewal', longPause: 'Long pause follow-up' };
const DEFAULTS = { dueSoonDays: 3, overdueEvery: 7, longPauseDays: 30, renewalDays: 30, recentDays: 4, kinds: { dueSoon: true, overdue: true, pause: true, resume: true, promotion: true, renewal: true, longPause: true }, channels: { inapp: true, whatsapp: true, sms: true, email: false } };
const hash = (s, n) => crypto.createHash('sha1').update(s).digest('hex').slice(0, n).toUpperCase();
const dayNum = (d) => Math.floor(Date.parse(d + 'T00:00:00Z') / 86400000);
const addDays = (d, n) => new Date((dayNum(d) + n) * 86400000).toISOString().slice(0, 10);
const dmy = (s) => String(s || '').split('-').reverse().join('-');
const rs = (p) => 'Rs ' + (p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const whole = (v, lo, hi, d) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= lo && n <= hi ? n : d; };
function normalizePrefs(p) {
  const x = p && typeof p === 'object' ? p : {}; const k = x.kinds && typeof x.kinds === 'object' ? x.kinds : {}; const c = x.channels && typeof x.channels === 'object' ? x.channels : {};
  return { dueSoonDays: whole(x.dueSoonDays, 1, 15, DEFAULTS.dueSoonDays), overdueEvery: whole(x.overdueEvery, 1, 30, DEFAULTS.overdueEvery), longPauseDays: whole(x.longPauseDays, 7, 365, DEFAULTS.longPauseDays), renewalDays: whole(x.renewalDays, 7, 120, DEFAULTS.renewalDays), recentDays: DEFAULTS.recentDays,
    kinds: Object.fromEntries(Object.keys(KINDS).map((n) => [n, k[n] === undefined ? true : k[n] === true])), channels: { inapp: true, whatsapp: c.whatsapp !== false, sms: c.sms !== false, email: c.email === true } };
}
const pausedOn = (s, day) => (s.inactivePeriods || []).some((p) => p.from <= day && (!p.to || day < p.to));

// Pure: what should be on the worklist today. No reads, no writes.
function plan({ students, charges, promotions, sessions, inst, prefs, today }) {
  const out = []; const byId = new Map(students.map((s) => [s.id, s])); const keep = ((inst || {}).feePolicy || {}).pauseFee === 'keep'; const name = (inst || {}).name || 'your institution';
  const guardian = (s) => s.guardianName || 'Parent'; const live = (s) => s && s.status === 'active' && !s.noReminders;
  const add = (kind, key, s, title, body, message, extra) => { if (!prefs.kinds[kind]) return; out.push({ kind, dedupeKey: kind + '|' + key, studentId: s ? s.id : '', studentName: s ? s.name : '', audience: message ? 'guardian' : 'owner', title, body, message: message || '', ...(extra || {}) }); };
  // 077 and 078: only for money that is really owed. A zero balance (paid or waived), a stopped student, a paused student and a charge that falls in a suspended pause are all left out.
  const open = charges.filter((c) => c.balancePaise > 0 && live(byId.get(c.studentId)) && !pausedOn(byId.get(c.studentId), today) && (keep || !pausedOn(byId.get(c.studentId), c.dueDate)));
  const horizon = addDays(today, prefs.dueSoonDays);
  for (const c of open) { const s = byId.get(c.studentId); if (c.dueDate >= today && c.dueDate <= horizon) {
    add('dueSoon', c.id, s, 'Fee due ' + dmy(c.dueDate) + ': ' + s.name, rs(c.balancePaise) + ' · ' + (c.title || c.cycle), 'Dear ' + guardian(s) + ', a reminder from ' + name + ': the fee of ' + rs(c.balancePaise) + ' for ' + s.name + ' is due on ' + dmy(c.dueDate) + '. Please ignore this message if you have already paid. Thank you.', { chargeId: c.id, amountPaise: c.balancePaise, dueDate: c.dueDate }); } }
  const per = new Map(); for (const c of open) { if (c.dueDate < today) { const g = per.get(c.studentId) || { total: 0, oldest: c.dueDate, n: 0 }; g.total += c.balancePaise; g.n++; if (c.dueDate < g.oldest) g.oldest = c.dueDate; per.set(c.studentId, g); } }
  const bucket = Math.floor(dayNum(today) / prefs.overdueEvery);
  for (const [id, g] of per) { const s = byId.get(id); add('overdue', id + '|' + bucket, s, 'Overdue ' + rs(g.total) + ': ' + s.name, g.n + ' unpaid fee(s), oldest due ' + dmy(g.oldest), 'Dear ' + guardian(s) + ', the fee of ' + rs(g.total) + ' for ' + s.name + ' at ' + name + ' is pending since ' + dmy(g.oldest) + '. Please pay at the earliest. Please ignore this message if you have already paid. Thank you.', { amountPaise: g.total, dueDate: g.oldest }); }
  // 079, 080: a pause or resume that took effect in the last few days.
  const since = addDays(today, -prefs.recentDays);
  for (const s of students) { if (s.noReminders) continue; for (const p of s.inactivePeriods || []) {
    if (p.from >= since && p.from <= today) add('pause', s.id + '|' + p.from, s, 'Paused: ' + s.name, 'From ' + dmy(p.from) + (p.to ? ' until ' + dmy(p.to) : ''), 'Dear ' + guardian(s) + ', this is to confirm that ' + s.name + '\'s classes at ' + name + ' are paused from ' + dmy(p.from) + (p.to ? ' until ' + dmy(p.to) : '') + '. Fees are not charged for the paused period unless we told you otherwise.', { effectiveDate: p.from });
    if (p.to && p.to >= since && p.to <= today) add('resume', s.id + '|' + p.to, s, 'Resumed: ' + s.name, 'Classes resume on ' + dmy(p.to), 'Dear ' + guardian(s) + ', ' + s.name + '\'s classes at ' + name + ' resume on ' + dmy(p.to) + '. We look forward to seeing ' + s.name + '.', { effectiveDate: p.to }); } }
  // 081
  for (const pm of promotions) { const s = byId.get(pm.studentId); if (pm.status !== 'applied' || !s || s.noReminders || !(pm.on >= since && pm.on <= today)) continue;
    const word = pm.kind === 'graduate' ? 'has completed the course' : pm.kind === 'repeat' ? 'will continue in ' + pm.toClass : pm.kind === 'transfer' ? 'has moved to ' + pm.toClass : pm.kind === 'not-continuing' ? null : 'has been promoted to ' + pm.toClass; if (!word) continue;
    add('promotion', pm.id, s, 'Promotion: ' + s.name, (pm.fromClass || '') + ' → ' + (pm.toClass || ''), 'Dear ' + guardian(s) + ', we are happy to tell you that ' + s.name + ' ' + word + ' at ' + name + '.', { effectiveDate: pm.on }); }
  // 082: owner-only, once per session per month.
  const sorted = [...sessions].sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
  for (const ss of sorted) { if (!ss.endDate || ss.endDate < today || ss.endDate > addDays(today, prefs.renewalDays)) continue; if (sorted.some((x) => x.id !== ss.id && x.startDate > ss.endDate)) continue;
    add('renewal', ss.id + '|' + today.slice(0, 7), null, 'Session ' + ss.name + ' ends ' + dmy(ss.endDate), 'No next session is set up yet. Create it in Sessions, then promote students.', ''); }
  // 083: owner-only follow-up for a long pause that is still open.
  for (const s of students) { if (s.noReminders || s.status === 'archived') continue; const open1 = (s.inactivePeriods || []).find((p) => !p.to && (p.kind === 'paused' || p.kind === 'leave' || !p.kind) && p.from <= addDays(today, -prefs.longPauseDays));
    if (open1) add('longPause', s.id + '|' + Math.floor(dayNum(today) / prefs.longPauseDays), s, 'Paused for ' + (dayNum(today) - dayNum(open1.from)) + ' days: ' + s.name, 'Paused since ' + dmy(open1.from) + '. Call the guardian to ask if ' + s.name + ' will return.', '', { effectiveDate: open1.from }); }
  return out;
}

function makeNotify({ db, HttpsError, Timestamp, text, validDate, todayIST, studentIdRe }) {
  const bad = (m) => new HttpsError('invalid-argument', m); const ms = (t) => (t && t.toMillis ? t.toMillis() : 0);
  const load = async (ctx, today) => { const [st, ch, pm, ss] = await Promise.all([ctx.col('students').limit(3000).get(), ctx.col('feeCharges').where('balancePaise', '>', 0).limit(6000).get(), ctx.col('promotions').limit(600).get(), ctx.col('sessions').limit(60).get()]);
    return { students: st.docs.map((d) => ({ id: d.id, ...d.data() })), charges: ch.docs.map((d) => ({ id: d.id, ...d.data() })), promotions: pm.docs.map((d) => ({ id: d.id, ...d.data() })), sessions: ss.docs.map((d) => ({ id: d.id, ...d.data() })), today }; };
  const prefsOf = (ctx) => normalizePrefs((ctx.inst || {}).notifyPrefs);
  async function refresh(ctx) {
    const today = todayIST(); const prefs = prefsOf(ctx); const d = await load(ctx, today); const items = plan({ ...d, inst: ctx.inst, prefs }); let made = 0;
    for (const it of items) { const id = 'NF-' + hash(ctx.tenantId + '|' + it.dedupeKey, 16); try { await ctx.doc('notifications/' + id).create({ ...it, status: 'pending', deliveries: [], createdOn: today, createdAt: Timestamp.now() }); made++; } catch (e) { if (!(e && (e.code === 6 || /exists/i.test(String(e.message))))) throw e; } }
    return { ok: true, made, checked: items.length };
  }
  return {
    refresh,
    // Pending fee items are re-checked against what is owed right now, so an old reminder is never shown for money that was since paid or waived.
    async list(ctx, data) {
      const status = ['pending', 'sent', 'dismissed', 'cleared'].includes(data.status) ? data.status : 'pending'; const snap = await ctx.col('notifications').where('status', '==', status).limit(500).get(); let items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const stu = new Map(); const need = [...new Set(items.map((i) => i.studentId).filter(Boolean))].slice(0, 400); await Promise.all(need.map(async (id) => { const s = await ctx.doc('students/' + id).get(); if (s.exists) stu.set(id, s.data()); }));
      if (status === 'pending') { const still = await ctx.col('feeCharges').where('balancePaise', '>', 0).limit(6000).get(); const owed = new Map(); for (const c of still.docs) owed.set(c.id, c.data());
        const keepers = []; for (const i of items) { if ((i.kind === 'dueSoon' && (!owed.has(i.chargeId))) || (i.kind === 'overdue' && !still.docs.some((c) => c.data().studentId === i.studentId && c.data().dueDate < todayIST()))) { await ctx.doc('notifications/' + i.id).update({ status: 'cleared', clearedOn: todayIST() }); } else keepers.push(i); } items = keepers; }
      const counts = {}; for (const i of items) counts[i.kind] = (counts[i.kind] || 0) + 1;
      items.sort((a, b) => (a.createdOn < b.createdOn ? 1 : a.createdOn > b.createdOn ? -1 : a.kind < b.kind ? -1 : 1));
      return { status, counts, kinds: KINDS, items: items.slice(0, 200).map((i) => ({ id: i.id, kind: i.kind, kindName: KINDS[i.kind], title: i.title, body: i.body, message: i.message, studentId: i.studentId, studentName: i.studentName, mobile: (stu.get(i.studentId) || {}).guardianMobile || '', optedOut: !!(stu.get(i.studentId) || {}).noReminders, createdOn: i.createdOn, deliveries: (i.deliveries || []).map((x) => ({ channel: x.channel, on: x.on })), audience: i.audience })), today: todayIST() };
    },
    // 084: every send is logged with who, when and how. A student whose guardian opted out is never marked as sent.
    async mark(ctx, data) {
      const id = text(data.id, 30); if (!/^NF-[A-F0-9]{16}$/.test(id)) throw bad('Unknown notification.'); const action = ['sent', 'dismiss', 'restore'].includes(data.action) ? data.action : ''; if (!action) throw bad('Choose what to do.');
      const ref = ctx.doc('notifications/' + id); const d = await ref.get(); if (!d.exists) throw new HttpsError('not-found', 'Unknown notification.'); const n = d.data();
      if (action === 'dismiss') { await ref.update({ status: 'dismissed', dismissedOn: todayIST(), dismissedBy: ctx.uid }); return { ok: true }; } if (action === 'restore') { await ref.update({ status: 'pending' }); return { ok: true }; }
      const channel = ['whatsapp', 'sms', 'call', 'copy', 'inapp'].includes(data.channel) ? data.channel : ''; if (!channel) throw bad('Choose how you sent it.');
      if (n.studentId) { const s = await ctx.doc('students/' + n.studentId).get(); if (s.exists && s.data().noReminders && n.audience === 'guardian') throw new HttpsError('failed-precondition', 'This guardian has asked not to receive messages.'); }
      await ref.update({ status: 'sent', deliveries: [...(n.deliveries || []), { channel, on: todayIST(), by: ctx.uid, atMs: Date.now() }].slice(-10) }); return { ok: true };
    },
    async prefsGet(ctx) { return { prefs: prefsOf(ctx), kinds: KINDS, paid: { sms: 'Not connected. Messages open in your phone\'s own SMS app.', whatsapp: 'Not connected. Messages open in your own WhatsApp.' } }; },
    async prefsSave(ctx, data) { const prefs = normalizePrefs(data.prefs); await ctx.ref.update({ notifyPrefs: prefs }); await ctx.doc('audit/' + ('NP' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(3).toString('hex').toUpperCase())).create({ actor: ctx.uid, action: 'notify-prefs-changed', at: Timestamp.now() }); return { ok: true, prefs }; },
    async consent(ctx, data) { const studentId = text(data.studentId, 30); if (!studentIdRe.test(studentId)) throw bad('Choose a student.'); const s = await ctx.doc('students/' + studentId).get(); if (!s.exists) throw new HttpsError('not-found', 'Unknown student.');
      const allow = data.allow !== false; await ctx.doc('students/' + studentId).update({ noReminders: !allow }); await ctx.doc('audit/' + ('NC' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(3).toString('hex').toUpperCase())).create({ actor: ctx.uid, action: allow ? 'reminders-allowed' : 'reminders-stopped', studentId, at: Timestamp.now() });
      if (!allow) { const q = await ctx.col('notifications').where('studentId', '==', studentId).where('status', '==', 'pending').limit(50).get(); for (const x of q.docs) if (x.data().audience === 'guardian') await x.ref.update({ status: 'dismissed', dismissedOn: todayIST() }); } return { ok: true }; },
    async optedOut(ctx) { const q = await ctx.col('students').where('noReminders', '==', true).limit(200).get(); return { items: q.docs.map((d) => ({ id: d.id, name: d.data().name, className: d.data().className || '' })) }; },
  };
}
module.exports = { makeNotify, plan, normalizePrefs, KINDS, DEFAULTS };
