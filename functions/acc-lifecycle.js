'use strict';
// Access Control PDF 05, SA-M03 (Phases SA-05 and SA-06, ACC136-ACC145): exceptions for one school or coaching centre, the institution detail
// view, and the global feature states (active, beta, trial, maintenance, disabled, retired) with beta groups, gradual rollout and emergency blocks.
//   platformAccExceptions/{id}           one exception: one feature (or one limit) for one institution, with dates, roles, kind and status
//   platformAccExceptionEvents/{id}      one immutable record per change of an exception (requested, approved, rejected, revoked, copied)
//   platformConfig/accStates             { latestRevision } and platformAccStateHistory/r<n>: one immutable record per published state map
//   platformAccNotices/{eventId}         what an owner or AZIZ staff would be told; written once per event (idempotent), not sent yet
// None of these has a browser rule, so only these server functions reach them. PDF 05: "keep prices and entitlements unchanged" during the
// initial build. So everything here is RECORDED and used by the evaluator and the Super Admin screens. It does not yet move what a live school
// can open, and it never touches billing, invoices, school records or the owner's own switches. Live enforcement is a later release (SA-10).
const C = require('./acc-catalogue');
const E = require('./acc-evaluator');
const reg = require('./acc-registry');
const pg = require('./plan-gate');

const DAY_MS = 86400000;
const KINDS = { trial: 90, promotion: 90, support: 30, contract: 365 }; // kind -> most days one exception may run
const LIMITS = { studentLimit: 'Students', staffLimit: 'Staff', storageMb: 'Storage (MB)' };
const PLAN_ORDER = ['light', 'starter', 'elite', 'growth'];
const STATE_NAMES = Object.keys(E.STATES); // active, beta, trial, maintenance, disabled, retired
const SCHOOL_ID = /^[a-z][a-z0-9-]{2,29}$/; const TENANT_ID = /^ins-[0-9a-f]{20}$/; const DATE = /^\d{4}-\d{2}-\d{2}$/;
const istMidnight = (d) => Date.parse(d + 'T00:00:00+05:30');
const clean = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');

// ACC139: what an exception is right now, on SERVER time. Revoked and rejected win over dates; an approved one is scheduled, active or expired.
function statusAt(x, nowMs) {
  if (!x) return 'none';
  if (x.status === 'revoked' || x.status === 'rejected' || x.status === 'requested') return x.status;
  if (x.status !== 'approved') return 'unknown';
  if (nowMs < Number(x.startMs)) return 'scheduled';
  return nowMs < Number(x.endMs) ? 'active' : 'expired';
}
// The shape the evaluator reads (acc-evaluator.js step 2). Only approved ones count, and the evaluator itself checks the dates on server time.
const forEvaluator = (x) => ({ feature: x.feature, institutionId: x.institutionId, status: x.status, roles: x.roles, startMs: x.startMs, endMs: x.endMs });

// The plan gate the evaluator and plan-gate.js use: '' = no plan lock (trial, pending, no plan, older plans), else the plan or a custom plan's base.
async function institutionOf(db, id) {
  if (SCHOOL_ID.test(id) && !TENANT_ID.test(id)) { // a coaching or tuition ID (ins-...) also fits the school pattern, so it is checked first
    const s = await db.doc('schools/' + id).get(); if (!s.exists) return null;
    const b = await db.doc('schools/' + id + '/billing/main').get(); const bill = b.exists ? b.data() : null;
    const raw = bill ? String(bill.plan || '') : ''; let gate = raw; let basedOn = '';
    if (!bill || ['trial', 'pending'].includes(bill.status) || !raw) gate = '';
    else if (!pg.RANK.includes(raw)) { const p = await db.doc('plans/' + raw).get(); basedOn = p.exists && pg.RANK.includes(p.data().basedOn) ? p.data().basedOn : ''; gate = basedOn; }
    return { id, type: 'school', name: String(s.data().name || ''), plan: raw, gate, basedOn, billingStatus: bill ? String(bill.status || '') : 'none', archived: s.data().archived === true };
  }
  if (TENANT_ID.test(id)) {
    const s = await db.doc('institutions/' + id).get(); if (!s.exists) return null; const d = s.data();
    return { id, type: String(d.type || ''), name: String(d.name || ''), plan: String(d.planId || ''), gate: '', basedOn: '', billingStatus: String(d.status || 'active'), usage: d.usage || {}, limits: d.limits || {} };
  }
  return null;
}

