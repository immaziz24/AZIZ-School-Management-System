// Super Admin quality and releases (Mark 4, batch B3): app errors grouped by problem, the health-check record, and a release register with a before-and-after error comparison.
// Recording a release or a rollback only writes a record here; it never changes the live site. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.ql-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.ql-row input,.ql-row select{min-width:150px}.ql-wrap{overflow-x:auto}.ql-wrap table{width:100%;border-collapse:collapse}.ql-wrap th,.ql-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}'
  + '.ql-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.ql-bad{color:#b3261e}.ql-warn{color:#8a5a00}.ql-ok{color:#1b6b3a}.ql-bar{display:inline-block;background:#c9a24b;height:10px;border-radius:3px;vertical-align:middle}';
const TABS = [['overview', 'Errors and health'], ['releases', 'Releases']];
const KINDS = [['feature', 'New feature'], ['fix', 'Fix'], ['security', 'Security'], ['maintenance', 'Maintenance']];
const ask = (toast, q) => { const v = window.prompt(q + ' (at least 5 characters)', ''); return v && v.trim().length >= 5 ? v.trim() : (v === null ? '' : (toast('Give a reason of at least 5 characters.'), '')); };
const when = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 16).replace('T', ' ') : '');
const table = (h, head, rows) => h('div', { class: 'ql-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing to show.'))])));
const failed = (h, out, e, again) => out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: again }, 'Try again'));

export async function viewQualityTools({ h, show, toast, parts }) {
  let tab = parts[1] || 'overview'; if (!TABS.some(([k]) => k === tab)) tab = 'overview';
  const body = h('div', {}); const tabs = h('div', { class: 'ql-row' }); const state = { data: null };
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => { tab = k; draw(); } }, l))); body.replaceChildren(); ({ overview, releases })[tab]({ h, body, toast, state }); };
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Quality and releases'), h('p', { class: 'muted' }, 'Problems the app caught in people\'s browsers, the server health check, and a register of what was released and when. Recording a release or a rollback only writes a record here. It never changes the live site.'), tabs, body));
  draw();
}

async function load(h, out, state, again) { out.replaceChildren(h('div', { class: 'muted' }, 'Loading...')); try { state.data = await call('adminQualityOverview'); return state.data; } catch (e) { failed(h, out, e, again); return null; } }

function overview({ h, body, state }) {
  const out = h('div', {}); body.replaceChildren(out);
  const run = async () => {
    const r = await load(h, out, state, run); if (!r) return; const e = r.errors; const hl = r.health; const max = Math.max(1, ...e.days.map((d) => d.count));
    out.replaceChildren(h('div', { class: 'ql-card' }, h('b', {}, e.total24 + ' errors in the last 24 hours'), h('div', { class: e.total24 > e.prev24 * 2 && e.total24 >= 20 ? 'ql-bad' : 'muted' }, e.prev24 + ' the day before, ' + e.total7 + ' in the last 7 days.' + (r.truncated ? ' The list was cut at 2000 reports.' : '')),
      h('div', {}, e.days.map((d) => h('div', {}, h('span', { class: 'muted' }, d.date + ' '), h('span', { class: 'ql-bar', style: 'width:' + Math.round((d.count / max) * 200) + 'px' }), ' ' + d.count))), h('div', { class: 'ql-row' }, h('button', { class: 'btn', type: 'button', onclick: run }, 'Refresh'))),
      h('h3', {}, 'Problems, grouped'), table(h, ['Problem', 'Last 24h', '7 days', 'People', 'Schools', 'Where', 'Last seen'], e.groups.map((g) => [g.sample, String(g.count24h), String(g.count), String(g.users), String(g.schools), g.page, when(g.lastMs)])),
      h('h3', {}, 'Server health check'), hl ? h('div', { class: 'ql-card' }, h('b', {}, hl.ok ? 'Last check passed' : 'Last check found a problem'), h('span', { class: 'muted' }, ' (' + when(hl.atMs) + ')'), hl.problems.map((p) => h('div', { class: 'ql-warn' }, p)),
        h('div', {}, hl.uptimePct === null ? 'No history yet.' : hl.uptimePct + '% of the last ' + hl.runs + ' checks passed. Database ' + (hl.avgFirestoreMs === null ? '-' : hl.avgFirestoreMs + ' ms average, ' + hl.maxFirestoreMs + ' ms slowest') + '; file storage ' + (hl.avgStorageMs === null ? '-' : hl.avgStorageMs + ' ms average, ' + hl.maxStorageMs + ' ms slowest') + '.'), h('div', { class: 'muted' }, 'The check runs every 6 hours. An alert appears in Security alerts if it stops running or keeps failing.')) : h('div', { class: 'ql-warn' }, 'The health check has not run yet.'),
      h('p', { class: 'muted' }, r.environments));
  };
  run();
}

