// Super Admin › Legal & Compliance › Command centre and Permissions (Legal & Compliance Mark 04, LC-034, LC-036, LC-037).
// Counts only: no student or parent details. The owner gives the legal roles; nobody can change their own. Server text is plain text.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (data) => (await httpsCallable(getFunctions(app, 'asia-south1'), 'adminCompliance')(data || {})).data;
const failText = (e) => (e && e.message && !/^(internal|nan)$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.cc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:.7rem;margin:.6rem 0}.cc-tile{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem}'
  + '.cc-tile b{display:block;font-size:1.6rem;line-height:1.2}.cc-tile a{font-size:.85rem;color:var(--gold,#c9a24a)}.cc-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}'
  + '.cc-wrap{overflow-x:auto}.cc-wrap table{width:100%;border-collapse:collapse}.cc-wrap th,.cc-wrap td{text-align:left;padding:7px 9px;border-bottom:1px solid var(--line);vertical-align:top}'
  + '.cc-ok{color:var(--green,#1b6b3a)}.cc-bad{color:var(--red,#b3261e)}.cc-warn{color:var(--gold,#8a5a00)}.cc-bar{display:inline-block;height:10px;background:var(--gold,#c9a24a);border-radius:3px;vertical-align:middle;margin-right:.4rem}';
const table = (h, head, rows) => h('div', { class: 'cc-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing to show.'))])));
const tile = (h, label, n, href, bad) => h('div', { class: 'cc-tile' }, h('span', { class: 'muted' }, label), h('b', { class: n && bad ? 'cc-bad' : n ? 'cc-warn' : 'cc-ok' }, String(n)), href ? h('a', { href }, 'Open') : '');

export async function overviewTab({ h, box }) {
  box.replaceChildren(h('style', {}, STYLE), h('div', { class: 'muted' }, 'Loading...'));
  let r; try { r = await call({ action: 'overview' }); } catch (e) { box.replaceChildren(h('style', {}, STYLE), h('div', { class: 'cc-bad' }, failText(e))); return; }
  const cov = (k, name) => { const c = r.coverage[k]; return [name, String(c.total), h('span', { class: c.total && c.current === c.total ? 'cc-ok' : 'cc-warn' }, c.current + ' (' + c.percent + '%)'), String(c.older), String(c.none)]; };
  const an = h('div', {}, h('div', { class: 'muted' }, 'Loading numbers...'));
  box.replaceChildren(h('style', {}, STYLE),
    h('p', { class: 'muted' }, 'Everything waiting in Legal & Compliance, in one place. Counts only; open a tile to work on it. Versions in force: terms ' + r.keys.terms + ', privacy ' + r.keys.privacy + '.'),
    h('div', { class: 'cc-grid' }, tile(h, 'Waiting for you', r.approvals.length, '#/legal/overview'), tile(h, 'Data requests open', r.grievances.privacyOpen, '#/privacy/requests'), tile(h, 'Data requests past 30 days', r.grievances.privacyLate, '#/privacy/requests', true),
      tile(h, 'Complaints open', r.grievances.grievanceOpen, '#/privacy/requests'), tile(h, 'Website enquiries open', r.grievances.enquiriesOpen, '#/legal/enquiries'), tile(h, 'Enquiries overdue', r.grievances.enquiriesOverdue, '#/legal/enquiries', true),
      tile(h, 'Refunds to approve', r.refunds.requested, '#/refunds'), tile(h, 'Refunds waiting at Razorpay', r.refunds.pending, '#/commerce/refunds'), tile(h, 'Refunds failed', r.refunds.failed, '#/refunds', true),
      tile(h, 'Disputes open', r.exceptions.disputesOpen, '#/commerce/disputes', true), tile(h, 'Webhook events failed', r.exceptions.webhookFailed, '#/commerce/webhooks', true), tile(h, 'Plan starts failed', r.exceptions.activationsFailed, '#/commerce/activations', true)),
    h('div', { class: 'cc-card' }, h('h3', {}, 'Waiting for you (' + r.approvals.length + ')'), table(h, ['What', 'Where'], r.approvals.map((x) => [x.what, x.where]))),
    h('div', { class: 'cc-card' }, h('h3', {}, 'Policies'), table(h, ['Policy', 'Version in force', 'Waiting for its date', 'Draft'], r.policies.map((x) => [x.name, x.published ? 'v' + x.published : 'none (fixed page)', x.upcoming ? 'v' + x.upcoming : '-',
      x.draftOpen ? h('span', { class: 'cc-bad' }, x.draftOpen + ' open item(s)') : x.draftSaved ? 'saved, ready to review' : 'AZIZ first draft']))),
    h('div', { class: 'cc-card' }, h('h3', {}, 'Owners who accepted the version in force'), table(h, ['Kind', 'Owners', 'Current version', 'Older version', 'None recorded'], [cov('school', 'Schools'), cov('coaching', 'Coaching centres'), cov('tuition', 'Tuition teachers')]),
      h('p', { class: 'muted' }, 'Acceptance records by kind: ' + (Object.entries(r.ledger).map(([k, v]) => k + ' ' + v).join(' · ') || 'none yet') + '.')),
    h('div', { class: 'cc-card' }, h('h3', {}, 'Numbers by month'), an));
  try { const s = await call({ action: 'analytics', months: 6 }); const max = Math.max(1, ...Object.values(s.series).flat());
    an.replaceChildren(table(h, ['What', ...s.months], Object.entries(s.series).map(([k, v]) => [k, ...v.map((n) => h('span', {}, h('span', { class: 'cc-bar', style: 'width:' + Math.round((n / max) * 60) + 'px' }), String(n)))])),
      h('h4', {}, 'Acceptance records by institution (counts only)'), table(h, ['Institution', 'Records'], s.institutions.map((x) => [x.name, String(x.records)])), h('p', { class: 'muted' }, s.note)); }
  catch (e) { an.replaceChildren(h('div', { class: 'cc-bad' }, failText(e))); }
}

