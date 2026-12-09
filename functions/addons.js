'use strict';
// Pricing roadmap, Phase 07: add-on services. Extra students and storage are monthly; the rest are billed once.
// Extra storage is written as an ordinary storage add-on, so the existing storage billing and screens handle it.
// serviceAddons and platformConfig/addonPrices have no database rule: only these functions read or write them.
const sb = require('./storagebill');

const PLAN_IDS = ['light', 'starter', 'elite', 'growth'];
// type: monthly | fixed (once, at the price) | from (once, at the price or more) | amount (once, as quoted)
const CATALOG = {
  students: { name: 'Extra 100 students', type: 'monthly', price: 199, students: 100 },
  storage: { name: 'Extra 5 GB storage', type: 'monthly', price: 149, mb: 5120 },
  domain: { name: 'Custom domain setup (domain renewal extra)', type: 'fixed', price: 999 },
  redesign: { name: 'Premium website redesign', type: 'from', price: 4999, beyond: true },
  migration: { name: 'Additional data migration', type: 'from', price: 1999, beyond: true },
  training: { name: 'On-site training session (travel extra)', type: 'from', price: 2999 },
  messaging: { name: 'SMS, OTP and WhatsApp usage', type: 'amount', price: 0 },
  hardware: { name: 'Biometric or GPS hardware', type: 'amount', price: 0 },
};
const INCLUDED_TRAINING = { light: 1, starter: 2, elite: 3, growth: 4 };

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const whole = (v, min, max) => { const n = Number(v); return String(v ?? '').trim() !== '' && Number.isInteger(n) && n >= min && n <= max ? n : null; };
const cleanPrices = (src) => Object.fromEntries(Object.entries(CATALOG).filter(([, a]) => a.type !== 'amount').map(([k, a]) => [k, whole(src && src[k], 1, 1000000) ?? a.price]));
const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

// Whether a school may buy an add-on. Returns '' when it may, otherwise why not.
function blocked(key, billing, project) {
  const b = billing || {};
  if (!PLAN_IDS.includes(b.plan)) return 'Add-ons are for schools on Light, Starter, Elite or Growth.';
  if (['suspended', 'cancelled'].includes(b.status)) return 'This school is ' + b.status + '.';
  if (key === 'students' && !(b.studentLimit > 0)) return 'This school has no student limit to add to.';
  if (key === 'storage' && !(b.storageMb > 0)) return 'This school has no storage limit to add to.';
  if (key === 'training' && project) {
    const left = INCLUDED_TRAINING[project.planId] - project.trainings.length;
    if (left > 0) return left + ' training session' + (left === 1 ? '' : 's') + ' already included in the setup. Use those first.';
  }
  return '';
}
const needsConfirm = (key, project) => CATALOG[key].beyond === true || (key === 'training' && !project);

// Checks what was asked and prices it. Returns { lines, monthly, once } or { error }.
function quote(items, { billing, project, prices }) {
  const lines = []; const seen = new Set();
  if (!Array.isArray(items) || !items.length) return { error: 'Choose at least one add-on.' };
  for (const item of items.slice(0, 20)) {
    const key = str(item && item.key, 20); const a = Object.hasOwn(CATALOG, key) ? CATALOG[key] : null;
    if (!a || seen.has(key)) return { error: 'Unknown or repeated add-on.' };
    seen.add(key);
    const why = blocked(key, billing, project);
    if (why) return { error: a.name + ': ' + why };
    if (needsConfirm(key, project) && item.beyond !== true) return { error: a.name + ': tick that this is outside what the plan already includes.' };
    const price = a.type === 'amount' ? 0 : prices[key];
    const note = str(item.note, 100);
    let qty = 1; let amount = price;
    if (a.type === 'monthly') { qty = whole(item.qty, 1, 20); if (qty === null) return { error: a.name + ': enter a quantity from 1 to 20.' }; amount = price * qty; }
    if (a.type === 'from' || a.type === 'amount') {
      amount = whole(item.amount, Math.max(1, price), 10000000);
      if (amount === null) return { error: a.name + ': enter an amount of Rs ' + Math.max(1, price) + ' or more.' };
    }
    if (a.type === 'amount' && note.length < 3) return { error: a.name + ': say what the charge is for.' };
    lines.push({ key, name: a.name, qty, amount, note, kind: a.type === 'monthly' ? 'monthly' : 'once' });
  }
  const total = (kind) => lines.filter((l) => l.kind === kind).reduce((t, l) => t + l.amount, 0);
  return { lines, monthly: total('monthly'), once: total('once') };
}

// A month of a monthly add-on, in proportion to the days of service.
const monthCharge = (addon, ym) => Math.round(addon.priceInr * sb.activeDays(addon, ym) / sb.daysInMonth(ym));
const invoiceIdOf = (id, ym) => 'INV-' + id + '-' + ym.replace('-', '');
const invoiceOf = (amount, ym, today, note) => ({ period: ym, amount, dueOn: addDays(today, 7), status: 'due', note: note.slice(0, 200) });

