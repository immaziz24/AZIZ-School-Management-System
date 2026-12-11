// Super Admin: Refunds and cancellations. All server text is shown as plain text. Nothing here moves money by itself.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message : 'Something went wrong. Check the internet and that the server functions are deployed.');
const TYPE_NAMES = { full: 'Full refund', partial: 'Partial refund', setup: 'Setup fee', subscription: 'Subscription', addon: 'Add-on', goodwill: 'Goodwill' };
const WHEN = { immediate: 'Now', end_of_period: 'At the end of the paid period (renewal date)', scheduled: 'On a date I choose' };
export async function viewRefunds({ h, show, toast }) {
  const out = h('div', {}); show(h('h2', {}, 'Refunds and cancellations'), out);
  const table = (head, rows) => h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x) => (x && x.nodeType ? h('td', {}, x) : h('td', {}, String(x)))))))));
  const input = (ph, type = 'text') => h('input', { type, placeholder: ph, 'aria-label': ph });
  const select = (pairs, label) => h('select', { 'aria-label': label }, pairs.map(([v, t]) => h('option', { value: v }, t)));
  const check = (label, on) => { const c = h('input', { type: 'checkbox' }); c.checked = on; return { c, node: h('label', { class: 'row' }, [c, ' ' + label]) }; };
  const btn = (text, fn, cls = 'btn') => h('button', { class: cls, type: 'button', onclick: fn }, text);
  const wrap = async (fn, ok) => { try { await fn(); if (ok) toast(ok); await draw(); } catch (e) { toast(failText(e)); } };
  async function draw() {
    const [rs, rl, cs, cl] = await Promise.all([call('adminRefundSettingsGet'), call('adminRefundList'), call('adminCancelSettingsGet'), call('adminCancelList')]);
    // ---- refund settings
    const en = check('Refund management on', rs.enabled); const ma = check('Manual refunds (I pay it and type the bank reference)', rs.manual); const ap = check('Card-service (Razorpay) refunds. Leave off until tested in test mode.', rs.apiRefund); const du = check('A second administrator must approve every refund', rs.dualApproval);
    const policy = h('textarea', { rows: '3', 'aria-label': 'Refund policy text' }); policy.value = rs.policy || '';
    const saveSet = () => wrap(async () => { await call('adminRefundSettingsSave', { enabled: en.c.checked, manual: ma.c.checked, apiRefund: ap.c.checked, dualApproval: du.c.checked, policy: policy.value }); }, 'Refund settings saved.');
    // ---- new refund
    const school = input('school id'); const inv = input('invoice id, e.g. INV-2026-12'); const type = select(Object.entries(TYPE_NAMES), 'Refund type'); const amount = input('amount in rupees (not needed for a full refund)', 'number');
    const mode = select([['manual', 'Manual: I pay it myself'], ['api', 'Card service (needs the setting on)']], 'How the refund is paid'); const pay = input('card payment id, e.g. pay_XXXX (card-service refunds only)'); const reason = input('reason (optional)');
    const create = () => wrap(async () => { await call('adminRefundCreate', { schoolId: school.value.trim(), invoiceId: inv.value.trim(), type: type.value, amount: amount.value, mode: mode.value, paymentRef: pay.value.trim(), reason: reason.value }); }, 'Refund requested.');
    const act = (name, id, extra) => () => wrap(async () => { await call(name, { id, ...(extra || {}) }); }, 'Done.');
    const rows = rl.items.map((r) => [r.id, r.schoolId, r.invoiceId, TYPE_NAMES[r.type] || r.type, 'Rs ' + r.amount.toFixed(2), r.mode === 'api' ? 'Card service' : 'Manual', r.status + (r.error ? ' (' + r.error + ')' : ''), r.reference || '',
      h('span', {}, [
        r.status === 'requested' ? btn('Approve', act('adminRefundApprove', r.id)) : '', r.status === 'requested' ? btn('Reject', act('adminRefundReject', r.id)) : '',
        r.status === 'approved' && r.mode === 'manual' ? btn('Mark paid', () => { const reference = prompt('Type the bank or transfer reference of the refund you paid:'); if (reference) return act('adminRefundComplete', r.id, { reference })(); }, 'btn gold') : '',
        r.status === 'approved' && r.mode === 'api' ? btn('Process with card service', () => { if (confirm('Send Rs ' + r.amount.toFixed(2) + ' back to the customer card through Razorpay? This moves real money in live mode.')) return act('adminRefundProcess', r.id)(); }, 'btn gold') : '',
        ['approved', 'failed'].includes(r.status) ? btn('Cancel', act('adminRefundCancel', r.id)) : ''])]);
    const csv = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rl.csv], { type: 'text/csv' })); a.download = 'refunds.csv'; a.click(); };
    const sm = rl.summary; const sumText = 'Completed refunds: Rs ' + sm.completedTotal.toFixed(2) + '. By status: ' + (Object.entries(sm.by.status).map(([k, v]) => k + ' ' + v).join(', ') || 'none') + '. By month: ' + (Object.entries(sm.by.month).map(([k, v]) => k + ' Rs ' + v.toFixed(2)).join(', ') || 'none') + '.';
    // ---- cancellations
    const cSchool = input('school id'); const cWhen = select(Object.entries(WHEN), 'When it takes effect'); const cDate = input('date', 'date'); const cReason = select(cs.reasons.map((x) => [x, x]), 'Reason'); const cNote = input('note (optional)');
    const cancel = () => wrap(async () => { if (!confirm('Cancel ' + cSchool.value.trim() + '? Its records are kept and no refund is started.')) return; const r = await call('adminSchoolCancel', { schoolId: cSchool.value.trim(), type: cWhen.value, date: cDate.value, reason: cReason.value, note: cNote.value }); toast(r.note); });
    const withdraw = () => wrap(async () => { await call('adminSchoolCancelWithdraw', { schoolId: cSchool.value.trim() }); }, 'Scheduled cancellation withdrawn.');
    const react = () => wrap(async () => { if (!confirm('Reactivate ' + cSchool.value.trim() + '? All its records come back. Automatic billing stays off.')) return; const r = await call('adminSchoolReactivate', { schoolId: cSchool.value.trim() }); toast(r.note); });
    const oldDate = () => wrap(async () => { await call('adminCancelDateSet', { schoolId: cSchool.value.trim(), date: cDate.value }); }, 'Cancellation date saved.');
    const crow = cl.items.map((c) => [c.schoolId, WHEN[c.type] || c.type, c.reason, c.requestedOn, c.effectiveOn, c.status]);
    const cs2 = cl.summary; const cText = 'Cancelled: ' + (Object.entries(cs2.reason).map(([k, v]) => k + ' ' + v).join(', ') || 'none') + '. By month: ' + (Object.entries(cs2.month).map(([k, v]) => k + ' ' + v).join(', ') || 'none') + '.';
    out.replaceChildren(
      h('h3', {}, 'Refund settings'), en.node, ma.node, ap.node, du.node, h('p', {}, 'Automatic refunds do not exist: every refund is requested, approved and finished by an administrator.'), policy, btn('Save settings', saveSet, 'btn gold'),
      h('h3', {}, 'New refund'), h('div', { class: 'row' }, [school, inv, type, amount]), h('div', { class: 'row' }, [mode, pay, reason]), btn('Request refund', create, 'btn gold'),
      h('h3', {}, 'Refunds'), h('p', {}, sumText), rows.length ? table(['Refund', 'School', 'Invoice', 'Type', 'Amount', 'How', 'Status', 'Reference', ''], rows) : h('p', {}, 'No refunds yet.'), btn('Download CSV', csv),
      h('h3', {}, 'Cancel or reactivate a school'), h('p', {}, 'Cancelling stops automatic billing and keeps all the school records. It does not refund money and does not cancel the card autopay.'),
      h('div', { class: 'row' }, [cSchool, cWhen, cDate, cReason, cNote]),
      h('div', { class: 'row' }, [btn('Cancel school', cancel, 'btn gold'), btn('Withdraw scheduled cancellation', withdraw), btn('Reactivate school', react), btn('Save the date typed above as the cancellation date of an old cancelled school', oldDate)]),
      h('h3', {}, 'Cancellations'), h('p', {}, cText), crow.length ? table(['School', 'When', 'Reason', 'Asked on', 'Effective on', 'Status'], crow) : h('p', {}, 'No cancellations recorded.'));
  }
  await wrap(async () => {});
}
