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
const S = { pairs: [], plan: {}, msg: '', busy: '', list: null, prev: [], done: {}, papers: {}, keys: {}, sel: {} };
async function run(label, f) { S.busy = label; S.msg = ''; draw(); try { await f(); } catch (e) { S.msg = (e && e.message) || 'Failed.'; } S.busy = ''; draw(); }
async function refresh() { const [l, p] = await Promise.all([call('list'), call('previewers')]); S.list = l; S.prev = p.previewers || []; }

// Two boxes (owner, 31 Dec 2026): a browser picks files from one folder at a time, so papers and keys are chosen separately.
// Picking again adds to what is already chosen; a file of the wrong kind is reported, never guessed.
async function readFiles(files, want) {
  const bad = []; let added = 0;
  for (const f of files) { if (!/\.json$/i.test(f.name) || /manifest|validation/i.test(f.name)) continue;
    try { const j = JSON.parse(await f.text()); const k = j.paperId + ' v' + j.version;
      if (want === 'paper' && Array.isArray(j.questions)) { S.papers[k] = j; added += 1; } else if (want === 'key' && Array.isArray(j.solutions)) { S.keys[k] = j; added += 1; }
      else bad.push(f.name + (Array.isArray(j.solutions) ? ' (a key file: put it in the Key files box)' : Array.isArray(j.questions) ? ' (a paper file: put it in the Paper files box)' : '')); } catch { bad.push(f.name); } }
  S.pairs = Object.keys({ ...S.papers, ...S.keys }).sort().map((k) => ({ k, paper: S.papers[k], private: S.keys[k] })); S.plan = {}; S.done = {};
  const np = Object.keys(S.papers).length; const nk = Object.keys(S.keys).length;
  S.msg = (want === 'paper' ? added + ' paper file(s) added. ' : added + ' key file(s) added. ') + 'Chosen: ' + np + ' paper file(s), ' + nk + ' key file(s).' + (bad.length ? ' Not used: ' + bad.join(', ') : '');
}
function draw() {
  const allOk = S.pairs.length && S.pairs.every((p) => S.plan[p.k] && S.plan[p.k].ok);
  root.replaceChildren(...[
    S.msg ? h('p', { class: /fail|not|error|only/i.test(S.msg) ? 'err' : 'ok', role: 'status' }, S.msg) : null, S.busy ? h('p', { role: 'status' }, S.busy + '…') : null,
    h('section', { class: 'card' }, h('h2', {}, '1. Pick the files'),
      h('p', { class: 'mut' }, 'Unzip the package on your computer (not inside the project folder). In each box, open the folder named and select all its files (Ctrl+A).'),
      h('p', {}, h('label', { for: 'f-papers', style: 'display:block;font-weight:700;margin-bottom:.3rem' }, 'Paper files — the "papers" folder (any number, up to 100 papers or more)'),
        h('input', { id: 'f-papers', type: 'file', multiple: true, accept: '.json,application/json', onchange: (e) => run('Reading', async () => { await readFiles([...e.target.files], 'paper'); }) })),
      h('p', {}, h('label', { for: 'f-keys', style: 'display:block;font-weight:700;margin-bottom:.3rem' }, 'Key files — the "private" folder (one key file for each paper)'),
        h('input', { id: 'f-keys', type: 'file', multiple: true, accept: '.json,application/json', onchange: (e) => run('Reading', async () => { await readFiles([...e.target.files], 'key'); }) })),
      h('p', { class: 'mut' }, 'Chosen: ' + Object.keys(S.papers).length + ' paper file(s), ' + Object.keys(S.keys).length + ' key file(s).')),
    S.pairs.length ? h('section', { class: 'card' }, h('h2', {}, '2. Dry run (nothing is saved)'),
      h('button', { class: 'btn', disabled: !!S.busy, onclick: () => run('Checking', async () => { for (const p of S.pairs) { S.plan[p.k] = p.paper && p.private ? await call('dryRun', { paper: p.paper, private: p.private }) : { ok: false, problems: [p.paper ? 'Its key file is missing.' : 'Its paper file is missing.'] }; draw(); } }) }, 'Run dry run'),
      h('table', {}, h('tr', {}, h('th', {}, 'Paper'), h('th', {}, 'Result'), h('th', {}, 'New / same / changed')),
        S.pairs.map((p) => { const r = S.plan[p.k]; return h('tr', {}, h('td', {}, p.k), h('td', { class: r ? (r.ok ? 'ok' : 'err') : '' }, r ? (r.ok ? (S.done[p.k] ? 'Imported' : 'Ready') : r.problems.join(' · ')) : '—'),
          h('td', {}, r && r.counts ? r.counts.create + ' / ' + r.counts.same + ' / ' + r.counts.update : '')); }))) : null,
    S.pairs.length ? h('section', { class: 'card' }, h('h2', {}, '3. Import as hidden drafts'), h('p', { class: 'mut' }, 'Stores the papers as drafts that no learner can see. A released paper is never overwritten. You can undo the whole import below.'),
      h('button', { class: 'btn gold', disabled: !!S.busy || !allOk, onclick: () => run('Importing', async () => { const batchId = 'IMP-' + Date.now().toString(36).toUpperCase();
        for (const p of S.pairs) { const r = await call('apply', { batchId, paper: p.paper, private: p.private }); if (!r.ok) throw new Error(p.k + ': ' + r.problems.join(' · ')); S.done[p.k] = true; draw(); }
        S.msg = 'Imported ' + S.pairs.length + ' paper(s) as drafts in batch ' + batchId + '.'; await refresh(); }) }, allOk ? 'Import ' + S.pairs.length + ' paper(s) as drafts' : 'Run the dry run until every paper is Ready')) : null,
    // Owner decision 31 Dec 2026: release papers to every Exam Hub learner (labelled "under review"), withdraw again, open new tests.
    S.list ? h('section', { class: 'card' }, h('h2', {}, '4. Release to learners'),
      h('p', { class: 'mut' }, 'Released papers appear for every Exam Hub learner under Full Mock Tests, labelled "under review" until your teacher and Bengali reviewer have checked them. Their questions also feed subject, chapter, daily and custom tests. Withdraw hides a paper again; attempts and scores already made are kept.'),
      h('p', {}, h('b', {}, 'New tests: '), S.list.startsOpen ? h('span', { class: 'ok' }, 'OPEN — learners can start tests') : h('span', { class: 'err' }, 'CLOSED — learners cannot start tests'), ' ',
        h('button', { class: S.list.startsOpen ? 'btn' : 'btn gold', disabled: !!S.busy, onclick: () => run('Saving', async () => { await call('setStarts', { open: !S.list.startsOpen }); await refresh(); S.msg = S.list.startsOpen ? 'New tests are open for learners.' : 'New tests are closed. Running tests can still be finished.'; }) }, S.list.startsOpen ? 'Close new tests' : 'Open new tests')),
      h('table', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Paper'), h('th', {}, 'Status'), h('th', {}, 'Questions')),
        S.list.papers.map((x) => h('tr', {}, h('td', {}, h('input', { type: 'checkbox', 'aria-label': 'Choose ' + x.title, checked: !!S.sel[x.id], onchange: (e) => { S.sel[x.id] = e.target.checked; } })),
          h('td', {}, x.title + ' (' + x.id + ')'), h('td', { class: x.status === 'published' ? 'ok' : '' }, x.status === 'published' ? 'Released' + (x.underReview ? ' · under review' : '') : x.status === 'withdrawn' ? 'Withdrawn' : 'Draft (hidden)'), h('td', {}, String(x.questions))))),
      h('div', {}, h('button', { class: 'btn gold', disabled: !!S.busy, onclick: () => { const ids = S.list.papers.filter((x) => S.sel[x.id] && x.status !== 'published').map((x) => x.id); if (!ids.length) { S.msg = 'Tick the papers to release first.'; draw(); return; }
          if (confirm('Release ' + ids.length + ' paper(s) to every Exam Hub learner?')) run('Releasing', async () => { const r = await call('release', { paperIds: ids }); S.sel = {}; await refresh(); S.msg = 'Released ' + r.done.length + ' paper(s).' + (r.skipped.length ? ' Skipped: ' + r.skipped.join(', ') : ''); }); } }, 'Release ticked'),
        h('button', { class: 'btn', disabled: !!S.busy, onclick: () => { const ids = S.list.papers.filter((x) => x.status !== 'published').map((x) => x.id); if (!ids.length) { S.msg = 'Every paper is already released.'; draw(); return; }
          if (confirm('Release all ' + ids.length + ' unreleased paper(s) to every Exam Hub learner?')) run('Releasing', async () => { const r = await call('release', { paperIds: ids }); await refresh(); S.msg = 'Released ' + r.done.length + ' paper(s).'; }); } }, 'Release all'),
        h('button', { class: 'btn', disabled: !!S.busy, onclick: () => { const ids = S.list.papers.filter((x) => S.sel[x.id] && x.status === 'published').map((x) => x.id); if (!ids.length) { S.msg = 'Tick released papers to withdraw.'; draw(); return; }
          run('Withdrawing', async () => { const r = await call('withdraw', { paperIds: ids }); S.sel = {}; await refresh(); S.msg = 'Withdrew ' + r.done.length + ' paper(s).'; }); } }, 'Withdraw ticked'))) : null,
    h('section', { class: 'card' }, h('h2', {}, 'Imports'), S.list && S.list.imports.length ? h('table', {}, h('tr', {}, h('th', {}, 'Batch'), h('th', {}, 'Papers'), h('th', {}, 'Questions'), h('th', {}, '')),
      S.list.imports.map((x) => h('tr', {}, h('td', {}, x.batchId + (x.undone ? ' (undone)' : '')), h('td', {}, String(x.papers)), h('td', {}, String(x.questions)),
        h('td', {}, x.undone ? '' : h('button', { class: 'btn', disabled: !!S.busy, onclick: () => { if (confirm('Undo ' + x.batchId + '? Its draft papers, questions and keys are deleted. Released papers are never touched.')) run('Undoing', async () => { const r = await call('undo', { batchId: x.batchId }); S.msg = 'Removed ' + r.removed + ' records.'; await refresh(); }); } }, 'Undo')))))
      : h('p', { class: 'mut' }, 'No import yet.'),
      S.list ? h('p', { class: 'mut' }, 'Draft papers stored: ' + S.list.drafts.length + (S.list.drafts.length ? ' (' + S.list.drafts.map((x) => x.title).join(', ') + ')' : '')) : null),
    h('section', { class: 'card' }, h('h2', {}, 'Preview logins'), h('p', { class: 'mut' }, 'These Exam Hub logins see the draft papers under Full Mock Tests → "Draft preview" and can take them. A preview is never ranked and never counts in results.'),
      S.prev.length ? h('ul', {}, S.prev.map((x) => h('li', {}, x.email + ' ', h('button', { class: 'btn', disabled: !!S.busy, onclick: () => run('Saving', async () => { const r = await call('setPreview', { email: x.email, on: false }); S.prev = r.previewers || []; }) }, 'Remove')))) : h('p', { class: 'mut' }, 'Nobody yet.'),
      (() => { const inp = h('input', { type: 'email', placeholder: 'Email of an Exam Hub login', 'aria-label': 'Email of an Exam Hub login', style: 'min-width:280px' });
        return h('p', {}, inp, ' ', h('button', { class: 'btn', disabled: !!S.busy, onclick: () => run('Saving', async () => { const r = await call('setPreview', { email: inp.value, on: true }); if (!r.ok) throw new Error(r.error); S.prev = r.previewers || []; S.msg = 'Preview switched on for ' + inp.value + '.'; }) }, 'Add')); })())].filter(Boolean));
}
onAuthStateChanged(auth, (u) => { if (!u) { root.replaceChildren(h('p', {}, 'Sign in at ', h('a', { href: '/admin', style: 'color:#e0c070' }, '/admin'), ' first.')); return; } run('Loading', refresh); });
