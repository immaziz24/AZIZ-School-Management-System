// Super Admin (owner): previous year papers. Pick the extracted package folder, dry run, import as hidden drafts with the scans,
// review each question (key, status, explanations, flags, reports) and publish one version at a time after the release checks.
// The server checks the caller and every file again. Only manifest.json, papers/*.json, private/*.json and scans/*.jpg are read;
// Review.html, review/data.js and everything else in the folder are ignored and never uploaded.
import { app } from './firebase-client.mjs';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
const auth = getAuth(app);
const fn = httpsCallable(getFunctions(app, 'asia-south1'), 'adminExamImport', { timeout: 300000 });
const call = async (action, extra) => (await fn({ action, ...(extra || {}) })).data;
const root = document.getElementById('app');
const h = (tag, attrs = {}, ...kids) => { const el = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v === undefined || v === null || v === false) continue; if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'value') el[k] = v; else el.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(Infinity)) if (c !== undefined && c !== null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c))); return el; };
const S = { pack: null, plan: null, msg: '', busy: '', list: null, paper: '', filter: 'all', rows: null, open: null, scan: {}, progress: '' };
async function run(label, f) { S.busy = label; S.msg = ''; draw(); try { await f(); } catch (e) { S.msg = (e && e.message) || 'Failed.'; } S.busy = ''; draw(); }
async function refresh() { S.list = await call('pyqList'); }
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
const KS = { official: 'WBJEEB final key', 'partial-hold': 'Final key, some on hold', provisional: 'Provisional (AZIZ-worked)', aziz: 'AZIZ answer key (with explanations)', 'aziz-hold': 'AZIZ answer key, some on hold' };

// The folder picker gives every file with its path inside the chosen folder. Paths are read relative to the package root.
async function readFolder(files) {
  const full = (f) => (f.webkitRelativePath || f.name); const all = [...files];
  // Works when the owner picks the package folder or the folder above it (a zip often unpacks into a folder of the same name).
  const mf = all.map(full).filter((x) => /(^|\/)manifest\.json$/.test(x)).sort((x, y) => x.split('/').length - y.split('/').length)[0] || '';
  const root = mf.includes('/') ? mf.slice(0, mf.lastIndexOf('/') + 1) : '';
  const rel = (f) => { const x = full(f); return root && x.startsWith(root) ? x.slice(root.length) : x.split('/').slice(1).join('/'); };
  const pick = (re) => all.filter((f) => re.test(rel(f)));
  const man = pick(/^manifest\.json$/)[0]; if (!man) throw new Error('manifest.json was not found. Choose the extracted package folder itself (the one that contains manifest.json, papers, private and scans).');
  const manifest = JSON.parse(await man.text()); const papers = []; const privates = [];
  for (const f of pick(/^papers\/[^/]+\.json$/)) papers.push(JSON.parse(await f.text()));
  for (const f of pick(/^private\/WB-[^/]+\.json$/)) privates.push(JSON.parse(await f.text()));
  const scans = new Map(pick(/^scans\/[0-9a-z]+\/\d{3}\.jpg$/).map((f) => [rel(f), f]));
  const ignored = all.length - 1 - papers.length - privates.length - scans.size;
  S.pack = { manifest, papers, privates, scans, ignored }; S.plan = null;
  S.msg = 'Read ' + papers.length + ' paper file(s), ' + privates.length + ' key file(s) and ' + scans.size + ' picture(s). ' + ignored + ' other file(s) ignored (Review.html and review/data.js are never uploaded).';
}
const payload = () => ({ manifest: S.pack.manifest, papers: S.pack.papers, privates: S.pack.privates, scanPaths: [...S.pack.scans.keys()] });
const b64 = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(new Error('Could not read ' + f.name)); r.readAsDataURL(f); });
async function importAll() {
  const batchId = 'PYQ-' + Date.now().toString(36).toUpperCase(); const a = await call('pyqApply', { batchId, ...payload() });
  if (!a.ok) { S.plan = a; throw new Error('Nothing was imported: fix the problems shown in the dry run.'); }
  const jobs = []; for (const p of S.pack.papers) for (const q of p.questions) if (q.image) jobs.push({ itemId: q.questionId + '-v' + p.version, path: q.image, file: S.pack.scans.get(q.image) });
  let done = 0; const problems = [];
  for (let i = 0; i < jobs.length; i += 30) { const part = jobs.slice(i, i + 30);
    const files = await Promise.all(part.map(async (j) => ({ itemId: j.itemId, path: j.path, data: await b64(j.file) })));
    const r = await call('pyqScans', { batchId, files }); done += r.done; problems.push(...r.problems); S.progress = 'Pictures stored: ' + done + ' of ' + jobs.length; draw(); }
  S.progress = ''; await refresh();
  S.msg = 'Imported as hidden drafts: batch ' + batchId + ', ' + a.questions + ' questions, ' + done + ' picture(s).' + (problems.length ? ' Picture problems: ' + problems.slice(0, 5).join('; ') : '');
}
async function openPaper(id, filter) { S.paper = id; S.filter = filter || S.filter; S.open = null; const r = await call('pyqQuestions', { paperId: id, filter: S.filter }); S.rows = r.rows || []; }
async function openRow(row) { S.open = { ...row, keyDraft: row.key.slice(), reason: '', tx: { en: row.en, bn: row.bn, optionsEn: row.options.map((x) => x.en), optionsBn: row.options.map((x) => x.bn) } }; draw(); if ((row.delivery === 'scan' || row.picture) && !S.scan[row.itemId]) { const r = await call('pyqScan', { itemId: row.itemId }); S.scan[row.itemId] = r.ok ? 'data:' + r.mime + ';base64,' + r.data : 'none'; draw(); } }
async function save() { const o = S.open;
  const txChanged = o.delivery === 'text' && JSON.stringify(o.tx) !== JSON.stringify({ en: o.en, bn: o.bn, optionsEn: o.options.map((x) => x.en), optionsBn: o.options.map((x) => x.bn) });
  const r = await call('pyqEdit', { itemId: o.itemId, explanationEn: o.explanationEn, explanationBn: o.explanationBn, flags: o.flags, reviewed: o.reviewed, ...(txChanged ? { text: o.tx, reason: o.reason } : {}),
    ...(o.keyDraft.join() !== o.key.join() || o.authority !== o.a0 || o.scoring !== o.s0 ? { key: o.keyDraft, authority: o.authority, scoring: o.scoring, reason: o.reason } : {}) });
  if (!r.ok) throw new Error(r.error); S.msg = r.unchanged ? 'Nothing changed.' : 'Saved Q' + o.number + ' (' + r.changed.join(', ') + ').'; await openPaper(S.paper); await refresh(); }
