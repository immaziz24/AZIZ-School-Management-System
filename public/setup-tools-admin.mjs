// Super Admin: Trial, custom plans and approvals (Phase 09). Plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message : 'Something went wrong. Check the internet and that the server functions are deployed.');
const TIERS = [['light', 'Light'], ['starter', 'Starter'], ['elite', 'Elite'], ['growth', 'Growth']];
export async function viewSetupTools({ h, show, toast }) {
  const out = h('div', {}); show(h('h2', {}, 'Trial, custom plans and approvals'), out);
  const table = (head, rows) => h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x) => (x && x.nodeType ? h('td', {}, x) : h('td', {}, String(x)))))))));
  const wrap = async (fn, ok) => { try { await fn(); if (ok) toast(ok); await draw(); } catch (e) { toast(failText(e)); } };
  const input = (ph, type = 'text', val = '') => { const i = h('input', { type, placeholder: ph, 'aria-label': ph }); i.value = val; return i; };
  const btn = (t, fn, c = 'btn') => h('button', { class: c, type: 'button', onclick: fn }, t);
  async function draw() {
    const [tr, cp, fa] = await Promise.all([call('adminTrialSettingsGet'), call('adminCustomPlanList'), call('adminFeatureApprovalsGet')]);
    // trial
    const days = input('lengths in days, first one is the default', 'text', tr.choices.join(', '));
    const trial = [h('h3', {}, 'Free trial lengths'), h('p', {}, 'Used when a school is registered. The first number is the default. A school already on trial keeps the length it was given. Version ' + tr.version + '.'), h('div', { class: 'row' }, [days, btn('Publish trial lengths', () => wrap(async () => { await call('adminTrialSettingsSave', { choices: days.value }); }, 'Trial lengths published. The registration form shows them after a reload.'), 'btn gold')])];
    // custom plans
    const f = { name: input('plan name'), description: input('short description'), monthlyPrice: input('monthly price', 'number'), quarterlyPrice: input('quarterly price', 'number'), halfYearlyPrice: input('half-yearly price', 'number'), yearlyPrice: input('yearly price', 'number'), setupFee: input('setup fee', 'number'), studentLimit: input('student limit', 'number'), staffLimit: input('staff limit', 'number'), storageMb: input('storage in MB', 'number') };
    const based = h('select', { 'aria-label': 'Takes its features from' }, TIERS.map(([v, t]) => h('option', { value: v }, 'Features of ' + t))); const active = h('input', { type: 'checkbox' });
    const collect = (extra) => ({ ...Object.fromEntries(Object.entries(f).map(([k, i]) => [k, i.value])), basedOn: based.value, active: active.checked, ...extra });
    const rows = cp.items.map((p) => [p.id, p.name, p.basedOn, 'Rs ' + p.monthlyPrice, p.studentLimit + ' / ' + p.staffLimit + ' / ' + p.storageMb + ' MB', p.active ? 'Available' : 'Switched off', btn(p.active ? 'Switch off' : 'Switch on', () => wrap(async () => { await call('adminCustomPlanSave', { ...p, active: !p.active }); }))]);
    const plans = [h('h3', {}, 'Custom plans'), h('p', {}, 'Extra plans for particular schools. They take the features of one of the four plans, never show on the public pricing page, and do not change any school until you move one to it with Change plan.'),
      rows.length ? table(['Id', 'Name', 'Features of', 'Monthly', 'Students / staff / storage', 'State', ''], rows) : h('p', {}, 'No custom plans yet.'),
      h('div', { class: 'row' }, [f.name, f.description, based]), h('div', { class: 'row' }, [f.monthlyPrice, f.quarterlyPrice, f.halfYearlyPrice, f.yearlyPrice, f.setupFee]), h('div', { class: 'row' }, [f.studentLimit, f.staffLimit, f.storageMb, h('label', {}, [active, ' Available now'])]),
      btn('Create custom plan', () => wrap(async () => { const r = await call('adminCustomPlanSave', collect()); toast(r.note); }), 'btn gold')];
    // approvals
    const dep = h('input', { type: 'checkbox' }); dep.checked = fa.dependenciesApproved; const marks = {};
    const frows = fa.features.map((x) => { const c = h('input', { type: 'checkbox', 'aria-label': 'Feature ' + x.id + ' is ready' }); c.checked = x.ready; marks[x.id] = c; return [String(x.id), x.name, x.category, x.tier, c]; });
    const all = (on) => Object.values(marks).forEach((c) => { c.checked = on; });
    const approvals = [h('h3', {}, 'Approvals'), h('p', {}, 'Ready: ' + fa.summary.ready + ' of ' + fa.summary.total + '. Dependencies ' + (fa.dependenciesApproved ? 'approved by ' + fa.approvedBy + ' on ' + fa.approvedOn : 'not approved yet') + '.'),
      h('p', {}, 'Dependency list: open docs/fourplan-phase04-dependencies-proposed.md on your computer, read it, then tick the box below.'), h('label', {}, [dep, ' I have read and approve the dependency list']),
      h('div', { class: 'row' }, [btn('Tick all as ready', () => all(true)), btn('Untick all', () => all(false))]), table(['No.', 'Feature', 'Group', 'Plan', 'Ready'], frows),
      btn('Save approvals', () => wrap(async () => { await call('adminFeatureApprovalsSave', { dependenciesApproved: dep.checked, ready: Object.fromEntries(Object.entries(marks).map(([k, c]) => [k, c.checked])) }); }, 'Approvals saved.'), 'btn gold')];
    out.replaceChildren(...trial, ...plans, ...approvals);
  }
  await wrap(async () => {});
}
