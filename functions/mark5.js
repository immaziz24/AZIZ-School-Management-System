'use strict';
// Batch 28: the verification decision (teacherVerification) is the truth; the copy on the teacher profile could be missing or old, which showed "unverified" for verified teachers.
const verifyWord = (tv, pd) => { const st = tv && tv.exists ? String(tv.data().status || '') : ''; if (st === 'verified') return 'verified'; if (st === 'pending') return 'waiting for check'; if (st === 'rejected') return 'not verified'; return (pd && pd.verificationStatus) || 'unverified'; };
// AZIZ One Mark 05 Phase 17 and Phase 19 (website side): Super Admin tools for the identity system, free fair-use policy, resource report, and the closed-beta record.
// Every call here is for a platform administrator only (requirePlatformAdmin) and every change writes platformAudit. New data (Functions only, no browser rules):
//   platformConfig/fairUse   the free-workspace limits and warning level that were reviewed (ECO247, ECO276)
//   platformConfig/pilot     the closed-beta record: workspaces, feedback, defects, baselines, acceptance (ECO280 to ECO285)
// Nothing here reads a person's phone, email or date of birth. Personal data stays behind the existing reveal tools.
const MS = require('./membership');

const AUID = /^(TCH|COA|SCH)[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{9}$/;
const TYPES = { teacher: 'teacher', coaching: 'coaching' };
const SEVERITY = ['critical', 'high', 'medium', 'low']; const DEFECT_STATUS = ['open', 'fixed', 'retested', 'wont-fix'];
const AREAS = ['sign-in', 'teachers', 'attendance', 'fees', 'calendar', 'earnings', 'passport', 'admin', 'other'];

const str = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const whole = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;

// ECO247 / ECO276: the free-workspace limits themselves are edited on the Free plan screen (platformConfig/institutionPlans) and are the only copy.
// This module keeps only the reviewed warning level, who reviewed it and when. A warning level between 50 and 100 per cent; nothing here can make a subscription mandatory.
function cleanWarn(raw, base) {
  const cur = Number.isInteger(base) ? base : 80; if (raw === undefined) return { value: cur, error: '' };
  return Number.isInteger(raw) && raw >= 50 && raw <= 100 ? { value: raw, error: '' } : { value: cur, error: 'The warning level must be a whole number from 50 to 100.' };
}
const toPolicy = (limits) => ({ activeStudents: Number(limits.activeStudents) || 0, batches: Number(limits.batches) || 0, extraTeachers: Number(limits.extraTeachers) || 0, storageMb: (Number(limits.storageBytes) || 0) / 1048576 });
// ECO248, ECO275, ECO276: one row per workspace type and plan kind, and the workspaces at or over the warning level. Pure.
function resourceRows(institutions, policy) {
  const by = {}; const near = [];
  for (const i of institutions) {
    if (i.type !== 'tuition' && i.type !== 'coaching') continue; const paid = !/_free$/.test(String(i.planId || '')) && !!i.planId; const kind = i.type + (paid ? ':paid' : ':free');
    const u = i.usage || {}; const r = by[kind] || (by[kind] = { type: i.type, plan: paid ? 'paid' : 'free', workspaces: 0, activeStudents: 0, batches: 0, extraTeachers: 0, storageBytes: 0 });
    r.workspaces++; r.activeStudents += Number(u.activeStudents) || 0; r.batches += Number(u.batches) || 0; r.extraTeachers += Number(u.extraTeachers) || 0; r.storageBytes += Number(u.storageBytes) || 0;
    if (!paid) { const p = policy[i.type]; const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
      const parts = [['activeStudents', pct(Number(u.activeStudents) || 0, p.activeStudents)], ['batches', pct(Number(u.batches) || 0, p.batches)], ['storage', pct((Number(u.storageBytes) || 0) / 1048576, p.storageMb)]];
      const worst = parts.reduce((a, x) => (x[1] > a[1] ? x : a), ['', 0]); if (worst[1] >= policy.warnPct) near.push({ tenantId: i.id, name: i.name || '', type: i.type, what: worst[0], pct: worst[1] });
    }
  }
  return { rows: Object.values(by).sort((a, b) => (a.type + a.plan < b.type + b.plan ? -1 : 1)), near: near.sort((a, b) => b.pct - a.pct).slice(0, 100) };
}
// ECO249: sign-ups per month, newest last.
function monthly(list, nowMs, months) {
  const key = (ms) => new Date(ms + 330 * 60000).toISOString().slice(0, 7); const out = []; const d = new Date(nowMs + 330 * 60000);
  for (let i = months - 1; i >= 0; i--) { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)); out.push({ month: x.toISOString().slice(0, 7), count: 0 }); }
  const at = Object.fromEntries(out.map((o, i) => [o.month, i])); for (const ms of list) { const k = key(ms); if (k in at) out[at[k]].count++; } return out;
}
// ECO285: what the beta record says, in one verdict. A critical or high defect that is not fixed and retested blocks it.
function recommend(p) {
  const defects = p.defects || []; const open = defects.filter((d) => d.status === 'open' || d.status === 'fixed'); const blocking = open.filter((d) => d.severity === 'critical' || d.severity === 'high');
  const reasons = []; if (!(p.workspaceIds || []).length && !p.schoolId) reasons.push('No pilot workspaces have been chosen.'); if (blocking.length) reasons.push(blocking.length + ' blocking defect' + (blocking.length === 1 ? '' : 's') + ' not fixed and retested.');
  if (!p.baseline || p.baseline.crashFreePct == null) reasons.push('No crash and performance baseline has been recorded.'); if (!p.baseline || p.baseline.costPerWorkspaceInr == null) reasons.push('No cost baseline has been recorded.');
  if (!p.acceptance || p.acceptance.accepted !== true) reasons.push('The pilot school has not accepted.');
  const verdict = reasons.length === 0 ? (open.length ? 'conditional' : 'go') : 'no-go';
  return { verdict, reasons, unresolved: open.map((d) => ({ id: d.id, severity: d.severity, title: d.title, status: d.status })) };
}

