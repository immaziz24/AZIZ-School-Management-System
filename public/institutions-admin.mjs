// Super Admin: tuition teachers and coaching centres (Phase 4). Opened from the existing Super Admin panel. Everything goes through server functions that
// check the platform administrator and write platformAudit; this file only draws screens. Server text is always shown as plain text.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const num = (n) => (Number(n) || 0).toLocaleString('en-IN');
const mb = (b) => (Number(b || 0) / 1048576).toFixed(Number(b || 0) < 10485760 ? 2 : 1) + ' MB';
const dmy = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 10).split('-').reverse().join('-') : '-');
const dt = (ms) => (ms ? dmy(ms) + ' ' + new Date(ms + 330 * 60000).toISOString().slice(11, 16) : '-');
const TYPE_LABEL = { tuition: 'Tuition teacher', coaching: 'Coaching centre' };
const ACT_LABEL = { active: 'Active (30 days)', inactive: 'Inactive 30+ days', never: 'Not seen yet' };

export async function viewInstitutions({ h, show, toast, sub }) {
  const table = (head, rows, empty) => (rows.length ? h('div', { class: 'card', style: 'overflow:auto' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))), h('tbody', {}, rows))) : h('div', { class: 'empty' }, empty));
  const stat = (label, value) => h('div', { class: 'card' }, h('div', { class: 'muted' }, label), h('div', { style: 'font-size:1.5rem;font-weight:700' }, value));
  const tabs = (cur) => h('div', { class: 'row', style: 'gap:.5rem;flex-wrap:wrap;margin:.6rem 0' }, [['', 'Overview'], ['tuition', 'Tuition teachers'], ['coaching', 'Coaching centres'], ['plan', 'Free plan'], ['insights', 'Insights'], ['cost', 'Database cost estimate']].map(([k, l]) =>
    h('a', { class: 'btn' + (cur === k ? ' gold' : ''), href: '#/institutions' + (k ? '/' + k : '') }, l)));
  const lead = h('h1', {}, 'Tuition teachers and coaching centres');
  const fail = (e) => show(lead, h('div', { class: 'empty' }, failText(e)));
  const fields = (rowsDef) => rowsDef.map(([l, v]) => h('div', {}, h('span', { class: 'muted' }, l + ': '), String(v)));
  const reasonBox = (label = 'Reason (optional)') => h('input', { type: 'text', maxlength: 300, placeholder: label, 'aria-label': label, style: 'min-width:18rem' });

  // ---------- Overview ----------
  async function overview(data) {
    const t = data.totals; const col = (k) => h('div', { class: 'card' }, h('h3', {}, TYPE_LABEL[k] + 's'),
      ...fields([['Accounts', t[k].accounts], ['Active accounts', t[k].active], ['Suspended', t[k].suspended], ['Seen in the last 30 days', t[k].activeNow], ['Not seen for 30+ days', t[k].inactive], ['Not seen yet', t[k].never], ['Students (active)', num(t[k].students)],
        ...(k === 'coaching' ? [['Extra teachers', num(t[k].teachers)]] : []), ['Batches', num(t[k].batches)], ['Storage used', mb(t[k].storageBytes)], ['Interested in paid plans', t[k].interested], ['Converted to paid', t[k].converted]]));
    show(lead, tabs(''), h('div', { class: 'grid2', style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(18rem,1fr));gap:1rem' }, col('tuition'), col('coaching')),
      h('p', { class: 'muted' }, 'Free accounts are kept apart from school subscriptions, so they are never counted in school revenue or billing totals. "Seen" means the owner opened the dashboard.'), ...(data.truncated ? [h('p', { class: 'err' }, 'Only the first 2000 accounts are counted.')] : []));
  }

  // ---------- Directory ----------
  async function directory(type, data) {
    const st = { q: '', status: '', activity: '' };
    const out = h('div', {});
    const draw = () => {
      const rows = data.items.filter((r) => r.type === type && (!st.status || r.status === st.status) && (!st.activity || r.activity === st.activity)
        && (!st.q || (r.name + ' ' + r.ownerEmail + ' ' + r.city + ' ' + r.tenantId).toLowerCase().includes(st.q.toLowerCase()))).sort((a, b) => b.createdMs - a.createdMs);
      out.replaceChildren(table(['Name', 'Owner email', 'Status', 'Activity', 'Students', 'Created', ''], rows.map((r) => h('tr', {}, h('td', {}, r.name), h('td', {}, r.ownerEmail), h('td', {}, r.status === 'active' ? 'Active' : 'Suspended'), h('td', {}, ACT_LABEL[r.activity]),
        h('td', {}, (r.usage.activeStudents || 0) + ' / ' + (r.limits.activeStudents ?? 0)), h('td', {}, dmy(r.createdMs)), h('td', {}, h('a', { class: 'btn', href: '#/institutions/' + r.tenantId }, 'Open')))), 'No accounts match.'), h('p', { class: 'muted' }, rows.length + ' shown.'));
    };
    const q = h('input', { type: 'search', placeholder: 'Search name, email or place', 'aria-label': 'Search', oninput: (e) => { st.q = e.target.value; draw(); } });
    const pick = (key, opts) => h('select', { 'aria-label': key, onchange: (e) => { st[key] = e.target.value; draw(); } }, opts.map(([v, l]) => h('option', { value: v }, l)));
    show(lead, tabs(type), h('div', { class: 'row', style: 'gap:.6rem;flex-wrap:wrap;margin-bottom:.6rem' }, q, pick('status', [['', 'Any status'], ['active', 'Active'], ['suspended', 'Suspended']]), pick('activity', [['', 'Any activity'], ['active', ACT_LABEL.active], ['inactive', ACT_LABEL.inactive], ['never', ACT_LABEL.never]])), out);
    draw();
  }

  // ---------- Free plan ----------
  async function plan() {
    const p = await call('adminInstitutionPlanGet'); const blocks = [];
    for (const type of ['tuition', 'coaching']) {
      const d = p[type]; const f = h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(f); const msg = f.querySelector('.msg'); msg.textContent = 'Saving.';
        const features = {}; d.featureKeys.forEach((k) => { features[k] = fd.get('f-' + k) === 'on'; });
        try { const r = await call('adminInstitutionPlanSave', { type, reason: fd.get('reason'), features, limits: { activeStudents: fd.get('activeStudents'), extraTeachers: fd.get('extraTeachers'), batches: fd.get('batches'), storageMB: fd.get('storageMB') } });
          msg.textContent = 'Saved as version ' + r.version + '. Applied now to ' + r.applied + ' existing account' + (r.applied === 1 ? '' : 's') + '.'; } catch (er) { msg.textContent = failText(er); } } },
        h('h3', {}, TYPE_LABEL[type] + ' free plan · version ' + d.version),
        h('div', { class: 'row', style: 'gap:.6rem;flex-wrap:wrap' }, [['activeStudents', 'Active students', d.limits.activeStudents], ['extraTeachers', 'Extra teachers', d.limits.extraTeachers], ['batches', 'Batches', d.limits.batches], ['storageMB', 'Storage (MB)', Math.round(d.limits.storageBytes / 1048576)]].map(([k, l, v]) =>
          h('label', {}, l, h('input', { name: k, type: 'number', min: 0, value: v, style: 'width:7rem', ...(type === 'tuition' && k === 'extraTeachers' ? { readonly: true } : {}) })))),
        h('div', {}, d.featureKeys.map((k) => h('label', { class: 'chk', style: 'margin-right:1rem' }, h('input', { type: 'checkbox', name: 'f-' + k, checked: d.features[k] ? true : undefined }), k))),
        h('div', {}, reasonBox(), ' ', h('button', { class: 'btn gold', type: 'submit' }, 'Save new version')), h('p', { class: 'msg muted', role: 'status' }));
      f.querySelector('input[type=text]').name = 'reason'; blocks.push(f);
    }
    show(lead, tabs('plan'), h('p', { class: 'muted' }, 'Each save creates a new version and changes every existing account of that type straight away (except accounts you gave a custom quota). New accounts start with the latest version. A feature switched off here is refused by the server for those accounts.'), ...blocks);
  }

  // ---------- Cost ----------
  async function cost() {
    const c = await call('adminInstitutionCost'); const rs = (v) => 'Rs ' + (Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); const A = c.assumptions || {};
    const students = h('input', { type: 'number', min: '0', max: '1000000', value: '100', style: 'width:140px' }); const forecastOut = h('div', {});
    const asm = [['readsPerStudent', 'Reads per student per month'], ['writesPerStudent', 'Writes per student per month'], ['rupeesPer100kReads', 'Rs per 100,000 reads'], ['rupeesPer100kWrites', 'Rs per 100,000 writes'], ['rupeesPerGbMonth', 'Rs per GB stored per month']]
      .map(([k, l]) => [k, l, h('input', { type: 'number', min: '0', step: 'any', value: String(A[k] === undefined ? '' : A[k]), style: 'width:110px' })]);
    async function calc() {
      forecastOut.replaceChildren(h('div', { class: 'muted' }, 'Working it out...'));
      try {
        const assumptions = {}; for (const [k, , i] of asm) assumptions[k] = i.value; const r = await call('adminInstitutionForecast', { students: Number(students.value), assumptions });
        forecastOut.replaceChildren(h('div', { class: 'card' }, h('b', {}, num(r.students) + ' active students: about ' + rs(r.monthlyInr.total) + ' a month (estimate)'),
          ...fields([['Estimated records', num(r.records)], ['Estimated stored size', mb(r.approxBytes)], ['Reads and writes a month', num(r.reads) + ' and ' + num(r.writes)], ['Reads cost', rs(r.monthlyInr.reads)], ['Writes cost', rs(r.monthlyInr.writes)], ['Storage cost', rs(r.monthlyInr.storage)], ['Cost per student per month', rs(r.perStudentInr)]]), h('div', { class: 'muted' }, r.note)));
      } catch (er) { forecastOut.replaceChildren(h('div', { class: 'muted' }, failText(er))); }
    }
    const forecast = h('div', { class: 'card' }, h('h3', {}, 'Cost forecast calculator'), h('p', { class: 'muted' }, 'Type a number of active students to see what they would cost each month. Change the assumptions if you know better; they are guesses, not Google\'s prices.'),
      h('div', { style: 'display:flex;gap:.6rem;flex-wrap:wrap;align-items:end' }, h('label', {}, 'Active students ', students), ...asm.map(([, l, i]) => h('label', {}, l + ' ', i)), h('button', { class: 'btn gold', type: 'button', onclick: calc }, 'Work it out')), forecastOut);
    show(lead, tabs('cost'), h('div', { class: 'card' }, h('h3', {}, 'ESTIMATE, not a bill'), h('p', {}, c.note),
      ...fields([['Estimated records', num(c.total.records)], ['Estimated stored size', mb(c.total.approxBytes)], ['Tuition accounts', c.byType.tuition.accounts + ' · ' + num(c.byType.tuition.records) + ' records'], ['Coaching accounts', c.byType.coaching.accounts + ' · ' + num(c.byType.coaching.records) + ' records']])),
      h('h3', {}, 'Largest accounts (estimate)'), table(['Name', 'Type', 'Active students', 'Estimated records', 'Estimated size', 'Monthly cost (estimate)', 'Cost per student (estimate)'], c.top.map((r) => h('tr', {}, h('td', {}, h('a', { href: '#/institutions/' + r.tenantId }, r.name || r.tenantId)), h('td', {}, TYPE_LABEL[r.type]), h('td', {}, num(r.students)), h('td', {}, num(r.records)), h('td', {}, mb(r.approxBytes)), h('td', {}, rs(r.monthlyInr)), h('td', {}, r.students ? rs(r.perStudentInr) : '-'))), 'No accounts yet.'),
      forecast,
      h('p', { class: 'muted' }, 'For the real Firebase charges open Google Cloud Billing for the project. The existing Infrastructure page shows measured platform usage.'));
  }

  // ---------- One account ----------
  async function detail(id) {
    const d = await call('adminInstitutionDetail', { tenantId: id }); const box = h('div', {});
    const act = (label, fn, input) => h('button', { class: 'btn', type: 'button', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { await fn(); } catch (er) { toast(failText(er)); } b.disabled = false; } }, label);
    const refresh = () => detail(id);
    const statusReason = reasonBox('Reason (optional)');
    const limitsForm = h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(e.target);
      try { await call('adminInstitutionSetLimits', { tenantId: id, reason: fd.get('reason'), limits: { activeStudents: fd.get('activeStudents'), extraTeachers: fd.get('extraTeachers'), batches: fd.get('batches'), storageMB: fd.get('storageMB') } }); toast('Quotas saved.'); refresh(); } catch (er) { toast(failText(er)); } } },
      h('h3', {}, 'Quotas (students, teachers, batches, storage)'), h('div', { class: 'row', style: 'gap:.6rem;flex-wrap:wrap' }, [['activeStudents', 'Active students', d.limits.activeStudents], ['extraTeachers', 'Extra teachers', d.limits.extraTeachers], ['batches', 'Batches', d.limits.batches], ['storageMB', 'Storage (MB)', Math.round((d.limits.storageBytes || 0) / 1048576)]].map(([k, l, v]) =>
        h('label', {}, l, h('input', { name: k, type: 'number', min: 0, value: v ?? 0, style: 'width:7rem' })))), h('div', {}, h('input', { name: 'reason', type: 'text', maxlength: 300, placeholder: 'Reason (optional)', style: 'min-width:18rem' }), ' ', h('button', { class: 'btn gold', type: 'submit' }, 'Save quotas')));
    const featForm = h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(e.target); const features = {}; d.featureKeys.forEach((k) => { features[k] = fd.get('f-' + k) === 'on'; });
      try { await call('adminInstitutionSetFeatures', { tenantId: id, reason: fd.get('reason'), features }); toast('Features saved.'); refresh(); } catch (er) { toast(failText(er)); } } },
      h('h3', {}, 'Free plan features for this account'), h('div', {}, d.featureKeys.map((k) => h('label', { class: 'chk', style: 'margin-right:1rem' }, h('input', { type: 'checkbox', name: 'f-' + k, checked: d.features[k] === false ? undefined : true }), k))),
      h('div', {}, h('input', { name: 'reason', type: 'text', maxlength: 300, placeholder: 'Reason (optional)', style: 'min-width:18rem' }), ' ', h('button', { class: 'btn gold', type: 'submit' }, 'Save features')));
    const convForm = h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(e.target); try { await call('adminInstitutionSetConversion', { tenantId: id, state: fd.get('state'), note: fd.get('note') }); toast('Saved.'); refresh(); } catch (er) { toast(failText(er)); } } },
      h('h3', {}, 'Free to paid'), h('select', { name: 'state' }, [['none', 'Not interested'], ['interested', 'Interested in a paid plan'], ['converted', 'Converted to paid']].map(([v, l]) => h('option', { value: v, selected: v === d.conversion ? true : undefined }, l))), ' ',
      h('input', { name: 'note', type: 'text', maxlength: 200, value: d.conversionNote || '', placeholder: 'Note (optional)' }), ' ', h('button', { class: 'btn', type: 'submit' }, 'Save'));
    const upForm = h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(e.target); const lim = { activeStudents: fd.get('activeStudents'), extraTeachers: fd.get('extraTeachers'), batches: fd.get('batches'), storageMB: fd.get('storageMB') };
      try { await call('adminInstitutionUpgrade', { tenantId: id, target: 'paid', limits: lim, monthlyInr: fd.get('monthlyInr'), paymentNote: fd.get('paymentNote') }); toast('Moved to the paid plan.'); refresh(); } catch (er) { toast(failText(er)); } } },
      h('h3', {}, 'Upgrade to a paid plan'), h('p', { class: 'muted' }, d.plan === 'paid' && d.paidPlan ? 'This account is on a PAID plan: Rs ' + d.paidPlan.monthlyInr + ' a month. Payment: ' + (d.paidPlan.paymentNote || 'no note') + '. You can change the quotas below and save again.' : 'This account is on the FREE plan. Take the payment by hand first (cash, UPI or bank), then write it here. The app does not take money.'),
      h('div', { class: 'row', style: 'gap:.6rem;flex-wrap:wrap' }, [['activeStudents', 'Active students', d.limits.activeStudents], ['extraTeachers', 'Extra teachers', d.limits.extraTeachers], ['batches', 'Batches', d.limits.batches], ['storageMB', 'Storage (MB)', Math.round((d.limits.storageBytes || 0) / 1048576)], ['monthlyInr', 'Price a month (Rs)', d.paidPlan ? d.paidPlan.monthlyInr : '']].map(([k, l, v]) =>
        h('label', {}, l, h('input', { name: k, type: 'number', min: 0, value: v ?? 0, style: 'width:7rem' })))),
      h('div', {}, h('input', { name: 'paymentNote', type: 'text', maxlength: 200, value: d.paidPlan ? d.paidPlan.paymentNote : '', placeholder: 'How the payment was received (required)', style: 'min-width:18rem' }), ' ', h('button', { class: 'btn gold', type: 'submit' }, 'Move to paid plan'),
        d.plan === 'paid' ? [' ', h('button', { class: 'btn', type: 'button', onclick: async () => { try { await call('adminInstitutionUpgrade', { tenantId: id, target: 'free' }); toast('Back on the free plan.'); refresh(); } catch (er) { toast(failText(er)); } } }, 'Back to free plan')] : ''));
    const optBox = (() => { const OPT = [['analytics', 'Analytics'], ['import', 'Student import'], ['notifications', 'Bulk reminders']]; const cur = d.optional10 || {}; const boxes = OPT.map(([k, label]) => { const c = h('input', { type: 'checkbox', 'aria-label': label }); c.checked = cur[k] !== false; return { k, c, label }; });
    return h('div', { class: 'card' }, h('h3', {}, 'Optional modules'), h('p', { class: 'muted' }, 'Fees, dues, pause, history and profiles are never switched off.'), ...boxes.map((b) => h('div', {}, h('label', {}, b.c, ' ' + b.label))), h('button', { type: 'button', class: 'btn gold', onclick: async () => { try { const optional = {}; boxes.forEach((b) => { optional[b.k] = b.c.checked; }); await call('adminInstitutionOptionalSet', { tenantId: id, optional, reason: 'Super Admin action' }); toast('Saved.'); } catch (er) { toast(failText(er)); } } }, 'Save')); })();
    const optBox = (() => { const OPT = [['analytics', 'Analytics'], ['import', 'Student import'], ['notifications', 'Bulk reminders']]; const cur = d.optional10 || {}; const boxes = OPT.map(([k, label]) => { const c = h('input', { type: 'checkbox', 'aria-label': label }); c.checked = cur[k] !== false; return { k, c, label }; });
    return h('div', { class: 'card' }, h('h3', {}, 'Optional modules'), h('p', { class: 'muted' }, 'Fees, dues, pause, history and profiles are never switched off.'), ...boxes.map((b) => h('div', {}, h('label', {}, b.c, ' ' + b.label))), h('button', { type: 'button', class: 'btn gold', onclick: async () => { try { const optional = {}; boxes.forEach((b) => { optional[b.k] = b.c.checked; }); await call('adminInstitutionOptionalSet', { tenantId: id, optional, reason: 'Super Admin action' }); toast('Saved.'); } catch (er) { toast(failText(er)); } } }, 'Save')); })();
    const priv = h('div', { class: 'card' }, h('h3', {}, 'Private records (always logged)'), h('p', { class: 'muted' }, 'Opens at most 100 rows of student names and contacts, or recent payments. Passwords are never shown.'));
    const privReason = reasonBox('Why do you need to see these records?'); const privOut = h('div', {});
    const openPriv = (kind) => async () => { const r = await call('adminInstitutionPrivateAccess', { tenantId: id, kind, reason: (privReason.value.trim() || 'Super Admin action') });
      privOut.replaceChildren(r.kind === 'students' ? table(['Name', 'Class', 'Guardian', 'Mobile', 'Status'], r.items.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, x.className), h('td', {}, x.guardianName), h('td', {}, x.guardianMobile), h('td', {}, x.status))), 'No students.')
        : table(['Receipt', 'Date', 'Amount (₹)', 'Method', 'Status'], r.items.map((x) => h('tr', {}, h('td', {}, x.receiptNo), h('td', {}, x.paidOn), h('td', {}, (x.amountPaise / 100).toFixed(2)), h('td', {}, x.method), h('td', {}, x.status))), 'No payments.'), h('p', { class: 'muted' }, 'This access was written to the audit log.')); };
    priv.append(privReason, ' ', act('View students', openPriv('students')), ' ', act('View payments', openPriv('fees')), privOut);
    show(lead, h('p', {}, h('a', { href: '#/institutions/' + d.type }, '← Back to the list')), optBox, optBox, h('div', { class: 'card' }, h('h2', {}, d.name || d.tenantId),
      ...fields([['Type', TYPE_LABEL[d.type]], ['Account id', d.tenantId], ['Owner email', d.ownerEmail], ['Owner email verified', d.owner.verified === null ? 'unknown' : d.owner.verified ? 'Yes' : 'No'], ['Created', dmy(d.createdMs)], ['Last owner sign-in (Firebase)', d.owner.lastSignIn || '-'],
        ['Last seen on dashboard', dt(d.lastSeenMs)], ['Activity', ACT_LABEL[d.activityState]], ['Plan', d.planId + ' · version ' + d.entitlementVersion + (d.limitsCustom ? ' (custom quota)' : '')], ['Status', (d.status === 'active' ? 'Active' : 'Suspended') + (d.statusReason ? ' · ' + d.statusReason : '')],
        ['Students', (d.usage.activeStudents || 0) + ' / ' + (d.limits.activeStudents ?? 0)], ['Batches', (d.usage.batches || 0) + ' / ' + (d.limits.batches ?? 0)], ['Extra teachers', (d.usage.extraTeachers || 0) + ' / ' + (d.limits.extraTeachers ?? 0)], ['Storage', mb(d.usage.storageBytes) + ' / ' + mb(d.limits.storageBytes)],
        ['Estimated records', num(d.estimate.records) + ' (estimate, not a bill)']]),
      h('div', { style: 'margin-top:.6rem' }, statusReason, ' ', d.status === 'active' ? act('Suspend', async () => { await call('adminInstitutionSetStatus', { tenantId: id, status: 'suspended', reason: statusReason.value }); toast('Suspended.'); refresh(); }) : act('Reactivate', async () => { await call('adminInstitutionSetStatus', { tenantId: id, status: 'active', reason: statusReason.value }); toast('Reactivated.'); refresh(); }))),
      limitsForm, featForm, upForm, convForm, priv, h('h3', {}, 'History'), table(['When', 'Who', 'What', 'Reason'], d.history.map((x) => h('tr', {}, h('td', {}, dt(x.at)), h('td', {}, x.who), h('td', {}, x.action), h('td', {}, x.reason || ''))), 'No history yet.'), box);
  }

  try {
    show(lead, h('div', { class: 'empty' }, 'Loading.'));
    if (sub === 'plan') return await plan();
    if (sub === 'cost') return await cost();
    if (sub === 'insights') { const m = await import('./insights-admin.mjs?v=m3b9-1'); return show(lead, tabs('insights'), m.insightsPanel({ h, toast })); }
    if (/^ins-[0-9a-f]{20}$/.test(sub)) return await detail(sub);
    const data = await call('adminInstitutionList');
    if (sub === 'tuition' || sub === 'coaching') return await directory(sub, data);
    return await overview(data);
  } catch (e) { fail(e); }
}
