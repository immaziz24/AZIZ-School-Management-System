// Super Admin plan tools (Mark 2, batch B4): plan changes with proration and contract check, trial extension and progress, plan limits report and entitlement publishing.
// Server text is always shown as plain text. Every change is audited on the server.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const rs = (n) => (Number(n) < 0 ? '-₹' : '₹') + Math.abs(Number(n) || 0).toLocaleString('en-IN');
const STYLE = '.pt-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.pt-row input,.pt-row select{flex:1;min-width:140px}.pt-wrap{overflow-x:auto}.pt-wrap table{width:100%;border-collapse:collapse}'
  + '.pt-wrap th,.pt-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.pt-num{text-align:right!important;white-space:nowrap}.pt-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}';
const TABS = [['change', 'Change a plan'], ['trials', 'Trials and onboarding'], ['limits', 'Plan limits'], ['access', 'Feature access']];
const table = (h, head, rows, numCols = []) => h('div', { class: 'pt-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: numCols.includes(i) ? 'pt-num' : '' }, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: numCols.includes(i) ? 'pt-num' : '' }, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here yet.'))])));
const field = (h, label, el) => h('label', { class: 'pt-row' }, h('span', { style: 'min-width:150px' }, label), el);
const ask = (toast, q) => 'Super Admin action: ' + String(q).replace(/\?$/, '').slice(0, 180);
const retry = (h, e, load) => [h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')];

function picker({ h, onPick }) {
  const box = h('input', { type: 'search', placeholder: 'Search a school by name or ID', maxlength: '40', 'aria-label': 'Search a school' }); const out = h('div', {}); let timer = 0; let seq = 0;
  box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(async () => {
    const q = box.value.trim(); const mine = ++seq; if (q.length < 2) { out.replaceChildren(); return; }
    out.replaceChildren(h('div', { class: 'muted' }, 'Searching...'));
    try { const r = await call('adminDirectoryList', { q, family: 'school' }); if (mine !== seq) return; const schools = r.items.filter((x) => x.family === 'school');
      out.replaceChildren(...(schools.length ? schools.map((x) => h('div', { class: 'pt-row' }, h('button', { class: 'btn', type: 'button', onclick: () => { out.replaceChildren(); box.value = ''; onPick(x); } }, x.name || x.id))) : [h('div', { class: 'muted' }, 'No school found.')]));
    } catch (e) { if (mine === seq) out.replaceChildren(h('div', { class: 'muted' }, failText(e))); } }, 350); });
  return h('div', {}, box, out);
}

export async function viewPlanTools({ h, show, toast, parts }) {
  let tab = parts[1] || 'change'; if (!TABS.some(([k]) => k === tab)) tab = 'change';
  const body = h('div', {}); const tabs = h('div', { class: 'pt-row' });
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => { tab = k; draw(); } }, l))); body.replaceChildren(); ({ change, trials, limits, access })[tab]({ h, body, toast }); };
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Plan tools'), h('p', { class: 'muted' }, 'Change a school\'s plan, extend or follow its trial, see who is close to a plan limit, and refresh which features each school can use. Every change is recorded in the audit log.'), tabs, body));
  draw();
}

function change({ h, body, toast }) {
  let school = null; const chosen = h('div', { class: 'muted' }, 'No school chosen.'); const out = h('div', {});
  const plan = h('select', { 'aria-label': 'New plan' }); const months = h('input', { type: 'number', min: '0', max: '36', step: '1', value: '0', 'aria-label': 'Contract months' }); const early = h('input', { type: 'checkbox', 'aria-label': 'Confirm early move' });
  const bill = h('input', { type: 'checkbox', 'aria-label': 'Bill the upgrade difference' }); bill.checked = true; const over = h('input', { type: 'checkbox', 'aria-label': 'Confirm move over the limits' });
  (async () => { try { const r = await call('adminPlanList'); plan.replaceChildren(...r.items.filter((p) => p.active).map((p) => h('option', { value: p.id }, p.name + ' (' + rs(p.monthlyPrice) + '/month, ' + p.studentLimit + ' students, ' + p.storageMb + ' MB)'))); } catch (e) { out.replaceChildren(...retry(h, e, () => change({ h, body, toast }))); } })();
  const go = h('button', { class: 'btn gold', type: 'button', onclick: async () => {
    if (!school) { toast('Choose a school first.'); return; } const reason = 'Plan changed by Super Admin'; go.disabled = true;
    try {
      const r = await call('adminSchoolPlanChange', { schoolId: school.id, plan: plan.value, contractMonths: Number(months.value) || 0, confirmEarly: early.checked, billUpgrade: bill.checked, confirmOverLimit: over.checked, reason });
      out.replaceChildren(h('div', { class: 'pt-card' }, h('b', {}, 'Plan changed to ' + r.plan + '.'), r.early ? h('div', {}, 'This was an early move inside the contract.') : '',
        r.overLimit.length ? h('div', {}, 'The school is already over the new limit for: ' + r.overLimit.join(', ') + '.') : '',
        r.upgradeInvoice && r.upgradeInvoice.amount ? h('div', {}, 'Invoice ' + r.upgradeInvoice.id + ' for ' + rs(r.upgradeInvoice.amount) + ' was made for the upgrade difference.') : '',
        r.upgradeError ? h('div', {}, 'The upgrade was not billed. Make the invoice by hand.') : '',
        r.upgradeInvoice && r.upgradeInvoice.amount ? '' : r.proration ? h('div', {}, 'Proration from ' + r.proration.from + ' to ' + r.proration.to + ': credit ' + rs(r.proration.credit) + ', charge ' + rs(r.proration.charge) + ', net ' + rs(r.proration.net) + '. Nothing was billed. Record it as a credit or debit note in Statements and notes if you want it on the account.') : h('div', {}, 'No proration (the school was on trial or had no price).'),
        r.entitlementsUpdated ? '' : h('div', {}, 'Feature access was not refreshed. Use the Feature access tab.')));
    } catch (e) { toast(failText(e)); out.replaceChildren(h('div', { class: 'muted' }, failText(e))); } finally { go.disabled = false; } } }, 'Change plan');
  body.replaceChildren(h('div', { class: 'pt-card' }, picker({ h, onPick: (x) => { school = x; chosen.replaceChildren(h('b', {}, x.name || x.id), ' (' + x.id + ')'); } }), chosen,
    field(h, 'New plan', plan), field(h, 'Contract months (0 = none)', months), field(h, 'Confirm a move to a cheaper plan inside a contract', early), field(h, 'Upgrade: invoice the difference until the renewal date', bill), field(h, 'Downgrade: move even if the school is over the new limits', over), go), out);
}

