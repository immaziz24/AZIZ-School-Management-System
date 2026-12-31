// Super Admin (owner): import practice papers as hidden drafts, undo a batch, choose preview logins. The server checks the caller
// and every file again; this page only reads the files you pick on your own computer and shows the results.
import { app } from './firebase-client.mjs';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
const auth = getAuth(app);
const fn = httpsCallable(getFunctions(app, 'asia-south1'), 'adminExamImport', { timeout: 300000 });
const call = async (action, extra) => (await fn({ action, ...(extra || {}) })).data;
const root = document.getElementById('app');
const h = (tag, attrs = {}, ...kids) => { const el = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v === undefined || v === null || v === false) continue; if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(Infinity)) if (c !== undefined && c !== null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c))); return el; };
const S = { pairs: [], plan: {}, msg: '', busy: '', list: null, prev: [], done: {} };
async function run(label, f) { S.busy = label; S.msg = ''; draw(); try { await f(); } catch (e) { S.msg = (e && e.message) || 'Failed.'; } S.busy = ''; draw(); }
async function refresh() { const [l, p] = await Promise.all([call('list'), call('previewers')]); S.list = l; S.prev = p.previewers || []; }

async function readFiles(files) {
  const papers = {}; const keys = {}; const bad = [];
  for (const f of files) { if (!/\.json$/i.test(f.name) || /manifest|validation/i.test(f.name)) continue;
    try { const j = JSON.parse(await f.text()); const k = j.paperId + ' v' + j.version; if (Array.isArray(j.questions)) papers[k] = j; else if (Array.isArray(j.solutions)) keys[k] = j; else bad.push(f.name); } catch { bad.push(f.name); } }
  S.pairs = Object.keys({ ...papers, ...keys }).sort().map((k) => ({ k, paper: papers[k], private: keys[k] })); S.plan = {}; S.done = {};
  S.msg = S.pairs.length + ' paper(s) found.' + (bad.length ? ' Not understood: ' + bad.join(', ') : '');
}
function draw() {
  const allOk = S.pairs.length && S.pairs.every((p) => S.plan[p.k] && S.plan[p.k].ok);
  root.replaceChildren(
    S.msg ? h('p', { class: /fail|not|error|only/i.test(S.msg) ? 'err' : 'ok', role: 'status' }, S.msg) : null, S.busy ? h('p', { role: 'status' }, S.busy + '…') : null,
    h('section', { class: 'card' }, h('h2', {}, '1. Pick the files'),
      h('p', { class: 'mut' }, 'Unzip the package on your computer, open it, and select all the files inside both folders "papers" and "private" (40 files for 20 papers).'),
      h('input', { type: 'file', multiple: true, accept: '.json,application/json', 'aria-label': 'Paper and key files', onchange: (e) => run('Reading', async () => { await readFiles([...e.target.files]); }) })),
    S.pairs.length ? h('section', { class: 'card' }, h('h2', {}, '2. Dry run (nothing is saved)'),
      h('button', { class: 'btn', disabled: !!S.busy, onclick: () => run('Checking', async () => { for (const p of S.pairs) { S.plan[p.k] = p.paper && p.private ? await call('dryRun', { paper: p.paper, private: p.private }) : { ok: false, problems: [p.paper ? 'Its key file is missing.' : 'Its paper file is missing.'] }; draw(); } }) }, 'Run dry run'),
      h('table', {}, h('tr', {}, h('th', {}, 'Paper'), h('th', {}, 'Result'), h('th', {}, 'New / same / changed')),
        S.pairs.map((p) => { const r = S.plan[p.k]; return h('tr', {}, h('td', {}, p.k), h('td', { class: r ? (r.ok ? 'ok' : 'err') : '' }, r ? (r.ok ? (S.done[p.k] ? 'Imported' : 'Ready') : r.problems.join(' · ')) : '—'),
          h('td', {}, r && r.counts ? r.counts.create + ' / ' + r.counts.same + ' / ' + r.counts.update : '')); }))) : null,
    S.pairs.length ? h('section', { class: 'card' }, h('h2', {}, '3. Import as hidden drafts'), h('p', { class: 'mut' }, 'Stores the papers as drafts that no learner can see. A released paper is never overwritten. You can undo the whole import below.'),
      h('button', { class: 'btn gold', disabled: !!S.busy || !allOk, onclick: () => run('Importing', async () => { const batchId = 'IMP-' + Date.now().toString(36).toUpperCase();
        for (const p of S.pairs) { const r = await call('apply', { batchId, paper: p.paper, private: p.private }); if (!r.ok) throw new Error(p.k + ': ' + r.problems.join(' · ')); S.done[p.k] = true; draw(); }
        S.msg = 'Imported ' + S.pairs.length + ' paper(s) as drafts in batch ' + batchId + '.'; await refresh(); }) }, allOk ? 'Import ' + S.pairs.length + ' paper(s) as drafts' : 'Run the dry run until every paper is Ready')) : null,
    h('section', { class: 'card' }, h('h2', {}, 'Imports'), S.list && S.list.imports.length ? h('table', {}, h('tr', {}, h('th', {}, 'Batch'), h('th', {}, 'Papers'), h('th', {}, 'Questions'), h('th', {}, '')),
      S.list.imports.map((x) => h('tr', {}, h('td', {}, x.batchId + (x.undone ? ' (undone)' : '')), h('td', {}, String(x.papers)), h('td', {}, String(x.questions)),
        h('td', {}, x.undone ? '' : h('button', { class: 'btn', disabled: !!S.busy, onclick: () => { if (confirm('Undo ' + x.batchId + '? Its draft papers, questions and keys are deleted. Released papers are never touched.')) run('Undoing', async () => { const r = await call('undo', { batchId: x.batchId }); S.msg = 'Removed ' + r.removed + ' records.'; await refresh(); }); } }, 'Undo')))))
      : h('p', { class: 'mut' }, 'No import yet.'),
      S.list ? h('p', { class: 'mut' }, 'Draft papers stored: ' + S.list.drafts.length + (S.list.drafts.length ? ' (' + S.list.drafts.map((x) => x.title).join(', ') + ')' : '')) : null),
    h('section', { class: 'card' }, h('h2', {}, 'Preview logins'), h('p', { class: 'mut' }, 'These Exam Hub logins see the draft papers under Full Mock Tests → "Draft preview" and can take them. A preview is never ranked and never counts in results.'),
      S.prev.length ? h('ul', {}, S.prev.map((x) => h('li', {}, x.email + ' ', h('button', { class: 'btn', disabled: !!S.busy, onclick: () => run('Saving', async () => { const r = await call('setPreview', { email: x.email, on: false }); S.prev = r.previewers || []; }) }, 'Remove')))) : h('p', { class: 'mut' }, 'Nobody yet.'),
      (() => { const inp = h('input', { type: 'email', placeholder: 'Email of an Exam Hub login', 'aria-label': 'Email of an Exam Hub login', style: 'min-width:280px' });
        return h('p', {}, inp, ' ', h('button', { class: 'btn', disabled: !!S.busy, onclick: () => run('Saving', async () => { const r = await call('setPreview', { email: inp.value, on: true }); if (!r.ok) throw new Error(r.error); S.prev = r.previewers || []; S.msg = 'Preview switched on for ' + inp.value + '.'; }) }, 'Add')); })()));
}
onAuthStateChanged(auth, (u) => { if (!u) { root.replaceChildren(h('p', {}, 'Sign in at ', h('a', { href: '/admin', style: 'color:#e0c070' }, '/admin'), ' first.')); return; } run('Loading', refresh); });
