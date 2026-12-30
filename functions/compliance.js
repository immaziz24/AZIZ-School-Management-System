'use strict';
// Legal & Compliance Mark 04 Phases 10 to 12 (LC-034 to LC-043): the command centre's numbers, separate legal permissions,
// translation rules and support reports. Pure rules (unit-tested alone), used by index.js and support-enquiry.js.
const DAY = 86400000; const IST = 330 * 60000;

// ---------- LC-036: separate permissions ----------
// A platform administrator with no legalRoles list keeps today's full access (the owner). Others get only the roles listed.
const LEGAL_ROLES = [['legal-editor', 'Legal editor: edits policy drafts'], ['legal-publisher', 'Legal publisher: publishes versions and copies older acceptances'],
  ['support-agent', 'Support agent: website enquiries and payment tickets'], ['privacy-officer', 'Privacy officer: privacy tickets and data requests'], ['finance-approver', 'Finance approver: refunds, disputes and activations']];
const ROLE_IDS = LEGAL_ROLES.map((r) => r[0]);
const isOwnerAdmin = (adminDoc) => !!adminDoc && !Array.isArray(adminDoc.legalRoles);
const hasRole = (adminDoc, role) => !!adminDoc && (isOwnerAdmin(adminDoc) || adminDoc.legalRoles.includes(role));
const cleanRoles = (list) => [...new Set((Array.isArray(list) ? list : []).map(String))].filter((r) => ROLE_IDS.includes(r));
// Support desk: privacy tickets need the privacy permission; payment tickets (billing, refunds) the payment permission.
const PAYMENT_CATS = ['billing', 'refund'];
function deskAccess({ admin, staff }) {
  if (admin) { if (isOwnerAdmin(admin)) return { ok: true, privacy: true, payments: true, owner: true };
    const r = admin.legalRoles; const support = r.includes('support-agent'); const privacy = r.includes('privacy-officer'); const fin = r.includes('finance-approver');
    return { ok: support || privacy, privacy, payments: support || fin, owner: false }; }
  if (staff && staff.status === 'active' && staff.perms && staff.perms.support === true) return { ok: true, privacy: staff.perms.privacy === true, payments: staff.perms.payments !== false, owner: false };
  return { ok: false };
}
const deskAllowed = (access, category) => (category === 'privacy' ? !!access.privacy : PAYMENT_CATS.includes(category) ? !!access.payments : true);

// ---------- LC-040: translations ----------
const LOCALES = [['en', 'English'], ['bn', 'Bengali (বাংলা)'], ['hi', 'Hindi (हिन्दी)']];
// A translation is never published by itself: English must be in force first, and the owner confirms a person checked the translation.
function translationCheck({ locale, translationApproved, englishLatest }) {
  if (locale === 'en') return '';
  if (!LOCALES.some((l) => l[0] === locale)) return 'Unknown language.';
  if (!englishLatest) return 'Publish the English version first. A translation always follows an English version.';
  if (translationApproved !== true) return 'Tick that a qualified person checked this translation against the English version. Machine translations are never published as they are.';
  return '';
}

// ---------- LC-034 / LC-037: command centre numbers ----------
const monthOf = (ms) => new Date(ms + IST).toISOString().slice(0, 7);
function lastMonths(nowMs, n) { const out = []; const d = new Date(nowMs + IST); for (let i = n - 1; i >= 0; i--) { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)); out.push(x.toISOString().slice(0, 7)); } return out; }
// rows: [{ atMs, key }] → { months: [...], series: { key: [counts per month] } }. Only counts: no names, no student details.
function byMonth(rows, nowMs, n = 6) {
  const months = lastMonths(nowMs, n); const idx = new Map(months.map((m, i) => [m, i])); const series = {};
  for (const r of rows || []) { const i = idx.get(monthOf(r.atMs)); if (i === undefined) continue; (series[r.key] = series[r.key] || months.map(() => 0))[i]++; }
  return { months, series };
}
// Coverage: of the owners who must accept, how many accepted the version in force. Small groups are shown only as counts.
function coverage(owners, keys) {
  const out = { total: owners.length, current: 0, older: 0, none: 0 };
  for (const o of owners) { if (!o.terms) out.none++; else if (o.terms === keys.terms && (!o.privacy || o.privacy === keys.privacy)) out.current++; else out.older++; }
  out.percent = out.total ? Math.round((out.current * 100) / out.total) : 0; return out;
}

