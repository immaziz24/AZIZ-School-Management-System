// Super Admin sales CRM (Mark 3, batch B1): leads, pipeline, demos, follow-ups, assignment, quotations, sources, conversion, lost reasons and targets.
// Server text is always shown as plain text. Nothing here sends a message, takes a payment or creates a school.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const rs = (n) => '₹' + (Number(n) || 0).toLocaleString('en-IN');
const pct = (n) => (n === null || n === undefined ? 'n/a' : n + '%');
const STYLE = '.sl-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.sl-row input,.sl-row select{flex:1;min-width:140px}.sl-wrap{overflow-x:auto}.sl-wrap table{width:100%;border-collapse:collapse}'
  + '.sl-wrap th,.sl-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.sl-num{text-align:right!important;white-space:nowrap}.sl-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}';
const TABS = [['overview', 'Overview'], ['leads', 'Leads'], ['conversion', 'Conversion']];
const NEXT = { new: ['contacted', 'lost'], contacted: ['demo-scheduled', 'proposal', 'lost'], 'demo-scheduled': ['demo-done', 'contacted', 'lost'], 'demo-done': ['proposal', 'demo-scheduled', 'lost'], proposal: ['negotiation', 'won', 'lost'], negotiation: ['won', 'proposal', 'lost'], won: [], lost: ['contacted'] };
const TYPES = [['school', 'School'], ['tuition', 'Tuition teacher'], ['coaching', 'Coaching centre']];
const SOURCES = ['website', 'referral', 'social', 'call', 'event', 'partner', 'other'];
const LOST = ['price', 'no-budget', 'competitor', 'no-response', 'not-ready', 'other'];
const table = (h, head, rows, numCols = []) => h('div', { class: 'sl-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: numCols.includes(i) ? 'sl-num' : '' }, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: numCols.includes(i) ? 'sl-num' : '' }, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here.'))])));
const opts = (h, list, value) => list.map((k) => { const [v, l] = Array.isArray(k) ? k : [k, k]; return h('option', { value: v, ...(v === value ? { selected: 'selected' } : {}) }, l); });
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const ask = (toast, q) => { const v = window.prompt(q + ' (at least 10 characters)', ''); return v && v.trim().length >= 10 ? v.trim() : (v === null ? '' : (toast('Give a reason of at least 10 characters.'), '')); };

export async function viewSales({ h, show, toast, parts }) {
  let tab = parts[1] || 'overview'; if (!TABS.some(([k]) => k === tab)) tab = 'overview';
  const body = h('div', {}); const tabs = h('div', { class: 'sl-row' });
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => { tab = k; draw(); } }, l))); body.replaceChildren(); ({ overview, leads, conversion })[tab]({ h, body, toast }); };
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Sales CRM'), h('p', { class: 'muted' }, 'Track schools, tuition teachers and coaching centres you are selling to. This is a record for the team: it sends no messages and creates no accounts.'), tabs, body));
  draw();
}