const CHECKS = [['sourcePermission', 'Permission to publish these previous year questions is confirmed.'], ['qrChecked', 'No QR codes or third-party marks are shown: text questions have none, and each diagram picture is checked.'],
  ['keysChecked', 'The answer keys are checked against the WBJEEB final notices (first five keys match the fingerprint; exceptions handled).'], ['subjectReviewed', 'A subject teacher has checked the questions, keys and English notes.'], ['bengaliReviewed', 'A Bengali reviewer has checked the Bengali explanations.']];
function publishDialog(p) {
  const ticks = {}; const dlg = h('dialog', { 'aria-labelledby': 'pub-h' }, h('h2', { id: 'pub-h' }, 'Publish ' + p.title), h('p', { class: 'mut' }, 'Learners will see this version on Previous Year Papers. Tick each check yourself; nothing is ticked for you.'),
    h('div', { class: 'checks' }, CHECKS.map(([k, t]) => h('label', {}, h('input', { type: 'checkbox', onchange: (e) => { ticks[k] = e.target.checked; } }), t))),
    p.keyStatus === 'provisional' ? h('p', { class: 'err' }, 'No final WBJEEB key: learners will see provisional answers and a provisional score only.') : null,
    p.held ? h('p', { class: 'err' }, p.held + ' question(s) are on hold and will not be scored.') : null,
    h('p', {}, h('button', { class: 'btn gold', onclick: () => run('Publishing', async () => { const r = await call('pyqPublish', { paperId: p.id, checks: ticks, confirm: true }); dlg.close(); dlg.remove(); if (!r.ok) throw new Error(r.error); S.msg = 'Published ' + p.title + '.'; await refresh(); }) }, 'Publish this version'),
      h('button', { class: 'btn', onclick: () => { dlg.close(); dlg.remove(); } }, 'Cancel')));
  document.body.append(dlg); dlg.showModal();
}
function draw() {
  const L = S.list || { papers: [], imports: [] }; const o = S.open;
  root.replaceChildren(...[
    S.msg ? h('p', { class: /fail|not|error|nothing was|problem/i.test(S.msg) ? 'err' : 'ok', role: 'status' }, S.msg) : null, S.busy ? h('p', { role: 'status' }, S.busy + '… ' + S.progress) : null,
    h('section', { class: 'card' }, h('h2', {}, '1. Pick the extracted package folder'),
      h('p', { class: 'mut' }, 'Unzip AZIZ_PYQ_TEXT.zip on your computer, outside the project folder. Then choose the AZIZ_PYQ_TEXT folder here. Your browser asks to "upload" it: the files are only read on this page until you press Import.'),
      h('input', { id: 'f-dir', type: 'file', webkitdirectory: true, multiple: true, onchange: (e) => run('Reading', async () => { await readFolder(e.target.files); }) }),
      S.pack ? h('p', { class: 'mut' }, 'Chosen: ' + S.pack.papers.length + ' papers, ' + S.pack.privates.length + ' key files, ' + S.pack.scans.size + ' diagram pictures.') : null),
    S.pack ? h('section', { class: 'card' }, h('h2', {}, '2. Dry run (nothing is saved)'),
      h('button', { class: 'btn', disabled: !!S.busy, onclick: () => run('Checking', async () => { S.plan = await call('pyqDryRun', payload()); }) }, 'Run the dry run'),
      S.plan ? h('table', {}, h('tr', {}, h('th', {}, 'Paper'), h('th', {}, 'Result'), h('th', {}, 'Key'), h('th', {}, 'Held / withdrawn'), h('th', {}, 'Create / same / update')),
        S.plan.papers.map((p) => h('tr', {}, h('td', {}, p.title || p.paperId), h('td', { class: p.ok ? 'ok' : 'err' }, p.ok ? 'Ready' : p.problems.slice(0, 6).join(' · ')), h('td', {}, KS[p.keyStatus] || ''),
          h('td', {}, p.ok ? p.held + ' / ' + p.withdrawn : ''), h('td', {}, p.counts ? p.counts.create + ' / ' + p.counts.same + ' / ' + p.counts.update : '')))) : null,
      S.plan && S.plan.ok ? h('p', {}, h('button', { class: 'btn gold', id: 'pyq-import', disabled: !!S.busy, onclick: () => run('Importing', importAll) }, 'Import all as hidden drafts')) : null) : null,
    h('section', { class: 'card' }, h('h2', {}, '3. Papers'),
      L.papers.length ? h('table', {}, h('tr', {}, ['Paper', 'Status', 'Key', 'Diagram pictures', 'Reviewed', 'Bengali note missing', 'Held / W', 'Flags / reports', ''].map((t) => h('th', {}, t))),
        L.papers.map((p) => h('tr', { class: S.paper === p.id ? 'sel' : '' }, h('td', {}, p.title, h('div', { class: 'mut' }, p.id)), h('td', {}, p.status === 'draft' ? 'Draft (hidden)' : p.status === 'published' ? 'Published ' + when(p.publishedAtMs) : 'Withdrawn'),
          h('td', {}, KS[p.keyStatus] || ''), h('td', { class: p.scans === (p.pictures ?? p.questions) ? 'ok' : 'err' }, p.scans + '/' + (p.pictures ?? p.questions)), h('td', {}, p.reviewed + '/' + p.questions), h('td', {}, String(p.missingBn)),
          h('td', {}, p.held + ' / ' + p.withdrawn), h('td', {}, p.flagged + ' / ' + p.reports),
          h('td', {}, h('button', { class: 'btn', onclick: () => run('Opening', () => openPaper(p.id, 'all')) }, 'Review'),
            p.status !== 'published' ? h('button', { class: 'btn gold', disabled: p.scans !== (p.pictures ?? p.questions), onclick: () => publishDialog(p) }, 'Publish…') : h('button', { class: 'btn', onclick: () => { if (confirm('Withdraw ' + p.title + '? Learners stop seeing it; attempts and scores already made are kept.')) run('Withdrawing', async () => { const r = await call('pyqWithdraw', { paperId: p.id }); if (!r.ok) throw new Error(r.error); await refresh(); }); } }, 'Withdraw')))))
        : h('p', { class: 'mut' }, 'No previous year paper imported yet.'),
      h('p', { class: 'mut' }, 'To preview drafts as a learner: on the Exam Hub papers page add your own email under Preview logins, then open /exam-hub → Previous Year Papers.'),
      L.imports.length ? h('details', {}, h('summary', {}, 'Imports'), h('table', {}, L.imports.map((x) => h('tr', {}, h('td', {}, x.batchId), h('td', {}, when(x.atMs)), h('td', {}, x.papers + ' papers, ' + x.questions + ' questions'),
        h('td', {}, x.undone ? 'Undone' : h('button', { class: 'btn', onclick: () => { if (confirm('Undo ' + x.batchId + '? Only papers that are still drafts are removed, with their keys and scans.')) run('Undoing', async () => { const r = await call('pyqUndo', { batchId: x.batchId }); S.msg = 'Removed ' + r.papers + ' draft paper(s).'; await refresh(); }); } }, 'Undo')))))) : null),
    S.paper && S.rows ? h('section', { class: 'card' }, h('h2', {}, '4. Review ' + S.paper),
      h('p', {}, [['all', 'All'], ['unverified', 'Not reviewed'], ['withdrawn', 'Withdrawn'], ['hold', 'On hold'], ['nobn', 'Missing Bengali'], ['image', 'Image correction'], ['academic', 'Academic flag'], ['reports', 'Learner reports']].map(([k, t]) =>
        h('button', { class: 'btn' + (S.filter === k ? ' gold' : ''), onclick: () => run('Filtering', () => openPaper(S.paper, k)) }, t))),
      h('div', { class: 'rev' }, h('div', {}, h('table', {}, h('tr', {}, ['Q', 'Key', 'Status', 'Bengali', 'Reviewed', 'Notes'].map((t) => h('th', {}, t))),
        S.rows.map((r) => h('tr', { class: 'row' + (o && o.itemId === r.itemId ? ' sel' : ''), onclick: () => run('Opening', () => openRow({ ...r, a0: r.authority, s0: r.scoring })) }, h('td', {}, String(r.number)), h('td', {}, r.key.join('') || r.sourceCode || '—'),
          h('td', {}, r.authority + ' · ' + r.scoring), h('td', {}, r.explanationBn ? '✓' : '—'), h('td', {}, r.reviewed ? '✓' : ''),
          h('td', {}, Object.entries(r.flags).filter(([, v]) => v).map(([k]) => h('span', { class: 'pill' }, k)), r.edited ? h('span', { class: 'pill' }, 'edited ' + r.edited) : null, r.reports.length ? h('span', { class: 'pill' }, r.reports.length + ' report(s)') : null))))),
        o ? h('div', {}, h('h3', {}, 'Question ' + o.number),
          o.delivery === 'text' ? h('div', { class: 'tx' }, h('p', {}, h('b', {}, 'Question (English) — as printed'), h('textarea', { oninput: (e) => { o.tx.en = e.target.value; } }, o.tx.en)),
            ['A', 'B', 'C', 'D'].map((x, j) => h('p', {}, h('label', {}, x + ' ', h('input', { type: 'text', style: 'width:90%', value: o.tx.optionsEn[j] || '', oninput: (e) => { o.tx.optionsEn[j] = e.target.value; } })))),
            h('p', {}, h('b', {}, 'প্রশ্ন (Bengali) — leave empty for English-only sections'), h('textarea', { lang: 'bn', oninput: (e) => { o.tx.bn = e.target.value; } }, o.tx.bn)),
            ['A', 'B', 'C', 'D'].map((x, j) => h('p', {}, h('label', {}, x + ' ', h('input', { type: 'text', lang: 'bn', style: 'width:90%', value: o.tx.optionsBn[j] || '', oninput: (e) => { o.tx.optionsBn[j] = e.target.value; } })))),
            h('p', { class: 'mut' }, 'Wording changes need a reason below (for example: typo checked against the printed paper) and are kept in the history' + (o.textEdits ? ' (' + o.textEdits + ' so far)' : '') + '.')) : null,
          o.delivery === 'scan' || o.picture ? (S.scan[o.itemId] && S.scan[o.itemId] !== 'none' ? h('img', { src: S.scan[o.itemId], alt: 'Question ' + o.number + (o.delivery === 'scan' ? ' scan' : ' diagram') }) : h('p', { class: 'mut' }, S.scan[o.itemId] === 'none' ? 'No picture stored.' : 'Loading picture…')) : null,
          h('p', {}, 'Key: ', ['A', 'B', 'C', 'D'].map((x) => h('label', {}, h('input', { type: 'checkbox', checked: o.keyDraft.includes(x), onchange: (e) => { o.keyDraft = e.target.checked ? [...o.keyDraft, x].sort() : o.keyDraft.filter((y) => y !== x); } }), x)),
            o.original ? h('span', { class: 'mut' }, ' · imported as ' + (o.original.correctOptionIds.join('') || o.original.sourceCode || '—') + ' (' + o.original.authority + ')') : null),
          h('p', {}, h('label', {}, 'Authority ', h('select', { onchange: (e) => { o.authority = e.target.value; } }, ['board_final', 'aziz', 'editorial', 'withdrawn', 'unresolved'].map((x) => h('option', { value: x, selected: o.authority === x }, x)))),
            ' ', h('label', {}, 'Scoring ', h('select', { onchange: (e) => { o.scoring = e.target.value; } }, ['normal', 'hold', 'credit_all', 'pending_policy'].map((x) => h('option', { value: x, selected: o.scoring === x }, x))))),
          h('p', {}, h('label', { style: 'display:block' }, 'Reason for a key, status or wording change (kept with the history)'), h('input', { type: 'text', style: 'width:100%', oninput: (e) => { o.reason = e.target.value; } })),
          h('p', {}, h('b', {}, 'AZIZ teaching note (English)'), h('textarea', { oninput: (e) => { o.explanationEn = e.target.value; } }, o.explanationEn)),
          h('p', {}, h('b', {}, 'বাংলা ব্যাখ্যা (Bengali)'), h('textarea', { lang: 'bn', oninput: (e) => { o.explanationBn = e.target.value; } }, o.explanationBn)),
          h('p', {}, ['image', 'academic', 'bengali', 'qr'].map((k) => h('label', {}, h('input', { type: 'checkbox', checked: !!o.flags[k], onchange: (e) => { o.flags = { ...o.flags, [k]: e.target.checked }; } }), { image: 'Image needs correction', academic: 'Academic flag', bengali: 'Bengali needs work', qr: 'QR / mark to mask' }[k])), ' ',
            h('label', {}, h('input', { type: 'checkbox', checked: o.reviewed, onchange: (e) => { o.reviewed = e.target.checked; } }), 'Reviewed')),
          h('p', {}, h('button', { class: 'btn gold', onclick: () => run('Saving', save) }, 'Save'), h('button', { class: 'btn', onclick: () => { S.open = null; draw(); } }, 'Close')),
          o.reports.length ? h('div', {}, h('h3', {}, 'Learner reports'), o.reports.map((r) => h('p', {}, when(r.atMs) + ' — ' + r.text + ' ', h('button', { class: 'btn', onclick: () => run('Closing', async () => { await call('pyqCloseReport', { reportId: r.id }); await openPaper(S.paper); S.open = null; await refresh(); }) }, 'Mark handled')))) : null,
          o.revisions.length ? h('details', {}, h('summary', {}, 'History (' + o.edited + ' edit(s))'), o.revisions.map((v) => h('p', { class: 'mut' }, when(v.atMs) + ' · ' + v.by + ' · ' + (v.reason || 'no reason') + ' · changed ' + Object.keys(v.before).join(', ')))) : null) : h('p', { class: 'mut' }, 'Choose a question to review it.'))) : null,
  ].filter(Boolean));
}
onAuthStateChanged(auth, (u) => { if (!u) { root.replaceChildren(h('p', {}, 'Sign in at ', h('a', { href: '/admin', style: 'color:#e0c070' }, '/admin'), ' first.')); return; } run('Loading', refresh); });
