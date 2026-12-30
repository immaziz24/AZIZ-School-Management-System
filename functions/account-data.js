'use strict';
// Account Centre Mark 04 (ACC102-ACC129): data controls, privacy and legal, AZIZ One (website side).
// Requests go into the existing privacy request list (platformPrivacyRequests) that the Super Admin already works through,
// with its 30-day due date and the rule that a deletion is closed only after kept records (fees, audit trail) are checked.
// Nothing here deletes a school, a fee, a payment or an invoice: personal deletion never reaches institution records.
const SCHOOL_RE = /^[a-z][a-z0-9-]{2,29}$/;
const DAY = 86400000;
const CONSENT_VERSION = '2026-12-25'; // the wording of the optional choices below; a change makes a new version
const line = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const msOf = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : Number(t) || 0);

// Which school records each area of an institution export takes from the school's nightly copy (ACC111).
const ORG_AREAS = {
  students: ['students', 'enrollments', 'studentHistory', 'alumni'],
  guardians: ['familyAccess'],
  teachers: ['staffDirectory', 'classTeachers', 'teacherClasses', 'teacherSlots'],
  staff: ['members', 'staffAttendance', 'leaveRequests', 'departments'],
  attendance: ['attendance'],
  academic: ['academicYears', 'classes', 'sections', 'subjects', 'classSubjects', 'exams', 'marks', 'timetable', 'homework', 'syllabus', 'lessonPlans', 'calendar'],
  finance: ['feeStructures', 'payments', 'concessions', 'expenses', 'sales', 'payroll'],
  documents: ['certificates', 'staffDocuments'],
};
const ORG_AREA_NAMES = { students: 'Students', guardians: 'Parents and guardians (family access)', teachers: 'Teachers', staff: 'Staff and their attendance', attendance: 'Student attendance', academic: 'Classes, exams and marks', finance: 'Fees, payments and expenses', documents: 'Certificates and document records' };
const ORG_MAX_BYTES = 7 * 1024 * 1024;

// ACC105 and ACC106: what a deletion or deactivation would do, worked out from the person's places. Pure.
function impactOf(ws) {
  const list = Array.isArray(ws) ? ws : []; const blockers = []; const keeps = [];
  const student = list.length > 0 && list.every((w) => w.kind === 'family' && w.relation === 'student');
  if (student) blockers.push('A student account is closed by the parent or the school, not by the student. Ask your parent or school office.');
  for (const w of list) {
    if (w.kind === 'admin') blockers.push('This account is an AZIZ Super Admin. Hand the role to someone else first.');
    if (w.kind === 'school' && w.role === 'owner') { blockers.push('You own ' + w.name + '. Ownership has to move to someone else first (AZIZ support helps), so the school is never left without an owner.'); keeps.push(w.name + ': every school record, invoice and payment stays with the school.'); }
    else if (w.kind === 'tuition' || w.kind === 'coaching') { blockers.push('You own ' + w.name + '. Close or hand over the ' + w.kind + ' first.'); }
    else if (w.kind === 'school') keeps.push(w.name + ': what you did as ' + (w.roleName || w.role) + ' (attendance you marked, marks you entered, notices you sent) stays with the school, shown without your personal details where the law allows.');
    else if (w.kind === 'family') keeps.push(w.name + ': your child\'s school records (fees paid, attendance, marks, certificates) belong to the school and stay.');
  }
  return {
    blockers: [...new Set(blockers)], keeps: [...new Set(keeps)],
    removes: ['Your sign-in (email, password, passkeys, two-step app)', 'Your personal profile: name, photo, mobile, short bio', 'Your settings, theme, language, notification choices and devices list'],
    student,
  };
}

function cleanConsents(d) {
  const x = d && typeof d === 'object' ? d : {};
  return { marketing: x.marketing === true, earlyAccess: x.earlyAccess === true, analytics: false };
}

