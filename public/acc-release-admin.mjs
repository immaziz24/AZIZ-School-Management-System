// Super Admin: the Release tab of the Feature catalogue (Access Control PDF 05, SA-M05, ACC156-ACC165). The enforcement mode (off or
// shadow here; "on" only at release with the owner's approval), what shadow mode measured, the migration dry-run, and the release checklist.
// Reads only, except the mode switch. Server text is shown as plain text.
const MODE = { off: 'Off: everyone gets what the live checks give today. Published changes, exceptions and states are only recorded.',
  shadow: 'Shadow: everyone still gets today\'s answer, and the server counts where the published policy would differ.',
  on: 'On: the published policy, approved exceptions and feature states are used.' };
const KIND = { 'legacy-plan': 'Older plan', 'custom-plan': 'Custom plan', 'no-plan-lock': 'No plan lock', 'old-switch-unmapped': 'Old switch, no match', 'old-switch-not-live': 'Old switch not live',
  'staff-extra-boxes': 'Staff with extra boxes', 'invite-expired': 'Expired invitation', 'policy-would-change-access': 'Would change access' };
const CHECK = [
  ['ACC156', 'Public pricing uses the published plans; app screens by plan appear only once enforcement is on', 'Ready'],
  ['ACC157', 'Screens and apps follow one resolved answer per person (accEffective); the server still checks every request', 'Ready: screens follow it once enforcement is on; emergency blocks at once'],
  ['ACC158', 'AZIZ One Android app reads the same answer', 'Blocked: the Android project is not in GitHub or on this PC'],
  ['ACC159', 'Policy version, refresh, old-app update message', 'Ready'],
  ['ACC160', 'End-to-end scenario on the emulator', 'Passed on the emulator; live check by the owner pending'],
  ['ACC161', 'Migration dry-run (below), reviewed by the owner', 'Waiting for your review'],
  ['ACC162', 'Full regression', 'Web desktop and phone passed (real-phone check by the owner in sa09-10.md); the native app test is under ACC158'],
  ['ACC163', 'Runbook and measurements', 'Written (docs/access-control/sa09-10.md)'],
  ['ACC164', 'Switch enforcement on in production', 'Waiting for your approval'],
  ['ACC165', 'Final tracker and handover', 'Written; Completed only after your acceptance'],
];
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '');

