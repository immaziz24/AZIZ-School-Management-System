// Super Admin messaging screen (Mark 5, batch C3, SA-286 to SA-290): messaging bills you type in, a retry queue for scheduled messages that failed, which optional notices a school
// has switched off (with a consent log), and delivery and reading figures. Messages are delivered inside each school's own dashboard: no email or text message provider is connected.
// All figures come from the server; text from the server is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.mq-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.mq-wrap{overflow-x:auto}.mq-wrap table{width:100%;border-collapse:collapse}.mq-wrap th,.mq-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line)}'
  + '.mq-num{text-align:right!important;white-space:nowrap}.mq-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.mq-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:.6rem}'
  + '.mq-form label{display:block;margin:.4rem 0 .15rem}.mq-form input,.mq-form select,.mq-form textarea{max-width:340px;width:100%}';
const rs = (n) => (n === null || n === undefined ? '-' : 'Rs ' + (Math.round(Number(n) * 100) / 100).toLocaleString('en-IN'));
const pc = (n) => (n === null || n === undefined ? '-' : n + '%');
const KIND = { announcement: 'Announcement', targeted: 'Targeted notice', renewal: 'Renewal', payment: 'Payment', maintenance: 'Maintenance', storage: 'Storage' };
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '-');
const table = (h, head, rows, numCols = []) => h('div', { class: 'mq-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: numCols.includes(i) ? 'mq-num' : '' }, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: numCols.includes(i) ? 'mq-num' : '' }, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here yet.'))])));
const card = (h, title, ...kids) => h('div', { class: 'mq-card' }, h('b', {}, title), ...kids);
const tile = (h, label, value) => h('div', { class: 'mq-card' }, h('div', { class: 'muted' }, label), h('div', { style: 'font-size:1.5rem;font-weight:700' }, String(value)));
const opts = (h, list) => list.map(([v, t]) => h('option', { value: v }, t));
const HOW = [['phone', 'Phone call'], ['whatsapp', 'WhatsApp'], ['email', 'Email'], ['visit', 'Visit'], ['other', 'Other']];