function overview({ h, body, toast }) {
  const out = h('div', {});
  async function setTarget() {
    const month = window.prompt('Month (YYYY-MM)', today().slice(0, 7)); if (month === null) return; const rep = window.prompt('Team member email, or all', 'all'); if (rep === null) return;
    const count = window.prompt('Deals to win (0 to skip)', '0'); if (count === null) return; const value = window.prompt('Monthly value to win in whole rupees (0 to skip)', '0'); if (value === null) return; const reason = ask(toast, 'Why set this target?'); if (!reason) return;
    try { await call('adminTargetSet', { month: month.trim(), rep: rep.trim(), wonCount: Number(count), wonValue: Number(value), reason }); toast('Target saved.'); load(); } catch (e) { toast(failText(e)); }
  }
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminSalesOverview'); const f = r.followUps; const fr = (l) => l.map((x) => [x.on, x.name, x.owner || 'unassigned', x.stage]);
      out.replaceChildren(r.truncated ? h('div', { class: 'muted' }, 'Only the first 2,000 leads are counted.') : '',
        h('div', { class: 'sl-card' }, h('b', {}, r.pipeline.open + ' open leads worth ' + rs(r.pipeline.openValue) + ' a month'), h('div', { class: 'muted' }, 'Won ' + r.conversion.won + ', lost ' + r.conversion.lost + ', win rate ' + pct(r.conversion.rate) + (r.conversion.avgDaysToWin !== null ? ', about ' + r.conversion.avgDaysToWin + ' days to win' : ''))),
        h('h3', {}, 'Pipeline'), table(h, ['Stage', 'Leads', 'Monthly value'], r.pipeline.stages.map((s) => [s.stage, String(s.count), rs(s.value)]), [1, 2]),
        h('h3', {}, 'Follow-ups'), h('p', { class: 'muted' }, f.overdue.length + ' overdue, ' + f.today.length + ' today, ' + f.soon.length + ' in the next 7 days, ' + f.none + ' open leads with no follow-up date'),
        table(h, ['Due', 'Lead', 'Owner', 'Stage'], [...fr(f.overdue).map((x) => [x[0] + ' (overdue)', ...x.slice(1)]), ...fr(f.today), ...fr(f.soon)]),
        h('h3', {}, 'Upcoming demos'), table(h, ['Date', 'Time', 'Lead', 'Owner'], r.demos.map((x) => [x.on, x.time || '-', x.name, x.owner || 'unassigned'])),
        h('h3', {}, 'Targets for ' + r.today.slice(0, 7)), table(h, ['Person', 'Deals won', 'Deal target', 'Value won', 'Value target'], r.targets.map((t) => [t.rep, String(t.wonActual), t.wonCount ? t.wonCount + ' (' + pct(t.countPct) + ')' : '-', rs(t.valueActual), t.wonValue ? rs(t.wonValue) + ' (' + pct(t.valuePct) + ')' : '-']), [1, 3]),
        h('button', { class: 'btn', type: 'button', onclick: setTarget }, 'Set a target'));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  body.replaceChildren(out); load();
}