function makeAddonApi({ db, requirePlatformAdmin, adminAudit, today, now, newId, HttpsError }) {
  const schoolIdOf = (v) => { const id = str(v, 40); if (!/^[a-z0-9-]{1,40}$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown school.'); return id; };
  const pricesRef = () => db.doc('platformConfig/addonPrices');
  const priceList = async () => { const s = await pricesRef().get(); return cleanPrices(s.exists ? s.data() : null); };
  const active = async (id) => {
    const [service, storage] = await Promise.all(['serviceAddons', 'storageAddons'].map((n) => db.collection('schools/' + id + '/' + n).where('status', '==', 'active').get()));
    return { service: service.docs.map((d) => ({ id: d.id, ...d.data() })), storage: storage.docs.map((d) => ({ id: d.id, ...d.data() })) };
  };
  const context = async (id, read) => {
    const [school, billing, project] = await Promise.all(['schools/' + id, 'schools/' + id + '/billing/main', 'setupProjects/' + id].map((p) => read(db.doc(p))));
    if (!school.exists) throw new HttpsError('not-found', 'Unknown school.');
    return { school: school.data(), billing: billing.exists ? billing.data() : null, project: project.exists ? project.data() : null };
  };

  return {
    async list(request) {
      await requirePlatformAdmin(request);
      const [schools, prices] = await Promise.all([db.collection('schools').limit(500).get(), priceList()]);
      return { schools: schools.docs.map((s) => ({ id: s.id, name: String(s.data().name || s.id) })).sort((a, b) => a.name.localeCompare(b.name)), prices, names: Object.fromEntries(Object.entries(CATALOG).map(([k, a]) => [k, a.name])) };
    },
    async setPrices(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
      const prices = cleanPrices(request.data && request.data.prices);
      await adminAudit(uid, email, 'addon-prices', '', '', prices);
      await pricesRef().set({ ...prices, setAt: now(), setBy: uid });
      return { prices };
    },
    async get(request) {
      await requirePlatformAdmin(request);
      const id = schoolIdOf(request.data && request.data.schoolId);
      const [ctx, prices, on] = await Promise.all([context(id, (r) => r.get()), priceList(), active(id)]);
      return {
        id, name: String(ctx.school.name || id), plan: ctx.billing ? String(ctx.billing.plan || '') : '',
        studentLimit: Number(ctx.billing && ctx.billing.studentLimit) || 0, storageMb: Number(ctx.billing && ctx.billing.storageMb) || 0,
        catalog: Object.entries(CATALOG).map(([key, a]) => ({ key, name: a.name, type: a.type, price: a.type === 'amount' ? 0 : prices[key], why: blocked(key, ctx.billing, ctx.project), confirm: needsConfirm(key, ctx.project) })),
        students: on.service.map((x) => ({ id: x.id, students: x.students, priceInr: x.priceInr, startedOn: x.startedOn })),
        storage: on.storage.map((x) => ({ id: x.id, mb: x.mb, priceInr: x.priceInr, startedOn: x.startedOn })),
      };
    },
    async quote(request) {
      await requirePlatformAdmin(request);
      const id = schoolIdOf(request.data && request.data.schoolId);
      const out = quote(request.data.items, { ...(await context(id, (r) => r.get())), prices: await priceList() });
      if (out.error) throw new HttpsError('failed-precondition', out.error);
      return out;
    },
    // Raises limits and makes one invoice per line. The price is worked out again here.
    async apply(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
      const id = schoolIdOf(request.data && request.data.schoolId);
      const prices = await priceList();
      const day = today(); const ym = day.slice(0, 7); const base = 'schools/' + id;
      const done = await db.runTransaction(async (tx) => {
        const ctx = await context(id, (r) => tx.get(r));
        const out = quote(request.data.items, { ...ctx, prices });
        if (out.error) throw new HttpsError('failed-precondition', out.error);
        const limits = {};
        for (const line of out.lines) {
          const a = CATALOG[line.key];
          if (line.key === 'storage') {
            const addonId = 'ADD-' + newId('S'); const mb = a.mb * line.qty; const addon = { mb, priceInr: line.amount, startedOn: day };
            const before = ctx.billing.storageMb; const after = sb.allowanceAfter(before, mb, 'add').allowance; const inv = sb.addonInvoice(addon, addonId, ym, day);
            limits.storageMb = after;
            tx.set(db.doc(base + '/storageAddons/' + addonId), { ...addon, status: 'active', createdBy: uid });
            tx.set(db.doc(base + '/storageLedger/' + addonId + '-grant'), { kind: 'grant', addonId, mb, priceInr: line.amount, before, after, invoiced: inv ? inv.data.amount : 0, day, atMs: Date.now(), by: uid });
            if (inv) tx.set(db.doc(base + '/invoices/' + inv.id), inv.data);
            continue;
          }
          const addonId = newId('A');
          if (line.key === 'students') {
            const addon = { key: 'students', students: a.students * line.qty, priceInr: line.amount, startedOn: day };
            limits.studentLimit = ctx.billing.studentLimit + addon.students;
            tx.set(db.doc(base + '/serviceAddons/' + addonId), { ...addon, status: 'active', createdBy: uid });
            const amount = monthCharge(addon, ym);
            if (amount > 0) tx.set(db.doc(base + '/invoices/' + invoiceIdOf(addonId, ym)), invoiceOf(amount, ym, day, 'Add-on: ' + addon.students + ' extra students for ' + ym));
            continue;
          }
          tx.set(db.doc(base + '/invoices/' + invoiceIdOf(addonId, ym)), invoiceOf(line.amount, ym, day, 'Add-on: ' + line.name + (line.note ? '. ' + line.note : '')));
        }
        if (Object.keys(limits).length) tx.update(db.doc(base + '/billing/main'), limits);
        return out;
      });
      await adminAudit(uid, email, 'addon-apply', id, '', { lines: done.lines.map((l) => ({ key: l.key, qty: l.qty, amount: l.amount })) });
      return done;
    },
    // Ends an extra-students add-on. (Extra storage is ended on Storage tools.)
    async end(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
      const data = request.data || {};
      const id = schoolIdOf(data.schoolId); const addonId = str(data.addonId, 30);
      if (!/^A-[A-Za-z0-9-]{1,28}$/.test(addonId)) throw new HttpsError('invalid-argument', 'Unknown add-on.');
      const day = today(); const ym = day.slice(0, 7); const base = 'schools/' + id;
      const result = await db.runTransaction(async (tx) => {
        const [addonSnap, bill, usage, inv] = await Promise.all([base + '/serviceAddons/' + addonId, base + '/billing/main', base + '/usage/main', base + '/invoices/' + invoiceIdOf(addonId, ym)].map((p) => tx.get(db.doc(p))));
        if (!addonSnap.exists || addonSnap.data().status !== 'active') throw new HttpsError('failed-precondition', 'This add-on has already ended.');
        const addon = { ...addonSnap.data(), endedOn: day };
        const limit = bill.exists ? Number(bill.data().studentLimit) || 0 : 0;
        const next = limit > 0 ? Math.max(1, limit - addon.students) : 0;
        const used = usage.exists ? Number(usage.data().students) || 0 : 0;
        if (next > 0 && used > next && data.confirmBelowUse !== true) throw new HttpsError('failed-precondition', 'The school has ' + used + ' students, more than the ' + next + ' it would be allowed. Confirm to end it anyway.');
        const owed = monthCharge(addon, ym);
        let creditInr = 0;
        if (inv.exists && inv.data().status === 'paid') creditInr = Math.max(0, inv.data().amount - owed);
        else if (inv.exists && inv.data().amount > owed) tx.update(inv.ref, { amount: owed });
        if (next > 0) tx.update(bill.ref, { studentLimit: next });
        tx.update(addonSnap.ref, { status: 'ended', endedOn: day, ...(creditInr ? { creditInr } : {}) });
        return { newLimit: next, creditInr };
      });
      await adminAudit(uid, email, 'addon-end', id, '', { addonId, ...result });
      return result;
    },
    // After a plan change: the new plan's limits plus what the school still pays for.
    async reapply(schoolId, planFields) {
      const on = await active(schoolId);
      const students = on.service.reduce((t, x) => t + (x.students || 0), 0); const mb = on.storage.reduce((t, x) => t + (x.mb || 0), 0);
      const limits = {};
      if (students && planFields.studentLimit > 0) limits.studentLimit = planFields.studentLimit + students;
      if (mb && planFields.storageMb > 0) limits.storageMb = planFields.storageMb + mb;
      if (Object.keys(limits).length) await db.doc('schools/' + schoolId + '/billing/main').update(limits);
      return limits;
    },
    // Monthly job. A month already billed is skipped.
    async billMonth() {
      const day = today(); const ym = day.slice(0, 7); let created = 0;
      const schools = await db.collection('schools').select().get();
      for (const school of schools.docs) {
        const snap = await db.collection('schools/' + school.id + '/serviceAddons').where('status', '==', 'active').get();
        for (const doc of snap.docs) {
          const amount = monthCharge(doc.data(), ym);
          if (!(amount > 0)) continue;
          try { await db.doc('schools/' + school.id + '/invoices/' + invoiceIdOf(doc.id, ym)).create(invoiceOf(amount, ym, day, 'Add-on: ' + doc.data().students + ' extra students for ' + ym)); created += 1; } catch (e) { if (!(e && (e.code === 6 || /already exists/i.test(String(e.message))))) throw e; }
        }
      }
      return { month: ym, created };
    },
  };
}

module.exports = { CATALOG, cleanPrices, blocked, quote, makeAddonApi };
