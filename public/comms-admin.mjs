// Super Admin message templates and scheduling (Mark 4, batch B6): reusable messages with {schoolName} and {planName} fill-ins, and messages that go out to schools at a chosen time (India time).
// Messages appear inside each school's own dashboard only. Email, SMS and WhatsApp are not connected. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.cm-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.cm-row input,.cm-row select,.cm-row textarea{min-width:140px}.cm-wrap{overflow-x:auto}.cm-wrap table{width:100%;border-collapse:collapse}.cm-wrap th,.cm-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}'
  + '.cm-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.cm-col{display:flex;flex-direction:column;gap:.4rem}.cm-col input,.cm-col select,.cm-col textarea{width:100%;box-sizing:border-box}.cm-bad{color:#b3261e}.cm-ok{color:#1b6b3a}.cm-warn{color:#8a5a00}';
const TABS = [['templates', 'Templates'], ['schedule', 'Schedule a message']];
const KIND = { announcement: 'Announcement', renewal: 'Renewal reminder', payment: 'Payment alert', maintenance: 'Maintenance notice', targeted: 'Targeted message' };
const FIXED = [['all', 'All schools (not archived)'], ['status:trial', 'Schools on trial'], ['status:active', 'Active schools'], ['status:suspended', 'Suspended schools'], ['ids', 'Chosen schools (type their IDs)']];
const STATUS = { pending: 'Waiting', sending: 'Sending', sent: 'Sent', failed: 'Failed', cancelled: 'Cancelled' };
const ask = (toast, q) => { const v = window.prompt(q + ' (at least 5 characters)', ''); return v && v.trim().length >= 5 ? v.trim() : (v === null ? '' : (toast('Give a reason of at least 5 characters.'), '')); };
const when = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 16).replace('T', ' ') + ' IST' : '');
const table = (h, head, rows) => h('div', { class: 'cm-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here yet.'))])));
const failed = (h, out, e, again) => out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: again }, 'Try again'));
const field = (h, label, el) => h('label', { class: 'cm-col' }, label, el);

