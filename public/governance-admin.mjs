// Super Admin data governance (Mark 4, batch B2): legal holds, the retention policy, two-person approval of bulk data exports, a staff access review, and support deadlines.
// This screen records decisions and shows reports. Only the nightly retention job (LC-013) deletes, and only when switched on. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.gv-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.gv-row input,.gv-row select{min-width:150px}.gv-wrap{overflow-x:auto}.gv-wrap table{width:100%;border-collapse:collapse}.gv-wrap th,.gv-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}'
  + '.gv-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.gv-bad{color:#b3261e}.gv-warn{color:#8a5a00}.gv-ok{color:#1b6b3a}';
const TABS = [['holds', 'Legal holds'], ['retention', 'Retention'], ['exports', 'Export approvals'], ['access', 'Access review'], ['support', 'Support deadlines']];
const AREAS = [['students', 'Students'], ['guardians', 'Parents and guardians'], ['teachers', 'Teachers'], ['staff', 'Other staff'], ['attendance', 'Attendance'], ['academic', 'Marks and results'], ['finance', 'Fees and money'], ['documents', 'Documents']];
const EXPORT = { pending: ['gv-warn', 'Waiting for a decision'], approved: ['gv-ok', 'Approved'], rejected: ['gv-bad', 'Rejected'], closed: ['muted', 'Closed'], expired: ['muted', 'Approval ran out'], unknown: ['muted', 'Unknown'] };
const SLA = { overdue: ['gv-bad', 'Past deadline'], 'due-today': ['gv-warn', 'Due today'], 'due-soon': ['gv-warn', 'Due soon'], 'on-track': ['gv-ok', 'On track'], 'no-deadline': ['muted', 'No deadline'], closed: ['gv-warn', 'Closed with no reply'] };
const FLAG = { 'no-recent-activity': 'No action in the last 90 days', 'quiet-over-60-days': 'No action for over 60 days', revoked: 'Access removed' };
const ask = (toast, q) => 'Super Admin action: ' + String(q).replace(/\?$/, '').slice(0, 180);
const when = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 16).replace('T', ' ') : '');
const table = (h, head, rows) => h('div', { class: 'gv-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing to show.'))])));
const pill = (h, map, k) => h('span', { class: (map[k] || ['muted', k])[0] }, (map[k] || ['muted', k])[1]);
const failed = (h, out, e, again) => out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: again }, 'Try again'));

export async function viewGovernanceTools({ h, show, toast, parts }) {
  let tab = parts[1] || 'holds'; if (!TABS.some(([k]) => k === tab)) tab = 'holds';
  const body = h('div', {}); const tabs = h('div', { class: 'gv-row' }); const go = (k) => { tab = k; draw(); };
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => go(k) }, l))); body.replaceChildren(); ({ holds, retention, exports: exportsTab, access, support })[tab]({ h, body, toast }); };
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Data governance'), h('p', { class: 'muted' }, 'Legal holds, how long data is kept, approval of bulk data exports and a review of who has platform access. This screen records decisions and shows reports. It never exports anything itself; old records are deleted only by the nightly retention job, and only after the owner switches deletion on under Retention.'), tabs, body));
  draw();
}

