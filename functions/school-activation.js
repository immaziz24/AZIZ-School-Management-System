'use strict';
// Batch 2 (24 Dec 2026): what happens after a school is registered.
// 1. Until it pays, a school is "pending": the owner can use everything except adding people (rules: withinLimit; server: admitStudent).
// 2. The owner fills the school profile (the old 16-step questions) inside the school, section by section.
// 3. The owner chooses a plan and a billing cycle; the first payment is the cycle price plus the one-time setup fee.
//    The Super Admin may set this school's own prices and setup fee (billing/offer, server only). Otherwise the published prices apply.
// 4. Payment goes through the existing Razorpay flow (plan-pay.js), or the Super Admin marks it paid (cash, bank, UPI, cheque).
const PLAN_IDS = ['light', 'starter', 'elite', 'growth'];
const CYCLES = [[1, 'Monthly'], [3, 'Quarterly'], [6, 'Half-yearly'], [12, 'Yearly']];
const CYCLE_NAMES = CYCLES.map((c) => c[1]);
const MAX_INR = 10000000;
// The profile keys the owner may fill (the wizard's keys without plan, login, verification and domain fields, and without the login email).
const PROFILE_KEYS = ['name', 'shortName', 'estYear', 'schoolType', 'schoolLevel', 'genderComposition', 'medium', 'motto', 'description', 'board', 'affiliationNo', 'udise',
  'recognitionNo', 'trustName', 'trustRegNo', 'country', 'state', 'district', 'block', 'town', 'street', 'pin', 'schoolPhone', 'schoolEmail', 'mapLocation',
  'ownerName', 'ownerDesignation', 'ownerMobile', 'ownerWhatsapp', 'ownerAddress', 'principalName', 'principalEmail', 'principalMobile', 'adminName', 'adminEmail', 'adminPhone',
  'sessionLabel', 'sessionStartMonth', 'sessionEndMonth', 'lowestClass', 'highestClass', 'classesOffered', 'sectionsByClass', 'subjects', 'examSystem', 'gradingSystem',
  'studentCount', 'maxCapacity', 'teacherCount', 'nonTeachingCount', 'adminStaffCount', 'classroomCount', 'campusCount',
  'openTime', 'closeTime', 'workingDays', 'weeklyHolidays', 'teacherReportTime', 'lateGraceMinutes', 'studentAttendanceMethod', 'teacherAttendanceMethods', 'geofenceRadius',
  'currency', 'admissionFee', 'tuitionFee', 'annualFee', 'examFee', 'feeDueDay', 'latePolicy', 'paymentMethods',
  'websiteTheme', 'brandPrimary', 'brandSecondary', 'principalMessage', 'mission', 'vision', 'facebookUrl', 'instagramUrl', 'youtubeUrl',
  'facilityTransport', 'facilityHostel', 'facilityLibrary', 'facilityLab', 'facilityComputerLab', 'facilityCanteen', 'facilitySports'];
const SECTIONS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
const METHODS = ['cash', 'bank', 'upi', 'cheque', 'other'];

const whole = (v) => { const s = String(v ?? '').trim(); return /^[0-9]{1,9}$/.test(s) ? Number(s) : NaN; };
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').trim().slice(0, max);

// The owner's profile values: known keys only, strings only (the wizard stores every value as text).
function cleanProfile(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) return { ok: false, error: 'The form is not valid.' };
  const out = {};
  for (const [k, v] of Object.entries(values)) {
    if (!PROFILE_KEYS.includes(k)) return { ok: false, error: 'Unknown field ' + String(k).slice(0, 30) + '.' };
    if (typeof v !== 'string' || v.length > 1000) return { ok: false, error: 'The field ' + k + ' is too long.' };
    out[k] = clean(v, 1000);
  }
  if ('name' in out && out.name.length < 3) return { ok: false, error: 'The school name needs at least 3 characters.' };
  return { ok: true, value: out };
}
// The school record's address line from the profile.
const addressOf = (v) => [v.street, v.block, v.town, v.district, v.state, v.pin, v.country].map((x) => clean(x, 120)).filter(Boolean).join(', ').slice(0, 500);

