// Super Admin: teacher IDs, memberships, disputes, fair use, privacy, closed beta and release checks (AZIZ One Mark 05 Phases 17 and 19).
// Everything goes through server functions that check the platform administrator and write platformAudit. This file only draws screens; server text is shown as plain text.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const num = (n) => (Number(n) || 0).toLocaleString('en-IN');
const dmy = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 10).split('-').reverse().join('-') : '-');
const TABS = [['', 'Teacher IDs'], ['verify', 'Verification ✓'], ['coaching', 'Coaching IDs'], ['limits', 'Limits and exceptions'], ['disputes', 'Disputes and duplicates'], ['usage', 'Free usage'], ['audit', 'Audit and privacy'], ['beta', 'Closed beta'], ['checks', 'Release checks'], ['migration', 'Migration dry run']];

export async function viewIdentity({ h, show, toast, sub }) {
  const lead = h('h1', {}, 'Teachers, IDs and release');
  const tabs = (cur) => h('div', { class: 'row', style: 'gap:.5rem;flex-wrap:wrap;margin:.6rem 0' }, [...TABS.map(([k, l]) => h('a', { class: 'btn' + (cur === k ? ' gold' : ''), href: '#/identity' + (k ? '/' + k : '') }, l)), h('a', { class: 'btn', href: '#/timetables' }, 'Timetable planner')]); // Batch 28: the planner oversight page sits with the teacher pages
  const table = (head, rows, empty) => (rows.length ? h('div', { class: 'card', style: 'overflow:auto' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))), h('tbody', {}, rows))) : h('div', { class: 'empty' }, empty));
  const stat = (label, value) => h('div', { class: 'card' }, h('div', { class: 'muted' }, label), h('div', { style: 'font-size:1.5rem;font-weight:700' }, value));
  const grid = (...c) => h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));gap:1rem' }, ...c);
  const fail = (e, cur) => show(lead, tabs(cur || ''), h('div', { class: 'empty' }, failText(e)));
  const msgBox = () => h('span', { class: 'msg muted', role: 'status' });
  const noteBox = () => h('input', { type: 'text', maxlength: 300, placeholder: 'Note (optional)', 'aria-label': 'Note', style: 'min-width:16rem' });

  // ---------- Teacher and coaching IDs (ECO241 to ECO243, ECO245) ----------
  async function directory(kind) {
    const st = { q: '', name: '', status: '', cursor: '' }; const out = h('div', {}); const detail = h('div', {});
    const open = async (auid) => {
      try { const d = await call('adminIdentityDetail', { auid }); const note = noteBox(); const m = msgBox();
        const act = (label, fn) => h('button', { class: 'btn', type: 'button', onclick: async () => { m.textContent = 'Working.'; try { await fn(); m.textContent = 'Done.'; await open(auid); } catch (e) { m.textContent = failText(e); } } }, label);
        detail.replaceChildren(h('div', { class: 'card' }, h('h3', {}, d.auid + (d.name ? ' · ' + d.name : '')), h('div', {}, 'Status: ' + d.status + (d.verification ? ' · Verification: ' + d.verification : '')),
          ...(d.type === 'teacher' ? [h('h4', {}, 'Affiliations'), table(['Place', 'Role', 'State', 'Started', 'Ended', ''], (d.affiliations || []).map((a) => h('tr', {}, h('td', {}, a.scope + ' ' + a.scopeId), h('td', {}, a.role), h('td', {}, a.state), h('td', {}, dmy(a.startedMs)), h('td', {}, dmy(a.endedMs)),
              h('td', {}, ['active', 'notice', 'suspended'].includes(a.state) ? act(a.state === 'suspended' ? 'Restore' : 'Suspend', () => call('adminMembershipSetState', { auid, scopeId: a.scopeId, state: a.state === 'suspended' ? 'active' : 'suspended', note: note.value })) : ''))), 'No memberships.'),
            h('h4', {}, 'Invitations'), table(['Place', 'Status', 'Sent'], (d.invitations || []).map((i) => h('tr', {}, h('td', {}, i.scope + ' ' + i.scopeId), h('td', {}, i.status), h('td', {}, dmy(i.createdMs)))), 'No invitations.'),
            h('div', { class: 'row', style: 'gap:.5rem;flex-wrap:wrap;margin-top:.6rem' }, note, act(d.status === 'suspended' ? 'Restore this ID' : 'Suspend this ID', () => call('adminIdentitySetStatus', { auid, status: d.status === 'suspended' ? 'active' : 'suspended', note: note.value })), m)]
            : [h('div', {}, 'Institution: ' + (d.tenantId || '') + ' (' + (d.institutionStatus || '') + '). Suspend or restore the centre on the Tuition and coaching screen.')])));
      } catch (e) { detail.replaceChildren(h('div', { class: 'empty' }, failText(e))); }
    };
    const load = async (more) => {
      try { const r = await call('adminIdentityDirectory', { kind, q: st.q, name: st.name, status: st.status, cursor: more ? st.cursor : '' }); st.cursor = r.cursor;
        const rows = r.rows.map((x) => h('tr', {}, h('td', {}, x.auid), h('td', {}, x.name), h('td', {}, x.verification), h('td', {}, x.suspended ? 'Suspended' : x.status), h('td', {}, dmy(x.createdMs)), h('td', {}, h('button', { class: 'btn', type: 'button', onclick: () => open(x.auid) }, 'Open'))));
        const t = table(['ID', 'Name', 'Verification', 'Status', 'Created', ''], rows, 'No IDs match.');
        if (more) out.querySelector('tbody') && rows.forEach((r) => out.querySelector('tbody').append(r)); else out.replaceChildren(t, h('p', { class: 'muted' }, r.note));
        const old = out.querySelector('.more'); if (old) old.remove(); if (r.cursor) out.append(h('button', { class: 'btn more', type: 'button', onclick: () => load(true) }, 'Show more'));
      } catch (e) { out.replaceChildren(h('div', { class: 'empty' }, failText(e))); }
    };
    const idIn = h('input', { type: 'search', placeholder: 'Exact AZIZ ID', 'aria-label': 'Exact AZIZ ID', oninput: (e) => { st.q = e.target.value.trim(); } });
    const nameIn = h('input', { type: 'search', placeholder: 'Filter this page by name', 'aria-label': 'Name filter', oninput: (e) => { st.name = e.target.value; } });
    const statusIn = h('select', { 'aria-label': 'Status', onchange: (e) => { st.status = e.target.value; } }, [['', 'Any status'], ['active', 'Active'], ['suspended', 'Suspended']].map(([v, l]) => h('option', { value: v }, l)));
    show(lead, tabs(kind === 'coaching' ? 'coaching' : ''), h('div', { class: 'row', style: 'gap:.6rem;flex-wrap:wrap;margin-bottom:.6rem' }, idIn, nameIn, statusIn, h('button', { class: 'btn gold', type: 'button', onclick: () => { st.cursor = ''; load(false); } }, 'Search')), out, detail);
    load(false);
  }

  // ---------- Limits and exceptions (ECO244, ECO245) ----------
  async function limits() {
    const d = await call('adminMembershipLimitsGet'); const m = msgBox(); const f = h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(f); m.textContent = 'Saving.';
      try { const r = await call('adminMembershipLimitsSet', { schoolTeaching: Number(fd.get('schoolTeaching')), coaching: Number(fd.get('coaching')), tuition: Number(fd.get('tuition')), note: fd.get('note') }); m.textContent = 'Saved as version ' + r.version + '.'; } catch (er) { m.textContent = failText(er); } } },
      h('h3', {}, 'How many places one teacher may hold · version ' + d.version), h('div', { class: 'row', style: 'gap:.6rem;flex-wrap:wrap' }, [['schoolTeaching', 'School teaching'], ['coaching', 'Coaching centres'], ['tuition', 'Own tuition']].map(([k, l]) => h('label', {}, l + ' ', h('input', { name: k, type: 'number', min: 0, max: 20, value: d.limits[k], style: 'width:5rem' })))),
      h('div', { class: 'row', style: 'gap:.6rem;margin-top:.6rem' }, h('input', { name: 'note', placeholder: 'Note (optional)', maxlength: 300, style: 'min-width:16rem' }), h('button', { class: 'btn gold', type: 'submit' }, 'Save'), m));
    const g = h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(g); const gm = g.querySelector('.msg'); gm.textContent = 'Saving.';
      try { await call('adminLimitExceptionSet', { auid: String(fd.get('auid')).trim().toUpperCase(), days: Number(fd.get('days')), limits: { [fd.get('key')]: Number(fd.get('value')) }, note: fd.get('note') }); gm.textContent = 'Exception granted. Reload to see it.'; } catch (er) { gm.textContent = failText(er); } } },
      h('h3', {}, 'Grant an exception'), h('div', { class: 'row', style: 'gap:.6rem;flex-wrap:wrap' }, h('input', { name: 'auid', placeholder: 'Teacher ID', required: true }), h('select', { name: 'key' }, ['schoolTeaching', 'coaching', 'tuition'].map((k) => h('option', { value: k }, k))), h('input', { name: 'value', type: 'number', min: 0, max: 20, value: 2, style: 'width:5rem' }), h('input', { name: 'days', type: 'number', min: 1, max: 365, value: 90, style: 'width:5rem' }), h('input', { name: 'note', placeholder: 'Note (optional)', maxlength: 300 }), h('button', { class: 'btn gold', type: 'submit' }, 'Grant'), h('span', { class: 'msg muted', role: 'status' })));
    show(lead, tabs('limits'), f, g, h('h3', {}, 'Active exceptions'), table(['Teacher ID', 'Limits', 'Ends', 'Note', ''], d.exceptions.map((x) => h('tr', {}, h('td', {}, x.auid), h('td', {}, JSON.stringify(x.limits)), h('td', {}, dmy(x.expiresAtMs)), h('td', {}, x.note),
      h('td', {}, h('button', { class: 'btn', type: 'button', onclick: async (ev) => { try { await call('adminLimitExceptionRevoke', { auid: x.auid }); ev.target.closest('tr').remove(); } catch (er) { toast(failText(er)); } } }, 'Remove')))), 'No exceptions.'));
  }

  // ---------- Disputes and duplicates (ECO246) ----------
  async function disputes() {
    const [d, dup] = await Promise.all([call('adminDisputeList'), call('adminDuplicateScan')]); const m = msgBox();
    const decide = (id, outcome, note) => async (ev) => { m.textContent = 'Working.'; try { await call('adminDisputeResolve', { id, outcome, note: note.value }); ev.target.closest('tr').remove(); m.textContent = 'Done.'; } catch (er) { m.textContent = failText(er); } };
    show(lead, tabs('disputes'), h('h3', {}, 'Open employment disputes'), m, table(['Dispute', 'Place', 'Raised', 'What was said', 'Note', 'Decide'], d.items.map((x) => { const note = h('input', { type: 'text', maxlength: 500, placeholder: 'Note (optional)', 'aria-label': 'Note' });
      return h('tr', {}, h('td', {}, x.id), h('td', {}, String(x.scope || '') + ' ' + String(x.scopeId || '')), h('td', {}, dmy(x.createdAtMs || x.atMs)), h('td', {}, String(x.text || x.reason || x.message || '')), h('td', {}, note),
        h('td', {}, h('div', { class: 'row', style: 'gap:.3rem;flex-wrap:wrap' }, h('button', { class: 'btn', type: 'button', onclick: decide(x.id, 'restore', note) }, 'Restore'), h('button', { class: 'btn', type: 'button', onclick: decide(x.id, 'confirm-end', note) }, 'Confirm end'), h('button', { class: 'btn', type: 'button', onclick: decide(x.id, 'dismiss', note) }, 'Dismiss')))); }), 'No open disputes.'),
      h('h3', {}, 'Possible duplicate accounts'), h('p', { class: 'muted' }, 'Scanned ' + num(dup.scanned) + ' accounts. A group is a possible duplicate, not a proven one. Open each account to decide.'),
      table(['Matched on', 'Key', 'Accounts'], dup.groups.map((g) => h('tr', {}, h('td', {}, g.kind), h('td', {}, g.key), h('td', {}, g.members.map((x) => x.family + ' ' + x.name + ' (' + x.id + ')').join(' · ')))), 'No duplicates found.'));
  }

  // ---------- Free usage (ECO247 to ECO249, ECO273 to ECO276) ----------
  async function usage() {
    const [r, g, fu] = await Promise.all([call('adminResourceReport'), call('adminRegistrationGrowth'), call('adminFairUse')]); const m = msgBox(); const wp = h('input', { type: 'number', min: 50, max: 100, value: fu.warnPct, style: 'width:5rem', 'aria-label': 'Warning level' });
    const bar = (list) => h('div', { class: 'muted' }, list.map((x) => x.month.slice(2) + ': ' + x.count).join(' · '));
    show(lead, tabs('usage'), grid(stat('Reads, last ' + r.project.days + ' days', num(r.project.reads)), stat('Writes', num(r.project.writes)), stat('Teachers registered', num(g.totals.teachers)), stat('Coaching centres', num(g.totals.coaching))),
      h('p', { class: 'muted' }, 'Not measured yet: ' + r.notMeasured.join('; ') + '. No workspace is required to subscribe: free limits are edited on the Tuition and coaching → Free plan screen and are the only copy.'),
      h('h3', {}, 'Free and paid workspaces'), table(['Type', 'Plan', 'Workspaces', 'Active students', 'Batches', 'Extra teachers', 'Storage'], r.rows.map((x) => h('tr', {}, h('td', {}, x.type), h('td', {}, x.plan), h('td', {}, num(x.workspaces)), h('td', {}, num(x.activeStudents)), h('td', {}, num(x.batches)), h('td', {}, num(x.extraTeachers)), h('td', {}, (x.storageBytes / 1048576).toFixed(1) + ' MB'))), 'No workspaces yet.'),
      h('h3', {}, 'Free workspaces at or over ' + r.policy.warnPct + '% of a limit'), table(['Workspace', 'Type', 'Limit', 'Used'], r.near.map((x) => h('tr', {}, h('td', {}, h('a', { href: '#/institutions/' + x.tenantId }, x.name || x.tenantId)), h('td', {}, x.type), h('td', {}, x.what), h('td', {}, x.pct + '%'))), 'None are near a limit.'),
      h('div', { class: 'card' }, h('h3', {}, 'Warning level · version ' + fu.version + (fu.reviewedBy ? ' · reviewed by ' + fu.reviewedBy + ' on ' + dmy(fu.reviewedMs) : ' · not reviewed yet')), h('div', { class: 'row', style: 'gap:.6rem' }, wp, h('button', { class: 'btn gold', type: 'button', onclick: async () => { m.textContent = 'Saving.'; try { const x = await call('adminFairUse', { action: 'set', warnPct: Number(wp.value) }); m.textContent = 'Saved as version ' + x.version + '.'; } catch (e) { m.textContent = failText(e); } } }, 'Save review'), m)),
      h('h3', {}, 'New registrations by month'), h('div', {}, 'Teachers'), bar(g.teachers), h('div', { style: 'margin-top:.4rem' }, 'Coaching centres'), bar(g.coaching));
  }

  // ---------- Audit and privacy (ECO250 to ECO252) ----------
  async function audit() {
    const p = await call('adminPrivacySummary'); const out = h('div', {}); const idIn = h('input', { placeholder: 'Teacher ID or place ID', 'aria-label': 'Teacher ID or place ID' });
    const go = async () => { const v = idIn.value.trim(); try { const r = await call('adminIdentityAudit', /^(TCH)/i.test(v) ? { auid: v.toUpperCase() } : { scopeId: v });
      out.replaceChildren(table(['When', 'Event', 'Place', 'By'], r.events.map((x) => h('tr', {}, h('td', {}, dmy(x.atMs)), h('td', {}, x.event), h('td', {}, (x.scope + ' ' + x.scopeId).trim()), h('td', {}, x.actor))), 'No history.')); } catch (e) { out.replaceChildren(h('div', { class: 'empty' }, failText(e))); } };
    show(lead, tabs('audit'), h('h3', {}, 'Privacy and consent (counts only)'), grid(stat('Consent records', num(p.consent.recorded)), stat('Sharing with chosen places', num(p.consent.sharingWithSelectedPlaces)), stat('Showing workplaces on the ID card', num(p.consent.showingWorkplaces)), stat('ID card links active', num(p.passportLinksActive)), stat('Certificate requests waiting', num(p.certificateRequestsPending))),
      h('p', { class: 'muted' }, 'Personal contact details are never shown here. Data requests and consent records for schools are on the Privacy screen.'), h('h3', {}, 'Invitation and membership history'), h('div', { class: 'row', style: 'gap:.6rem;margin-bottom:.6rem' }, idIn, h('button', { class: 'btn gold', type: 'button', onclick: go }, 'Show history')), out);
  }

  // ---------- Closed beta (ECO280 to ECO285) ----------
  async function beta() {
    const r = await call('adminPilot', { action: 'get' }); const p = r.pilot; const rec = r.recommendation; const m = msgBox();
    const send = (data) => async () => { m.textContent = 'Saving.'; try { await call('adminPilot', data()); m.textContent = 'Saved.'; await beta(); } catch (e) { m.textContent = failText(e); } };
    const ws = h('input', { value: (p.workspaceIds || []).join(', '), placeholder: 'Workspace IDs, comma separated', style: 'min-width:22rem', 'aria-label': 'Pilot workspaces' }); const sc = h('input', { value: p.schoolId || '', placeholder: 'School ID (optional)', 'aria-label': 'Pilot school' });
    const fbText = h('input', { placeholder: 'What happened', maxlength: 500, style: 'min-width:16rem' }); const fbSteps = h('input', { placeholder: 'Steps to repeat it', maxlength: 500, style: 'min-width:16rem' }); const fbArea = h('select', {}, ['sign-in', 'teachers', 'attendance', 'fees', 'calendar', 'earnings', 'passport', 'admin', 'other'].map((v) => h('option', { value: v }, v)));
    const fbSev = h('select', {}, ['medium', 'low', 'high', 'critical'].map((v) => h('option', { value: v }, v))); const fbDef = h('input', { type: 'checkbox' });
    const b = p.baseline || {}; const crash = h('input', { type: 'number', min: 0, max: 100, step: '0.1', value: b.crashFreePct ?? '', style: 'width:6rem' }); const p95 = h('input', { type: 'number', min: 0, value: b.p95LoadMs ?? '', style: 'width:6rem' }); const cost = h('input', { type: 'number', min: 0, value: b.costPerWorkspaceInr ?? '', style: 'width:6rem' });
    const acc = h('input', { type: 'checkbox' }); acc.checked = !!(p.acceptance && p.acceptance.accepted); const accNote = h('input', { placeholder: 'Acceptance note', maxlength: 300, value: (p.acceptance && p.acceptance.note) || '' });
    show(lead, tabs('beta'), h('div', { class: 'card' }, h('h3', {}, 'Recommendation: ' + rec.verdict.toUpperCase()), ...(rec.reasons.length ? [h('ul', {}, rec.reasons.map((x) => h('li', {}, x)))] : [h('p', {}, 'Nothing blocks the release.')]), ...(rec.unresolved.length ? [h('p', { class: 'muted' }, 'Unresolved: ' + rec.unresolved.map((x) => x.id + ' (' + x.severity + ', ' + x.status + ')').join('; '))] : []), m),
      h('div', { class: 'card' }, h('h3', {}, '1. Pilot school and free workspaces'), h('div', { class: 'row', style: 'gap:.6rem;flex-wrap:wrap' }, sc, ws, h('button', { class: 'btn gold', type: 'button', onclick: send(() => ({ action: 'select', schoolId: sc.value.trim(), workspaceIds: ws.value.split(',').map((x) => x.trim()).filter(Boolean) })) }, 'Save'))),
      h('div', { class: 'card' }, h('h3', {}, '2. Feedback (steps to repeat are required)'), h('div', { class: 'row', style: 'gap:.6rem;flex-wrap:wrap' }, fbArea, fbSev, fbText, fbSteps, h('label', {}, fbDef, ' This is a defect'), h('button', { class: 'btn gold', type: 'button', onclick: send(() => ({ action: 'feedback', area: fbArea.value, severity: fbSev.value, text: fbText.value, steps: fbSteps.value, defect: fbDef.checked })) }, 'Add')),
        table(['ID', 'Area', 'Severity', 'What', 'Steps', 'Date'], (p.feedback || []).slice(-30).reverse().map((x) => h('tr', {}, h('td', {}, x.id), h('td', {}, x.area), h('td', {}, x.severity), h('td', {}, x.text), h('td', {}, x.steps), h('td', {}, dmy(x.atMs)))), 'No feedback yet.')),
      h('div', { class: 'card' }, h('h3', {}, '3. Defects'), table(['ID', 'Severity', 'Title', 'Status', 'Move to'], (p.defects || []).map((x) => h('tr', {}, h('td', {}, x.id), h('td', {}, x.severity), h('td', {}, x.title), h('td', {}, x.status), h('td', {}, h('div', { class: 'row', style: 'gap:.3rem' }, ['fixed', 'retested', 'wont-fix', 'open'].filter((s) => s !== x.status).map((s) => h('button', { class: 'btn', type: 'button', onclick: send(() => ({ action: 'defect', id: x.id, status: s })) }, s)))))), 'No defects.')),
      h('div', { class: 'card' }, h('h3', {}, '4. Crash, speed and cost baseline'), h('div', { class: 'row', style: 'gap:.6rem;flex-wrap:wrap' }, h('label', {}, 'Crash-free % ', crash), h('label', {}, 'Slowest 5% load (ms) ', p95), h('label', {}, 'Cost per workspace (INR) ', cost), h('button', { class: 'btn gold', type: 'button', onclick: send(() => ({ action: 'baseline', baseline: { crashFreePct: crash.value === '' ? null : Number(crash.value), p95LoadMs: p95.value === '' ? null : Number(p95.value), costPerWorkspaceInr: cost.value === '' ? null : Number(cost.value) } })) }, 'Save'))),
      h('div', { class: 'card' }, h('h3', {}, '5. Pilot acceptance'), h('div', { class: 'row', style: 'gap:.6rem;flex-wrap:wrap' }, h('label', {}, acc, ' The pilot school accepts'), accNote, h('button', { class: 'btn gold', type: 'button', onclick: send(() => ({ action: 'accept', accepted: acc.checked, note: accNote.value })) }, 'Save'))));
  }

  // ---------- Release checks (ECO253, ECO294) ----------
  async function checks() {
    const c = await call('adminConfigCheck'); const row = (k, v) => h('tr', {}, h('td', {}, k), h('td', {}, v));
    show(lead, tabs('checks'), h('p', { class: 'muted' }, 'This shows only whether a setting or secret exists. It never shows a secret value.'), h('h3', {}, 'Live settings'), table(['Setting', 'State'], Object.entries(c.config).map(([k, v]) => row(k, v.present ? 'present, version ' + v.version : 'not set (defaults apply)')), 'None.'),
      h('h3', {}, 'Secrets'), table(['Secret', 'State'], Object.entries(c.secrets).map(([k, v]) => row(k, v)), 'None.'), h('p', {}, 'Production migration switch: ' + (c.productionMigrationApproved ? 'ON (approved)' : 'OFF')), h('p', { class: 'muted' }, 'Checked at ' + new Date(c.at + 330 * 60000).toISOString().slice(0, 16).replace('T', ' ') + ' (India time).'));
  }

  // ---------- Migration dry run (ECO265). Read-only: it compares old records with the new model and writes only a report. There is no Apply button here. ----------
  async function migration() {
    const ids = h('input', { type: 'text', maxlength: 200, placeholder: 'School ID (one school, for example the small school you chose)', 'aria-label': 'School ID', style: 'min-width:22rem' });
    const out = h('div', {}); const m = msgBox();
    const go = h('button', { class: 'btn gold', type: 'button', onclick: async () => {
      const list = ids.value.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean).slice(0, 5);
      if (!list.length) { m.textContent = 'Type at least one school ID first.'; return; }
      go.disabled = true; m.textContent = 'Running the dry run. This can take a minute.';
      try {
        const r = await call('adminMigrationDryRun', { schoolIds: list });
        m.textContent = 'Done. Report ' + r.runId + ' saved. No school record was changed.';
        out.replaceChildren(h('h3', {}, 'Summary'), table(['Item', 'Count'], Object.entries(r.summary || {}).map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, typeof v === 'object' ? JSON.stringify(v) : String(v)))), 'Nothing found.'),
          h('p', {}, 'Review cases opened: ' + num(r.cases)), h('h3', {}, 'Skipped (first 50)'), table(['Account', 'Email', 'Reason'], (r.skipped || []).map((x) => h('tr', {}, h('td', {}, String(x.uid || '')), h('td', {}, String(x.email || '')), h('td', {}, String(x.reason || x.why || '')))), 'None skipped.'));
      } catch (e) { m.textContent = failText(e); } finally { go.disabled = false; }
    } }, 'Run dry run');
    show(lead, tabs('migration'), h('div', { class: 'card' }, h('p', {}, 'A dry run only reads and compares. It writes a report and review cases and changes no school record. Apply and rollback are not on this screen.'), h('div', { class: 'row', style: 'gap:.5rem;flex-wrap:wrap' }, ids, go, m)), out);
  }

  // Batch 10: teacher verification. The teacher uploaded one government ID; open it, then give the green tick or not. No reason box.
  async function verification() {
    let want = 'pending';
    const listBox = h('div', {}); const detail = h('div', {});
    const filter = h('div', { class: 'row', style: 'gap:.5rem;margin:.4rem 0' }, ...[['pending', 'Waiting'], ['verified', 'Verified'], ['rejected', 'Not verified']].map(([k, l]) => h('button', { class: 'btn' + (k === want ? ' gold' : ''), 'data-k': k, type: 'button', onclick: async () => { want = k; close(); await load(); } }, l)));
    // Only one document is open at a time; switching tab, deciding or pressing Close hides it.
    let openUid = ''; let openUrl = '';
    const close = () => { if (openUrl) { try { URL.revokeObjectURL(openUrl); } catch { /* ignore */ } } openUrl = ''; openUid = ''; detail.replaceChildren(); };
    const open = async (uid) => {
      if (openUid === uid) { close(); await load(); return; }
      close(); openUid = uid; await load();
      detail.replaceChildren(h('div', { class: 'card' }, 'Opening the document.'));
      let d; try { d = await call('adminTeacherVerifyGet', { uid }); } catch (e) { detail.replaceChildren(h('div', { class: 'empty' }, failText(e))); return; }
      // Chrome shows a blank box for a data: PDF inside a frame, so the file is turned into a private blob address first (it never leaves this browser).
      const blobUrl = (() => { try { const [head, b64] = String(d.dataUrl || '').split(','); const type = (head.match(/^data:([^;]+)/) || [])[1] || 'application/octet-stream';
        const bin = atob(b64 || ''); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return URL.createObjectURL(new Blob([bytes], { type })); } catch { return ''; } })();
      openUrl = blobUrl;
      const view = !d.dataUrl || !blobUrl ? h('p', { class: 'muted' }, 'The file could not be opened.') : h('div', {},
        d.fileKind === 'pdf'
          ? (() => { const f = h('iframe', { title: 'ID document', style: 'width:100%;height:620px;border:1px solid #333;border-radius:10px;background:#fff' }); f.src = blobUrl; return f; })()
          : (() => { const im = h('img', { alt: 'ID document', style: 'max-width:100%;max-height:620px;border:1px solid #333;border-radius:10px;background:#fff' }); im.src = blobUrl; return im; })(),
        h('div', { class: 'row', style: 'gap:.5rem;margin-top:.5rem' },
          h('a', { class: 'btn', href: blobUrl, target: '_blank', rel: 'noopener' }, 'Open full size'),
          h('a', { class: 'btn', href: blobUrl, download: 'id-' + (d.auid || 'teacher') + (d.fileKind === 'pdf' ? '.pdf' : d.fileKind === 'png' ? '.png' : '.jpg') }, 'Download')));
      const note = noteBox(); const msg = msgBox();
      const act = (decision, label, cls) => { const b = h('button', { class: 'btn' + (cls ? ' ' + cls : ''), type: 'button' }, label);
        b.addEventListener('click', async () => { b.disabled = true; try { await call('adminTeacherVerifyDecide', { uid, decision, note: note.value }); toast(decision === 'verified' ? 'Green tick given to ' + (d.name || d.auid) + '. Moved to the Verified tab.' : 'Marked not verified. Moved to the Not verified tab.'); want = decision; close(); await load(); } catch (e) { msg.textContent = failText(e); b.disabled = false; } }); return b; };
      detail.replaceChildren(h('div', { class: 'card' }, h('h3', {}, (d.name || 'Teacher') + ' · ' + d.auid), h('p', { class: 'muted' }, (d.email || '') + ' · ' + (d.idTypeName || d.idType) + ' · sent ' + dmy(d.requestedAtMs) + ' · now: ' + d.status),
        view, h('div', { class: 'row', style: 'gap:.5rem;flex-wrap:wrap;margin-top:.8rem;align-items:center' }, d.status === 'verified' ? null : act('verified', '✓ Verify (green tick)', 'gold'), d.status === 'rejected' ? null : act('rejected', d.status === 'verified' ? 'Remove green tick (not verified)' : 'Not verified'), h('button', { class: 'btn', type: 'button', onclick: async () => { close(); await load(); } }, 'Close'), note, msg),
        h('p', { class: 'muted' }, 'Check that the name and photo match the teacher, and that the document is real and readable. The note is shown to the teacher only when you choose Not verified.')));
    };
    const load = async () => {
      for (const b of filter.querySelectorAll('button')) b.className = 'btn' + (b.getAttribute('data-k') === want ? ' gold' : '');
      const r = await call('adminTeacherVerifyList', { status: want });
      listBox.replaceChildren(table(['Teacher', 'AZIZ ID', 'ID type', 'Sent', 'Status', ''], r.items.map((x) => h('tr', {}, h('td', {}, x.name || x.email || '-'), h('td', {}, x.auid), h('td', {}, x.idTypeName || x.idType), h('td', {}, dmy(x.requestedAtMs)), h('td', {}, x.status),
        h('td', {}, h('button', { class: 'btn' + (openUid === x.uid ? ' gold' : ''), type: 'button', onclick: () => open(x.uid) }, openUid === x.uid ? 'Hide' : 'Open')))), want === 'pending' ? 'No teacher is waiting for verification.' : 'Nothing here yet.'));
    };
    show(lead, tabs('verify'), h('p', { class: 'muted' }, 'Free verification: each teacher sends one government photo ID from their tuition Settings › Get verified.'), filter, listBox, detail);
    await load();
  }
  try {
    if (sub === 'verify') return await verification();
    if (sub === 'coaching') return await directory('coaching'); if (sub === 'limits') return await limits(); if (sub === 'disputes') return await disputes(); if (sub === 'usage') return await usage();
    if (sub === 'audit') return await audit(); if (sub === 'beta') return await beta(); if (sub === 'checks') return await checks(); if (sub === 'migration') return await migration(); return await directory('teacher');
  } catch (e) { fail(e, sub); }
}