function holds({ h, body, toast }) {
  const out = h('div', {}); const school = h('input', { type: 'text', maxlength: '40', placeholder: 'School ID (for example north-star)' }); const caseRef = h('input', { type: 'text', maxlength: '60', placeholder: 'Case reference (optional)' });
  async function load() {
    try {
      const r = await call('adminLegalHoldList'); out.replaceChildren(table(h, ['School', 'State', 'Case', 'Why', 'Placed', ''], r.holds.map((x) => [h('span', {}, h('b', {}, x.name || x.schoolId), h('div', { class: 'muted' }, x.schoolId)), x.active ? h('span', { class: 'gv-bad' }, 'On hold') : h('span', { class: 'muted' }, 'Released ' + when(x.releasedAtMs)),
        x.caseRef, x.active ? x.reason : x.releaseReason, when(x.placedAtMs) + (x.placedByEmail ? ' by ' + x.placedByEmail : ''), x.active ? h('button', { class: 'btn sm', type: 'button', onclick: () => release(x.schoolId) }, 'Release') : ''])));
    } catch (e) { failed(h, out, e, load); }
  }
  async function place() {
    const id = school.value.trim(); if (!id) { toast('Type the school ID.'); return; } const reason = ask(toast, 'Why is this school being put on legal hold?'); if (!reason) return;
    try { await call('adminLegalHoldPlace', { schoolId: id, ...(caseRef.value.trim() ? { caseRef: caseRef.value.trim() } : {}), reason }); toast('Legal hold placed.'); school.value = ''; caseRef.value = ''; load(); } catch (e) { toast(failText(e)); }
  }
  async function release(id) {
    if (!window.confirm('Release the legal hold on ' + id + '? Its data becomes eligible for the retention rules again.')) return; const reason = ask(toast, 'Why is the hold being released?'); if (!reason) return;
    try { await call('adminLegalHoldRelease', { schoolId: id, reason }); toast('Hold released.'); load(); } catch (e) { toast(failText(e)); }
  }
  body.replaceChildren(h('div', { class: 'gv-card' }, h('b', {}, 'Put a school on legal hold'), h('div', { class: 'muted' }, 'While a hold is on, the retention report never lists that school as ready for deletion, and no data export for it can be approved.'),
    h('div', { class: 'gv-row' }, school, caseRef, h('button', { class: 'btn gold', type: 'button', onclick: place }, 'Place hold'))), h('h3', {}, 'Holds'), out); load();
}

function retention({ h, body, toast }) {
  const out = h('div', {}); const F = { selfieDays: 'Staff selfies (days)', visitorDays: 'Visitor logs (days)', messageDays: 'Messages (days)', archivedSchoolDays: 'Archived schools (days)' }; const inputs = {};
  for (const k of Object.keys(F)) inputs[k] = h('input', { type: 'text', maxlength: '4', placeholder: F[k] });
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminRetentionReport'); for (const k of Object.keys(F)) inputs[k].value = String(r.policy[k]);
      out.replaceChildren(h('div', { class: 'gv-card' }, h('b', {}, 'How long data is kept'), h('div', { class: 'muted' }, 'Nothing is deleted by this screen or by this report. It only shows what the policy would cover.'), h('div', { class: 'gv-row' }, Object.keys(F).map((k) => h('label', {}, h('div', { class: 'muted' }, F[k]), inputs[k]))),
        h('div', { class: 'gv-row' }, h('button', { class: 'btn gold', type: 'button', onclick: save }, 'Save policy'))), h('h3', {}, 'Archived schools'),
        table(h, ['School', 'Archived on', 'Age (days)', 'Status'], r.archived.map((a) => [h('span', {}, h('b', {}, a.name || a.schoolId), h('div', { class: 'muted' }, a.schoolId)), a.archivedOn || 'Not recorded', a.ageDays === null ? '' : String(a.ageDays), a.held ? h('span', { class: 'gv-bad' }, 'Legal hold: protected') : (a.eligible ? h('span', { class: 'gv-warn' }, 'Past the retention period') : h('span', { class: 'gv-ok' }, 'Within the period'))])),
        h('p', { class: 'muted' }, r.eligible + ' archived school(s) are past the retention period and not on hold. Deleting them is a separate step and is not done from here.'));
    } catch (e) { failed(h, out, e, load); }
  }
  async function save() {
    const v = {}; for (const k of Object.keys(F)) { const t = inputs[k].value.trim(); if (!/^\d{1,4}$/.test(t)) { toast(F[k] + ': a whole number.'); return; } v[k] = Number(t); }
    const reason = ask(toast, 'Why is the retention policy changing?'); if (!reason) return; try { await call('adminRetentionPolicySet', { ...v, reason }); toast('Policy saved.'); load(); } catch (e) { toast(failText(e)); }
  }
  const job = h('div', {}); body.replaceChildren(out, job); load(); jobBox({ h, box: job, toast });
}

