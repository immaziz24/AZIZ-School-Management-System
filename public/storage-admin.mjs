// Super Admin storage tools (Mark 3, batch B8): what each school really stores, set against its allowance, with the gap between what it reports and what is counted,
// storage requests approved or rejected on the server, and a dry run of the retention policy that never deletes anything. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.sm-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.sm-wrap{overflow-x:auto}.sm-wrap table{width:100%;border-collapse:collapse}.sm-wrap th,.sm-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}'
  + '.sm-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.sm-bar{height:8px;border-radius:4px;background:#ddd;overflow:hidden;min-width:90px}.sm-bar i{display:block;height:100%;background:#1b6b3a}.sm-bad{color:#b3261e}.sm-warn{color:#8a5a00}.sm-ok{color:#1b6b3a}';
const TABS = [['overview', 'Schools and storage'], ['requests', 'Storage requests'], ['addons', 'Add-ons and billing'], ['retention', 'Retention (dry run)']];
const mbText = (mb) => { const n = Number(mb) || 0; return n >= 1024 ? Math.round((n / 1024) * 100) / 100 + ' GB' : Math.round(n * 100) / 100 + ' MB'; };
const when = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().replace('T', ' ').slice(0, 16) + ' IST' : 'Never counted');
const ask = (toast, q) => 'Super Admin action: ' + String(q).replace(/\?$/, '').slice(0, 180);
const table = (h, head, rows) => h('div', { class: 'sm-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing to show.'))])));
const LEVEL = { over: ['sm-bad', 'Over its limit'], high: ['sm-bad', 'Almost full'], warn: ['sm-warn', 'Getting full'], ok: ['sm-ok', 'Fine'], none: ['muted', 'No limit set'] };
const RECON = { match: 'Matches', 'more-stored-than-reported': 'More stored than the school reports', 'less-stored-than-reported': 'Less stored than the school reports', 'not-measured': 'Not counted yet' };
const bar = (h, pct) => h('div', { class: 'sm-bar' }, h('i', { style: 'width:' + Math.max(0, Math.min(100, Number(pct) || 0)) + '%;background:' + ((Number(pct) || 0) >= 90 ? '#b3261e' : (Number(pct) || 0) >= 80 ? '#c88a00' : '#1b6b3a') }));

export async function viewStorageTools({ h, show, toast, parts }) {
  let tab = parts[1] || 'overview'; if (!TABS.some(([k]) => k === tab)) tab = 'overview';
  const body = h('div', {}); const tabs = h('div', { class: 'sm-row' });
  const go = (k) => { tab = k; draw(); };
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => go(k) }, l))); body.replaceChildren(); ({ overview, requests, addons, retention })[tab]({ h, body, toast, go }); };
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Storage tools'), h('p', { class: 'muted' }, 'Counted from the real files in the cloud bucket, once a night and whenever you press Count. Nothing here deletes a file or a record. Every change to a school\'s allowance is written to the audit log with who made it.'), tabs, body));
  draw();
}

