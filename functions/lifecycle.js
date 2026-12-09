'use strict';
// Pricing roadmap, Phase 08: renewal reminders 30, 7 and 1 day before, and billing the difference on an upgrade.
// Nothing here takes a payment or deletes anything.

const DAY = 86400000;
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v));
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const monthsBefore = (day, months) => { const [y, m, d] = day.split('-').map(Number); const last = new Date(Date.UTC(y, m - months, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 - months, Math.min(d, last))).toISOString().slice(0, 10); };

// Which reminder is due today (30, 7 or 1), or 0 for none. A missed day is caught up the next morning.
function milestone(billing, today) {
  const b = billing || {};
  if (b.status !== 'active' || !isDay(b.renewsOn) || !(Number(b.monthlyPrice) > 0)) return 0;
  const left = daysBetween(today, b.renewsOn);
  return left < 0 || left > 30 ? 0 : left <= 1 ? 1 : left <= 7 ? 7 : 30;
}
function reminder(renewsOn, today) {
  const left = daysBetween(today, renewsOn);
  return {
    kind: 'renewal',
    title: 'Your plan renews ' + (left === 0 ? 'today' : 'in ' + left + ' day' + (left === 1 ? '' : 's')),
    body: 'Your AZIZ plan renews on ' + renewsOn + '. Please keep the payment ready; your invoice shows the amount. Nothing is deleted if a payment is late.',
  };
}

// The difference for the rest of the current period. Amounts are for one whole cycle.
function upgradeCharge({ renewsOn, today, months, oldAmount, newAmount }) {
  if (!isDay(renewsOn) || !(newAmount > oldAmount)) return 0;
  const cycleDays = daysBetween(monthsBefore(renewsOn, months), renewsOn);
  const left = Math.min(cycleDays, daysBetween(today, renewsOn));
  return left > 0 ? Math.round((newAmount - oldAmount) * left / cycleDays) : 0;
}

function makeLifecycleApi({ db, today, now }) {
  const exists = (e) => e && (e.code === 6 || /already exists/i.test(String(e.message)));
  const createOnce = async (path, data) => { try { await db.doc(path).create(data); return true; } catch (e) { if (exists(e)) return false; throw e; } };
  return {
    async remind() {
      const day = today(); let sent = 0;
      const schools = await db.collection('schools').select().get();
      for (const school of schools.docs) {
        const billing = await db.doc('schools/' + school.id + '/billing/main').get();
        const m = billing.exists ? milestone(billing.data(), day) : 0;
        if (!m) continue;
        const renewsOn = billing.data().renewsOn;
        if (await createOnce('schools/' + school.id + '/platformInbox/RM-' + renewsOn + '-' + m, { ...reminder(renewsOn, day), at: now() })) sent += 1;
      }
      return { day, sent };
    },
    // Bills an upgrade. A renewal invoice already made at the old price is corrected (unpaid) or topped up (paid).
    async billUpgrade(schoolId, planId, { renewsOn, months, oldAmount, newAmount }) {
      const day = today(); const base = 'schools/' + schoolId + '/invoices/';
      let amount = upgradeCharge({ renewsOn, today: day, months, oldAmount, newAmount });
      let renewalUpdated = false;
      if (newAmount > oldAmount && isDay(renewsOn)) {
        const ref = db.doc(base + 'INV-AUTO-' + renewsOn.slice(0, 7));
        const renewal = await ref.get();
        if (renewal.exists && renewal.data().status === 'paid') amount += newAmount - oldAmount;
        else if (renewal.exists && !renewal.data().amountPaid) { await ref.update({ amount: newAmount }); renewalUpdated = true; }
      }
      if (!(amount > 0)) return { amount: 0, id: '', renewalUpdated };
      const id = ('INV-UPG-' + day.replace(/-/g, '') + '-' + planId).slice(0, 40);
      await createOnce(base + id, { period: day.slice(0, 7), amount, dueOn: new Date(Date.parse(day) + 7 * DAY).toISOString().slice(0, 10), status: 'due', kind: 'subscription', note: ('Upgrade to ' + planId + ': difference until ' + renewsOn).slice(0, 200) });
      return { amount, id, renewalUpdated };
    },
  };
}

module.exports = { milestone, reminder, upgradeCharge, monthsBefore, makeLifecycleApi };
