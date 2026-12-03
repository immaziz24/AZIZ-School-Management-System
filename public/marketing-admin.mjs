// Super Admin marketing and referrals (Mark 4, batch B7): partner and referral codes, campaign tracking links with UTM tags, where new signups came from, and a rewards record.
// Payouts are made by hand outside AZIZ; this screen only records them. Link clicks are not tracked, only signups. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.mk-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.mk-wrap{overflow-x:auto}.mk-wrap table{width:100%;border-collapse:collapse}.mk-wrap th,.mk-wrap td{text-align:left;padding:.4rem .6rem;border-bottom:1px solid var(--line)}'
  + '.mk-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.mk-col{display:flex;flex-direction:column;gap:.4rem}.mk-col input,.mk-col select{width:100%;box-sizing:border-box}.mk-big{font-size:1.6rem;font-weight:700}';
const TABS = [['report', 'Report'], ['partners', 'Partners'], ['campaigns', 'Campaigns'], ['rewards', 'Rewards']];
const KIND = { referrer: 'Referrer', affiliate: 'Affiliate' }; const RSTAT = { pending: 'Pending', approved: 'Approved', paid: 'Paid', void: 'Voided' };
const NEXT = { pending: ['approved', 'void'], approved: ['paid', 'void'], paid: [], void: [] };
const ask = (toast, q) => { const v = window.prompt(q + ' (at least 5 characters)', ''); return v && v.trim().length >= 5 ? v.trim() : (v === null ? '' : (toast('Give a reason of at least 5 characters.'), '')); };
const rupees = (n) => 'Rs ' + Number(n || 0).toLocaleString('en-IN');
const when = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 10) : '');
const table = (h, head, rows) => h('div', { class: 'mk-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here yet.'))])));
const failed = (h, out, e, again) => out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: again }, 'Try again'));
const field = (h, label, el) => h('label', { class: 'mk-col' }, label, el);