function overview({ h, body, toast }) {
  const out = h('div', {});
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminStorageOverview'); const t = r.totals;
      out.replaceChildren(h('div', { class: 'sm-card' }, h('b', {}, t.schools + ' schools, ' + mbText(t.allocatedMb) + ' allowed, ' + mbText(t.usedMb) + ' in use'),
        h('div', {}, t.over + ' over the limit, ' + t.high + ' almost full, ' + t.warn + ' getting full. ' + t.notMeasured + ' never counted, ' + t.stale + ' counted more than 7 days ago, ' + t.mismatched + ' where the school\'s own figure is wrong.'),
        h('div', { class: 'muted' }, 'Whole bucket (yesterday): ' + mbText(t.bucketMb) + '. Counted for schools: ' + mbText(t.measuredMb) + '. Backups: ' + mbText(t.backupMb) + (t.unaccountedMb === null ? '.' : '. Not accounted for: ' + mbText(t.unaccountedMb) + '.') + (r.truncated ? ' Only the first 500 schools are shown.' : '')),
        h('div', { class: 'sm-row' }, h('button', { class: 'btn gold', type: 'button', onclick: () => count('') }, 'Count the 25 oldest'), h('button', { class: 'btn', type: 'button', onclick: load }, 'Refresh'))),
        table(h, ['School', 'Use against allowance', 'Level', 'Counted', 'Checked', ''], r.rows.map((x) => [h('span', {}, h('b', {}, x.name || x.schoolId), h('div', { class: 'muted' }, x.schoolId + ' - ' + (x.plan || 'no plan'))),
          h('span', {}, mbText(x.usedMb) + (x.limitMb ? ' of ' + mbText(x.limitMb) + ' (' + x.pct + '%)' : ''), bar(h, x.pct), h('div', { class: 'muted' }, 'Source: ' + ({ measured: 'files counted', reported: 'school report', typed: 'typed-in figure', none: 'nothing yet' }[x.source] || ''))),
          h('span', { class: LEVEL[x.level][0] }, LEVEL[x.level][1], x.changed ? h('div', { class: 'muted' }, 'Was: ' + (LEVEL[x.prevLevel] ? LEVEL[x.prevLevel][1] : x.prevLevel)) : ''),
          h('span', {}, x.measuredMb === null ? 'Not counted yet' : mbText(x.measuredMb) + ' in ' + Object.values(x.folders || {}).reduce((s, f) => s + (Number(f.files) || 0), 0) + ' files', h('div', { class: x.stale ? 'sm-warn' : 'muted' }, when(x.measuredMs) + (x.truncated ? ' (list cut short)' : '')), x.backupMb ? h('div', { class: 'muted' }, 'Backups ' + mbText(x.backupMb)) : ''),
          h('span', { class: x.reconcile.state === 'match' || x.reconcile.state === 'not-measured' ? 'muted' : 'sm-warn' }, RECON[x.reconcile.state] || '', x.reconcile.state === 'match' || x.reconcile.state === 'not-measured' ? '' : h('div', { class: 'muted' }, 'Difference ' + mbText(Math.abs(x.reconcile.diffMb)))),
          h('span', { class: 'sm-row' }, h('button', { class: 'btn sm', type: 'button', onclick: () => count(x.schoolId) }, 'Count'), h('button', { class: 'btn sm', type: 'button', onclick: () => allocate(x) }, 'Set allowance'),
            x.measuredMs && !x.truncated && !x.stale && (x.reconcile.state === 'more-stored-than-reported' || x.reconcile.state === 'less-stored-than-reported') ? h('button', { class: 'btn sm', type: 'button', onclick: () => sync(x) }, 'Use counted figure') : '')])));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  async function count(schoolId) { toast('Counting files...'); try { const r = await call('adminStorageMeasure', schoolId ? { schoolId } : {}); toast('Counted ' + r.rows.length + ' school(s).'); } catch (e) { toast(failText(e)); } load(); }
  async function sync(x) {
    if (!window.confirm((x.name || x.schoolId) + ' reports ' + mbText(x.reportedMb) + ' but ' + mbText(x.measuredMb) + ' is counted. Change the reported figure to the counted one? Files are not touched.')) return; const reason = ask(toast, 'Why correct the reported figure?'); if (!reason) return;
    try { const r = await call('adminStorageSyncReported', { schoolId: x.schoolId, reason }); toast('Reported figure changed from ' + mbText(r.before) + ' to ' + mbText(r.after) + '.'); } catch (e) { toast(failText(e)); } load();
  }
  async function allocate(x) {
    const v = window.prompt('New allowance for ' + (x.name || x.schoolId) + ' in MB (now ' + x.limitMb + ' MB, uses ' + x.usedMb + ' MB). 0 means no limit.', String(x.limitMb)); if (v === null) return;
    const mb = Number(v.trim()); if (v.trim() === '' || !Number.isInteger(mb) || mb < 0) { toast('Type a whole number of MB, 0 or more.'); return; } const reason = ask(toast, 'Why change the allowance?'); if (!reason) return;
    const send = async (confirmBelowUse) => call('adminStorageAllocate', { schoolId: x.schoolId, storageMb: mb, reason, ...(confirmBelowUse ? { confirmBelowUse: true } : {}) });
    try { await send(false); toast('Allowance set to ' + mbText(mb) + '.'); } catch (e) {
      if (e && e.code === 'functions/failed-precondition' && /already uses/.test(String(e.message))) { if (window.confirm(failText(e) + '\n\nSet it anyway?')) { try { await send(true); toast('Allowance set to ' + mbText(mb) + '.'); } catch (e2) { toast(failText(e2)); } } } else toast(failText(e));
    } load();
  }
  body.replaceChildren(out); load();
}