// ---- ACC137 / ACC138: one exception, checked before it is saved or approved ---------------------------------------------------------------
// It may only open what the code supports for this kind of institution and role. It can never hand an owner-only screen or action to anyone
// else, open the family portal on AZIZ Light, open a protected security screen, skip a prerequisite, or raise a limit beyond the next plan.
function validateException(x, inst, plans, nowMs, active) {
  const errors = []; const bad = (reason, detail) => errors.push({ reason, detail });
  if (!inst) { bad('unknown-institution', 'Use the verified ID of a school or coaching centre.'); return errors; }
  if (inst.archived) bad('archived', 'This school is archived.');
  if (!(x.kind in KINDS)) bad('bad-kind', 'Choose trial, promotion, support or contract.');
  if (!(Number.isFinite(x.startMs) && Number.isFinite(x.endMs)) || x.endMs <= x.startMs) bad('bad-dates', 'Choose a start date and a number of days.');
  else {
    if (x.startMs < nowMs - DAY_MS) bad('in-the-past', 'The start date has passed.');
    if (x.startMs > nowMs + 90 * DAY_MS) bad('too-far', 'Start within 90 days.');
    if (x.kind in KINDS && x.endMs - x.startMs > KINDS[x.kind] * DAY_MS) bad('too-long', 'A ' + x.kind + ' exception runs at most ' + KINDS[x.kind] + ' days.');
  }
  if (x.billing !== 'unchanged') bad('billing', 'Exceptions never change prices or invoices.'); // ACC138
  if (x.type === 'limit') {
    if (inst.type !== 'school') bad('limit-school-only', 'Limit exceptions are for schools; coaching centres use their own limits screen.');
    if (!(x.limit in LIMITS)) { bad('unknown-limit', 'Choose students, staff or storage.'); return errors; }
    const cur = plans[inst.gate] ? Number(plans[inst.gate][x.limit]) : NaN; const i = PLAN_ORDER.indexOf(inst.gate);
    if (!Number.isFinite(cur)) { bad('no-plan-limit', 'This school has no plan lock, so it has no plan limit to raise.'); return errors; }
    const next = i >= 0 && i < 3 && plans[PLAN_ORDER[i + 1]] ? Number(plans[PLAN_ORDER[i + 1]][x.limit]) : Math.round(cur * 1.25);
    if (!Number.isInteger(x.value) || x.value <= cur) bad('not-a-raise', 'Give a number above the plan\'s ' + cur + '.');
    else if (x.value > next) bad('raise-too-big', 'At most ' + next + ' (the next plan\'s limit). More than that needs a plan change.'); // ACC138: no unauthorised quota raise
    return errors;
  }
  if (x.type !== 'feature') { bad('bad-type', 'Choose a feature or a limit.'); return errors; }
  if (typeof x.feature !== 'string' || /[*?]/.test(x.feature)) { bad('wildcard', 'One feature at a time; no wildcards.'); return errors; } // ACC138
  const f = C.lookup(x.feature); if (!f || f.id !== x.feature) { bad('unknown-feature', 'That feature is not in the code, so it cannot be opened.'); return errors; }
  if (!f.institutions.includes(inst.type)) bad('wrong-institution', 'This feature is not for a ' + inst.type + '.');
  if (f.protected) bad('protected', 'Protected owner-only screens cannot be opened by an exception.');
  if (inst.type === 'school' && f.model !== 'plan') bad('not-plan-controlled', 'This feature is already open on every plan, so it needs no exception.');
  if (inst.type === 'school' && f.surface === 'school-portal' && inst.gate === 'light') bad('light-family', 'AZIZ Light has no family portal; no exception opens it.');
  const roles = Array.isArray(x.roles) && x.roles.length ? x.roles : Object.keys(f.roles);
  for (const r of roles) { if (!(r in f.roles)) bad('unsupported-role', 'The code has no ' + r + ' role for this feature.'); }
  if (f.ownerOnlyActions && f.ownerOnlyActions.length && x.action && f.ownerOnlyActions.includes(x.action) && roles.some((r) => r !== 'owner')) bad('owner-only', 'That action stays with the school owner.');
  if (x.action && !f.actions.includes(x.action)) bad('unsupported-action', 'The code has no such action for this feature.');
  if (inst.type === 'school' && !errors.length) {
    const opens = (id) => { const e = C.lookup(id); const role = Object.keys(e.roles)[0]; return E.decide({ feature: id, institutionType: 'school', institutionId: inst.id, role, action: e.actions[0], plan: inst.gate, nowMs, exceptions: active }).allowed; };
    if (opens(f.id)) bad('already-open', 'This school\'s plan already includes it.');
    for (const p of f.requires || []) if (!opens(p)) bad('missing-prerequisite', 'It needs ' + (C.lookup(p) || { label: p }).label + ' first, which this school does not have.');
  }
  return errors;
}

// ---- ACC141: the state map. Mandatory screens (account, recovery, navigation) are never a switch; beta and trial need a named group ------
function validateStates(states, known) {
  const errors = []; const bad = (feature, reason, detail) => errors.push({ feature, reason, detail });
  if (!states || typeof states !== 'object' || Array.isArray(states)) { bad('', 'bad-map', 'Give the feature states as a list.'); return errors; }
  for (const [id, s] of Object.entries(states)) {
    const f = C.lookup(id); if (!f || f.id !== id) { bad(id, 'unknown-feature', 'Not a feature in the code.'); continue; }
    if (!s || !STATE_NAMES.includes(s.state)) { bad(id, 'unknown-state', 'Unknown state.'); continue; }
    if (f.mandatory && s.state !== 'active') bad(id, 'mandatory', 'Account, recovery and navigation screens always stay on.');
    if (f.protected && ['beta', 'trial'].includes(s.state)) bad(id, 'protected', 'A protected screen is not released to groups.');
    const t = s.tenants || []; if (!Array.isArray(t) || t.length > 200) bad(id, 'bad-group', 'At most 200 schools in a group.');
    else for (const x of t) if (!known.has(x)) bad(id, 'unknown-tenant', x + ' is not a school or coaching centre.');
    if (['beta', 'trial'].includes(s.state) && !t.length && !(s.stages || []).length) bad(id, 'empty-group', 'Beta and trial need at least one named school.');
    for (const st of s.stages || []) { if (!Array.isArray(st.tenants) || !st.tenants.length || st.tenants.some((x) => !known.has(x))) bad(id, 'bad-stage', 'Every rollout step needs known schools.'); }
    if (s.notice !== undefined && (typeof s.notice !== 'string' || s.notice.length > 200)) bad(id, 'bad-notice', 'The notice is up to 200 characters.');
  }
  return errors;
}
// What an existing user is told about a state (ACC145): only safe, plain words; no incident details; a return time only when known.
function userNotice(s) {
  if (!s || s.state === 'active') return '';
  const back = s.backAtMs ? ' Expected back: ' + new Date(s.backAtMs).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) + '.' : '';
  const base = { maintenance: 'This is under maintenance: you can look, but changes are paused.', disabled: 'This is switched off for now.', retired: 'This feature has been retired. Your records are kept.',
    beta: 'This is in early access for some schools.', trial: 'This is on trial for some schools.' }[s.state] || 'This is not available right now.';
  return (s.notice ? clean(s.notice, 200) : base) + back;
}