export async function viewMarketingTools({ h, show, toast, parts }) {
  let tab = parts[1] || 'report'; if (!TABS.some(([k]) => k === tab)) tab = 'report';
  const body = h('div', {}); const tabs = h('div', { class: 'mk-row' });
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => { tab = k; draw(); } }, l))); ({ report: loadReport, partners: loadPartners, campaigns: loadCampaigns, rewards: loadRewards })[tab](); };
  const loading = () => body.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));

  async function loadReport() {
    loading();
    try {
      const r = await call('adminMarketingReport'); const group = (title, rows) => h('div', { class: 'mk-card' }, h('b', {}, title), table(h, ['Name', 'Signups', 'On a paid plan'], rows.map((x) => [x.name, String(x.signups), String(x.paid)])));
      body.replaceChildren(
        h('div', { class: 'mk-row' }, ...[['Signups with a source', r.signups], ['Last 30 days', r.last30], ['Through a partner', r.withPartner], ['On a paid plan', r.paid + ' (' + r.paidPct + '%)']].map(([l, v]) => h('div', { class: 'mk-card' }, h('div', { class: 'muted' }, l), h('div', { class: 'mk-big' }, String(v))))),
        h('div', { class: 'muted' }, r.note || ''), r.truncated ? h('div', { class: 'muted' }, 'Only the newest records are counted.') : null,
        group('By source', r.bySource), group('By medium', r.byMedium), group('By campaign', r.byCampaign),
        h('div', { class: 'mk-card' }, h('b', {}, 'By partner'), table(h, ['Partner', 'Code', 'Signups', 'On a paid plan', 'Pending', 'Approved', 'Paid'], r.byPartner.map((p) => [p.name, p.code, String(p.signups), String(p.paid), rupees(p.pendingRupees), rupees(p.approvedRupees), rupees(p.paidRupees)]))));
    } catch (e) { failed(h, body, e, loadReport); }
  }

  async function loadPartners() {
    loading();
    try {
      const r = await call('adminPartnerList'); let editing = '';
      const name = h('input', { maxlength: '60' }); const kind = h('select', {}, Object.keys(KIND).map((k) => h('option', { value: k }, KIND[k]))); const status = h('select', {}, ['active', 'paused'].map((k) => h('option', { value: k }, k === 'active' ? 'Active' : 'Paused')));
      const code = h('input', { maxlength: '20', placeholder: 'For example RAVI10 (4 to 20 letters or numbers)' }); const contact = h('input', { maxlength: '100' }); const note = h('input', { maxlength: '200', placeholder: 'For example: 10% of the first paid month' }); const saveBtn = h('button', { class: 'btn gold', type: 'button' }, 'Save partner');
      const clear = () => { editing = ''; name.value = ''; code.value = ''; code.disabled = false; contact.value = ''; note.value = ''; kind.value = 'referrer'; status.value = 'active'; saveBtn.textContent = 'Save partner'; };
      saveBtn.onclick = async () => { saveBtn.disabled = true; try { await call('adminPartnerSave', { id: editing, name: name.value, kind: kind.value, status: status.value, code: code.value, contact: contact.value, rewardNote: note.value }); toast('Partner saved.'); loadPartners(); } catch (e) { toast(failText(e)); saveBtn.disabled = false; } };
      body.replaceChildren(
        h('div', { class: 'mk-card' }, h('b', {}, 'Partners and referral codes'), table(h, ['Name', 'Type', 'Code', 'Status', 'Reward terms', ''], r.items.map((p) => [p.name, KIND[p.kind] || p.kind, p.code, p.status, p.rewardNote, h('button', { class: 'btn', type: 'button', onclick: () => { editing = p.id; name.value = p.name; kind.value = p.kind; status.value = p.status; code.value = p.code; code.disabled = true; contact.value = p.contact; note.value = p.rewardNote; saveBtn.textContent = 'Save changes'; window.scrollTo(0, document.body.scrollHeight); } }, 'Edit')]))),
        h('div', { class: 'mk-card mk-col' }, h('b', {}, 'New partner or edit'), h('div', { class: 'muted' }, 'A code cannot be changed after it is created. Pause a partner to stop new signups being linked to them.'),
          field(h, 'Name', name), field(h, 'Type', kind), field(h, 'Status', status), field(h, 'Referral code', code), field(h, 'Contact (only you see this)', contact), field(h, 'Reward terms (a note for you)', note), h('div', { class: 'mk-row' }, saveBtn, h('button', { class: 'btn', type: 'button', onclick: clear }, 'Clear'))));
    } catch (e) { failed(h, body, e, loadPartners); }
  }

  async function loadCampaigns() {
    loading();
    try {
      const r = await call('adminCampaignList'); let editing = '';
      const name = h('input', { maxlength: '60' }); const source = h('input', { maxlength: '40', placeholder: 'facebook, flyer, whatsapp' }); const medium = h('input', { maxlength: '40', placeholder: 'social, print, chat' }); const camp = h('input', { maxlength: '40', placeholder: 'january-offer' });
      const partner = h('select', {}, [h('option', { value: '' }, 'No partner')].concat(r.partners.map((p) => h('option', { value: p.id }, p.name)))); const status = h('select', {}, ['active', 'ended'].map((k) => h('option', { value: k }, k === 'active' ? 'Active' : 'Ended'))); const saveBtn = h('button', { class: 'btn gold', type: 'button' }, 'Save campaign');
      const clear = () => { editing = ''; for (const el of [name, source, medium, camp]) el.value = ''; partner.value = ''; status.value = 'active'; saveBtn.textContent = 'Save campaign'; };
      saveBtn.onclick = async () => { saveBtn.disabled = true; try { await call('adminCampaignSave', { id: editing, name: name.value, source: source.value, medium: medium.value, campaign: camp.value, partnerId: partner.value, status: status.value }); toast('Campaign saved.'); loadCampaigns(); } catch (e) { toast(failText(e)); saveBtn.disabled = false; } };
      body.replaceChildren(
        h('div', { class: 'mk-card' }, h('b', {}, 'Campaign tracking links'), h('div', { class: 'muted' }, 'Share the link. When someone registers through it, the signup is counted here. Link clicks are not tracked, only signups, and school accounts and home-page visits are not attributed.'),
          ...r.items.map((c) => h('div', { class: 'mk-card mk-col' }, h('div', {}, h('b', {}, c.name), ' (' + c.status + ')'), h('input', { value: c.link, readonly: 'readonly', onclick: (ev) => ev.target.select() }),
            h('div', { class: 'mk-row' }, h('button', { class: 'btn', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(c.link); toast('Link copied.'); } catch (e) { toast('Select the link and copy it.'); } } }, 'Copy link'),
              h('button', { class: 'btn', type: 'button', onclick: () => { editing = c.id; name.value = c.name; source.value = c.source; medium.value = c.medium; camp.value = c.campaign; partner.value = c.partnerId || ''; status.value = c.status; saveBtn.textContent = 'Save changes'; window.scrollTo(0, document.body.scrollHeight); } }, 'Edit')))), r.items.length ? null : h('div', { class: 'muted' }, 'Nothing here yet.')),
        h('div', { class: 'mk-card mk-col' }, h('b', {}, 'New campaign or edit'), field(h, 'Campaign name (only you see this)', name), field(h, 'Source', source), field(h, 'Medium', medium), field(h, 'Campaign tag', camp), field(h, 'Partner (adds their code to the link)', partner), field(h, 'Status', status), h('div', { class: 'mk-row' }, saveBtn, h('button', { class: 'btn', type: 'button', onclick: clear }, 'Clear'))));
    } catch (e) { failed(h, body, e, loadCampaigns); }
  }

  async function loadRewards() {
    loading();
    try {
      const [r, pl] = await Promise.all([call('adminRewardList'), call('adminPartnerList')]); const pname = Object.fromEntries(pl.items.map((p) => [p.id, p.name]));
      const partner = h('select', {}, pl.items.map((p) => h('option', { value: p.id }, p.name + ' (' + p.code + ')'))); const amount = h('input', { type: 'number', min: '1', max: '100000', step: '1' }); const tenant = h('input', { maxlength: '30', placeholder: 'Optional school account ID (ins-...)' }); const note = h('input', { maxlength: '200' }); const addBtn = h('button', { class: 'btn gold', type: 'button' }, 'Record reward');
      addBtn.onclick = async () => { const reason = ask(toast, 'Why is this reward being recorded?'); if (!reason) return; if (!window.confirm('Record a reward of ' + rupees(amount.value) + ' as pending? No money moves from here.')) return; addBtn.disabled = true; try { await call('adminRewardAdd', { partnerId: partner.value, amountRupees: Number(amount.value), tenantId: tenant.value.trim(), note: note.value || reason }); toast('Reward recorded.'); loadRewards(); } catch (e) { toast(failText(e)); addBtn.disabled = false; } };
      const step = (x, to) => h('button', { class: 'btn', type: 'button', onclick: async () => { const reason = ask(toast, 'Why is this reward being marked ' + RSTAT[to].toLowerCase() + '?'); if (!reason) return; if (!window.confirm('Mark this ' + rupees(x.amountRupees) + ' reward as ' + RSTAT[to].toLowerCase() + '?' + (to === 'paid' ? ' Do this only after you have paid it yourself.' : ''))) return; try { await call('adminRewardSetStatus', { id: x.id, status: to, reason }); toast('Reward updated.'); loadRewards(); } catch (e) { toast(failText(e)); } } }, RSTAT[to]);
      body.replaceChildren(
        h('div', { class: 'mk-card' }, h('b', {}, 'Rewards record'), h('div', { class: 'muted' }, 'AZIZ does not pay anyone. Payouts are made by hand outside AZIZ. Marking a reward Paid only records that you have paid it.'),
          table(h, ['Date', 'Partner', 'Amount', 'Status', 'Note', ''], r.items.map((x) => [when(x.createdMs), pname[x.partnerId] || x.partnerId, rupees(x.amountRupees), RSTAT[x.status] || x.status, x.note, h('span', {}, (NEXT[x.status] || []).map((to) => step(x, to)))]))),
        h('div', { class: 'mk-card mk-col' }, h('b', {}, 'Record a reward'), field(h, 'Partner', partner), field(h, 'Amount in rupees', amount), field(h, 'School account (optional)', tenant), field(h, 'Note (at least 5 characters)', note), h('div', { class: 'mk-row' }, addBtn)));
    } catch (e) { failed(h, body, e, loadRewards); }
  }

  const style = h('style', {}); style.textContent = STYLE;
  show(h('div', {}, style, h('h2', {}, 'Marketing and referrals'), h('div', { class: 'muted' }, 'Partner codes, campaign links, where signups came from, and a record of rewards. Payouts are made by hand.'), tabs, body)); draw();
}