export async function viewMessaging({ h, show, toast }) {
  const body = h('div', {}); let data = null;
  const reload = async () => { body.replaceChildren(h('div', { class: 'muted' }, 'Loading...')); try { data = await call('adminMessaging', {}); draw(); } catch (e) { body.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: reload }, 'Try again')); } };
  const save = async (payload, done) => { try { await call('adminMessagingSet', payload); toast(done); await reload(); } catch (e) { toast(failText(e)); } };

  const costCard = () => { const c = data.costs; const f = { channel: h('select', {}, opts(h, [['email', 'Email'], ['sms', 'Text message'], ['whatsapp', 'WhatsApp'], ['other', 'Other']])), provider: h('input', { type: 'text' }), date: h('input', { type: 'date', value: data.today }), amount: h('input', { type: 'number', min: '1' }), messages: h('input', { type: 'number', min: '1' }), note: h('input', { type: 'text' }) };
    return card(h, 'Provider cost tracking', h('div', { class: 'muted' }, 'No email or text message provider is connected, and messages to schools are delivered inside their dashboard at no cost. If you start paying a provider, type each bill here to see what a message costs you.'),
      h('div', { class: 'mq-grid' }, tile(h, 'Spent on providers', rs(c.total)), tile(h, 'Bills recorded', c.bills), ...c.channels.map((x) => tile(h, x.label + ': cost per message', x.perMessage === null ? '-' : rs(x.perMessage)))),
      table(h, ['Month', 'Provider spend', 'In-app messages sent (latest 30 only)'], c.months.map((m) => [m.month, rs(m.spend), String(m.inApp)]), [1, 2]),
      h('div', { class: 'mq-form' }, h('label', {}, 'Kind of message'), f.channel, h('label', {}, 'Who sent the bill'), f.provider, h('label', {}, 'Bill date'), f.date, h('label', {}, 'Amount (whole rupees)'), f.amount, h('label', {}, 'Messages the bill covers'), f.messages, h('label', {}, 'Note (optional)'), f.note),
      h('div', { class: 'mq-row' }, h('button', { class: 'btn gold', type: 'button', onclick: () => save({ kind: 'costAdd', item: { channel: f.channel.value, provider: f.provider.value, date: f.date.value, amount: f.amount.value, messages: f.messages.value, note: f.note.value } }, 'Bill recorded.') }, 'Record bill')),
      table(h, ['Date', 'Kind', 'Provider', 'Amount', 'Messages', ''], c.items.map((x) => [x.date, x.channel, x.provider, rs(x.amount), String(x.messages), x.voided ? h('span', { class: 'muted' }, 'Voided') : h('button', { class: 'btn', type: 'button', onclick: () => save({ kind: 'costVoid', id: x.id }, 'Voided.') }, 'Void')]), [3, 4])); };
  const retryCard = () => { const q = data.queue; const STATE = { ready: 'Will be tried again within 30 minutes', waiting: 'Waiting before the next try', manual: 'Needs you' };
    const retry = (x) => { if (x.stuck && !window.confirm('This message stopped part-way, so some schools may already have it. Check the delivery report first. Send again anyway?')) return; save({ kind: 'retryNow', id: x.id, confirmStuck: x.stuck }, 'Put back in line. It goes out within 15 minutes.'); };
    return card(h, 'Retry queue', h('div', { class: 'muted' }, 'A scheduled message that failed and delivered nothing is tried again by itself up to 3 times, waiting longer each time. One that stopped part-way, or found no school to send to, waits for you. This covers scheduled messages only.'),
      table(h, ['Message', 'What happened', 'Tries', 'Status', ''], q.map((x) => [x.title, x.error, String(x.attempts), STATE[x.state] + (x.nextMs ? ' (' + when(x.nextMs) + ')' : ''), h('button', { class: 'btn', type: 'button', onclick: () => retry(x) }, 'Retry now')]), [2])); };
  const prefCard = () => { const f = { school: h('select', {}, [h('option', { value: '' }, 'Choose a school'), ...data.schools.map((s) => h('option', { value: s.id }, s.name))]), kind: h('select', {}, opts(h, data.optional.map((k) => [k, KIND[k]]))), off: h('select', {}, opts(h, [['true', 'Switch off'], ['false', 'Switch back on']])), how: h('select', {}, opts(h, HOW)), note: h('input', { type: 'text', placeholder: 'For example: principal asked on the phone' }) };
    return card(h, 'Communication preferences, unsubscribe and consent', h('div', { class: 'muted' }, 'When a school asks to stop announcements or targeted notices, record it here and they are no longer sent to that school. ' + data.essential.map((k) => KIND[k].toLowerCase()).join(', ') + ' notices are essential and always go out. Schools cannot change this from their own dashboard yet: you record the request they make to you.'),
      h('div', { class: 'mq-form' }, h('label', {}, 'School'), f.school, h('label', {}, 'Notice'), f.kind, h('label', {}, 'Change'), f.off, h('label', {}, 'How the school asked'), f.how, h('label', {}, 'Note (optional)'), f.note),
      h('div', { class: 'mq-row' }, h('button', { class: 'btn gold', type: 'button', onclick: () => save({ kind: 'prefSet', item: { schoolId: f.school.value, kind: f.kind.value, optOut: f.off.value === 'true', how: f.how.value, note: f.note.value } }, 'Recorded.') }, 'Record choice')),
      h('b', {}, 'Schools that switched something off'), table(h, ['School', 'Switched off'], data.prefs.map((p) => [p.name, p.optOut.map((k) => KIND[k] || k).join(', ')])),
      h('b', {}, 'Consent log'), table(h, ['When', 'School', 'Notice', 'Choice', 'How', 'Note', 'Recorded by'], data.log.map((l) => [when(l.atMs), l.schoolName, KIND[l.kind] || l.kind, l.action === 'opt-out' ? 'Switched off' : 'Switched on', l.how, l.note || '', l.byEmail || '']))); };
  const statCard = () => { const a = data.analytics; const t = a.total;
    return card(h, 'Delivery and engagement', h('div', { class: 'muted' }, data.note + ' "Delivered" means the message reached the school\'s inbox; "read" means someone at the school opened it.'),
      h('div', { class: 'mq-grid' }, tile(h, 'Messages checked', t.messages), tile(h, 'Delivered', pc(t.deliveredPct)), tile(h, 'Read, of those delivered', pc(t.readPct)), tile(h, 'Typical time to read', t.medianHoursToRead === null ? '-' : t.medianHoursToRead + ' hours')),
      h('b', {}, 'By kind of message'), table(h, ['Kind', 'Messages', 'Delivered', 'Read', 'Typical time to read'], a.byKind.map((k) => [KIND[k.kind] || k.kind, String(k.messages), pc(k.deliveredPct), pc(k.readPct), k.medianHoursToRead === null ? '-' : k.medianHoursToRead + ' h']), [1, 2, 3, 4]),
      h('b', {}, 'Week by week'), table(h, ['Weeks ago', 'Messages', 'Delivered to', 'Read'], a.weeks.map((w) => [String(w.weeksAgo), String(w.messages), String(w.delivered), String(w.read)]), [0, 1, 2, 3])); };
  const draw = () => body.replaceChildren(...(data.truncated ? [h('div', { class: 'muted' }, 'Some lists were cut short, so figures may be a little low.')] : []), costCard(), retryCard(), prefCard(), statCard());

  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Messaging'), h('div', { class: 'muted' }, 'Costs, failed messages, who switched off which notices, and how many messages arrive and get read.'), body));
  await reload();
}