// LC-013: the automatic deletion job. Dry run by default; deletion only after the owner approves the retention matrix.
const RJ_MODE = { off: ['muted', 'Off'], 'dry-run': ['gv-warn', 'Dry run (counts only, nothing deleted)'], on: ['gv-ok', 'On (approved: deleting old records)'] };
const RJ_STEP = { count: 'Counted only', notice: 'School told: removal after 48 hours', wait: 'Waiting for the 48 hours', delete: 'Moved to the restore bin', 'skip-held': 'Skipped: legal hold', cancel: 'Notice cancelled', nothing: 'Nothing old' };
function jobBox({ h, box, toast }) {
  async function load() {
    box.replaceChildren(h('div', { class: 'muted' }, 'Loading the deletion job...'));
    try {
      const r = await call('adminRetentionJob', { action: 'get' }); const approve = h('input', { type: 'checkbox', 'aria-label': 'I approve the retention matrix' });
      const set = async (mode) => { try { await call('adminRetentionJob', { action: 'set', mode, approveMatrix: approve.checked }); toast('Deletion job: ' + RJ_MODE[mode][1] + '.'); load(); } catch (e) { toast(failText(e)); } };
      const dry = async (btn) => { btn.disabled = true; btn.textContent = 'Counting...'; try { const x = await call('adminRetentionJob', { action: 'dryrun' }); toast('Dry run done: ' + (x.totals.selfies + x.totals.visitors + x.totals.messages) + ' old records found, nothing deleted.'); load(); } catch (e) { toast(failText(e)); btn.disabled = false; btn.textContent = 'Run a dry run now'; } };
      const restore = async (schoolId, runId) => { try { const x = await call('adminRetentionJob', { action: 'restore', schoolId, runId }); toast('Restored ' + x.restored + ' records' + (x.more ? '. Press Restore again for the rest.' : '.')); load(); } catch (e) { toast(failText(e)); } };
      const runs = r.runs.map((x) => h('div', { class: 'gv-card' }, h('div', { class: 'gv-row' }, h('b', {}, x.runId), pill(h, RJ_MODE, x.mode), h('span', { class: 'muted' }, when(x.atMs) + ' · by ' + x.by)),
        h('div', { class: 'muted' }, 'Older than the schedule: ' + x.totals.selfies + ' selfies, ' + x.totals.visitors + ' visitor logs, ' + x.totals.messages + ' messages' + (x.mode === 'on' ? ' · moved to bin ' + x.totals.deleted + ' · removed for good ' + x.totals.purged + ' · schools told ' + x.totals.noticed : '')),
        x.rows.length ? table(h, ['School', 'Selfies', 'Visitor logs', 'Messages', 'Step', ''], x.rows.map((w) => [h('span', {}, h('b', {}, w.name || w.schoolId), h('div', { class: 'muted' }, w.schoolId)), String(w.counts.selfies || 0), String(w.counts.visitors || 0), String(w.counts.messages || 0),
          h('span', { class: w.held ? 'gv-bad' : '' }, RJ_STEP[w.step] || w.step), w.moved ? h('button', { class: 'btn', type: 'button', onclick: () => restore(w.schoolId, x.runId) }, 'Restore') : ''])) : h('div', { class: 'muted' }, 'No school has records older than the schedule.')));
      box.replaceChildren(h('h3', {}, 'Automatic deletion job'),
        h('div', { class: 'gv-card' }, h('div', { class: 'gv-row' }, h('b', {}, 'Now: '), pill(h, RJ_MODE, r.mode), r.approvedBy ? h('span', { class: 'muted' }, 'Matrix approved by ' + r.approvedBy + ' on ' + when(r.approvedAtMs)) : ''),
          h('div', { class: 'muted' }, 'Runs every night at 03:40. It only ever removes ' + r.kinds.map((k) => k.label.toLowerCase() + ' older than ' + r.days[k.key] + ' days' + (k.min >= 365 ? ' (never under ' + k.min + ')' : '')).join(', ') + '. Fees, invoices, payroll, attendance, marks, audit and sign-in records are never removed. Schools on legal hold are skipped. Each school is told ' + r.noticeHours + ' hours before, and removed records stay in a restore bin for ' + r.binDays + ' days.'),
          h('label', { class: 'gv-row' }, approve, ' I approve the retention matrix (docs/legal-compliance/phase04-retention-matrix.md) and want old records deleted on this schedule.'),
          h('div', { class: 'gv-row' }, h('button', { class: 'btn', type: 'button', onclick: (e) => dry(e.currentTarget) }, 'Run a dry run now'), h('button', { class: 'btn', type: 'button', onclick: () => set('dry-run') }, 'Dry run only'), h('button', { class: 'btn gold', type: 'button', onclick: () => set('on') }, 'Switch deletion on'), h('button', { class: 'btn', type: 'button', onclick: () => set('off') }, 'Switch off'))),
        h('h3', {}, 'Last runs'), ...(runs.length ? runs : [h('div', { class: 'muted' }, 'No runs yet. Press "Run a dry run now" to see what the schedule covers.')]));
    } catch (e) { failed(h, box, e, load); }
  }
  load();
}

