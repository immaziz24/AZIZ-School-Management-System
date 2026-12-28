// Super Admin screens for Mark 5, batch D (SA-143, SA-145 to SA-150):
//  - Support access: the super admin gives one member of staff short, read-only access to one school; the staff member opens it from here.
//  - Automation: notices the platform wants to send (renewal reminders, failed-payment follow-ups) wait for you to send or skip them; signals (anomalies, churn, health) can be reviewed; ticket sorting can be confirmed or corrected.
// All figures come from the server; text from the server is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.au-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.au-wrap{overflow-x:auto}.au-wrap table{width:100%;border-collapse:collapse}.au-wrap th,.au-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}'
  + '.au-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.au-form label{display:block;margin:.4rem 0 .15rem}.au-form input,.au-form select,.au-form textarea{max-width:340px;width:100%}.au-pre{white-space:pre-wrap;margin:.3rem 0}';
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN') : '-');
const opts = (h, list) => list.map(([v, t]) => h('option', { value: v }, t));
const card = (h, title, ...kids) => h('div', { class: 'au-card' }, h('b', {}, title), ...kids);
const table = (h, head, rows) => h('div', { class: 'au-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))), h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here yet.'))])));
const styleOnce = (h) => { if (!document.getElementById('au-style')) { const s = h('style', { id: 'au-style' }); s.textContent = STYLE; document.head.append(s); } };
const AREA = { profile: 'Profile', billing: 'Plan and billing', usage: 'Usage counts', tickets: 'Support tickets' };

// ---------- Support access (SA-143) ----------
export async function viewSupportAccess({ h, show, toast }) {
  styleOnce(h); const body = h('div', {}); let data = null;
  const reload = async () => { body.replaceChildren(h('div', { class: 'muted' }, 'Loading...')); try { data = await call('adminSupportAccessList', {}); draw(); } catch (e) { body.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', onclick: reload }, 'Try again')); } };
  const run = async (name, payload, done) => { try { const r = await call(name, payload); toast(done); await reload(); return r; } catch (e) { toast(failText(e)); return null; } };
  const stateText = (g) => (g.state === 'active' ? 'Active until ' + when(g.expiresMs) : g.state === 'revoked' ? 'Ended early' : 'Expired');
  const openView = async (g, out) => {
    out.replaceChildren(h('div', { class: 'muted' }, 'Opening...'));
    try {
      const r = await call('adminSupportView', { id: g.id }); const d = r.data; const kids = [h('div', { role: 'status', style: 'background:#5a3d00;color:#fff;border-radius:8px;padding:.6rem .9rem;margin:.4rem 0;font-weight:600' }, 'Support pass for ' + r.schoolName + ': read-only summary. Every time you open this, it is written to the audit log. Access ends ' + when(r.expiresMs) + '.'), h('b', {}, r.schoolName)]; // SA-M04 ACC150: a visible banner
      if (d.profile) kids.push(card(h, 'Profile', table(h, ['Name', 'Kind', 'Status', 'Owner email', 'City'], [[d.profile.name, d.profile.kind, d.profile.status, d.profile.ownerEmail || '-', d.profile.city || '-']])));
      if (d.billing) kids.push(card(h, 'Plan and billing', table(h, ['Plan', 'Status', 'Renews on', 'Unpaid invoices', 'Owing (Rs)'], [[d.billing.plan || '-', d.billing.status || '-', d.billing.renewsOn || '-', d.billing.unpaidInvoices === undefined ? '-' : String(d.billing.unpaidInvoices), d.billing.owing === undefined ? '-' : String(d.billing.owing)]])));
      if (d.usage) kids.push(card(h, 'Usage counts', table(h, ['Students', 'Limit', 'Staff', 'Storage (MB)', 'Last seen'], [[String(d.usage.students ?? '-'), d.usage.limit === undefined ? '-' : String(d.usage.limit), d.usage.staff === undefined ? '-' : String(d.usage.staff), d.usage.storageMb === undefined ? '-' : String(d.usage.storageMb), d.usage.lastSeenMs ? when(d.usage.lastSeenMs) : '-']])));
      if (d.tickets) kids.push(card(h, 'Support tickets', table(h, ['Subject', 'Status', 'Priority', 'Opened'], d.tickets.map((t) => [t.subject, t.status, t.priority, t.createdOn]))));
      out.replaceChildren(...kids); await reload();
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e))); }
  };
  const draw = () => {
    const kids = [h('p', { class: 'muted' }, 'Staff cannot open a school on their own. The super admin gives one person access to one school, for 1 to 72 hours, to see only the areas chosen. Student, family and money records are never part of it. It can be ended early, and every grant, view and end is in the audit log.')];
    if (data.team) {
      const staff = h('select', {}, h('option', { value: '' }, 'Choose a staff member'), opts(h, data.team.map((t) => [t.uid, t.email]))); const school = h('select', {}, h('option', { value: '' }, 'Choose a school'), opts(h, data.schools.map((s) => [s.id, s.name + ' (' + s.id + ')'])));
      const hours = h('input', { type: 'number', min: '1', max: '72', value: '24' }); const note = h('input', { type: 'text', maxlength: '200', placeholder: 'Why (optional)' }); const boxes = data.areas.map((a) => ({ a, el: h('input', { type: 'checkbox', checked: 'checked' }) }));
      kids.push(card(h, 'Give access', h('div', { class: 'au-form' }, h('label', {}, 'Staff member (must have the support permission)'), staff, h('label', {}, 'School'), school, h('label', {}, 'Hours (1 to 72)'), hours, h('label', {}, 'What they may see'), ...boxes.map((b) => h('label', {}, b.el, ' ' + AREA[b.a])), h('label', {}, 'Note'), note),
        h('div', { class: 'au-row' }, h('button', { class: 'btn gold', onclick: () => run('adminSupportAccessSet', { kind: 'grant', staffUid: staff.value, schoolId: school.value, hours: Number(hours.value), note: note.value, areas: boxes.filter((b) => b.el.checked).map((b) => b.a) }, 'Access given.') }, 'Give access'))));
    }
    const out = h('div', {});
    kids.push(card(h, data.team ? 'All grants' : 'Your access', table(h, ['School', 'Staff member', 'May see', 'Status', 'Opened', ''], data.items.map((g) => [g.schoolName + ' (' + g.schoolId + ')', g.staffEmail, g.areas.map((a) => AREA[a]).join(', '), stateText(g), g.views + ' time(s)',
      h('span', {}, g.state === 'active' && !data.team ? h('button', { class: 'btn', onclick: () => openView(g, out) }, 'Open') : null, g.state === 'active' && data.team ? h('button', { class: 'btn', onclick: () => run('adminSupportAccessSet', { kind: 'revoke', id: g.id }, 'Access ended.') }, 'End now') : null)]))), out);
    body.replaceChildren(...kids);
  };
  show(h('div', { class: 'row' }, h('h2', { style: 'flex:1' }, 'Support access')), body); await reload();
}