export async function viewCommsTools({ h, show, toast, parts }) {
  let tab = parts[1] || 'templates'; if (!TABS.some(([k]) => k === tab)) tab = 'templates';
  const body = h('div', {}); const tabs = h('div', { class: 'cm-row' });
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => { tab = k; draw(); } }, l))); (tab === 'templates' ? loadTemplates : loadSchedule)(); };

  async function loadTemplates() {
    body.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminTemplateList'); let editing = '';
      const name = h('input', { maxlength: '60', placeholder: 'For example: Renewal notice' }); const kind = h('select', {}, r.kinds.map((k) => h('option', { value: k }, KIND[k] || k)));
      const title = h('input', { maxlength: '100' }); const msg = h('textarea', { rows: '5', maxlength: '1000' }); const saveBtn = h('button', { class: 'btn gold', type: 'button' }, 'Save template');
      const clear = () => { editing = ''; name.value = ''; title.value = ''; msg.value = ''; kind.value = r.kinds[0]; saveBtn.textContent = 'Save template'; };
      saveBtn.onclick = async () => { saveBtn.disabled = true; try { await call('adminTemplateSave', { id: editing, name: name.value, kind: kind.value, title: title.value, body: msg.value }); toast('Template saved.'); loadTemplates(); } catch (e) { toast(failText(e)); saveBtn.disabled = false; } };
      body.replaceChildren(
        h('div', { class: 'cm-card' }, h('b', {}, 'Saved templates'), table(h, ['Name', 'Type', 'Title', ''], r.items.map((t) => [t.name, KIND[t.kind] || t.kind, t.title, h('span', {},
          h('button', { class: 'btn', type: 'button', onclick: () => { editing = t.id; name.value = t.name; kind.value = t.kind; title.value = t.title; msg.value = t.body; saveBtn.textContent = 'Save changes'; window.scrollTo(0, document.body.scrollHeight); } }, 'Edit'), ' ',
          h('button', { class: 'btn', type: 'button', onclick: async () => { if (!window.confirm('Delete the template "' + t.name + '"? Messages already scheduled keep their own copy.')) return; try { await call('adminTemplateDelete', { id: t.id }); toast('Template deleted.'); loadTemplates(); } catch (e) { toast(failText(e)); } } }, 'Delete'))]))),
        h('div', { class: 'cm-card cm-col' }, h('b', {}, 'New template or edit'), h('div', { class: 'muted' }, 'Write {schoolName} and {planName} where each school\'s own name and plan should appear. No other words in curly brackets are allowed.'),
          field(h, 'Template name (only you see this)', name), field(h, 'Type', kind), field(h, 'Title', title), field(h, 'Message', msg), h('div', { class: 'cm-row' }, saveBtn, h('button', { class: 'btn', type: 'button', onclick: clear }, 'Clear'))));
    } catch (e) { failed(h, body, e, loadTemplates); }
  }

  async function loadSchedule() {
    body.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const [l, t] = await Promise.all([call('adminScheduleList'), call('adminTemplateList')]);
      const audOptions = [...FIXED.slice(0, 4), ...l.plans.map((p) => ['plan:' + p.id, 'Schools on the ' + p.name + ' plan']), FIXED[4]];
      const tpl = h('select', {}, [h('option', { value: '' }, 'Write a new message')].concat(t.items.map((x) => h('option', { value: x.id }, x.name)))); const kind = h('select', {}, t.kinds.map((k) => h('option', { value: k }, KIND[k] || k)));
      const title = h('input', { maxlength: '100' }); const msg = h('textarea', { rows: '4', maxlength: '1000' }); const aud = h('select', {}, audOptions.map(([k, v]) => h('option', { value: k }, v))); const ids = h('input', { placeholder: 'School IDs, separated by commas (only for chosen schools)' });
      const at = h('input', { type: 'datetime-local' }); const out = h('div', { class: 'cm-card' }, h('span', { class: 'muted' }, 'Use Preview to see who will receive it.'));
      tpl.onchange = () => { const x = t.items.find((i) => i.id === tpl.value); if (x) { kind.value = x.kind; title.value = x.title; msg.value = x.body; } };
      const idList = () => ids.value.split(/[\s,]+/).filter(Boolean); const sendAt = () => Date.parse(at.value + ':00+05:30');
      const preview = async () => { try { const p = await call('adminSchedulePreview', { audience: aud.value, ids: idList(), title: title.value, body: msg.value }); out.replaceChildren(h('b', {}, p.count + ' school(s) match right now'), h('div', { class: 'muted' }, p.names.join(', ') + (p.count > p.names.length ? ' and more' : '') + (p.truncated ? ' (only the first 500 schools were checked)' : '')), p.sample ? h('div', { class: 'cm-card' }, h('b', {}, 'First message as it will read'), h('div', {}, p.sample.title), h('div', { class: 'muted' }, p.sample.body)) : ''); } catch (e) { out.replaceChildren(h('span', { class: 'cm-bad' }, failText(e))); } };
      const go = h('button', { class: 'btn gold', type: 'button', onclick: async () => {
        if (!at.value) { toast('Choose a date and time (India time).'); return; } const reason = ask(toast, 'Why is this message being scheduled?'); if (!reason) return;
        if (!window.confirm('Schedule "' + title.value + '" for ' + when(sendAt()) + '? It will be sent without asking again.')) return;
        go.disabled = true; try { await call('adminScheduleCreate', { templateId: tpl.value || undefined, kind: kind.value, title: title.value, body: msg.value, audience: aud.value, ids: idList(), sendAtMs: sendAt(), reason }); toast('Scheduled.'); loadSchedule(); } catch (e) { toast(failText(e)); go.disabled = false; } } }, 'Schedule it');
      body.replaceChildren(
        h('div', { class: 'cm-card cm-col' }, h('b', {}, 'Schedule a message'), h('div', { class: 'muted' }, 'It goes to the top of each school owner\'s dashboard at the chosen time. Email, SMS and WhatsApp are not connected. Messages are checked every 15 minutes, so a message may arrive up to 15 minutes after the chosen time.'),
          field(h, 'Start from a template', tpl), field(h, 'Type', kind), field(h, 'Title', title), field(h, 'Message', msg), field(h, 'Send to', aud), ids, field(h, 'Send at (India time)', at), h('div', { class: 'cm-row' }, h('button', { class: 'btn', type: 'button', onclick: preview }, 'Preview'), go), out),
        h('div', { class: 'cm-card' }, h('b', {}, 'Scheduled and sent'), table(h, ['Send time', 'Title', 'Type', 'Status', 'Schools', ''], l.items.map((x) => [when(x.sendAtMs), x.title, KIND[x.kind] || x.kind, h('span', { class: x.status === 'sent' ? 'cm-ok' : x.status === 'failed' ? 'cm-bad' : x.status === 'pending' ? 'cm-warn' : '' }, STATUS[x.status] || x.status, x.error ? ' - ' + x.error : ''), x.schools ? String(x.schools) : '',
          x.status === 'pending' ? h('button', { class: 'btn', type: 'button', onclick: async () => { const reason = ask(toast, 'Why is it being cancelled?'); if (!reason) return; try { await call('adminScheduleCancel', { id: x.id, reason }); toast('Cancelled.'); loadSchedule(); } catch (e) { toast(failText(e)); } } }, 'Cancel') : ''])),
          h('div', { class: 'muted' }, 'Delivery and read counts for sent messages are on the Reminders and delivery screen.')));
    } catch (e) { failed(h, body, e, loadSchedule); }
  }
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Templates and scheduling'), h('p', { class: 'muted' }, 'Save messages you send often, and send a message to schools at a time you choose.'), tabs, body)); draw();
}