function makeAccountData(deps) {
  const { db, Timestamp, HttpsError, getAuth, workspacesOf, requireRecentSignIn, revokeAll, record, accessAudit, newPrivacyId, privacyDueMs,
    privacyAckMs = (ms) => ms + 48 * 3600000, privacyLegalMs = (ms) => ms + 90 * 86400000, privacyRoute = (f) => (f === 'person' ? 'aziz' : 'with-school'),
    legalVersions, retention, latestBackup, legalHoldOn, businessConfig, nowMs = () => Date.now() } = deps;
  // LC-018 to LC-020 (policies.js): the acceptance ledger. Without it (older tests) nothing extra is written.
  const policies = deps.policies || null; const ledger = async (entries) => { if (policies) { try { await policies.ledgerAdd(entries); } catch (e) { /* the main record is already saved */ } } };
  const bad = (m) => new HttpsError('invalid-argument', m);
  const no = (m) => new HttpsError('failed-precondition', m);
  const need = (request) => { if (!request.auth || !request.auth.uid) throw new HttpsError('unauthenticated', 'Sign in first.'); return request.auth.uid; };
  const one = async (path) => { const s = await db.doc(path).get(); return s.exists ? s.data() : null; };
  const confirmOrRefuse = (d) => { if (d.confirmed !== true) throw no('Tick the box to confirm first.'); };
  const emailOf = (request) => String((request.auth && request.auth.token && request.auth.token.email) || '');

  // A request in the existing privacy list. family 'person' means the person's own AZIZ account (tenantId = their account).
  async function addRequest(request, kind, fields) {
    const uid = need(request); const id = newPrivacyId(); const now = Timestamp.fromMillis(nowMs());
    const rec = { kind, family: fields.family || 'person', tenantId: fields.tenantId || uid, requesterType: fields.requesterType || 'other', subjectRef: line(fields.subjectRef || ('account ' + uid.slice(0, 8)), 120),
      summary: line(fields.summary, 500), status: fields.status || 'received', createdAt: now, createdBy: uid, createdByUid: uid, createdByEmail: emailOf(request), source: 'account-centre', dueAtMs: privacyDueMs(now.toMillis()),
      ackDueAtMs: privacyAckMs(now.toMillis()), legalDueAtMs: privacyLegalMs(now.toMillis()), route: privacyRoute(fields.family || 'person'), ...(fields.extra || {}),
      events: [{ status: fields.status || 'received', atMs: now.toMillis(), by: emailOf(request) || 'the person', note: fields.note || 'Sent from the Account Centre' }] };
    // LC-012: a request about a school's records is done together with the school, so the school owner is told in the AZIZ inbox
    // (kind, request number and due date only: never the child's or the parent's name).
    const tellSchool = rec.family === 'school' && rec.status !== 'completed' && /^[a-z][a-z0-9-]{2,29}$/.test(String(rec.tenantId)) ? 'schools/' + rec.tenantId + '/platformInbox/privacy-' + id : '';
    if (tellSchool) rec.schoolToldAtMs = now.toMillis();
    await db.runTransaction(async (tx) => { tx.set(db.doc('platformPrivacyRequests/' + id), rec); accessAudit(tx, uid, emailOf(request), 'privacy-request-' + kind, rec.family === 'school' ? rec.tenantId : '', 'Privacy ' + kind + ' request from the Account Centre', { requestId: id, family: rec.family });
      if (tellSchool) tx.set(db.doc(tellSchool), { kind: 'privacy', title: 'Privacy request ' + id + ' (' + (KIND_WORD[kind] || kind) + ')', body: (rec.onBehalfOf === 'child' ? 'A parent or guardian of a student' : 'A member of your school') + ' sent a ' + (KIND_WORD[kind] || kind) + ' request about records your school keeps. AZIZ will contact you to handle it together; it must be answered by ' + new Date(rec.dueAtMs + 330 * 60000).toISOString().slice(0, 10).split('-').reverse().join('-') + '. Please do not delete the records in question until then.', at: now, requestId: id }); });
    return { id, dueAtMs: rec.dueAtMs, ackDueAtMs: rec.ackDueAtMs, route: rec.route };
  }
  const KIND_WORD = { access: 'copy of data', correction: 'correction', deletion: 'deletion', grievance: 'privacy complaint', deactivation: 'account switch-off' };
  // LC-012: a parent or guardian asks for their child. Accepted only when the school's family link for this account is active and is a parent
  // link (not the student's own), so the guardian authority is checked by AZIZ, not taken on trust. The request is handled with the school.
  async function childRequest(request) {
    const uid = need(request); const d = request.data || {}; const kind = String(d.kind || '');
    if (!['access', 'correction', 'deletion', 'grievance'].includes(kind)) throw bad('Choose what you need: a copy, a correction, deletion or a complaint.');
    const ws = await workspacesOf(uid); const w = ws.find((x) => x.key === String(d.key || ''));
    if (!w || w.kind !== 'family') throw new HttpsError('permission-denied', 'Choose your child\'s school.');
    if (w.relation === 'student') throw no('A student asks through a parent or the school office.');
    const link = await one('schools/' + w.id + '/familyAccess/' + uid);
    if (!link || link.active === false || link.relation === 'student' || !link.studentId) throw no('Your parent access to this school is not active. Ask the school office.');
    if (d.guardianConfirm !== true) throw no('Confirm that you are this child\'s parent or legal guardian.');
    const details = line(d.details, 400); if (details.length < 10) throw bad('Describe what you need (at least 10 characters).');
    const open = await db.collection('platformPrivacyRequests').where('createdByUid', '==', uid).where('kind', '==', kind).limit(20).get();
    if (open.docs.some((x) => x.data().onBehalfOf === 'child' && x.data().tenantId === w.id && ['received', 'verified', 'in-progress'].includes(x.data().status))) throw no('You already have an open request of this kind for your child at this school. Its progress is shown below.');
    return addRequest(request, kind, { family: 'school', tenantId: w.id, requesterType: 'guardian', subjectRef: 'student ' + String(link.studentId).slice(0, 60),
      summary: 'For my child at ' + w.name + ' (' + (KIND_WORD[kind] || kind) + '): ' + details, note: 'Parent link checked by AZIZ: active parent access to this student',
      extra: { onBehalfOf: 'child', guardianVerified: true, studentId: String(link.studentId).slice(0, 60) } });
  }
  const requesterOf = (w) => (!w ? 'other' : w.kind === 'family' ? (w.relation === 'student' ? 'student' : 'guardian') : w.role === 'owner' ? 'owner' : 'staff');

  // ---------- Phase 10 ----------
  async function overview(request) {
    const uid = need(request);
    const [ws, reqs, cons, ret, user] = await Promise.all([workspacesOf(uid), db.collection('platformPrivacyRequests').where('createdByUid', '==', uid).limit(30).get().catch(() => ({ docs: [] })), one('accountConsents/' + uid), retention(), getAuth().getUser(uid)]);
    const now = nowMs();
    const requests = reqs.docs.map((x) => ({ id: x.id, ...x.data() })).sort((a, z) => msOf(z.createdAt) - msOf(a.createdAt)).map((r) => {
      const open = ['received', 'verified', 'in-progress'].includes(r.status);
      return { id: r.id, kind: r.kind, status: r.status, summary: r.summary || '', createdAtMs: msOf(r.createdAt), dueAtMs: r.dueAtMs || 0, overdue: open && now > (r.dueAtMs || 0), route: r.route || privacyRoute(r.family || 'person'), forChild: r.onBehalfOf === 'child', legalDueAtMs: r.legalDueAtMs || 0, canWithdraw: r.status === 'received' && r.kind !== 'deactivation',
        events: (Array.isArray(r.events) ? r.events : []).slice(-10).map((e) => ({ status: e.status, atMs: e.atMs, note: line(e.note, 300) })) };
    });
    const c = cons || {};
    return {
      requests, impact: impactOf(ws), workspaces: ws.map((w) => ({ key: w.key, kind: w.kind, name: w.name, role: w.role || w.relation || '', roleName: w.roleName || '' })),
      consents: { marketing: c.marketing === true, earlyAccess: c.earlyAccess === true, version: c.version || '', atMs: msOf(c.at), current: CONSENT_VERSION, history: (Array.isArray(c.history) ? c.history : []).slice(-10) },
      retention: ret, email: user.email || '',
    };
  }
  // ACC102: everything AZIZ keeps about the person's own account, as one file. Built on request and sent straight back; nothing is stored, so there is no link that could be passed on.
  async function exportMine(request) {
    const uid = need(request); requireRecentSignIn(request);
    const [user, prof, prefs, notify, cons, ws, ids, devices, keys, rec, events] = await Promise.all([getAuth().getUser(uid), one('accountProfiles/' + uid), one('userPrefs/' + uid), one('notifyPrefs/' + uid), one('accountConsents/' + uid), workspacesOf(uid),
      db.collection('auidOwners').where('uid', '==', uid).limit(20).get().catch(() => ({ docs: [] })), db.collection('authDevices').where('uid', '==', uid).limit(50).get().catch(() => ({ docs: [] })),
      db.collection('authPasskeys').where('uid', '==', uid).limit(20).get().catch(() => ({ docs: [] })), one('accountRecovery/' + uid), db.collection('authEvents').where('uid', '==', uid).limit(300).get().catch(() => ({ docs: [] }))]);
    const strip = (o, drop) => { const x = { ...(o || {}) }; for (const k of drop) delete x[k]; for (const [k, v] of Object.entries(x)) if (v && typeof v.toDate === 'function') x[k] = v.toDate().toISOString(); return x; };
    const out = {
      about: 'Your AZIZ account, exported ' + new Date(nowMs()).toISOString() + '. School records (attendance, marks, fees) belong to each school; ask the school for them.',
      account: { uid, email: user.email || '', emailVerified: !!user.emailVerified, createdAt: user.metadata && user.metadata.creationTime, lastSignIn: user.metadata && user.metadata.lastSignInTime, signInMethods: (user.providerData || []).map((p) => p.providerId), twoStepApps: ((user.multiFactor && user.multiFactor.enrolledFactors) || []).length },
      profile: strip(prof, ['rev']), settings: strip(prefs, []), notificationChoices: strip(notify, []), optionalChoices: strip(cons, []),
      aziz_ids: ids.docs.map((d) => ({ auid: d.data().auid, type: d.data().type })),
      places: ws.map((w) => ({ name: w.name, kind: w.kind, role: w.roleName || w.role || w.relation || '' })),
      devices: devices.docs.map((d) => ({ label: d.data().label, firstSeen: new Date(Number(d.data().first) || 0).toISOString(), lastSeen: new Date(Number(d.data().last) || 0).toISOString(), signedOut: d.data().revoked === true })),
      passkeys: keys.docs.map((d) => ({ label: d.data().label || 'Passkey' })), recoveryEmail: rec && rec.verified ? rec.email : '',
      signInHistory: events.docs.map((d) => d.data()).sort((a, z) => (Number(z.at) || 0) - (Number(a.at) || 0)).map((e) => ({ what: e.kind, device: e.device || '', network: e.ip || '', at: new Date(Number(e.at) || 0).toISOString() })),
    };
    try { await record(uid, 'data-export', ''); } catch { /* the export still goes */ }
    const body = JSON.stringify(out, null, 2);
    return { ok: true, fileName: 'aziz-account-' + new Date(nowMs()).toISOString().slice(0, 10) + '.json', base64: Buffer.from(body, 'utf8').toString('base64') };
  }
  // ACC103: sign-in and security events as a spreadsheet file. Networks are already shortened (49.37.x.x) when stored.
  async function activityCsv(request) {
    const uid = need(request); const snap = await db.collection('authEvents').where('uid', '==', uid).limit(500).get();
    const cell = (v) => { const s = String(v ?? ''); const t = /^[=+\-@\t\r]/.test(s) ? "'" + s : s; return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const rows = snap.docs.map((d) => d.data()).sort((a, z) => (Number(z.at) || 0) - (Number(a.at) || 0)).map((e) => [new Date((Number(e.at) || 0) + 330 * 60000).toISOString().slice(0, 16).replace('T', ' '), e.kind, e.method || '', e.device || '', e.ip || ''].map(cell).join(','));
    const body = ['Time (India),What,How,Device,Network (shortened)', ...rows].join('\r\n');
    return { ok: true, fileName: 'aziz-account-activity.csv', base64: Buffer.from('\ufeff' + body, 'utf8').toString('base64'), rows: rows.length };
  }
  // ACC104: fields the person owns are changed directly in the profile; anything a school keeps goes to that school's review.
  async function correction(request) {
    const uid = need(request); const d = request.data || {}; const ws = await workspacesOf(uid);
    const what = line(d.what, 120); const wanted = line(d.wanted, 300);
    if (what.length < 3 || wanted.length < 3) throw bad('Say which detail is wrong and what it should be.');
    const w = d.key ? ws.find((x) => x.key === String(d.key)) : null; if (d.key && !w) throw new HttpsError('permission-denied', 'You are not part of that place.');
    const fam = w && (w.kind === 'school' || w.kind === 'family') ? 'school' : w && (w.kind === 'tuition' || w.kind === 'coaching') ? w.kind : 'person';
    return addRequest(request, 'correction', { family: fam, tenantId: fam === 'person' ? uid : w.id, requesterType: requesterOf(w), summary: 'Correct "' + what + '" to "' + wanted + '"' + (w ? ' at ' + w.name : '') });
  }
  async function deletionRequest(request) {
    const uid = need(request); requireRecentSignIn(request); const d = request.data || {}; confirmOrRefuse(d);
    const ws = await workspacesOf(uid); const imp = impactOf(ws); if (imp.blockers.length) throw no(imp.blockers[0]);
    const open = await db.collection('platformPrivacyRequests').where('createdByUid', '==', uid).where('kind', '==', 'deletion').limit(10).get();
    if (open.docs.some((x) => ['received', 'verified', 'in-progress'].includes(x.data().status))) throw no('A deletion request is already open. Its progress is shown below.');
    const r = await addRequest(request, 'deletion', { requesterType: requesterOf(ws[0]), summary: 'Delete my AZIZ account (personal data only). Reason: ' + (line(d.reason, 200) || 'not given'), note: 'Sent from the Account Centre after the impact preview' });
    try { await record(uid, 'deletion-requested', ''); } catch { /* recorded in the request anyway */ }
    return { ok: true, ...r };
  }
  // ACC106: switches personal sign-in off now and signs out every device. School records stay. Coming back goes through AZIZ support.
  async function deactivate(request) {
    const uid = need(request); requireRecentSignIn(request); const d = request.data || {}; confirmOrRefuse(d);
    const ws = await workspacesOf(uid); const imp = impactOf(ws); if (imp.blockers.length) throw no(imp.blockers[0]);
    const r = await addRequest(request, 'deactivation', { requesterType: requesterOf(ws[0]), status: 'completed', summary: 'Account deactivated by the person. To come back: write to AZIZ support from the sign-in email; support checks it is you first.', note: 'Done at once from the Account Centre' });
    try { await record(uid, 'account-deactivated', ''); } catch { /* the request is the record */ }
    await getAuth().updateUser(uid, { disabled: true }); try { await revokeAll(uid); } catch { /* the account is already off */ }
    return { ok: true, id: r.id };
  }
  async function withdraw(request) {
    const uid = need(request); const id = String((request.data || {}).id || ''); if (!/^P-[A-Z0-9]{6,24}$/.test(id)) throw bad('Unknown request.');
    return db.runTransaction(async (tx) => {
      const ref = db.doc('platformPrivacyRequests/' + id); const s = await tx.get(ref); if (!s.exists || s.data().createdByUid !== uid) throw new HttpsError('not-found', 'Unknown request.');
      const x = s.data(); if (x.status !== 'received') throw no('AZIZ has already started on this request. Write to support to stop it.');
      tx.update(ref, { status: 'rejected', events: [...(x.events || []), { status: 'rejected', atMs: nowMs(), by: emailOf(request), note: 'Withdrawn by the person who asked' }].slice(-40) });
      accessAudit(tx, uid, emailOf(request), 'privacy-request-withdrawn', '', 'Withdrawn from the Account Centre', { requestId: id }); return { ok: true };
    });
  }
  // ACC108 and ACC109: optional choices kept apart from contract acceptances, each with the wording version and a history.
  async function consentSave(request) {
    const uid = need(request); const next = cleanConsents((request.data || {}).consents); const changesOf = { list: [] };
    await db.runTransaction(async (tx) => {
      const ref = db.doc('accountConsents/' + uid); const nref = db.doc('notifyPrefs/' + uid); const [s, n] = [await tx.get(ref), await tx.get(nref)]; const old = s.exists ? s.data() : {};
      const changes = ['marketing', 'earlyAccess'].filter((k) => (old[k] === true) !== next[k]).map((k) => ({ what: k, on: next[k], atMs: nowMs(), version: CONSENT_VERSION })); changesOf.list = changes;
      tx.set(ref, { ...next, version: CONSENT_VERSION, at: Timestamp.fromMillis(nowMs()), history: [...(Array.isArray(old.history) ? old.history : []), ...changes].slice(-50) });
      // Saying no to AZIZ news switches it off on every channel at once (opting in is done in Notifications, channel by channel).
      if (!next.marketing) { const p = n.exists ? n.data() : { cats: {} }; const cats = { ...(p.cats || {}), announcements: { inapp: false, push: false, email: false } }; tx.set(nref, { ...p, cats, rev: (Number(p.rev) || 0) + 1, at: Timestamp.fromMillis(nowMs()) }); }
    });
    const old2 = changesOf.list; await ledger(old2.map((c) => ({ uid, email: emailOf(request), workspaceId: 'self', workspaceName: 'Own account', policyType: c.what === 'marketing' ? 'marketing' : 'early-access', action: c.on ? 'consent' : 'withdraw', acceptanceKey: CONSENT_VERSION, capacity: 'personal', atMs: c.atMs })));
    return { ok: true, consents: { ...next, version: CONSENT_VERSION } };
  }
  async function orgExportInfo(request) {
    const uid = need(request); const d = request.data || {}; const ws = await workspacesOf(uid);
    const w = ws.find((x) => x.key === String(d.key || '') && x.kind === 'school' && x.role === 'owner'); if (!w) throw new HttpsError('permission-denied', 'Only the school owner can export school data.');
    const b = await latestBackup(w.id, false); return { key: w.key, name: w.name, backupDate: b ? b.date : '', areas: Object.entries(ORG_AREA_NAMES).map(([id, name]) => ({ id, name })), held: await legalHoldOn(w.id) };
  }
  // ACC111: the owner, a stated purpose, chosen areas only, from last night's copy of the school; sent straight back, never stored.
  async function orgExport(request) {
    const uid = need(request); requireRecentSignIn(request); const d = request.data || {}; confirmOrRefuse(d); const ws = await workspacesOf(uid);
    const w = ws.find((x) => x.key === String(d.key || '') && x.kind === 'school' && x.role === 'owner'); if (!w) throw new HttpsError('permission-denied', 'Only the school owner can export school data.');
    const purpose = line(d.purpose, 300); if (purpose.length < 10) throw bad('Say in a sentence what the export is for (at least 10 letters).');
    const areas = [...new Set((Array.isArray(d.areas) ? d.areas : []).map(String))].filter((a) => ORG_AREAS[a]); if (!areas.length) throw bad('Choose at least one area.');
    if (await legalHoldOn(w.id)) throw no('This school is under a legal hold, so exports are paused. AZIZ support can explain.');
    const b = await latestBackup(w.id, true); if (!b) throw no('There is no nightly copy of the school yet. Try again tomorrow.');
    const out = { school: w.name, schoolId: w.id, copyOf: b.date, purpose, exportedAt: new Date(nowMs()).toISOString(), exportedBy: emailOf(request), areas: {} };
    for (const a of areas) { out.areas[a] = {}; for (const c of ORG_AREAS[a]) if (Array.isArray(b.collections[c])) out.areas[a][c] = b.collections[c]; }
    const body = JSON.stringify(out); if (Buffer.byteLength(body) > ORG_MAX_BYTES) throw no('That is too large to download here (' + Math.round(Buffer.byteLength(body) / 1048576) + ' MB). Choose fewer areas, or ask AZIZ support for a full export.');
    await db.runTransaction(async (tx) => { accessAudit(tx, uid, emailOf(request), 'owner-data-export', w.id, purpose, { areas, copyOf: b.date }); });
    return { ok: true, fileName: 'aziz-' + w.id + '-export-' + b.date + '.json', base64: Buffer.from(body, 'utf8').toString('base64'), copyOf: b.date };
  }

  // ---------- Phase 11 ----------
  // ACC116 and ACC117: only acceptances AZIZ actually recorded, and whether a newer version needs accepting.
  async function legal(request) {
    const uid = need(request); const ws = await workspacesOf(uid); const v = legalVersions(); const accepted = [];
    for (const w of ws.filter((x) => x.kind === 'school' && x.role === 'owner').slice(0, 10)) {
      const c = await one('schools/' + w.id + '/registration/consent'); const reg = await one('schools/' + w.id + '/registration/main');
      if (c) accepted.push({ place: w.name, schoolId: w.id, scope: 'School owner agreement', terms: c.termsVersion || '', privacy: c.privacyVersion || '', atMs: msOf(c.at), current: c.termsVersion === v.terms && c.privacyVersion === v.privacy, canAccept: true });
      else accepted.push({ place: w.name, schoolId: w.id, scope: 'School owner agreement', terms: '', privacy: '', atMs: 0, current: false, pending: true, canAccept: true, required: !!(reg && reg.consent) });
    }
    for (const w of ws.filter((x) => (x.kind === 'tuition' || x.kind === 'coaching')).slice(0, 5)) {
      const i = await one('institutions/' + w.id); const c = i && i.consent;
      if (c) accepted.push({ place: w.name, scope: (w.kind === 'coaching' ? 'Coaching centre' : 'Tuition') + ' registration', terms: String(c.terms === true ? 'accepted' : c.terms || ''), privacy: String(c.privacy === true ? 'accepted' : c.privacy || ''), atMs: msOf(c.acceptedAt), current: null });
    }
    const mine = await one('accountLegal/' + uid);
    accepted.unshift(mine ? { place: 'Your own AZIZ account', scope: 'Terms and Privacy Policy', terms: mine.termsVersion || '', privacy: mine.privacyVersion || '', atMs: msOf(mine.at), current: mine.termsVersion === v.terms && mine.privacyVersion === v.privacy, personal: true }
      : { place: 'Your own AZIZ account', scope: 'Terms and Privacy Policy', terms: '', privacy: '', atMs: 0, current: false, pending: true, personal: true });
    const biz = await businessConfig();
    // LC-019: a student-only account is not asked to accept anything; owners and parents see what their workspace needs.
    const student = policies ? !policies.personalNeeds(ws).length : false;
    if (student) accepted.splice(0, 1, { place: 'Your own AZIZ account', scope: 'Terms and Privacy Policy', terms: '', privacy: '', atMs: 0, current: true, personal: true, student: true, note: 'Students are not asked to accept terms. Your school and your parent or guardian take care of this.' });
    const needs = [];
    if (policies) for (const w of ws.filter((x) => x.kind !== 'admin').slice(0, 12)) { const items = await policies.statusFor(uid, w).catch(() => []); if (items.length) needs.push({ key: w.key, name: w.name, kind: w.kind, items }); }
    const notices = policies && policies.notices ? await policies.notices().catch(() => []) : []; // LC-035: important changes still to come
    return { versions: v, accepted, student, needs, notices, policies: [
      { id: 'privacy', name: 'Privacy Policy', url: '/privacy-policy', version: v.privacy, updated: '24 December 2026' },
      { id: 'terms', name: 'Terms and Conditions', url: '/terms', version: v.terms, updated: '24 December 2026' },
      { id: 'refund', name: 'Refund and Cancellation Policy', url: '/refund-policy', updated: '24 December 2026', note: 'Covers what a school, tuition or coaching centre pays AZIZ. Fees that parents pay to a school follow that school\'s own rules.' },
      { id: 'delivery', name: 'Digital Service Delivery Policy', url: '/delivery-policy', updated: '24 December 2026' }],
    language: 'The policies are published in English. AZIZ does not have approved translations yet.', support: biz.supportEmail || 'support@azizschoolmanagementsystem.com', grievanceDays: 30 };
  }
  // ACC116: the person accepts the current Terms and Privacy Policy for their own account. Recorded with the versions and time, never filled in for them.
  async function acceptPolicies(request) {
    const uid = need(request); const d = request.data || {}; const v = legalVersions();
    if (policies && !policies.personalNeeds(await workspacesOf(uid)).length) throw no('A student does not need to accept the Terms. Your school and your parent or guardian take care of it.');
    if (d.terms !== true || d.privacy !== true) throw bad('Tick both boxes to accept.');
    if (d.termsVersion !== v.terms || d.privacyVersion !== v.privacy) throw no('The documents were updated. Reload and read them again.');
    await db.runTransaction(async (tx) => { const ref = db.doc('accountLegal/' + uid); const s = await tx.get(ref); const old = s.exists ? s.data() : {};
      tx.set(ref, { termsVersion: v.terms, privacyVersion: v.privacy, at: Timestamp.fromMillis(nowMs()), email: emailOf(request), history: [...(Array.isArray(old.history) ? old.history : []), { termsVersion: v.terms, privacyVersion: v.privacy, atMs: nowMs() }].slice(-20) });
      accessAudit(tx, uid, emailOf(request), 'account-policies-accepted', '', 'Accepted terms ' + v.terms + ' and privacy ' + v.privacy, {}); });
    await ledger([{ uid, email: emailOf(request), workspaceId: 'self', workspaceName: 'Own account', policyType: 'terms', action: 'accept', acceptanceKey: v.terms, capacity: 'personal', source: d.source },
      { uid, email: emailOf(request), workspaceId: 'self', workspaceName: 'Own account', policyType: 'privacy', action: 'acknowledge', acceptanceKey: v.privacy, capacity: 'personal', source: d.source }]);
    return { ok: true };
  }
  // ACC118: a privacy complaint goes to the same restricted list as other privacy requests.
  async function grievance(request) {
    const uid = need(request); const d = request.data || {}; const ws = await workspacesOf(uid);
    const summary = line(d.summary, 500); if (summary.length < 20) throw bad('Describe the problem in at least 20 letters.');
    const w = d.key ? ws.find((x) => x.key === String(d.key)) : null; if (d.key && !w) throw new HttpsError('permission-denied', 'You are not part of that place.');
    if (w && w.kind === 'family' && w.relation === 'student' && d.guardianAware !== true) throw no('For a student, a parent or guardian needs to know about this complaint. Tick the box once they do, or ask them to send it.');
    const fam = w && (w.kind === 'school' || w.kind === 'family') ? 'school' : w && (w.kind === 'tuition' || w.kind === 'coaching') ? w.kind : 'person';
    return addRequest(request, 'grievance', { family: fam, tenantId: fam === 'person' ? uid : w.id, requesterType: requesterOf(w), summary: 'Privacy complaint' + (w ? ' about ' + w.name : '') + ': ' + summary });
  }

  // ---------- Phase 12 ----------
  async function app(request) {
    const uid = need(request); const [biz, devs] = await Promise.all([businessConfig(), db.collection('authDevices').where('uid', '==', uid).limit(50).get().catch(() => ({ docs: [] }))]);
    const status = ['coming-soon', 'beta', 'available'].includes(biz.appStatus) ? biz.appStatus : 'coming-soon';
    const launchMs = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(biz.appLaunchAt || '')) ? Date.parse(biz.appLaunchAt + ':00+05:30') : 0;
    const url = status === 'available' && /^https:\/\/play\.google\.com\/[^\s]{5,180}$/.test(String(biz.appUrl || '')) ? biz.appUrl : '';
    const mobiles = devs.docs.map((d) => d.data()).filter((x) => /AZIZ One/i.test(String(x.label || '')) && x.revoked !== true).map((x) => ({ label: x.label, lastMs: Number(x.last) || 0, version: line(x.appVersion, 30), versionAtMs: Number(x.appVersionAt) || 0 }));
    const admin = (await workspacesOf(uid)).some((w) => w.kind === 'admin');
    return { name: biz.appName || 'AZIZ One', status, launchMs, serverNowMs: nowMs(), url, mobiles, admin };
  }

  const ACTIONS = { overview, childRequest, exportMine, activityCsv, correction, deletionRequest, deactivate, withdraw, consentSave, orgExportInfo, orgExport, legal, acceptPolicies, grievance, app, policyAccept: (request) => { if (!policies) throw no('Not available yet.'); return policies.accept(request); } };
  async function handle(request) {
    const a = String((request.data || {}).action || ''); if (!Object.prototype.hasOwnProperty.call(ACTIONS, a)) throw bad('Unknown action.');
    return ACTIONS[a](request);
  }
  return { handle };
}

module.exports = { makeAccountData, impactOf, cleanConsents, ORG_AREAS, ORG_AREA_NAMES, CONSENT_VERSION };
