'use strict';
// Account Centre Mark 03 (ACC068-ACC101): subscription, billing and notifications for the signed-in person.
// Nothing here is a second billing system. It reads the records the existing billing code keeps (billing/main, billing/price,
// invoices and their verified payments, usage/main, platformStorage, platformRefunds, platformCancellations, platformInbox)
// and, for actions, calls the existing code: the plan board's upgrade and Razorpay pay (in the browser), the downgrade
// scheduler, the cancellation rules and the refund checks. Only the school owner sees or changes a school's billing.
const crypto = require('crypto');

const DAY = 86400000;
const IST = 330 * 60000;
const SCHOOL_RE = /^[a-z][a-z0-9-]{2,29}$/;
const TENANT_RE = /^ins-[0-9a-f]{20}$/;
const INVOICE_RE = /^[A-Za-z0-9_-]{1,60}$/;
const STATUS_TEXT = {
  pending: 'Waiting for the first payment', trial: 'Free trial', 'trial-ended': 'Free trial ended (read-only)', active: 'Active',
  past_due: 'Payment late', grace: 'Grace period (payment late)', suspended: 'Suspended (read-only)', cancelled: 'Cancelled', free: 'Free plan',
};
const CYCLE_TEXT = { 1: 'Monthly', 3: 'Every 3 months', 6: 'Every 6 months', 12: 'Yearly' };

// ---------- pure helpers (tested without a database) ----------
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const istDay = (ms) => new Date(ms + IST).toISOString().slice(0, 10);
const dayStartMs = (d) => Date.parse(d + 'T00:00:00+05:30');
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
function addMonths(d, n) { const [y, m, dd] = d.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(dd, last)); return t.toISOString().slice(0, 10); }

// ACC069: the real state, from the stored status (and the trial end for a trial).
function statusOf(bill, nowMs) {
  const b = bill || {}; const st = String(b.status || '');
  if (st === 'trial') {
    const ends = b.trialEnds && typeof b.trialEnds.toMillis === 'function' ? b.trialEnds.toMillis() : num(b.trialEndsMs);
    if (ends && nowMs > ends + num(b.graceDays) * DAY) return 'trial-ended';
    return 'trial';
  }
  return STATUS_TEXT[st] ? st : (st || 'none');
}

// ACC070 and ACC071: when the paid period (or trial) ends, worked out from the stored date only, never stretched in the browser.
function periodOf(bill, nowMs) {
  const b = bill || {}; const st = statusOf(b, nowMs);
  if (st === 'trial' || st === 'trial-ended') {
    const ends = b.trialEnds && typeof b.trialEnds.toMillis === 'function' ? b.trialEnds.toMillis() : 0;
    return { endsOn: ends ? istDay(ends) : '', endsMs: ends, daysLeft: ends ? Math.max(0, Math.ceil((ends - nowMs) / DAY)) : null, what: 'trial' };
  }
  if (['active', 'past_due', 'grace'].includes(st) && isDay(b.renewsOn)) {
    const end = isDay(b.cancelOn) && b.cancelOn < b.renewsOn ? b.cancelOn : b.renewsOn; const ms = dayStartMs(end);
    const months = [1, 3, 6, 12].includes(num(b.cycleMonths)) ? num(b.cycleMonths) : 1;
    return { endsOn: end, endsMs: ms, daysLeft: Math.max(0, Math.ceil((ms - nowMs) / DAY)), startedOn: addMonths(b.renewsOn, -months), what: isDay(b.cancelOn) ? 'access-ends' : 'renewal' };
  }
  return { endsOn: '', endsMs: 0, daysLeft: null, what: 'none' };
}

// ACC073-ACC075: one capacity row. limit 0 or missing means no limit set (unlimited).
function capacityRow(what, used, limit, unit) {
  const u = Math.max(0, num(used)); const l = Math.max(0, num(limit));
  if (!l) return { what, used: u, limit: 0, unlimited: true, pct: null, unit: unit || '' };
  return { what, used: u, limit: l, unlimited: false, pct: Math.round((u / l) * 100), over: u > l, unit: unit || '' };
}

// Setup fees (ACC083) are kept inside the first invoice's note by the existing billing code ("+ setup fee Rs X"), or as invoices of kind setup.
function setupLines(invoices) {
  const out = [];
  for (const i of invoices) {
    if (i.kind === 'setup') { out.push({ invoiceId: i.id, on: i.dueOn || '', amount: num(i.amount), status: i.status, waived: false }); continue; }
    const m = /setup fee Rs ?([0-9]+)( waived)?/i.exec(String(i.note || ''));
    if (m) out.push({ invoiceId: i.id, on: i.dueOn || '', amount: num(m[1]), status: i.status, waived: !!m[2] || /complimentary/i.test(String(i.note || '')) });
  }
  return out;
}

