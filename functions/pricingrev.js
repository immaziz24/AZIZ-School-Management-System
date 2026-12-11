'use strict';
// Pricing roadmap, Phase 09: revenue report built from the invoices. Read only.
// Projections (MRR, ARR, pipeline, scenarios) are kept apart from money collected.

const { movement } = require('./revenue-movement'); // phase07-movement
const PLAN_IDS = ['light', 'starter', 'elite', 'growth'];
const CYCLES = [1, 3, 6, 12];
const SOURCE = { light: { monthly: 999, yearly: 9999, setup: 3999, schools: 20 }, starter: { monthly: 1999, yearly: 19999, setup: 8999, schools: 30 }, elite: { monthly: 2499, yearly: 24999, setup: 19999, schools: 40 }, growth: { monthly: 3999, yearly: 39999, setup: 49999, schools: 10 } };

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v));
const received = (i) => (i.amountPaid !== undefined && i.amountPaid !== null && i.amountPaid !== '' && Number.isFinite(Number(i.amountPaid)) ? Math.max(0, Number(i.amountPaid)) : i.status === 'paid' ? Math.max(0, n(i.amount)) : 0);
const category = (i) => (i.kind === 'setup' ? 'setup' : i.kind === 'storage' || /^INV-(A|ADD)-/.test(i.id || '') ? 'addon' : 'subscription');

// The proposal's 100-school examples. Fixed figures, not your live schools.
function scenarios() {
  const sum = (key) => Object.values(SOURCE).reduce((t, p) => t + p[key] * p.schools, 0);
  const setup = sum('setup'); const monthly = sum('monthly'); const prepaid = sum('yearly');
  return { monthly: { perMonth: monthly, annual: monthly * 12, setup, firstYear: monthly * 12 + setup }, prepaid: { annual: prepaid, setup, firstYear: prepaid + setup } };
}

function cycleOf(billing, price) {
  const months = CYCLES.includes(Number(billing.cycleMonths)) ? Number(billing.cycleMonths) : 1;
  const agreed = price && price.planId === billing.plan && price.cycleMonths === months && price.monthlyPrice === Math.round(n(billing.monthlyPrice)) && price.amount > 0;
  return { months, amount: agreed ? price.amount : Math.round(n(billing.monthlyPrice)) * months };
}

// schools: [{ id, name, archived, billing, price, invoices: [{ id, ... }], addons: [monthly rupees], setupFee: { amount, on } }]
function report({ schools, notes = [], from, to, today }) {
  const plans = {}; const status = {}; const rows = [];
  const collected = { subscription: 0, setup: 0, addon: 0 }; let refunds = 0; let undated = 0; let setupRecorded = 0;
  let taxPaid = 0; // phase08-gst
  let mrr = 0; let addonMrr = 0; let savings = 0; let outstanding = 0; let overdue = 0;
  const pipeline = [{ label: 'Renewal date passed', max: -1 }, { label: 'Next 30 days', max: 30 }, { label: '31 to 60 days', max: 60 }, { label: '61 to 90 days', max: 90 }].map((b) => ({ ...b, count: 0, amount: 0 }));
  for (const s of schools) {
    const b = s.billing;
    if (s.setupFee && s.setupFee.on >= from && s.setupFee.on <= to) setupRecorded += n(s.setupFee.amount);
    if (b && !s.archived) {
      const kind = b.plan === 'trial' || b.status === 'trial' ? 'trial' : String(b.status || 'unknown');
      status[kind] = (status[kind] || 0) + 1;
      if (b.status === 'active' && b.plan !== 'trial' && n(b.monthlyPrice) > 0) {
        const c = cycleOf(b, s.price); const extra = (s.addons || []).reduce((t, v) => t + n(v), 0);
        const row = (plans[b.plan] ||= { plan: b.plan, 1: 0, 3: 0, 6: 0, 12: 0, total: 0 });
        row[c.months] += 1; row.total += 1;
        mrr += c.amount / c.months + extra; addonMrr += extra;
        savings += Math.max(0, n(b.monthlyPrice) - c.amount / c.months);
        if (isDay(b.renewsOn)) {
          const left = Math.round((Date.parse(b.renewsOn) - Date.parse(today)) / 86400000);
          const bucket = left < 0 ? pipeline[0] : pipeline.slice(1).find((x) => left <= x.max);
          if (bucket) { bucket.count += 1; bucket.amount += c.amount; }
        }
      }
    }
    for (const i of s.invoices || []) {
      const got = received(i);
      if (!s.archived && i.status !== 'paid') {
        const owing = Math.max(0, n(i.amount) - got);
        outstanding += owing; if (isDay(i.dueOn) && i.dueOn < today) overdue += owing;
      }
      const paidOn = String(i.paidOn || '');
      if (!paidOn) { undated += got - n(i.refunded); continue; }
      if (paidOn < from || paidOn > to) continue;
      const type = category(i);
      collected[type] += got; refunds += n(i.refunded); if (i.gst && i.status === 'paid') taxPaid += n(i.gst.tax);
      rows.push({ paidOn, school: s.name, invoice: i.id, type, received: got, refunded: n(i.refunded), net: got - n(i.refunded) });
    }
  }
  const inPeriod = notes.filter((x) => x.kind === 'credit' && x.date >= from && x.date <= to);
  const gross = collected.subscription + collected.setup + collected.addon;
  return {
    from, to, today,
    plans: Object.values(plans).sort((a, c) => (PLAN_IDS.indexOf(a.plan) + 1 || 9) - (PLAN_IDS.indexOf(c.plan) + 1 || 9) || a.plan.localeCompare(c.plan)),
    status,
    projected: { mrr: Math.round(mrr), arr: Math.round(mrr * 12), addonMrr: Math.round(addonMrr), cycleSavingsPerMonth: Math.round(savings) },
    collected: { ...collected, gross, refunds, net: gross - refunds, tax: Math.round(taxPaid * 100) / 100, undatedPartPayments: undated, setupFeesRecorded: setupRecorded },
    discounts: { creditNotes: inPeriod.reduce((t, x) => t + n(x.amount), 0), coupons: inPeriod.filter((x) => x.couponCode).reduce((t, x) => t + n(x.amount), 0) },
    outstanding, overdue,
    pipeline: pipeline.map(({ label, count, amount }) => ({ label, count, amount })),
    rows: rows.sort((a, c) => a.paidOn.localeCompare(c.paidOn) || a.invoice.localeCompare(c.invoice)),
    scenarios: scenarios(),
    assumptions: ['MRR and ARR are projections from today\'s active schools, not money received.', 'Collected money is counted on the date the invoice was paid in full, less refunds on that invoice.', 'GST is not charged at present.', 'Commissions, hosting, Firebase and support costs are not taken off. See Expenses for costs.'],
  };
}