export async function permissionsTab({ h, box }) {
  box.replaceChildren(h('style', {}, STYLE), h('div', { class: 'muted' }, 'Loading...'));
  let r; try { r = await call({ action: 'roles' }); } catch (e) { box.replaceChildren(h('style', {}, STYLE), h('div', { class: 'cc-bad' }, failText(e))); return; }
  const msg = h('div', { role: 'status' });
  const save = async (payload) => { msg.className = 'muted'; msg.textContent = 'Saving...'; try { await call({ action: 'rolesSet', ...payload }); msg.className = 'cc-ok'; msg.textContent = 'Saved. It applies from their next action.'; } catch (e) { msg.className = 'cc-bad'; msg.textContent = failText(e); } };
  const adminRow = (a) => { if (a.owner || a.me || !r.canEdit) return [a.email + (a.me ? ' (you)' : ''), a.owner ? 'Owner: every role' : a.roles.join(', ') || 'no legal roles', ''];
    const boxes = r.roles.map(([k, l]) => { const c = h('input', { type: 'checkbox', 'aria-label': l + ' for ' + a.email }); c.checked = a.roles.includes(k); return [k, c, l]; });
    return [a.email, h('div', {}, ...boxes.map(([, c, l]) => h('label', { style: 'display:flex;gap:.4rem;align-items:center' }, c, l))), h('button', { class: 'btn gold', type: 'button', onclick: () => save({ uid: a.uid, roles: boxes.filter(([, c]) => c.checked).map(([k]) => k) }) }, 'Save')]; };
  const staffRow = (s) => { const pv = h('input', { type: 'checkbox', 'aria-label': 'Privacy tickets for ' + s.email }); pv.checked = s.perms.privacy; const pay = h('input', { type: 'checkbox', 'aria-label': 'Payment tickets for ' + s.email }); pay.checked = s.perms.payments;
    return [s.email, s.status, s.perms.support ? 'yes' : 'no', h('label', {}, pv, ' privacy tickets'), h('label', {}, pay, ' payment tickets'), r.canEdit ? h('button', { class: 'btn', type: 'button', onclick: () => save({ uid: s.uid, privacy: pv.checked, payments: pay.checked }) }, 'Save') : '']; };
  box.replaceChildren(h('style', {}, STYLE),
    h('p', { class: 'muted' }, 'Separate jobs for policies, support, privacy and money. The owner keeps every role; nobody can change their own roles. Publishing, refunds, disputes and role changes need a recent sign-in when that check is switched on, and every change is in the audit log.'),
    h('div', { class: 'cc-card' }, h('h3', {}, 'Platform administrators'), table(h, ['Person', 'Roles', ''], r.admins.map(adminRow))),
    h('div', { class: 'cc-card' }, h('h3', {}, 'Support staff'), table(h, ['Person', 'Status', 'Support desk', 'Privacy', 'Payments', ''], r.staff.map(staffRow)),
      h('p', { class: 'muted' }, 'Privacy tickets are hidden from staff without the privacy tick; payment tickets (billing, refunds) from staff without the payments tick.')), msg);
}
