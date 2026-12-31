'use strict';
// AZIZ Exam Hub, Volume 01 Mark 01 (W005, W006, W008). Public catalogue counts and the Exam Hub registration.
// The browser only collects the form; the server checks every field, keeps the profile, and never lets a school, tuition or
// coaching account (or one half way through such a signup) become an aspirant. Origin and multi-product rules (Mark 02) build on this.

const EXAMS = { 'wb-anm-gnm': { id: 'wb-anm-gnm', name: 'WB ANM & GNM' } };
const LANGS = ['en', 'bn'];
const MODES = ['fullMock', 'subject', 'chapter', 'topic', 'previousYear', 'daily', 'live']; // counted kinds of published paper
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0, O, 1, I

const clean = (s, max) => String(s == null ? '' : s).replace(/[<>\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

// Pure check of the registration form. Returns { ok, value } or { ok:false, errors }.
function checkForm(d, nowYear) {
  const e = {}; const v = {};
  v.displayName = clean(d.displayName, 60); if (v.displayName.length < 2) e.displayName = 'Enter your name (at least 2 letters).';
  v.targetExam = String(d.targetExam || ''); if (!EXAMS[v.targetExam]) e.targetExam = 'Choose the exam you are preparing for.';
  v.examYear = Number(d.examYear); if (!Number.isInteger(v.examYear) || v.examYear < nowYear || v.examYear > nowYear + 2) e.examYear = 'Choose the year you will sit the exam.';
  v.language = String(d.language || ''); if (!LANGS.includes(v.language)) e.language = 'Choose English or Bengali.';
  v.district = clean(d.district, 40);
  v.mobile = String(d.mobile || '').replace(/[\s()-]/g, ''); if (v.mobile && !/^\+91[6-9][0-9]{9}$/.test(v.mobile)) e.mobile = 'Enter a 10-digit Indian mobile number, or leave it empty.';
  v.alertFirstPaper = d.alertFirstPaper === true;
  if (d.examOnlyAcknowledged !== true) e.examOnlyAcknowledged = 'Please confirm that this account is for Exam Hub only.';
  if (d.termsAccepted !== true) e.termsAccepted = 'Accept the Terms and the Privacy policy to continue.';
  return Object.keys(e).length ? { ok: false, errors: e } : { ok: true, value: v };
}

function newAspirantId(rand) { let s = 'EXM'; for (let i = 0; i < 8; i++) s += ALPHABET[rand(ALPHABET.length)]; return s; }

const view = (p) => p ? { aspirantId: p.aspirantId, displayName: p.displayName, targetExams: p.targetExams || [], examYear: p.examYear, language: p.language, alertFirstPaper: !!(p.alerts && p.alerts.firstPaper) } : null;

function makeExamHub(deps) {
  const { db, HttpsError, Timestamp, workspacesOf, randomInt, now = () => Date.now() } = deps;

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
    const ws = await workspacesOf(request.auth.uid);
    return { signedIn: true, profile: null, hasBusinessAccount: ws.length > 0 };
  }

  async function register(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    if (request.auth.token.email_verified !== true) throw new HttpsError('failed-precondition', 'Confirm your email first.');
    const uid = request.auth.uid; const ref = db.doc('examProfiles/' + uid);
    const first = await ref.get(); if (first.exists) return { created: false, profile: view(first.data()) }; // the same request again
    const nowYear = new Date(now() + 19800000).getUTCFullYear();
    const c = checkForm(request.data || {}, nowYear);
    if (!c.ok) throw new HttpsError('invalid-argument', Object.values(c.errors)[0], { errors: c.errors });
    // W006 / W007: a school, tuition or coaching login (owner, teacher, parent or student) never becomes an aspirant here.
    const ws = await workspacesOf(uid);
    if (ws.length) throw new HttpsError('failed-precondition', 'This email already has an AZIZ school, tuition or coaching account, so it cannot become an Exam Hub profile here. Sign in at /app, or register Exam Hub with a different email.');
    const v = c.value;
    for (let tries = 0; tries < 6; tries++) {
      const aspirantId = newAspirantId(randomInt);
      const idRef = db.doc('examAspirantIds/' + aspirantId);
      const out = await db.runTransaction(async (tx) => {
        const [p, taken] = await Promise.all([tx.get(ref), tx.get(idRef)]);
        if (p.exists) return { created: false, profile: view(p.data()) };
        if (taken.exists) return null;
        const at = Timestamp.fromMillis(now());
        const profile = { uid, aspirantId, origin: 'exam', displayName: v.displayName, targetExams: [v.targetExam], examYear: v.examYear, language: v.language,
          district: v.district, mobile: v.mobile, alerts: { firstPaper: v.alertFirstPaper }, email: String(request.auth.token.email || '').toLowerCase(),
          termsAcceptedAt: at, createdAt: at, updatedAt: at };
        tx.create(ref, profile); tx.create(idRef, { uid, at });
        return { created: true, profile: view(profile) };
      });
      if (out) return out;
    }
    throw new HttpsError('unavailable', 'Please try again in a moment.');
  }

  return { catalogue, me, register };
}

module.exports = { makeExamHub, checkForm, newAspirantId, EXAMS, MODES };
