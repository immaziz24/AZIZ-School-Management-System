'use strict';
// Gap fixes, batch 4: storage add-on billing and chargeback (feature 157).
// An add-on is extra storage a school pays for every month. It is billed in advance, one invoice per add-on per month.
// All the money rules are plain functions with no Firebase in them, so they can be tested alone.

const DAY_TEXT = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_TEXT = /^\d{4}-\d{2}$/;
const MAX_PRICE = 100000000;

const dayNo = (day) => { if (typeof day !== 'string' || !DAY_TEXT.test(day)) return null; const ms = Date.parse(day + 'T00:00:00Z'); return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day ? Math.floor(ms / 86400000) : null; };
const monthStartNo = (ym) => dayNo(ym + '-01');
function daysInMonth(ym) {
  if (!MONTH_TEXT.test(ym)) return null;
  const start = monthStartNo(ym); if (start === null) return null;
  const [y, m] = ym.split('-').map(Number);
  const next = m === 12 ? (y + 1) + '-01' : y + '-' + String(m + 1).padStart(2, '0');
  return monthStartNo(next) - start;
}

function validAddon(a) {
  return Boolean(a) && Number.isInteger(a.mb) && a.mb >= 1 && a.mb <= 10000000
    && Number.isInteger(a.priceInr) && a.priceInr >= 0 && a.priceInr <= MAX_PRICE
    && dayNo(a.startedOn) !== null && (a.endedOn === undefined || (dayNo(a.endedOn) !== null && dayNo(a.endedOn) >= dayNo(a.startedOn)));
}

// Days of service in a month. The first and the last day both count. An add-on that has not started, or has already ended, has none.
function activeDays(addon, ym) {
  const dim = daysInMonth(ym); const first = monthStartNo(ym);
  if (dim === null || first === null || dayNo(addon.startedOn) === null) return 0;
  const from = Math.max(first, dayNo(addon.startedOn));
  const lastOfMonth = first + dim - 1;
  const to = addon.endedOn ? Math.min(lastOfMonth, dayNo(addon.endedOn)) : lastOfMonth;
  return Math.max(0, to - from + 1);
}
// What a month costs: the monthly price in proportion to the days of service, to the whole rupee.
function addonCharge(addon, ym) {
  if (!validAddon(addon) || addon.priceInr === 0) return 0;
  const dim = daysInMonth(ym); if (dim === null) return 0;
  return Math.round(addon.priceInr * activeDays(addon, ym) / dim);
}

const invoiceId = (addonId, ym) => 'INV-ADD-' + addonId + '-' + ym.replace('-', '');
// The invoice for one month, or null when there is nothing to charge.
function addonInvoice(addon, addonId, ym, todayDay) {
  const amount = addonCharge(addon, ym);
  if (!(amount > 0)) return null;
  const d = dayNo(todayDay);
  const dueOn = new Date((d + 7) * 86400000).toISOString().slice(0, 10);
  return { id: invoiceId(addonId, ym), data: { period: ym, amount, dueOn, status: 'due', kind: 'storage', note: ('Extra storage ' + mbText(addon.mb) + ' for ' + ym + (activeDays(addon, ym) < daysInMonth(ym) ? ' (part month)' : '')).slice(0, 200) } };
}

// Ending an add-on (chargeback). The month it ends in is charged only for the days of service.
//  - Invoice still unpaid: its amount is lowered to the days used. Nothing to pay back.
//  - Invoice already paid: the school is owed the difference. It is written on the add-on as a credit, for the platform to refund.
//  - No invoice for that month: nothing to change.
function endAdjustment(addon, invoice, ym) {
  const ended = { ...addon, endedOn: addon.endedOn };
  const owed = addonCharge(ended, ym);
  if (!invoice) return { action: 'none', newAmount: null, creditInr: 0 };
  if (invoice.status === 'paid') {
    const paid = Number.isInteger(invoice.amountPaid) ? invoice.amountPaid : invoice.amount;
    return { action: 'credit', newAmount: null, creditInr: Math.max(0, paid - owed - (Number(invoice.refunded) || 0)) };
  }
  return { action: invoice.amount === owed ? 'none' : 'reduce', newAmount: owed, creditInr: 0 };
}

// What a school's allowance becomes when an add-on starts or ends. 0 means no limit, which an add-on never changes.
function allowanceAfter(current, mb, direction) {
  if (!(current > 0)) return { ok: false, allowance: current };
  const next = direction === 'add' ? Math.min(10000000, current + mb) : Math.max(1, current - mb);
  return { ok: true, allowance: next };
}

function mbText(mb) { return mb >= 1024 && mb % 1024 === 0 ? mb / 1024 + ' GB' : mb + ' MB'; }

// A school's add-ons added up, for the Super Admin page.
function addonSummary(addons) {
  const live = addons.filter((a) => a.status === 'active');
  return { active: live.length, mb: live.reduce((s, a) => s + (Number(a.mb) || 0), 0), monthlyInr: live.reduce((s, a) => s + (Number(a.priceInr) || 0), 0), creditInr: addons.reduce((s, a) => s + (Number(a.creditInr) || 0), 0) };
}

module.exports = { dayNo, daysInMonth, validAddon, activeDays, addonCharge, invoiceId, addonInvoice, endAdjustment, allowanceAfter, addonSummary };
