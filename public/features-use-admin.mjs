// Super Admin feature usage screen (Mark 5, batch C5, SA-206 to SA-210): how far accounts get through the apps, which sections are busy on which days, an estimate of what each section costs to run,
// and product feedback and feature requests with the votes of the accounts that asked. Feedback and votes are typed in by you: schools cannot send them from their app yet.
// All figures come from the server; text from the server is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.fu-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.fu-wrap{overflow-x:auto}.fu-wrap table{width:100%;border-collapse:collapse}.fu-wrap th,.fu-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line)}'
  + '.fu-num{text-align:right!important;white-space:nowrap}.fu-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.fu-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:.6rem}'
  + '.fu-form label{display:block;margin:.4rem 0 .15rem}.fu-form input,.fu-form select,.fu-form textarea{max-width:340px;width:100%}';
const pc = (n) => (n === null || n === undefined ? '-' : n + '%');
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']; const FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const bar = (n, max) => '█'.repeat(Math.round((n / Math.max(1, max)) * 20));
const table = (h, head, rows, numCols = []) => h('div', { class: 'fu-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: numCols.includes(i) ? 'fu-num' : '' }, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: numCols.includes(i) ? 'fu-num' : '' }, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here yet.'))])));
const card = (h, title, ...kids) => h('div', { class: 'fu-card' }, h('b', {}, title), ...kids);
const tile = (h, label, value) => h('div', { class: 'fu-card' }, h('div', { class: 'muted' }, label), h('div', { style: 'font-size:1.5rem;font-weight:700' }, String(value)));
const opts = (h, list) => list.map(([v, t]) => h('option', { value: v }, t));
const heat = (h, n, max) => h('td', { class: 'fu-num', style: 'background:rgba(212,175,55,' + (max > 0 ? Math.round((n / max) * 70) / 100 : 0) + ')' }, String(n));
const HOW = [['phone', 'Phone call'], ['whatsapp', 'WhatsApp'], ['email', 'Email'], ['visit', 'Visit'], ['other', 'Other']];
const SENT = [['positive', 'Positive'], ['neutral', 'Neutral'], ['negative', 'Negative']]; const STATUS = [['open', 'Open'], ['planned', 'Planned'], ['done', 'Done'], ['declined', 'Declined']];
const KIND = { tuition: 'Tuition', coaching: 'Coaching centre' };

