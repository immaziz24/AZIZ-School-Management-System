// Super Admin: GST and Tax Settings (Plans and Pricing). All server text is shown as plain text.
// Off by default. Save a draft, preview the tax, then publish. Issued invoices are never changed.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message : 'Something went wrong. Check the internet and that the server functions are deployed.');
const rs = (v) => 'Rs ' + Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ist = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : '');
const FIELDS = [['gstin', 'GSTIN', 'e.g. 19ABCDE1234F1Z5'], ['legalName', 'Registered legal business name', ''], ['tradeName', 'Trade name', ''], ['address', 'Registered business address', ''], ['state', 'State', 'e.g. West Bengal'], ['stateCode', 'State code', 'two digits, e.g. 19'], ['pin', 'PIN code', 'six digits'], ['pan', 'PAN', 'e.g. ABCDE1234F'], ['sac', 'Applicable SAC code', '4 to 8 digits'], ['effectiveOn', 'GST effective date', '']];

export async function viewGst({ h, show, toast }) {
  const out = h('div', {}); show(h('h2', {}, 'GST and Tax Settings'), out);
  let data;
  const table = (head, rows) => h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x) => h('td', {}, String(x))))))));
  const draw = () => {
    const src = data.draft || data.published;
    const enabled = h('input', { type: 'checkbox', id: 'gst-on' }); enabled.checked = src.enabled === true;
    const mode = h('select', { 'aria-label': 'Pricing method' }, [['disabled', 'GST disabled'], ['exclusive', 'GST exclusive: add GST on top of the price'], ['inclusive', 'GST inclusive: GST is already in the price']].map(([v, t]) => h('option', { value: v }, t))); mode.value = src.mode;
    const rate = h('input', { type: 'number', min: '0', max: '28', step: '0.01', 'aria-label': 'Global GST percentage' }); rate.value = String(src.ratePct);
    const biz = {}; const bizRows = FIELDS.map(([k, label, hint]) => { const i = h('input', { type: k === 'effectiveOn' ? 'date' : 'text', placeholder: hint, 'aria-label': label }); i.value = src.business[k] || ''; biz[k] = i; return h('label', { class: 'field' }, h('span', {}, label), i); });
    const ov = {}; const ovRows = data.services.map(([k, label]) => { const i = h('input', { type: 'number', min: '0', max: '28', step: '0.01', placeholder: 'global rate', 'aria-label': 'Rate for ' + label }); i.value = src.overrides[k] === undefined ? '' : String(src.overrides[k]); ov[k] = i; return [label, i]; });
    const collect = () => { const overrides = {}; for (const k of Object.keys(ov)) if (ov[k].value !== '') overrides[k] = Number(ov[k].value); const business = {}; for (const k of Object.keys(biz)) business[k] = biz[k].value; return { enabled: enabled.checked, mode: mode.value, ratePct: rate.value === '' ? 0 : Number(rate.value), overrides, business }; };
    const sample = h('input', { type: 'number', min: '0', step: '1', 'aria-label': 'Sample amount in rupees' }); sample.value = '1999';
    const state = h('input', { type: 'text', maxlength: '2', placeholder: 'school state code (optional)', 'aria-label': 'Customer state code' });
    const result = h('div', {});
    const wrap = async (fn, okText) => { try { await fn(); if (okText) toast(okText); } catch (e) { toast(failText(e)); } };
    const save = () => wrap(async () => { const r = await call('adminGstSaveDraft', { config: collect() }); data = await call('adminGstGet'); draw(); toast(r.missing.length ? 'Draft saved. Still needed before GST can be switched on: ' + r.missing.join('; ') : 'Draft saved.'); });
    const preview = () => wrap(async () => {
      const r = await call('adminGstPreview', { config: collect(), amount: Number(sample.value), customerStateCode: state.value });
      result.replaceChildren(h('p', { class: 'muted' }, r.note + ' Method: ' + r.mode + '.'), table(['Service', 'Rate', 'Taxable', 'CGST', 'SGST', 'IGST', 'GST', 'Customer pays'], r.rows.map((x) => [x.label, x.ratePct + '%', rs(x.taxable), rs(x.cgst), rs(x.sgst), rs(x.igst), rs(x.tax), rs(x.total)])));
    });
    const publish = () => { if (!confirm('Publish these GST settings? They apply to invoices made from the effective date. Issued invoices are not changed.')) return; wrap(async () => { await save(); const r = await call('adminGstPublish'); data = await call('adminGstGet'); draw(); toast('Published as version ' + r.version + '.'); }); };
    const cancel = () => wrap(async () => { if (data.hasDraft) await call('adminGstDiscard'); data = await call('adminGstGet'); draw(); }, 'Changes cancelled. Showing the published settings.');
    const need = data.missingForDraft;
    out.replaceChildren(
      h('div', { class: 'card' }, h('h3', {}, 'Status'),
        h('p', {}, data.collectingToday ? 'GST is being collected on new invoices (version ' + data.publishedVersion + ').' : 'GST is NOT being collected. No GST is added to any invoice.'),
        data.publishedAt ? h('p', { class: 'muted' }, 'Last published ' + ist(data.publishedAt) + '.') : h('p', { class: 'muted' }, 'Nothing has been published yet. GST is off by default.'),
        data.hasDraft ? h('p', {}, 'You are editing a saved draft. It changes nothing until you publish it.') : ''),
      h('div', { class: 'card' }, h('h3', {}, 'Switch and method'), h('label', {}, enabled, ' Enable GST collection'), h('p', {}, h('label', {}, 'Pricing method ', mode)), h('p', {}, h('label', {}, 'Global GST percentage ', rate, ' %')),
        need.length ? h('p', { class: 'muted' }, 'To switch GST on you still need: ' + need.join('; ') + '.') : h('p', { class: 'muted' }, 'All required business details are filled in.')),
      h('div', { class: 'card' }, h('h3', {}, 'Business tax information'), ...bizRows),
      h('div', { class: 'card' }, h('h3', {}, 'Rate for each kind of charge'), h('p', { class: 'muted' }, 'Leave a box empty to use the global percentage.'), h('div', { class: 'tablewrap' }, h('table', {}, h('tbody', {}, ovRows.map(([l, i]) => h('tr', {}, h('td', {}, l), h('td', {}, i))))))),
      h('div', { class: 'card' }, h('h3', {}, 'Preview calculation'), h('p', {}, h('label', {}, 'Sample amount (Rs) ', sample), ' ', state, ' ', h('button', { class: 'btn', type: 'button', onclick: preview }, 'Preview calculation')), result,
        h('p', { class: 'muted' }, 'If the school state is empty, tax is split as CGST and SGST (same state as you). A different state code gives IGST.')),
      h('div', { class: 'card' }, h('button', { class: 'btn', type: 'button', onclick: save }, 'Save draft'), ' ', h('button', { class: 'btn gold', type: 'button', onclick: publish }, 'Publish GST settings'), ' ', h('button', { class: 'btn', type: 'button', onclick: cancel }, 'Cancel changes')),
      h('div', { class: 'card' }, h('h3', {}, 'History'), data.history.length ? table(['Version', 'When', 'By', 'Effective', 'What changed'], data.history.map((x) => [x.version, ist(x.at), x.by, x.effectiveOn, x.changes.map((c) => c.field + ': ' + c.from + ' -> ' + c.to).join('; ')])) : h('p', { class: 'muted' }, 'No changes published yet.')));
  };
  try { data = await call('adminGstGet'); draw(); } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e))); }
}
