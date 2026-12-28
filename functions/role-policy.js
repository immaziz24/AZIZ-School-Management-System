'use strict';
// Access Control PDF 02, Mark 03 (Phases 10-12): what the owner lets a principal, a student and a parent use.
// Everything comes from the registry (acc-registry.json): which screens each role may be given, by plan, and the records
// each screen reads and writes. Nothing here adds a screen or a right that does not exist today.
//
// Principal (settings/principalPolicy): Off / View for each screen whose records are its own, plus Manage where the principal
//   can already write (posting notices, deciding leave). The three old switches (fees, payroll, admissions) stay in
//   settings/principalAccess with the same meaning (ACC052): Off there is Off, on is View. Screens that share their records
//   with other screens are listed as "always view" (there is nothing to switch off safely). Owner-only screens never appear.
// Student and parent (settings/familyPolicy): on or off for each portal screen the role has, View too where the screen also
//   writes (tests, leave, consents, events, messages, pickup, notices). The profile and ID card are always on. Light has no
//   family portal at all (the plan check in the rules and the server).
// The rules read the collection lists (off / viewOnly) that this file computes: a collection is listed only when every screen
// that uses it says so, and core records are never listed.
const reg = require('./acc-registry.json');
const pg = require('./plan-gate');

const CORE = new Set(['members', 'settings', 'students', 'enrollments', 'classes', 'sections', 'academicYears', 'subjects', 'billing', 'usage', 'familyAccess',
  'teacherAssignments', 'classTeachers', 'teacherClasses', 'teacherSlots', 'auditLog', 'exams', 'studentPhotos', 'healthRecords']);
const PLANS = reg.plans; const rank = (p) => (p ? PLANS.indexOf(p) : -1);
const groupOf = (f) => f.group || (f.surface === 'school-portal' ? 'Extras' : 'Other');

// ---- Principal ----
const OWNER = reg.features.filter((f) => f.surface === 'school-owner' && f.roles && f.roles.principal != null && !f.ownerOnly);
const AREAS = [['area-fees', 'Fees and payments', 'fees'], ['area-payroll', 'Staff payroll', 'payroll'], ['area-admissions', 'Admission enquiries', 'admissions']]
  .map(([key, name, field]) => ({ key, name, field, modules: OWNER.filter((f) => f.principalSwitch === field) }));
const manageable = (f) => Array.isArray(f.principalActions) && f.principalActions.some((a) => a !== 'view') && !!f.collections;
const P_SWITCH = OWNER.filter((f) => !f.principalSwitch && f.collections);
const P_FIXED = OWNER.filter((f) => !f.principalSwitch && !f.collections);
// Batch 80 (owner, 28 Dec 2026): the screens whose records are shared with other screens can be switched off too. Off hides the
// screen from the principal's dashboard and refuses a direct link; its records stay readable through the other screens that use
// them, and the tile says so. Only the principal's own account page always stays.
const P_ALWAYS = P_FIXED.filter((f) => f.key === 'account');
const P_HIDE = P_FIXED.filter((f) => f.key !== 'account');
const P_KEYS = [...AREAS.map((a) => a.key), ...P_SWITCH.map((f) => f.key), ...P_HIDE.map((f) => f.key)];
const pDefault = (key) => { const a = AREAS.find((x) => x.key === key); if (a) return reg.principalDefaults[a.field] ? 'view' : false; const f = P_SWITCH.find((x) => x.key === key); return f && manageable(f) ? true : 'view'; };
const pOk = (key, v) => { if (!P_KEYS.includes(key)) return false; if (v === false || v === 'view') return true; const f = P_SWITCH.find((x) => x.key === key); return v === true && !!f && manageable(f); };

// ---- Student and parent ----
const PORTAL = reg.features.filter((f) => f.surface === 'school-portal');
const famOf = (role) => PORTAL.filter((f) => f.roles && f.roles[role] != null);
// View is offered where the screen also writes something (so "look but do not send" means something).
const FAM_WRITES = new Set(['portal-tests', 'portal-leave', 'portal-consents', 'portal-events', 'portal-messages', 'portal-pickup', 'portal-notices', 'portal-push', 'portal-submit']);
const famKeys = (role) => famOf(role).filter((f) => !f.mandatory).map((f) => f.key);
const fOk = (role, key, v) => famKeys(role).includes(key) && (v === true || v === false || (v === 'view' && FAM_WRITES.has(key) && key !== 'portal-submit' && key !== 'portal-push'));