// Super Admin's prices for one school: { plans: { light: { Monthly, Quarterly, 'Half-yearly', Yearly, setupFee } } }. Empty = published price.
function cleanOffer(input) {
  const src = input && typeof input === 'object' && input.plans && typeof input.plans === 'object' ? input.plans : {};
  const plans = {};
  for (const id of Object.keys(src)) { if (!PLAN_IDS.includes(id)) return { ok: false, error: 'Unknown plan ' + String(id).slice(0, 20) + '.' };
    for (const k of Object.keys(src[id] || {})) if (![...CYCLE_NAMES, 'setupFee'].includes(k)) return { ok: false, error: 'Unknown billing period ' + String(k).slice(0, 20) + '.' }; }
  for (const id of PLAN_IDS) {
    const p = src[id]; if (!p || typeof p !== 'object') continue; const row = {};
    for (const key of [...CYCLE_NAMES, 'setupFee']) {
      const raw = p[key]; if (raw === undefined || raw === null || String(raw).trim() === '') continue;
      const n = whole(raw); if (Number.isNaN(n) || n > MAX_INR || (key !== 'setupFee' && n < 1)) return { ok: false, error: id + ' ' + key + ': use a whole number of rupees' + (key === 'setupFee' ? ' (0 or more).' : ' above 0.') };
      row[key] = n;
    }
    if (Object.keys(row).length) plans[id] = row;
  }
  return { ok: true, value: { plans } };
}

// One plan's prices as this school sees them: the published cycle prices and setup fee, with the school's own offer on top.
function priceTable(pub, offer) {
  const o = (offer && offer.plans) || {};
  return (pub.plans || []).filter((p) => PLAN_IDS.includes(p.id)).map((p) => {
    const mine = o[p.id] || {};
    const cycles = (p.cycles || []).filter((c) => CYCLE_NAMES.includes(c.cycle)).map((c) => {
      const special = mine[c.cycle] !== undefined; const price = special ? mine[c.cycle] : Number(c.price) || 0;
      return { cycle: c.cycle, months: CYCLES.find((x) => x[1] === c.cycle)[0], price, listPrice: Number(c.price) || 0, special };
    }).filter((c) => c.price > 0);
    const setupSpecial = mine.setupFee !== undefined; const setupFee = setupSpecial ? mine.setupFee : Number(p.setupFee) || 0;
    return { id: p.id, name: p.name, description: p.description || '', studentLimit: Number(p.studentLimit) || 0, staffLimit: Number(p.staffLimit) || 0, storageMb: Number(p.storageMb) || 0,
      cycles, setupFee, listSetupFee: Number(p.setupFee) || 0, setupSpecial };
  }).filter((p) => p.cycles.length);
}

// The billing/price record the existing payment flow (plan-pay.js startPlan) reads: cycle price + setup fee for this school.
function priceRecord(quote, row, cycle, setupFee, now) {
  const recurringMinor = cycle.price * 100; const setupMinor = setupFee * 100; const months = cycle.months;
  const q = { ...quote, cycle: cycle.cycle, cycleMonths: months, recurringMinor, renewalMinor: recurringMinor, listMinor: cycle.listPrice * 100, discountMinor: 0, discountPercent: 0,
    setupMinor, monthlyEquivalentMinor: Math.round(recurringMinor / months), firstInvoiceMinor: recurringMinor + setupMinor, dueNowMinor: recurringMinor + setupMinor,
    firstYearMinor: recurringMinor * (12 / months) + setupMinor, trial: false, trialDays: 0, specialPrice: cycle.special || row.setupSpecial };
  return { planId: row.id, cycleMonths: months, monthlyPrice: Math.round(cycle.price / months), amount: cycle.price, discountPercent: 0, planVersion: String(quote.planVersion || ''),
    quote: q, setAt: now, source: cycle.special || row.setupSpecial ? 'school-offer' : 'published' };
}