function makeMark5Api({ db, requirePlatformAdmin, adminAudit, HttpsError, newId, docId, limitsOf, clock = () => Date.now(), usageDoc }) {
  const bad = (m) => new HttpsError('invalid-argument', m);
  const audit = (who, action, note, detail) => adminAudit(who.uid, who.email, action, '', note || '', detail || {});

  // ---- ECO241, ECO242: directory of teacher and coaching IDs, paginated, with the verification status ----
  async function identityDirectory(request) {
    await requirePlatformAdmin(request); const d = request.data || {}; const kind = TYPES[d.kind] || 'teacher'; const limit = Number.isInteger(d.limit) ? Math.min(Math.max(d.limit, 1), 50) : 25;
    const wantType = kind === 'teacher' ? 'teacher' : 'coaching'; const q = str(d.q, 40).toUpperCase(); const status = ['active', 'suspended'].includes(d.status) ? d.status : '';
    let docs;
    if (q && AUID.test(q)) { const one = await db.doc('auidRegistry/' + q).get(); docs = one.exists && one.data().type === wantType ? [one] : []; }
    else { let query = db.collection('auidRegistry').where('type', '==', wantType); if (status) query = query.where('status', '==', status); query = query.orderBy(docId); if (typeof d.cursor === 'string' && AUID.test(d.cursor)) query = query.startAfter(d.cursor); docs = (await query.limit(limit + 1).get()).docs; }
    const more = docs.length > limit; docs = docs.slice(0, limit); const rows = [];
    for (const x of docs) {
      const r = x.data(); const row = { auid: x.id, type: r.type, status: r.status || 'active', createdMs: r.createdAt && r.createdAt.toMillis ? r.createdAt.toMillis() : 0 };
      if (kind === 'teacher') { const [p, tv] = await Promise.all([db.doc('teacherProfiles/' + r.uid).get(), db.doc('teacherVerification/' + r.uid).get()]); const pd = p.exists ? p.data() : {}; row.name = str(pd.fullName, 80); row.verification = verifyWord(tv, pd); row.suspended = pd.suspended === true; }
      else { const i = await db.doc('institutions/' + r.tenantId).get(); row.name = i.exists ? str(i.data().name, 80) : ''; row.verification = 'registered'; row.suspended = i.exists && i.data().status === 'suspended'; }
      rows.push(row);
    }
    const name = str(d.name, 40).toLowerCase(); // a name filter applies to the page on screen only; exact ID is the way to find one record
    return { kind, rows: name ? rows.filter((r) => r.name.toLowerCase().includes(name)) : rows, cursor: more ? docs[docs.length - 1].id : '', note: 'Search by exact ID, or filter the page by name.' };
  }
  // ---- ECO243: affiliations and invitation states of one ID. Personal contact details are not part of this. ----
  async function identityDetail(request) {
    const who = await requirePlatformAdmin(request, { sensitive: true }); const id = str((request.data || {}).auid, 20).toUpperCase(); if (!AUID.test(id)) throw bad('Enter a valid AZIZ ID.');
    const reg = await db.doc('auidRegistry/' + id).get(); if (!reg.exists) throw new HttpsError('not-found', 'No such ID.'); const r = reg.data(); const out = { auid: id, type: r.type, status: r.status || 'active' };
    if (r.type === 'teacher') {
      const ms = await db.collection('identityMemberships').where('uid', '==', r.uid).limit(50).get(); const now = clock();
      out.affiliations = ms.docs.map((m) => ({ scope: m.data().scope, scopeId: m.data().scopeId, role: m.data().role || '', state: MS.stateOf(m.data(), now), startedMs: Number(m.data().startedMs || 0), endedMs: Number(m.data().endedMs || 0) }));
      const inv = await db.collection('teacherInvites').where('teacherUid', '==', r.uid).limit(50).get(); out.invitations = inv.docs.map((x) => ({ id: x.id, scope: x.data().scope, scopeId: x.data().scopeId, status: x.data().status, createdMs: Number(x.data().createdAtMs || 0) })).sort((a, b) => b.createdMs - a.createdMs);
      const [p, tv] = await Promise.all([db.doc('teacherProfiles/' + r.uid).get(), db.doc('teacherVerification/' + r.uid).get()]); out.name = p.exists ? str(p.data().fullName, 80) : ''; out.verification = verifyWord(tv, p.exists ? p.data() : {});
    } else if (r.tenantId) { const i = await db.doc('institutions/' + r.tenantId).get(); out.name = i.exists ? str(i.data().name, 80) : ''; out.tenantId = r.tenantId; out.institutionStatus = i.exists ? i.data().status || 'active' : 'missing'; }
    await audit(who, 'identity-viewed', '', { auid: id }); return out;
  }
  // ---- ECO245: suspend or restore an ID, or one membership. Recent sign-in check is part of requirePlatformAdmin(sensitive). ----
  async function identitySetStatus(request) {
    const who = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const id = str(d.auid, 20).toUpperCase(); if (!AUID.test(id)) throw bad('Enter a valid AZIZ ID.');
    const to = d.status; if (!['active', 'suspended'].includes(to)) throw bad('Choose active or suspended.'); const note = str(d.note, 300);
    const reg = db.doc('auidRegistry/' + id); const s = await reg.get(); if (!s.exists) throw new HttpsError('not-found', 'No such ID.'); if (s.data().type !== 'teacher') throw bad('Only teacher IDs can be suspended here. Use the institution screen for centres.');
    const before = s.data().status || 'active'; if (before === to) return { ok: true, unchanged: true, status: to };
    await reg.update({ status: to, statusChangedMs: clock(), statusChangedBy: who.uid }); await db.doc('teacherProfiles/' + s.data().uid).set({ suspended: to === 'suspended' }, { merge: true });
    await db.doc('teacherInviteAudit/' + newId('TE')).set({ event: to === 'suspended' ? 'id-suspended' : 'id-restored', teacherUid: s.data().uid, scope: '', scopeId: '', actor: who.uid, atMs: clock() });
    await audit(who, 'identity-' + (to === 'suspended' ? 'suspended' : 'restored'), note, { auid: id, before, after: to }); return { ok: true, status: to };
  }
  async function membershipSetState(request) {
    const who = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const id = str(d.auid, 20).toUpperCase(); const scopeId = str(d.scopeId, 60); const to = d.state;
    if (!AUID.test(id) || !/^[A-Za-z0-9_-]{1,60}$/.test(scopeId)) throw bad('Enter a valid ID and place.'); if (!['suspended', 'active'].includes(to)) throw bad('Choose suspended or active.');
    const reg = await db.doc('auidRegistry/' + id).get(); if (!reg.exists || reg.data().type !== 'teacher') throw new HttpsError('not-found', 'No such teacher ID.'); const uid = reg.data().uid; const ref = db.doc('identityMemberships/' + uid + '_' + scopeId); const note = str(d.note, 300);
    return db.runTransaction(async (tx) => {
      const m = await tx.get(ref); if (!m.exists) throw new HttpsError('not-found', 'That membership does not exist.'); const st = MS.stateOf(m.data(), clock());
      if (!['active', 'notice', 'suspended'].includes(st)) throw new HttpsError('failed-precondition', 'That membership has already ended.'); if (st === to || (to === 'active' && st === 'notice')) return { ok: true, unchanged: true, state: st };
      tx.update(ref, to === 'suspended' ? { status: 'suspended', suspendedMs: clock(), suspendedBy: who.uid } : { status: 'active', active: true, restoredMs: clock() });
      tx.set(db.doc('teacherInviteAudit/' + newId('TE')), { event: to === 'suspended' ? 'suspended' : 'restored', scope: m.data().scope, scopeId, teacherUid: uid, actor: who.uid, atMs: clock() }); return { ok: true, state: to, before: st };
    }).then(async (out) => { if (!out.unchanged) await audit(who, 'membership-' + (to === 'suspended' ? 'suspended' : 'restored'), note, { auid: id, scopeId }); return out; });
  }
  // ---- ECO250: invitation and membership history (the same log the institutions write) ----
  async function auditHistory(request) {
    await requirePlatformAdmin(request); const d = request.data || {}; let q; const scopeId = str(d.scopeId, 60); const id = str(d.auid, 20).toUpperCase();
    if (id) { if (!AUID.test(id)) throw bad('Enter a valid AZIZ ID.'); const reg = await db.doc('auidRegistry/' + id).get(); if (!reg.exists || reg.data().type !== 'teacher') throw new HttpsError('not-found', 'No such teacher ID.'); q = db.collection('teacherInviteAudit').where('teacherUid', '==', reg.data().uid); }
    else if (/^[A-Za-z0-9_-]{1,60}$/.test(scopeId)) q = db.collection('teacherInviteAudit').where('scopeId', '==', scopeId); else throw bad('Give a teacher ID or a place.');
    const snap = await q.limit(200).get(); return { events: snap.docs.map((x) => ({ id: x.id, event: x.data().event, scope: x.data().scope || '', scopeId: x.data().scopeId || '', actor: x.data().actor === 'system' ? 'system' : 'user ' + String(x.data().actor || '').slice(0, 6), atMs: Number(x.data().atMs || 0) })).sort((a, b) => b.atMs - a.atMs).slice(0, 100) };
  }
  // ---- ECO252: consent and privacy counts. Counts only. ----
  async function privacySummary(request) {
    await requirePlatformAdmin(request); const c = await db.collection('teacherPortfolioConsent').limit(5001).get(); const now = clock(); let selected = 0; let workplaces = 0;
    for (const x of c.docs.slice(0, 5000)) { if (x.data().mode === 'selected') selected++; if (x.data().showWorkplaces === true) workplaces++; }
    const sh = await db.collection('passportShares').limit(5001).get(); const live = sh.docs.slice(0, 5000).filter((x) => x.data().revoked !== true && x.data().expiresMs > now).length;
    const req = await db.collection('employmentCertRequests').limit(5001).get(); const pend = req.docs.slice(0, 5000).filter((x) => x.data().status === 'pending').length;
    return { consent: { recorded: Math.min(c.size, 5000), sharingWithSelectedPlaces: selected, showingWorkplaces: workplaces }, passportLinksActive: live, certificateRequestsPending: pend, truncated: c.size > 5000 };
  }
  // ---- ECO276: the reviewed warning level. The limits come from the Free plan screen. ----
  async function fairUse(request) {
    const who = await requirePlatformAdmin(request); const d = request.data || {}; const ref = db.doc('platformConfig/fairUse'); const s = await ref.get(); const cur = s.exists ? s.data() : {};
    const limits = { tuition: toPolicy(await limitsOf('tuition')), coaching: toPolicy(await limitsOf('coaching')) };
    if (d.action !== 'set') return { warnPct: cleanWarn(undefined, cur.warnPct).value, limits, version: cur.version || 0, reviewedBy: cur.reviewedBy || '', reviewedMs: cur.reviewedMs || 0, subscriptionRequired: false, history: cur.history || [] };
    const w = cleanWarn(d.warnPct, cur.warnPct); if (w.error) throw bad(w.error); const version = (cur.version || 0) + 1;
    const history = [{ version, atMs: clock(), by: who.email, warnPct: w.value, limits }, ...(cur.history || [])].slice(0, 20);
    await ref.set({ warnPct: w.value, version, reviewedBy: who.email, reviewedMs: clock(), history }); await audit(who, 'fair-use-reviewed', str(d.note, 300), { version, before: cur.warnPct || 80, after: w.value, limits }); return { ok: true, version, warnPct: w.value };
  }
  // ---- ECO248, ECO249, ECO273 to ECO275 ----
  async function resourceReport(request) {
    await requirePlatformAdmin(request); const fs = await db.doc('platformConfig/fairUse').get(); const policy = { tuition: toPolicy(await limitsOf('tuition')), coaching: toPolicy(await limitsOf('coaching')), warnPct: cleanWarn(undefined, fs.exists ? fs.data().warnPct : undefined).value };
    const snap = await db.collection('institutions').limit(5001).get(); const list = snap.docs.slice(0, 5000).map((x) => ({ id: x.id, name: x.data().name, type: x.data().type, planId: x.data().planId, usage: x.data().usage || {} }));
    const u = usageDoc ? await usageDoc() : null; const days = u && u.ok ? (u.days || []).slice(0, 30) : []; const sum = (k) => days.reduce((t, x) => t + (Number(x[k]) || 0), 0);
    return { ...resourceRows(list, policy), policy, project: { days: days.length, reads: sum('reads'), writes: sum('writes'), deletes: sum('deletes') }, notMeasured: ['Storage download (egress) per workspace', 'Live listener counts'], truncated: snap.size > 5000 };
  }
  async function registrationGrowth(request) {
    await requirePlatformAdmin(request); const now = clock(); const t = await db.collection('teacherProfiles').limit(10001).get(); const c = await db.collection('institutions').where('type', '==', 'coaching').limit(5001).get();
    const ms = (x) => (x.get && x.get('createdAt') && x.get('createdAt').toMillis ? x.get('createdAt').toMillis() : 0); const mine = (x) => (x.data().createdAt && x.data().createdAt.toMillis ? x.data().createdAt.toMillis() : 0);
    return { teachers: monthly(t.docs.slice(0, 10000).map(mine).filter(Boolean), now, 12), coaching: monthly(c.docs.slice(0, 5000).map(mine).filter(Boolean), now, 12), totals: { teachers: Math.min(t.size, 10000), coaching: Math.min(c.size, 5000) }, truncated: t.size > 10000 || c.size > 5000, now };
  }
  // ---- ECO280 to ECO285: the closed-beta record ----
  async function pilot(request) {
    const who = await requirePlatformAdmin(request); const d = request.data || {}; const ref = db.doc('platformConfig/pilot'); const s = await ref.get(); const p = s.exists ? s.data() : { workspaceIds: [], defects: [], feedback: [] };
    const act = d.action; let changed = ''; let detail = {};
    if (act === 'select') { const ids = (Array.isArray(d.workspaceIds) ? d.workspaceIds : []).map((x) => str(x, 60)).filter((x) => /^[A-Za-z0-9_-]{3,60}$/.test(x)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 30);
      const school = d.schoolId ? str(d.schoolId, 60) : ''; if (school && !(await db.doc('schools/' + school).get()).exists) throw bad('That school was not found.'); for (const id of ids) if (!(await db.doc('institutions/' + id).get()).exists) throw bad('Workspace ' + id + ' was not found.');
      p.schoolId = school; p.workspaceIds = ids; changed = 'pilot-selected'; detail = { schoolId: school, workspaces: ids.length }; }
    else if (act === 'feedback') { if ((p.feedback || []).length >= 200) throw bad('The feedback list is full.'); const text = str(d.text, 500); const steps = str(d.steps, 500); if (text.length < 5) throw bad('Say what happened.'); if (steps.length < 5) throw bad('Write the steps to repeat it, so it can be reproduced.');
      const area = AREAS.includes(d.area) ? d.area : 'other'; const sev = SEVERITY.includes(d.severity) ? d.severity : 'medium'; const id = 'FB-' + newId('').slice(-8); p.feedback = [...(p.feedback || []), { id, area, text, steps, severity: sev, atMs: clock(), by: who.email }];
      if (d.defect === true) { p.defects = [...(p.defects || []), { id: 'DF-' + id.slice(3), title: text.slice(0, 80), severity: sev, status: 'open', feedbackId: id, openedMs: clock() }].slice(-200); } changed = 'pilot-feedback'; detail = { id, area, severity: sev }; }
    else if (act === 'defect') { const df = (p.defects || []).find((x) => x.id === d.id); if (!df) throw new HttpsError('not-found', 'No such defect.'); if (!DEFECT_STATUS.includes(d.status)) throw bad('Choose open, fixed, retested or wont-fix.');
      if (d.status === 'retested' && df.status !== 'fixed' && df.status !== 'retested') throw bad('A defect must be fixed before it is retested.'); df.status = d.status; df.updatedMs = clock(); if (d.status === 'retested') df.retestedMs = clock(); changed = 'pilot-defect'; detail = { id: df.id, status: d.status }; }
    else if (act === 'baseline') { const b = d.baseline || {}; const pct = (v) => (typeof v === 'number' && v >= 0 && v <= 100 ? v : null); const pos = (v) => (typeof v === 'number' && v >= 0 && v < 1e9 ? v : null);
      p.baseline = { crashFreePct: pct(b.crashFreePct), p95LoadMs: pos(b.p95LoadMs), costPerWorkspaceInr: pos(b.costPerWorkspaceInr), recordedMs: clock(), by: who.email }; changed = 'pilot-baseline'; detail = p.baseline; }
    else if (act === 'accept') { p.acceptance = { accepted: d.accepted === true, note: str(d.note, 300), atMs: clock(), by: who.email }; changed = 'pilot-acceptance'; detail = { accepted: d.accepted === true }; }
    else if (act !== 'get') throw bad('Unknown action.');
    if (changed) { await ref.set(p); await audit(who, changed, '', detail); }
    return { pilot: p, recommendation: recommend(p) };
  }
  // ---- ECO253, ECO294: which settings exist and what version they are at, without any secret value ----
  async function configCheck(request, secretsPresent) {
    await requirePlatformAdmin(request); const docs = ['membershipLimits', 'fairUse', 'pilot', 'migration']; const out = {};
    for (const n of docs) { const s = await db.doc('platformConfig/' + n).get(); out[n] = s.exists ? { present: true, version: s.data().version || 0 } : { present: false, version: 0 }; }
    const secrets = {}; for (const [k, fn] of Object.entries(secretsPresent || {})) { try { const v = fn(); secrets[k] = typeof v === 'string' && v.length > 0 ? 'set' : 'missing'; } catch { secrets[k] = 'missing'; } }
    const mig = await db.doc('platformConfig/migration').get();
    return { config: out, secrets, productionMigrationApproved: mig.exists && mig.data().productionApproved === true, at: clock() };
  }
  return { identityDirectory, identityDetail, identitySetStatus, membershipSetState, auditHistory, privacySummary, fairUse, resourceReport, registrationGrowth, pilot, configCheck };
}
module.exports = { AUID, cleanWarn, toPolicy, resourceRows, monthly, recommend, makeMark5Api };