// ---------- Automation and review (SA-145 to SA-150) ----------
export async function viewAutomation({ h, show, toast, parts }) {
  styleOnce(h); const tab = ['notices', 'signals', 'tickets'].includes(parts && parts[1]) ? parts[1] : 'notices'; const body = h('div', {});
  const tabs = h('div', { class: 'au-row' }, [['notices', 'Notices to send'], ['signals', 'Signals'], ['tickets', 'Ticket sorting']].map(([k, t]) => h('a', { class: 'btn' + (k === tab ? ' gold' : ''), href: '#/automation/' + k }, t)));
  const fail = (e, again) => body.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', onclick: again }, 'Try again'));

  async function notices(preview) {
    body.replaceChildren(h('div', { class: 'muted' }, 'Loading...')); let d;
    try { d = await call('adminAutomation', { preview: preview === true }); } catch (e) { fail(e, () => notices(false)); return; }
    const act = async (payload, done) => { try { const r = await call('adminAutomationSet', payload); toast(typeof done === 'function' ? done(r) : done); await notices(false); } catch (e) { toast(failText(e)); } };
    const mode = h('select', {}, opts(h, [['review', 'Review first: nothing is sent until I send it'], ['auto', 'Send automatically every morning']])); mode.value = d.mode; const renew = h('input', { type: 'checkbox' }); renew.checked = d.renewals; const days = h('input', { type: 'number', min: '1', max: '30', value: String(d.renewalDays) });
    const pending = d.items.filter((x) => x.state === 'pending'); const picks = new Map();
    const row = (x) => { const box = h('input', { type: 'checkbox', checked: 'checked' }); picks.set(x.id, box); return [h('span', {}, x.state === 'pending' ? box : '', ' ', x.kind === 'renewal' ? 'Renewal reminder' : 'Payment follow-up'), x.schoolName, h('div', {}, h('b', {}, x.title), h('div', { class: 'au-pre muted' }, x.body)),
      x.state === 'pending' ? h('span', {}, h('button', { class: 'btn gold', onclick: () => act({ kind: 'decide', ids: [x.id], decision: 'send' }, (r) => (r.sent ? 'Sent.' : 'It was not sent: it is no longer needed.')) }, 'Send'), ' ', h('button', { class: 'btn', onclick: () => act({ kind: 'decide', ids: [x.id], decision: 'skip' }, 'Skipped.') }, 'Skip')) : (x.state === 'sent' ? 'Sent' + (x.autoSent ? ' automatically' : ' by ' + x.decidedByEmail) + (x.emailed ? ', emailed' : '') : x.state === 'skipped' ? 'Skipped by ' + x.decidedByEmail : x.state === 'expired' ? 'No longer needed' : 'Failed: ' + x.error), when(x.createdMs)]; };
    const kids = [h('p', { class: 'muted' }, 'The platform looks every morning for two kinds of notice: a reminder to schools that renew by hand, and a follow-up after a failed payment. Nothing here takes a payment. With "review first" each notice waits here with its full text until you send or skip it.'),
      card(h, 'Settings', h('div', { class: 'au-form' }, h('label', {}, 'How notices go out'), mode, h('label', {}, renew, ' Remind schools that renew by hand'), h('label', {}, 'Days before renewal'), days),
        h('div', { class: 'au-row' }, h('button', { class: 'btn gold', onclick: () => act({ kind: 'settings', followUpMode: mode.value, renewals: renew.checked, renewalDays: Number(days.value) }, 'Saved.') }, 'Save'), h('button', { class: 'btn', onclick: () => act({ kind: 'runNow', queueOnly: true }, (r) => r.queued + ' new notice(s) are waiting.') }, 'Look for notices now'), h('button', { class: 'btn', onclick: () => notices(true) }, 'Dry run: show what would be made')),
        h('div', { class: 'muted' }, d.lastRun ? 'Last morning run: ' + when(d.lastRun.atMs) + ', ' + d.lastRun.found + ' found, ' + d.lastRun.queued + ' queued, ' + d.lastRun.sent + ' sent.' : 'The morning run has not happened yet.'))];
    if (d.preview) kids.push(card(h, 'Dry run (nothing was written)', table(h, ['Kind', 'School', 'Notice', 'Already waiting?'], d.preview.map((x) => [x.kind === 'renewal' ? 'Renewal reminder' : 'Payment follow-up', x.schoolName, h('div', {}, h('b', {}, x.title), h('div', { class: 'au-pre muted' }, x.body)), x.alreadyQueued ? 'Yes' : 'No']))));
    kids.push(card(h, 'Waiting for you (' + pending.length + ')', pending.length ? h('div', { class: 'au-row' }, h('button', { class: 'btn gold', onclick: () => act({ kind: 'decide', ids: pending.filter((x) => picks.get(x.id) && picks.get(x.id).checked).map((x) => x.id), decision: 'send' }, (r) => r.sent + ' sent.') }, 'Send the ticked ones'), h('button', { class: 'btn', onclick: () => act({ kind: 'decide', ids: pending.filter((x) => picks.get(x.id) && picks.get(x.id).checked).map((x) => x.id), decision: 'skip' }, 'Skipped.') }, 'Skip the ticked ones')) : '',
      table(h, ['Kind', 'School', 'Notice', 'Action', 'Made'], d.items.map(row))));
    body.replaceChildren(...kids);
  }

  async function signals() {
    body.replaceChildren(h('div', { class: 'muted' }, 'Working out the signals. This can take a little while.')); let d;
    try { d = await call('adminSignals', {}); } catch (e) { fail(e, signals); return; }
    const noteBox = h('input', { type: 'text', maxlength: '200', placeholder: 'Note for the next button you press (optional)', style: 'max-width:420px;width:100%' });
    const review = async (s, status) => { const note = status === 'open' ? '' : noteBox.value.trim(); try { await call('adminSignalReview', { key: s.key, status, note }); toast('Saved.'); await signals(); } catch (e) { toast(failText(e)); } };
    const sigLine = (s) => h('div', { class: 'au-row' }, h('span', { class: 'pill ' + (s.level === 'bad' ? 'bad' : s.level === 'warn' ? 'warn' : '') }, s.kind === 'risk' ? 'Risk' : s.level === 'bad' ? 'Act' : 'Watch'), h('span', {}, s.text), h('span', { class: 'muted' }, s.review.status === 'open' ? 'Not reviewed' : (s.review.status === 'dismissed' ? 'Dismissed' : s.review.status === 'actioned' ? 'Acted on' : 'Reviewed') + (s.review.byEmail ? ' by ' + s.review.byEmail : '') + (s.review.note ? ': ' + s.review.note : '')),
      h('button', { class: 'btn', onclick: () => review(s, 'acknowledged') }, 'Reviewed'), h('button', { class: 'btn', onclick: () => review(s, 'actioned') }, 'Acted on'), h('button', { class: 'btn', onclick: () => review(s, 'dismissed') }, 'Dismiss 30 days'), s.review.status !== 'open' ? h('button', { class: 'btn', onclick: () => review(s, 'open') }, 'Reopen') : null);
    const rows = d.rows.filter((r) => [...r.risks, ...r.anomalies].some((s) => !s.review.hidden));
    const hiddenRows = d.rows.filter((r) => [...r.risks, ...r.anomalies].some((s) => s.review.hidden));
    body.replaceChildren(h('p', { class: 'muted' }, 'Fixed rules over plans, usage, invoices, tickets and sign-ins, worked out on the server. They are signals to look at, not verdicts, and there is no AI model behind them. A dismissed signal stays hidden for 30 days, then comes back if it is still true.'),
      card(h, 'Health summary', ...d.summary.map((t) => h('p', {}, t)), h('button', { class: 'btn', onclick: () => { try { navigator.clipboard.writeText(d.summary.join('\n')); toast('Summary copied.'); } catch { toast('Copy did not work; select the text instead.'); } } }, 'Copy summary')),
      card(h, 'Churn indicators and usage anomalies (' + rows.length + ' accounts)', noteBox, d.truncated ? h('div', { class: 'muted' }, 'Only the first accounts are included.') : '', ...rows.map((r) => h('div', { class: 'au-card' }, h('b', {}, r.name), ' ', h('span', { class: 'muted' }, r.family + (r.score ? ', risk ' + r.level : '')), ...[...r.risks, ...r.anomalies].filter((s) => !s.review.hidden).map(sigLine)))),
      card(h, 'Hidden for 30 days (' + hiddenRows.length + ' accounts)', hiddenRows.length ? '' : h('div', { class: 'muted' }, 'Nothing is hidden.'), ...hiddenRows.map((r) => h('div', { class: 'au-card' }, h('b', {}, r.name), ' ', h('span', { class: 'muted' }, r.family), ...[...r.risks, ...r.anomalies].filter((s) => s.review.hidden).map(sigLine)))));
  }

  async function tickets() {
    body.replaceChildren(h('div', { class: 'muted' }, 'Loading...')); let d;
    try { d = await call('adminTriageList', {}); } catch (e) { fail(e, tickets); return; }
    const save = async (t, cat, pri) => { try { await call('adminTriageReview', { ticketId: t.id, category: cat.value, priority: pri.value }); toast('Saved.'); await tickets(); } catch (e) { toast(failText(e)); } };
    const run = async () => { try { const r = await call('triageOpenTickets', {}); toast(r.done + ' ticket(s) sorted.'); await tickets(); } catch (e) { toast(failText(e)); } };
    const items = d.items.map((t) => { const cat = h('select', {}, opts(h, d.categories.map((c) => [c, c]))); const pri = h('select', {}, opts(h, d.priorities.map((p) => [p, p]))); const base = t.review || t.suggested || { category: 'other', priority: 'normal' }; cat.value = base.category; pri.value = base.priority;
      return [t.subject || t.id, t.suggested ? t.suggested.category + ', ' + t.suggested.priority + ' (' + (t.suggested.by === 'ai' ? 'AI' : 'keyword rules') + ')' : 'None yet', h('span', {}, cat, ' ', pri), t.review ? 'Checked by ' + t.review.byEmail : h('button', { class: 'btn gold', onclick: () => save(t, cat, pri) }, 'Confirm'), t.review ? h('button', { class: 'btn', onclick: () => save(t, cat, pri) }, 'Change') : ''] ; });
    body.replaceChildren(h('p', { class: 'muted' }, d.aiConfigured ? 'An AI key is saved, so new tickets are read by an AI model. Check its answers here.' : 'No AI key is saved, so tickets are sorted by fixed keyword rules, not an AI model. To switch the model on, save a key named ANTHROPIC_API_KEY in Google Secret Manager. Either way, you confirm or correct each suggestion here, and the ticket itself is never changed.'),
      card(h, 'How often the suggestion was right', h('div', {}, d.accuracy.reviewed ? d.accuracy.agreed + ' of ' + d.accuracy.reviewed + ' checked suggestions were confirmed as they were (' + d.accuracy.pct + '%).' : 'Nothing checked yet.'), h('div', { class: 'au-row' }, h('button', { class: 'btn', onclick: run }, 'Sort open tickets now'))),
      card(h, 'Open tickets (' + d.items.length + ')', table(h, ['Ticket', 'Suggested', 'Your answer', '', ''], items)));
  }

  show(h('div', { class: 'row' }, h('h2', { style: 'flex:1' }, 'Automation and review')), tabs, body);
  if (tab === 'signals') await signals(); else if (tab === 'tickets') await tickets(); else await notices(false);
}
