// Super Admin backup tools (Mark 4, batch B1): backup health for every school with failure alerts, the nightly runs, retention against the policy, a restore drill
// (preview only, then logged), and an honest status of the monitoring figures. Nothing here restores, deletes or changes a backup. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.bk-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.bk-row input,.bk-row select{min-width:150px}.bk-wrap{overflow-x:auto}.bk-wrap table{width:100%;border-collapse:collapse}.bk-wrap th,.bk-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}'
  + '.bk-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.bk-bad{color:#b3261e}.bk-warn{color:#8a5a00}.bk-ok{color:#1b6b3a}';
const TABS = [['health', 'Backup health'], ['drill', 'Restore drill'], ['infra', 'Monitoring data']];
const STATE = { ok: ['bk-ok', 'Good'], stale: ['bk-warn', 'Out of date'], failed: ['bk-bad', 'Failed'], none: ['bk-bad', 'No backup yet'] };
const RUN = { complete: ['bk-ok', 'Complete'], partial: ['bk-bad', 'Some schools failed'], missing: ['bk-bad', 'Did not run'], skipped: ['muted', 'Not due (weekly)'], pending: ['muted', 'Not run yet today'] };
const SRC = { fresh: ['bk-ok', 'Real figures from Google'], stale: ['bk-warn', 'Out of date'], error: ['bk-bad', 'Not working'], 'never-run': ['bk-warn', 'Never run'] };
const kb = (n) => { const x = Number(n) || 0; return x >= 1048576 ? Math.round((x / 1048576) * 10) / 10 + ' MB' : Math.round(x / 1024) + ' KB'; };
const ask = (toast, q) => { const v = window.prompt(q + ' (at least 5 characters)', ''); return v && v.trim().length >= 5 ? v.trim() : (v === null ? '' : (toast('Give a reason of at least 5 characters.'), '')); };
const table = (h, head, rows) => h('div', { class: 'bk-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing to show.'))])));
const pill = (h, map, k) => h('span', { class: (map[k] || ['muted', k])[0] }, (map[k] || ['muted', k])[1]);
const yesterday = () => new Date(Date.now() + 330 * 60000 - 86400000).toISOString().slice(0, 10);
const shared = { schools: [] };

export async function viewBackupTools({ h, show, toast, parts }) {
  let tab = parts[1] || 'health'; if (!TABS.some(([k]) => k === tab)) tab = 'health';
  const body = h('div', {}); const tabs = h('div', { class: 'bk-row' }); const go = (k) => { tab = k; draw(); };
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => go(k) }, l))); body.replaceChildren(); ({ health, drill, infra })[tab]({ h, body, toast, go }); };
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Backup tools'), h('p', { class: 'muted' }, 'Backups are made every night by the server. This screen checks them, raises an alert in Security alerts when one fails or goes missing, and keeps the restore drill log. It never restores, changes or deletes a backup.'), tabs, body));
  draw();
}

function health({ h, body, toast, go }) {
  const out = h('div', {}); const detail = h('div', {});
  async function load(schoolId) {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminBackupHealth', schoolId ? { schoolId } : {}); const s = r.summary; shared.schools = r.rows.map((x) => [x.schoolId, x.name || x.schoolId]);
      out.replaceChildren(h('div', { class: 'bk-card' }, h('b', {}, s.schools + ' schools: ' + s.ok + ' good, ' + s.failed + ' failed, ' + s.stale + ' out of date, ' + s.none + ' with no backup'),
        h('div', { class: 'muted' }, 'Policy: ' + (r.policy.weekly ? 'weekly' : 'every day') + ', keep ' + r.policy.keepDays + ' days, call it out of date after ' + r.policy.alertAfterHours + ' hours. ' + s.unverified + ' good backup(s) not read back. Saved: ' + kb(s.bytes) + ' in ' + s.docs + ' records.'),
        h('div', { class: 'bk-row' }, h('button', { class: 'btn', type: 'button', onclick: () => load(schoolId) }, 'Refresh'))),
        h('h3', {}, 'Nightly runs'), table(h, ['Date', 'Result', 'Schools saved'], r.runs.map((x) => [x.date, pill(h, RUN, x.state), x.schools ? x.done + ' of ' + x.schools + (x.failed ? ' (' + x.failed + ' failed)' : '') : ''])),
        h('h3', {}, 'Schools'), table(h, ['School', 'State', 'Last backup', 'Size', ''], r.rows.map((x) => [h('span', {}, h('b', {}, x.name || x.schoolId), h('div', { class: 'muted' }, x.schoolId)), h('span', {}, pill(h, STATE, x.state), x.error ? h('div', { class: 'muted' }, x.error) : ''),
          x.date ? x.date + (x.ageDays !== null ? ' (' + x.ageDays + ' day' + (x.ageDays === 1 ? '' : 's') + ' ago)' : '') : 'Never', x.docs ? x.docs + ' records, ' + kb(x.bytes) + (x.verified ? '' : ' (not read back)') : '', h('button', { class: 'btn sm', type: 'button', onclick: () => load(x.schoolId) }, 'Check copies')])),
        r.retention ? h('div', { class: 'bk-card' }, h('b', {}, 'Saved copies of ' + ((r.rows.find((x) => x.schoolId === r.retention.schoolId) || {}).name || r.retention.schoolId)),
          h('div', {}, r.retention.copies + ' dated copies (' + (r.retention.oldest || 'none') + ' to ' + (r.retention.newest || 'none') + '), ' + r.retention.safetyCopies + ' pre-restore safety copies.'),
          h('div', { class: r.retention.overdue ? 'bk-warn' : 'bk-ok' }, r.retention.overdue ? r.retention.overdue + ' copy(ies) are older than the ' + r.retention.keepDays + ' day policy and should have been removed.' : 'No copy is older than the ' + r.retention.keepDays + ' day policy.'),
          h('div', { class: 'muted' }, 'Safety copies made before a restore are never removed by the nightly job.')) : '',
        h('h3', {}, 'Restore drills'), table(h, ['Date', 'What', 'Result', 'Minutes'], r.drills.map((d) => [d.date, d.what, d.result, d.minutes === null ? '' : String(d.minutes)])), detail);
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: () => load(schoolId) }, 'Try again')); }
  }
  body.replaceChildren(out); load('');
}

