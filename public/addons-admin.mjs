// Super Admin: add-on services. Pick a school, preview an itemised quote, then apply it. All server text is shown as plain text.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message : 'Something went wrong. Check the internet and that the server functions are deployed.');
const rs = (n) => 'Rs ' + Number(n || 0).toLocaleString('en-IN');

export async function viewAddons(tools) {
  const { h, show, parts } = tools;
  const id = decodeURIComponent(parts[1] || '');
  show(h('div', { class: 'muted' }, 'Loading...'));
  try { if (id) drawSchool(tools, await call('adminAddonGet', { schoolId: id })); else drawHome(tools, await call('adminAddonList')); } catch (e) { show(h('div', { class: 'muted' }, failText(e))); }
}

function drawHome({ h, show, toast }, data) {
  const boxes = Object.entries(data.prices).map(([key, price]) => {
    const el = h('input', { type: 'number', min: '1', 'aria-label': data.names[key] }); el.value = price;
    return { key, el, row: h('label', { style: 'display:block;margin:.4rem 0' }, h('span', { style: 'display:block' }, data.names[key] + ' (Rs)'), el) };
  });
  const save = h('button', { class: 'btn', type: 'button', onclick: async () => {
    try { await call('adminAddonPrices', { prices: Object.fromEntries(boxes.map((b) => [b.key, b.el.value])) }); toast('Prices saved.'); } catch (e) { toast(failText(e)); }
  } }, 'Save prices');
  show(h('h2', {}, 'Add-on services'),
    data.schools.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('tbody', {}, data.schools.map((s) => h('tr', {}, h('td', {}, s.name), h('td', {}, h('a', { class: 'btn sm', href: '#/addons/' + encodeURIComponent(s.id) }, 'Open'))))))) : h('div', { class: 'empty' }, 'No schools yet.'),
    h('div', { class: 'card' }, h('details', {}, h('summary', {}, 'Add-on prices'), boxes.map((b) => b.row), save)));
}

function drawSchool(tools, data) {
  const { h, show, toast } = tools;
  const reload = async () => drawSchool(tools, await call('adminAddonGet', { schoolId: data.id }));
  const preview = h('div', {});
  const stale = () => preview.replaceChildren();
  const rows = data.catalog.map((a) => {
    const pick = h('input', { type: 'checkbox', 'aria-label': a.name, onchange: stale }); pick.disabled = Boolean(a.why);
    const qty = a.type === 'monthly' ? h('input', { type: 'number', min: '1', max: '20', 'aria-label': a.name + ' quantity', oninput: stale, style: 'width:5rem' }) : null; if (qty) qty.value = '1';
    const amount = a.type === 'from' || a.type === 'amount' ? h('input', { type: 'number', min: String(a.price || 1), 'aria-label': a.name + ' amount', oninput: stale, style: 'width:8rem' }) : null; if (amount && a.price) amount.value = a.price;
    const note = a.type === 'amount' || a.type === 'from' ? h('input', { maxlength: '100', 'aria-label': a.name + ' note', placeholder: a.type === 'amount' ? 'What it is for' : 'Note (optional)', oninput: stale }) : null;
    const beyond = a.confirm ? h('input', { type: 'checkbox', onchange: stale }) : null;
    const price = a.type === 'monthly' ? rs(a.price) + ' a month' : a.type === 'fixed' ? rs(a.price) + ' once' : a.type === 'from' ? 'from ' + rs(a.price) : 'as quoted';
    const read = () => ({ key: a.key, qty: qty ? qty.value : 1, amount: amount ? amount.value : undefined, note: note ? note.value : '', beyond: beyond ? beyond.checked : false });
    return { pick, read, row: h('div', { style: 'margin:.6rem 0' }, h('label', {}, pick, ' ' + a.name + ' (' + price + ')'),
      a.why ? h('div', { class: 'muted' }, a.why) : h('div', {}, qty, ' ', amount, ' ', note, beyond ? h('label', { style: 'display:block' }, beyond, ' Outside what the plan already includes') : '')) };
  });
  const items = () => rows.filter((r) => r.pick.checked).map((r) => r.read());
  const show_ = h('button', { class: 'btn gold', type: 'button', onclick: async () => {
    stale();
    const chosen = items();
    try {
      const q = await call('adminAddonQuote', { schoolId: data.id, items: chosen });
      const apply = h('button', { class: 'btn gold', type: 'button', onclick: async () => {
        apply.disabled = true;
        try { await call('adminAddonApply', { schoolId: data.id, items: chosen }); toast('Added and invoiced.'); await reload(); } catch (e) { toast(failText(e)); apply.disabled = false; }
      } }, 'Apply and invoice');
      preview.replaceChildren(h('h3', {}, 'Quote for ' + data.name), h('ul', {}, q.lines.map((l) => h('li', {}, l.name + (l.qty > 1 ? ' x ' + l.qty : '') + ': ' + rs(l.amount) + (l.kind === 'monthly' ? ' a month' : ' once') + (l.note ? ' (' + l.note + ')' : '')))),
        h('p', {}, 'Every month: ' + rs(q.monthly) + '. One time: ' + rs(q.once) + '. No GST. The first month of a monthly add-on is charged by days.'), apply);
    } catch (e) { toast(failText(e)); }
  } }, 'Preview quote');
  const endStudents = (x) => h('button', { class: 'btn sm', type: 'button', onclick: async () => {
    const send = (confirmBelowUse) => call('adminAddonEnd', { schoolId: data.id, addonId: x.id, confirmBelowUse });
    try { await send(false); } catch (e) {
      if (!/Confirm to end/.test(failText(e)) || !window.confirm(failText(e))) { toast(failText(e)); return; }
      try { await send(true); } catch (again) { toast(failText(again)); return; }
    }
    toast('Ended.'); await reload();
  } }, 'End');
  const on = [...data.students.map((x) => h('li', {}, x.students + ' extra students, ' + rs(x.priceInr) + ' a month since ' + x.startedOn + ' ', endStudents(x))),
    ...data.storage.map((x) => h('li', {}, x.mb + ' MB extra storage, ' + rs(x.priceInr) + ' a month since ' + x.startedOn + ' (end it on Storage tools)'))];
  show(h('a', { href: '#/addons' }, 'All schools'), h('h2', {}, data.name),
    h('p', { class: 'muted' }, 'Plan: ' + (data.plan || 'none') + '. Student limit: ' + data.studentLimit + '. Storage: ' + data.storageMb + ' MB.'),
    h('div', { class: 'card' }, h('h3', {}, 'Running monthly'), on.length ? h('ul', {}, on) : h('div', { class: 'muted' }, 'Nothing.')),
    h('div', { class: 'card' }, h('h3', {}, 'Add'), rows.map((r) => r.row), show_, preview));
}