// ACC087: the shape and check character of an Indian GSTIN. A GSTIN is never made up for anyone; an empty one is allowed.
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
function gstinOk(g) {
  const s = String(g || '').toUpperCase(); if (!GSTIN_RE.test(s)) return false;
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'; let sum = 0;
  for (let i = 0; i < 14; i++) { const v = chars.indexOf(s[i]) * (i % 2 ? 2 : 1); sum += Math.floor(v / 36) + (v % 36); }
  return chars[(36 - (sum % 36)) % 36] === s[14];
}
const STATES = { '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', 10: 'Bihar', 11: 'Sikkim', 12: 'Arunachal Pradesh', 13: 'Nagaland', 14: 'Manipur', 15: 'Mizoram', 16: 'Tripura', 17: 'Meghalaya', 18: 'Assam', 19: 'West Bengal', 20: 'Jharkhand', 21: 'Odisha', 22: 'Chhattisgarh', 23: 'Madhya Pradesh', 24: 'Gujarat', 26: 'Dadra and Nagar Haveli and Daman and Diu', 27: 'Maharashtra', 29: 'Karnataka', 30: 'Goa', 31: 'Lakshadweep', 32: 'Kerala', 33: 'Tamil Nadu', 34: 'Puducherry', 35: 'Andaman and Nicobar Islands', 36: 'Telangana', 37: 'Andhra Pradesh', 38: 'Ladakh' };
const line = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
// ACC086: the billing profile. Returns { ok, value } or { ok:false, error }.
function cleanBillTo(d) {
  const x = d && typeof d === 'object' ? d : {};
  const v = { legalName: line(x.legalName, 120), street: line(x.street, 160), town: line(x.town, 80), district: line(x.district, 80), state: line(x.state, 60), pin: line(x.pin, 6), email: line(x.email, 254).toLowerCase(), gstin: line(x.gstin, 15).toUpperCase() };
  if (v.legalName.length < 2) return { ok: false, error: 'Type the name to print on invoices (at least 2 letters).' };
  if (v.pin && !/^[1-9][0-9]{5}$/.test(v.pin)) return { ok: false, error: 'The PIN code is 6 digits and does not start with 0.' };
  if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) return { ok: false, error: 'That billing email does not look right.' };
  if (v.gstin && !gstinOk(v.gstin)) return { ok: false, error: 'That GSTIN is not valid. Check the 15 characters, or leave it empty if the school has no GST registration.' };
  if (v.gstin && v.state && STATES[Number(v.gstin.slice(0, 2))] && STATES[Number(v.gstin.slice(0, 2))] !== v.state) return { ok: false, error: 'The GSTIN belongs to ' + STATES[Number(v.gstin.slice(0, 2))] + '. Choose that state, or check the GSTIN.' };
  return { ok: true, value: v };
}
const addressText = (b) => [b.street, b.town, b.district, b.state, b.pin].filter(Boolean).join(', ').slice(0, 300);

// ---------- Phase 09: notification preferences ----------
// Security alerts are required and cannot be switched off (ACC099). Product announcements are opt-in (ACC100).
const CATS = {
  fees: { name: 'Fee reminders', who: 'Parents, students and owners' },
  attendance: { name: 'Attendance', who: 'Parents and staff' },
  academic: { name: 'Notices, homework and results', who: 'Parents, students and staff' },
  subscription: { name: 'Plan and bills from AZIZ', who: 'School owners' },
  security: { name: 'Security alerts', who: 'Everyone', required: true },
  announcements: { name: 'AZIZ news and new features', who: 'Everyone', optIn: true },
};
const CHANNELS = ['inapp', 'push', 'email'];
const NOTIFY_DEFAULT = {
  cats: Object.fromEntries(Object.entries(CATS).map(([k, c]) => [k, { inapp: true, push: !c.optIn, email: k === 'security' }])),
  quiet: { on: false, from: '21:00', to: '07:00' }, digest: 'instant',
};
const hhmm = (v, d) => (/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(String(v || '')) ? String(v) : d);
function cleanNotify(p) {
  const x = p && typeof p === 'object' ? p : {}; const cats = {};
  for (const [k, c] of Object.entries(CATS)) {
    const got = x.cats && typeof x.cats === 'object' && x.cats[k] && typeof x.cats[k] === 'object' ? x.cats[k] : {}; const base = NOTIFY_DEFAULT.cats[k];
    // In-app messages are always kept, except AZIZ news (ACC109): saying no to marketing hides it in the app too.
    cats[k] = { inapp: c.optIn ? got.inapp !== false : true, push: typeof got.push === 'boolean' ? got.push : base.push, email: typeof got.email === 'boolean' ? got.email : base.email };
    if (c.required) cats[k] = { inapp: true, push: cats[k].push, email: true }; // security emails always go
  }
  const q = x.quiet && typeof x.quiet === 'object' ? x.quiet : {};
  return { cats, quiet: { on: q.on === true, from: hhmm(q.from, '21:00'), to: hhmm(q.to, '07:00') }, digest: x.digest === 'daily' ? 'daily' : 'instant' };
}
const minsOf = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
function inQuiet(quiet, nowMs) {
  if (!quiet || !quiet.on) return false; const d = new Date(nowMs + IST); const m = d.getUTCHours() * 60 + d.getUTCMinutes();
  const a = minsOf(quiet.from); const b = minsOf(quiet.to); if (a === b) return false;
  return a < b ? m >= a && m < b : m >= a || m < b;
}
// Whether a phone notification of a category may go to this person now. Security alerts ignore quiet hours.
function pushAllowed(prefs, cat, nowMs) {
  const p = cleanNotify(prefs); const c = p.cats[cat]; if (!c) return true;
  if (!c.push) return false;
  if (cat !== 'security' && inQuiet(p.quiet, nowMs)) return false;
  return true;
}
const anyPush = (prefs) => Object.values(cleanNotify(prefs).cats).some((c) => c.push);
// Inbox kinds written by the platform, and the category each belongs to.
const KIND_CAT = { announcement: 'announcements', renewal: 'subscription', payment: 'subscription', maintenance: 'subscription', targeted: 'subscription', storage: 'subscription' };