const cell = (v) => { const t = String(v ?? ''); const safe = /^[=+\-@\t\r]/.test(t) && !/^-?\d+$/.test(t) ? "'" + t : t; return '"' + safe.replace(/"/g, '""') + '"'; };
const toCsv = (r) => [['Paid on', 'School', 'Invoice', 'Type', 'Received', 'Refunded', 'Net'], ...r.rows.map((x) => [x.paidOn, x.school, x.invoice, x.type, x.received, x.refunded, x.net]), ['', 'Total', '', '', r.collected.gross, r.collected.refunds, r.collected.net]].map((line) => line.map(cell).join(',')).join('\r\n');

function makeRevenueApi({ db, requirePlatformAdmin, adminAudit, today, HttpsError }) {
  const load = async () => {
    const list = await db.collection('schools').limit(501).get();
    const schools = [];
    for (let at = 0; at < Math.min(list.docs.length, 500); at += 20) {
      schools.push(...await Promise.all(list.docs.slice(at, Math.min(at + 20, 500)).map(async (s) => {
        const base = 'schools/' + s.id;
        const [billing, price, setup, invoices, service, storage] = await Promise.all([
          db.doc(base + '/billing/main').get(), db.doc(base + '/billing/price').get(), db.doc('setupProjects/' + s.id).get(),
          db.collection(base + '/invoices').limit(1000).get(),
          db.collection(base + '/serviceAddons').where('status', '==', 'active').get(), db.collection(base + '/storageAddons').where('status', '==', 'active').get(),
        ]);
        return {
          id: s.id, name: String(s.data().name || s.id), archived: s.data().archived === true,
          billing: billing.exists ? billing.data() : null, price: price.exists ? price.data() : null,
          setupFee: setup.exists ? setup.data().fee : null,
          invoices: invoices.docs.map((d) => ({ ...d.data(), id: d.id })),
          addons: [...service.docs, ...storage.docs].map((d) => n(d.data().priceInr)),
        };
      })));
    }
    const notes = await db.collection('platformBillingNotes').limit(5000).get();
    const audit = await db.collection('platformAudit').where('action', '==', 'change-plan').limit(5000).get();
    return { schools, notes: notes.docs.map((d) => d.data()), audits: audit.docs.map((d) => { const v = d.data(); return { action: v.action, schoolId: v.schoolId, detail: v.detail, atMs: v.at && v.at.toMillis ? v.at.toMillis() : 0 }; }), truncated: list.docs.length > 500 };
  };
  const period = (data) => {
    const day = today();
    const from = data.from || day.slice(0, 8) + '01'; const to = data.to || day;
    if (!isDay(from) || !isDay(to) || from > to) throw new HttpsError('invalid-argument', 'Choose a start date and an end date.');
    return { from, to, today: day };
  };
  const build = async (data) => { const p = period(data); const loaded = await load(); return { ...report({ ...loaded, ...p }), movement: movement({ schools: loaded.schools, audits: loaded.audits || [], from: p.from, to: p.to }), truncated: loaded.truncated }; };
  return {
    async get(request) {
      await requirePlatformAdmin(request);
      const out = await build(request.data || {});
      const invoices = out.rows.length; delete out.rows;
      return { ...out, invoices };
    },
    async export(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
      const out = await build(request.data || {});
      await adminAudit(uid, email, 'revenue-export', '', '', { from: out.from, to: out.to, invoices: out.rows.length });
      return { name: 'aziz-revenue-' + out.from + '-to-' + out.to + '.csv', csv: toCsv(out) };
    },
  };
}

module.exports = { report, scenarios, toCsv, makeRevenueApi };
