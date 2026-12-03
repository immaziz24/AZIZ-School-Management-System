// Super Admin reminders and delivery (Mark 4, batch B4): which schools are due a renewal or payment reminder, sending them (or switching on the automatic daily send), and how many schools received and read each message.
// Messages appear inside each school's own dashboard only. Email, SMS and WhatsApp are not connected. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.nt-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.nt-row input,.nt-row select{min-width:120px}.nt-wrap{overflow-x:auto}.nt-wrap table{width:100%;border-collapse:collapse}.nt-wrap th,.nt-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}'
  + '.nt-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.nt-bad{color:#b3261e}.nt-warn{color:#8a5a00}.nt-ok{color:#1b6b3a}';
const TABS = [['reminders', 'Reminders'], ['delivery', 'Delivery']];
const REASON = { 'trial-ending': 'Trial ending', 'trial-ended': 'Trial ended', 'plan-renewal': 'Plan renewal', 'invoice-overdue': 'Overdue invoice' };
const ask = (toast, q) => { const v = window.prompt(q + ' (at least 5 characters)', ''); return v && v.trim().length >= 5 ? v.trim() : (v === null ? '' : (toast('Give a reason of at least 5 characters.'), '')); };
const when = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 16).replace('T', ' ') : '');
const table = (h, head, rows) => h('div', { class: 'nt-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing to show.'))])));
const failed = (h, out, e, again) => out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: again }, 'Try again'));

export async function viewNotifyTools({ h, show, toast, parts }) {
  let tab = parts[1] || 'reminders'; if (!TABS.some(([k]) => k === tab)) tab = 'reminders';
  const body = h('div', {}); const tabs = h('div', { class: 'nt-row' });
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => { tab = k; draw(); } }, l))); body.replaceChildren(); ({ reminders, delivery })[tab]({ h, body, toast }); };
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Reminders and delivery'), h('p', { class: 'muted' }, 'Renewal and payment reminders appear at the top of each school owner\'s dashboard. Email, SMS and WhatsApp are not connected. To write your own message, use Notifications.'), tabs, body));
  draw();
}

function reminders({ h, body, toast }) {
  const out = h('div', {}); body.replaceChildren(out); const f = {};
  const run = async () => {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminNotifyPreview'); const p = r.policy; f.ar = h('input', { type: 'checkbox' }); f.ap = h('input', { type: 'checkbox' }); f.ar.checked = p.autoRenewal; f.ap.checked = p.autoPayment; f.rd = h('input', { type: 'text', maxlength: '2', value: String(p.renewalDays) }); f.cd = h('input', { type: 'text', maxlength: '2', value: String(p.cooldownDays) });
      const n = (k) => r.due.filter((x) => x.kind === k && x.sendable).length;
      out.replaceChildren(h('div', { class: 'nt-card' }, h('b', {}, r.sendable + ' reminder(s) ready to send'), r.truncated ? h('div', { class: 'nt-warn' }, 'Very many schools: only the first 500 were checked.') : '',
        h('div', { class: 'nt-row' }, h('button', { class: 'btn gold', type: 'button', ...(n('renewal') ? {} : { disabled: 'disabled' }), onclick: () => send('renewal', n('renewal')) }, 'Send renewal reminders (' + n('renewal') + ')'), h('button', { class: 'btn gold', type: 'button', ...(n('payment') ? {} : { disabled: 'disabled' }), onclick: () => send('payment', n('payment')) }, 'Send payment reminders (' + n('payment') + ')'), h('button', { class: 'btn', type: 'button', onclick: run }, 'Refresh'))),
        table(h, ['School', 'Why', 'When', 'Last reminder', 'Ready'], r.due.map((x) => [h('span', {}, h('b', {}, x.name), h('div', { class: 'muted' }, x.schoolId)), REASON[x.reason] || x.reason, x.kind === 'payment' ? x.count + ' overdue invoice(s)' : (x.daysLeft < 0 ? -x.daysLeft + ' day(s) ago' : x.daysLeft === 0 ? 'Today' : 'In ' + x.daysLeft + ' day(s)'), x.lastMs ? when(x.lastMs) : 'Never', x.sendable ? h('span', { class: 'nt-ok' }, 'Yes') : h('span', { class: 'muted' }, 'Sent recently')])),
        h('div', { class: 'nt-card' }, h('b', {}, 'Automatic daily reminders'), h('div', { class: 'muted' }, 'Both are off until you switch them on. Each morning the server then sends the reminders that are due, never the same one twice inside the waiting time, and at most 100 schools per day.'),
          h('div', { class: 'nt-row' }, h('label', {}, f.ar, ' Renewal reminders'), h('label', {}, f.ap, ' Overdue payment reminders')), h('div', { class: 'nt-row' }, h('label', {}, 'Warn this many days before: ', f.rd), h('label', {}, 'Wait this many days between reminders: ', f.cd), h('button', { class: 'btn', type: 'button', onclick: save }, 'Save'))));
    } catch (e) { failed(h, out, e, run); }
  };
  async function send(kind, count) {
    if (!window.confirm('Send ' + count + ' ' + kind + ' reminder(s) now? Each school owner sees it on their dashboard.')) return;
    try { const r = await call('adminNotifyRun', { kind }); toast('Sent to ' + r.schools + ' school(s).'); run(); } catch (e) { toast(failText(e)); }
  }
  async function save() {
    const a = f.rd.value.trim(); const b = f.cd.value.trim(); if (!/^\d{1,2}$/.test(a) || !/^\d{1,2}$/.test(b)) { toast('Days are whole numbers.'); return; } const reason = ask(toast, 'Why are the reminder settings changing?'); if (!reason) return;
    try { await call('adminNotifyPolicySet', { autoRenewal: f.ar.checked, autoPayment: f.ap.checked, renewalDays: Number(a), cooldownDays: Number(b), reason }); toast('Saved.'); run(); } catch (e) { toast(failText(e)); }
  }
  run();
}

function delivery({ h, body }) {
  const out = h('div', {}); body.replaceChildren(out);
  const run = async () => {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminMessageStats'); out.replaceChildren(h('p', { class: 'muted' }, 'The latest 15 messages. Up to 100 schools are checked for each.'),
        table(h, ['Sent', 'Type', 'Title', 'Schools', 'Delivered', 'Read'], r.messages.map((m) => [when(m.atMs), m.kind, m.title, String(m.recipients) + (m.checked < m.recipients ? ' (first ' + m.checked + ' checked)' : ''), String(m.delivered), m.readPct === null ? '-' : m.read + ' (' + m.readPct + '%)'])),
        h('h3', {}, 'Schools not reading messages'), h('p', { class: 'muted' }, 'These schools were sent something over a week ago and have opened none of it.'), table(h, ['School'], r.silent.map((s) => [h('span', {}, h('b', {}, s.name), h('div', { class: 'muted' }, s.schoolId))])),
        h('div', { class: 'nt-row' }, h('button', { class: 'btn', type: 'button', onclick: run }, 'Refresh')));
    } catch (e) { failed(h, out, e, run); }
  };
  run();
}