function makeActivation({ db, HttpsError, Timestamp, requirePlatformAdmin, audit, publicView, buildQuote, startPlan, applyStart, today, addMonths, nowMs = () => Date.now(), newId }) {
  const S = (id, p) => db.doc('schools/' + id + (p ? '/' + p : ''));
  const bad = (m) => new HttpsError('invalid-argument', m);
  async function owner(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    const id = String((request.data || {}).schoolId || ''); if (!/^[a-z][a-z0-9-]{2,29}$/.test(id)) throw bad('Unknown school.');
    const m = await S(id, 'members/' + request.auth.uid).get();
    if (!m.exists || m.data().active !== true || m.data().role !== 'owner') throw new HttpsError('permission-denied', 'Only the school owner can do this.');
    return { schoolId: id, uid: request.auth.uid };
  }
  async function state(id) {
    const [school, bill, reg, price] = await Promise.all([S(id).get(), S(id, 'billing/main').get(), S(id, 'registration/main').get(), S(id, 'billing/price').get()]);
    return { school: school.exists ? school.data() : null, bill: bill.exists ? bill.data() : null, reg: reg.exists ? reg.data() : {}, price: price.exists ? price.data() : null };
  }
  const progressOf = (reg) => { const p = reg.profileProgress || {}; const done = SECTIONS.filter((s) => p[s] === 'done').length; return { sections: SECTIONS.map((s) => ({ id: s, done: p[s] === 'done' })), done, total: SECTIONS.length }; };
  async function options(id) {
    const [pub, offer, st] = await Promise.all([publicView(), S(id, 'billing/offer').get(), state(id)]);
    const table = priceTable(pub, offer.exists ? offer.data() : null);
    const chosen = st.price && st.price.planId ? { planId: st.price.planId, cycleMonths: st.price.cycleMonths, amount: st.price.amount, setupFee: Math.round(Number(st.price.quote && st.price.quote.setupMinor) / 100) || 0 } : null;
    return { status: st.bill ? st.bill.status : '', plans: table, chosen, hasOffer: offer.exists && Object.keys((offer.data() || {}).plans || {}).length > 0 };
  }
  async function choose(id, planId, cycleName, by) {
    if (!PLAN_IDS.includes(planId) || !CYCLE_NAMES.includes(cycleName)) throw bad('Choose a plan and a billing period.');
    const st = await state(id); if (!st.bill || !['pending', 'trial'].includes(st.bill.status)) throw new HttpsError('failed-precondition', 'This school already has an active plan. Use Change plan instead.');
    const [pub, offer, planDoc] = await Promise.all([publicView(), S(id, 'billing/offer').get(), db.doc('plans/' + planId).get()]);
    const row = priceTable(pub, offer.exists ? offer.data() : null).find((p) => p.id === planId);
    const cycle = row && row.cycles.find((c) => c.cycle === cycleName);
    if (!row || !cycle || !planDoc.exists || planDoc.data().active !== true) throw new HttpsError('failed-precondition', 'That plan is not available. Choose another.');
    if (cycle.price + row.setupFee > MAX_INR) throw new HttpsError('failed-precondition', 'This amount is too large to pay online. Contact support.');
    const quote = buildQuote(planDoc.data(), planId, { billingCycle: cycleName, trialEnabled: 'No' });
    const rec = priceRecord(quote, row, cycle, row.setupFee, Timestamp.fromMillis(nowMs()));
    const batch = db.batch(); batch.set(S(id, 'billing/price'), rec); batch.set(S(id, 'billing/quote-' + newId('Q')), { ...rec, chosenBy: by }); await batch.commit();
    return { planId, planName: row.name, cycle: cycleName, amount: cycle.price, setupFee: row.setupFee, total: cycle.price + row.setupFee };
  }

  const ownerActions = {
    async status(o) {
      const st = await state(o.schoolId); const pending = !!st.bill && st.bill.status === 'pending';
      return { status: st.bill ? st.bill.status : '', pending, schoolName: st.school ? st.school.name : '', profile: progressOf(st.reg), planChosen: !!(st.price && st.price.planId) };
    },
    async profileGet(o) {
      const st = await state(o.schoolId);
      const values = {}; for (const k of PROFILE_KEYS) if (st.reg[k] !== undefined && st.reg[k] !== null) values[k] = String(st.reg[k]);
      if (!values.name && st.school) values.name = st.school.name || '';
      return { values, loginEmail: st.reg.ownerLoginEmail || st.reg.ownerEmail || '', progress: progressOf(st.reg) };
    },
    async profileSave(o, d) {
      const section = String(d.section || ''); if (!SECTIONS.includes(section)) throw bad('Unknown section.');
      const c = cleanProfile(d.values); if (!c.ok) throw bad(c.error);
      const v = c.value; const t = Timestamp.fromMillis(nowMs());
      await db.runTransaction(async (tx) => {
        const [reg, sch] = await Promise.all([tx.get(S(o.schoolId, 'registration/main')), tx.get(S(o.schoolId))]);
        const merged = { ...(reg.exists ? reg.data() : {}), ...v };
        tx.set(S(o.schoolId, 'registration/main'), { ...v, profileProgress: { ...((reg.exists && reg.data().profileProgress) || {}), [section]: d.complete === false ? 'started' : 'done' }, profileUpdatedAt: t, profileUpdatedBy: o.uid }, { merge: true });
        // The school card (name, phone, email, address) follows the profile, within the school record's limits.
        if (sch.exists) {
          const up = {};
          if (v.name) up.name = clean(v.name, 120);
          if ('schoolPhone' in v && v.schoolPhone) up.phone = clean(v.schoolPhone, 40);
          if ('schoolEmail' in v && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.schoolEmail)) up.contactEmail = clean(v.schoolEmail, 254).toLowerCase();
          if (['street', 'block', 'town', 'district', 'state', 'pin', 'country'].some((k) => k in v)) { const a = addressOf(merged); if (a) up.address = a; }
          if (Object.keys(up).length) tx.update(S(o.schoolId), up);
        }
      });
      return ownerActions.profileGet(o);
    },
    async planOptions(o) { return options(o.schoolId); },
    async planChoose(o, d) { return choose(o.schoolId, String(d.planId || ''), String(d.cycle || ''), o.uid); },
  };
  async function ownerHandle(request) {
    const d = request.data || {}; const action = String(d.action || 'status');
    if (!Object.prototype.hasOwnProperty.call(ownerActions, action)) throw bad('Unknown action.');
    return ownerActions[action](await owner(request), d);
  }

  const adminActions = {
    async get(who, d) {
      const id = String(d.schoolId || ''); if (!/^[a-z][a-z0-9-]{2,29}$/.test(id)) throw bad('Unknown school.');
      const [opt, offer, st] = await Promise.all([options(id), S(id, 'billing/offer').get(), state(id)]);
      return { ...opt, offer: offer.exists ? offer.data().plans || {} : {}, offerNote: offer.exists ? offer.data().note || '' : '', emailConfirmed: st.reg.emailConfirmed !== false, activationStatus: st.reg.activationStatus || '', profile: progressOf(st.reg) };
    },
    async saveOffer(who, d) {
      const id = String(d.schoolId || ''); if (!(await S(id).get()).exists) throw bad('Unknown school.');
      const c = cleanOffer({ plans: d.plans }); if (!c.ok) throw bad(c.error);
      await S(id, 'billing/offer').set({ plans: c.value.plans, note: clean(d.note, 200), setAt: Timestamp.fromMillis(nowMs()), setBy: who.uid });
      await audit(who.uid, who.email, 'school-offer-saved', id, '', { plans: c.value.plans });
      return adminActions.get(who, { schoolId: id });
    },
    async clearOffer(who, d) {
      const id = String(d.schoolId || ''); await S(id, 'billing/offer').set({ plans: {}, note: '', setAt: Timestamp.fromMillis(nowMs()), setBy: who.uid });
      await audit(who.uid, who.email, 'school-offer-cleared', id, '', {});
      return adminActions.get(who, { schoolId: id });
    },
    // Cash, bank transfer, UPI or cheque received outside Razorpay: the first invoice is recorded as paid and the plan starts.
    async markPaid(who, d) {
      const id = String(d.schoolId || ''); const method = String(d.method || '');
      if (!METHODS.includes(method)) throw bad('Choose how the money was received.');
      const reference = clean(d.reference, 80); if (method !== 'cash' && reference.length < 3) throw bad('Type the payment reference (UTR, cheque number or UPI ID).');
      if (d.planId && d.cycle) await choose(id, String(d.planId), String(d.cycle), who.uid);
      const day = today();
      const result = await db.runTransaction(async (tx) => {
        const [b, price, pend] = await Promise.all([tx.get(S(id, 'billing/main')), tx.get(S(id, 'billing/price')), tx.get(S(id, 'billing/pendingUpgrade'))]);
        const p = price.exists ? price.data() : null; const plan = p && p.planId ? await tx.get(db.doc('plans/' + p.planId)) : null;
        const s = startPlan({ billing: b.exists ? b.data() : null, price: p, plan: plan && plan.exists ? plan.data() : null, today: day, addMonths });
        if (s.error) throw new HttpsError('failed-precondition', s.error.replace('on the pricing page', 'first'));
        let invId = null;
        if (pend.exists && pend.data().status === 'waiting' && pend.data().invoiceId) { const old = await tx.get(S(id, 'invoices/' + pend.data().invoiceId)); if (old.exists && old.data().status !== 'paid' && old.data().amount === s.invoice.amount) invId = old.id; }
        const paid = { status: 'paid', paidOn: day, amountPaid: s.invoice.amount };
        if (invId) tx.update(S(id, 'invoices/' + invId), paid);
        else { invId = 'INV-START-' + day.replace(/-/g, '') + '-' + newId('M').slice(-6).toUpperCase(); tx.set(S(id, 'invoices/' + invId), { ...s.invoice, ...paid }); }
        tx.set(S(id, 'invoices/' + invId + '/payments/manual-' + newId('P')), { kind: 'payment', amount: s.invoice.amount, method, status: 'verified', reference, note: 'Recorded by the Super Admin (' + method + ')', by: who.uid, at: Timestamp.fromMillis(nowMs()), auditId: 'manual' });
        tx.set(S(id, 'billing/pendingUpgrade'), { plan: s.fields.plan, fields: { ...s.fields, note: 'Plan started: payment recorded by the Super Admin' }, start: true, status: 'waiting', invoiceId: invId, requestedAt: Timestamp.fromMillis(nowMs()), requestedBy: who.uid });
        return { invoiceId: invId, amount: s.invoice.amount, planName: s.planName };
      });
      await applyStart(id);
      await audit(who.uid, who.email, 'school-marked-paid', id, '', { method, amount: result.amount, invoiceId: result.invoiceId });
      return { ...result, ...(await adminActions.get(who, { schoolId: id })) };
    },
  };
  async function adminHandle(request) {
    const d = request.data || {}; const action = String(d.action || 'get');
    if (!Object.prototype.hasOwnProperty.call(adminActions, action)) throw bad('Unknown action.');
    const who = await requirePlatformAdmin(request, { sensitive: action === 'markPaid' });
    return adminActions[action](who, d);
  }
  // admitStudent and other server steps that add people ask this first.
  async function assertActive(schoolId) {
    if (!/^[a-z][a-z0-9-]{2,29}$/.test(String(schoolId || ''))) return; // the caller's own check refuses it
    const b = await S(schoolId, 'billing/main').get();
    if (b.exists && b.data().status === 'pending') throw new HttpsError('failed-precondition', 'Your school is not active yet. Choose a plan and pay to start adding students, teachers and staff.');
  }
  return { ownerHandle, adminHandle, ownerActions, adminActions, assertActive, options, choose };
}

module.exports = { PLAN_IDS, CYCLES, PROFILE_KEYS, SECTIONS, METHODS, cleanProfile, cleanOffer, priceTable, priceRecord, addressOf, makeActivation };