function exportsTab({ h, body, toast }) {
  const out = h('div', {}); const school = h('input', { type: 'text', maxlength: '40', placeholder: 'School ID' }); const purpose = h('input', { type: 'text', maxlength: '300', placeholder: 'What is the export for? (10 to 300 characters)' }); const boxes = AREAS.map(([k, l]) => [k, h('input', { type: 'checkbox' }), l]);
  async function load() {
    try {
      const r = await call('adminExportList'); out.replaceChildren(table(h, ['Request', 'What', 'State', 'Decision', ''], r.requests.map((x) => [h('span', {}, h('b', {}, x.schoolId), h('div', { class: 'muted' }, 'Asked ' + when(x.requestedAtMs) + ' by ' + x.requestedByEmail), h('div', { class: 'muted' }, x.purpose)), x.areas.join(', '),
        h('span', {}, pill(h, EXPORT, x.state), x.state === 'approved' ? h('div', { class: 'muted' }, 'Until ' + when(x.expiresMs)) : ''), h('span', {}, x.decidedByEmail ? x.decidedByEmail + ': ' + x.decisionNote : '', x.selfApproved ? h('div', { class: 'gv-warn' }, 'Approved by the person who asked (only administrator)') : '', x.closeNote ? h('div', { class: 'muted' }, 'Closed: ' + x.closeNote) : ''),
        h('span', {}, x.state === 'pending' ? [h('button', { class: 'btn sm gold', type: 'button', onclick: () => decide(x.id, 'approved') }, 'Approve'), ' ', h('button', { class: 'btn sm', type: 'button', onclick: () => decide(x.id, 'rejected') }, 'Reject')] : '', x.state === 'approved' ? h('button', { class: 'btn sm', type: 'button', onclick: () => close(x.id) }, 'Close') : '')])));
    } catch (e) { failed(h, out, e, load); }
  }
  async function request() {
    const id = school.value.trim(); const areas = boxes.filter(([, b]) => b.checked).map(([k]) => k); if (!id || !areas.length) { toast('Type the school ID and tick at least one area.'); return; }
    if (!window.confirm('Send this export request for approval?')) return; try { await call('adminExportRequest', { schoolId: id, areas, purpose: purpose.value.trim() }); toast('Request sent for approval.'); purpose.value = ''; load(); } catch (e) { toast(failText(e)); }
  }
  async function decide(id, decision) { const reason = ask(toast, decision === 'approved' ? 'Why is this export approved?' : 'Why is it rejected?'); if (!reason) return; try { const r = await call('adminExportDecide', { requestId: id, decision, reason }); toast(decision === 'approved' ? (r.selfApproved ? 'Approved by you as the only administrator. This is recorded.' : 'Approved for 7 days.') : 'Rejected.'); load(); } catch (e) { toast(failText(e)); } }
  async function close(id) { const reason = ask(toast, 'Why is this approval being closed?'); if (!reason) return; try { await call('adminExportClose', { requestId: id, reason }); toast('Closed.'); load(); } catch (e) { toast(failText(e)); } }
  body.replaceChildren(h('div', { class: 'gv-card' }, h('b', {}, 'Ask for a bulk data export'), h('div', { class: 'muted' }, 'A second administrator must approve. If you are the only administrator you may approve your own request, and that is recorded. An approval lasts 7 days. This records the approval only; it does not export anything.'),
    h('div', { class: 'gv-row' }, school, purpose), h('div', { class: 'gv-row' }, boxes.map(([, b, l]) => h('label', {}, b, ' ' + l))), h('div', { class: 'gv-row' }, h('button', { class: 'btn gold', type: 'button', onclick: request }, 'Send request'))), h('h3', {}, 'Requests'), out); load();
}

