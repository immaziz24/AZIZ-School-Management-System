'use strict';
// AZIZ Exam Hub, Volume 01 Mark 01 (W005, W006, W008). Public catalogue counts and the Exam Hub registration.
// The browser only collects the form; the server checks every field, keeps the profile, and never lets a school, tuition or
// coaching account (or one half way through such a signup) become an aspirant. Origin and multi-product rules (Mark 02) build on this.

const EXAMS = { 'wb-anm-gnm': { id: 'wb-anm-gnm', name: 'WB ANM & GNM' } };
const LANGS = ['en']; // owner's decision 31 Dec 2026: Exam Hub is English only
const MODES = ['fullMock', 'subject', 'chapter', 'topic', 'previousYear', 'daily', 'live']; // counted kinds of published paper
const modes = require('./exam-modes');
const scorer = require('./exam-score');
const pyq = require('./exam-pyq');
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
  async function config() { try { const c = await db.doc('platformConfig/examHub').get(); const x = c.exists ? c.data() : {}; return { dashboardOpen: x.dashboardOpen !== false, newStartsOpen: x.newStartsOpen === true, dailyCount: Number.isInteger(x.dailyCount) && x.dailyCount > 0 ? x.dailyCount : 5, previewUids: Array.isArray(x.previewUids) ? x.previewUids : [] }; } catch { return { dashboardOpen: true, newStartsOpen: false, dailyCount: 5, previewUids: [] }; } }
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
    return { profile: view(p), exams: Object.values(EXAMS), examId, blueprint: stats.BLUEPRINTS[examId] || null, published: pub, ...n, ...personal, serverNowMs: now(),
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
      db.collection('examItems').where('examId', '==', examId).where('status', '==', 'published').limit(20000).get().then((x) => x.docs.map((y) => ({ id: y.id, ...y.data() }))).catch(() => []),
      db.collection('paperVersions').where('examId', '==', examId).where('status', '==', 'published').limit(500).get().then((x) => x.docs.map((y) => ({ id: y.id, ...y.data() }))).catch(() => [])]);
    bankCache.set(examId, { at: now(), v }); return v;
  }
  async function modeContext(uid, p, d) {
    const examId = EXAMS[d.examId] ? d.examId : (p.activeExam || (p.targetExams || [])[0] || 'wb-anm-gnm');
    const own = (col, n) => db.collection(col).where('uid', '==', uid).where('examId', '==', examId).limit(n).get().then((x) => x.docs.map((y) => ({ id: y.id, ...y.data() }))).catch(() => []);
    const [[items, papers], attempts, revisionItems, bookmarks, cfg] = await Promise.all([bankOf(examId),
      own('examAttempts', 1000), own('examRevisionItems', 2000), own('examBookmarks', 2000), config()]);
    return { examId, uid, nowMs: now(), items, papers, attempts, revisionItems, bookmarks, dailyCount: cfg.dailyCount, cfg, previewer: (cfg.previewUids || []).includes(uid) };
  }
  async function modeOptions(request, d) { const uid = request.auth.uid; const p = await profileOf(uid); const ctx = await modeContext(uid, p, d || {});
    let previews = []; let pyqPreviews = [];
    if (ctx.previewer) { const q = await db.collection('paperVersions').where('examId', '==', ctx.examId).where('status', '==', 'draft').limit(1000).get().catch(() => ({ docs: [] }));
      previews = q.docs.filter((x) => !x.data().pyq).map((x) => ({ id: x.id, title: x.data().title || x.id })).sort((a, b) => (a.id < b.id ? -1 : 1));
      pyqPreviews = q.docs.filter((x) => x.data().pyq).map((x) => ({ ...modes.pyqCard({ id: x.id, ...x.data() }, ctx), draft: true })).sort((a, b) => b.year - a.year || (a.shift || 0) - (b.shift || 0)); }
    return { ...modes.options(ctx), startsOpen: ctx.cfg.newStartsOpen, previews, pyqPreviews }; }
  // Owner decision 31 Dec 2026: logins the owner chose may open a draft full mock in a preview. It is never ranked or counted.
  async function previewSelect(ctx, d) {
    const id = String(((d && d.input) || {}).previewPaperId || ''); if (!ctx.previewer) return { ok: false, code: 'preview', message: 'Draft preview is not switched on for this login.' };
    const ps = await db.doc('paperVersions/' + id).get(); if (!ps.exists || ps.data().status !== 'draft' || ps.data().examId !== ctx.examId) return { ok: false, code: 'empty', message: 'This draft paper was not found.' };
    const p = ps.data(); const snaps = p.itemIds.length ? await db.getAll(...p.itemIds.map((x) => db.doc('examItems/' + x))) : [];
    const byId = new Map(snaps.filter((x) => x.exists).map((x) => [x.id, x.data()])); const bp = stats.BLUEPRINTS[ctx.examId];
    if (p.pyq) { if (byId.size !== p.itemIds.length) return { ok: false, code: 'incomplete', message: 'This draft paper is incomplete.' };
      const its = p.itemIds.map((x) => ({ id: x, ...byId.get(x) }));
      const r = modes.pyqChoice({ id, ...p }, its, (d && d.input) || {}, ctx, (sel, policy, extra) => ({ ok: true, mode: 'previousYear', ranked: false, itemIds: sel.items.map((x) => x.id), count: sel.items.length,
        maxScore: extra.maxScore, minutes: extra.minutes, title: extra.title, policy: { mode: 'previousYear', ...policy, served: sel.items.length }, ...extra.more }), true);
      return r; }
    const probs = stats.paperProblems(p.itemIds, byId, bp); if (probs.length) return { ok: false, code: 'incomplete', message: 'This draft does not follow the template: ' + probs[0] };
    return { ok: true, mode: 'fullMock', ranked: false, preview: true, itemIds: p.itemIds, count: p.itemIds.length, maxScore: bp.maxScore, minutes: bp.minutes, title: 'Preview · ' + (p.title || id),
      blueprintId: bp.id, paperVersionId: id, policy: { mode: 'fullMock', kind: 'draft-preview', paperVersionId: id, order: 'published', requested: p.itemIds.length, served: p.itemIds.length } };
  }
  // A dry run: what Start would give (count, marks, time, why), or the shortfall offer. Nothing is written.
  async function modePreview(request, d) {
    const uid = request.auth.uid; const p = await profileOf(uid); const ctx = await modeContext(uid, p, d || {});
    const r = ((d && d.input) || {}).previewPaperId ? await previewSelect(ctx, d) : modes.select(String((d && d.mode) || ''), (d && d.input) || {}, ctx);
    if (!r.ok) return r; return { ok: true, mode: r.mode, count: r.count, maxScore: r.maxScore, minutes: r.minutes, title: r.title, ranked: r.ranked, policy: { ...r.policy }, reasons: r.reasons || r.policy.reasons || [] };
  }
  // ---- Mark 06 (W049–W051): instructions, readiness and a single start ----
  // What the instructions screen shows for this choice, and whether everything needed is in place. No question ids or content
  // (W050: ranked questions are never exposed during preflight). Device storage and connectivity are checked in the browser.
  function pyqNotes(r) { const po = r.policy || {}; const out = [];
    if (po.keyStatus === 'aziz' || po.keyStatus === 'aziz-hold') out.push('WBJEEB did not publish a final answer key for this paper. It is scored with the AZIZ answer key, worked out and checked by AZIZ teachers. It is not an official WBJEEB key.');
    if (po.keyStatus === 'provisional') out.push('No final WBJEEB answer key was found for this paper. The answers are worked out by AZIZ and are provisional, so you get a provisional score, not an official one.');
    if (po.held && po.keyStatus !== 'provisional') out.push(po.held + ' question' + (po.held > 1 ? 's are' : ' is') + ' on hold (withdrawn by WBJEEB, award not announced) and not scored.');
    if (po.withdrawn && po.keyStatus !== 'provisional') { const credit = po.withdrawn - (po.held || 0); if (credit > 0) out.push(credit + ' question' + (credit > 1 ? 's were' : ' was') + ' withdrawn by WBJEEB: everyone gets the marks.'); }
    if (po.practice) out.push('Practice mode: the same paper and the same time as the real exam. The answers and explanations show on your answer sheet after you submit. It does not count as your first attempt.');
    return out; }
  function instructionsOf(r, examId) {
    const bp = stats.BLUEPRINTS[examId] || null; const live = r.mode === 'live';
    if (r.mode === 'previousYear' && r.policy && r.policy.year) { const pat = pyq.patternOf(r.policy.year); const scan = r.policy.delivery === 'scan';
      return { mode: r.mode, title: r.title, count: r.count, maxScore: r.maxScore, minutes: r.minutes, ranked: false, practice: !!r.policy.practice,
        sections: pat.ranges.map(([name, a, b]) => { const two = pat.catII.find(([x, y]) => x >= a && y <= b); return { name, questions: b - a + 1, range: 'Q' + a + '–' + b, marks: (b - a + 1) + (two ? two[1] - two[0] + 1 : 0), catII: two ? 'Q' + two[0] + '–' + two[1] : null, englishOnly: false }; }),
        marking: { single: 'One answer: +1 if correct, −0.25 if wrong, 0 if left blank.', multiple: pat.catII.length ? 'More than one answer may be correct: any wrong choice gives 0; otherwise 2 marks × the correct choices you picked ÷ all correct choices (partial credit).' : 'Every question in this paper has one answer.' },
        language: scan ? 'Each question is shown as it was printed in the original paper, in English and Bengali. Zoom in or open it full screen if the print is small.' : 'The original questions, word for word, in English, or English with Bengali — switch at any time on the question screen. Basic English and Logical Reasoning were printed in English only. Questions with a diagram show the printed diagram.',
        notes: pyqNotes(r), resultRelease: 'Your result is shown as soon as you submit.', resultReleaseAtMs: null, liveCloseAtMs: null, reattempt: r.retryOf ? r.attemptNo - 1 : 0,
        online: 'Answers are saved to the server as you go. Stay online; if the connection drops, keep going and they sync when you are back.' }; }
    return { mode: r.mode, title: r.title, count: r.count, maxScore: r.maxScore, minutes: r.minutes, ranked: r.ranked,
      sections: r.mode === 'fullMock' && bp ? bp.sections.map((x) => ({ name: x.name, questions: x.to - x.from + 1, range: 'Q' + x.from + '–' + x.to, marks: x.marks, catII: x.catII ? 'Q' + x.catII[0] + '–' + x.catII[1] : null, englishOnly: !!x.englishOnly })) : null,
      marking: { single: 'One answer: +1 if correct, −0.25 if wrong, 0 if left blank.', multiple: 'More than one answer may be correct: any wrong choice gives 0; otherwise 2 marks × the correct choices you picked ÷ all correct choices (partial credit).' },
      language: 'English, or English with Bengali where available — switch at any time on the question screen. Basic English and Logical Reasoning are in English only.', resultRelease: live ? 'Results are released at the time shown below. Until then you get a receipt.' : 'Your result is shown as soon as you submit.', resultReleaseAtMs: live ? (r.policy && r.policy.resultReleaseAtMs) || null : null,
      liveCloseAtMs: live ? (r.policy && r.policy.endAtMs) || null : null, reattempt: r.retryOf ? r.attemptNo - 1 : 0, online: 'Answers are saved to the server as you go. Stay online; if the connection drops, keep going and they sync when you are back.' };
  }
  async function readiness(uid, ctx, d) {
    const checks = []; const add = (key, ok, text) => checks.push({ key, ok, text });
    add('auth', true, 'Signed in to your Exam Hub profile.');
    const wantsPreview = !!(((d && d.input) || {}).previewPaperId);
    if (wantsPreview) add('open', ctx.previewer, ctx.previewer ? 'Draft preview: only logins the owner chose can see this. It never counts in results.' : 'Draft preview is not switched on for this login.');
    else add('open', !!ctx.cfg.newStartsOpen, ctx.cfg.newStartsOpen ? 'New tests are open.' : 'New tests are not open yet. The owner opens them when papers are published.');
    const running = ctx.attempts.find((a) => a.status === 'in_progress' && (Number(a.pausedAtMs) > 0 || !(Number(a.deadlineAtMs) > 0 && Number(a.deadlineAtMs) <= ctx.nowMs)));
    add('running', !running, running ? (Number(running.pausedAtMs) > 0 ? 'You have a paused test. Resume it or submit it first.' : 'You have a test running. Finish it first.') : 'No other test is running.');
    const r = wantsPreview ? await previewSelect(ctx, d) : modes.select(String((d && d.mode) || ''), (d && d.input) || {}, ctx);
    add('content', r.ok, r.ok ? 'The paper is ready: ' + r.count + ' questions.' : r.message);
    if (r.ok && r.attemptKey) { const ex = await db.doc('examAttempts/' + r.attemptKey).get();
      add('eligible', !ex.exists, ex.exists ? (r.mode === 'live' ? 'You have already joined this live examination.' : 'You have already taken today\'s daily practice. A new one opens at midnight (India time).') : (r.mode === 'live' ? 'You can join this live examination once.' : 'Today\'s set is waiting for you.')); }
    return { r, checks, ready: checks.every((c) => c.ok) };
  }
  async function startInfo(request, d) {
    const uid = request.auth.uid; const p = await profileOf(uid); const ctx = await modeContext(uid, p, d || {}); const { r, checks, ready } = await readiness(uid, ctx, d || {});
    return { ready, checks, serverNowMs: ctx.nowMs, instructions: r.ok ? instructionsOf(r, ctx.examId) : null };
  }
  // W051: only an explicit, acknowledged Start creates an attempt. The browser sends one startKey per instructions screen, so a
  // double click returns the same attempt. Replies carry the attempt ID, the server time and the deadline (live: the earlier of
  // start + duration and the event close). The question list stays on the server.
  async function startAttempt(request, d) {
    const uid = request.auth.uid; const p = await profileOf(uid);
    if (!d || d.confirmed !== true) throw new HttpsError('failed-precondition', 'Read the instructions and tick that you have read them before starting.');
    const key = String(d.startKey || ''); if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) throw new HttpsError('invalid-argument', 'Start again from the instructions screen.');
    const tokenRef = db.doc('examStarts/' + uid + '_' + key);
    const reply = (id, a, nowMs) => ({ attemptId: id, mode: a.mode, count: a.count, maxScore: a.maxScore, minutes: a.minutes, deadlineAtMs: a.deadlineAtMs, serverNowMs: nowMs, title: stats.cleanTitle(a.title), ranked: a.ranked });
    const seen = await tokenRef.get();
    if (seen.exists) { const a = await db.doc('examAttempts/' + seen.data().attemptId).get(); if (a.exists && a.data().uid === uid) return reply(a.id, a.data(), now()); }
    const ctx = await modeContext(uid, p, d); const { r, checks, ready } = await readiness(uid, ctx, d);
    if (!ready) { const bad = checks.find((c) => !c.ok); throw new HttpsError(bad.key === 'content' && r.code === 'shortfall' ? 'out-of-range' : bad.key === 'eligible' ? 'already-exists' : 'failed-precondition', bad.text, { code: bad.key === 'content' ? r.code : bad.key, available: r.available, offer: r.offer }); }
    const bp = stats.BLUEPRINTS[ctx.examId] || null; const startedAtMs = ctx.nowMs; const deadlineAtMs = Math.min(startedAtMs + r.minutes * 60000, r.deadlineCapMs || Infinity);
    // The paper, marking policy and language are copied onto the attempt and never change after it starts.
    const doc = { uid, examId: ctx.examId, mode: r.mode, status: 'in_progress', ranked: r.ranked, policy: r.policy, itemIds: r.itemIds, count: r.count, maxScore: r.maxScore,
      minutes: r.minutes, title: r.title, startedAtMs, deadlineAtMs, createdAt: Timestamp.fromMillis(startedAtMs), startKey: key, confirmedAtMs: startedAtMs, ...(r.preview ? { preview: true } : {}),
      frozen: { blueprintId: bp ? bp.id : null, marking: (r.policy && r.policy.marking) || (bp ? bp.marking : null), languages: bp ? bp.languages : ['en'], sections: r.mode === 'fullMock' && bp ? bp.sections : null },
      ...(r.blueprintId ? { blueprintId: r.blueprintId } : {}), ...(r.paperVersionId ? { paperVersionId: r.paperVersionId } : {}), ...(r.eventId ? { eventId: r.eventId } : {}),
      ...(r.resultReleaseAtMs ? { resultReleaseAtMs: r.resultReleaseAtMs } : {}), ...(r.date ? { date: r.date } : {}), ...(r.retryOf ? { retryOf: r.retryOf, attemptNo: r.attemptNo } : {}) };
    const ref = r.attemptKey ? db.doc('examAttempts/' + r.attemptKey) : db.collection('examAttempts').doc();
    try {
      await db.runTransaction(async (tx) => {
        const t = await tx.get(tokenRef); if (t.exists) { const e = new Error('dup'); e.dupId = t.data().attemptId; throw e; }
        const a = await tx.get(ref); if (a.exists) { const e = new Error('taken'); e.taken = true; throw e; }
        tx.create(ref, doc); tx.create(tokenRef, { uid, attemptId: ref.id, at: Timestamp.fromMillis(startedAtMs) });
      });
    } catch (e) {
      if (e && e.dupId) { const a = await db.doc('examAttempts/' + e.dupId).get(); return reply(a.id, a.data(), now()); }
      if (e && e.taken) throw new HttpsError('already-exists', r.mode === 'live' ? 'You have already joined this live examination.' : 'You have already taken today\'s daily practice. A new one opens at midnight (India time).');
      throw e;
    }
    return reply(ref.id, doc, startedAtMs);
  }
  // The running attempt's clock for a page that was refreshed: server time and deadline only.
  async function attemptStatus(request, d) {
    const uid = request.auth.uid; const id = String((d && d.attemptId) || ''); const a = id ? await db.doc('examAttempts/' + id).get() : null;
    if (!a || !a.exists || a.data().uid !== uid) throw new HttpsError('not-found', 'Test not found.');
    const x = a.data(); const t = now();
    return { attemptId: a.id, mode: x.mode, title: stats.cleanTitle(x.title), status: x.status, count: x.count, maxScore: x.maxScore, deadlineAtMs: x.deadlineAtMs, serverNowMs: t, ...pauseInfo(x), receiptId: x.receiptId || null, expired: x.status === 'in_progress' && !isPaused(x) && x.deadlineAtMs <= t };
  }
  // ---- Mark 07 (W052–W057): the question paper for a started attempt, autosave, and submission ----
  const SUBJ_NAME = Object.fromEntries(stats.SUBJECTS);
  async function ownAttempt(uid, id) { const ref = db.doc('examAttempts/' + String(id || '')); const a = id ? await ref.get() : null;
    if (!a || !a.exists || a.data().uid !== uid) throw new HttpsError('not-found', 'Test not found.'); return { ref, a: a.data() }; }
  const grace = (a) => (a.ranked ? 1000 : 5000); // a moment for the last save to arrive; ranked tests get almost none
  // Pause and resume: practice tests only (not ranked, not live), at most MAX_PAUSES pauses per attempt. While paused the clock is
  // stopped: the time left is kept, and Resume sets a new deadline of now + that time. A paused test never runs out of time.
  const MAX_PAUSES = 7;
  const isPaused = (a) => Number(a.pausedAtMs) > 0;
  const pausable = (a) => !a.ranked && a.mode !== 'live';
  const pauseInfo = (a) => { const used = Number(a.pauseCount) || 0; return { pausable: pausable(a), paused: isPaused(a), pausesUsed: used, pausesLeft: pausable(a) ? Math.max(0, MAX_PAUSES - used) : 0, maxPauses: MAX_PAUSES,
    remainingMs: isPaused(a) ? Math.max(0, Number(a.remainingMs) || 0) : null }; };
  const expiredAt = (a, t) => !isPaused(a) && a.deadlineAtMs + grace(a) <= t;
  // Mark 08 W061: one writing device per attempt. The browser sends a device ID; the device that holds the lease keeps it with
  // every save and a heartbeat. Another device can take over only after a warning; the old one then stops saving.
  const LEASE_STALE = 90000; const LEASE_TOUCH = 30000;
  const devOf = (d) => { const x = String((d && d.deviceId) || ''); return /^[A-Za-z0-9_-]{8,64}$/.test(x) ? x : ''; };
  const leaseOk = (a, dev, t) => !dev || !a.writer || a.writer.device === dev || t - Number(a.writer.atMs || 0) > LEASE_STALE;
  const touchLease = async (ref, a, dev, t) => { if (dev && (!a.writer || a.writer.device !== dev || t - Number(a.writer.atMs || 0) > LEASE_TOUCH)) await ref.update({ writer: { device: dev, atMs: t } }); };
  const leaseError = () => new HttpsError('failed-precondition', 'This test is now open on another device. Answers on this device are not being saved.', { code: 'lease' });
  const receiptOf = (id, at) => 'AZ-' + id.slice(0, 6).toUpperCase() + '-' + Number(at).toString(36).toUpperCase();
  // Scores and locks the attempt once. Safe to call again: a finished attempt is returned as it is.
  async function finalise(ref, why) {
    const a0 = (await ref.get()).data(); if (a0.status !== 'in_progress') return a0;
    const [rs, its, ks] = await Promise.all([db.doc('examResponses/' + ref.id).get(), db.getAll(...a0.itemIds.map((x) => db.doc('examItems/' + x))), db.getAll(...a0.itemIds.map((x) => db.doc('examKeys/' + x)))]);
    const items = its.map((x, i) => ({ id: a0.itemIds[i], ...(x.exists ? x.data() : {}) })); const keys = new Map(ks.map((x, i) => [a0.itemIds[i], x.exists ? x.data() : { correctOptionIds: [] }]));
    const sc = scorer.scoreAttempt(items, keys, (rs.exists && rs.data().r) || {}); const at = now();
    const upd = { status: 'submitted', submittedAtMs: at, finishedBy: why, receiptId: receiptOf(ref.id, at), score: sc.score, scoreTwelfths: sc.totalT, penalty: sc.penalty, attempted: sc.attempted, fullyCorrect: sc.fullyCorrect, partial: sc.partial,
      wrong: sc.wrong, blank: sc.blank, subjects: sc.subjects, topics: sc.topics, held: sc.held, credited: sc.credited, resolvedMax: sc.resolvedMax, provisionalScore: sc.provisionalScore };
    let out = null;
    await db.runTransaction(async (tx) => { const cur = (await tx.get(ref)).data(); if (cur.status !== 'in_progress') { out = cur; return; } tx.update(ref, upd); out = { ...cur, ...upd }; });
    // W072: wrong and partly right answers go to the learner's notebook. Withdrawn, held and draft-preview questions never do.
    if (!a0.preview && out && out.submittedAtMs === at) {
      const list = items.filter((it) => ['wrong', 'partial'].includes((sc.perItem[it.id] || {}).outcome)).slice(0, 200);
      for (let i = 0; i < list.length; i += 400) { const b = db.batch(); for (const it of list.slice(i, i + 400)) b.set(db.doc('examRevisionItems/' + a0.uid + '_' + it.id), { uid: a0.uid, examId: a0.examId, itemId: it.id,
        reason: sc.perItem[it.id].outcome, attemptId: ref.id, paperTitle: stats.cleanTitle(a0.title), number: a0.itemIds.indexOf(it.id) + 1, subject: it.subject || '', atMs: at, mastered: false }, { merge: true }); await b.commit().catch(() => {}); }
    }
    return out;
  }
  const resultOf = (a, t) => (a.ranked && a.resultReleaseAtMs > t ? { pendingUntilMs: a.resultReleaseAtMs } : { score: a.score, display: scorer.display(a.score || 0), maxScore: a.maxScore, attempted: a.attempted, fullyCorrect: a.fullyCorrect, partial: a.partial, wrong: a.wrong, blank: a.blank, penalty: a.penalty,
    held: a.held || 0, credited: a.credited || 0, resolvedMax: a.held ? a.resolvedMax : null, provisional: a.provisionalScore === null || a.provisionalScore === undefined ? null : scorer.display(a.provisionalScore), keyStatus: (a.policy && a.policy.keyStatus) || null, practice: !!(a.policy && a.policy.practice) });
  // The paper is sent only for the learner's own started attempt, in the pinned order, without keys or explanations.
  async function attemptPaper(request, d) {
    const uid = request.auth.uid; let { ref, a } = await ownAttempt(uid, d && d.attemptId); const t = now();
    if (a.status === 'in_progress' && expiredAt(a, t)) a = await finalise(ref, 'time'); // expiry locks it
    if (a.status !== 'in_progress') return { attemptId: ref.id, status: a.status, title: stats.cleanTitle(a.title), mode: a.mode, serverNowMs: t, result: resultOf(a, now()), receiptId: a.receiptId || (a.submittedAtMs ? receiptOf(ref.id, a.submittedAtMs) : null), submittedAtMs: a.submittedAtMs || null, finishedBy: a.finishedBy || null };
    if (isPaused(a)) return { attemptId: ref.id, status: a.status, title: stats.cleanTitle(a.title), mode: a.mode, preview: !!a.preview, serverNowMs: t, ...pauseInfo(a) }; // no questions while paused
    const dev = devOf(d); const leaseHeld = leaseOk(a, dev, t); if (leaseHeld) await touchLease(ref, a, dev, t);
    const [its, rs] = await Promise.all([db.getAll(...a.itemIds.map((x) => db.doc('examItems/' + x))), db.doc('examResponses/' + ref.id).get()]);
    const bp = stats.BLUEPRINTS[a.examId]; const engOnly = new Set((bp ? bp.sections : []).filter((x) => x.englishOnly).map((x) => x.subject));
    const questions = its.map((x, i) => { const q = x.exists ? x.data() : {}; const scan = q.delivery === 'scan'; const eo = !scan && engOnly.has(q.subject);
      return { id: a.itemIds[i], n: i + 1, subject: q.subject, subjectName: SUBJ_NAME[q.subject] || q.subject, category: q.category, marks: q.marks || (q.category === 'II' ? 2 : 1),
      selection: q.selection || (q.category === 'II' ? 'multiple' : 'single'), delivery: scan ? 'scan' : 'text', en: scan ? '' : q.en || '', bn: eo || scan ? '' : q.bn || '',
      options: (q.options || []).map((o) => ({ id: o.id, en: scan ? '' : o.en, bn: eo || scan ? '' : o.bn || '' })), figure: q.figure || null }; });
    const r = (rs.exists && rs.data()) || {};
    return { attemptId: ref.id, status: a.status, title: stats.cleanTitle(a.title), mode: a.mode, ranked: !!a.ranked, preview: !!a.preview, deadlineAtMs: a.deadlineAtMs, serverNowMs: t, ...pauseInfo(a), leaseHeld, otherDeviceAtMs: leaseHeld ? null : Number(a.writer.atMs),
      practice: !!(a.policy && a.policy.practice), paperRef: a.paperVersionId || null, questions, responses: r.r || {}, visited: r.visited || [], checked: r.checked || {} };
  }
  // W053: every change is saved at once, per question, with a version number; an older save never overwrites a newer one.
  // Each change carries a version per question, so a repeated or late-arriving operation is accepted once and never undoes a
  // newer one (W062). Writes are refused after the deadline (W064).
  async function applyChanges(ref, a, uid, list, t) {
    const changes = (Array.isArray(list) ? list : []).slice(0, 200); const ids = new Set(a.itemIds); if (!changes.length) return {};
    const rref = db.doc('examResponses/' + ref.id); const saved = {};
    await db.runTransaction(async (tx) => {
      const cur = (await tx.get(rref)).data() || { uid, attemptId: ref.id, r: {}, visited: [] }; const r = cur.r || {}; const visited = new Set(cur.visited || []);
      for (const c of changes) {
        const q = String(c.q || ''); if (!ids.has(q)) continue; if (c.visit) visited.add(q);
        if (c.v === undefined) continue; const v = Math.floor(Number(c.v)); if (!(v >= 1)) continue;
        const prev = r[q]; if (prev && prev.v >= v) { saved[q] = prev.v; continue; } if ((cur.checked || {})[q]) { saved[q] = prev ? prev.v : 0; continue; } // checked in Practice mode: locked
        const sel = [...new Set((Array.isArray(c.s) ? c.s : []).map(String).filter((x) => /^[A-D]$/.test(x)))].sort();
        r[q] = { s: sel, m: c.m === true, v, at: t }; saved[q] = v; visited.add(q);
      }
      tx.set(rref, { uid, attemptId: ref.id, r, visited: [...visited], updatedAtMs: t, checked: cur.checked || {} });
    });
    return saved;
  }
  async function saveResponses(request, d) {
    const uid = request.auth.uid; const { ref, a } = await ownAttempt(uid, d && d.attemptId); const t = now(); const dev = devOf(d);
    if (a.status !== 'in_progress') throw new HttpsError('failed-precondition', 'This test is finished. Answers can no longer change.', { code: 'finished' });
    if (isPaused(a)) throw new HttpsError('failed-precondition', 'This test is paused. Resume it to change answers.', { code: 'paused' });
    if (expiredAt(a, t)) { await finalise(ref, 'time'); throw new HttpsError('deadline-exceeded', 'Time is up. Your test has been submitted.', { code: 'time' }); }
    if (!leaseOk(a, dev, t)) throw leaseError();
    await touchLease(ref, a, dev, t); // an empty list is the heartbeat that keeps this device the writer
    const saved = await applyChanges(ref, a, uid, d && d.changes, t);
    return { ok: true, saved, serverNowMs: t, deadlineAtMs: a.deadlineAtMs };
  }
  // W061: take over from another device after the learner saw the warning. The old device's next save is refused.
  async function claimAttempt(request, d) {
    const uid = request.auth.uid; const { ref, a } = await ownAttempt(uid, d && d.attemptId); const t = now(); const dev = devOf(d);
    if (a.status !== 'in_progress') throw new HttpsError('failed-precondition', 'This test is finished.', { code: 'finished' });
    if (!dev) throw new HttpsError('invalid-argument', 'Open the test again from the dashboard.');
    await ref.update({ writer: { device: dev, atMs: t }, takeovers: (Number(a.takeovers) || 0) + 1 });
    return { ok: true, serverNowMs: t };
  }
  // W064: the server finishes tests whose time ran out even when every browser is closed (scheduled every 5 minutes).
  async function finaliseExpired() {
    const t = now(); const q = await db.collection('examAttempts').where('status', '==', 'in_progress').limit(500).get(); let n = 0;
    for (const doc of q.docs) { const a = doc.data(); if (!expiredAt(a, t)) continue; try { await finalise(doc.ref, 'time'); n += 1; } catch { /* the next run retries */ } }
    return n;
  }
  // W057: submission only after the learner confirms; then edits are locked. The result appears at once (live: at release).
  // W063: the final request carries any answers still waiting, applied before scoring while time is left. Replies carry a receipt;
  // a retry with the same request returns the same receipt (finalise runs once).
  async function submitAttempt(request, d) {
    const uid = request.auth.uid; const { ref, a } = await ownAttempt(uid, d && d.attemptId); const t = now();
    if (a.status === 'in_progress' && (!d || d.confirm !== true)) throw new HttpsError('failed-precondition', 'Confirm the submission first.');
    const pending = (Array.isArray(d && d.changes) ? d.changes : []).filter((c) => c && c.v !== undefined); let late = 0;
    if (a.status === 'in_progress' && pending.length) {
      if (expiredAt(a, t)) late = pending.length; else if (leaseOk(a, devOf(d), t)) await applyChanges(ref, a, uid, pending, t); else throw leaseError();
    }
    const f = await finalise(ref, a.status === 'in_progress' ? (expiredAt(a, t) ? 'time' : 'learner') : a.finishedBy || 'learner'); const t2 = now();
    return { attemptId: ref.id, status: f.status, title: stats.cleanTitle(f.title), result: resultOf(f, t2), receiptId: f.receiptId || receiptOf(ref.id, f.submittedAtMs), submittedAtMs: f.submittedAtMs, lateExcluded: late, serverNowMs: t2 };
  }

  async function pauseAttempt(request, d) {
    const uid = request.auth.uid; const { ref, a } = await ownAttempt(uid, d && d.attemptId); const t = now();
    if (a.status !== 'in_progress') throw new HttpsError('failed-precondition', 'This test is finished.');
    if (!pausable(a)) throw new HttpsError('failed-precondition', 'Ranked and live examinations cannot be paused.');
    if (isPaused(a)) return { attemptId: ref.id, serverNowMs: t, ...pauseInfo(a) };
    if (expiredAt(a, t) || a.deadlineAtMs <= t) { await finalise(ref, 'time'); throw new HttpsError('deadline-exceeded', 'Time is up. Your test has been submitted.'); }
    let out = null;
    await db.runTransaction(async (tx) => { const cur = (await tx.get(ref)).data();
      if (cur.status !== 'in_progress') throw new HttpsError('failed-precondition', 'This test is finished.');
      if (isPaused(cur)) { out = cur; return; }
      const used = Number(cur.pauseCount) || 0; if (used >= MAX_PAUSES) throw new HttpsError('resource-exhausted', 'You have used all ' + MAX_PAUSES + ' pauses for this paper. Finish it in one go now.');
      const upd = { pausedAtMs: t, remainingMs: Math.max(0, cur.deadlineAtMs - t), pauseCount: used + 1, pauseLog: [...(cur.pauseLog || []), { pausedAtMs: t }] };
      tx.update(ref, upd); out = { ...cur, ...upd }; });
    return { attemptId: ref.id, serverNowMs: t, ...pauseInfo(out) };
  }
  async function resumeAttempt(request, d) {
    const uid = request.auth.uid; const { ref, a } = await ownAttempt(uid, d && d.attemptId); const t = now();
    if (a.status !== 'in_progress') throw new HttpsError('failed-precondition', 'This test is finished.');
    let out = a;
    await db.runTransaction(async (tx) => { const cur = (await tx.get(ref)).data(); out = cur;
      if (cur.status !== 'in_progress' || !isPaused(cur)) return;
      const log = [...(cur.pauseLog || [])]; if (log.length) log[log.length - 1] = { ...log[log.length - 1], resumedAtMs: t };
      const upd = { pausedAtMs: null, deadlineAtMs: t + Math.max(0, Number(cur.remainingMs) || 0), remainingMs: null, pausedTotalMs: (Number(cur.pausedTotalMs) || 0) + (t - cur.pausedAtMs), pauseLog: log };
      tx.update(ref, upd); out = { ...cur, ...upd }; });
    return { attemptId: ref.id, serverNowMs: t, deadlineAtMs: out.deadlineAtMs, ...pauseInfo(out) };
  }

  // Answer sheet (owner decision 2 Jan 2027): after submission the learner gets every question with their answer, the correct
  // answer, the marks for it and the explanation. Only for the learner's own submitted attempt; a live or ranked result only
  // after its release time. Keys never leave the server before that.
  async function answerSheet(request, d) {
    const uid = request.auth.uid; const { ref, a } = await ownAttempt(uid, d && d.attemptId); const t = now();
    if (a.status !== 'submitted') throw new HttpsError('failed-precondition', 'The answer sheet opens after you submit the test.');
    if (a.ranked && a.resultReleaseAtMs > t) throw new HttpsError('failed-precondition', 'The answer sheet opens when the result is released.', { releaseAtMs: a.resultReleaseAtMs });
    const [its, ks, rs] = await Promise.all([db.getAll(...a.itemIds.map((x) => db.doc('examItems/' + x))), db.getAll(...a.itemIds.map((x) => db.doc('examKeys/' + x))), db.doc('examResponses/' + ref.id).get()]);
    const bp = stats.BLUEPRINTS[a.examId]; const engOnly = new Set((bp ? bp.sections : []).filter((x) => x.englishOnly).map((x) => x.subject));
    const resp = (rs.exists && rs.data().r) || {};
    const items = its.map((x, i) => ({ id: a.itemIds[i], ...(x.exists ? x.data() : {}) })); const keyMap = new Map(ks.map((x, i) => [a.itemIds[i], x.exists ? x.data() : { correctOptionIds: [] }]));
    const sc = scorer.scoreAttempt(items, keyMap, resp);
    const questions = items.map((q, i) => { const k = keyMap.get(q.id); const id = q.id; const scan = q.delivery === 'scan'; const eo = !scan && engOnly.has(q.subject); const pi = sc.perItem[id] || { t: 0, outcome: 'blank' };
      return { n: i + 1, subject: q.subject, subjectName: SUBJ_NAME[q.subject] || q.subject, category: q.category, selection: q.selection || (q.category === 'II' ? 'multiple' : 'single'), marks: q.marks || (q.category === 'II' ? 2 : 1),
        delivery: scan ? 'scan' : 'text', en: scan ? '' : q.en || '', bn: eo || scan ? '' : q.bn || '', options: (q.options || []).map((o) => ({ id: o.id, en: scan ? '' : o.en, bn: eo || scan ? '' : o.bn || '' })), figure: q.figure || null,
        yours: (resp[id] && resp[id].s) || [], marked: !!(resp[id] && resp[id].m), correct: k.correctOptionIds || [], outcome: pi.outcome, earned: pi.t / scorer.T,
        provisional: pi.provisional ? { outcome: pi.provisional.outcome, earned: pi.provisional.t / scorer.T } : null, authority: k.authority || null, scoring: k.scoring || null,
        explanationEn: k.explanationEn || '', explanationBn: eo ? '' : k.explanationBn || '', source: k.boardNotice || '' }; });
    return { attemptId: ref.id, title: stats.cleanTitle(a.title), mode: a.mode, submittedAtMs: a.submittedAtMs, serverNowMs: t, result: resultOf(a, t), delivery: items.some((x) => x.delivery === 'scan') ? 'scan' : 'text', questions };
  }

  // Scans of the learner's own attempt, a few at a time (the current question and its neighbours). Drafts and other people's
  // attempts are never reachable: the attempt must be the caller's, and only its pinned questions are served.
  async function attemptScans(request, d) {
    const uid = request.auth.uid; const { a } = await ownAttempt(uid, d && d.attemptId);
    if (isPaused(a) && a.status === 'in_progress') throw new HttpsError('failed-precondition', 'This test is paused. Resume it first.', { code: 'paused' });
    const ns = [...new Set((Array.isArray(d.ns) ? d.ns : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= a.itemIds.length))].slice(0, 6);
    const snaps = ns.length ? await db.getAll(...ns.map((n) => db.doc('examScans/' + a.itemIds[n - 1]))) : [];
    return { scans: snaps.map((s, i) => (s.exists ? { n: ns[i], mime: s.data().mime || 'image/jpeg', data: s.data().data } : { n: ns[i], missing: true })) };
  }
  // Owner 2 Jan 2027: a previous year paper can be downloaded any time, before or after a test: the question paper alone, or
  // the answer key with the explanations. Only papers that learners can see (published, or a draft for the owner's preview
  // logins), only for a signed-in Exam Hub learner. Built on the server per request; nothing is put in the page's code.
  async function pyqPaperFor(uid, id) {
    await profileOf(uid); const ps = await db.doc('paperVersions/' + String(id || '').slice(0, 80)).get(); const p = ps.exists ? ps.data() : null;
    if (!p || !p.pyq) throw new HttpsError('not-found', 'This paper was not found.');
    if (!(p.status === 'published' && p.clearedForUse === true)) { const c = await db.doc('platformConfig/examHub').get().catch(() => null);
      const prev = ((c && c.exists && c.data().previewUids) || []).includes(uid); if (!(p.status === 'draft' && prev)) throw new HttpsError('not-found', 'This paper was not found.'); }
    return { id: ps.id, p };
  }
  async function pyqDownload(request, d) {
    const uid = request.auth.uid; const part = d && d.part === 'key' ? 'key' : 'paper'; const { id, p } = await pyqPaperFor(uid, d && d.paperVersionId);
    const ids = p.itemIds || []; const [its, ks] = await Promise.all([db.getAll(...ids.map((x) => db.doc('examItems/' + x))), part === 'key' ? db.getAll(...ids.map((x) => db.doc('examKeys/' + x))) : []]);
    const bp = stats.BLUEPRINTS[p.examId]; const engOnly = new Set((bp ? bp.sections : []).filter((x) => x.englishOnly).map((x) => x.subject));
    const questions = its.map((x, i) => { const q = x.exists ? x.data() : {}; const scan = q.delivery === 'scan'; const eo = !scan && engOnly.has(q.subject);
      const out = { n: i + 1, subject: q.subject, subjectName: SUBJ_NAME[q.subject] || q.subject, category: q.category, selection: q.selection || (q.category === 'II' ? 'multiple' : 'single'), marks: q.marks || (q.category === 'II' ? 2 : 1),
        delivery: scan ? 'scan' : 'text', en: scan ? '' : q.en || '', bn: eo || scan ? '' : q.bn || '', options: (q.options || []).map((o) => ({ id: o.id, en: scan ? '' : o.en || '', bn: eo || scan ? '' : o.bn || '' })),
        figure: q.figure || null, picture: !!q.scanPath || scan };
      if (part === 'key') { const k = ks[i] && ks[i].exists ? ks[i].data() : {}; Object.assign(out, { correct: k.correctOptionIds || [], authority: k.authority || null, scoring: k.scoring || null,
        explanationEn: k.explanationEn || '', explanationBn: eo ? '' : k.explanationBn || '', source: k.boardNotice || '' }); }
      return out; });
    return { paperVersionId: id, part, title: stats.cleanTitle(p.title), year: p.year || null, shift: p.shift || null, bookletSeries: p.bookletSeries || '', minutes: p.minutes || (p.durationSeconds ? Math.round(p.durationSeconds / 60) : null),
      maxScore: p.maxScore || null, keyStatus: p.keyStatus || 'official', draft: p.status === 'draft', delivery: questions.some((x) => x.delivery === 'scan') ? 'scan' : 'text', questions };
  }
  async function pyqPictures(request, d) {
    const uid = request.auth.uid; const { p } = await pyqPaperFor(uid, d && d.paperVersionId); const ids = p.itemIds || [];
    const ns = [...new Set((Array.isArray(d.ns) ? d.ns : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= ids.length))].slice(0, 6);
    const snaps = ns.length ? await db.getAll(...ns.map((n) => db.doc('examScans/' + ids[n - 1]))) : [];
    return { scans: snaps.map((s, i) => (s.exists ? { n: ns[i], mime: s.data().mime || 'image/jpeg', data: s.data().data } : { n: ns[i], missing: true })) };
  }
  // Practice mode (previous year papers): the learner checks one question; the answer then locks and the key and note are shown.
  async function checkAnswer(request, d) {
    const uid = request.auth.uid; const { ref, a } = await ownAttempt(uid, d && d.attemptId); const t = now();
    // Owner 2 Jan 2027 night: no answer is shown during any test, Practice mode included. Answers open on the answer sheet after submission.
    if (a) throw new HttpsError('failed-precondition', 'Answers are shown on your answer sheet after you submit.');
    if (a.status !== 'in_progress') throw new HttpsError('failed-precondition', 'This test is finished.', { code: 'finished' });
    const n = Number(d.n); if (!(Number.isInteger(n) && n >= 1 && n <= a.itemIds.length)) throw new HttpsError('invalid-argument', 'Choose a question.');
    const id = a.itemIds[n - 1];
    if (Array.isArray(d.change && d.change.s)) await applyChanges(ref, a, uid, [{ ...d.change, q: id }], t);
    const rref = db.doc('examResponses/' + ref.id);
    await db.runTransaction(async (tx) => { const cur = (await tx.get(rref)).data() || { uid, attemptId: ref.id, r: {}, visited: [] }; tx.set(rref, { ...cur, checked: { ...(cur.checked || {}), [id]: t } }); });
    const [it, k, rs] = await Promise.all([db.doc('examItems/' + id).get(), db.doc('examKeys/' + id).get(), rref.get()]);
    const q = { id, ...(it.exists ? it.data() : {}) }; const key = k.exists ? k.data() : { correctOptionIds: [] }; const resp = (rs.data().r || {});
    const pi = scorer.scoreAttempt([q], new Map([[id, key]]), resp).perItem[id];
    return { n, correct: key.correctOptionIds || [], yours: (resp[id] && resp[id].s) || [], outcome: pi.outcome, earned: pi.t / scorer.T, provisional: pi.provisional ? { outcome: pi.provisional.outcome, earned: pi.provisional.t / scorer.T } : null,
      authority: key.authority || null, scoring: key.scoring || null, explanationEn: key.explanationEn || '', explanationBn: key.explanationBn || '', source: key.boardNotice || '' };
  }
  // W071: bookmarks. A learner bookmarks a question of an attempt they took; the list is theirs alone.
  async function bookmark(request, d) {
    const uid = request.auth.uid; const { a } = await ownAttempt(uid, d && d.attemptId); const n = Number(d.n);
    if (!(Number.isInteger(n) && n >= 1 && n <= a.itemIds.length)) throw new HttpsError('invalid-argument', 'Choose a question.');
    const id = a.itemIds[n - 1]; const ref = db.doc('examBookmarks/' + uid + '_' + id);
    if (d.on === false) await ref.delete(); else await ref.set({ uid, examId: a.examId, itemId: id, attemptId: d.attemptId, number: n, paperTitle: stats.cleanTitle(a.title), atMs: now() });
    return { ok: true, on: d.on !== false };
  }
  async function bookmarks(request) {
    const uid = request.auth.uid; const q = await db.collection('examBookmarks').where('uid', '==', uid).limit(500).get().catch(() => ({ docs: [] }));
    return { items: q.docs.map((x) => ({ itemId: x.data().itemId, attemptId: x.data().attemptId || null, number: x.data().number || null, paperTitle: x.data().paperTitle || '', atMs: x.data().atMs || 0 })).sort((p, r) => r.atMs - p.atMs) };
  }
  // W072: the wrong answer notebook, newest first, filtered by reason; mastered items stay listed but marked.
  async function notebook(request) {
    const uid = request.auth.uid; const q = await db.collection('examRevisionItems').where('uid', '==', uid).limit(1000).get().catch(() => ({ docs: [] }));
    return { items: q.docs.map((x) => ({ id: x.id, reason: x.data().reason, attemptId: x.data().attemptId || null, number: x.data().number || null, paperTitle: x.data().paperTitle || '', subject: x.data().subject || '', atMs: x.data().atMs || 0, mastered: !!x.data().mastered }))
      .sort((p, r) => r.atMs - p.atMs) };
  }
  // W071: "Report an error" carries the paper, version and question number; the owner sees open reports in the review queue.
  async function reportQuestion(request, d) {
    const uid = request.auth.uid; const { a } = await ownAttempt(uid, d && d.attemptId); const n = Number(d.n); const text = String((d && d.text) || '').trim().slice(0, 1000);
    if (!(Number.isInteger(n) && n >= 1 && n <= a.itemIds.length)) throw new HttpsError('invalid-argument', 'Choose a question.');
    if (text.length < 5) throw new HttpsError('invalid-argument', 'Describe the problem in a few words.');
    const recent = await db.collection('examReports').where('uid', '==', uid).where('atMs', '>', now() - 3600000).limit(21).get().catch(() => ({ size: 0 }));
    if (recent.size > 20) throw new HttpsError('resource-exhausted', 'Too many reports in the last hour. Please try again later.');
    const ref = await db.collection('examReports').add({ uid, examId: a.examId, attemptId: d.attemptId, paperId: a.paperVersionId || null, number: n, itemId: a.itemIds[n - 1], text, atMs: now(), open: true });
    return { ok: true, reportId: ref.id };
  }

  // W042: mark a revision item mastered (or not). Past scores and attempts are never touched.
  async function revisionMaster(request, d) {
    const uid = request.auth.uid; await profileOf(uid); const id = String((d && d.id) || '');
    const ref = db.doc('examRevisionItems/' + id); const s = await ref.get();
    if (!id || !s.exists || s.data().uid !== uid) throw new HttpsError('not-found', 'Revision item not found.');
    await ref.update({ mastered: d.mastered === true, masteredAtMs: d.mastered === true ? now() : null });
    return { id, mastered: d.mastered === true };
  }

  return { pyqDownload, pyqPictures, catalogue, me, register, activateExam, dashboard, profileSave, setExam, notifications, notificationsRead, syllabusSet, config, modeOptions, modePreview, startInfo, startAttempt, attemptStatus, attemptPaper, saveResponses, submitAttempt, pauseAttempt, resumeAttempt, answerSheet, claimAttempt, finaliseExpired, attemptScans, checkAnswer, bookmark, bookmarks, notebook, reportQuestion, revisionMaster };
}

module.exports = { makeExamHub, checkForm, newAspirantId, EXAMS, MODES };