function makeAccountBilling(deps) {
  const { db, Timestamp, HttpsError, workspacesOf, activationOptions, featuresForPlan, featureNames, renewalQuote, scheduleDowngrade, cancelDowngrade,
    cancelPlan, refundCheck, refundSettings, requireRecentSignIn, receiptPdf, accessAudit, newId, nowMs = () => Date.now() } = deps;
  const bad = (m) => new HttpsError('invalid-argument', m);
  const no = (m) => new HttpsError('failed-precondition', m);
  const need = (request) => { if (!request.auth || !request.auth.uid) throw new HttpsError('unauthenticated', 'Sign in first.'); return request.auth.uid; };
  const one = async (path) => { const s = await db.doc(path).get(); return s.exists ? s.data() : null; };
  const S = (id, rest) => db.doc('schools/' + id + (rest ? '/' + rest : ''));
  const today = () => istDay(nowMs());
  const audit = (uid, email, action, schoolId, detail) => db.runTransaction(async (tx) => { accessAudit(tx, uid, email, action, schoolId, '', detail); });
  const confirmOrRefuse = (d) => { if (d.confirmed !== true) throw no('Tick the box to confirm first.'); };

  // The workspaces this person can see billing for. Only the server's list counts, never what the browser sends.
  async function billingPlaces(uid) {
    const ws = await workspacesOf(uid);
    return ws.filter((w) => (w.kind === 'school' && w.role === 'owner') || ((w.kind === 'tuition' || w.kind === 'coaching') && (w.role || 'owner') === 'owner'))
      .map((w) => ({ key: w.key, kind: w.kind, id: w.id, name: w.name }));
  }
  async function place(uid, key, kinds) {
    const list = await billingPlaces(uid); const p = list.find((x) => x.key === String(key || ''));
    if (!p) throw new HttpsError('permission-denied', 'Only the owner sees and changes the plan and bills of this place.');
    if (kinds && !kinds.includes(p.kind)) throw no('This works for schools only.');
    return p;
  }

  // ---------- Phase 07: subscription ----------
  async function schoolSubscription(p) {
    const id = p.id; const now = nowMs();
    const [bill, usage, stor, ent, opts, down, up, ovs] = await Promise.all([one('schools/' + id + '/billing/main'), one('schools/' + id + '/usage/main'), one('platformStorage/' + id),
      one('schools/' + id + '/entitlements/main'), activationOptions(id), one('schools/' + id + '/billing/pendingDowngrade'), one('schools/' + id + '/billing/pendingUpgrade'),
      db.collection('schools/' + id + '/featureOverrides').limit(50).get().catch(() => ({ docs: [] }))]);
    const b = bill || {}; const st = statusOf(b, now); const per = periodOf(b, now);
    const plans = (opts && opts.plans) || []; const planId = String(b.plan || ''); const row = plans.find((x) => x.id === planId);
    const planName = st === 'trial' || st === 'trial-ended' ? 'Free trial (everything open)' : row ? row.name : planId ? planId : 'No plan yet';
    const autopay = await one('schools/' + id + '/billing/autopay');
    // ACC072: the features the plan opens, then anything AZIZ switched on or off for this school by hand.
    const open = planId && st !== 'trial' ? featuresForPlan(planId) : [];
    const names = await featureNames();
    const offKeys = (ent && Array.isArray(ent.off) ? ent.off : []);
    const overrides = ovs.docs.map((d) => ({ key: d.id, name: names.catalogue[d.id] || d.id, mode: d.data().mode === 'on' ? 'on' : 'off' }));
    const cap = [capacityRow('Students', usage && usage.students, b.studentLimit), capacityRow('Staff', usage && usage.staff, b.staffLimit)];
    // ACC075: measured storage (the count of the school's files in storage), with when it was counted.
    const usedMb = stor ? Math.round(((num(stor.bytes) + num(stor.backupBytes)) / 1048576) * 10) / 10 : usage ? num(usage.storageMb) : 0;
    cap.push({ ...capacityRow('Storage', usedMb, b.storageMb, 'MB'), measuredOn: stor && stor.measuredMs ? istDay(num(stor.measuredMs)) : '', method: stor ? 'Counted from the school\'s files and backups in AZIZ storage' + (stor.truncated ? ' (partial count: very many files)' : '') : 'Not counted yet. AZIZ counts storage every night.' });
    const compare = plans.map((x) => ({ id: x.id, name: x.name, setupFee: num(x.setupFee), cycles: (x.cycles || []).map((c) => ({ cycle: c.cycle, months: c.months, price: num(c.price) })), current: x.id === planId, studentLimit: num(x.studentLimit), staffLimit: num(x.staffLimit), storageMb: num(x.storageMb) }));
    const months = [1, 3, 6, 12].includes(num(b.cycleMonths)) ? num(b.cycleMonths) : 1;
    let renewal = null;
    if (['active', 'past_due', 'grace'].includes(st) && isDay(b.renewsOn) && !isDay(b.cancelOn)) { try { renewal = await renewalQuote(id); } catch { renewal = null; } }
    return {
      kind: 'school', key: p.key, name: p.name, planId, planName, status: st, statusText: STATUS_TEXT[st] || st, period: per,
      renewal: { on: per.what === 'renewal' ? b.renewsOn : '', cycleMonths: months, cycleText: CYCLE_TEXT[months], how: autopay && autopay.status === 'active' ? 'autopay' : b.autoBilling === true ? 'invoice' : 'manual', autopayStatus: autopay ? String(autopay.status || '') : '', quote: renewal },
      features: { count: open.length, names: open.slice(0, 400).map((fid) => names.registry[fid] || ('Feature ' + fid)), offForSchool: offKeys.slice(0, 50).map((k) => names.catalogue[k] || k), overrides },
      capacity: cap, compare, gst: renewal && renewal.gst ? { ratePct: renewal.gst.ratePct } : null,
      pendingDowngrade: down && down.status === 'scheduled' ? { plan: down.plan, planName: (plans.find((x) => x.id === down.plan) || {}).name || down.plan, effectiveOn: down.effectiveOn } : null,
      pendingUpgrade: up && up.status === 'waiting' ? { plan: up.plan, invoiceId: up.invoiceId || '' } : null,
      cancelOn: isDay(b.cancelOn) ? b.cancelOn : '', cancelled: st === 'cancelled',
      canUpgrade: st === 'active', canDowngrade: st === 'active' && months === 1 && isDay(b.renewsOn), canStop: ['active', 'past_due', 'grace'].includes(st) && isDay(b.renewsOn) && !isDay(b.cancelOn),
    };
  }
  async function institutionSubscription(p) {
    const i = (await one('institutions/' + p.id)) || {}; const lim = i.limits || {}; const u = i.usage || {};
    return {
      kind: p.kind, key: p.key, name: p.name, planId: String((i.entitlements && i.entitlements.planId) || i.planId || p.kind + '_free'), planName: 'AZIZ free plan for ' + (p.kind === 'coaching' ? 'coaching centres' : 'tuition'),
      status: 'free', statusText: STATUS_TEXT.free, period: { endsOn: '', daysLeft: null, what: 'free' }, renewal: { on: '', cycleText: 'No bills: this plan is free', how: 'none' },
      features: { count: Array.isArray(i.featureIds) ? i.featureIds.length : null, names: [], offForSchool: [], overrides: [] },
      capacity: [capacityRow('Active students', u.activeStudents, lim.activeStudents), capacityRow('Batches', u.batches, lim.batches), capacityRow('Extra teachers', u.extraTeachers, lim.extraTeachers),
        { ...capacityRow('Storage', Math.round((num(u.storageBytes) / 1048576) * 10) / 10, Math.round(num(lim.storageBytes) / 1048576), 'MB'), method: 'Counted by AZIZ as files are added' }],
      compare: [], canUpgrade: false, canDowngrade: false, canStop: false,
    };
  }
  async function subscription(request) {
    const uid = need(request); const places = await billingPlaces(uid); const d = request.data || {};
    if (!places.length) return { places: [], current: null };
    const p = places.find((x) => x.key === d.key) || places.find((x) => x.kind === 'school') || places[0];
    return { places, current: p.kind === 'school' ? await schoolSubscription(p) : await institutionSubscription(p) };
  }

  // ACC078: what a downgrade would change, before anything is saved.
  async function downgradePreview(request) {
    const uid = need(request); const d = request.data || {}; const p = await place(uid, d.key, ['school']);
    const target = String(d.planId || ''); const [bill, usage, planDoc, opts] = await Promise.all([one('schools/' + p.id + '/billing/main'), one('schools/' + p.id + '/usage/main'), one('plans/' + target), activationOptions(p.id)]);
    const b = bill || {}; if (statusOf(b, nowMs()) !== 'active') throw no('Only an active plan can move to a smaller plan.');
    if (!planDoc || planDoc.active !== true) throw no('That plan is not available.');
    const now = featuresForPlan(b.plan); const then = featuresForPlan(target); if (then.length >= now.length) throw no('That is not a smaller plan. Use Upgrade instead.');
    const names = await featureNames();
    const lost = now.filter((x) => !then.includes(x)).map((x) => names.registry[x] || ('Feature ' + x));
    const over = [['Students', usage && usage.students, planDoc.studentLimit], ['Staff', usage && usage.staff, planDoc.staffLimit], ['Storage (MB)', usage && usage.storageMb, planDoc.storageMb]]
      .filter(([, u, l]) => num(l) > 0 && num(u) > num(l)).map(([what, u, l]) => ({ what, used: num(u), limit: num(l) }));
    const row = ((opts && opts.plans) || []).find((x) => x.id === target);
    return { planId: target, planName: row ? row.name : target, effectiveOn: b.renewsOn || '', lostCount: lost.length, lost: lost.slice(0, 200), over, blocked: over.length > 0, monthlyAfter: num(planDoc.monthlyPrice),
      monthly: num(b.cycleMonths) <= 1, note: 'Nothing is deleted. Records you already have stay; the features above stop opening on the change date.' };
  }
  async function downgrade(request) {
    const uid = need(request); requireRecentSignIn(request); const d = request.data || {}; confirmOrRefuse(d);
    const p = await place(uid, d.key, ['school']); const pv = await downgradePreview(request);
    if (pv.blocked) throw no('Your school uses more than the smaller plan allows (' + pv.over.map((o) => o.what).join(', ') + '). Nothing was changed.');
    if (!pv.monthly) throw no('Plans paid for 3, 6 or 12 months are changed by AZIZ support, so the money already paid is handled correctly. Write to support@azizschoolmanagementsystem.com.');
    const r = await scheduleDowngrade({ schoolId: p.id, plan: pv.planId, grandfather: false }, { uid, email: String(request.auth.token.email || '') }, today());
    return { ok: true, effectiveOn: r.effectiveOn, planName: pv.planName };
  }
  async function downgradeUndo(request) {
    const uid = need(request); const d = request.data || {}; const p = await place(uid, d.key, ['school']);
    const down = await one('schools/' + p.id + '/billing/pendingDowngrade'); if (!down || down.status !== 'scheduled') throw no('No plan change is waiting.');
    await cancelDowngrade(p.id, { uid, email: String(request.auth.token.email || '') }); return { ok: true };
  }
  // ACC079: stop renewal at the end of the paid period. Uses the same rules and records as the Super Admin's cancellation, so
  // the existing daily job makes it take effect and the Super Admin sees it. Nothing is deleted and no refund is started.
  async function renewalStop(request) {
    const uid = need(request); requireRecentSignIn(request); const d = request.data || {}; confirmOrRefuse(d);
    const p = await place(uid, d.key, ['school']); const email = String(request.auth.token.email || ''); const t = today();
    const reasons = ['Closed the school', 'Too expensive', 'Moved to another product', 'Not using it', 'Payment problem', 'Other'];
    const reason = reasons.includes(d.reason) ? d.reason : 'Other';
    return db.runTransaction(async (tx) => {
      const ref = S(p.id, 'billing/main'); const b = await tx.get(ref); const billing = b.exists ? b.data() : null;
      const r = cancelPlan({ schoolId: p.id, type: 'end_of_period' }, billing, t); if (!r.ok) throw no(r.error);
      const id = newId('CN');
      tx.set(db.doc('platformCancellations/' + id), { schoolId: p.id, type: 'end_of_period', reason, note: line(d.note, 300), requestedOn: t, effectiveOn: r.effectiveOn, status: 'scheduled', plan: billing.plan || '', by: email, byOwner: uid, source: 'owner', at: Timestamp.now(), autopayToCancel: billing.autoBilling === true || !!billing.autopayId, confirmed: true });
      tx.set(ref, { cancelOn: r.effectiveOn, cancelId: id, autoBilling: false, prevAutoBilling: billing.autoBilling === true }, { merge: true });
      accessAudit(tx, uid, email, 'school-renewal-stopped-by-owner', p.id, '', { effectiveOn: r.effectiveOn, reason });
      return { ok: true, effectiveOn: r.effectiveOn, note: 'Your plan keeps working until ' + r.effectiveOn + '. After that the school can be read but not changed. Nothing is deleted and no refund is started.' };
    });
  }
  async function renewalResume(request) {
    const uid = need(request); const d = request.data || {}; const p = await place(uid, d.key, ['school']); const email = String(request.auth.token.email || '');
    return db.runTransaction(async (tx) => {
      const ref = S(p.id, 'billing/main'); const b = await tx.get(ref); if (!b.exists || !b.data().cancelOn) throw no('Renewal is not stopped.');
      const x = b.data(); if (x.status === 'cancelled') throw no('The plan has already ended. Start a plan again from the plan page.');
      tx.set(ref, { cancelOn: '', cancelId: '', autoBilling: x.prevAutoBilling === true }, { merge: true });
      if (x.cancelId) tx.set(db.doc('platformCancellations/' + x.cancelId), { status: 'withdrawn', withdrawnOn: today(), withdrawnBy: email }, { merge: true });
      accessAudit(tx, uid, email, 'school-renewal-resumed-by-owner', p.id, '', { was: x.cancelOn }); return { ok: true };
    });
  }

  // ---------- Phase 08: billing ----------
  async function billing(request) {
    const uid = need(request); const d = request.data || {}; const p = await place(uid, d.key, ['school']); const id = p.id;
    const [bill, prof, school, invSnap, refunds, autopay] = await Promise.all([one('schools/' + id + '/billing/main'), one('schools/' + id + '/billing/profile'), one('schools/' + id),
      S(id).collection('invoices').orderBy('dueOn', 'desc').limit(60).get(), db.collection('platformRefunds').where('schoolId', '==', id).limit(50).get().catch(() => ({ docs: [] })), one('schools/' + id + '/billing/autopay')]);
    const invoices = invSnap.docs.map((x) => ({ id: x.id, ...x.data() })).filter((i) => i.kind !== 'refund');
    const pays = await Promise.all(invoices.map((i) => S(id).collection('invoices').doc(i.id).collection('payments').limit(20).get().catch(() => ({ docs: [] }))));
    const rows = invoices.map((i, n) => {
      const amount = num(i.amount); const paid = i.amountPaid !== undefined ? num(i.amountPaid) : i.status === 'paid' ? amount : 0;
      const receipts = pays[n].docs.map((x) => ({ id: x.id, ...x.data() })).filter((x) => x.kind === 'payment' && x.status === 'verified' && num(x.amount) > 0)
        .map((x) => ({ id: x.id, amount: num(x.amount), method: x.method === 'gateway' ? 'Online (Razorpay)' : String(x.method || 'Recorded by AZIZ'), on: x.at && x.at.toMillis ? istDay(x.at.toMillis()) : '' }));
      return { id: i.id, period: i.period || '', dueOn: i.dueOn || '', paidOn: i.paidOn || '', status: i.status, kind: i.kind || 'subscription', note: line(i.note, 200), amount, paid, owing: Math.max(0, amount - paid), refunded: num(i.refunded),
        gst: i.gst && i.gst.collecting !== false && num(i.gst.tax) > 0 ? { taxable: num(i.gst.taxable), tax: num(i.gst.tax), ratePct: num(i.gst.ratePct) } : null, receipts,
        refundable: Math.max(0, paid - num(i.refunded) - num(i.refundHold)), billTo: i.billTo ? { legalName: i.billTo.legalName || '', gstin: i.billTo.gstin || '' } : null };
    });
    const b = bill || {}; const st = statusOf(b, nowMs()); const months = [1, 3, 6, 12].includes(num(b.cycleMonths)) ? num(b.cycleMonths) : 1;
    // ACC084: what is owed now (real invoices), then the next renewal (an estimate until its invoice is made).
    const due = rows.filter((r) => ['due', 'overdue'].includes(r.status) && r.owing > 0).map((r) => ({ invoiceId: r.id, amount: r.owing, dueOn: r.dueOn, overdue: r.status === 'overdue' }));
    let next = null;
    if (['active', 'past_due', 'grace'].includes(st) && isDay(b.renewsOn) && !isDay(b.cancelOn) && !rows.some((r) => r.id === 'INV-AUTO-' + b.renewsOn.slice(0, 7))) {
      try { const q = await renewalQuote(id); next = { on: b.renewsOn, amount: q.gst ? q.gst.total : q.amount, beforeTax: q.amount, gst: q.gst ? { ratePct: q.gst.ratePct, tax: q.gst.tax } : null, estimate: true }; } catch { next = null; }
    }
    const s = school || {};
    const profile = prof ? { ...prof, at: undefined } : { legalName: String(s.name || ''), street: '', town: '', district: '', state: '', pin: '', email: String(s.contactEmail || ''), gstin: '', fromSchool: true, address: String(s.address || '') };
    const myRefunds = refunds.docs.map((x) => ({ id: x.id, ...x.data() })).sort((a, z) => String(z.createdOn || '').localeCompare(String(a.createdOn || '')))
      .map((r) => ({ id: r.id, invoiceId: r.invoiceId, amount: Math.round(num(r.amountPaise)) / 100, status: r.status, createdOn: r.createdOn || '', completedOn: r.completedOn || '', reason: line(r.reason, 200), byOwner: r.source === 'owner', error: r.status === 'failed' ? 'The refund could not be paid. AZIZ support will contact you.' : '' }));
    return {
      key: p.key, name: p.name, invoices: rows, setup: setupLines(invoices), due, next,
      cycle: { months, text: CYCLE_TEXT[months], startedOn: b.startedOn || '', periodStart: isDay(b.renewsOn) ? addMonths(b.renewsOn, -months) : '', periodEnd: b.renewsOn || '', status: st, statusText: STATUS_TEXT[st] || st,
        renewal: b.autoBilling === true ? 'AZIZ makes the renewal invoice 7 days before the date. You pay it online or by bank transfer.' : 'There is no automatic renewal invoice for this school.', graceDays: b.graceDays === undefined ? 7 : num(b.graceDays) },
      profile, states: Object.values(STATES).sort(),
      mandate: { status: autopay ? String(autopay.status || '') : 'none', supported: false, note: 'Card or UPI AutoPay is not switched on yet: it is waiting for Razorpay approval of the live account. Every renewal is paid by hand for now.' },
      refunds: myRefunds,
    };
  }
  // ACC086: a new billing profile. Invoices already issued keep the details they were issued with: those that do not have
  // their own copy yet get one now, from the details used so far, before anything changes.
  async function profileSave(request) {
    const uid = need(request); requireRecentSignIn(request); const d = request.data || {}; const p = await place(uid, d.key, ['school']);
    const c = cleanBillTo(d.profile); if (!c.ok) throw bad(c.error);
    const [old, school, inv] = await Promise.all([one('schools/' + p.id + '/billing/profile'), one('schools/' + p.id), S(p.id).collection('invoices').limit(500).get()]);
    const before = old ? { legalName: old.legalName, address: addressText(old), email: old.email || '', gstin: old.gstin || '' } : { legalName: String((school && school.name) || ''), address: String((school && school.address) || ''), email: String((school && school.contactEmail) || ''), gstin: '' };
    const batches = []; let bt = db.batch(); let n = 0;
    for (const x of inv.docs) { if (x.data().billTo) continue; bt.update(x.ref, { billTo: { ...before, frozenOn: today() } }); n += 1; if (n % 400 === 0) { batches.push(bt); bt = db.batch(); } }
    batches.push(bt); for (const x of batches) await x.commit();
    await S(p.id, 'billing/profile').set({ ...c.value, at: Timestamp.fromMillis(nowMs()), by: uid });
    await audit(uid, String(request.auth.token.email || ''), 'billing-profile-saved', p.id, { gstin: c.value.gstin ? 'set' : 'none', kept: n });
    return { ok: true, kept: n };
  }
  // ACC082: a receipt only for a payment AZIZ verified. Never a placeholder.
  async function receipt(request) {
    const uid = need(request); const d = request.data || {}; const p = await place(uid, d.key, ['school']);
    const invoiceId = String(d.invoiceId || ''); const payId = String(d.paymentId || '');
    if (!INVOICE_RE.test(invoiceId) || !/^[A-Za-z0-9_-]{1,80}$/.test(payId)) throw bad('Unknown receipt.');
    const [inv, pay] = await Promise.all([one('schools/' + p.id + '/invoices/' + invoiceId), one('schools/' + p.id + '/invoices/' + invoiceId + '/payments/' + payId)]);
    if (!inv || !pay || pay.kind !== 'payment' || pay.status !== 'verified' || !(num(pay.amount) > 0)) throw new HttpsError('not-found', 'There is no verified payment with that number.');
    return receiptPdf(p.id, { id: invoiceId, ...inv }, { id: payId, ...pay });
  }
  // ACC090: the owner asks; the request goes into the existing refund list for the Super Admin to approve or reject.
  async function refundRequest(request) {
    const uid = need(request); requireRecentSignIn(request); const d = request.data || {}; confirmOrRefuse(d);
    const p = await place(uid, d.key, ['school']); const email = String(request.auth.token.email || '');
    const invoiceId = String(d.invoiceId || ''); if (!INVOICE_RE.test(invoiceId)) throw bad('Unknown invoice.');
    const reason = line(d.reason, 300); if (reason.length < 10) throw bad('Say in a sentence why you are asking for a refund (at least 10 letters).');
    const rid = 'RF-OWN-' + crypto.createHash('sha256').update(p.id + '|' + invoiceId + '|' + uid + '|' + String(d.requestKey || '')).digest('hex').slice(0, 16).toUpperCase();
    return db.runTransaction(async (tx) => {
      const [settings, old, invSnap, open] = [await refundSettings((r) => tx.get(r)), await tx.get(db.doc('platformRefunds/' + rid)), await tx.get(S(p.id, 'invoices/' + invoiceId)),
        await tx.get(db.collection('platformRefunds').where('schoolId', '==', p.id).where('invoiceId', '==', invoiceId).where('status', '==', 'requested'))];
      if (old.exists) return { ok: true, id: rid, status: old.data().status, again: true };
      if (!open.empty) throw no('A refund for this invoice is already waiting for AZIZ. You will see its status below.');
      const inv = invSnap.exists ? invSnap.data() : null;
      const type = d.type === 'partial' ? 'partial' : 'full';
      const c = refundCheck({ schoolId: p.id, invoiceId, type, amount: d.amount, mode: 'manual' }, inv, settings); if (!c.ok) throw no(c.error);
      const rec = { schoolId: p.id, invoiceId, type, status: 'requested', mode: 'manual', amountPaise: c.amount, taxPaise: c.taxPaise, reason, source: 'owner', createdBy: uid, createdByEmail: email, createdOn: today(), at: Timestamp.now(), history: [{ at: today(), by: email, what: 'requested by the school owner' }] };
      tx.set(db.doc('platformRefunds/' + rid), rec); tx.set(S(p.id, 'invoices/' + invoiceId), { refundHold: Math.round(num(inv.refundHold) * 100 + c.amount) / 100 }, { merge: true });
      accessAudit(tx, uid, email, 'refund-requested-by-owner', p.id, '', { id: rid, amount: c.amount / 100 });
      return { ok: true, id: rid, status: 'requested', amount: c.amount / 100 };
    });
  }

  // ---------- Phase 09: notifications ----------
  async function familyPlaces(uid) { const ws = await workspacesOf(uid); return ws.filter((w) => w.kind === 'family' || w.kind === 'school').map((w) => w.id).filter((x) => SCHOOL_RE.test(x)); }
  async function notifications(request) {
    const uid = need(request); const [prefsDoc, places] = await Promise.all([one('notifyPrefs/' + uid), billingPlaces(uid)]);
    const prefs = cleanNotify(prefsDoc); const items = [];
    for (const p of places.filter((x) => x.kind === 'school').slice(0, 10)) {
      const snap = await S(p.id).collection('platformInbox').orderBy('at', 'desc').limit(30).get().catch(() => ({ docs: [] }));
      for (const x of snap.docs) { const m = x.data(); const cat = KIND_CAT[m.kind] || 'subscription'; if (cat === 'announcements' && !prefs.cats.announcements.inapp) continue;
        items.push({ key: p.key, schoolId: p.id, place: p.name, id: x.id, kind: m.kind, cat, title: line(m.title, 100), body: String(m.body || '').slice(0, 1000), atMs: m.at && m.at.toMillis ? m.at.toMillis() : 0, read: !!m.readAt }); }
    }
    items.sort((a, z) => z.atMs - a.atMs);
    const tokenPlaces = await familyPlaces(uid); const tokens = await Promise.all(tokenPlaces.slice(0, 20).map((s) => db.doc('schools/' + s + '/pushTokens/' + uid).get().catch(() => null)));
    return { prefs, rev: prefsDoc ? num(prefsDoc.rev) : 0, cats: CATS, items: items.slice(0, 80), unread: items.filter((i) => !i.read).length, phones: tokens.filter((t) => t && t.exists).length };
  }
  async function notifyRead(request) {
    const uid = need(request); const d = request.data || {}; const p = await place(uid, d.key, ['school']);
    const ids = (Array.isArray(d.ids) ? d.ids : [d.id]).map(String).filter((x) => /^M-[A-Za-z0-9-]{4,60}$/.test(x)).slice(0, 50);
    let n = 0; for (const id of ids) { const ref = S(p.id, 'platformInbox/' + id); const s = await ref.get(); if (s.exists && !s.data().readAt) { await ref.update({ readAt: Timestamp.fromMillis(nowMs()) }); n += 1; } }
    return { ok: true, marked: n };
  }
  async function notifyPrefsSave(request) {
    const uid = need(request); const d = request.data || {}; const next = cleanNotify(d.prefs);
    const r = await db.runTransaction(async (tx) => {
      const ref = db.doc('notifyPrefs/' + uid); const s = await tx.get(ref); const rev = s.exists ? num(s.data().rev) : 0;
      if (d.baseRev !== undefined && num(d.baseRev) !== rev) return { ok: false, conflict: true, prefs: cleanNotify(s.data()), rev };
      tx.set(ref, { ...next, rev: rev + 1, at: Timestamp.fromMillis(nowMs()) }); return { ok: true, prefs: next, rev: rev + 1 };
    });
    // ACC094: no phone notifications wanted at all: this person's phone addresses are removed, so nothing can be sent there.
    if (r.ok && !anyPush(next)) r.removedPhones = await forgetPhones(uid);
    return r;
  }
  // token given: only the phone address of the device that is signing out is removed (another phone of the same person keeps working).
  async function forgetPhones(uid, token) {
    const list = await familyPlaces(uid); let n = 0;
    for (const s of list.slice(0, 40)) { const ref = db.doc('schools/' + s + '/pushTokens/' + uid); const x = await ref.get().catch(() => null); if (x && x.exists && (!token || x.data().token === token)) { await ref.delete(); n += 1; } }
    return n;
  }
  async function pushForget(request) { const uid = need(request); const t = String((request.data || {}).token || ''); if (!/^[A-Za-z0-9:_-]{20,4096}$/.test(t)) return { ok: true, removed: 0 }; return { ok: true, removed: await forgetPhones(uid, t) }; }

  const ACTIONS = { subscription, downgradePreview, downgrade, downgradeUndo, renewalStop, renewalResume, billing, profileSave, receipt, refundRequest, notifications, notifyRead, notifyPrefsSave, pushForget };
  async function handle(request) {
    const a = String((request.data || {}).action || '');
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, a)) throw bad('Unknown action.');
    return ACTIONS[a](request);
  }
  // For the push sender: may this person get a phone notification of this category now?
  async function allowPush(uid, cat) { if (!cat) return true; const p = await one('notifyPrefs/' + uid); return p ? pushAllowed(p, cat, nowMs()) : pushAllowed(null, cat, nowMs()); }
  return { handle, allowPush, billingPlaces };
}

module.exports = { makeAccountBilling, statusOf, periodOf, capacityRow, setupLines, gstinOk, cleanBillTo, cleanNotify, pushAllowed, inQuiet, anyPush, NOTIFY_DEFAULT, CATS, CHANNELS, STATUS_TEXT, STATES, KIND_CAT, addressText };