export async function viewFeatureUse({ h, show, toast }) {
  const body = h('div', {}); let data = null;
  const reload = async () => { body.replaceChildren(h('div', { class: 'muted' }, 'Loading...')); try { data = await call('adminFeatureUsage', {}); draw(); } catch (e) { body.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: reload }, 'Try again')); } };
  const save = async (payload, done) => { try { await call('adminFeatureUsageSet', payload); toast(done); await reload(); } catch (e) { toast(failText(e)); } };

  const funnelCard = () => card(h, 'Funnels: how far accounts get', h('div', { class: 'muted' }, 'Of the active accounts that signed up, how many ever opened each section of the app. Accounts can skip steps, so this shows who reached each section, not a strict path. Counting began ' + (data.firstDay || 'when section counting was switched on') + ', so accounts that signed up earlier may look further behind than they are.'),
    ...data.funnel.map((f) => h('div', {}, h('b', {}, KIND[f.type] + ' (' + f.accounts + ' accounts)'), f.biggestDrop ? h('div', { class: 'muted' }, 'Biggest drop: ' + f.biggestDrop.lost + ' accounts did not go on to ' + f.biggestDrop.step + '.') : '',
      table(h, ['Step', 'Accounts', 'Of signups', 'Of the step before', ''], f.steps.map((s) => [s.step, String(s.accounts), pc(s.pctOfSignups), pc(s.pctOfPrevious), bar(s.accounts, f.steps[0].accounts)]), [1, 2, 3]))));
  const heatCard = () => { const m = data.heatmap;
    return card(h, 'Heatmap: when sections are used', h('div', { class: 'muted' }, 'Section opens over the last 8 weeks. Darker means more opens. Opens only: nobody is named, and the time of day is not recorded.' + (m.busiestWeekday >= 0 ? ' Busiest day: ' + FULL[m.busiestWeekday] + '.' : '')),
      h('div', { class: 'fu-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, [h('th', {}, 'Section'), ...DAYS.map((d) => h('th', { class: 'fu-num' }, d))])), h('tbody', {}, m.rows.length ? m.rows.map((r) => h('tr', {}, [h('td', {}, r.feature), ...r.byWeekday.map((n) => heat(h, n, m.max))])) : [h('tr', {}, h('td', { colspan: '8', class: 'muted' }, 'Nothing here yet.'))]))),
      h('b', {}, 'Week by week, in blocks of 7 days (oldest on the left)'),
      h('div', { class: 'fu-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, [h('th', {}, 'Section'), ...[8, 7, 6, 5, 4, 3, 2, 1].map((w) => h('th', { class: 'fu-num' }, w === 1 ? 'Last 7 days' : w === 2 ? '1 week before' : w - 1 + ' weeks before'))])), h('tbody', {}, m.rows.length ? m.rows.map((r) => h('tr', {}, [h('td', {}, r.feature), ...r.byWeek.map((n) => heat(h, n, m.max))])) : [h('tr', {}, h('td', { colspan: '9', class: 'muted' }, 'Nothing here yet.'))])))); };
  const costCard = () => { const c = data.cost; const cur = c.currency ? c.currency + ' ' : '';
    return card(h, 'Usage against cost (estimate)', h('div', { class: 'muted' }, 'Google reports its costs for the whole project, not per section. Each account\'s estimated share of the cost (see Cost attribution) is spread over the sections it opened, in proportion to how often it opened each. So this is an estimate built on an estimate: use it to compare sections, not as an invoice.' + (c.haveCost ? '' : ' Google\'s cost figures are not loaded yet, so costs show as zero.')),
      h('div', { class: 'fu-grid' }, tile(h, 'Estimated cost, last 30 days', cur + c.total), tile(h, 'Not tied to a section', cur + c.unallocated)),
      table(h, ['Section', 'Opens', 'Share of opens', 'Estimated cost', 'Cost per 1000 opens'], c.features.map((x) => [x.feature, String(x.opens), x.sharePct === null ? '-' : x.sharePct + '%', cur + x.cost, x.costPer1000 === null ? '-' : cur + x.costPer1000]), [1, 2, 3, 4]),
      h('b', {}, 'By plan'), table(h, ['Plan', 'Accounts', 'Opens', 'Estimated cost', 'Cost per 1000 opens'], c.plans.map((p) => [p.planId, String(p.accounts), String(p.opens), cur + p.cost, p.costPer1000 === null ? '-' : cur + p.costPer1000]), [1, 2, 3, 4]),
      h('b', {}, 'Accounts that cost the most for how much they are used'), table(h, ['Account', 'Plan', 'Opens', 'Estimated cost', 'Cost per 1000 opens'], c.costliest.map((a) => [a.name, a.planId, String(a.opens), cur + a.cost, cur + a.costPer1000]), [2, 3, 4])); };
  const feedbackCard = () => { const fb = data.feedback; const f = { text: h('textarea', { rows: '3' }), from: h('input', { type: 'text', placeholder: 'Account or person' }), feature: h('select', {}, opts(h, [['General', 'General'], ...data.features.map((x) => [x, x])])), sentiment: h('select', {}, opts(h, SENT)), channel: h('select', {}, opts(h, HOW)), date: h('input', { type: 'date', value: data.today }) };
    return card(h, 'Product feedback', h('div', { class: 'muted' }, 'Type in what accounts tell you. Schools cannot send feedback from inside their app yet.'),
      h('div', { class: 'fu-grid' }, ...fb.sentiments.map((s) => tile(h, s.sentiment[0].toUpperCase() + s.sentiment.slice(1), s.n)), tile(h, 'All feedback', fb.total)),
      table(h, ['Section', 'Pieces of feedback', 'Positive', 'Negative'], fb.byFeature.map((x) => [x.feature, String(x.total), String(x.positive), String(x.negative)]), [1, 2, 3]),
      h('div', { class: 'fu-form' }, h('label', {}, 'What they said'), f.text, h('label', {}, 'From'), f.from, h('label', {}, 'About'), f.feature, h('label', {}, 'Feeling'), f.sentiment, h('label', {}, 'How you heard it'), f.channel, h('label', {}, 'Date'), f.date),
      h('div', { class: 'fu-row' }, h('button', { class: 'btn gold', type: 'button', onclick: () => save({ kind: 'feedbackAdd', item: { text: f.text.value, from: f.from.value, feature: f.feature.value, sentiment: f.sentiment.value, channel: f.channel.value, date: f.date.value } }, 'Feedback recorded.') }, 'Record feedback')),
      table(h, ['Date', 'From', 'About', 'Feeling', 'What they said', ''], fb.items.map((x) => [x.date, x.from, x.feature, x.sentiment, x.text, x.voided ? h('span', { class: 'muted' }, 'Voided') : h('button', { class: 'btn', type: 'button', onclick: () => save({ kind: 'feedbackVoid', id: x.id }, 'Voided.') }, 'Void')]))); };
  const requestCard = () => { const f = { title: h('input', { type: 'text' }), details: h('textarea', { rows: '2' }) }; const pick = { req: h('select', {}, [h('option', { value: '' }, 'Choose a request'), ...data.requests.map((r) => h('option', { value: r.id }, r.title))]), acct: h('select', {}, [h('option', { value: '' }, 'Choose an account'), ...data.accounts.map((a) => h('option', { value: a.id }, a.name + ' (' + (KIND[a.type] || a.type) + ')'))]) };
    return card(h, 'Feature requests and voting', h('div', { class: 'muted' }, 'Keep a list of features accounts ask for. Each account gets one vote per request, which you record when an account asks. Schools cannot vote from inside their app yet.'),
      h('div', { class: 'fu-form' }, h('label', {}, 'New request'), f.title, h('label', {}, 'Details (optional)'), f.details), h('div', { class: 'fu-row' }, h('button', { class: 'btn gold', type: 'button', onclick: () => save({ kind: 'requestSave', item: { title: f.title.value, details: f.details.value, status: 'open' } }, 'Request saved.') }, 'Add request')),
      h('div', { class: 'fu-form' }, h('label', {}, 'Record a vote for'), pick.req, h('label', {}, 'From the account'), pick.acct), h('div', { class: 'fu-row' }, h('button', { class: 'btn gold', type: 'button', onclick: () => save({ kind: 'voteSet', requestId: pick.req.value, voterKey: pick.acct.value, on: true }, 'Vote recorded.') }, 'Record vote')),
      table(h, ['Votes', 'Request', 'Status', 'Voted by', ''], data.requests.map((r) => [String(r.votes), r.title + (r.details ? ': ' + r.details : ''), h('select', { onchange: (e) => save({ kind: 'requestStatus', id: r.id, status: e.target.value }, 'Updated.') }, opts(h, STATUS).map((o) => { if (o.value === r.status) o.selected = true; return o; })),
        h('span', {}, r.voters.map((v) => h('span', { class: 'fu-row' }, v.name + ' ', h('button', { class: 'btn', type: 'button', onclick: () => save({ kind: 'voteSet', requestId: r.id, voterKey: v.key, on: false }, 'Vote removed.') }, 'Remove')))), ''], [0]))); };
  const draw = () => body.replaceChildren(...(data.truncated ? [h('div', { class: 'muted' }, 'Some lists were cut short, so figures may be a little low.')] : []), funnelCard(), heatCard(), costCard(), feedbackCard(), requestCard());

  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Feature usage'), h('div', { class: 'muted' }, 'Funnels, a heatmap of busy days, usage against cost, product feedback and feature voting.'), body));
  await reload();
}