// A collection is switched off only when every screen that uses it is off, and made view only only when none of them is Manage.
// View only is used only where the screen offers Manage, so View can never take away a save that exists today.
function collLists(features, levelOf, canManage = () => true) {
  const users = new Map();
  for (const f of features) for (const c of f.collections || []) if (!CORE.has(c)) users.set(c, [...(users.get(c) || []), f]);
  const off = []; const viewOnly = [];
  for (const [c, fs] of users) {
    const lv = fs.map((f) => levelOf(f.key));
    if (lv.every((v) => v === false)) off.push(c); else if (fs.every(canManage) && lv.every((v) => v !== true)) viewOnly.push(c);
  }
  return { off: off.sort(), viewOnly: viewOnly.sort() };
}

// Stored levels: only values that differ from the default (so an untouched school keeps today's access exactly).
function principalLevels(policy, access) {
  const lv = {};
  for (const a of AREAS) { const on = access && typeof access[a.field] === 'boolean' ? access[a.field] : reg.principalDefaults[a.field]; lv[a.key] = on ? 'view' : false; }
  for (const f of [...P_SWITCH, ...P_HIDE]) { const v = ((policy || {}).levels || {})[f.key]; lv[f.key] = pOk(f.key, v) ? v : pDefault(f.key); }
  return lv;
}
function principalLists(levels) {
  // Area screens are guarded by principalAccess in the rules, so only the other switchable screens feed the lists.
  return collLists(P_SWITCH, (k) => levels[k], manageable);
}
function familyLevels(policy, role) {
  const mine = ((policy || {})[role] || {}); const lv = {};
  for (const k of famKeys(role)) lv[k] = fOk(role, k, mine[k]) ? mine[k] : true;
  return lv;
}
function familyLists(levels, role) {
  const fs = famOf(role).filter((f) => !f.mandatory); const l = collLists(fs, (k) => levels[k], (f) => fOk(role, f.key, 'view'));
  // Turning off homework also turns off submitting it (ACC057: the other way round, submitting off, leaves reading homework on).
  if (levels['portal-homework'] === false && !l.off.includes('submissions') && fs.some((f) => f.key === 'portal-submit')) l.off.push('submissions');
  return { off: l.off.sort(), viewOnly: l.viewOnly.sort() };
}

const PLAN_NAMES = { light: 'Light', starter: 'Starter', elite: 'Elite', growth: 'Growth' };
const countBy = (fs, role) => Object.fromEntries(PLANS.map((p) => [p, fs.filter((f) => f.plan && rank(f.plan) <= rank(p) && !(role !== 'principal' && p === 'light')).length]));

