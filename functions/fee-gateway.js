'use strict';
// Feature 097 part 2: each school / coaching centre / tuition teacher collects student fees through its OWN Razorpay account.
// The money goes straight from the parent to that account; AZIZ never holds it. AZIZ only records the payment and makes the
// receipt or fee slip. The account's Key Secret is stored encrypted (AES-256-GCM, key in Secret Manager) in payGateways/<tenant>,
// a server-only collection; it is never sent back to any browser. Schools: the parent pays from the parent portal. Coaching and
// tuition (no parent login): the owner shares a private payment link. A payment counts only after the server checks Razorpay's
// signature and asks Razorpay that the payment is captured for that exact order and amount. Every payment counts once.
const crypto = require('crypto');
const { tierOf, opens } = require('./school-people'); // Batch 63: online fee payment for schools is a Growth and Elite feature
const PLAN_LOCK_TEXT = 'Online fee payment is on the Growth and Elite plans. Upgrade the plan to switch it on.';
// Batch 63: the parent picks how many months to pay (1, 2, 3 ...). The amount is the balance of every open bill due up to that month,
// oldest first, which is exactly how a payment is shared out over the bills. Months come from the server, never from the browser.
function throughMonthAmount(months, throughMonth) {
  const i = (months || []).findIndex((m) => m.month === String(throughMonth || ''));
  if (i < 0) return { error: 'Choose the months to pay for.' };
  return { amount: months[i].cumulativeInr, count: i + 1, label: months[i].label };
}

const KEY_ID = /^rzp_(test|live)_[A-Za-z0-9]{8,32}$/;
const ORDER_ID = /^order_[A-Za-z0-9]{6,40}$/;
const PAYMENT_ID = /^pay_[A-Za-z0-9]{6,40}$/;
const TOKEN = /^[A-Za-z0-9_-]{24,40}$/;
const LINK_DAYS = 30;
const OPEN_DAYS = 3;
const MAX_PAISE = 1000000000; // Rs 1 crore

