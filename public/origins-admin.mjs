// Super Admin: account origins for existing customers (Volume 01 Mark 03, W021-W023). The server does all the work and checks the caller;
// this page only shows it. Order: 1 Inventory → 2 Dry run → 3 Apply (owner, after a backup) → 4 Compare → Undo if needed.
import { app } from './firebase-client.mjs';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
const auth = getAuth(app);
const fn = httpsCallable(getFunctions(app, 'asia-south1'), 'adminAccountOrigins', { timeout: 540000 });
const call = async (action, extra) => (await fn({ action, ...(extra || {}) })).data;
const root = document.getElementById('app');
const h = (tag, attrs = {}, ...kids) => { const el = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v === undefined || v === null || v === false) continue; if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(Infinity)) if (c !== undefined && c !== null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c))); return el; };
const S = { inv: null, plan: null, runs: [], quarantine: [], compare: null, msg: '', busy: '' };
const show = (o) => h('pre', {}, JSON.stringify(o, null, 2));
async function run(label, f) { S.busy = label; S.msg = ''; draw(); try { await f(); } catch (e) { S.msg = (e && e.message) || 'Failed.'; } S.busy = ''; draw(); }
async function refresh() { const [r, q] = await Promise.all([call('runs'), call('quarantine')]); S.runs = r.items || []; S.quarantine = q.items || []; }

function draw() {
  root.replaceChildren(...[
    S.msg ? h('p', { class: 'err', role: 'alert' }, S.msg) : null, S.busy ? h('p', { role: 'status' }, S.busy + '…') : null,
    h('section', { class: 'card' }, h('h2', {}, '1. Inventory (read only)'), h('p', { class: 'mut' }, 'Login methods, roles, memberships, invitations and origins as they are now.'),
      h('button', { class: 'btn', disabled: !!S.busy, onclick: () => run('Counting', async () => { S.inv = await call('inventory'); }) }, 'Run inventory'), S.inv ? show(S.inv) : null),
    h('section', { class: 'card' }, h('h2', {}, '2. Dry run'), h('p', { class: 'mut' }, 'What each login would get. Nothing is written.'),
      h('button', { class: 'btn', disabled: !!S.busy, onclick: () => run('Planning', async () => { S.plan = await call('plan'); }) }, 'Run dry run'),
      S.plan ? [show(S.plan.summary), h('table', {}, h('tr', {}, h('th', {}, 'UID'), h('th', {}, 'Action'), h('th', {}, 'Origin / reason')),
        S.plan.rows.filter((r) => r.action !== 'keep' && r.action !== 'skip').slice(0, 100).map((r) => h('tr', {}, h('td', {}, r.uid), h('td', {}, r.action), h('td', {}, r.origin ? r.origin + ' — ' + r.evidence : r.reason))))] : null),
    h('section', { class: 'card' }, h('h2', {}, '3. Apply (owner only)'), h('p', { class: 'mut' }, 'Writes only missing origins; never overwrites. Try a pilot first (first 5 logins), then all.'),
      h('p', {}, h('label', {}, h('input', { type: 'checkbox', id: 'om-backup' }), 'I have a backup from today (Super Admin → Backup)')),
      h('button', { class: 'btn', disabled: !!S.busy, onclick: () => apply(5) }, 'Pilot: first 5'), h('button', { class: 'btn gold', disabled: !!S.busy, onclick: () => apply(0) }, 'Apply to all')),
    h('section', { class: 'card' }, h('h2', {}, '4. Runs: compare or undo'),
      S.runs.length ? h('table', {}, h('tr', {}, h('th', {}, 'Run'), h('th', {}, 'Written'), h('th', {}, 'Quarantined'), h('th', {}, 'Skipped'), h('th', {}, '')),
        S.runs.map((r) => h('tr', {}, h('td', {}, r.runId + (r.rolledBack ? ' (undone)' : '')), h('td', {}, String(r.written)), h('td', {}, String(r.quarantined)), h('td', {}, String(r.skipped)),
          h('td', {}, h('button', { class: 'btn', disabled: !!S.busy, onclick: () => run('Comparing', async () => { S.compare = await call('compare', { runId: r.runId }); }) }, 'Compare'),
            r.rolledBack ? null : h('button', { class: 'btn', disabled: !!S.busy, onclick: () => { if (confirm('Undo run ' + r.runId + '? Only the origins this run wrote are removed.')) run('Undoing', async () => { const x = await call('rollback', { runId: r.runId }); S.msg = 'Removed ' + x.removed + ' origins.'; await refresh(); }); } }, 'Undo')))))
        : h('p', { class: 'mut' }, 'No runs yet.'),
      S.compare ? [h('p', { class: S.compare.accessUnchanged ? 'ok' : 'err' }, S.compare.accessUnchanged ? 'Access unchanged: every role and login count is the same as before the run.' : 'Changed since the run: ' + S.compare.changed.join(', ') + ' (other activity may explain this).'), show({ changed: S.compare.changed, before: S.compare.before, now: S.compare.now })] : null),
    h('section', { class: 'card' }, h('h2', {}, 'Quarantined logins (' + S.quarantine.length + ')'), h('p', { class: 'mut' }, 'Their access is unchanged. Check the history, then settle each one.'),
      S.quarantine.map((q) => { const sel = h('select', {}, ['tuition', 'coaching', 'exam'].map((o) => h('option', { value: o }, o)));
        return h('p', {}, h('b', {}, q.uid), ' — ', q.reason, ' ', sel, h('button', { class: 'btn', disabled: !!S.busy, onclick: () => run('Saving', async () => { await call('resolve', { uid: q.uid, origin: sel.value }); await refresh(); }) }, 'Set origin')); }))].filter(Boolean));
}
function apply(limit) {
  const backupConfirmed = document.getElementById('om-backup').checked;
  if (!backupConfirmed) { S.msg = 'Tick "I have a backup" first.'; draw(); return; }
  run(limit ? 'Applying the pilot' : 'Applying', async () => { const r = await call('apply', { backupConfirmed, limit }); if (!r.ok) throw new Error(r.error); S.msg = 'Run ' + r.runId + ': ' + r.written + ' written, ' + r.quarantined + ' quarantined, ' + r.skipped + ' already had one.'; await refresh(); });
}
onAuthStateChanged(auth, (u) => { if (!u) { root.replaceChildren(h('p', {}, 'Sign in at ', h('a', { href: '/admin', style: 'color:#e0c070' }, '/admin'), ' first.')); return; } run('Loading', refresh); });