// ---------- LC-043: support report ----------
const istDayStart = (day) => Date.parse(day + 'T00:00:00+05:30'); const istDayEnd = (day) => Date.parse(day + 'T23:59:59.999+05:30');
function rangeOf(fromDay, toDay, nowMs) {
  const ok = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && Number.isFinite(Date.parse(d + 'T00:00:00Z'));
  const to = ok(toDay) ? toDay : new Date(nowMs + IST).toISOString().slice(0, 10); const from = ok(fromDay) ? fromDay : new Date(istDayStart(to) - 29 * DAY + IST).toISOString().slice(0, 10);
  if (istDayStart(from) > istDayStart(to)) return { error: 'The start date is after the end date.' };
  if ((istDayStart(to) - istDayStart(from)) / DAY > 366) return { error: 'Choose at most one year.' };
  return { from, to, fromMs: istDayStart(from), toMs: istDayEnd(to) };
}
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const hours = (ms) => Math.round((ms / 3600000) * 10) / 10;
// tickets: [{ category, status, createdAtMs, firstResponseAtMs, resolvedAtMs }] already filtered for the person's access. Counts only.
function supportReport(tickets, range, nowMs) {
  const inRange = tickets.filter((t) => t.createdAtMs >= range.fromMs && t.createdAtMs <= range.toMs);
  const byCat = {}; const byStatus = {}; const first = []; const resolve = [];
  for (const t of inRange) { byCat[t.category] = (byCat[t.category] || 0) + 1; byStatus[t.status] = (byStatus[t.status] || 0) + 1;
    if (t.firstResponseAtMs) first.push(t.firstResponseAtMs - t.createdAtMs); if (t.resolvedAtMs) resolve.push(t.resolvedAtMs - t.createdAtMs); }
  const open = tickets.filter((t) => !['resolved', 'closed'].includes(t.status)); const backlog = { 'under 1 day': 0, '1 to 3 days': 0, '3 to 7 days': 0, 'over 7 days': 0 };
  for (const t of open) { const age = (nowMs - t.createdAtMs) / DAY; backlog[age < 1 ? 'under 1 day' : age < 3 ? '1 to 3 days' : age < 7 ? '3 to 7 days' : 'over 7 days']++; }
  const avg = (a) => (a.length ? hours(a.reduce((x, y) => x + y, 0) / a.length) : null);
  return { from: range.from, to: range.to, timezone: 'India time (IST, UTC+05:30)', received: inRange.length, byCategory: byCat, byStatus,
    firstReplyHours: { median: first.length ? hours(median(first)) : null, average: avg(first), count: first.length },
    resolveHours: { median: resolve.length ? hours(median(resolve)) : null, average: avg(resolve), count: resolve.length }, backlog, openNow: open.length };
}
const csvCell = (v) => { const s = String(v ?? ''); const t = /^[=+\-@\t\r]/.test(s) ? "'" + s : s; return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
function reportCsv(r, catLabel) {
  const rows = [['AZIZ support report (counts only, no names or messages)'], ['From', r.from, 'To', r.to, r.timezone], [], ['Topic', 'Received']];
  for (const [k, v] of Object.entries(r.byCategory)) rows.push([catLabel(k), v]);
  rows.push([], ['Status', 'Count']); for (const [k, v] of Object.entries(r.byStatus)) rows.push([k, v]);
  rows.push([], ['Measure', 'Median hours', 'Average hours', 'Tickets'], ['First reply', r.firstReplyHours.median ?? '', r.firstReplyHours.average ?? '', r.firstReplyHours.count], ['Resolved', r.resolveHours.median ?? '', r.resolveHours.average ?? '', r.resolveHours.count]);
  rows.push([], ['Open now by age', 'Count']); for (const [k, v] of Object.entries(r.backlog)) rows.push([k, v]);
  return rows.map((x) => x.map(csvCell).join(',')).join('\r\n');
}

// ---------- LC-042: verifying who asks ----------
const VERIFY_METHODS = [['signed-in', 'Asked while signed in to the matching AZIZ account'], ['email-match', 'Replied from the email on the account'], ['phone-call', 'Called back on the phone number on the account'], ['school-confirmed', 'The school confirmed the person']];

module.exports = { LEGAL_ROLES, ROLE_IDS, isOwnerAdmin, hasRole, cleanRoles, PAYMENT_CATS, deskAccess, deskAllowed, LOCALES, translationCheck, monthOf, lastMonths, byMonth, coverage,
  rangeOf, supportReport, reportCsv, VERIFY_METHODS, median };