function releases({ h, body, toast, state }) {
  const out = h('div', {}); const version = h('input', { type: 'text', maxlength: '30', placeholder: 'Version (for example 2.4.0)' }); const title = h('input', { type: 'text', maxlength: '80', placeholder: 'Title' }); const commit = h('input', { type: 'text', maxlength: '40', placeholder: 'Commit (optional)' });
  const notes = h('input', { type: 'text', maxlength: '1000', placeholder: 'Notes (optional)' }); const kind = h('select', {}, KINDS.map(([k, l]) => h('option', { value: k }, l)));
  const run = async () => {
    const r = await load(h, out, state, run); if (!r) return;
    out.replaceChildren(table(h, ['Release', 'Kind', 'Live since', 'Errors before / after', 'Status', ''], r.releases.map((x) => [h('span', {}, h('b', {}, x.version + ' ' + x.title), x.notes ? h('div', { class: 'muted' }, x.notes) : '', x.commit ? h('div', { class: 'muted' }, 'Commit ' + x.commit) : ''), x.kind, when(x.atMs) + (x.byEmail ? ' by ' + x.byEmail : ''),
      x.covered ? x.before24h + ' / ' + x.after24h + (x.windowOpen ? ' (day not over)' : '') : 'Older than the 7-day error history', x.status === 'rolled-back' ? h('span', { class: 'ql-bad' }, 'Rolled back ' + when(x.rolledBackAtMs) + ': ' + x.rollbackNote) : h('span', { class: 'ql-ok' }, 'Live'),
      x.status === 'live' ? h('button', { class: 'btn sm', type: 'button', onclick: () => rollback(x) }, 'Mark rolled back') : ''])));
  };
  async function add() {
    if (!version.value.trim() || !title.value.trim()) { toast('Give the version and a title.'); return; } try { await call('adminReleaseAdd', { version: version.value.trim(), title: title.value.trim(), kind: kind.value, ...(notes.value.trim() ? { notes: notes.value.trim() } : {}), ...(commit.value.trim() ? { commit: commit.value.trim() } : {}) }); toast('Release recorded.'); version.value = ''; title.value = ''; notes.value = ''; commit.value = ''; run(); } catch (e) { toast(failText(e)); }
  }
  async function rollback(x) {
    if (!window.confirm('Mark ' + x.version + ' as rolled back? This only records it. To undo the code you still revert it in GitHub and redeploy.')) return; const reason = ask(toast, 'Why is this release being rolled back?'); if (!reason) return;
    try { await call('adminReleaseRollback', { releaseId: x.id, reason }); toast('Marked as rolled back.'); run(); } catch (e) { toast(failText(e)); }
  }
  body.replaceChildren(h('div', { class: 'ql-card' }, h('b', {}, 'Record a release'), h('div', { class: 'muted' }, 'Add one line each time you push a version live. The table then shows how many app errors came in the day before and the day after.'), h('div', { class: 'ql-row' }, version, title, kind), h('div', { class: 'ql-row' }, commit, notes, h('button', { class: 'btn gold', type: 'button', onclick: add }, 'Record release'))), out); run();
}
