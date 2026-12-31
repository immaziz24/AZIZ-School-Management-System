'use strict';
// AZIZ Exam Hub, Volume 01 Mark 01 (W005, W006, W008). Public catalogue counts and the Exam Hub registration.
// The browser only collects the form; the server checks every field, keeps the profile, and never lets a school, tuition or
// coaching account (or one half way through such a signup) become an aspirant. Origin and multi-product rules (Mark 02) build on this.

const EXAMS = { 'wb-anm-gnm': { id: 'wb-anm-gnm', name: 'WB ANM & GNM' } };
const LANGS = ['en']; // owner's decision 31 Dec 2026: Exam Hub is English only
const MODES = ['fullMock', 'subject', 'chapter', 'topic', 'previousYear', 'daily', 'live']; // counted kinds of published paper
const modes = require('./exam-modes');
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0, O, 1, I

const clean = (s, max) => String(s == null ? '' : s).replace(/[<>\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

// Pure check of the registration form. Returns { ok, value } or { ok:false, errors }.
function checkForm(d, nowYear) {
  const e = {}; const v = {};
  v.displayName = clean(d.displayName, 60); if (v.displayName.length < 2) e.displayName = 'Enter your name (at least 2 letters).';
  v.targetExam = String(d.targetExam || ''); if (!EXAMS[v.targetExam]) e.targetExam = 'Choose the exam you are preparing for.';
  v.examYear = Number(d.examYear); if (!Number.isInteger(v.examYear) || v.examYear < nowYear || v.examYear > nowYear + 2) e.examYear = 'Choose the year you will sit the exam.';
  v.language = String(d.language || 'en'); if (!LANGS.includes(v.language)) e.language = 'Exam Hub is in English only.';
  v.district = clean(d.district, 40);
  v.mobile = String(d.mobile || '').replace(/[\s()-]/g, ''); if (v.mobile && !/^\+91[6-9][0-9]{9}$/.test(v.mobile)) e.mobile = 'Enter a 10-digit Indian mobile number, or leave it empty.';
  v.alertFirstPaper = d.alertFirstPaper === true;
  if (d.examOnlyAcknowledged !== true) e.examOnlyAcknowledged = 'Please confirm that this account is for Exam Hub only.';
  if (d.termsAccepted !== true) e.termsAccepted = 'Accept the Terms and the Privacy policy to continue.';
  return Object.keys(e).length ? { ok: false, errors: e } : { ok: true, value: v };
}

function newAspirantId(rand) { let s = 'EXM'; for (let i = 0; i < 8; i++) s += ALPHABET[rand(ALPHABET.length)]; return s; }

const view = (p) => p ? { aspirantId: p.aspirantId, displayName: p.displayName, targetExams: p.targetExams || [], activeExam: p.activeExam || (p.targetExams || [])[0] || 'wb-anm-gnm',
  examYear: p.examYear, language: p.language, district: p.district || '', mobile: p.mobile || '', alertFirstPaper: !!(p.alerts && p.alerts.firstPaper),
  origin: p.origin || 'exam', role: 'Exam aspirant', plan: 'Free basic access', syllabus: p.syllabus || {} } : null;
const stats = require('./exam-stats');
const SYL_KEYS = stats.SUBJECTS.map(([k]) => k);

function makeExamHub(deps) {
  const { db, HttpsError, Timestamp, workspacesOf, randomInt, policy, now = () => Date.now() } = deps;

  async function publishedCounts(examId) {
    const out = { total: 0 }; for (const m of MODES) out[m] = 0;
    try {
      const snap = await db.collection('paperVersions').where('examId', '==', examId).where('status', '==', 'published').limit(500).get();
      for (const d of snap.docs) { const m = String(d.data().mode || ''); if (m in out) out[m] += 1; out.total += 1; }
    } catch { /* no papers yet */ }
    return out;
  }

  async function catalogue() {
    const exams = [];
    for (const x of Object.values(EXAMS)) exams.push({ ...x, published: await publishedCounts(x.id) });
    return { exams, checkoutOpen: false }; // W008 / W095: no purchase while nothing is published and no plan is set
  }

  async function me(request) {
    if (!request.auth) return { signedIn: false };
    const p = await db.doc('examProfiles/' + request.auth.uid).get();
    if (p.exists) return { signedIn: true, profile: view(p.data()) };
    const ws = await workspacesOf(request.auth.uid); const origin = policy ? await policy.originOf(request.auth.uid) : null;
    return { signedIn: true, profile: null, hasBusinessAccount: ws.length > 0, origin, canActivate: origin === 'tuition' }; // W013: a tuition-first login may add Exam Hub
  }

  async function register(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    if (request.auth.token.email_verified !== true) throw new HttpsError('failed-precondition', 'Confirm your email first.');
    const uid = request.auth.uid; const ref = db.doc('examProfiles/' + uid);
    const first = await ref.get(); if (first.exists) return { created: false, profile: view(first.data()) }; // the same request again
    const nowYear = new Date(now() + 19800000).getUTCFullYear();
    const c = checkForm(request.data || {}, nowYear);
    if (!c.ok) throw new HttpsError('invalid-argument', Object.values(c.errors)[0], { errors: c.errors });
    return createProfile(uid, String(request.auth.token.email || '').toLowerCase(), c.value, false);
  }

  // Mark 02 (W013-W016): who may get an Exam Hub profile. Exam-first and new logins: yes. Tuition-first: only by an explicit activation.
  // Coaching-first: never. A login that only has school, staff, family or admin places (no origin) stays out, as in Mark 01.
  async function createProfile(uid, email, v, activate) {
    const ref = db.doc('examProfiles/' + uid);
    const origin = policy ? await policy.originOf(uid) : null;
    if (!origin) { const ws = await workspacesOf(uid); if (ws.length) throw new HttpsError('failed-precondition', 'This email already has an AZIZ school, tuition or coaching account, so it cannot become an Exam Hub profile here. Sign in at /app, or register Exam Hub with a different email.'); }
    for (let tries = 0; tries < 6; tries++) {
      const aspirantId = newAspirantId(randomInt);
      const idRef = db.doc('examAspirantIds/' + aspirantId);
      const out = await db.runTransaction(async (tx) => {
        const pol = policy ? await policy.check(tx, uid, 'exam', { activate, legacy: origin }) : { origin: 'exam', mode: 'create', claim: null };
        const [p, taken] = await Promise.all([tx.get(ref), tx.get(idRef)]);
        if (p.exists) return { created: false, profile: view(p.data()) };
        if (taken.exists) return null;
        const at = Timestamp.fromMillis(now());
        const profile = { uid, aspirantId, origin: pol.origin, displayName: v.displayName, targetExams: [v.targetExam], examYear: v.examYear, language: 'en',
          district: v.district || '', mobile: v.mobile || '', alerts: { firstPaper: v.alertFirstPaper === true }, email, termsAcceptedAt: at, createdAt: at, updatedAt: at, ...(pol.mode === 'activate' ? { activatedFrom: pol.origin } : {}) };
        if (pol.claim) pol.claim();
        tx.create(ref, profile); tx.create(idRef, { uid, at });
        return { created: true, profile: view(profile) };
      });
      if (out) return out;
    }
    throw new HttpsError('unavailable', 'Please try again in a moment.');
  }

  // W013: "Add workspace → Add Exam Hub" for a tuition-first login. The person confirms (and accepts the terms) on screen first.
  async function activateExam(request, d) {
    const uid = request.auth.uid;
    if (request.auth.token.email_verified !== true) throw new HttpsError('failed-precondition', 'Confirm your email first.');
    if (d.confirm !== true) throw new HttpsError('invalid-argument', 'Please confirm that you want to add Exam Hub.');
    const name = clean(d.displayName || request.auth.token.name || String(request.auth.token.email || '').split('@')[0], 60);
    const nowYear = new Date(now() + 19800000).getUTCFullYear();
    const c = checkForm({ displayName: name.length >= 2 ? name : 'Aspirant', targetExam: 'wb-anm-gnm', examYear: nowYear, language: 'en', examOnlyAcknowledged: true, termsAccepted: true }, nowYear);
    if (!c.ok) throw new HttpsError('invalid-argument', Object.values(c.errors)[0]);
    return createProfile(uid, String(request.auth.token.email || '').toLowerCase(), c.value, true);
  }

  // ---- Dashboard Guide (Marks 02-04): the signed-in aspirant's own dashboard, profile, notifications and syllabus tracker ----
  async function config() { try { const c = await db.doc('platformConfig/examHub').get(); const x = c.exists ? c.data() : {}; return { dashboardOpen: x.dashboardOpen !== false, newStartsOpen: x.newStartsOpen === true, dailyCount: Number.isInteger(x.dailyCount) && x.dailyCount > 0 ? x.dailyCount : 5 }; } catch { return { dashboardOpen: true, newStartsOpen: false, dailyCount: 5 }; } }
  async function profileOf(uid) {
    const [p, origin] = await Promise.all([db.doc('examProfiles/' + uid).get(), policy ? policy.originOf(uid) : null]);
    if (!p.exists) throw new HttpsError('failed-precondition', 'No Exam Hub profile for this login. Register at /register.');
    if (origin === 'coaching') throw new HttpsError('permission-denied', 'Exam Hub is not available on a Coaching Centre account.'); // W016
    return p.data();
  }

  async function dashboard(request, data) {
    const uid = request.auth.uid; const [p, cfg] = await Promise.all([profileOf(uid), config()]);
    if (!cfg.dashboardOpen) return { closed: true };
    const examId = EXAMS[data.examId] ? data.examId : (p.activeExam || (p.targetExams || [])[0] || 'wb-anm-gnm');
    const count = (col) => db.collection(col).where('uid', '==', uid).where('examId', '==', examId).count().get().then((x) => x.data().count).catch(() => null);
    const [att, notes, pub, live, bookmarks, revision] = await Promise.all([
      db.collection('examAttempts').where('uid', '==', uid).limit(500).get().catch(() => ({ docs: [] })), // the caller's own records only
      db.collection('examNotifications').where('uid', '==', uid).limit(50).get().catch(() => ({ docs: [] })),
      publishedCounts(examId),
      db.collection('paperVersions').where('examId', '==', examId).where('status', '==', 'published').where('mode', '==', 'live').limit(50).get().catch(() => ({ docs: [] })),
      count('examBookmarks'), count('examRevisionItems')]);
    const attempts = att.docs.map((d) => ({ id: d.id, ...d.data() }));
    const n = stats.dashboardNumbers(attempts, examId, now(), data.last, p.syllabus);
    // W032: the next live window and the alert settings; W031: bookmarks and questions to revise are the learner's own saved items (null → a dash).
    const personal = { liveWindow: stats.liveWindow(live.docs.map((x) => x.data()), now()), alerts: { firstPaper: !!(p.alerts && p.alerts.firstPaper) }, bookmarks, revision };
    const eligible = pub.total > 0 && cfg.newStartsOpen;
    return { profile: view(p), exams: Object.values(EXAMS), examId, blueprint: stats.BLUEPRINTS[examId] || null, published: pub, ...n, ...personal,
      rank: null, rankNote: 'No ranked AZIZ test yet. Ranks come only from AZIZ practice events, never the official exam.',
      unread: notes.docs.filter((d) => d.data().read !== true).length, dailyCount: cfg.dailyCount,
      eligible: { fullMock: eligible && pub.fullMock > 0, subject: eligible && (pub.subject + pub.chapter + pub.topic) > 0, daily: eligible && pub.daily > 0 } };
  }

  async function profileSave(request, d) {
    const uid = request.auth.uid; const ref = db.doc('examProfiles/' + uid); await profileOf(uid);
    const nowYear = new Date(now() + 19800000).getUTCFullYear();
    const c = checkForm({ ...d, examOnlyAcknowledged: true, termsAccepted: true }, nowYear);
    if (!c.ok) throw new HttpsError('invalid-argument', Object.values(c.errors)[0], { errors: c.errors });
    const v = c.value; // role, origin, plan and aspirant ID are never taken from the browser
    await ref.update({ displayName: v.displayName, targetExams: [v.targetExam], activeExam: v.targetExam, examYear: v.examYear, language: v.language, district: v.district,
      mobile: v.mobile, 'alerts.firstPaper': v.alertFirstPaper, updatedAt: Timestamp.fromMillis(now()) });
    return { profile: view((await ref.get()).data()) };
  }

  async function setExam(request, d) {
    if (!EXAMS[d.examId]) throw new HttpsError('invalid-argument', 'Unknown exam.');
    const uid = request.auth.uid; await profileOf(uid);
    await db.doc('examProfiles/' + uid).update({ activeExam: d.examId, updatedAt: Timestamp.fromMillis(now()) });
    return { examId: d.examId };
  }

  async function notifications(request) {
    const uid = request.auth.uid; await profileOf(uid);
    const s = await db.collection('examNotifications').where('uid', '==', uid).limit(50).get().catch(() => ({ docs: [] }));
    const items = s.docs.map((x) => { const n = x.data(); return { id: x.id, title: String(n.title || ''), body: String(n.body || ''), read: n.read === true, atMs: n.at && n.at.toMillis ? n.at.toMillis() : 0 }; });
    return { items: items.sort((a, b) => b.atMs - a.atMs) };
  }
  async function notificationsRead(request, d) {
    const uid = request.auth.uid; const ids = Array.isArray(d.ids) ? d.ids.slice(0, 50).map(String) : [];
    let n = 0; for (const id of ids) { const ref = db.doc('examNotifications/' + id); const x = await ref.get(); if (x.exists && x.data().uid === uid) { await ref.update({ read: true }); n += 1; } }
    return { marked: n };
  }

  // Syllabus tracker: completion per subject, kept apart from accuracy.
  async function syllabusSet(request, d) {
    const uid = request.auth.uid; await profileOf(uid);
    if (!SYL_KEYS.includes(d.subject)) throw new HttpsError('invalid-argument', 'Unknown subject.');
    await db.doc('examProfiles/' + uid).update({ ['syllabus.' + d.subject]: d.done === true, updatedAt: Timestamp.fromMillis(now()) });
    return { subject: d.subject, done: d.done === true };
  }

  // ---- Mark 05 (W033–W042): ten modes, one engine. The bank and papers are read here; selection rules live in exam-modes.js. ----
  // The published bank and papers change rarely, so one server instance keeps them for 60 seconds (previews are cheap).
  const bankCache = new Map();
  async function bankOf(examId) {
    const c = bankCache.get(examId); if (c && now() - c.at < 60000) return c.v;
    const v = await Promise.all([
      db.collection('examItems').where('examId', '==', examId).where('status', '==', 'published').limit(5000).get().then((x) => x.docs.map((y) => ({ id: y.id, ...y.data() }))).catch(() => []),
      db.collection('paperVersions').where('examId', '==', examId).where('status', '==', 'published').limit(500).get().then((x) => x.docs.map((y) => ({ id: y.id, ...y.data() }))).catch(() => [])]);
    bankCache.set(examId, { at: now(), v }); return v;
  }
  async function modeContext(uid, p, d) {
    const examId = EXAMS[d.examId] ? d.examId : (p.activeExam || (p.targetExams || [])[0] || 'wb-anm-gnm');
    const own = (col, n) => db.collection(col).where('uid', '==', uid).where('examId', '==', examId).limit(n).get().then((x) => x.docs.map((y) => ({ id: y.id, ...y.data() }))).catch(() => []);
    const [[items, papers], attempts, revisionItems, bookmarks, cfg] = await Promise.all([bankOf(examId),
      own('examAttempts', 1000), own('examRevisionItems', 2000), own('examBookmarks', 2000), config()]);
    return { examId, uid, nowMs: now(), items, papers, attempts, revisionItems, bookmarks, dailyCount: cfg.dailyCount, cfg };
  }
  async function modeOptions(request, d) { const uid = request.auth.uid; const p = await profileOf(uid); const ctx = await modeContext(uid, p, d || {}); return { ...modes.options(ctx), startsOpen: ctx.cfg.newStartsOpen }; }
  // A dry run: what Start would give (count, marks, time, why), or the shortfall offer. Nothing is written.
  async function modePreview(request, d) {
    const uid = request.auth.uid; const p = await profileOf(uid); const ctx = await modeContext(uid, p, d || {}); const r = modes.select(String((d && d.mode) || ''), (d && d.input) || {}, ctx);
    if (!r.ok) return r; return { ok: true, mode: r.mode, count: r.count, maxScore: r.maxScore, minutes: r.minutes, title: r.title, ranked: r.ranked, policy: { ...r.policy }, reasons: r.reasons || r.policy.reasons || [] };
  }
  // Creates the attempt and records the mode and the selection policy. The question list stays on the server.
  async function startAttempt(request, d) {
    const uid = request.auth.uid; const p = await profileOf(uid); const ctx = await modeContext(uid, p, d || {});
    if (!ctx.cfg.newStartsOpen) throw new HttpsError('failed-precondition', 'New tests are not open yet.');
    const running = ctx.attempts.find((a) => a.status === 'in_progress' && !(Number(a.deadlineAtMs) > 0 && Number(a.deadlineAtMs) <= ctx.nowMs));
    if (running) throw new HttpsError('failed-precondition', 'Finish your running test first.');
    const r = modes.select(String((d && d.mode) || ''), (d && d.input) || {}, ctx);
    if (!r.ok) throw new HttpsError(r.code === 'shortfall' ? 'out-of-range' : 'failed-precondition', r.message, { code: r.code, available: r.available, offer: r.offer });
    const startedAtMs = ctx.nowMs; const deadlineAtMs = Math.min(startedAtMs + r.minutes * 60000, r.deadlineCapMs || Infinity);
    const doc = { uid, examId: ctx.examId, mode: r.mode, status: 'in_progress', ranked: r.ranked, policy: r.policy, itemIds: r.itemIds, count: r.count, maxScore: r.maxScore,
      minutes: r.minutes, title: r.title, startedAtMs, deadlineAtMs, createdAt: Timestamp.fromMillis(startedAtMs),
      ...(r.blueprintId ? { blueprintId: r.blueprintId } : {}), ...(r.paperVersionId ? { paperVersionId: r.paperVersionId } : {}), ...(r.eventId ? { eventId: r.eventId } : {}),
      ...(r.resultReleaseAtMs ? { resultReleaseAtMs: r.resultReleaseAtMs } : {}), ...(r.date ? { date: r.date } : {}) };
    let id;
    if (r.attemptKey) { // daily: once per IST day; live: one ranked attempt per person per event
      const ref = db.doc('examAttempts/' + r.attemptKey);
      try { await ref.create(doc); } catch (e) {
        if (e && (e.code === 6 || /already exists/i.test(e.message || ''))) throw new HttpsError('already-exists', r.mode === 'live' ? 'You have already joined this live examination.' : 'You have already taken today\'s daily practice. A new one opens at midnight (India time).');
        throw e;
      }
      id = r.attemptKey;
    } else { const ref = db.collection('examAttempts').doc(); await ref.set(doc); id = ref.id; }
    return { attemptId: id, mode: r.mode, count: r.count, maxScore: r.maxScore, minutes: r.minutes, deadlineAtMs, title: r.title, ranked: r.ranked };
  }
  // W042: mark a revision item mastered (or not). Past scores and attempts are never touched.
  async function revisionMaster(request, d) {
    const uid = request.auth.uid; await profileOf(uid); const id = String((d && d.id) || '');
    const ref = db.doc('examRevisionItems/' + id); const s = await ref.get();
    if (!id || !s.exists || s.data().uid !== uid) throw new HttpsError('not-found', 'Revision item not found.');
    await ref.update({ mastered: d.mastered === true, masteredAtMs: d.mastered === true ? now() : null });
    return { id, mastered: d.mastered === true };
  }

  return { catalogue, me, register, activateExam, dashboard, profileSave, setExam, notifications, notificationsRead, syllabusSet, config, modeOptions, modePreview, startAttempt, revisionMaster };
}

module.exports = { makeExamHub, checkForm, newAspirantId, EXAMS, MODES };