function trials({ h, body, toast }) {
  const out = h('div', {});
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Checking every trial school...'));
    try {
      const r = await call('adminTrialOverview');
      out.replaceChildren(h('div', { class: 'pt-card' }, 'On trial ', h('b', {}, String(r.trialCount)), '  |  Converted to paid ', h('b', {}, String(r.converted)), '  |  Lost ', h('b', {}, String(r.lost)), '  |  Conversion ', h('b', {}, r.conversionPct + '%'), '  |  At risk ', h('b', {}, String(r.atRisk))),
        r.truncated ? h('div', { class: 'pt-card' }, 'Only part of the list is shown.') : '',
        table(h, ['School', 'Days left', 'Progress', 'Steps still to do', ''], r.items.map((x) => [x.name || x.id, x.daysLeft === null ? 'no end date' : x.daysLeft < 0 ? 'ended ' + (-x.daysLeft) + ' days ago' : String(x.daysLeft), x.done + ' of ' + x.total + (x.atRisk ? ' (at risk)' : ''),
          x.steps.filter((s) => !s.done).map((s) => s.label).join(', ') || 'All done', h('button', { class: 'btn', type: 'button', onclick: () => extend(x) }, 'Extend trial')])));
    } catch (e) { out.replaceChildren(...retry(h, e, load)); }
  }
  async function extend(x) {
    const d = window.prompt('Extend the trial of ' + (x.name || x.id) + ' by how many days (1 to 90)?', '14'); if (d === null) return; const days = Number(d); if (!Number.isInteger(days)) { toast('Enter a whole number of days.'); return; }
    const reason = ask(toast, 'Why extend this trial?'); if (!reason) return;
    try { await call('adminTrialExtend', { schoolId: x.id, days, reason }); toast('Trial extended.'); load(); } catch (e) { toast(failText(e)); }
  }
  body.replaceChildren(out); load();
}

function limits({ h, body }) {
  const out = h('div', {});
  const cell = (x) => (x.pct === null ? 'no limit' : x.used + ' / ' + x.limit + ' (' + x.pct + '%)');
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminLimitsReport');
      out.replaceChildren(h('div', { class: 'pt-card' }, 'Schools over a limit ', h('b', {}, String(r.over)), '  |  close to a limit (80% or more) ', h('b', {}, String(r.warn)), '  |  schools with a plan ', h('b', {}, String(r.total))), h('p', { class: 'muted' }, r.note),
        table(h, ['School', 'Plan', 'Students', 'Staff', 'Storage (MB)', 'Status'], r.items.map((x) => [x.name || x.id, x.plan, cell(x.students), cell(x.staff), cell(x.storage), x.worst === 'over' ? 'Over a limit' : x.worst === 'warn' ? 'Close to a limit' : 'Fine'])));
    } catch (e) { out.replaceChildren(...retry(h, e, load)); }
  }
  body.replaceChildren(out); load();
}

function access({ h, body, toast }) {
  let school = null; const chosen = h('div', { class: 'muted' }, 'All schools.'); const out = h('div', {});
  const one = h('button', { class: 'btn', type: 'button', onclick: () => { school = null; chosen.replaceChildren('All schools.'); } }, 'Use all schools');
  const go = h('button', { class: 'btn gold', type: 'button', onclick: async () => {
    const reason = ask(toast, school ? 'Why refresh the feature access of ' + (school.name || school.id) + '?' : 'Why refresh the feature access of every school?'); if (!reason) return; go.disabled = true;
    try { const r = await call('adminEntitlementsPublish', { ...(school ? { schoolId: school.id } : {}), reason }); out.replaceChildren(h('div', { class: 'pt-card' }, 'Feature access refreshed for ' + r.schools + ' school(s).')); } catch (e) { toast(failText(e)); } finally { go.disabled = false; } } }, 'Refresh feature access');
  body.replaceChildren(h('p', { class: 'muted' }, 'This recomputes which features each school may use from the feature catalogue, its plan and its own overrides. It runs automatically after a plan change here. Use it after you change the catalogue.'),
    h('div', { class: 'pt-card' }, picker({ h, onPick: (x) => { school = x; chosen.replaceChildren(h('b', {}, x.name || x.id), ' (' + x.id + ')'); } }), chosen, h('div', { class: 'pt-row' }, one, go)), out);
}
