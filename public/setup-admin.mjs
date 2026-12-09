// Super Admin: setup projects. One per school: package checklist, agreed scope, training sessions, steps up to go-live.
// All text from the server is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message : 'Something went wrong. Check the internet and that the server functions are deployed.');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export async function viewSetup({ h, show, toast, parts }) {
  const id = decodeURIComponent(parts[1] || '');
  show(h('div', { class: 'muted' }, 'Loading...'));
  try { if (id) drawOne({ h, show, toast }, await call('adminSetupGet', { schoolId: id })); else drawList({ h, show }, await call('adminSetupList')); } catch (e) { show(h('div', { class: 'muted' }, failText(e))); }
}

function drawList({ h, show }, data) {
  const label = Object.fromEntries(data.stages);
  const state = (r) => (!r.started ? 'Not started' : r.live ? 'Live' : 'Next: ' + label[r.next]);
  show(h('h2', {}, 'Setup projects'),
    h('p', { class: 'muted' }, 'Track each school from discovery to go-live. Record the agreed scope before you take the setup fee.'),
    data.rows.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['School', 'Package', 'Progress', 'Go-live by', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, data.rows.map((r) => h('tr', {}, h('td', {}, r.name), h('td', {}, r.planId ? cap(r.planId) : '-'), h('td', {}, state(r)), h('td', {}, r.goLiveBy || '-'),
        h('td', {}, h('a', { class: 'btn sm', href: '#/setup/' + encodeURIComponent(r.id) }, 'Open'))))))) : h('div', { class: 'empty' }, 'No schools yet.'));
}

function drawOne(tools, data) {
  const { h, show, toast } = tools;
  const p = data.project;
  const save = async (extra) => {
    try { const r = await call('adminSetupSave', { schoolId: data.id, ...extra }); toast('Saved.'); drawOne(tools, { ...data, project: r.project }); } catch (e) { toast(failText(e)); drawOne(tools, data); }
  };
  const button = (text, run, gold) => h('button', { class: 'btn sm' + (gold ? ' gold' : ''), type: 'button', onclick: run }, text);
  const input = (labelText, attrs, value) => { const el = h('input', { 'aria-label': labelText, ...attrs }); if (value !== undefined) el.value = value; return [h('label', { style: 'display:block;margin:.4rem 0' }, h('span', { style: 'display:block' }, labelText), el), el]; };
  const card = (title, ...kids) => h('div', { class: 'card' }, h('h3', {}, title), ...kids);
  const head = [h('a', { href: '#/setup' }, 'All setup projects'), h('h2', {}, data.name)];

  if (!p) {
    const pick = h('select', { 'aria-label': 'Package' }, ['light', 'starter', 'elite', 'growth'].map((x) => h('option', { value: x }, cap(x))));
    pick.value = data.planId || 'light';
    show(...head, card('Start the setup project', h('p', { class: 'muted' }, data.planId ? 'This school is on, or chose, ' + cap(data.planId) + '.' : 'This school has not chosen one of the four plans.'), pick, ' ', button('Start', () => save({ action: 'start', planId: pick.value }), true)));
    return;
  }

  const steps = card('Steps', h('ul', {}, data.stages.map(([key, name]) => {
    const done = p.stages[key];
    if (done) return h('li', {}, '✓ ' + name + ' (' + done.on + ')' + (done.note ? ': ' + done.note : ''));
    if (key !== p.next || key === 'scope') return h('li', { class: 'muted' }, name);
    const note = h('input', { 'aria-label': name + ' note', maxlength: '500', placeholder: key === 'acceptance' ? 'Who accepted' : 'Note (optional)' });
    return h('li', {}, name + ' ', note, ' ', button('Mark done', () => save({ action: 'stage', id: key, note: note.value }), true));
  })), Object.keys(p.stages).length ? button('Reopen the last step', () => save({ action: 'reopen' })) : '');

  let scope;
  if (p.scope) {
    const s = p.scope;
    scope = card('Agreed scope', h('p', {}, s.records + ' records to migrate, ' + s.revisions + ' revisions, go-live by ' + s.goLiveBy + '. Agreed with ' + s.agreedWith + ' on ' + s.agreedOn + '.'), s.note ? h('p', { class: 'muted' }, s.note) : '');
  } else {
    const [a, records] = input('Records to migrate', { type: 'number', min: '0' });
    const [b, revisions] = input('Revisions included', { type: 'number', min: '0' });
    const [c, goLiveBy] = input('Go-live by', { type: 'date', min: data.today });
    const [d, agreedWith] = input('Agreed with (name)', { maxlength: '80' });
    const [e, note] = input('Note (optional)', { maxlength: '500' });
    scope = card('Agreed scope', p.stages.discovery ? h('div', {}, a, b, c, d, e, button('Sign off scope', () => save({ action: 'scope', records: records.value, revisions: revisions.value, goLiveBy: goLiveBy.value, agreedWith: agreedWith.value, note: note.value }), true)) : h('p', { class: 'muted' }, 'Finish discovery first.'));
  }

  let fee;
  if (p.fee) fee = card('Setup fee', h('p', {}, 'Rs ' + p.fee.amount.toLocaleString('en-IN') + ' received on ' + p.fee.on + '.'));
  else if (!p.scope) fee = card('Setup fee', h('p', { class: 'muted' }, 'Sign off the scope before taking the fee.'));
  else {
    const [a, amount] = input('Amount received (Rs)', { type: 'number', min: '1' });
    const [b, on] = input('Date received', { type: 'date', max: data.today }, data.today);
    fee = card('Setup fee', a, b, button('Record fee', () => save({ action: 'fee', amount: amount.value, on: on.value }), true));
  }

  const items = card('Package: ' + cap(p.planId), p.deliverables.map((x) => {
    const box = h('input', { type: 'checkbox', onchange: () => save({ action: 'deliverable', key: x.key, done: box.checked }) });
    box.checked = Boolean(x.on); box.disabled = !p.scope;
    return h('label', { style: 'display:block' }, box, ' ' + x.label + (x.on ? ' (' + x.on + ')' : ''));
  }));

  const [a, on] = input('Session date', { type: 'date', max: data.today }, data.today);
  const [b, note] = input('Note (optional)', { maxlength: '200' });
  const training = card('Training: ' + p.trainings.length + ' of ' + p.training, h('ul', {}, p.trainings.map((t) => h('li', {}, t.on + (t.note ? ': ' + t.note : '')))),
    p.scope && p.trainings.length < p.training ? h('div', {}, a, b, button('Record session', () => save({ action: 'training', on: on.value, note: note.value }), true)) : '');

  show(...head, steps, scope, fee, items, training);
}