// Phase 13 (ACC066-ACC070): the office roles, exactly as the code allows today. Nothing here can be switched yet: a change to what
// an office role may do needs the owner's say first (ACC070). Each line names where the server or the rules decide it.
const OFFICE = [
  { role: 'accountant', name: 'Fee office', can: [
    ['See the Financial Centre, reports, analytics and forecasts', 'school-finance.js PERMISSIONS'],
    ['Record payments, clear cheques, send reminders', 'school-finance.js PERMISSIONS'],
    ['Ask for a refund, write-off, discount or bill adjustment (the owner approves it)', 'school-finance.js PERMISSIONS']],
    never: ['Approve refunds, write-offs, discounts or adjustments', 'Reverse or delete a payment', 'Change fee structures, late fees, discount rules or reminder settings', 'Payment gateway keys', 'Payroll, plan and billing, backup, role permissions'] },
  { role: 'office', name: 'Admission office', can: [
    ['See and update admission enquiries', 'firestore.rules enquiries (isOfficeStaff)'],
    ['Admit a student from the admission desk', 'index.js admitStudent, admissionOptions (requireDesk)'],
    ['Give a student or parent login a new password (shown once)', 'index.js resetFamilyPassword (requireDesk)']],
    never: ['Fees and payments', 'Payroll', 'Promote students (owner only)', 'Plan and billing, backup, role permissions'] },
  { role: 'staff', name: 'Other staff', can: [], never: ['Every owner screen: a staff login has only its own account page'] },
];
// ACC066-ACC070 (Batch 79, owner's decision 28 Dec 2026): switches for the two office roles. Each one covers something that exists
// today (the Financial Centre PERMISSIONS table, the admission desk, the enquiries rule); the default is on, which is today's access.
// colls: records the rules give the role (marked like the principal's); writeColls: records only blocked for writing.
const OFFICE_SWITCHES = {
  accountant: [
    { key: 'fin-view', name: 'See the Financial Centre, reports, analytics and forecasts', colls: ['payments', 'feeStructures', 'concessions'], note: 'Off also stops everything below' },
    { key: 'fin-record', name: 'Record payments, clear cheques, send reminders and note payment promises', writeColls: ['payments'] },
    { key: 'fin-request', name: 'Ask for a refund, write-off, discount or bill adjustment (the owner approves it)' }],
  admission: [
    { key: 'adm-enquiries', name: 'Admission enquiries', colls: ['enquiries'], levels: true, note: 'View: see enquiries, not update them' },
    { key: 'adm-admit', name: 'Admit a student from the admission desk' },
    { key: 'adm-reset', name: 'Give a student or parent login a new password' }],
};
const OFFICE_DOC = { accountant: 'settings/feeOfficePolicy', admission: 'settings/admissionOfficePolicy' };
const MARK_ROLE = { accountant: 'accountant', admission: 'office' }; // the member role the rules see
const oOk = (role, key, v) => { const sw = (OFFICE_SWITCHES[role] || []).find((x) => x.key === key); return !!sw && (v === true || v === false || (v === 'view' && !!sw.levels)); };
const officeLevels = (doc, role) => Object.fromEntries(OFFICE_SWITCHES[role].map((sw) => [sw.key, oOk(role, sw.key, ((doc || {}).levels || {})[sw.key]) ? doc.levels[sw.key] : true]));
function officeMarkers(role, lv) {
  const ops = []; const R = MARK_ROLE[role];
  for (const sw of OFFICE_SWITCHES[role]) {
    for (const c of sw.colls || []) { for (const m of READS) ops.push(['pol_' + R + m + c, lv[sw.key] === false]); for (const m of WRITES) ops.push(['pol_' + R + m + c, lv[sw.key] === false || lv[sw.key] === 'view']); }
    for (const c of sw.writeColls || []) for (const m of WRITES) ops.push(['pol_' + R + m + c, lv[sw.key] === false]);
  }
  // A record can appear twice (payments: seeing it and recording it): it is marked if either switch says so.
  const merged = new Map(); for (const [id, on] of ops) merged.set(id, (merged.get(id) || false) || on); return [...merged];
}
// Used by the server calls: false when the owner switched this office action off.
async function officeAllows(db, schoolId, memberRole, key) {
  const role = memberRole === 'accountant' ? 'accountant' : memberRole === 'office' ? 'admission' : ''; if (!role) return true;
  const d = await db.doc('schools/' + schoolId + '/' + OFFICE_DOC[role]).get(); if (!d.exists) return true;
  const lv = officeLevels(d.data(), role); if (role === 'accountant' && key !== 'fin-view' && lv['fin-view'] === false) return false;
  return lv[key] !== false;
}
// The marker records the rules check (firestore.rules collMarkOk): pol_<role><method><coll>. Off marks get and list (and the writes);
// View marks only create, update and delete. Every collection a role's screens can touch is marked or unmarked on each save.
const READS = ['get', 'list']; const WRITES = ['create', 'update', 'delete'];
const candidates = (role) => [...new Set((role === 'principal' ? P_SWITCH : famOf(role)).flatMap((f) => f.collections || []))].filter((c) => !CORE.has(c)).sort();
function markerOps(role, lists) {
  const off = new Set(lists.off); const noWrite = new Set([...lists.off, ...lists.viewOnly]); const ops = [];
  for (const c of candidates(role)) { for (const m of READS) ops.push(['pol_' + role + m + c, off.has(c)]); for (const m of WRITES) ops.push(['pol_' + role + m + c, noWrite.has(c)]); }
  return ops; // [docId, present]
}

