// Super Admin tuition and coaching insights (Mark 2, batch B5): how tuition teachers and coaching centres use AZIZ, read from their own records. Read-only.
// Server text is always shown as plain text. Nothing here changes an account.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const rs = (paise) => '₹' + ((Number(paise) || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 });
const pct = (n) => (n === null || n === undefined ? 'n/a' : n + '%');
const STYLE = '.in-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.in-wrap{overflow-x:auto}.in-wrap table{width:100%;border-collapse:collapse}'
  + '.in-wrap th,.in-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.in-num{text-align:right!important;white-space:nowrap}.in-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}'
  + '.in-bar{height:10px;border-radius:6px;background:var(--line);overflow:hidden}.in-bar i{display:block;height:100%;background:var(--gold,#c9a227)}';
const RET = { active: 'Active (30 days)', quiet30: 'Quiet 30-59 days', quiet60: 'Quiet 60-89 days', quiet90: 'Quiet 90+ days', never: 'No sign-in recorded' };
const SEAT = { ok: 'Fine', near: 'Close to full', full: 'Full or over', none: 'No limit' };
const table = (h, head, rows, numCols = []) => h('div', { class: 'in-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: numCols.includes(i) ? 'in-num' : '' }, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: numCols.includes(i) ? 'in-num' : '' }, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here yet.'))])));
const day = (ms) => (ms ? new Date(ms).toLocaleDateString('en-IN') : 'never');

export function insightsPanel({ h, toast, start }) {
  let type = start === 'coaching' ? 'coaching' : 'tuition'; const body = h('div', {}); const tabs = h('div', { class: 'in-row' });
  const draw = () => { tabs.replaceChildren(...[['tuition', 'Tuition teachers'], ['coaching', 'Coaching centres']].map(([k, l]) => h('button', { class: 'btn' + (type === k ? ' gold' : ''), type: 'button', onclick: () => { type = k; draw(); } }, l))); body.replaceChildren(); overview({ h, body, type, toast }); };
  const panel = h('div', {}, h('style', {}, STYLE), h('p', { class: 'muted' }, 'How these accounts really use AZIZ: setup progress, seats, attendance, fee records, exams and sign-in activity over the last 30 days. Read-only.'), tabs, body);
  draw();
  return panel;
}

export async function viewInsights({ h, show, toast, parts }) {
  show(h('h2', {}, 'Tuition and coaching insights'), insightsPanel({ h, toast, start: parts[1] }));
}

function overview({ h, body, type, toast }) {
  const out = h('div', {}); const detail = h('div', {});
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Reading every account. This can take a minute...'));
    try {
      const r = await call('adminInstitutionInsights', { type }); const u = r.rollup; const top = Math.max(1, ...u.funnel.map((f) => f.accounts));
      out.replaceChildren(
        h('div', { class: 'in-card' }, 'Accounts ', h('b', {}, String(u.accounts)), '  |  suspended ', h('b', {}, String(u.suspended)), '  |  students ', h('b', {}, String(u.students)), '  |  batches ', h('b', {}, String(u.batches)), '  |  fees recorded in 30 days ', h('b', {}, rs(u.collected30Paise)), '  |  receipts waiting ', h('b', {}, String(u.pendingReceipts))),
        (r.truncated || r.failedAccounts) ? h('div', { class: 'in-card' }, 'Some accounts could not be included (' + (r.truncated ? 'more than 300 accounts' : r.failedAccounts + ' failed to read') + '), so these numbers may be low.') : '',
        h('h3', {}, 'Setup funnel (live accounts)'), ...u.funnel.map((f) => h('div', { class: 'in-row' }, h('span', { style: 'min-width:190px' }, f.label), h('div', { class: 'in-bar', style: 'flex:1' }, h('i', { style: 'width:' + Math.round(f.accounts / top * 100) + '%' })), h('b', {}, String(f.accounts)))),
        h('h3', {}, 'Adoption in the last 30 days'), table(h, ['Feature', 'Accounts using it'], [['Attendance', pct(u.attendancePct)], ['Fee records', pct(u.feesPct)], ['Exams', pct(u.examsPct)], ['Close to the student limit', String(u.nearStudentLimit)]], [1]),
        h('h3', {}, 'Retention'), table(h, ['Last sign-in', 'Accounts'], Object.keys(RET).map((k) => [RET[k], String(u.retention[k])]), [1]),
        h('h3', {}, 'Accounts'), table(h, ['Account', 'Status', 'Students', 'Batches', ...(type === 'coaching' ? ['Teachers'] : []), 'Attendance', 'Fees (30d)', 'Exams', 'Setup', 'Last sign-in', ''],
          r.items.map((x) => [x.name || x.tenantId, x.status, x.students + (x.studentLimit ? ' / ' + x.studentLimit : '') + (x.studentsLevel === 'near' || x.studentsLevel === 'full' ? ' (' + SEAT[x.studentsLevel] + ')' : ''), String(x.batches), ...(type === 'coaching' ? [x.teachers + (x.teacherLimit ? ' / ' + x.teacherLimit : '')] : []),
            x.usesAttendance ? x.attendance30 + ' marks' : 'none', x.usesFees ? x.paymentsPosted30 + ' paid, ' + x.paymentsPending30 + ' waiting' : 'none', x.usesExams ? x.exams30 + ' (' + x.examsMarked30 + ' marked)' : 'none', r.funnelLabels[x.stage], RET[x.retention],
            h('button', { class: 'btn', type: 'button', onclick: () => open(x) }, 'Batches')]), [2, 3]));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  async function open(x) {
    detail.replaceChildren(h('div', { class: 'muted' }, 'Loading ' + (x.name || x.tenantId) + '...')); detail.scrollIntoView && detail.scrollIntoView();
    try {
      const r = await call('adminInstitutionBatchReport', { tenantId: x.tenantId });
      detail.replaceChildren(h('div', { class: 'in-card' }, h('h3', {}, r.name || r.tenantId), h('div', { class: 'muted' }, [r.ownerEmail, r.city, 'created ' + day(r.createdMs), 'last sign-in ' + day(r.lastSeenMs), r.classes + ' classes with fees set'].filter(Boolean).join(' | ')),
        h('h4', {}, 'Batches and seats'), table(h, ['Batch', 'Class', 'Subjects', 'Students', 'Seats', 'Use', 'Attendance (30d)', 'Exams (30d)'], r.batches.map((b) => [b.name, b.className, b.subject, String(b.students), b.capacity ? String(b.capacity) : 'no limit', b.pct === null ? 'n/a' : b.pct + '% (' + SEAT[b.level] + ')', b.attendance.pct === null ? 'no marks' : b.attendance.pct + '% of ' + b.attendance.marks, b.exams.held + ' held, ' + b.exams.marked + ' marked']), [3, 4]),
        h('h4', {}, 'Subjects'), table(h, ['Subject', 'Batches', 'Students'], r.subjects.map((s) => [s.subject, String(s.batches), String(s.students)]), [1, 2]), r.truncated ? h('p', { class: 'muted' }, 'Some records were left out because the account is very large.') : '',
        h('button', { class: 'btn', type: 'button', onclick: () => detail.replaceChildren() }, 'Close')));
    } catch (e) { detail.replaceChildren(h('div', { class: 'muted' }, failText(e))); toast(failText(e)); }
  }
  body.replaceChildren(out, detail); load();
}