// ACC143: what an emergency block freezes in the database itself. Each blocked feature's own collections (registry "collections") go into every
// school's billing/main as accFrozen; firestore.rules canChange() already reads that record, so the rules refuse any new write to those
// collections (any role, any screen, old or new, or a direct database call) at no extra read. Reading is never stopped. Schools without a
// billing record are not frozen (they are counted), and a nightly run puts the list back if a billing record was rewritten.
const REG = require('./acc-registry.json');
function frozenCollections(states) {
  const out = new Set();
  for (const [id, st] of Object.entries(states || {})) {
    if (!st || st.security !== true || !['maintenance', 'disabled'].includes(st.state)) continue;
    const f = REG.features.find((x) => x.id === id); for (const c of (f && f.institutions.includes('school') && f.collections) || []) out.add(c);
  }
  return [...out].sort();
}
async function syncFrozen(db, Timestamp, states) {
  const want = frozenCollections(states); const schools = await db.collection('schools').select().limit(450).get(); let set = 0; let noBilling = 0; let same = 0;
  for (const d of schools.docs) {
    const ref = db.doc('schools/' + d.id + '/billing/main'); const b = await ref.get();
    if (!b.exists) { noBilling += 1; continue; }
    const cur = Array.isArray(b.data().accFrozen) ? b.data().accFrozen : [];
    if (JSON.stringify(cur) === JSON.stringify(want)) { same += 1; continue; }
    await ref.set({ accFrozen: want, accFrozenAt: Timestamp.now() }, { merge: true }); set += 1; // merge: nothing else on the record changes
  }
  return { collections: want, schoolsChanged: set, schoolsAlready: same, schoolsWithoutBilling: noBilling };
}