// Access Control Mark 04. ACC078 / ACC083: a save may say where its values came from (copied from another role or teacher, or an
// earlier version restored) and which entries were left out. Only short labels and known keys are kept; it never grants anything.
const KEY_RE = /^[a-z0-9][a-z0-9 _-]{0,59}$/;
const WHY = ['locked', 'unknown', 'not-allowed', 'always-on', 'owner-only'];
function cleanMeta(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return {};
  const out = {};
  if (typeof m.copiedFrom === 'string' && m.copiedFrom.trim()) out.copiedFrom = m.copiedFrom.replace(/[^\p{L}\p{N} .,'()&-]/gu, '').trim().slice(0, 60);
  if (Number.isInteger(m.restoredFrom) && m.restoredFrom >= 0 && m.restoredFrom < 1e6) out.restoredFrom = m.restoredFrom;
  if (Array.isArray(m.skipped)) out.skipped = m.skipped.filter((x) => x && typeof x.key === 'string' && KEY_RE.test(x.key) && WHY.includes(x.why)).slice(0, 150).map((x) => ({ key: x.key, why: x.why }));
  return out;
}
// ACC081: the audit entries of one role's permission saves, newest first. Only entries the server wrote (kind permission-changed,
// source server) count, so nothing a browser added can appear here. No email addresses: names only.
const HISTORY_TARGET = { teacher: 'rolePermissions', principal: 'principalPolicy', student: 'familyPolicy', parent: 'familyPolicy', accountant: 'feeOfficePolicy', admission: 'admissionOfficePolicy' };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
async function readHistory(db, schoolId, role, f, nameOf) {
  const target = HISTORY_TARGET[role]; if (!target) return { entries: [], total: 0, page: 0, pages: 0 };
  f = f && typeof f === 'object' ? f : {};
  const q = await db.collection('schools/' + schoolId + '/auditLog').where('target', '==', target).limit(1000).get();
  let rows = q.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => r.kind === 'permission-changed' && r.source === 'server' && (target !== 'familyPolicy' || r.role === role));
  const person = typeof f.personId === 'string' ? f.personId : '';
  if (person === 'role') rows = rows.filter((r) => r.scope !== 'person'); else if (person && /^[A-Za-z0-9_-]{1,128}$/.test(person)) rows = rows.filter((r) => r.personId === person);
  if (typeof f.from === 'string' && DAY.test(f.from)) rows = rows.filter((r) => String(r.at) >= f.from);
  if (typeof f.to === 'string' && DAY.test(f.to)) rows = rows.filter((r) => String(r.at) < f.to + 'T99');
  rows.sort((a, b) => String(b.at).localeCompare(String(a.at)) || (b.revision || 0) - (a.revision || 0));
  const size = f.all === true ? 500 : 10; const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = f.all === true ? 0 : Math.min(Math.max(0, Number.isInteger(f.page) ? f.page : 0), pages - 1);
  const slice = rows.slice(page * size, page * size + size);
  const names = await nameOf([...new Set(slice.flatMap((r) => [r.actor, r.personId]).filter((x) => typeof x === 'string' && x))]);
  const keys = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
  return { total: rows.length, page, pages, size, entries: slice.map((r) => ({ id: r.id, at: String(r.at || ''), revision: r.revision || 0, scope: r.scope === 'person' ? 'person' : 'role', reset: r.reset === true,
    actor: names.get(r.actor) || { name: 'Unknown', role: '' }, person: r.scope === 'person' ? { id: r.personId, name: (names.get(r.personId) || {}).name || 'Teacher' } : null,
    changed: Array.isArray(r.changed) ? r.changed.slice(0, 150) : [], before: keys(r.before), after: keys(r.after), state: r.state && typeof r.state === 'object' ? r.state : null,
    copiedFrom: r.copiedFrom || '', restoredFrom: Number.isInteger(r.restoredFrom) ? r.restoredFrom : null, skipped: Array.isArray(r.skipped) ? r.skipped : [] })) };
}
function makeRolePolicy({ db, HttpsError, Timestamp }) {
  const fail = (code, m) => new HttpsError(code, m);
  const S = (schoolId, p) => db.doc('schools/' + schoolId + '/' + p);
  const lockFor = (gate, f, family) => { if (family && gate !== '' && pg.featureOpen(gate, f.id).open === false) return PLAN_NAMES[f.plan] || f.plan; if (family && rank(gate) === 0) return 'Starter';
    if (!f.plan) return ''; return pg.featureOpen(gate, f.id).open ? '' : (PLAN_NAMES[f.plan] || f.plan); };
  const tile = (key, name, group, levels, lock, note, extra) => ({ key, name, group, levels, ...(lock ? { lock } : {}), ...(note ? { note } : {}), ...(extra || {}) });
  async function load(schoolId) {
    const [pp, pa, fp, plan] = await Promise.all([S(schoolId, 'settings/principalPolicy').get(), S(schoolId, 'settings/principalAccess').get(), S(schoolId, 'settings/familyPolicy').get(), pg.resolveSchoolPlan(db, schoolId)]);
    return { pp: pp.exists ? pp.data() : {}, pa: pa.exists ? pa.data() : null, fp: fp.exists ? fp.data() : {}, gate: plan.gate };
  }
  // ACC076: how many active logins a role-wide change reaches (a count only, no names).
  async function countOf(schoolId, role) {
    try {
      const q = role === 'student' || role === 'parent' ? db.collection('schools/' + schoolId + '/familyAccess').where('active', '==', true).where('relation', '==', role)
        : db.collection('schools/' + schoolId + '/members').where('active', '==', true).where('role', '==', role === 'admission' ? 'office' : role);
      const c = await q.count().get(); return c.data().count;
    } catch { return null; }
  }
  function view(role, st) {
    const counts = require('./acc-registry').summary().counts;
    if (role === 'principal') {
      const lv = principalLevels(st.pp, st.pa);
      const feats = [
        ...AREAS.map((a) => tile(a.key, a.name, 'Money and admissions', false, '', 'Covers ' + a.modules.map((m) => m.label).join(', '), { onValue: 'view' })),
        ...P_SWITCH.map((f) => tile(f.key, f.label, groupOf(f), manageable(f), lockFor(st.gate, f, false), '', manageable(f) ? {} : { onValue: 'view' })),
        ...P_HIDE.map((f) => tile(f.key, f.label, groupOf(f), false, lockFor(st.gate, f, false), 'Off hides the screen only.', { onValue: 'view', hideOnly: true, noteLong: 'Its records still show inside the other screens that use them.' })),
      ];
      return { kind: 'school', role, revision: Number.isInteger(st.pp.revision) ? st.pp.revision : 0, roleName: 'Principal', members: st.members ?? null, planCounts: counts.principal, openCount: OWNER.filter((f) => f.plan && !lockFor(st.gate, f, false)).length,
        teacherFeatures: feats, teacher: lv, teachers: [],
        mandatory: P_ALWAYS.map((f) => ({ key: f.key, name: f.label, group: groupOf(f), note: 'Always on (their own account)', lock: lockFor(st.gate, f, false) })),
        ownerOnly: reg.features.filter((f) => f.surface === 'school-owner' && f.ownerOnly).map((f) => f.label),
        note: 'A principal only ever looks, except where a screen says Manage. Owner-only screens are never offered.' };
    }
    const lv = familyLevels(st.fp, role); const fs = famOf(role);
    return { kind: 'school', role, revision: Number.isInteger(st.fp.revision) ? st.fp.revision : 0, roleName: role === 'student' ? 'Students' : 'Parents', planCounts: counts[role], members: st.members ?? null,
      teacherFeatures: fs.filter((f) => !f.mandatory).map((f) => tile(f.key, f.label + (f.plan ? '' : ' (every plan)'), groupOf(f), fOk(role, f.key, 'view'), lockFor(st.gate, f, true), '', { manageLabel: 'On' })),
      teacher: lv, teachers: [],
      mandatory: fs.filter((f) => f.mandatory).map((f) => ({ key: f.key, name: f.label, group: groupOf(f), note: 'Always on (their own record)', lock: lockFor(st.gate, f, true) })),
      openCount: fs.filter((f) => f.plan && !lockFor(st.gate, f, true)).length, // counted like the registry: plan-controlled screens only
      familyOff: rank(st.gate) === 0, note: role === 'student' ? 'A student only ever sees their own records.' : 'A parent only ever sees their own linked children.' };
  }
  function check(role, perms) {
    if (perms == null) return {};
    if (typeof perms !== 'object' || Array.isArray(perms)) throw fail('invalid-argument', 'Permissions must be a list of switches.');
    const bad = Object.entries(perms).filter(([k, v]) => !(role === 'principal' ? pOk(k, v) : fOk(role, k, v))).map(([k]) => k);
    if (bad.length) throw fail('invalid-argument', 'Unknown or invalid permission (' + bad.slice(0, 3).join(', ') + ').');
    return perms;
  }
  function merged(role, st, perms) {
    if (role === 'principal') { const lv = { ...principalLevels(st.pp, st.pa), ...perms }; return { lv, lists: principalLists(lv) }; }
    const lv = { ...familyLevels(st.fp, role), ...perms }; return { lv, lists: familyLists(lv, role) };
  }
  const effective = (lv) => Object.fromEntries(Object.entries(lv).map(([k, v]) => [k, { on: v !== false, level: v, from: 'role' }]));
  const officeView = (role, d, members) => { const lv = officeLevels(d, role); const o = OFFICE.find((x) => x.role === (role === 'accountant' ? 'accountant' : 'office'));
    return { kind: 'school', role, revision: Number.isInteger((d || {}).revision) ? d.revision : 0, roleName: role === 'accountant' ? 'Fee office' : 'Admission office', teacher: lv, teachers: [], members: members ?? null,
      teacherFeatures: OFFICE_SWITCHES[role].map((sw) => ({ key: sw.key, name: sw.name, group: 'What they may do', levels: !!sw.levels, ...(sw.note ? { note: sw.note } : {}) })), mandatory: [],
      ownerOnly: o.never, note: 'Every switch is on until you switch it off, which is today\'s access. The owner always keeps everything.' }; };
  async function officeHandle(schoolId, uid, role, data) {
    const ref = S(schoolId, OFFICE_DOC[role]);
    if (data.action === 'get') { const [d, n] = await Promise.all([ref.get(), countOf(schoolId, role)]); return officeView(role, d.exists ? d.data() : {}, n); }
    if (!['save', 'preview'].includes(data.action)) throw fail('invalid-argument', 'Unknown action.');
    const perms = data.perms || {}; if (typeof perms !== 'object' || Array.isArray(perms)) throw fail('invalid-argument', 'Permissions must be a list of switches.');
    const bad = Object.entries(perms).filter(([k, v]) => !oOk(role, k, v)).map(([k]) => k); if (bad.length) throw fail('invalid-argument', 'Unknown or invalid permission (' + bad.slice(0, 3).join(', ') + ').');
    if (data.action === 'preview') { const d = await ref.get(); const lv = { ...officeLevels(d.exists ? d.data() : {}, role), ...perms }; return { preview: { personId: '', perms: effective(lv), on: Object.values(lv).filter((v) => v !== false).length } }; }
    if (!Number.isInteger(data.revision)) throw fail('failed-precondition', 'Reload the page and try again.');
    const meta = cleanMeta(data.meta);
    const aref = db.collection('schools/' + schoolId + '/auditLog').doc(); let receipt;
    await db.runTransaction(async (tx) => {
      const cur = await tx.get(ref); const before = cur.exists ? cur.data() : {}; const rev = Number.isInteger(before.revision) ? before.revision : 0;
      if (data.revision !== rev) throw fail('aborted', 'Someone else changed these permissions a moment ago. They have been reloaded, so check them and save again.');
      const old = officeLevels(before, role); const next = data.reset ? officeLevels({}, role) : { ...old, ...perms };
      const changed = Object.keys(next).filter((k) => next[k] !== old[k]); const now = Timestamp.now();
      tx.set(ref, { levels: Object.fromEntries(Object.entries(next).filter(([, v]) => v !== true)), revision: rev + 1, updatedAt: now, updatedBy: uid });
      for (const [id, on] of officeMarkers(role, next)) { if (on) tx.set(S(schoolId, 'settings/' + id), { role: MARK_ROLE[role], revision: rev + 1 }); else tx.delete(S(schoolId, 'settings/' + id)); }
      const b = Object.fromEntries(changed.map((k) => [k, old[k]])); const a = Object.fromEntries(changed.map((k) => [k, next[k]]));
      tx.create(aref, { actor: uid, action: 'save', target: OFFICE_DOC[role].split('/')[1], docId: role, at: new Date().toISOString(), kind: 'permission-changed', scope: 'role', role, reset: data.reset === true,
        changed, before: b, after: a, state: next, ...meta, revision: rev + 1, serverAt: now, source: 'server', detail: (role + ': ' + (changed.join(', ') || 'no change')).slice(0, 200) });
      receipt = { revision: rev + 1, scope: 'role', personId: '', reset: data.reset === true, changed, before: b, after: a, skipped: meta.skipped || [] };
    });
    const [d, n] = await Promise.all([ref.get(), countOf(schoolId, role)]); return { ...officeView(role, d.data(), n), receipt };
  }
  return {
    roles: ['principal', 'student', 'parent'],
    async handle(schoolId, uid, data) {
      const role = data.role;
      if (role === 'office') { if (data.action !== 'get') throw fail('failed-precondition', 'Use the fee office or admission office switches.'); return { kind: 'school', role, office: OFFICE }; }
      if (role === 'accountant' || role === 'admission') return officeHandle(schoolId, uid, role, data);
      if (data.action === 'get') { const [st, n] = await Promise.all([load(schoolId), countOf(schoolId, role)]); return view(role, { ...st, members: n }); }
      if (!['save', 'preview'].includes(data.action)) throw fail('invalid-argument', 'Unknown action.');
      const perms = check(role, data.perms);
      if (data.action === 'preview') { const st = await load(schoolId); const m = merged(role, st, perms); return { preview: { personId: '', perms: effective(m.lv), on: Object.values(m.lv).filter((v) => v !== false).length, lists: m.lists } }; }
      if (!Number.isInteger(data.revision)) throw fail('failed-precondition', 'Reload the page and try again.');
      const pref = S(schoolId, role === 'principal' ? 'settings/principalPolicy' : 'settings/familyPolicy'); const aref = db.collection('schools/' + schoolId + '/auditLog').doc(); let receipt;
      // ACC077 / ACC083: a screen the school's plan does not include cannot be changed here (bulk, copy or restore); it is left out
      // and listed. The plan decides those screens on its own.
      const gate = (await pg.resolveSchoolPlan(db, schoolId)).gate;
      const locked = new Set(role === 'principal' ? [...P_SWITCH, ...P_HIDE].filter((f) => lockFor(gate, f, false)).map((f) => f.key) : famOf(role).filter((f) => lockFor(gate, f, true)).map((f) => f.key));
      const meta = cleanMeta(data.meta);
      await db.runTransaction(async (tx) => {
        const [cur, pa, fp] = await Promise.all([tx.get(pref), tx.get(S(schoolId, 'settings/principalAccess')), tx.get(S(schoolId, 'settings/familyPolicy'))]);
        const st = { pp: role === 'principal' && cur.exists ? cur.data() : {}, pa: pa.exists ? pa.data() : null, fp: fp.exists ? fp.data() : {} };
        const before = role === 'principal' ? st.pp : st.fp; const rev = Number.isInteger(before.revision) ? before.revision : 0;
        if (data.revision !== rev) throw fail('aborted', 'Someone else changed these permissions a moment ago. They have been reloaded, so check them and save again.');
        const old = merged(role, st, {}).lv; const mine = { ...perms }; const skippedNow = [];
        const lvl = (v) => (v === false ? 0 : v === 'view' ? 1 : 2);
        for (const k of Object.keys(mine)) if (locked.has(k) && lvl(mine[k]) > lvl(old[k])) { delete mine[k]; skippedNow.push({ key: k, why: 'locked' }); } // lowering a locked screen (to View or Off) is still allowed
        const next = data.reset ? (role === 'principal' ? principalLevels({}, null) : familyLevels({}, role)) : merged(role, st, mine).lv;
        const skipped = [...(meta.skipped || []), ...skippedNow].slice(0, 150);
        const changed = Object.keys(next).filter((k) => next[k] !== old[k]);
        const now = Timestamp.now();
        if (role === 'principal') {
          const levels = Object.fromEntries([...P_SWITCH, ...P_HIDE].map((f) => [f.key, next[f.key]]).filter(([k, v]) => v !== pDefault(k)));
          // offScreens / viewScreens: what the principal's dashboard hides or marks "View only" (the rules decide the records).
          const offScreens = [...AREAS.filter((a) => next[a.key] === false).flatMap((a) => a.modules.map((m) => m.key)), ...[...P_SWITCH, ...P_HIDE].filter((f) => next[f.key] === false).map((f) => f.key)].sort();
          const viewScreens = P_SWITCH.filter((f) => manageable(f) && next[f.key] === 'view').map((f) => f.key).sort();
          tx.set(pref, { levels, ...principalLists(next), offScreens, viewScreens, revision: rev + 1, updatedAt: now, updatedBy: uid });
          // ACC052: the three old switches keep their record and meaning (the rules and the finance screens read it).
          tx.set(S(schoolId, 'settings/principalAccess'), Object.fromEntries(AREAS.map((a) => [a.field, next[a.key] !== false])));
          for (const [id, on] of markerOps('principal', principalLists(next))) { if (on) tx.set(S(schoolId, 'settings/' + id), { role, revision: rev + 1 }); else tx.delete(S(schoolId, 'settings/' + id)); }
        } else {
          const levels = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== true)); const l = familyLists(next, role);
          tx.set(pref, { ...st.fp, [role]: levels, [role + 'Off']: l.off, [role + 'View']: l.viewOnly, revision: rev + 1, updatedAt: now, updatedBy: uid });
          for (const [id, on] of markerOps(role, l)) { if (on) tx.set(S(schoolId, 'settings/' + id), { role, revision: rev + 1 }); else tx.delete(S(schoolId, 'settings/' + id)); }
        }
        tx.create(aref, { actor: uid, action: 'save', target: role === 'principal' ? 'principalPolicy' : 'familyPolicy', docId: role, at: new Date().toISOString(), kind: 'permission-changed', scope: 'role', role,
          reset: data.reset === true, changed, before: Object.fromEntries(changed.map((k) => [k, old[k]])), after: Object.fromEntries(changed.map((k) => [k, next[k]])), state: next, ...meta, skipped, revision: rev + 1, serverAt: now, source: 'server',
          detail: (role + ': ' + (changed.length ? changed.join(', ') : 'no change')).slice(0, 200) });
        receipt = { revision: rev + 1, scope: 'role', personId: '', reset: data.reset === true, changed, before: Object.fromEntries(changed.map((k) => [k, old[k]])), after: Object.fromEntries(changed.map((k) => [k, next[k]])), skipped };
      });
      const [st2, n2] = await Promise.all([load(schoolId), countOf(schoolId, role)]); return { ...view(role, { ...st2, members: n2 }), receipt };
    },
  };
}

// Used by server calls that a family login makes (online fee payment, eBooks): the same switch the rules apply.
async function familyScreenOn(db, schoolId, relation, key) {
  const d = await db.doc('schools/' + schoolId + '/settings/familyPolicy').get(); if (!d.exists) return true;
  const role = relation === 'student' ? 'student' : 'parent'; const v = ((d.data() || {})[role] || {})[key];
  return v !== false;
}
// Used by server calls a principal makes: false when the owner switched that screen off.
async function principalScreenOn(db, schoolId, key) {
  const d = await db.doc('schools/' + schoolId + '/settings/principalPolicy').get(); if (!d.exists) return true;
  return ((d.data() || {}).levels || {})[key] !== false;
}

module.exports = { cleanMeta, readHistory, HISTORY_TARGET, P_HIDE, P_ALWAYS, OFFICE, OFFICE_SWITCHES, officeLevels, officeMarkers, officeAllows, markerOps, candidates, makeRolePolicy, familyScreenOn, principalScreenOn, principalLevels, principalLists, familyLevels, familyLists, collLists, CORE, AREAS, P_SWITCH, P_FIXED, P_KEYS, famOf, famKeys, pOk, fOk, pDefault };