function conversion({ h, body }) {
  const out = h('div', {}); const grp = (rows) => rows.map((x) => [x.key || 'unassigned', String(x.leads), String(x.won), String(x.lost), pct(x.rate)]); const head = (l) => [l, 'Leads', 'Won', 'Lost', 'Win rate'];
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try { const c = (await call('adminSalesOverview')).conversion;
      out.replaceChildren(h('div', { class: 'sl-card' }, h('b', {}, c.leads + ' leads, ' + c.won + ' won, ' + c.lost + ' lost'), h('div', {}, 'Win rate ' + pct(c.rate) + ' (won divided by won plus lost). ' + (c.avgDaysToWin !== null ? 'Average ' + c.avgDaysToWin + ' days from lead to win.' : ''))),
        h('h3', {}, 'By lead source'), table(h, head('Source'), grp(c.bySource), [1, 2, 3, 4]), h('h3', {}, 'By team member'), table(h, head('Owner'), grp(c.byOwner), [1, 2, 3, 4]), h('h3', {}, 'By product'), table(h, head('Product'), grp(c.byType), [1, 2, 3, 4]),
        h('h3', {}, 'Deals won in the last 6 months'), table(h, ['Month', 'Deals', 'Monthly value'], c.months.map((m) => [m.month, String(m.won), rs(m.value)]), [1, 2]), h('h3', {}, 'Why deals were lost'), table(h, ['Reason', 'Deals'], c.lostReasons.map((x) => [x.reason, String(x.count)]), [1]));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  body.replaceChildren(out); load();
}

function leads({ h, body, toast }) {
  const out = h('div', {}); const quotes = h('div', {});
  const flt = { stage: h('select', { 'aria-label': 'Stage' }, ...opts(h, [['', 'All stages'], ...Object.keys(NEXT)], '')), source: h('select', { 'aria-label': 'Source' }, ...opts(h, [['', 'All sources'], ...SOURCES], '')), owner: h('input', { placeholder: 'Owner email, or none', maxlength: '100' }), q: h('input', { placeholder: 'Search name, city, phone', maxlength: '60' }) };
  const f = { name: h('input', { placeholder: 'School or centre name', maxlength: '80' }), contactName: h('input', { placeholder: 'Contact person', maxlength: '60' }), phone: h('input', { placeholder: 'Phone', maxlength: '20' }), email: h('input', { type: 'email', placeholder: 'Email', maxlength: '100' }), city: h('input', { placeholder: 'City', maxlength: '60' }),
    type: h('select', {}, ...opts(h, TYPES, 'school')), source: h('select', {}, ...opts(h, SOURCES, 'website')), value: h('input', { type: 'number', min: '0', step: '1', placeholder: 'Expected monthly value (₹)' }), follow: h('input', { type: 'date', min: today() }), notes: h('input', { maxlength: '500', placeholder: 'Notes' }) };
  async function run(name, data, done) { try { const r = await call(name, data); if (done) toast(done); await load(); return r; } catch (e) { toast(failText(e)); return null; } }
  let adding = false; const addBtn = h('button', { class: 'btn gold', type: 'button' }, 'Add lead');
  async function add() { if (adding) return; adding = true; addBtn.disabled = true; addBtn.textContent = 'Saving…'; try { await addLead(); } finally { adding = false; addBtn.disabled = false; addBtn.textContent = 'Add lead'; } }
  async function addLead() { const r = await run('adminLeadSave', { name: f.name.value, contactName: f.contactName.value, phone: f.phone.value, email: f.email.value, city: f.city.value, type: f.type.value, source: f.source.value, value: f.value.value === '' ? 0 : Number(f.value.value), nextFollowUp: f.follow.value, notes: f.notes.value }, 'Lead added.'); if (r) for (const k of ['name', 'contactName', 'phone', 'email', 'city', 'value', 'notes']) f[k].value = ''; }
  async function move(l, to) {
    const data = { leadId: l.id, to };
    if (to === 'demo-scheduled') { const on = window.prompt('Demo date (YYYY-MM-DD)', today()); if (on === null) return; const t = window.prompt('Demo time (HH:MM), optional', ''); if (t === null) return; data.demoOn = on.trim(); data.demoTime = t.trim(); }
    if (to === 'lost') { const why = window.prompt('Why was it lost? One of: ' + LOST.join(', '), 'price'); if (why === null) return; data.lostReason = why.trim(); }
    const note = window.prompt('Note (optional)', ''); if (note === null) return; data.note = note.trim(); await run('adminLeadStage', data, 'Moved to ' + to + '.');
  }
  async function assign(l) { const v = window.prompt('Team member email (leave empty to unassign)', l.owner || ''); if (v === null) return; await run('adminLeadSave', { leadId: l.id, owner: v.trim() }, 'Saved.'); }
  async function follow(l) { const v = window.prompt('Next follow-up date (YYYY-MM-DD), or empty to clear', l.nextFollowUp || ''); if (v === null) return; await run('adminLeadSave', { leadId: l.id, nextFollowUp: v.trim() }, 'Saved.'); }
  async function showQuotes(l) {
    quotes.replaceChildren(h('div', { class: 'muted' }, 'Loading quotations...'));
    try {
      const r = await call('adminQuoteList', { leadId: l.id });
      quotes.replaceChildren(h('div', { class: 'sl-card' }, h('h3', {}, 'Quotations for ' + l.name), table(h, ['Name', 'Monthly', 'Months', 'Discount', 'Total', 'Valid until', 'Status', ''], r.items.map((x) => [x.label, rs(x.monthlyPrice), String(x.months), x.discountPct + '%', rs(x.total), x.validUntil + (x.expired ? ' (expired)' : ''), x.status,
        h('span', {}, ...(x.status === 'draft' ? [h('button', { class: 'btn', type: 'button', onclick: () => qStatus(l, x, 'sent') }, 'Mark sent')] : x.status === 'sent' ? [h('button', { class: 'btn', type: 'button', onclick: () => qStatus(l, x, 'accepted') }, 'Accepted'), ' ', h('button', { class: 'btn', type: 'button', onclick: () => qStatus(l, x, 'rejected') }, 'Rejected')] : []))]), [1, 3, 4]),
        h('button', { class: 'btn gold', type: 'button', onclick: () => addQuote(l) }, 'New quotation'), ' ', h('button', { class: 'btn', type: 'button', onclick: () => quotes.replaceChildren() }, 'Close')));
    } catch (e) { quotes.replaceChildren(h('div', { class: 'muted' }, failText(e))); }
  }
  async function qStatus(l, q, status) { try { await call('adminQuoteSave', { leadId: l.id, quoteId: q.id, status }); toast('Saved.'); showQuotes(l); } catch (e) { toast(failText(e)); } }
  async function addQuote(l) {
    const label = window.prompt('Quotation name, such as the plan', ''); if (label === null) return; const price = window.prompt('Monthly price in whole rupees', ''); if (price === null) return; const months = window.prompt('Months covered: 1, 3 or 12', '12'); if (months === null) return; const disc = window.prompt('Discount percent (0 to 100)', '0'); if (disc === null) return; const until = window.prompt('Valid until (YYYY-MM-DD)', ''); if (until === null) return;
    try { const r = await call('adminQuoteSave', { leadId: l.id, label: label.trim(), monthlyPrice: Number(price), months: Number(months), discountPct: Number(disc), validUntil: until.trim() }); toast('Saved. Total ' + rs(r.total) + '.'); showQuotes(l); } catch (e) { toast(failText(e)); }
  }
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminLeadList', { stage: flt.stage.value, source: flt.source.value, owner: flt.owner.value, q: flt.q.value });
      out.replaceChildren(h('div', { class: 'muted' }, r.items.length + ' of ' + r.total + ' leads' + (r.truncated ? ' (only the first 2,000 are loaded)' : '')), table(h, ['Lead', 'Contact', 'Type and source', 'Value', 'Stage', 'Owner', 'Follow-up', ''], r.items.map((l) => [h('span', {}, l.name, h('div', { class: 'muted' }, l.city)), h('span', {}, l.contactName, h('div', { class: 'muted' }, [l.phone, l.email].filter(Boolean).join(' '))), l.type + ' / ' + l.source, rs(l.value),
        h('span', {}, l.stage, l.stage === 'demo-scheduled' && l.demoOn ? h('div', { class: 'muted' }, 'Demo ' + l.demoOn + ' ' + l.demoTime) : '', l.stage === 'lost' && l.lostReason ? h('div', { class: 'muted' }, l.lostReason) : ''), l.owner || 'unassigned', l.nextFollowUp || '-',
        h('span', {}, ...NEXT[l.stage].map((n) => h('button', { class: 'btn', type: 'button', onclick: () => move(l, n) }, n)), ' ', h('button', { class: 'btn', type: 'button', onclick: () => assign(l) }, 'Assign'), ' ', ...(l.stage === 'won' || l.stage === 'lost' ? [] : [h('button', { class: 'btn', type: 'button', onclick: () => follow(l) }, 'Follow-up'), ' ']), h('button', { class: 'btn', type: 'button', onclick: () => showQuotes(l) }, 'Quotes'))]), [3]));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  for (const k of ['stage', 'source']) flt[k].addEventListener('change', load); flt.q.addEventListener('change', load); flt.owner.addEventListener('change', load);
  addBtn.addEventListener('click', add);
  body.replaceChildren(h('div', { class: 'sl-card' }, h('h3', {}, 'Add a lead'), h('div', { class: 'sl-row' }, f.name, f.contactName), h('div', { class: 'sl-row' }, f.phone, f.email, f.city), h('div', { class: 'sl-row' }, f.type, f.source, f.value), h('div', { class: 'sl-row' }, h('span', {}, 'First follow-up'), f.follow, f.notes), addBtn),
    h('div', { class: 'sl-row' }, flt.stage, flt.source, flt.owner, flt.q), out, quotes);
  load();
}
