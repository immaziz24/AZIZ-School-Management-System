// Super Admin: Price tools. (1) Put an earlier published price version back into the draft. (2) A special price for one school. Plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message : 'Something went wrong. Check the internet and that the server functions are deployed.');
const ist = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : '');
export async function viewPriceTools({ h, show, toast }) {
  const out = h('div', {}); show(h('h2', {}, 'Price tools'), out);
  const table = (head, rows) => h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x) => (x && x.nodeType ? h('td', {}, x) : h('td', {}, String(x)))))))));
  const wrap = async (fn, ok) => { try { await fn(); if (ok) toast(ok); } catch (e) { toast(failText(e)); } };
  const versions = h('div', {}); const school = h('div', {});
  async function drawVersions() {
    const data = await call('adminPlanConfigGet');
    const rows = data.versions.map((v) => [String(v.number), v.state, v.effectiveFrom || '', ist(v.publishedAt), v.publishedByEmail || '', v.note || '', h('button', { class: 'btn', type: 'button', onclick: () => wrap(async () => { await call('adminPlanConfigRestore', { number: v.number }); toast('Version ' + v.number + ' is now in the draft. Open Plans and pricing to preview and publish it.'); }) }, 'Put in draft')]);
    versions.replaceChildren(h('h3', {}, 'Price history'), h('p', {}, 'Restoring only fills the draft. Nothing goes live and no school changes until you preview and publish.'), table(['Version', 'State', 'Starts', 'Published', 'By', 'Note', ''], rows),
      h('button', { class: 'btn', type: 'button', onclick: () => wrap(async () => { if (!confirm('Throw away the current draft? Live prices do not change.')) return; await call('adminPlanConfigDiscard'); }, 'Draft discarded.') }, 'Discard the current draft'));
  }
  const id = h('input', { type: 'text', placeholder: 'school id, e.g. abcd-school', 'aria-label': 'School id' }); const price = h('input', { type: 'number', min: '1', step: '1', placeholder: 'monthly price in rupees', 'aria-label': 'Special monthly price' });
  const amount = h('input', { type: 'number', min: '1', step: '1', placeholder: 'amount per billing cycle (optional)', 'aria-label': 'Amount for one billing cycle' }); const info = h('div', {});
  const load = () => wrap(async () => { const r = await call('adminSchoolPriceGet', { schoolId: id.value.trim() }); info.replaceChildren(table(['Plan', 'Status', 'Cycle (months)', 'School monthly price', 'Plan list price', 'Special price?', 'Agreed cycle amount'], [[r.plan, r.status, r.cycleMonths, r.monthlyPrice, r.listMonthly === null ? '' : r.listMonthly, r.special ? 'Yes' : 'No', r.agreedAmount === null ? '' : r.agreedAmount]])); });
  const set = () => wrap(async () => { if (!confirm('Set this special price for ' + id.value.trim() + '? It applies to new invoices from the next renewal. Issued invoices do not change.')) return; const r = await call('adminSchoolPriceSet', { schoolId: id.value.trim(), monthlyPrice: Number(price.value), ...(amount.value ? { amount: Number(amount.value) } : {}) }); toast(r.note); await load(); });
  const clear = () => wrap(async () => { if (!confirm('Put ' + id.value.trim() + ' back on the plan list price?')) return; const r = await call('adminSchoolPriceClear', { schoolId: id.value.trim() }); toast('Back on the list price: Rs ' + r.monthlyPrice + ' a month.'); await load(); });
  school.replaceChildren(h('h3', {}, 'Special price for one school'), h('p', {}, 'Only this school changes. Other schools and the plan list price stay as they are. If the school pays by autopay, set the autopay up again at the new amount.'),
    h('div', { class: 'row' }, [id, h('button', { class: 'btn', type: 'button', onclick: load }, 'Show')]), info, h('div', { class: 'row' }, [price, amount]),
    h('div', { class: 'row' }, [h('button', { class: 'btn gold', type: 'button', onclick: set }, 'Set special price'), h('button', { class: 'btn', type: 'button', onclick: clear }, 'Back to list price')]));
  out.replaceChildren(versions, school);
  await wrap(drawVersions);
}