export function releaseTabs({ h, call, failText }) {
  const pane = h('div', {}); const msg = h('p', { role: 'status', class: 'muted' }); const rep = h('div', {}); let S = null;
  const say = (t, ok) => { msg.textContent = t || ''; msg.className = ok === false ? 'ac-bad' : ok ? 'ac-ok' : 'muted'; };
  const lift = (e) => (/RECENT_LOGIN/.test(String(e && e.message)) ? 'For safety, this needs a sign-in from the last 10 minutes. Sign out, sign in again, and try again.' : failText(e));
  const table = (label, head, rows) => h('div', { class: 'ac-wrap', tabindex: '0', role: 'region', 'aria-label': label }, h('table', {}, h('thead', {}, h('tr', {}, ...head.map((x) => h('th', {}, x)))), h('tbody', {}, ...rows)));
  async function load() { try { S = await call('adminAccRelease', { action: 'status' }); } catch (e) { say(failText(e), false); } draw(); }
  async function setMode(m) { if (!confirm('Set enforcement to ' + m + '?')) return; say('Saving.'); try { await call('adminAccRelease', { action: 'set-mode', mode: m }); say('Mode is now ' + m + '.', true); await load(); } catch (e) { say(lift(e), false); } }
  async function dry() {
    rep.replaceChildren(h('p', { class: 'muted' }, 'Reading every school, plan, switch and staff record. Nothing is written.'));
    try { const r = (await call('adminAccRelease', { action: 'dry-run' })).report; const c = r.counts; const kv = (o) => Object.entries(o || {}).map(([k, v]) => k + ': ' + v).join(' · ') || '—';
      rep.replaceChildren(h('div', { class: 'ac-box' }, h('b', {}, 'Dry-run ' + when(r.at)), h('p', { class: 'muted' }, 'Writes nothing. Fingerprint ', h('span', { class: 'ac-mono' }, r.fingerprint), ' (the same data always gives the same fingerprint).'),
        table('Counts', ['What', 'Count'], [['Schools' + (c.schoolsComplete ? '' : ' (first 300 only)'), c.schools], ['By plan gate', kv(c.byGate)], ['By billing status', kv(c.byBillingStatus)], ['Plans', c.plans],
          ['Principal settings saved', c.principalSaved], ['Family portal settings saved', c.familySaved], ['Teacher permissions saved', c.rolePermissionsSaved], ['Per-teacher overrides', c.teacherPersonOverrides],
          ['Old feature switches', c.oldFeatureSwitches], ['Old per-school overrides', c.oldOverrides], ['Plan history entries', c.planHistory], ['Coaching and tuition', kv(c.institutions)], ['Coaching with saved features', c.coachingWithSavedFeatures],
          ['Staff by role', kv(c.staffByRole)], ['Exceptions', kv(c.exceptionsByStatus)], ['Features not fully on', c.featureStates], ['Plan policy', 'published ' + r.policy.latestRevision + ', in force ' + r.policy.inForce]].map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, String(v))))),
        h('h4', {}, 'If enforcement were switched on now: ' + r.impact.affected + ' school(s) would change'),
        r.impact.moved.length ? table('Before and after', ['School', 'Plan', 'Would open', 'Would close'], r.impact.schools.filter((s) => s.gains.length || s.loses.length).map((s) => h('tr', {}, h('td', {}, s.name), h('td', {}, s.plan), h('td', {}, s.gains.join(', ') || '—'), h('td', { class: s.loses.length ? 'ac-bad' : '' }, s.loses.join(', ') || '—'))))
          : h('p', { class: 'muted' }, 'Nothing: the policy in force is the registry as audited.'),
        h('h4', {}, 'Flagged (kept as they are, not overwritten): ' + r.flags.length), r.flags.length ? table('Flags', ['Kind', 'Item', 'Detail'], r.flags.map((f) => h('tr', {}, h('td', {}, KIND[f.kind] || f.kind), h('td', { class: 'ac-mono' }, f.item), h('td', {}, f.detail)))) : h('p', { class: 'muted' }, 'Nothing flagged.')));
    } catch (e) { rep.replaceChildren(h('p', { class: 'ac-bad' }, failText(e))); }
  }
  function draw() {
    if (!S) { pane.replaceChildren(msg); return; }
    pane.replaceChildren(
      h('div', { class: 'ac-box' }, h('b', {}, 'Enforcement: ' + S.mode), h('p', {}, MODE[S.mode] || ''),
        S.you.founder ? h('div', { class: 'ac-row' }, ...S.modes.map((m) => h('button', { type: 'button', class: 'btn' + (m === S.mode ? ' gold' : ''), disabled: m === S.mode, onclick: () => setMode(m) }, m === 'off' ? 'Off' : 'Shadow (measure only)'))) : null,
        h('p', { class: 'muted' }, 'Switching on is the release step. It is not offered here: it waits for your approval of the checklist below. Whatever the mode, the server and database rules check every request.')),
      h('h4', {}, 'What shadow mode measured (last 14 days)'),
      S.shadow.length ? table('Shadow results', ['Day', 'Answers', 'Differed', 'Would open', 'Would close'], S.shadow.map((d) => h('tr', {}, h('td', {}, d.day), h('td', {}, String(d.answers)), h('td', {}, String(d.differing)), h('td', {}, String(d.gains)), h('td', { class: d.losses ? 'ac-bad' : '' }, String(d.losses)))))
        : h('p', { class: 'muted' }, 'Nothing measured yet. Shadow mode counts when screens ask for their answer.'),
      h('h4', {}, 'Migration dry-run'), h('button', { type: 'button', class: 'btn', onclick: dry }, 'Run the dry-run'), rep,
      h('h4', {}, 'Release checklist'), table('Release checklist', ['ID', 'What', 'Status'], CHECK.map(([id, t, st]) => h('tr', {}, h('td', { class: 'ac-mono' }, id), h('td', {}, t), h('td', { class: /Blocked|Waiting/.test(st) ? 'ac-bad' : 'ac-ok' }, st)))),
      h('p', { class: 'muted' }, 'Apps older than version ' + S.minClient.android + ' (Android) or ' + S.minClient.web + ' (web) are told to update and retry.'), msg);
  }
  load();
  return { release: pane };
}
