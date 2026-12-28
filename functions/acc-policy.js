'use strict';
// Access Control PDF 05, SA-M02 (Phases SA-03 and SA-04, ACC126-ACC135): the Super Admin's plan and role policy, as drafts and published
// revisions.
//   draft     platformConfig/accPolicyDraft      the changes being prepared (minimum plans, role offers, role templates). Never enforced.
//   published platformConfig/accPolicy           { latestRevision } and platformAccPolicyHistory/r<n>, one immutable record per publish.
// None of these documents has a browser rule, so only these server functions read or write them.
// PDF 05: "Never change actual plan availability during the initial ACC build." A published revision is the approved, versioned record the
// evaluator, the Super Admin screens and (SA-09) the pricing page and apps read. It does NOT yet move what a live school can open: the database
// rules and screens still follow the registry until the owner approves switching enforcement on (SA-10, a separate release).
const C = require('./acc-catalogue');
const E = require('./acc-evaluator');
const P = require('./role-policy');
const R = require('./role-perms');
const pg = require('./plan-gate');

const ROLES = ['principal', 'teacher', 'student', 'parent', 'accountant', 'admission'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// ---- ACC132: global role templates, checked by each role's own rules (only switches the code supports, only values it accepts) ----------
function validateTemplates(t) {
  const errors = []; const bad = (role, key, detail) => errors.push({ feature: role + (key ? ':' + key : ''), reason: 'bad-template', detail });
  if (t == null) return errors;
  if (typeof t !== 'object' || Array.isArray(t)) { bad('', '', 'Templates must be a list per role.'); return errors; }
  for (const [role, map] of Object.entries(t)) {
    if (!ROLES.includes(role)) { bad(role, '', 'Unknown role.'); continue; }
    if (!map || typeof map !== 'object' || Array.isArray(map)) { bad(role, '', 'A template is a list of switches.'); continue; }
    for (const [k, v] of Object.entries(map)) {
      let ok;
      if (role === 'principal') ok = P.pOk(k, v);
      else if (role === 'student' || role === 'parent') ok = P.fOk(role, k, v);
      else if (role === 'teacher') { try { R.checkPerms({ [k]: v }, R.SCHOOL_KEYS); ok = true; } catch { ok = false; } }
      else { const sw = P.OFFICE_SWITCHES[role].find((s) => s.key === k); ok = !!sw && (v === true || v === false || (v === 'view' && !!sw.levels)); }
      if (!ok) bad(role, k, 'Not a switch this role has, or not a value it accepts.');
    }
  }
  return errors;
}
// The defaults a NEW school starts with: the code's defaults, then the published template. Existing schools keep what they have (ACC132).
function templateDefaults(published) {
  const t = (published && published.templates) || {};
  return {
    principal: { ...P.principalLevels({}, null), ...(t.principal || {}) }, student: { ...P.familyLevels({}, 'student'), ...(t.student || {}) }, parent: { ...P.familyLevels({}, 'parent'), ...(t.parent || {}) },
    teacher: { ...Object.fromEntries(R.SCHOOL_KEYS.map((k) => [k, true])), ...(t.teacher || {}) },
    accountant: { ...P.officeLevels({}, 'accountant'), ...(t.accountant || {}) }, admission: { ...P.officeLevels({}, 'admission'), ...(t.admission || {}) },
  };
}
function cleanDraft(d) {
  const features = d && d.features && typeof d.features === 'object' && !Array.isArray(d.features) ? d.features : {};
  const templates = d && d.templates && typeof d.templates === 'object' && !Array.isArray(d.templates) ? d.templates : {};
  return { features, templates };
}
function check(d) {
  const x = cleanDraft(d); const v = C.validateDraft({ features: x.features }); const te = validateTemplates(x.templates);
  return { ok: v.ok && !te.length, errors: [...v.errors, ...te] };
}
const sameDraft = (a, b) => JSON.stringify(cleanDraft(a)) === JSON.stringify(cleanDraft(b));

// ---- ACC128 / ACC135: who a draft would reach, read from the real schools (bounded, labelled when not complete) ---------------------------------
const AREA_OF = new Map(P.AREAS.flatMap((a) => a.modules.map((m) => [m.key, a.key])));
async function schoolsRead(db, limit = 300) {
  const snap = await db.collection('schools').limit(limit + 1).get(); const docs = snap.docs.slice(0, limit);
  const out = await Promise.all(docs.map(async (s) => {
    const id = s.id; const get = (p) => db.doc('schools/' + id + '/' + p).get().then((x) => (x.exists ? x.data() : null)).catch(() => null);
    const [bill, price, pp, pa, fp, rp] = await Promise.all([get('billing/main'), get('billing/price'), get('settings/principalPolicy'), get('settings/principalAccess'), get('settings/familyPolicy'), get('settings/rolePermissions')]);
    let basedOn = ''; const plan = bill ? String(bill.plan || '') : '';
    if (plan && !pg.RANK.includes(plan.toLowerCase()) && bill.status !== 'trial' && bill.status !== 'pending') { const pd = await db.doc('plans/' + plan).get().catch(() => null); basedOn = String((pd && pd.exists && pd.data().basedOn) || (price && price.basedOn) || ''); }
    const gate = pg.gateOf(bill, basedOn);
    const grand = !bill ? 'no billing record (no plan lock)' : bill.status === 'trial' ? 'free trial (no plan lock)' : bill.status === 'pending' ? 'not paid yet (no plan lock)' : gate === '' ? 'older plan "' + plan + '" (no plan lock)'
      : basedOn ? 'custom plan "' + plan + '" based on ' + basedOn : price && (price.monthly || price.amount || price.special) ? 'special price' : '';
    return { id, name: String(s.data().name || id).slice(0, 80), plan, status: bill ? String(bill.status || '') : '', gate, grand, pp: pp || {}, pa, fp: fp || {}, rp: rp || {} };
  }));
  return { schools: out, complete: snap.size <= limit, limit };
}
function levelFor(s, role, key) {
  if (role === 'principal') { const lv = P.principalLevels(s.pp, s.pa); return AREA_OF.has(key) ? lv[AREA_OF.get(key)] : lv[key]; }
  if (role === 'teacher') return ((s.rp.teacher || {})[key]);
  if (role === 'student' || role === 'parent') return (s.fp[role] || {})[key];
  return undefined;
}
// Switches the owner has SAVED for a role (not today's defaults): these stay exactly as the owner set them (ACC133, ACC135).
function savedFor(s, role, key) {
  if (role === 'principal') return key in ((s.pp && s.pp.levels) || {}) || (AREA_OF.has(key) && s.pa != null);
  if (role === 'teacher') return key in ((s.rp && s.rp.teacher) || {}) || Object.values((s.rp && s.rp.byTeacher) || {}).some((m) => key in (m || {}));
  return key in ((s.fp && s.fp[role]) || {});
}
// What each school's roles could open before and after (counts of features), and which schools gain or lose each moved feature.
function schoolsImpact(read, published, draft) {
  const before = C.parseContract(C.contract({ from: { features: cleanDraft(published).features } }));
  const after = C.parseContract(C.contract({ from: { features: cleanDraft(draft).features } }));
  const moved = Object.keys(after.features).filter((id) => JSON.stringify(after.features[id]) !== JSON.stringify(before.features[id]));
  const feats = C.catalogue().entries.filter((e) => e.institutions.includes('school'));
  const roleOf = { 'school-owner': ['owner', 'principal'], 'school-teacher': ['teacher'], 'school-portal': ['student', 'parent'] };
  const count = (s, policy, role) => feats.filter((e) => (roleOf[e.surface] || []).includes(role)).filter((e) => {
    const act = e.actions[0]; const lv = role === 'owner' ? undefined : levelFor(s, role, e.key);
    return E.decide({ feature: e.id, institutionType: 'school', institutionId: s.id, role, action: act, plan: s.gate, policy, level: lv === undefined ? undefined : lv }).allowed;
  }).length;
  const rows = read.schools.map((s) => {
    const r = { id: s.id, name: s.name, plan: s.plan || '(none)', gate: s.gate || 'no plan lock', grandfathered: s.grand, roles: {} };
    for (const role of ['owner', 'principal', 'teacher', 'student', 'parent']) { const a = count(s, before, role); const b = count(s, after, role); r.roles[role] = a === b ? { same: a } : { before: a, after: b }; }
    // A feature opens for a school when its first role (the owner on owner screens, the teacher, the student or parent) may open it.
    const opens = (id, policy) => { const e = C.lookup(id); const role = Object.keys(e.roles)[0]; return E.decide({ feature: id, institutionType: 'school', institutionId: s.id, role, action: e.actions[0], plan: s.gate, policy }).allowed; };
    r.gains = moved.filter((id) => !opens(id, before) && opens(id, after)); r.loses = moved.filter((id) => opens(id, before) && !opens(id, after));
    // ACC133 / ACC135: switches the owner already set for the moved features (they stay as the owner set them).
    r.grants = moved.flatMap((id) => { const k = C.lookup(id).key; return ['principal', 'teacher', 'student', 'parent'].filter((role) => savedFor(s, role, k)).map((role) => role + ': ' + C.lookup(id).label); });
    return r;
  });
  return { moved, complete: read.complete, limit: read.limit, schools: rows, affected: rows.filter((r) => r.gains.length || r.loses.length || Object.values(r.roles).some((x) => x.same === undefined)).length,
    grandfathered: rows.filter((r) => r.grandfathered).map((r) => ({ id: r.id, name: r.name, why: r.grandfathered })) };
}

function makeAccPolicy({ db, HttpsError, Timestamp, whoOf, requireRecentSignIn, requireSensitive }) {
  const fail = (code, m) => new HttpsError(code, m);
  const draftRef = db.doc('platformConfig/accPolicyDraft'); const headRef = db.doc('platformConfig/accPolicy');
  const histRef = (n) => db.doc('platformAccPolicyHistory/r' + String(n).padStart(6, '0'));
  async function head() { const h = await headRef.get(); return h.exists ? h.data() : { latestRevision: 0 }; }
  async function revision(n) { if (!n) return { revision: 0, features: {}, templates: {}, effectiveAtMs: 0 }; const d = await histRef(n).get(); return d.exists ? d.data() : null; }
  // ACC122 / ACC129: the revision in force now (server time): the newest one whose effective time has come.
  async function inForce(nowMs = Date.now()) {
    const q = await db.collection('platformAccPolicyHistory').orderBy('revision', 'desc').limit(25).get();
    const r = q.docs.map((d) => d.data()).find((x) => Number(x.effectiveAtMs) <= nowMs); return r || { revision: 0, features: {}, templates: {}, effectiveAtMs: 0 };
  }
  const summary = (r) => ({ revision: r.revision, effectiveAtMs: r.effectiveAtMs || 0, publishedAtMs: r.publishedAtMs || 0, by: r.byName || '', reason: r.reason || '', transition: r.transition || '', rollbackOf: r.rollbackOf || null,
    changes: Object.keys((r.features || {})).length, templateRoles: Object.keys(r.templates || {}).filter((k) => Object.keys(r.templates[k] || {}).length) });
  async function get() {
    const [h, dr, now] = await Promise.all([head(), draftRef.get(), inForce()]); const latest = await revision(h.latestRevision || 0);
    const draft = dr.exists ? dr.data() : { features: { ...(latest.features || {}) }, templates: { ...(latest.templates || {}) }, draftRevision: 0, baseRevision: h.latestRevision || 0 };
    const hist = await db.collection('platformAccPolicyHistory').orderBy('revision', 'desc').limit(20).get();
    return { latestRevision: h.latestRevision || 0, inForce: summary(now), draft: { features: draft.features || {}, templates: draft.templates || {}, draftRevision: draft.draftRevision || 0, baseRevision: draft.baseRevision || 0,
      unpublished: !sameDraft(draft, latest), check: check(draft) }, history: hist.docs.map((d) => summary(d.data())), defaults: templateDefaults(latest), enforcement: 'recorded-only' };
  }
  return {
    templateDefaults, validateTemplates, check, schoolsImpact, inForce,
    async handle(request) {
      const who = await whoOf(request); const d = request.data || {}; const a = String(d.action || 'get');
      const SA = require('./staff-access'); const canRead = SA.can(who, 'policy.view'); const canDraft = SA.can(who, 'policy.draft'); // SA-M04 operations
      if (!canRead) throw fail('permission-denied', 'Only the founder or staff with the operations or audit permission can open plan policy.');
      if (JSON.stringify(d).length > 60000) throw fail('invalid-argument', 'That is too large.');
      const you = { founder: who.admin === true, canDraft };
      if (a === 'get') return { ...(await get()), you };
      if (a === 'preview') { // ACC128: checks and impact only, nothing saved
        const h = await head(); const latest = await revision(h.latestRevision || 0); const draft = d.features !== undefined || d.templates !== undefined ? { features: d.features, templates: d.templates } : (await draftRef.get()).data() || latest;
        const v = check(draft); if (!v.ok) return { check: v, impact: null };
        const read = await schoolsRead(db); return { check: v, counts: C.impact({ features: cleanDraft(draft).features }), impact: schoolsImpact(read, latest, draft) };
      }
      if (a === 'draft-save' || a === 'discard') {
        if (!canDraft) throw fail('permission-denied', 'Only the founder or staff with the operations permission can change the draft.');
        const h = await head(); const latest = await revision(h.latestRevision || 0);
        const next = a === 'discard' ? { features: latest.features || {}, templates: latest.templates || {} } : cleanDraft(d);
        if (a === 'draft-save') { const v = check(next); if (!v.ok) return { saved: false, check: v }; }
        let out;
        await db.runTransaction(async (tx) => {
          const cur = await tx.get(draftRef); const dr = cur.exists ? cur.data().draftRevision || 0 : 0;
          if (!Number.isInteger(d.draftRevision) || d.draftRevision !== dr) throw fail('aborted', 'Someone else changed the draft a moment ago. It has been reloaded, so check it and try again.');
          tx.set(draftRef, { ...next, draftRevision: dr + 1, baseRevision: h.latestRevision || 0, updatedAt: Timestamp.now(), updatedBy: who.uid });
          tx.set(db.doc('platformAudit/' + 'P-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)), { actor: who.uid, actorEmail: who.email, action: a === 'discard' ? 'acc-policy-draft-discard' : 'acc-policy-draft-save', schoolId: '', tenantId: '', reason: '',
            detail: JSON.stringify({ changes: Object.keys(next.features).length, templates: Object.keys(next.templates) }).slice(0, 1500), at: Timestamp.now() });
          out = { saved: true, draftRevision: dr + 1 };
        });
        return { ...out, ...(await get()), you };
      }
      if (a === 'publish' || a === 'rollback') { // ACC129 / ACC144-style rollback as a NEW revision
        if (!who.admin) throw fail('permission-denied', 'Only the founder can publish plan policy.');
        requireRecentSignIn(request); await requireSensitive(request, who);
        const now = Date.now(); let eff = now;
        if (d.effectiveDate !== undefined && d.effectiveDate !== '') { if (typeof d.effectiveDate !== 'string' || !DAY.test(d.effectiveDate)) throw fail('invalid-argument', 'Choose a start date.'); eff = Date.parse(d.effectiveDate + 'T00:00:00+05:30'); if (!(eff >= now - 86400000) || eff > now + 366 * 86400000) throw fail('invalid-argument', 'The start date must be today or within the next year.'); eff = Math.max(eff, now); }
        const transition = d.transition === 'immediate' ? 'immediate' : 'renewal'; // ACC130: existing contracts keep their access until renewal unless you choose otherwise
        let out;
        await db.runTransaction(async (tx) => {
          const [hs, dr] = await Promise.all([tx.get(headRef), tx.get(draftRef)]); const latestN = hs.exists ? hs.data().latestRevision || 0 : 0;
          if (!Number.isInteger(d.revision) || d.revision !== latestN) throw fail('aborted', 'A newer version was published a moment ago. The page has been reloaded, so check it and try again.');
          let body; let rollbackOf = null;
          if (a === 'rollback') {
            const to = Number(d.toRevision); if (!Number.isInteger(to) || to < 0 || to >= latestN + 1) throw fail('invalid-argument', 'Choose a version to go back to.');
            const old = to === 0 ? { features: {}, templates: {} } : (await tx.get(histRef(to))).data(); if (!old) throw fail('not-found', 'That version does not exist.');
            body = cleanDraft(old); rollbackOf = to;
          } else {
            const draft = dr.exists ? dr.data() : null; if (!draft) throw fail('failed-precondition', 'There is no draft to publish.');
            if (!Number.isInteger(d.draftRevision) || d.draftRevision !== (draft.draftRevision || 0)) throw fail('aborted', 'The draft changed a moment ago. Check it and try again.');
            body = cleanDraft(draft);
            const latest = latestN ? (await tx.get(histRef(latestN))).data() : { features: {}, templates: {} };
            if (sameDraft(body, latest)) throw fail('failed-precondition', 'The draft is the same as the published version, so there is nothing to publish.');
          }
          const v = check(body); if (!v.ok) throw fail('failed-precondition', 'This cannot be published: ' + v.errors.slice(0, 3).map((x) => x.feature + ' ' + x.detail).join('; '));
          const n = latestN + 1; const reg = C.catalogue();
          tx.create(histRef(n), { revision: n, ...body, effectiveAtMs: eff, publishedAtMs: now, by: who.uid, byName: who.admin ? 'Founder' : 'Staff', reason: typeof d.reason === 'string' ? d.reason.trim().slice(0, 300) : '',
            transition, rollbackOf, registryVersion: reg.registryVersion, contract: C.CONTRACT, schema: C.CONTRACT_SCHEMA, enforcement: 'recorded-only', at: Timestamp.now() });
          tx.set(headRef, { latestRevision: n, updatedAt: Timestamp.now() });
          tx.set(draftRef, { ...body, draftRevision: (dr.exists ? dr.data().draftRevision || 0 : 0) + 1, baseRevision: n, updatedAt: Timestamp.now(), updatedBy: who.uid });
          tx.set(db.doc('platformAudit/' + 'P-' + now.toString(36) + Math.random().toString(36).slice(2, 8)), { actor: who.uid, actorEmail: who.email, action: a === 'rollback' ? 'acc-policy-rollback' : 'acc-policy-publish', schoolId: '', tenantId: '', reason: typeof d.reason === 'string' ? d.reason.trim().slice(0, 300) : '',
            detail: JSON.stringify({ revision: n, rollbackOf, changes: Object.keys(body.features).length, effectiveAtMs: eff, transition }).slice(0, 1500), at: Timestamp.now() });
          out = { published: n, effectiveAtMs: eff };
        });
        return { ...out, ...(await get()), you };
      }
      if (a === 'contract') { const r = await inForce(); return C.contract({ revision: r.revision, effectiveAt: r.effectiveAtMs ? new Date(r.effectiveAtMs).toISOString() : null, from: { features: r.features || {} } }); }
      throw fail('invalid-argument', 'Unknown action.');
    },
  };
}

module.exports = { savedFor, ROLES, validateTemplates, templateDefaults, check, cleanDraft, schoolsImpact, levelFor, makeAccPolicy };