function requests({ h, body, toast }) {
  const out = h('div', {});
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminStorageOverview'); const names = Object.fromEntries(r.rows.map((x) => [x.schoolId, x.name || x.schoolId]));
      out.replaceChildren(h('div', { class: 'sm-card' }, h('b', {}, r.requests.length + ' request(s) waiting'), h('div', { class: 'muted' }, 'Approving adds the space to the school\'s allowance. Type a price to raise an invoice the school can see; leave it empty to give the space free.')),
        table(h, ['School', 'Asked for', 'Note', 'Date', ''], r.requests.map((q) => [h('span', {}, h('b', {}, names[q.schoolId] || q.schoolId), h('div', { class: 'muted' }, q.id)), mbText(q.mb), q.note || '', q.createdOn,
          h('span', { class: 'sm-row' }, h('button', { class: 'btn sm gold', type: 'button', onclick: () => decide(q, 'approved') }, 'Approve'), h('button', { class: 'btn sm red', type: 'button', onclick: () => decide(q, 'rejected') }, 'Reject'))])));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  async function decide(q, decision) {
    let priceInr; let reply = '';
    if (decision === 'approved') { const p = window.prompt('Price in rupees to invoice (leave empty for free):', ''); if (p === null) return; if (p.trim() !== '') { priceInr = Number(p.trim()); if (!Number.isInteger(priceInr) || priceInr <= 0) { toast('The price is a whole number of rupees.'); return; } } }
    else { const r = window.prompt('Message to the school (optional):', ''); if (r === null) return; reply = r.trim().slice(0, 300); }
    const reason = ask(toast, decision === 'approved' ? 'Why approve ' + mbText(q.mb) + '?' : 'Why reject this request?'); if (!reason) return;
    try { const r = await call('adminStorageRequestDecide', { requestId: q.id, decision, reason, ...(priceInr ? { priceInr } : {}), ...(reply ? { reply } : {}) }); toast(decision === 'approved' ? 'Approved. New allowance ' + mbText(r.newLimitMb) + (r.invoiced ? ', invoice raised.' : '.') : 'Rejected.'); } catch (e) { toast(failText(e)); } load();
  }
  body.replaceChildren(out); load();
}

