// Super Admin feature checks (Mark 3, batch B5): why a feature is on or off for a school, what a change would do before it is saved, which schools hold stale settings, and the change history.
// The server makes the same decision the Feature access screen makes. Applying only saves the settings the rules give today. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.fa-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.fa-row input,.fa-row select,.fa-row textarea{flex:1;min-width:140px}.fa-wrap{overflow-x:auto}.fa-wrap table{width:100%;border-collapse:collapse}'
  + '.fa-wrap th,.fa-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.fa-num{text-align:right!important;white-space:nowrap}.fa-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}';
const TABS = [['school', 'Check a school'], ['preview', 'Preview a change'], ['drift', 'Stale settings'], ['history', 'History']];
const ROLES = ['owner', 'principal', 'teacher', 'accountant', 'student', 'parent'];
const table = (h, head, rows, numCols = []) => h('div', { class: 'fa-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: numCols.includes(i) ? 'fa-num' : '' }, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: numCols.includes(i) ? 'fa-num' : '' }, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here.'))])));
const card = (h, title, ...kids) => h('div', { class: 'fa-card' }, h('b', {}, title), ...kids);
const csv = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
const when = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().replace('T', ' ').slice(0, 16) + ' IST' : '');
const ask = (toast, q) => { const v = window.prompt(q + ' (at least 5 characters)', ''); return v && v.trim().length >= 5 ? v.trim() : (v === null ? '' : (toast('Give a reason of at least 5 characters.'), '')); };

export async function viewFeatureChecks({ h, show, toast, parts }) {
  let tab = parts[1] || 'school'; if (!TABS.some(([k]) => k === tab)) tab = 'school';
  const body = h('div', {}); const tabs = h('div', { class: 'fa-row' });
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => { tab = k; draw(); } }, l))); body.replaceChildren(); ({ school, preview, drift, history })[tab]({ h, body, toast }); };
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Feature checks'), h('p', { class: 'muted' }, 'Explains and double-checks the Feature access settings. Nothing changes except when you press Save the correct settings, which asks for a reason. This does not yet block the underlying records: it controls what the app shows.'), tabs, body));
  draw();
}

function school({ h, body }) {
  const out = h('div', {}); const id = h('input', { placeholder: 'School id (for example north-star)', maxlength: '40' });
  async function load() {
    const schoolId = id.value.trim(); if (!schoolId) { out.replaceChildren(h('div', { class: 'muted' }, 'Type the school id and press Check.')); return; }
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminFeatureExplain', { schoolId });
      out.replaceChildren(card(h, (r.name || r.schoolId) + ' - plan ' + (r.plan || '(none)') + ', rollout position ' + r.bucket + ' of 100', h('div', { class: 'muted' }, r.drift.same ? 'The saved settings match the rules.' : (r.drift.missing ? 'No settings are saved for this school yet.' : 'The saved settings are out of date. See Stale settings.'))),
        table(h, ['Feature', 'State', 'Result', 'Override', 'Roles', 'Why'], r.rows.map((x) => [x.label, x.state + (x.state === 'live' && x.rollout < 100 ? ' ' + x.rollout + '%' : ''), x.on ? 'On' : 'Off', x.override || '', x.roles.length ? x.roles.join(', ') : 'All', x.why])));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e))); }
  }
  id.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') load(); });
  body.replaceChildren(h('div', { class: 'fa-row' }, id, h('button', { class: 'btn gold', type: 'button', onclick: load }, 'Check')), out); load();
}

function preview({ h, body }) {
  const out = h('div', {}); const key = h('input', { placeholder: 'Feature key (for example library)', maxlength: '30' }); const state = h('select', {}, ['live', 'beta', 'off'].map((s) => h('option', { value: s }, s)));
  const rollout = h('input', { type: 'number', min: '0', max: '100', value: '100', title: 'Rollout percent' }); const plans = h('input', { placeholder: 'Plans, comma separated (empty = every plan)' }); const roles = h('input', { placeholder: 'Roles, from ' + ROLES.join(', ') + ' (empty = all)' });
  async function run() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Working it out...'));
    try {
      const r = await call('adminFeaturePreview', { draft: { key: key.value.trim(), state: state.value, rollout: Number(rollout.value), plans: csv(plans.value), roles: csv(roles.value) } });
      out.replaceChildren(card(h, (r.isNew ? 'New feature ' : 'Change to ') + r.key, h('div', {}, 'Of ' + r.schools + ' schools: ' + r.gain + ' would gain it, ' + r.lose + ' would lose it, ' + r.unchanged + ' stay as they are. ' + r.onAfter + ' would have it on.'),
        r.gained.length ? h('div', { class: 'muted' }, 'Gain: ' + r.gained.join(', ')) : '', r.lost.length ? h('div', { class: 'muted' }, 'Lose: ' + r.lost.join(', ')) : '', h('div', { class: 'muted' }, 'Nothing has been saved. To make this change, use Feature access.' + (r.truncated ? ' Very many schools: only the first 500 were counted.' : ''))));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e))); }
  }
  body.replaceChildren(h('div', { class: 'fa-row' }, key, state, rollout, plans, roles, h('button', { class: 'btn gold', type: 'button', onclick: run }, 'Preview')), out);
}

function drift({ h, body, toast }) {
  const out = h('div', {});
  async function apply(schoolId) { const reason = ask(toast, schoolId ? 'Why save the settings for ' + schoolId + '?' : 'Why save the correct settings for every school that differs?'); if (!reason) return; try { const r = await call('adminFeatureApply', { reason, schoolId: schoolId || '' }); toast('Checked ' + r.checked + ', saved ' + r.updated + '.'); load(); } catch (e) { toast(failText(e)); } }
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminFeatureDrift');
      out.replaceChildren(card(h, r.drifted ? r.drifted + ' of ' + r.schools + ' schools have out-of-date settings' : 'All ' + r.schools + ' schools match the rules', h('div', { class: 'muted' }, r.features + ' features in the catalogue.' + (r.truncated ? ' Only the first 500 schools were checked.' : '')),
        r.drifted ? h('div', { class: 'fa-row' }, h('button', { class: 'btn gold', type: 'button', onclick: () => apply('') }, 'Save the correct settings for all of them')) : ''),
        r.items.length ? table(h, ['School', 'Plan', 'Problem', 'Would switch on', 'Would switch off', 'Beta or role changes', ''], r.items.map((x) => [x.name || x.schoolId, x.plan, x.missing ? 'Nothing saved' : 'Out of date', x.turnOn.join(', '), x.turnOff.join(', '), x.beta.concat(x.roles).join(', '), h('button', { class: 'btn sm', type: 'button', onclick: () => apply(x.schoolId) }, 'Save')])) : '');
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  body.replaceChildren(out); load();
}

function history({ h, body }) {
  const out = h('div', {}); const key = h('input', { placeholder: 'One feature key only? Leave empty for all', maxlength: '30' });
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try { const r = await call('adminFeatureHistory', key.value.trim() ? { key: key.value.trim() } : {}); out.replaceChildren(table(h, ['When', 'Who', 'What', 'School', 'Reason', 'Detail'], r.items.map((x) => [when(x.atMs), x.actor, x.action, x.schoolId || 'all', x.reason, x.detail]))); }
    catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e))); }
  }
  key.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') load(); });
  body.replaceChildren(h('div', { class: 'fa-row' }, key, h('button', { class: 'btn gold', type: 'button', onclick: load }, 'Show')), out); load();
}
