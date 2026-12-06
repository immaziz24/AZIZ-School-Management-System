// Super Admin growth screen (Mark 5, batch C2, SA-246 to SA-250): what it costs to win a paying account, what an account is worth,
// where new accounts come from by place, satisfaction scores (NPS) and testimonials. Scores and testimonials are typed in by the owner:
// schools cannot yet answer a survey or write a testimonial inside their own app. All figures come from the server; text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.gw-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.gw-wrap{overflow-x:auto}.gw-wrap table{width:100%;border-collapse:collapse}.gw-wrap th,.gw-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line)}'
  + '.gw-num{text-align:right!important;white-space:nowrap}.gw-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.gw-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:.6rem}'
  + '.gw-form label{display:block;margin:.4rem 0 .15rem}.gw-form input,.gw-form select,.gw-form textarea{max-width:340px;width:100%}';
const rs = (n) => (n === null || n === undefined ? '-' : 'Rs ' + Math.round(Number(n) || 0).toLocaleString('en-IN'));
const pct = (n) => (n === null || n === undefined ? 'new' : (n > 0 ? '+' : '') + n + '%');
const table = (h, head, rows, numCols = []) => h('div', { class: 'gw-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: numCols.includes(i) ? 'gw-num' : '' }, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: numCols.includes(i) ? 'gw-num' : '' }, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here yet.'))])));
const card = (h, title, ...kids) => h('div', { class: 'gw-card' }, h('b', {}, title), ...kids);
const tile = (h, label, value) => h('div', { class: 'gw-card' }, h('div', { class: 'muted' }, label), h('div', { style: 'font-size:1.5rem;font-weight:700' }, String(value)));
const opts = (h, list) => list.map(([v, t]) => h('option', { value: v }, t));