// Storage add-ons (feature 157): extra storage a school pays for every month. Granting raises the allowance and bills the first month; ending lowers it and settles the month.
function addons({ h, body, toast }) {
  const out = h('div', {}); const school = h('input', { type: 'text', maxlength: '40', placeholder: 'School id, for example abcd-school' });
  const rupee = (n) => 'Rs ' + (Number(n) || 0).toLocaleString('en-IN');
  async function load() {
    const id = school.value.trim(); if (!id) { out.replaceChildren(h('div', { class: 'muted' }, 'Type a school id and press Show.')); return; }
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminStorageAddonList', { schoolId: id }); const s = r.summary;
      const mb = h('input', { type: 'number', min: '1', step: '1', placeholder: 'Extra MB' }); const price = h('input', { type: 'number', min: '0', step: '1', placeholder: 'Rupees per month' }); const note = h('input', { type: 'text', maxlength: '120', placeholder: 'Note (optional)' });
      out.replaceChildren(
        h('div', { class: 'sm-card' }, h('b', {}, (r.name || r.schoolId) + ': ' + s.active + ' active add-on(s)'), h('div', {}, mbText(s.mb) + ' extra storage, ' + rupee(s.monthlyInr) + ' a month.' + (s.creditInr ? ' Credit owed back to the school: ' + rupee(s.creditInr) + '.' : '')),
          h('div', { class: 'muted' }, 'A new add-on raises the school\'s allowance at once and raises an invoice for the rest of this month. On the 1st of every month each active add-on is billed again. Ending one lowers the allowance and charges only the days used.')),
        h('div', { class: 'sm-card' }, h('b', {}, 'Add an add-on'), h('div', { class: 'sm-row' }, mb, price, note, h('button', { class: 'btn gold', type: 'button', onclick: () => grant(id, mb, price, note) }, 'Add'))),
        table(h, ['Started', 'Extra storage', 'Price', 'Status', 'Note', ''], r.items.map((a) => [a.startedOn, mbText(a.mb), rupee(a.priceInr) + ' a month',
          a.status === 'active' ? 'Active' : 'Ended ' + (a.endedOn || '') + (a.creditInr ? ' - credit ' + rupee(a.creditInr) : ''), a.note || '',
          a.status === 'active' ? h('button', { class: 'btn sm red', type: 'button', onclick: () => end(id, a) }, 'End') : ''])),
        h('div', { class: 'sm-card' }, h('b', {}, 'Storage ledger'), h('div', { class: 'muted' }, 'Every time extra storage was added or ended, with the school\'s allowance before and after.')),
        (r.ledger || []).length ? table(h, ['Date', 'Change', 'Extra storage', 'Allowance before', 'Allowance after', 'Money'], r.ledger.map((e) => [e.day, e.kind === 'grant' ? 'Added' : 'Ended', mbText(e.mb), mbText(e.before), mbText(e.after), e.kind === 'grant' ? (e.invoiced ? 'Invoiced ' + rupee(e.invoiced) : 'No charge') : (e.creditInr ? 'Credit ' + rupee(e.creditInr) : '')])) : h('div', { class: 'muted' }, 'No changes recorded yet.'));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  async function grant(id, mb, price, note) {
    const m = Number(mb.value); const p = price.value.trim() === '' ? 0 : Number(price.value);
    if (!Number.isInteger(m) || m < 1 || !Number.isInteger(p) || p < 0) { toast('Type whole numbers: the extra MB (1 or more) and the monthly price in rupees.'); return; }
    try { const r = await call('adminStorageAddonGrant', { schoolId: id, mb: m, priceInr: p, ...(note.value.trim() ? { note: note.value.trim() } : {}) }); toast('Added. New allowance ' + mbText(r.newLimitMb) + (r.invoiced ? ', invoice raised for ' + rupee(r.invoiced) + '.' : '.')); } catch (e) { toast(failText(e)); } load();
  }
  async function end(id, a) {
    if (!window.confirm('End the ' + mbText(a.mb) + ' add-on? The school\'s allowance goes down by that much and this month is charged only for the days used.')) return;
    const send = async (confirmBelowUse) => call('adminStorageAddonEnd', { schoolId: id, addonId: a.id, ...(confirmBelowUse ? { confirmBelowUse: true } : {}) });
    const done = (r) => toast('Ended. Allowance now ' + mbText(r.newLimitMb) + (r.invoiceAction === 'reduce' ? '; this month\'s invoice lowered to ' + rupee(r.newInvoiceAmount) + '.' : r.creditInr ? '; ' + rupee(r.creditInr) + ' is owed back to the school.' : '.'));
    try { done(await send(false)); } catch (e) {
      if (e && e.code === 'functions/failed-precondition' && /already uses/.test(String(e.message))) { if (window.confirm(failText(e) + '\n\nEnd it anyway?')) { try { done(await send(true)); } catch (e2) { toast(failText(e2)); } } } else toast(failText(e));
    } load();
  }
  async function billNow() {
    if (!window.confirm('Bill this month for every active add-on now? A month already billed is skipped, so this is safe to repeat.')) return;
    try { const r = await call('adminStorageAddonBillNow'); toast(r.month + ': ' + r.created + ' invoice(s) raised, ' + r.skipped + ' skipped.'); } catch (e) { toast(failText(e)); }
  }
  school.addEventListener('keydown', (e) => { if (e.key === 'Enter') load(); });
  body.replaceChildren(h('div', { class: 'sm-row' }, school, h('button', { class: 'btn gold', type: 'button', onclick: load }, 'Show'), h('button', { class: 'btn', type: 'button', onclick: billNow }, 'Bill this month now')), out); load();
}

function retention({ h, body, toast }) {
  const out = h('div', {}); const id = h('input', { type: 'text', maxlength: '40', placeholder: 'School id (optional), to count old records' });
  async function run() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Checking...'));
    try {
      const r = await call('adminRetentionReport', id.value.trim() ? { schoolId: id.value.trim() } : {}); const p = r.policy;
      out.replaceChildren(h('div', { class: 'sm-card' }, h('b', {}, 'Dry run only - nothing is deleted'), h('div', {}, 'Policy: staff selfies ' + p.selfieDays + ' days, visitor logs ' + p.visitorDays + ' days, messages ' + p.messageDays + ' days, archived schools ' + p.archivedSchoolDays + ' days.'), h('div', { class: 'muted' }, 'Deleting records is a separate decision for the owner. This only shows what would qualify.')),
        h('h3', {}, r.eligible + ' archived school(s) old enough to review'), table(h, ['School', 'Archived on', 'Days archived', 'Old enough'], r.archived.map((a) => [h('span', {}, h('b', {}, a.name || a.schoolId), h('div', { class: 'muted' }, a.schoolId)), a.archivedOn || '', a.ageDays === null ? '' : String(a.ageDays), a.eligible ? 'Yes' : 'No'])),
        r.school ? h('div', { class: 'sm-card' }, h('b', {}, (r.school.name || r.school.schoolId) + ': records older than the policy'), h('div', {}, r.school.visitors + ' visitor logs, ' + r.school.selfies + ' staff selfies, ' + r.school.messages + ' messages')) : '');
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: run }, 'Try again')); }
  }
  body.replaceChildren(h('div', { class: 'sm-row' }, id, h('button', { class: 'btn gold', type: 'button', onclick: run }, 'Run dry run')), out); run();
}