function access({ h, body, toast }) {
  const out = h('div', {}); const notes = h('input', { type: 'text', maxlength: '500', placeholder: 'What did you find and do? (at least 10 characters)' });
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminAccessReviewReport'); out.replaceChildren(h('div', { class: 'gv-card' }, h('b', {}, r.rows.length + ' people with platform access, ' + r.flagged + ' need a look'), r.truncated ? h('div', { class: 'gv-warn' }, 'The activity list was cut at its limit; some last-action dates may be missing.') : '',
        h('div', { class: 'gv-row' }, notes, h('button', { class: 'btn gold', type: 'button', onclick: record }, 'Record this review'))),
        table(h, ['Person', 'Role', 'Last action', 'Notes'], r.rows.map((x) => [h('span', {}, h('b', {}, x.email || x.uid), h('div', { class: 'muted' }, x.kind === 'admin' ? 'Administrator' : 'Staff')), x.role, x.lastActionMs ? when(x.lastActionMs) + ' (' + x.quietDays + ' days ago)' : 'None in 90 days', x.flags.map((f) => h('div', { class: f === 'revoked' ? 'muted' : 'gv-warn' }, FLAG[f] || f))])),
        h('h3', {}, 'Past reviews'), table(h, ['When', 'By', 'People', 'Needed a look', 'Notes'], r.reviews.map((v) => [when(v.atMs), v.byEmail, String(v.people), String(v.flagged), v.notes])));
    } catch (e) { failed(h, out, e, load); }
  }
  async function record() { if (notes.value.trim().length < 10) { toast('Write what you found, at least 10 characters.'); return; } try { await call('adminAccessReviewRecord', { notes: notes.value.trim() }); toast('Review recorded.'); load(); } catch (e) { toast(failText(e)); } }
  body.replaceChildren(out); load();
}

function support({ h, body }) {
  const out = h('div', {});
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminSupportSla'); const s = r.summary; out.replaceChildren(h('div', { class: 'gv-card' }, h('b', {}, s.open + ' open tickets: ' + s.overdue + ' past deadline, ' + s.dueToday + ' due today, ' + s.dueSoon + ' due soon, ' + s.noDeadline + ' with no deadline'),
        h('div', { class: s.unassignedUrgent ? 'gv-bad' : 'muted' }, s.unassignedUrgent + ' urgent ticket(s) with nobody assigned. ' + s.closedNoReply + ' recently closed ticket(s) had no reply.'), r.truncated ? h('div', { class: 'gv-warn' }, 'Very many open tickets: only the first 1000 were counted.') : '', h('div', { class: 'muted' }, 'An alert appears in Security alerts each morning when tickets are past their deadline. Deadlines and assignment are set on the Support screen.'),
        h('div', { class: 'gv-row' }, h('button', { class: 'btn', type: 'button', onclick: load }, 'Refresh'))),
        table(h, ['Ticket', 'School', 'Priority', 'State', 'Deadline', 'Assigned'], r.rows.map((x) => [h('span', {}, h('b', {}, x.subject || '(no subject)'), h('div', { class: 'muted' }, 'Opened ' + x.createdOn)), x.schoolId, x.priority, h('span', {}, pill(h, SLA, x.state), x.overdueDays ? h('div', { class: 'muted' }, x.overdueDays + ' day(s) late') : ''), x.dueOn || '', x.assignedEmail || (x.assigned ? 'Yes' : 'Nobody')])));
    } catch (e) { failed(h, out, e, load); }
  }
  body.replaceChildren(out); load();
}