export async function viewGrowth({ h, show, toast }) {
  const body = h('div', {}); let data = null;
  const reload = async () => { body.replaceChildren(h('div', { class: 'muted' }, 'Loading...')); try { data = await call('adminGrowth', {}); draw(); } catch (e) { body.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: reload }, 'Try again')); } };
  const save = async (payload, done) => { try { await call('adminGrowthSet', payload); toast(done); await reload(); } catch (e) { toast(failText(e)); } };

  const cacCard = () => { const c = data.cac;
    return card(h, 'Customer acquisition cost', h('div', { class: 'muted' }, 'Money spent on Marketing and Sales commissions (from Expenses) divided by new paying accounts that month. Paying schools count on the day their plan started; paying tuition and coaching accounts on the day they signed up.'),
      h('div', { class: 'gw-grid' }, tile(h, 'Spent, last 6 months', rs(c.total.spend)), tile(h, 'New paying accounts', c.total.newPaying), tile(h, 'Cost to win one', c.total.cac === null ? 'no new paying accounts yet' : rs(c.total.cac))),
      table(h, ['Month', 'Marketing and commissions', 'New paying accounts', 'Cost to win one'], c.rows.map((r) => [r.month, rs(r.spend), String(r.newPaying), r.cac === null ? '-' : rs(r.cac)]), [1, 2, 3]),
      data.partnerRewardsRupees ? h('div', { class: 'muted' }, 'Partner rewards approved or paid so far: ' + rs(data.partnerRewardsRupees) + '. They are not added above. If you also logged them as a commission expense they are already included.') : ''); };
  const ltvCard = () => { const l = data.ltv; const f = h('input', { type: 'number', min: '1', max: '120', value: String(data.settings.lifetimeMonths) });
    return card(h, 'Customer lifetime value', h('div', { class: 'muted' }, 'Two views. "Paid so far" is real money per account that has ever paid. "Expected" is the average monthly revenue per paying school times the months you expect a school to stay. That number is your assumption, not a measurement.'),
      h('div', { class: 'gw-grid' }, tile(h, 'Paid so far, per account', rs(l.observed)), tile(h, 'Expected value of one school', rs(l.projected)), tile(h, 'Value compared with cost to win', l.ratio === null ? '-' : l.ratio + ' to 1'), tile(h, 'Months to earn back the cost', l.paybackMonths === null ? '-' : l.paybackMonths)),
      h('div', {}, l.verdict + '. A ratio of 3 or more is usually considered healthy.'),
      h('div', { class: 'gw-form' }, h('label', {}, 'Months you expect a school to stay'), f), h('div', { class: 'gw-row' }, h('button', { class: 'btn gold', type: 'button', onclick: () => save({ kind: 'settings', lifetimeMonths: f.value }, 'Saved.') }, 'Save'))); };
  const geoTable = (title, list, first) => card(h, title, table(h, [first, 'All time', 'New, last 3 months', 'New, 3 months before', 'Change'], list.map((g) => [g.name, String(g.total), String(g.last3), String(g.before3), pct(g.changePct)]), [1, 2, 3, 4]));
  const geoCard = () => h('div', {}, h('div', { class: 'gw-card' }, h('b', {}, 'Geographic growth'), h('div', { class: 'muted' }, 'Where accounts are. Schools use the state and district from their registration and the date their plan started. Tuition and coaching accounts use the area they typed in their profile and the signup date, so the same place can appear spelled in more than one way.')),
    geoTable('Schools by state', data.geo.states, 'State'), geoTable('Schools by district', data.geo.districts, 'District'), geoTable('Tuition accounts by area', data.geo.tuition, 'Area'), geoTable('Coaching accounts by area', data.geo.coaching, 'Area'));
  const npsCard = () => { const n = data.nps; const f = { from: h('input', { type: 'text', placeholder: 'School or person' }), score: h('input', { type: 'number', min: '0', max: '10' }), channel: h('select', {}, opts(h, [['phone', 'Phone call'], ['whatsapp', 'WhatsApp'], ['email', 'Email'], ['visit', 'Visit'], ['other', 'Other']])), date: h('input', { type: 'date', value: data.today }), comment: h('textarea', { rows: '2' }) };
    return card(h, 'Satisfaction score (NPS)', h('div', { class: 'muted' }, 'Ask "how likely are you to recommend us, from 0 to 10?" and type the answer here. Schools cannot answer this inside their own app yet. 9 or 10 is a promoter, 7 or 8 passive, 0 to 6 a detractor.'),
      h('div', { class: 'gw-grid' }, tile(h, 'NPS', n.nps === null ? '-' : n.nps), tile(h, 'Answers', n.responses), tile(h, 'Promoters', n.promoters), tile(h, 'Passives', n.passives), tile(h, 'Detractors', n.detractors)), n.note ? h('div', { class: 'muted' }, n.note) : '',
      h('div', { class: 'gw-form' }, h('label', {}, 'Who answered'), f.from, h('label', {}, 'Score (0 to 10)'), f.score, h('label', {}, 'How you asked'), f.channel, h('label', {}, 'Date'), f.date, h('label', {}, 'What they said (optional)'), f.comment),
      h('div', { class: 'gw-row' }, h('button', { class: 'btn gold', type: 'button', onclick: () => save({ kind: 'npsAdd', item: { from: f.from.value, score: f.score.value, channel: f.channel.value, date: f.date.value, comment: f.comment.value } }, 'Score recorded.') }, 'Record score')),
      table(h, ['Date', 'Who', 'Score', 'How', 'Comment', ''], n.items.map((r) => [r.date, r.from, String(r.score), r.channel, r.comment || '', r.voided ? h('span', { class: 'muted' }, 'Voided') : h('button', { class: 'btn', type: 'button', onclick: () => save({ kind: 'npsVoid', id: r.id }, 'Voided.') }, 'Void')]), [2])); };
  const testiCard = () => { const f = { quote: h('textarea', { rows: '3' }), person: h('input', { type: 'text' }), role: h('input', { type: 'text' }), org: h('input', { type: 'text' }), consent: h('input', { type: 'checkbox' }), consentNote: h('input', { type: 'text', placeholder: 'For example: WhatsApp message on 5 Dec' }), status: h('select', {}, opts(h, [['draft', 'Draft'], ['approved', 'Approved'], ['hidden', 'Hidden']])) };
    const setStatus = (id, status) => save({ kind: 'testimonialStatus', id, status }, 'Updated.');
    return card(h, 'Testimonials', h('div', { class: 'muted' }, 'Keep what happy customers say. A testimonial can only be Approved after you tick that the person agreed to it being used and write how they agreed. Schools cannot send testimonials from their app yet, and approved ones are not shown on the public website automatically.'),
      h('div', { class: 'gw-form' }, h('label', {}, 'What they said'), f.quote, h('label', {}, 'Name'), f.person, h('label', {}, 'Their role (optional)'), f.role, h('label', {}, 'School or centre'), f.org,
        h('label', {}, h('span', {}, 'They agreed to us using this '), f.consent), h('label', {}, 'How they agreed'), f.consentNote, h('label', {}, 'Status'), f.status),
      h('div', { class: 'gw-row' }, h('button', { class: 'btn gold', type: 'button', onclick: () => save({ kind: 'testimonialSave', item: { quote: f.quote.value, person: f.person.value, role: f.role.value, org: f.org.value, consent: f.consent.checked, consentNote: f.consentNote.value, status: f.status.value } }, 'Saved.') }, 'Save testimonial')),
      table(h, ['Quote', 'Who', 'Agreed', 'Status', ''], data.testimonials.map((t) => [t.quote, t.person + (t.role ? ', ' + t.role : '') + ' (' + t.org + ')', t.consent ? 'Yes: ' + (t.consentNote || '') : 'No', t.status,
        h('span', { class: 'gw-row' }, ['draft', 'approved', 'hidden'].filter((s) => s !== t.status).map((s) => h('button', { class: 'btn', type: 'button', onclick: () => setStatus(t.id, s) }, s === 'approved' ? 'Approve' : s === 'hidden' ? 'Hide' : 'Back to draft')))]))); };
  const draw = () => body.replaceChildren(...(data.truncated ? [h('div', { class: 'muted' }, 'Some lists were cut short, so figures may be a little low.')] : []), cacCard(), ltvCard(), geoCard(), npsCard(), testiCard());

  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Growth'), h('div', { class: 'muted' }, 'What it costs to win a customer, what a customer is worth, where growth comes from, and how happy customers are.'), body));
  await reload();
}