function makeAccLifecycle({ db, HttpsError, Timestamp, whoOf, requireRecentSignIn, requireSensitive, policyInForce }) {
  const fail = (code, m) => new HttpsError(code, m);
  const headRef = db.doc('platformConfig/accStates'); const histRef = (n) => db.doc('platformAccStateHistory/r' + String(n).padStart(6, '0'));
  const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const auditSet = (tx, who, action, target, detail) => tx.set(db.doc('platformAudit/' + newId('L-')), { actor: who.uid, actorEmail: who.email, action, schoolId: SCHOOL_ID.test(target) && !TENANT_ID.test(target) ? target : '', tenantId: TENANT_ID.test(target) ? target : '',
    reason: '', detail: JSON.stringify(detail).slice(0, 1500), at: Timestamp.now() });
  // ACC145: one notice per event, created once (a repeated event finds it there and adds nothing, so no spam and no longer grant).
  // ...and, for a school, the same words go to its owner's in-app inbox (schools/<id>/platformInbox: the existing channel; no email, no text message).
  // The inbox message has the event's own id, so a repeated event writes the same message again instead of a second one.
  const inboxOk = (id) => typeof id === 'string' && SCHOOL_ID.test(id) && !TENANT_ID.test(id);
  const inbox = (id, eventId, kind, title, text) => db.doc('schools/' + id + '/platformInbox/acc-' + eventId);
  const noticeCreate = (tx, eventId, body) => { const toSchool = body.audience === 'owner' && inboxOk(body.institutionId);
    tx.create(db.doc('platformAccNotices/' + eventId), { ...body, delivery: toSchool ? 'in-app' : body.audience === 'staff' ? 'alerts' : 'recorded', at: Timestamp.now() });
    if (toSchool) tx.set(inbox(body.institutionId, eventId), { kind: 'targeted', title: 'A change to your plan features', body: String(body.text).slice(0, 500), at: Timestamp.now(), source: 'access-control' }); };
  async function plansRead() { const out = {}; for (const p of PLAN_ORDER) { const d = await db.doc('plans/' + p).get(); if (d.exists) out[p] = d.data(); } return out; }
  async function activeFor(id, nowMs) {
    const q = await db.collection('platformAccExceptions').where('institutionId', '==', id).limit(100).get();
    return q.docs.map((d) => d.data()).filter((x) => statusAt(x, nowMs) === 'active' && x.type === 'feature').map(forEvaluator);
  }
  const row = (x, nowMs) => ({ id: x.id, institutionId: x.institutionId, institutionName: x.institutionName, institutionType: x.institutionType, planAtRequest: x.planAtRequest, type: x.type, feature: x.feature || '', label: x.feature ? (C.lookup(x.feature) || { label: x.feature }).label : LIMITS[x.limit] || '',
    limit: x.limit || '', value: x.value == null ? null : x.value, roles: x.roles || [], kind: x.kind, startMs: x.startMs, endMs: x.endMs, status: statusAt(x, nowMs), purpose: x.purpose || '', requestedByName: x.requestedByName || '', requestedBy: x.requestedBy || '',
    decidedByName: x.decidedByName || '', revokedAtMs: x.revokedAtMs || 0, copiedFrom: x.copiedFrom || '', diff: x.diff || null, billing: 'unchanged', enforcement: 'recorded-only' });

  // ACC136: one institution, fetched by its verified ID only. Names are matched to give IDs, never records. Counts, not people.
  async function detail(id, nowMs) {
    const inst = await institutionOf(db, id); if (!inst) throw fail('not-found', 'No school or coaching centre has that ID.');
    const pol = await policyInForce(); const policy = C.parseContract(C.contract({ revision: pol.revision, effectiveAt: null, from: { features: pol.features || {} } }));
    const active = await activeFor(id, nowMs); const ex = await db.collection('platformAccExceptions').where('institutionId', '==', id).limit(100).get();
    const out = { ...inst, contractRevision: pol.revision || 0, exceptions: ex.docs.map((d) => row(d.data(), nowMs)).sort((a, b) => b.startMs - a.startMs), enforcement: 'recorded-only' };
    if (inst.type === 'school') {
      const roles = ['owner', 'principal', 'teacher', 'student', 'parent']; const open = {}; const openWith = {};
      for (const r of roles) { open[r] = 0; openWith[r] = 0; }
      for (const e of C.catalogue().entries.filter((x) => x.institutions.includes('school'))) for (const r of Object.keys(e.roles)) {
        if (!roles.includes(r)) continue; const q = { feature: e.id, institutionType: 'school', institutionId: id, role: r, action: e.actions[0], plan: inst.gate, nowMs, policy };
        if (E.decide(q).allowed) open[r] += 1; if (E.decide({ ...q, exceptions: active }).allowed) openWith[r] += 1;
      }
      const plans = await plansRead(); const p = plans[inst.gate] || null;
      const [students, members, pp, fp, rp] = await Promise.all([db.collection('schools/' + id + '/students').count().get().then((s) => s.data().count).catch(() => null),
        db.collection('schools/' + id + '/members').where('active', '==', true).count().get().then((s) => s.data().count).catch(() => null),
        db.doc('schools/' + id + '/settings/principalPolicy').get(), db.doc('schools/' + id + '/settings/familyPolicy').get(), db.doc('schools/' + id + '/settings/rolePermissions').get()]);
      const offCount = (d, path) => { if (!d.exists) return null; const m = path(d.data()) || {}; return Object.values(m).filter((v) => v === false).length; };
      Object.assign(out, { open, openWithExceptions: openWith,
        usage: { students, activeMembers: members }, limits: p ? { studentLimit: p.studentLimit ?? null, staffLimit: p.staffLimit ?? null, storageMb: p.storageMb ?? null } : null,
        // The owner's own choices are shown apart and only as counts (ACC136: no school-level setting is shown as a global right).
        ownerPolicy: { principalSaved: pp.exists, principalOff: offCount(pp, (x) => x.levels), familySaved: fp.exists, rolePermissionsSaved: rp.exists } });
    } else Object.assign(out, { usage: inst.usage, limits: inst.limits, note: 'Coaching and tuition accounts use their own feature switches (Coaching centres screen); exceptions here are recorded for the 7 coaching teacher menus.' });
    return out;
  }
  async function search(q) {
    const s = clean(q, 60); if (s.length < 2) return [];
    if (SCHOOL_ID.test(s) || TENANT_ID.test(s)) { const i = await institutionOf(db, s); if (i) return [{ id: i.id, name: i.name, type: i.type }]; if (TENANT_ID.test(s)) return []; } // an exact ID first, else a name
    const out = []; // names that start with what was typed (as typed, and with a capital first letter): IDs and names only
    for (const v of [...new Set([s, s.charAt(0).toUpperCase() + s.slice(1)])]) {
      const [a, b] = await Promise.all([db.collection('schools').where('name', '>=', v).where('name', '<=', v + '\uf8ff').limit(10).get(), db.collection('institutions').where('name', '>=', v).where('name', '<=', v + '\uf8ff').limit(10).get()]);
      for (const d of a.docs) out.push({ id: d.id, name: String(d.data().name || ''), type: 'school' }); for (const d of b.docs) out.push({ id: d.id, name: String(d.data().name || ''), type: String(d.data().type || '') });
    }
    return [...new Map(out.map((x) => [x.id, x])).values()].slice(0, 10);
  }
  function readException(d, nowMs) {
    const days = Number(d.days); const startMs = typeof d.startDate === 'string' && DATE.test(d.startDate) ? Math.max(istMidnight(d.startDate), Math.min(nowMs, istMidnight(d.startDate) + DAY_MS)) : NaN;
    const x = { institutionId: clean(d.institutionId, 40), type: d.type === 'limit' ? 'limit' : d.type === 'feature' ? 'feature' : '', kind: clean(d.kind, 20), startMs: startMs, endMs: Number.isInteger(days) && days >= 1 ? startMs + days * DAY_MS : NaN, billing: 'unchanged' };
    if (x.type === 'feature') { x.feature = typeof d.feature === 'string' ? d.feature.slice(0, 80) : ''; x.roles = Array.isArray(d.roles) ? d.roles.filter((r) => typeof r === 'string').slice(0, 8) : []; if (d.featureAction) x.action = clean(d.featureAction, 20); }
    if (x.type === 'limit') { x.limit = clean(d.limit, 20); x.value = d.value; }
    return x;
  }
  // The before / after of one exception (ACC138): what each role of this feature can open now, and with it.
  function diffOf(x, inst, nowMs, active) {
    if (x.type === 'limit') return { limit: x.limit, after: x.value };
    const f = C.lookup(x.feature); const roles = x.roles && x.roles.length ? x.roles : Object.keys(f.roles); const ex = { ...forEvaluator(x), status: 'approved' };
    return Object.fromEntries(roles.map((r) => { const q = { feature: f.id, institutionType: inst.type, institutionId: inst.id, role: r, action: f.actions[0], plan: inst.gate, nowMs: Math.max(nowMs, x.startMs) };
      return [r, { before: E.decide({ ...q, exceptions: active }).allowed, after: E.decide({ ...q, exceptions: [...active, ex] }).allowed, needsOwnerSwitch: r !== 'owner' }]; }));
  }
  async function decideException(request, who, d, decision) { // approve or reject: founder only, recent sign-in, checked again against today's state
    if (!who.admin) throw fail('permission-denied', 'Only the founder approves or rejects exceptions.');
    requireRecentSignIn(request); await requireSensitive(request, who);
    const id = clean(d.id, 40); const ref = db.doc('platformAccExceptions/' + id); const nowMs = Date.now();
    const cur = await ref.get(); if (!cur.exists) throw fail('not-found', 'Unknown exception.'); const x0 = cur.data();
    if (decision === 'approved') { const inst = await institutionOf(db, x0.institutionId); const errs = validateException({ ...x0, startMs: Math.max(x0.startMs, nowMs - 1) }, inst, await plansRead(), nowMs, await activeFor(x0.institutionId, nowMs));
      if (errs.length) throw fail('failed-precondition', 'It can no longer be approved: ' + errs.map((e) => e.detail).join(' ')); }
    await db.runTransaction(async (tx) => {
      const s = await tx.get(ref); if (!s.exists || s.data().status !== 'requested') throw fail('failed-precondition', 'Only a waiting request can be approved or rejected.');
      tx.update(ref, { status: decision, decidedBy: who.uid, decidedByName: 'Founder', decidedAtMs: nowMs, updatedAt: Timestamp.now() });
      tx.create(db.doc('platformAccExceptionEvents/' + id + '-' + decision), { exceptionId: id, event: decision, by: who.uid, atMs: nowMs, at: Timestamp.now() });
      auditSet(tx, who, 'acc-exception-' + decision, x0.institutionId, { id, feature: x0.feature || x0.limit, startMs: x0.startMs, endMs: x0.endMs });
      if (decision === 'approved') noticeCreate(tx, 'exc-' + id + '-approved', { audience: 'owner', institutionId: x0.institutionId, text: 'A ' + x0.kind + ' of ' + (x0.feature ? C.lookup(x0.feature).label : LIMITS[x0.limit]) + ' has been approved for your school.' });
    });
  }

  // ---- ACC141-ACC144: the state map, published as numbered versions ---------------------------------------------------------------------
  async function statesHead() { const h = await headRef.get(); return h.exists ? h.data() : { latestRevision: 0 }; }
  async function statesAt(n) { if (!n) return { revision: 0, states: {} }; const d = await histRef(n).get(); return d.exists ? d.data() : { revision: n, states: {} }; }
  async function knownTenants(ids) { const set = new Set(); for (const id of [...new Set(ids)].slice(0, 400)) if (await institutionOf(db, id)) set.add(id); return set; }
  const cleanStates = (m) => Object.fromEntries(Object.entries(m || {}).filter(([, s]) => s && s.state && s.state !== 'active' || (s && s.stages && s.stages.length)).map(([id, s]) => [id, {
    state: s.state, tenants: Array.isArray(s.tenants) ? [...new Set(s.tenants.map(String))] : [], stages: Array.isArray(s.stages) ? s.stages.map((st) => ({ tenants: [...new Set((st.tenants || []).map(String))], status: st.status === 'done' ? 'done' : 'waiting' })) : [],
    halted: s.halted === true, security: s.security === true, notice: clean(s.notice, 200), backAtMs: Number.isFinite(s.backAtMs) ? s.backAtMs : 0, reason: clean(s.reason, 300) }]));
  async function publishStates(request, who, build, action, noticeText, extra = {}) {
    if (!who.admin && !(extra.opsOk && require('./staff-access').can(who, 'states.halt'))) throw fail('permission-denied', 'Only the founder changes feature states.');
    requireRecentSignIn(request); await requireSensitive(request, who);
    const cur = await statesHead(); const latest = await statesAt(cur.latestRevision || 0); const next = cleanStates(build(JSON.parse(JSON.stringify(latest.states || {}))));
    const tenants = Object.values(next).flatMap((s) => [...s.tenants, ...s.stages.flatMap((st) => st.tenants)]); const errs = validateStates(next, await knownTenants(tenants));
    if (errs.length) throw fail('failed-precondition', 'Not published: ' + errs.slice(0, 3).map((e) => (C.lookup(e.feature) || { label: e.feature }).label + ': ' + e.detail).join('; '));
    if (JSON.stringify(next) === JSON.stringify(cleanStates(latest.states))) throw fail('failed-precondition', 'Nothing changed, so there is nothing to publish.');
    const nowMs = Date.now(); let n;
    await db.runTransaction(async (tx) => {
      const h = await tx.get(headRef); const latestN = h.exists ? h.data().latestRevision || 0 : 0;
      if (latestN !== (cur.latestRevision || 0)) throw fail('aborted', 'The states changed a moment ago. Reload and try again.');
      n = latestN + 1;
      tx.create(histRef(n), { revision: n, states: next, publishedAtMs: nowMs, by: who.uid, byName: who.admin ? 'Founder' : 'Staff', action, reason: clean((request.data || {}).reason, 300), rollbackOf: extra.rollbackOf == null ? null : extra.rollbackOf, enforcement: 'recorded-only', at: Timestamp.now() });
      tx.set(headRef, { latestRevision: n, updatedAt: Timestamp.now() });
      auditSet(tx, who, 'acc-state-' + action, '', { revision: n, features: Object.keys(next).length });
      if (noticeText) noticeCreate(tx, 'state-r' + n, { audience: 'staff', text: noticeText });
      if (action === 'block') tx.set(db.doc('platformAlerts/acc-block-r' + n), { kind: 'acc-block', schoolId: 'platform', detail: noticeText.slice(0, 300), open: true, count: 1, at: Timestamp.now() });
    });
    // ACC143: the database follows every published state map at once (block, unblock, set, rollback): frozen collections in each school.
    const fz = await syncFrozen(db, Timestamp, next); await db.doc('platformAccStateHistory/r' + String(n).padStart(6, '0') + '/sync/frozen').set({ ...fz, at: Timestamp.now() });
    // ACC145: an emergency block or its end is told to every school's owner in the in-app inbox, in plain words (the notice the users see).
    if (action === 'block' || action === 'unblock') {
      const id = String((request.data || {}).feature || ''); const f = C.lookup(id); const s1 = next[id];
      const text = action === 'block' ? f.label + ': ' + userNotice(s1) : f.label + ' is available again.';
      const schools = await db.collection('schools').select().limit(450).get(); let b = db.batch(); let k = 0;
      for (const d of schools.docs) { b.set(inbox(d.id, 'state-r' + n), { kind: 'maintenance', title: action === 'block' ? 'Paused for now' : 'Available again', body: text.slice(0, 500), at: Timestamp.now(), source: 'access-control' }); if (++k % 400 === 0) { await b.commit(); b = db.batch(); } }
      if (k % 400) await b.commit();
      await db.doc('platformAccNotices/state-r' + n).set({ delivery: 'in-app', schools: k }, { merge: true });
    }
    return n;
  }
  async function statesView() {
    const h = await statesHead(); const latest = await statesAt(h.latestRevision || 0); const hist = await db.collection('platformAccStateHistory').orderBy('revision', 'desc').limit(20).get();
    const states = latest.states || {}; const names = {}; for (const id of Object.values(states).flatMap((s) => [...s.tenants, ...s.stages.flatMap((st) => st.tenants)])) if (!names[id]) { const i = await institutionOf(db, id); names[id] = i ? i.name : id; }
    const fzDoc = h.latestRevision ? await db.doc('platformAccStateHistory/r' + String(h.latestRevision).padStart(6, '0') + '/sync/frozen').get() : null;
    const collectionsOf = Object.fromEntries(REG.features.filter((f) => f.institutions.includes('school')).map((f) => [f.id, f.collections || []]));
    return { latestRevision: h.latestRevision || 0, states, names, notices: Object.fromEntries(Object.entries(states).map(([id, s]) => [id, userNotice(s)])), enforcement: 'recorded-only',
      frozen: fzDoc && fzDoc.exists ? fzDoc.data() : { collections: frozenCollections(states), schoolsChanged: 0, schoolsAlready: 0, schoolsWithoutBilling: 0 }, collectionsOf,
      history: hist.docs.map((d) => { const x = d.data(); return { revision: x.revision, publishedAtMs: x.publishedAtMs, action: x.action, by: x.byName || '', reason: x.reason || '', rollbackOf: x.rollbackOf ?? null, count: Object.keys(x.states || {}).length }; }) };
  }

  return {
    statusAt, validateException, validateStates, userNotice, institutionOf,
    async handle(request) {
      const who = await whoOf(request); const d = request.data || {}; const a = String(d.action || 'exceptions');
      const SA = require('./staff-access'); const canRead = SA.can(who, 'exceptions.view') || SA.can(who, 'states.view'); const canRequest = SA.can(who, 'exceptions.request'); const canRevoke = SA.can(who, 'exceptions.revoke'); // SA-M04 operations
      if (!canRead) throw fail('permission-denied', 'Only the founder or AZIZ staff with operations, support or audit permission can open this.');
      if (JSON.stringify(d).length > 30000) throw fail('invalid-argument', 'That is too large.');
      const you = { founder: who.admin === true, canRequest, canRevoke }; const nowMs = Date.now();
      if ((a === 'search' || a === 'institution') && !SA.can(who, 'tenants.view')) throw fail('permission-denied', 'You need permission to see schools.');
      if (a === 'search') return { results: await search(d.q), you };
      if (a === 'institution') return { institution: await detail(clean(d.id, 40), nowMs), you };
      if (a === 'exceptions') { // ACC140: scoped list with filters; counts are the server's own
        let q = db.collection('platformAccExceptions'); const iid = clean(d.institutionId, 40); if (iid) q = q.where('institutionId', '==', iid);
        const all = (await q.limit(300).get()).docs.map((x) => row(x.data(), nowMs));
        const f = (x) => (!d.status || x.status === d.status) && (!d.feature || x.feature === d.feature) && (!d.plan || x.planAtRequest === d.plan) && (!d.actor || x.requestedBy === d.actor || x.requestedByName === d.actor);
        const counts = {}; for (const x of all) counts[x.status] = (counts[x.status] || 0) + 1;
        // ACC145: an expired exception gets its one notice the first time anyone looks after it ends (create fails quietly if it is there already).
        for (const x of all.filter((y) => y.status === 'expired').slice(0, 20)) {
          const made = await db.doc('platformAccNotices/exc-' + x.id + '-expired').create({ audience: 'owner', institutionId: x.institutionId, text: 'The ' + x.kind + ' of ' + x.label + ' has ended.', delivery: inboxOk(x.institutionId) ? 'in-app' : 'recorded', at: Timestamp.now() }).then(() => true).catch(() => false);
          if (made && inboxOk(x.institutionId)) await inbox(x.institutionId, 'exc-' + x.id + '-expired').set({ kind: 'targeted', title: 'A change to your plan features', body: 'The ' + x.kind + ' of ' + x.label + ' has ended.', at: Timestamp.now(), source: 'access-control' });
        }
        return { items: all.filter(f).sort((x, y) => y.startMs - x.startMs).slice(0, 200), counts, total: all.length, you, enforcement: 'recorded-only' };
      }
      if (a === 'check' || a === 'request' || a === 'copy') { // ACC137 / ACC138 / ACC140 copy
        if (a !== 'check' && !canRequest) throw fail('permission-denied', 'Only the founder or operations staff can ask for an exception.');
        let src = d;
        if (a === 'copy') { const o = await db.doc('platformAccExceptions/' + clean(d.id, 40)).get(); if (!o.exists) throw fail('not-found', 'Unknown exception.'); const x = o.data();
          src = { institutionId: d.institutionId || x.institutionId, type: x.type, feature: x.feature, roles: x.roles, limit: x.limit, value: x.value, kind: x.kind, startDate: d.startDate, days: Math.round((x.endMs - x.startMs) / DAY_MS), purpose: d.purpose !== undefined ? d.purpose : x.purpose }; }
        const x = readException(src, nowMs); const inst = await institutionOf(db, x.institutionId); const active = inst ? await activeFor(inst.id, nowMs) : [];
        const errors = validateException(x, inst, await plansRead(), nowMs, active);
        const purpose = clean(src.purpose, 300); if (!who.admin && a !== 'check' && purpose.length < 5) errors.push({ reason: 'purpose', detail: 'Staff must give the purpose (a few words).' }); // founder: optional
        const diff = !errors.length ? diffOf(x, inst, nowMs, active) : null;
        if (a === 'check' || errors.length) return { ok: !errors.length, errors, diff, institution: inst ? { id: inst.id, name: inst.name, type: inst.type, plan: inst.plan } : null, you };
        const id = newId('X-');
        await db.runTransaction(async (tx) => {
          tx.create(db.doc('platformAccExceptions/' + id), { id, ...x, institutionName: inst.name, institutionType: inst.type, planAtRequest: inst.gate || inst.plan, purpose, diff, status: 'requested', requestedBy: who.uid, requestedByName: who.admin ? 'Founder' : 'Staff',
            copiedFrom: a === 'copy' ? clean(d.id, 40) : '', enforcement: 'recorded-only', createdAt: Timestamp.now() });
          tx.create(db.doc('platformAccExceptionEvents/' + id + '-requested'), { exceptionId: id, event: a === 'copy' ? 'copied' : 'requested', by: who.uid, atMs: nowMs, at: Timestamp.now() });
          auditSet(tx, who, 'acc-exception-requested', inst.id, { id, feature: x.feature || x.limit, kind: x.kind, startMs: x.startMs, endMs: x.endMs, copiedFrom: a === 'copy' ? clean(d.id, 40) : '' }); // state and audit together (ACC138)
        });
        if (who.admin && d.approveNow === true) await decideException(request, who, { id }, 'approved'); // the founder's own request, approved in the same step
        return { ok: true, id, item: row((await db.doc('platformAccExceptions/' + id).get()).data(), Date.now()), you };
      }
      if (a === 'approve' || a === 'reject') { await decideException(request, who, d, a === 'approve' ? 'approved' : 'rejected'); return { ok: true, item: row((await db.doc('platformAccExceptions/' + clean(d.id, 40)).get()).data(), Date.now()), you }; }
      if (a === 'revoke') { // ACC139: works at once for every later check; history and records are kept. Reducing access, so operations staff may do it too.
        if (!canRevoke) throw fail('permission-denied', 'Only the founder or staff allowed to revoke exceptions can do this.');
        const id = clean(d.id, 40); const ref = db.doc('platformAccExceptions/' + id); let x0;
        await db.runTransaction(async (tx) => {
          const s = await tx.get(ref); if (!s.exists) throw fail('not-found', 'Unknown exception.'); x0 = s.data(); const st = statusAt(x0, nowMs);
          if (!['active', 'scheduled', 'requested'].includes(st)) throw fail('failed-precondition', 'Only a waiting, scheduled or active exception can be revoked.');
          tx.update(ref, { status: 'revoked', revokedBy: who.uid, revokedAtMs: nowMs, updatedAt: Timestamp.now() });
          tx.create(db.doc('platformAccExceptionEvents/' + id + '-revoked'), { exceptionId: id, event: 'revoked', by: who.uid, atMs: nowMs, at: Timestamp.now() });
          auditSet(tx, who, 'acc-exception-revoked', x0.institutionId, { id, was: st });
          if (st === 'active') noticeCreate(tx, 'exc-' + id + '-revoked', { audience: 'owner', institutionId: x0.institutionId, text: 'The ' + x0.kind + ' of ' + (x0.feature ? C.lookup(x0.feature).label : LIMITS[x0.limit]) + ' has ended early.' });
        });
        return { ok: true, item: row((await ref.get()).data(), Date.now()), you };
      }
      if (a === 'states') return { ...(await statesView()), you };
      if (a === 'state-set') { // ACC141 / ACC142: one feature's state, beta or trial group and rollout steps
        const id = String(d.feature || ''); if (!C.lookup(id)) throw fail('invalid-argument', 'Unknown feature.');
        const n = await publishStates(request, who, (m) => { const keep = m[id] || {}; m[id] = { state: d.state, tenants: d.tenants, stages: d.stages, notice: d.notice, backAtMs: d.backAtMs, reason: d.reason, security: keep.security === true && ['maintenance', 'disabled'].includes(d.state) }; return m; }, 'set', (C.lookup(id).label + ' set to ' + d.state).slice(0, 200));
        return { ok: true, revision: n, ...(await statesView()), you };
      }
      if (a === 'block' || a === 'unblock') { // ACC143: emergency block of one feature (writes only, or everything), founder only
        const id = String(d.feature || ''); const f = C.lookup(id); if (!f) throw fail('invalid-argument', 'Unknown feature.');
        if (a === 'block' && f.mandatory) throw fail('failed-precondition', 'Account, recovery and navigation screens cannot be blocked.');
        const mode = d.mode === 'all' ? 'disabled' : 'maintenance';
        const n = await publishStates(request, who, (m) => { if (a === 'block') m[id] = { ...(m[id] || {}), state: mode, security: true, notice: d.notice, backAtMs: d.backAtMs, reason: d.reason }; else delete m[id]; return m; }, a,
          (a === 'block' ? 'Emergency block: ' + f.label + (mode === 'maintenance' ? ' (changes paused, reading allowed)' : ' (switched off)') : 'Block lifted: ' + f.label));
        return { ok: true, revision: n, ...(await statesView()), you };
      }
      if (a === 'rollout-advance' || a === 'rollout-halt') { // ACC144: the next step joins only if the rollout was not stopped
        const id = String(d.feature || ''); if (!C.lookup(id)) throw fail('invalid-argument', 'Unknown feature.');
        const n = await publishStates(request, who, (m) => { const s = m[id]; if (!s || !s.stages || !s.stages.length) throw fail('failed-precondition', 'This feature has no rollout steps.');
          if (a === 'rollout-halt') { s.halted = true; return m; }
          if (s.halted) throw fail('failed-precondition', 'The rollout was stopped. Fix the problem and set the feature again to restart it.');
          const st = s.stages.find((x) => x.status !== 'done'); if (!st) throw fail('failed-precondition', 'Every step is already done.');
          st.status = 'done'; s.tenants = [...new Set([...(s.tenants || []), ...st.tenants])]; return m; }, a === 'rollout-halt' ? 'halt' : 'advance', (C.lookup(id).label + (a === 'rollout-halt' ? ': rollout stopped' : ': next rollout step')).slice(0, 200), { opsOk: a === 'rollout-halt' }); // stopping only reduces, so operations staff may
        return { ok: true, revision: n, ...(await statesView()), you };
      }
      if (a === 'states-rollback') { // ACC144: an earlier map again, as a new version; emergency blocks in force now are kept
        const to = Number(d.toRevision); const h = await statesHead(); if (!Number.isInteger(to) || to < 0 || to >= (h.latestRevision || 0)) throw fail('invalid-argument', 'Choose a version to go back to.');
        const old = (await statesAt(to)).states || {};
        const n = await publishStates(request, who, (m) => { const out = JSON.parse(JSON.stringify(old)); for (const [id, s] of Object.entries(m)) if (s.security) out[id] = s; return out; }, 'rollback', 'Feature states back to version ' + to + ' (emergency blocks kept)', { rollbackOf: to });
        return { ok: true, revision: n, ...(await statesView()), you };
      }
      throw fail('invalid-argument', 'Unknown action.');
    },
  };
}

module.exports = { KINDS, LIMITS, statusAt, validateStates, userNotice, frozenCollections, syncFrozen, makeAccLifecycle };