function drill({ h, body, toast }) {
  const out = h('div', {}); const school = h('select', {}); const date = h('input', { type: 'text', maxlength: '10', value: yesterday(), placeholder: 'YYYY-MM-DD' }); const outcome = h('select', {}, h('option', { value: 'passed' }, 'Passed'), h('option', { value: 'failed' }, 'Failed'));
  const minutes = h('input', { type: 'text', maxlength: '6', placeholder: 'Minutes taken (optional)' }); const notes = h('input', { type: 'text', maxlength: '300', placeholder: 'Notes (optional)' });
  const fill = async () => { if (!shared.schools.length) { try { const r = await call('adminBackupHealth', {}); shared.schools = r.rows.map((x) => [x.schoolId, x.name || x.schoolId]); } catch (e) { toast(failText(e)); } } school.replaceChildren(...shared.schools.map(([id, n]) => h('option', { value: id }, n + ' (' + id + ')'))); };
  async function preview() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Reading the backup...'));
    try { const r = await call('adminRestorePreview', { schoolId: school.value, date: date.value.trim() }); out.replaceChildren(h('div', { class: 'bk-card' }, h('b', {}, 'Backup ' + r.date + ' read back: ' + r.docs + ' records'), h('div', { class: 'muted' }, 'Compared with the records today. Nothing was changed.'),
      table(h, ['List', 'In backup', 'Now', 'Missing now', 'Changed since', 'New since'], r.lists.map((l) => [l.name, String(l.inBackup), String(l.now), String(l.missing), String(l.changed), String(l.extra)])), r.lists.length ? '' : h('div', { class: 'bk-ok' }, 'Every list matches the backup.'))); } catch (e) { out.replaceChildren(h('div', { class: 'bk-bad' }, failText(e))); }
  }
  async function record() {
    const reason = ask(toast, 'Why record this drill?'); if (!reason) return; const m = minutes.value.trim();
    if (m !== '' && !/^\d{1,6}$/.test(m)) { toast('Minutes is a whole number.'); return; }
    try { await call('adminDrillRecord', { schoolId: school.value, backupDate: date.value.trim(), outcome: outcome.value, ...(m !== '' ? { minutes: Number(m) } : {}), ...(notes.value.trim() ? { notes: notes.value.trim() } : {}), reason }); toast('Drill recorded.'); out.replaceChildren(h('div', { class: 'bk-ok' }, 'Drill recorded. It shows under Backup health.')); } catch (e) { toast(failText(e)); }
  }
  body.replaceChildren(h('div', { class: 'bk-card' }, h('b', {}, 'Restore drill'), h('div', { class: 'muted' }, 'Pick a school and one of its saved backups. Preview reads the backup and compares it with today. Actually restoring into a spare test copy is done by you outside this screen; record the result here afterwards. The server only accepts a drill for a backup file that exists.')),
    h('div', { class: 'bk-row' }, school, date, h('button', { class: 'btn', type: 'button', onclick: preview }, 'Preview restore')), h('div', { class: 'bk-row' }, outcome, minutes, notes, h('button', { class: 'btn gold', type: 'button', onclick: record }, 'Record drill')), out); fill();
}

function infra({ h, body }) {
  const out = h('div', {});
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminInfraStatus'); const src = (title, s, extra) => h('div', { class: 'bk-card' }, h('b', {}, title + ': '), pill(h, SRC, s.state), s.ageHours !== null ? h('span', { class: 'muted' }, ' (last run ' + s.ageHours + ' hours ago)') : '', s.error ? h('div', { class: 'bk-bad' }, s.error) : '', s.hint ? h('div', {}, s.hint) : '', s.note ? h('div', { class: 'muted' }, s.note) : '', extra || '');
      out.replaceChildren(h('p', { class: 'muted' }, 'Figures are only shown when Google has really supplied them. If a source is not working, nothing is shown in its place.'),
        src('Database and storage use (Google Monitoring)', r.usage), table(h, ['Date', 'Reads', 'Writes', 'Deletes', 'Storage downloaded', 'Storage held'], r.days.slice(0, 14).map((d) => [d.date, String(d.reads), String(d.writes), String(d.deletes), kb(d.sentBytes), kb(d.storageBytes)])),
        src('Cost (Google billing export)', r.cost, h('div', { class: 'muted' }, r.costNote)), r.months.length ? table(h, ['Month', 'Cost so far'], r.months.map((m) => [m.month, m.currency + ' ' + m.cost])) : '',
        src('Health check (every 6 hours)', r.health, h('div', {}, r.health.firestoreMs !== null ? 'Database answered in ' + r.health.firestoreMs + ' ms, file storage in ' + r.health.storageMs + ' ms.' : '', r.health.problems.length ? r.health.problems.map((p) => h('div', { class: 'bk-warn' }, p)) : '')));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  body.replaceChildren(out); load();
}