// ---- Pure helpers ----
function encrypt(masterHex, plain) {
  const key = Buffer.from(String(masterHex || ''), 'hex'); if (key.length !== 32) throw new Error('master key');
  const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
}
function decrypt(masterHex, box) {
  const key = Buffer.from(String(masterHex || ''), 'hex'); if (key.length !== 32 || !box) throw new Error('master key');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64')); d.setAuthTag(Buffer.from(box.tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(box.data, 'base64')), d.final()]).toString('utf8');
}
function signatureOk(orderId, paymentId, signature, secret) {
  if (!secret || !ORDER_ID.test(String(orderId)) || !PAYMENT_ID.test(String(paymentId)) || !/^[0-9a-f]{64}$/i.test(String(signature))) return false;
  const want = crypto.createHmac('sha256', secret).update(orderId + '|' + paymentId).digest(); const got = Buffer.from(String(signature), 'hex');
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
// School fee balance per year, exactly as the parent portal shows it: the class's fee heads for each placement, plus transport and
// minus concessions on the latest year only, minus the year's payments that were not voided. Whole rupees.
function schoolBalances({ placements, structures, payments, concessions, transportFee }) {
  const years = [...placements].sort((a, b) => String(b.yearId).localeCompare(String(a.yearId)));
  const concessionTotal = (concessions || []).reduce((s, c) => s + (Number(c.amount) || 0), 0);
  return years.map((p, i) => {
    const heads = (structures || []).filter((s) => s.yearId === p.yearId && s.classId === p.classId);
    const gross = heads.reduce((s, h) => s + (Number(h.amount) || 0), 0) + (i === 0 ? Math.max(0, Number(transportFee) || 0) : 0);
    const concession = i === 0 ? Math.min(concessionTotal, gross) : 0;
    const due = gross - concession;
    const paid = (payments || []).filter((x) => x.yearId === p.yearId && x.voided !== true).reduce((s, x) => s + (Number(x.amount) || 0), 0);
    return { yearId: p.yearId, due, paid, balance: Math.max(0, due - paid) };
  });
}
// How much to collect: the full amount owed, or (when the owner allows part payments) the amount asked, at least Rs 1.
function amountToPay(owed, asked, allowPartial) {
  if (!(owed > 0)) return { error: 'Nothing is due.' };
  if (!allowPartial || asked === undefined || asked === null || asked === '') return { amount: owed };
  const n = Number(asked);
  if (!Number.isFinite(n) || n < 1) return { error: 'Enter at least Rs 1.' };
  return { amount: Math.min(owed, n) };
}
const tenantKey = (kind, id) => (kind === 'school' ? 'S_' : 'I_') + id;
const receiptFor = (paymentId) => 'ON-' + String(paymentId).replace(/^pay_/, '').slice(0, 20);
function paymentMatches(payment, orderId, paise) {
  return !!payment && payment.status === 'captured' && payment.order_id === orderId && Number(payment.amount) === paise && String(payment.currency || 'INR').toUpperCase() === 'INR';
}

// ---- Server API ----
// What Razorpay charged and how the payer paid, kept on the school's payment record (gateway charges and taxes, card tracking).
function gatewayFields(pay) {
  if (!pay || typeof pay !== 'object') return {};
  const out = {}; const fee = Number(pay.fee); const tax = Number(pay.tax);
  if (Number.isInteger(fee) && fee >= 0) out.gatewayFeePaise = fee; if (Number.isInteger(tax) && tax >= 0) out.gatewayTaxPaise = tax;
  if (typeof pay.method === 'string') out.gatewayMethod = pay.method.slice(0, 20);
  if (pay.card && typeof pay.card === 'object') { if (/^\d{4}$/.test(String(pay.card.last4 || ''))) out.cardLast4 = String(pay.card.last4); if (pay.card.network) out.cardNetwork = String(pay.card.network).slice(0, 20); if (pay.card.type) out.cardType = String(pay.card.type).slice(0, 10); }
  if (typeof pay.bank === 'string') out.gatewayBank = pay.bank.slice(0, 20);
  return out;
}
// The guardian's mobile for the Razorpay window: 10 digits (Indian numbers), or empty so the parent types it.
function phoneOf(v) { const d = String(v || '').replace(/\D/g, ''); const ten = d.length === 12 && d.startsWith('91') ? d.slice(2) : d.length === 11 && d.startsWith('0') ? d.slice(1) : d; return /^[6-9]\d{9}$/.test(ten) ? ten : ''; }
function makeFeeGateway(deps) {
  const { db, Timestamp, HttpsError, logger, masterKey, fetchFn, today, requireSchoolOwner, requireInstOwner, postInstitutionPayment, newId } = deps;
  const gw = (key) => db.doc('payGateways/' + key);
  const orders = () => db.collection('feeOrders');
  const fail = (code, msg) => new HttpsError(code, msg);

  async function rzp(cred, method, path, body) {
    const auth = 'Basic ' + Buffer.from(cred.keyId + ':' + cred.secret).toString('base64');
    const res = await fetchFn('https://api.razorpay.com/v1' + path, { method, headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text(); let json = {}; try { json = JSON.parse(text); } catch { json = {}; }
    if (!res.ok) { const e = fail(res.status === 401 ? 'permission-denied' : 'failed-precondition', res.status === 401 ? 'Razorpay refused the keys. Check the Key ID and Key Secret.' : 'Razorpay said: ' + String((json.error && json.error.description) || 'try again later').slice(0, 160)); e.status = res.status; throw e; }
    return json;
  }
  async function credOf(key, mustBeOn = true) {
    const g = await gw(key).get();
    if (!g.exists) throw fail('failed-precondition', 'Online payment is not set up here yet.');
    const v = g.data(); if (mustBeOn && v.enabled !== true) throw fail('failed-precondition', 'Online payment is switched off here.');
    let secret; try { secret = decrypt(masterKey(), v.secret); } catch { throw fail('internal', 'The payment keys could not be read. The owner should save them again.'); }
    return { keyId: v.keyId, secret, allowPartial: v.allowPartial === true, enabled: v.enabled === true };
  }
  const view = (v) => (v ? { connected: true, keyId: v.keyId, mode: String(v.keyId).startsWith('rzp_live_') ? 'live' : 'test', enabled: v.enabled === true, allowPartial: v.allowPartial === true,
    connectedOn: v.connectedOn || '', by: v.byEmail || '' } : { connected: false });
  // Plan check for schools (trial, pending and older plans without a base plan count as open, the same as the other locks).
  // Access Control Phase 03 (ACC016): the shared plan reader (plan-gate.js), so online payment opens on exactly the plans the screen shows.
  async function schoolPlanOk(schoolId) {
    const pg = require('./plan-gate');
    return pg.opens((await pg.resolveSchoolPlan(db, schoolId)).gate, 'elite');
  }
  async function ownerKey(request) {
    const d = request.data || {};
    if (typeof d.schoolId === 'string' && d.schoolId) { const id = await requireSchoolOwner(request); return { key: tenantKey('school', id), kind: 'school', id }; }
    const ctx = await requireInstOwner(request, d); return { key: tenantKey('inst', ctx.tenantId), kind: 'inst', id: ctx.tenantId, ctx };
  }
  async function auditOf(kind, id, uid, action, detail) {
    const text = JSON.stringify(detail || {}).slice(0, 300);
    try {
      if (kind === 'school') await db.collection('schools/' + id + '/auditLog').add({ actor: uid, action: 'save', target: 'onlinePayment', docId: action, at: new Date().toISOString(), detail: text });
      else await db.collection('institutions/' + id + '/audit').add({ actor: uid, action, detail: text, at: Timestamp.now() });
    }
    catch (error) { logger.warn('Gateway audit not written', { id }); }
  }

  // Records a school payment. The receipt number comes from the Razorpay payment id, so the same payment can never be saved twice.
  async function applySchool(order, paymentId, pay) {
    const receiptNo = receiptFor(paymentId);
    const ref = db.doc('schools/' + order.schoolId + '/payments/' + receiptNo);
    const done = await db.runTransaction(async (tx) => {
      const [o, p] = await Promise.all([tx.get(orders().doc(order.orderId)), tx.get(ref)]);
      if (p.exists || (o.exists && o.data().status === 'paid')) return false;
      tx.create(ref, { studentId: order.studentId, yearId: order.yearId, amount: order.amountPaise / 100, date: today(), method: 'online', receiptNo, receivedBy: 'online',
        gatewayPaymentId: paymentId, gatewayOrderId: order.orderId, ...gatewayFields(pay) });
      tx.update(orders().doc(order.orderId), { status: 'paid', paymentId, receiptNo, paidAt: Timestamp.now() });
      return true;
    });
    if (done) await auditOf('school', order.schoolId, 'online', 'fee-paid-online', { studentId: order.studentId, receiptNo, amount: order.amountPaise / 100, paymentId });
    return { receiptNo };
  }
  async function applyInst(order, paymentId) {
    const r = await postInstitutionPayment({ tenantId: order.tenantId, studentId: order.studentId, amountPaise: order.amountPaise, razorpayPaymentId: paymentId, orderId: order.orderId });
    await orders().doc(order.orderId).update({ status: 'paid', paymentId, receiptNo: r.receiptNo || '', verifyToken: r.verifyToken || '', paidAt: Timestamp.now() });
    return r;
  }
  async function verifyAndApply(order, paymentId, cred) {
    let pay = await rzp(cred, 'GET', '/payments/' + encodeURIComponent(paymentId));
    if (pay && pay.status === 'authorized' && pay.order_id === order.orderId) pay = await rzp(cred, 'POST', '/payments/' + encodeURIComponent(paymentId) + '/capture', { amount: pay.amount, currency: 'INR' });
    if (!paymentMatches(pay, order.orderId, order.amountPaise)) return null;
    return order.kind === 'school' ? applySchool(order, paymentId, pay) : applyInst(order, paymentId);
  }
  async function makeOrder(cred, rec) {
    const o = await rzp(cred, 'POST', '/orders', { amount: rec.amountPaise, currency: 'INR', receipt: (rec.tenant + '|' + rec.studentId).slice(0, 40), payment_capture: 1,
      notes: { kind: 'aziz-fee', tenant: rec.tenant, studentId: rec.studentId } });
    if (!o || !ORDER_ID.test(String(o.id))) throw fail('unavailable', 'Razorpay did not answer. Try again in a minute.');
    // LC-021: an institution fee order is on the institution's own merchant account, never AZIZ's.
    await orders().doc(o.id).set({ ...rec, orderId: o.id, merchantScope: 'institution', mode: /^rzp_live_/.test(String(cred && cred.keyId || '')) ? 'live' : 'test', workspaceId: String(rec.tenant || ''), notesKind: 'aziz-fee', status: 'created', createdAt: Timestamp.now() });
    return o.id;
  }
  async function confirmWith(orderId, paymentId, signature, cred, check) {
    if (!signatureOk(orderId, paymentId, signature, cred.secret)) throw fail('permission-denied', 'The payment could not be confirmed. If money was taken, it will be recorded within 30 minutes.');
    const o = await orders().doc(orderId).get();
    if (!o.exists || !check(o.data())) throw fail('not-found', 'Unknown payment.');
    if (o.data().status === 'paid') return { receiptNo: o.data().receiptNo || '', verifyToken: o.data().verifyToken || '' };
    const r = await verifyAndApply(o.data(), paymentId, cred);
    if (!r) throw fail('failed-precondition', 'Razorpay has not confirmed this payment yet. It will be recorded within 30 minutes if it goes through.');
    return r;
  }

  // School balance for one student, worked out on the server from the school's own records.
  async function schoolOwed(schoolId, studentId) {
    if (deps.ledgerOwed) { const fromLedger = await deps.ledgerOwed(schoolId, studentId); if (fromLedger) return fromLedger; } // Financial Centre bills, when the school switched them on
    const base = 'schools/' + schoolId + '/';
    const [placements, structures, payments, concessions, rider] = await Promise.all([
      db.collection(base + 'enrollments').where('studentId', '==', studentId).get(), db.collection(base + 'feeStructures').get(),
      db.collection(base + 'payments').where('studentId', '==', studentId).get(), db.collection(base + 'concessions').where('studentId', '==', studentId).get(),
      db.doc(base + 'transportRiders/' + studentId).get()]);
    let transportFee = 0;
    if (rider.exists && rider.data().months) { const route = await db.doc(base + 'routes/' + rider.data().routeId).get(); transportFee = (route.exists ? Number(route.data().monthlyFee) || 0 : 0) * Number(rider.data().months); }
    return schoolBalances({ placements: placements.docs.map((d) => d.data()), structures: structures.docs.map((d) => d.data()), payments: payments.docs.map((d) => d.data()),
      concessions: concessions.docs.map((d) => d.data()), transportFee });
  }
  // A parent or student account linked to this student, on a plan with family access.
  async function familyOf(request, screenCheck = true) {
    if (!request.auth) throw fail('unauthenticated', 'Sign in first.');
    const d = request.data || {}; const schoolId = String(d.schoolId || ''); const studentId = String(d.studentId || '');
    if (!/^[A-Za-z0-9_-]{1,60}$/.test(schoolId) || !/^[a-z0-9-]{1,20}$/.test(studentId)) throw fail('invalid-argument', 'Unknown student.');
    const [f, bill] = await Promise.all([db.doc('schools/' + schoolId + '/familyAccess/' + request.auth.uid).get(), db.doc('schools/' + schoolId + '/billing/main').get()]);
    const fa = f.exists ? f.data() : null;
    if (!fa || fa.active !== true || (fa.studentId !== studentId && !(fa.extraStudentIds || []).includes(studentId))) throw fail('permission-denied', 'This student is not linked to your account.');
    if (bill.exists && !(await require('./plan-gate').familyAllowed(db, schoolId))) throw fail('permission-denied', 'The parent portal is not part of this school\'s plan.'); // Access Control Phase 05: Light, or a custom plan based on Light
    // Access Control Mark 03 (ACC062/ACC064): the owner can switch Fees off for parents (Role permissions → Parent); paying follows it.
    if (screenCheck && !(await require('./role-policy').familyScreenOn(db, schoolId, fa.relation, 'portal-fees'))) throw fail('permission-denied', 'The school has switched fees off in your portal.');
    return { schoolId, studentId };
  }
  // An institution payment link: valid, not expired, still switched on.
  async function linkOf(token) {
    if (!TOKEN.test(String(token || ''))) throw fail('not-found', 'This payment link is not valid.');
    const l = await db.doc('payLinks/' + token).get();
    if (!l.exists || l.data().active !== true) throw fail('not-found', 'This payment link is not valid. Ask the centre for a new one.');
    if (l.data().expiresMs < Date.now()) throw fail('failed-precondition', 'This payment link has expired. Ask the centre for a new one.');
    return l.data();
  }
  async function instOwed(tenantId, studentId) {
    const s = await db.collection('institutions/' + tenantId + '/feeCharges').where('studentId', '==', studentId).limit(300).get();
    return s.docs.reduce((t, d) => t + Math.max(0, Number(d.data().balancePaise) || 0), 0);
  }

  // For the Financial Centre: Razorpay calls with one school's own keys (refunds, sync, settlements, health). Never returns the secret.
  async function forSchool(schoolId) {
    const key = tenantKey('school', schoolId); const cred = await credOf(key, false);
    return { key, keyId: cred.keyId, mode: String(cred.keyId).startsWith('rzp_live_') ? 'live' : 'test', enabled: cred.enabled, call: (method, path, body) => rzp(cred, method, path, body) };
  }
  // Records a captured payment that the browser never confirmed (found by the sync). Same checks as the confirm step.
  async function applyFromSync(orderId, paymentId, schoolId) {
    const o = await orders().doc(orderId).get(); if (!o.exists || o.data().kind !== 'school' || o.data().schoolId !== schoolId || o.data().status === 'paid') return null;
    const cred = await credOf(tenantKey('school', schoolId), false); return verifyAndApply(o.data(), paymentId, cred);
  }
  return {
    familyOf, forSchool, applyFromSync, orders,
    // ---- Owner settings ----
    async get(request) { const t = await ownerKey(request); const g = await gw(t.key).get(); const planOk = t.kind === 'school' ? await schoolPlanOk(t.id) : true; return { ...view(g.exists ? g.data() : null), planOk, ...(planOk ? {} : { planText: PLAN_LOCK_TEXT }) }; },
    async save(request) {
      const t = await ownerKey(request); const d = request.data || {};
      if (t.kind === 'school' && d.enabled !== false && !(await schoolPlanOk(t.id))) throw fail('permission-denied', PLAN_LOCK_TEXT);
      const ref = gw(t.key); const old = await ref.get();
      const keyId = String(d.keyId || (old.exists ? old.data().keyId : '')).trim();
      if (!KEY_ID.test(keyId)) throw fail('invalid-argument', 'The Key ID starts with rzp_test_ or rzp_live_. Copy it from Razorpay > Account & Settings > API keys.');
      let secretBox = old.exists ? old.data().secret : null;
      const newSecret = typeof d.keySecret === 'string' ? d.keySecret.trim() : '';
      if (newSecret || !old.exists || old.data().keyId !== keyId) {
        if (!/^[A-Za-z0-9]{10,64}$/.test(newSecret)) throw fail('invalid-argument', 'Paste the Key Secret from Razorpay (letters and numbers).');
        await rzp({ keyId, secret: newSecret }, 'GET', '/payments?count=1'); // proves the keys work before anything is saved
        secretBox = encrypt(masterKey(), newSecret);
      }
      const rec = { keyId, secret: secretBox, enabled: d.enabled !== false, allowPartial: d.allowPartial === true, connectedOn: old.exists && old.data().keyId === keyId ? old.data().connectedOn : today(),
        byUid: request.auth.uid, byEmail: String(request.auth.token && request.auth.token.email || ''), updatedAt: Timestamp.now() };
      await ref.set(rec);
      await auditOf(t.kind, t.id, request.auth.uid, 'pay-gateway-saved', { keyId, mode: keyId.startsWith('rzp_live_') ? 'live' : 'test', enabled: rec.enabled, allowPartial: rec.allowPartial, newSecret: !!newSecret });
      return view(rec);
    },
    async remove(request) {
      const t = await ownerKey(request); await gw(t.key).delete();
      await auditOf(t.kind, t.id, request.auth.uid, 'pay-gateway-removed', {}); return { connected: false };
    },
    // Last N days: every online fee payment Razorpay holds for this account, and whether AZIZ recorded it.
    async report(request) {
      const t = await ownerKey(request); const cred = await credOf(t.key, false);
      const days = Math.min(90, Math.max(1, Math.floor(Number((request.data || {}).days)) || 30)); const to = Math.floor(Date.now() / 1000); const from = to - days * 86400;
      const list = await rzp(cred, 'GET', '/payments?count=100&from=' + from + '&to=' + to);
      const mine = ((list && list.items) || []).filter((p) => p.notes && p.notes.kind === 'aziz-fee' && p.notes.tenant === t.key);
      const recorded = await orders().where('tenant', '==', t.key).where('status', '==', 'paid').limit(500).get();
      const byPay = new Map(recorded.docs.map((d) => [d.data().paymentId, d.data()]));
      const rows = mine.map((p) => { const r = byPay.get(p.id); return { paymentId: p.id, amountInr: Number(p.amount) / 100, status: p.status, method: p.method || '', at: Number(p.created_at) * 1000, studentId: p.notes.studentId || '',
        receiptNo: r ? r.receiptNo || '' : '', recorded: !!r, refundedInr: Number(p.amount_refunded || 0) / 100 }; });
      const problems = rows.filter((r) => (r.status === 'captured' && !r.recorded) || r.refundedInr > 0).length;
      return { days, rows, total: rows.filter((r) => r.status === 'captured').reduce((s, r) => s + r.amountInr, 0), problems, limited: ((list && list.items) || []).length >= 100 };
    },

    // ---- School parent portal ----
    async schoolInfo(request) {
      const f = await familyOf(request); const g = await gw(tenantKey('school', f.schoolId)).get();
      if (!(await schoolPlanOk(f.schoolId))) return { online: false, planLocked: true, years: [] };
      const on = g.exists && g.data().enabled === true;
      const years = on ? await schoolOwed(f.schoolId, f.studentId) : [];
      if (on && deps.monthsOwed) for (const y of years) { if (y.balance > 0) { const m = await deps.monthsOwed(f.schoolId, f.studentId, y.yearId); if (m && m.length) y.months = m; } }
      return { online: on, allowPartial: on && g.data().allowPartial === true, years };
    },
    async schoolBegin(request) {
      const f = await familyOf(request); if (!(await schoolPlanOk(f.schoolId))) throw fail('permission-denied', PLAN_LOCK_TEXT);
      const cred = await credOf(tenantKey('school', f.schoolId)); const d = request.data || {};
      const row = (await schoolOwed(f.schoolId, f.studentId)).find((y) => y.yearId === String(d.yearId || ''));
      if (!row) throw fail('invalid-argument', 'Choose the year to pay for.');
      let a; let what = '';
      if (d.throughMonth && deps.monthsOwed) { // Batch 63: pay 1, 2, 3 ... months
        const m = throughMonthAmount(await deps.monthsOwed(f.schoolId, f.studentId, row.yearId), d.throughMonth); if (m.error) throw fail('invalid-argument', m.error);
        a = { amount: Math.min(row.balance, m.amount) }; what = ' (' + m.count + ' month' + (m.count === 1 ? '' : 's') + ', up to ' + m.label + ')';
      } else a = amountToPay(row.balance, d.amount, cred.allowPartial);
      if (a.error) throw fail('failed-precondition', a.error);
      const amountPaise = Math.round(a.amount) * 100; if (amountPaise > MAX_PAISE) throw fail('failed-precondition', 'This amount is too large to pay online.');
      const orderId = await makeOrder(cred, { kind: 'school', tenant: tenantKey('school', f.schoolId), schoolId: f.schoolId, studentId: f.studentId, yearId: row.yearId, amountPaise, by: request.auth.uid });
      const [s, stu] = await Promise.all([db.doc('schools/' + f.schoolId).get(), db.doc('schools/' + f.schoolId + '/students/' + f.studentId).get()]);
      return { keyId: cred.keyId, orderId, amountInr: amountPaise / 100, name: String((s.exists && s.data().name) || 'School'), description: ('School fees ' + row.yearId + what).slice(0, 250), email: String(request.auth.token && request.auth.token.email || ''),
        contact: phoneOf(stu.exists ? stu.data().guardianPhone : '') };
    },
    async schoolConfirm(request) {
      const f = await familyOf(request, false); /* Mark 03: a payment already made is always confirmed and recorded, even if Fees was switched off meanwhile */ const cred = await credOf(tenantKey('school', f.schoolId), false); const d = request.data || {};
      return confirmWith(d.orderId, d.paymentId, d.signature, cred, (o) => o.kind === 'school' && o.schoolId === f.schoolId && o.studentId === f.studentId);
    },

    // ---- Coaching / tuition payment links ----
    async linkCreate(request) {
      const t = await ownerKey(request); if (t.kind !== 'inst') throw fail('invalid-argument', 'Payment links are for coaching centres and tuition.');
      const studentId = String((request.data || {}).studentId || '');
      if (!/^ST-[A-Z0-9]{6,20}$/.test(studentId)) throw fail('invalid-argument', 'Choose a student.');
      const [stu, g] = await Promise.all([t.ctx.doc('students/' + studentId).get(), gw(t.key).get()]);
      if (!stu.exists) throw fail('not-found', 'Unknown student.');
      if (!g.exists || g.data().enabled !== true) throw fail('failed-precondition', 'Connect your Razorpay account and switch online payment on first.');
      const token = crypto.randomBytes(24).toString('base64url');
      await db.doc('payLinks/' + token).set({ tenantId: t.id, studentId, active: true, createdAt: Timestamp.now(), expiresMs: Date.now() + LINK_DAYS * 86400000, by: request.auth.uid });
      const owed = await instOwed(t.id, studentId);
      return { token, days: LINK_DAYS, dueInr: owed / 100, studentName: String(stu.data().name || ''), guardianMobile: String(stu.data().guardianMobile || '') };
    },
    async linkInfo(request) {
      const l = await linkOf((request.data || {}).token);
      const [inst, stu, g] = await Promise.all([db.doc('institutions/' + l.tenantId).get(), db.doc('institutions/' + l.tenantId + '/students/' + l.studentId).get(), gw(tenantKey('inst', l.tenantId)).get()]);
      const on = g.exists && g.data().enabled === true && inst.exists && inst.data().status === 'active';
      const name = String((stu.exists && stu.data().name) || ''); // first name and initial only: the link may be forwarded
      const parts = name.split(/\s+/).filter(Boolean);
      return { online: on, allowPartial: on && g.data().allowPartial === true, centre: String((inst.exists && (inst.data().name || (inst.data().profile || {}).centreName)) || 'Your centre'),
        student: parts.length ? parts[0] + (parts[1] ? ' ' + parts[1][0] + '.' : '') : 'Student', dueInr: on ? (await instOwed(l.tenantId, l.studentId)) / 100 : 0, expiresOn: new Date(l.expiresMs + 330 * 60000).toISOString().slice(0, 10) };
    },
    async linkBegin(request) {
      const d = request.data || {}; const l = await linkOf(d.token); const key = tenantKey('inst', l.tenantId); const cred = await credOf(key);
      const owedPaise = await instOwed(l.tenantId, l.studentId);
      const a = amountToPay(owedPaise / 100, d.amount, cred.allowPartial); if (a.error) throw fail('failed-precondition', a.error);
      const amountPaise = Math.min(owedPaise, Math.round(a.amount * 100)); if (amountPaise > MAX_PAISE) throw fail('failed-precondition', 'This amount is too large to pay online.');
      const orderId = await makeOrder(cred, { kind: 'inst', tenant: key, tenantId: l.tenantId, studentId: l.studentId, amountPaise, token: d.token, by: 'link' });
      const inst = await db.doc('institutions/' + l.tenantId).get();
      return { keyId: cred.keyId, orderId, amountInr: amountPaise / 100, name: String((inst.exists && inst.data().name) || 'Fees'), description: 'Fee payment' };
    },
    async linkConfirm(request) {
      const d = request.data || {}; const l = await linkOf(d.token); const cred = await credOf(tenantKey('inst', l.tenantId), false);
      const r = await confirmWith(d.orderId, d.paymentId, d.signature, cred, (o) => o.kind === 'inst' && o.tenantId === l.tenantId && o.studentId === l.studentId);
      return { receiptNo: r.receiptNo || '', verifyToken: r.verifyToken || '' };
    },

    // Every 30 minutes: open orders are checked with Razorpay (in case the page was closed after paying). Old ones are given up.
    async sweep(nowMs) {
      const open = await orders().where('status', '==', 'created').limit(200).get(); let paid = 0; let expired = 0; const creds = new Map();
      for (const doc of open.docs) {
        const o = doc.data();
        try {
          if (!creds.has(o.tenant)) creds.set(o.tenant, await credOf(o.tenant, false).catch(() => null));
          const cred = creds.get(o.tenant);
          if (cred) {
            const list = await rzp(cred, 'GET', '/orders/' + encodeURIComponent(o.orderId) + '/payments');
            const hit = ((list && list.items) || []).find((p) => p.status === 'captured' || p.status === 'authorized');
            if (hit && (await verifyAndApply(o, hit.id, cred))) { paid += 1; continue; }
          }
          const age = nowMs - (o.createdAt && o.createdAt.toMillis ? o.createdAt.toMillis() : nowMs);
          if (age > OPEN_DAYS * 86400000) { await doc.ref.update({ status: 'expired' }); expired += 1; }
        } catch (error) { logger.warn('Fee order check failed', { orderId: o.orderId }); }
      }
      return { checked: open.size, paid, expired };
    },
  };
}

module.exports = { phoneOf, gatewayFields, encrypt, decrypt, signatureOk, schoolBalances, amountToPay, throughMonthAmount, PLAN_LOCK_TEXT, tenantKey, receiptFor, paymentMatches, makeFeeGateway, KEY_ID, LINK_DAYS };
