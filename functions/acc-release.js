'use strict';
// Access Control PDF 05, SA-M05 (Phases SA-09 and SA-10, ACC156-ACC165): one resolved answer for every screen and app, the switch that decides
// whether the published policy is only RECORDED or also USED, the migration dry-run, and the release checklist.
//
// Enforcement mode, platformConfig/accEnforcement { mode }:
//   off     (default) every screen and app gets what the live checks give today: the registry, no published changes, no exceptions, no states.
//   shadow  the same as off for every user, but each answer is also worked out with the published policy, exceptions and states, and the
//           differences are counted (platformAccShadow/{day}), so the owner sees what switching on WOULD change before anything changes.
//   on      the published policy, approved exceptions and feature states are used. This build cannot set "on": it is set only with the owner's
//           approval at release (ACC164). The resolver honours it so the emulator tests can prove it, and so the release is one switch.
// Whatever the mode, the database rules and server functions still check every request (ACC159): this answer only tells screens what to show,
// so an old or tampered client can never widen access with it. A policy version that changes on every relevant change lets clients refresh.
const crypto = require('crypto');
const C = require('./acc-catalogue');
const E = require('./acc-evaluator');
const AP = require('./acc-policy');
const pg = require('./plan-gate');

const MODES = ['off', 'shadow', 'on'];
const MIN_CLIENT = { web: 1, android: 1 }; // ACC159: clients older than this are told to update and retry
const SCHOOL_ID = /^[a-z][a-z0-9-]{2,29}$/; const TENANT_ID = /^ins-[0-9a-f]{20}$/;
const READS = new Set(['view', 'print', 'export']);
const hash = (v) => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

// One school as acc-policy.js schoolsRead reads it (billing, plan gate, the owner's saved switches), for a single school only.
async function schoolRead(db, id) {
  const s = await db.doc('schools/' + id).get(); if (!s.exists) return null;
  const get = (p) => db.doc('schools/' + id + '/' + p).get().then((x) => (x.exists ? x.data() : null)).catch(() => null);
  const [bill, price, pp, pa, fp, rp] = await Promise.all([get('billing/main'), get('billing/price'), get('settings/principalPolicy'), get('settings/principalAccess'), get('settings/familyPolicy'), get('settings/rolePermissions')]);
  let basedOn = ''; const plan = bill ? String(bill.plan || '') : '';
  if (plan && !pg.RANK.includes(plan.toLowerCase()) && bill.status !== 'trial' && bill.status !== 'pending') { const pd = await db.doc('plans/' + plan).get().catch(() => null); basedOn = String((pd && pd.exists && pd.data().basedOn) || (price && price.basedOn) || ''); }
  return { id, name: String(s.data().name || id), plan, status: bill ? String(bill.status || '') : '', gate: pg.gateOf(bill, basedOn), pp: pp || {}, pa, fp: fp || {}, rp: rp || {} };
}
// The owner's switch for this role (and, for a teacher, this person), as acc-policy.js reads it; undefined = today's default.
function levelOf(s, role, key, uid) {
  if (role === 'teacher') { const person = ((s.rp.byTeacher || {})[uid] || {})[key]; if (person !== undefined) return person; }
  return AP.levelFor(s, role, key);
}
const SURFACE_ROLES = { 'school-owner': ['owner', 'principal'], 'school-teacher': ['teacher'], 'school-portal': ['student', 'parent'], 'coaching-teacher': ['teacher'] };

// ---- ACC157 / ACC159: the resolved answer for one person in one institution ---------------------------------------------------------------
// ctx: { type, institutionId, role, uid, gate, school } ; inputs: { policy, exceptions, global } (only used when "candidate")
function resolve(ctx, inputs) {
  const out = {};
  for (const e of C.catalogue().entries) {
    if (!e.institutions.includes(ctx.type) || !(SURFACE_ROLES[e.surface] || []).includes(ctx.role) || !(ctx.role in e.roles)) continue;
    const lv = ctx.role === 'owner' || ctx.type !== 'school' ? undefined : levelOf(ctx.school, ctx.role, e.key, ctx.uid);
    const acts = e.actions.filter((a) => E.decide({ feature: e.id, institutionType: ctx.type, institutionId: ctx.institutionId, role: ctx.role, action: a, plan: ctx.gate, level: lv, nowMs: ctx.nowMs,
      policy: inputs.policy, exceptions: inputs.exceptions, global: inputs.global }).allowed);
    if (acts.length) out[e.id] = acts.some((a) => !READS.has(a)) ? acts : acts.filter((a) => READS.has(a));
  }
  return out;
}
function diffOf(a, b) { // features or actions that differ between two answers
  const ids = [...new Set([...Object.keys(a), ...Object.keys(b)])]; const gains = []; const losses = [];
  for (const id of ids) { const x = new Set(a[id] || []); const y = new Set(b[id] || []); for (const v of y) if (!x.has(v)) gains.push(id + ':' + v); for (const v of x) if (!y.has(v)) losses.push(id + ':' + v); }
  return { gains, losses };
}

const blocksOf = (states) => Object.fromEntries(Object.entries(states || {}).filter(([, s]) => s && s.security === true && ['maintenance', 'disabled'].includes(s.state)));
const lc = () => require('./acc-lifecycle');

function makeAccRelease({ db, HttpsError, Timestamp, FieldValue, whoOf, requireRecentSignIn, requireSensitive, policyInForce, lifecycle, rolePermsFor }) {
  const fail = (code, m) => new HttpsError(code, m);
  const modeRef = db.doc('platformConfig/accEnforcement');
  async function modeNow() { const m = await modeRef.get(); const v = m.exists ? m.data().mode : 'off'; return MODES.includes(v) ? v : 'off'; } // unknown = off
  async function statesNow() { const h = await db.doc('platformConfig/accStates').get(); const n = h.exists ? h.data().latestRevision || 0 : 0; if (!n) return { revision: 0, states: {} }; const r = await db.doc('platformAccStateHistory/r' + String(n).padStart(6, '0')).get(); return { revision: n, states: r.exists ? r.data().states || {} : {} }; }
  async function exceptionsFor(id, nowMs) { const q = await db.collection('platformAccExceptions').where('institutionId', '==', id).limit(100).get();
    return q.docs.map((d) => d.data()).filter((x) => x.type === 'feature').map((x) => ({ feature: x.feature, institutionId: x.institutionId, status: x.status, roles: x.roles, startMs: x.startMs, endMs: x.endMs, live: lifecycle.statusAt(x, nowMs) })); }

  // Membership: a school member record, or an AZIZ One membership for a coaching or tuition account. Nothing the caller sends decides it.
  async function contextOf(uid, institutionId, nowMs) {
    if (TENANT_ID.test(institutionId)) {
      const [m, inst] = await Promise.all([db.doc('memberships/' + uid + '_' + institutionId).get(), db.doc('institutions/' + institutionId).get()]);
      if (!m.exists || m.data().status !== 'active' || !inst.exists) throw fail('permission-denied', 'You are not an active member of this account.');
      const type = String(inst.data().type || ''); return { type: type === 'coaching' ? 'coaching' : type, institutionId, role: String(m.data().role || ''), uid, gate: '', nowMs };
    }
    if (!SCHOOL_ID.test(institutionId)) throw fail('invalid-argument', 'Unknown school.');
    const m = await db.doc('schools/' + institutionId + '/members/' + uid).get();
    if (!m.exists || m.data().active !== true) throw fail('permission-denied', 'You are not an active member of this school.');
    const school = await schoolRead(db, institutionId); if (!school) throw fail('not-found', 'Unknown school.');
    const role = String(m.data().role || ''); const r = { owner: 'owner', principal: 'principal', teacher: 'teacher', student: 'student', parent: 'parent', accountant: 'accountant', admission: 'admission' }[role];
    if (!r) throw fail('permission-denied', 'This role has no screens here.');
    return { type: 'school', institutionId, role: r, uid, gate: school.gate, school, nowMs };
  }
  async function effective(uid, institutionId, client, knownVersion, ping) {
    const nowMs = Date.now(); const app = client && client.app === 'android' ? 'android' : 'web'; const cv = Number(client && client.version);
    if (Number.isFinite(cv) && cv < MIN_CLIENT[app]) return { updateRequired: true, minVersion: MIN_CLIENT[app], retryAfterMs: 0 }; // ACC159: unsupported clients update and retry
    // ACC143: emergency blocks (security) apply in EVERY mode: they only take away. Everything else waits for enforcement.
    const [mode0, st0] = await Promise.all([modeNow(), statesNow()]); const sec = blocksOf(st0.states);
    if (ping && mode0 === 'off' && !Object.keys(sec).length) return { mode: 'off', blocks: [], checkedAtMs: nowMs }; // a background check while off: two reads
    const mode = mode0; const ctx = await contextOf(uid, institutionId, nowMs);
    const live = { policy: undefined, exceptions: [], global: sec }; // what the live checks use today, plus emergency blocks
    let candidate = null; let pol = null; let st = st0; let ex = [];
    if (mode !== 'off') {
      [pol, ex] = await Promise.all([policyInForce(), exceptionsFor(institutionId, nowMs)]);
      const policy = C.parseContract(C.contract({ revision: pol.revision, effectiveAt: null, from: { features: pol.features || {} } }));
      candidate = { policy, exceptions: ex, global: st.states };
    }
    const enforced = resolve(ctx, mode === 'on' ? candidate : live);
    // ACC159: the version changes with anything that can change the answer: registry, mode, policy, states, this account's exceptions (and
    // whether each is live right now, so expiry changes it), the person's role and the school's plan and saved switches.
    const version = hash({ reg: C.catalogue().registryVersion, mode, pol: pol ? pol.revision : 0, st: st ? st.revision : 0, ex: ex.map((x) => [x.feature, x.status, x.live]), role: ctx.role, gate: ctx.gate,
      sw: ctx.school ? [ctx.school.pp, ctx.school.pa, ctx.school.fp, ctx.school.rp.teacher, (ctx.school.rp.byTeacher || {})[uid]] : null, enforced });
    let shadow = null;
    if (mode === 'shadow') { const would = resolve(ctx, candidate); const d = diffOf(enforced, would);
      if (d.gains.length || d.losses.length) { const day = new Date(nowMs + 330 * 60000).toISOString().slice(0, 10);
        await db.doc('platformAccShadow/' + day).set({ day, answers: FieldValue.increment(1), differing: FieldValue.increment(1), gains: FieldValue.increment(d.gains.length), losses: FieldValue.increment(d.losses.length), at: Timestamp.now() }, { merge: true }).catch(() => null); }
      else await db.doc('platformAccShadow/' + new Date(nowMs + 330 * 60000).toISOString().slice(0, 10)).set({ answers: FieldValue.increment(1), at: Timestamp.now() }, { merge: true }).catch(() => null);
      shadow = { differs: d.gains.length + d.losses.length > 0 }; } // users are told only whether it differs, never what
    if (knownVersion && knownVersion === version) return { unchanged: true, version, mode, checkedAtMs: nowMs };
    // keys: every screen of this role (feature id -> the screen's key in the app), so a screen can tell "not allowed" from "not mine".
    const keys = Object.fromEntries(C.catalogue().entries.filter((e) => e.institutions.includes(ctx.type) && (SURFACE_ROLES[e.surface] || []).includes(ctx.role) && ctx.role in e.roles).map((e) => [e.id, e.key]));
    const blocks = Object.entries(sec).filter(([id]) => id in keys).map(([id, b]) => ({ id, key: keys[id], state: b.state, notice: lc().userNotice(b) }));
    return { version, mode, type: ctx.type, role: ctx.role, features: enforced, keys, blocks, shadow, policyRevision: mode === 'on' && pol ? pol.revision : 0, checkedAtMs: nowMs, refreshAfterMs: 5 * 60000, serverChecksEveryRequest: true };
  }

  // ---- ACC161: migration inventory and dry-run. Reads only, bounded; flags differences, never overwrites them ---------------------------
  async function dryRun() {
    const nowMs = Date.now();
    const [plans, schools, insts, hist, fcat, staff, invites, pol, st, exq, pRev] = await Promise.all([db.collection('plans').limit(50).get(), db.collection('schools').limit(301).get(), db.collection('institutions').limit(501).get(),
      db.collection('planHistory').limit(500).get().catch(() => ({ size: 0, docs: [] })), db.collection('featureCatalogue').limit(300).get(), db.collection('platformStaff').limit(200).get(), db.collection('staffInvites').limit(100).get(),
      policyInForce(), statesNow(), db.collection('platformAccExceptions').limit(500).get(), db.doc('platformConfig/accPolicy').get()]);
    const planRows = plans.docs.map((d) => ({ id: d.id, name: String(d.data().name || d.id), active: d.data().active !== false, basedOn: String(d.data().basedOn || ''), core: pg.RANK.includes(d.id), studentLimit: d.data().studentLimit ?? null, monthly: d.data().monthlyPrice ?? null }));
    const sch = []; for (const d of schools.docs.slice(0, 300)) { const s = await schoolRead(db, d.id); if (s) sch.push(s); }
    const by = (arr, f) => arr.reduce((m, x) => { const k = f(x); m[k] = (m[k] || 0) + 1; return m; }, {});
    const oldOverrides = {}; let overrideCount = 0;
    for (const s of sch) { const o = await db.collection('schools/' + s.id + '/featureOverrides').limit(100).get().catch(() => ({ size: 0, docs: [] })); if (o.size) { oldOverrides[s.id] = o.docs.map((x) => x.id + '=' + x.data().mode); overrideCount += o.size; } }
    const ids = new Set(C.catalogue().entries.map((e) => e.key));
    const fRows = fcat.docs.map((d) => ({ key: d.id, state: String(d.data().state || 'live'), rollout: d.data().rollout ?? 100, mapped: ids.has(d.id) }));
    const exRows = exq.docs.map((d) => d.data()); const instRows = insts.docs.slice(0, 500).map((d) => ({ id: d.id, type: String(d.data().type || ''), status: String(d.data().status || 'active') }));
    const coachEnts = []; for (const i of instRows.filter((x) => x.type === 'coaching').slice(0, 100)) { const e = await db.doc('institutions/' + i.id + '/config/entitlements').get().catch(() => null); coachEnts.push({ id: i.id, saved: !!(e && e.exists), features: e && e.exists ? Object.keys(e.data().features || {}).length : 0 }); }
    // Before/after: today's live access versus what switching on would give, per school and role (counts), with the policy in force.
    const impact = AP.schoolsImpact({ schools: sch.map((s) => ({ ...s, grand: '' })), complete: schools.size <= 300, limit: 300 }, { features: {} }, { features: pol.features || {} });
    const flags = [];
    for (const f of fRows) { if (!f.mapped) flags.push({ kind: 'old-switch-unmapped', item: f.key, detail: 'Old feature switch (' + f.state + ', ' + f.rollout + '%) has no Access Control feature with this key; it keeps working as it is.' });
      else if (f.state !== 'live') flags.push({ kind: 'old-switch-not-live', item: f.key, detail: 'Old switch is ' + f.state + '. The Access Control state for it is separate and is not changed.' }); }
    for (const p of planRows.filter((x) => !x.core)) flags.push({ kind: p.basedOn ? 'custom-plan' : 'legacy-plan', item: p.id, detail: p.basedOn ? 'Counts as ' + p.basedOn + '.' : 'No base plan: schools on it have no plan lock and keep their access.' });
    for (const s of sch.filter((x) => x.gate === '')) flags.push({ kind: 'no-plan-lock', item: s.id, detail: 'Plan "' + (s.plan || 'none') + '" (' + (s.status || 'no billing') + '): not moved by plan policy.' });
    for (const m of staff.docs) { const x = m.data(); const extra = Object.entries(x.perms || {}).filter(([k, v]) => v === true && !(require('./staff-access').legacyPerms(x.role)[k])).map(([k]) => k); if (extra.length) flags.push({ kind: 'staff-extra-boxes', item: m.id, detail: 'Role ' + x.role + ' plus old boxes ' + extra.join(', ') + ': kept, and they also imply those roles\' operations.' }); }
    for (const i of invites.docs) { const x = i.data(); if (x.status === 'invited' && !require('./staff-access').inviteOpen(x, nowMs)) flags.push({ kind: 'invite-expired', item: i.id, detail: 'Open invitation older than its end date: it can no longer be accepted.' }); }
    const moved = impact.moved; if (moved.length) flags.push({ kind: 'policy-would-change-access', item: moved.join(', '), detail: impact.affected + ' school(s) would change when enforcement is switched on.' });
    const report = {
      at: nowMs, writesNothing: true, mode: await modeNow(), registryVersion: C.catalogue().registryVersion, policy: { latestRevision: pRev.exists ? pRev.data().latestRevision || 0 : 0, inForce: pol.revision || 0 }, statesRevision: st.revision,
      counts: { plans: planRows.length, schools: sch.length, schoolsComplete: schools.size <= 300, byGate: by(sch, (s) => s.gate || 'no plan lock'), byBillingStatus: by(sch, (s) => s.status || 'none'),
        principalSaved: sch.filter((s) => s.pp && s.pp.levels).length, familySaved: sch.filter((s) => s.fp && (s.fp.student || s.fp.parent)).length, rolePermissionsSaved: sch.filter((s) => s.rp && (s.rp.teacher || s.rp.byTeacher)).length,
        teacherPersonOverrides: sch.reduce((n, s) => n + Object.keys((s.rp && s.rp.byTeacher) || {}).length, 0), oldFeatureSwitches: fRows.length, oldOverrides: overrideCount, planHistory: hist.size,
        institutions: by(instRows, (i) => i.type || 'unknown'), coachingWithSavedFeatures: coachEnts.filter((c) => c.saved).length, staffByRole: by(staff.docs.map((d) => d.data()), (x) => x.role + ' (' + x.status + ')'),
        exceptionsByStatus: by(exRows, (x) => lifecycle.statusAt(x, nowMs)), featureStates: Object.keys(st.states).length },
      plans: planRows, impact: { moved: impact.moved, affected: impact.affected, schools: impact.schools.map((r) => ({ id: r.id, name: r.name, plan: r.plan, roles: r.roles, gains: r.gains, loses: r.loses })) },
      oldOverrides, flags };
    report.fingerprint = hash({ ...report, at: 0 }); // the same data gives the same fingerprint: running it twice changes nothing (idempotent)
    return report;
  }

  // ACC132: a NEW school starts with the published role templates, saved through the owner's own save code (same checks, rules markers and
  // audit). Only once enforcement is on, only when a template was published, and only for a school with nothing saved yet.
  async function applyTemplates(schoolId) {
    if (!SCHOOL_ID.test(String(schoolId || ''))) return { applied: [], why: 'bad-id' };
    if ((await modeNow()) !== 'on') return { applied: [], why: 'enforcement-off' };
    const pol = await policyInForce(); const t = pol.templates || {}; const roles = Object.keys(t).filter((r) => t[r] && Object.keys(t[r]).length);
    if (!roles.length) return { applied: [], why: 'no-template' };
    const api = rolePermsFor(schoolId); const req = (data) => ({ auth: { uid: 'acc-template', token: {} }, data }); const applied = []; const skipped = []; const wrote = new Set();
    for (const role of roles) {
      const doc = { teacher: 'settings/rolePermissions', principal: 'settings/principalPolicy', student: 'settings/familyPolicy', parent: 'settings/familyPolicy', accountant: 'settings/feeOfficePolicy', admission: 'settings/admissionOfficePolicy' }[role];
      const cur = doc ? await db.doc('schools/' + schoolId + '/' + doc).get() : null;
      const rev = cur && cur.exists && Number.isInteger(cur.data().revision) ? cur.data().revision : 0;
      if (cur && cur.exists && !wrote.has(doc)) { skipped.push(role + ': already saved by the owner'); continue; } // never overwritten
      try { await api.handle(req(role === 'teacher' ? { action: 'save', scope: 'role', perms: t[role], revision: rev, meta: { source: 'acc-template', revision: pol.revision } } : { role, action: 'save', perms: t[role], revision: rev, meta: { source: 'acc-template' } })); applied.push(role); wrote.add(doc); }
      catch (e) { skipped.push(role + ': ' + String(e.message || e).slice(0, 80)); }
    }
    return { applied, skipped, revision: pol.revision };
  }
  // ACC154: the Access Control records with a limited life. Shadow counters 90 days, notices 365 days; never the audit log, published versions,
  // exceptions, their events or staff grants (those are the history). A legal hold (platformHolds) stops it: the platform hold for counters,
  // the institution's own hold for its notices. Bounded per run; the result is written to platformJobs like the other nightly jobs.
  const KEEP = { shadowDays: 90, noticeDays: 365 };
  async function retentionRun(nowMs = Date.now()) {
    const out = { shadowRemoved: 0, noticesRemoved: 0, keptByHold: 0 }; const held = async (id) => { const h = await db.doc('platformHolds/' + id).get().catch(() => null); return !!(h && h.exists && h.data().active === true); };
    if (!(await held('platform'))) {
      const cut = new Date(nowMs + 330 * 60000 - KEEP.shadowDays * 86400000).toISOString().slice(0, 10);
      const q = await db.collection('platformAccShadow').where('day', '<', cut).limit(400).get(); const b = db.batch(); q.docs.forEach((d) => b.delete(d.ref)); if (!q.empty) await b.commit(); out.shadowRemoved = q.size;
    } else out.keptByHold += 1;
    const old = await db.collection('platformAccNotices').where('at', '<', Timestamp.fromMillis(nowMs - KEEP.noticeDays * 86400000)).limit(400).get(); const b2 = db.batch(); let n = 0;
    for (const d of old.docs) { const inst = d.data().institutionId; if (inst && (await held(inst))) { out.keptByHold += 1; continue; } b2.delete(d.ref); n += 1; }
    if (n) await b2.commit(); out.noticesRemoved = n;
    // ACC143: put each school's frozen list back if a billing record was rewritten since the last block (merge-only, idempotent).
    const fz = await lc().syncFrozen(db, Timestamp, (await statesNow()).states); out.frozenResynced = fz.schoolsChanged;
    await db.doc('platformJobs/acc-retention-' + new Date(nowMs + 330 * 60000).toISOString().slice(0, 10)).set({ ...out, keep: KEEP, at: Timestamp.now() });
    return out;
  }
  return {
    resolve, diffOf, schoolRead, modeNow, applyTemplates, retentionRun,
    async handleUser(request) { // accEffective: any signed-in member, for one institution they belong to
      if (!request.auth) throw fail('unauthenticated', 'Sign in first.'); const d = request.data || {};
      return effective(request.auth.uid, String(d.institutionId || '').slice(0, 40), d.client, typeof d.knownVersion === 'string' ? d.knownVersion.slice(0, 32) : '', d.ping === true);
    },
    async handleAdmin(request) { // adminAccRelease: the Release tab
      const who = await whoOf(request); const SA = require('./staff-access'); const d = request.data || {}; const a = String(d.action || 'status');
      if (!SA.can(who, 'policy.view')) throw fail('permission-denied', 'You need permission to see plan policy.');
      const you = { founder: who.admin === true };
      if (a === 'status') { const days = await db.collection('platformAccShadow').orderBy('day', 'desc').limit(14).get().catch(() => ({ docs: [] }));
        return { mode: await modeNow(), modes: ['off', 'shadow'], shadow: days.docs.map((x) => x.data()).map((x) => ({ day: x.day, answers: x.answers || 0, differing: x.differing || 0, gains: x.gains || 0, losses: x.losses || 0 })), minClient: MIN_CLIENT, you }; }
      if (a === 'dry-run') return { report: await dryRun(), you };
      if (a === 'set-mode') { // ACC163 / ACC164: off and shadow only here; "on" waits for the owner's approval at release
        if (!who.admin) throw fail('permission-denied', 'Only the founder changes the enforcement mode.'); requireRecentSignIn(request); await requireSensitive(request, who);
        const m = String(d.mode || ''); if (m === 'on') throw fail('failed-precondition', 'Switching enforcement on is the release step and needs the owner\'s approval of the release checklist first.');
        if (!['off', 'shadow'].includes(m)) throw fail('invalid-argument', 'Choose off or shadow.');
        await db.runTransaction(async (tx) => { const cur = await tx.get(modeRef); const before = cur.exists ? cur.data().mode : 'off'; tx.set(modeRef, { mode: m, by: who.uid, at: Timestamp.now() });
          tx.set(db.doc('platformAudit/R-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)), { actor: who.uid, actorEmail: who.email, actorRole: 'founder', action: 'acc-enforcement-mode', schoolId: '', tenantId: '', target: '', reason: '', detail: JSON.stringify({ before, after: m }), outcome: 'ok', source: 'super-admin', at: Timestamp.now() }); });
        return { ok: true, mode: m, you };
      }
      throw fail('invalid-argument', 'Unknown action.');
    },
  };
}

// ACC156: what the public pricing page may show about the policy: a version stamp and, only once enforcement is on, which app screens each
// plan opens (labels only). Never drafts, exceptions, states, schools, people or staff.
function publicPolicyView(mode, pol) {
  if (mode !== 'on') return { revision: 0, enforced: false };
  const policy = C.parseContract(C.contract({ revision: pol.revision, effectiveAt: null, from: { features: pol.features || {} } }));
  const screens = C.catalogue().entries.filter((e) => e.institutions.includes('school') && e.model === 'plan' && !e.protected).map((e) => {
    const p = policy.features && policy.features[e.id]; const min = p && 'minPlan' in p ? p.minPlan : e.minPlan; return { label: e.label, minPlan: min || 'light' }; });
  return { revision: pol.revision || 0, enforced: true, screens };
}

module.exports = { MODES, MIN_CLIENT, resolve, diffOf, schoolRead, publicPolicyView, makeAccRelease };
