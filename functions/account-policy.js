'use strict';
// AZIZ Option A account policy (Website & Database Volume 01, Mark 02: W011, W013-W016).
// One Firebase login (UID) has one origin: the product it first registered. The origin decides what else it may activate:
//   tuition first  → may add one Exam Hub profile, by an explicit activation, and switch between them. Owner's decision 31 Dec 2026: a tuition
//                    login can NOT add a Coaching Centre; a coaching centre is always a new registration with its own owner email.
//   coaching first → Coaching Centre only
//   exam first     → Exam Hub only (more target exams stay inside the one profile)
// Schools are not an origin: school access is kept as it is, separately. The origin is stored once (accountOrigins/{uid}, server only),
// in the same transaction that creates the first product, so two first registrations at the same moment cannot both win.

const PRODUCTS = ['tuition', 'coaching', 'exam'];
const NAME = { tuition: 'Tuition', coaching: 'Coaching Centre', exam: 'Exam Hub' };

// decide(origin, product, { activate }) → { ok, mode: 'create' | 'existing' | 'activate', origin } or { ok: false, code, message }
function decide(origin, product, o = {}) {
  if (!PRODUCTS.includes(product)) return { ok: false, code: 'invalid-argument', message: 'Unknown product.' };
  if (!origin) return { ok: true, mode: 'create', origin: product };
  if (!PRODUCTS.includes(origin)) return { ok: false, code: 'failed-precondition', message: 'This account cannot add ' + NAME[product] + '.' };
  if (origin === product) return { ok: true, mode: 'existing', origin };
  if (origin === 'tuition' && product === 'coaching') return { ok: false, code: 'permission-denied', message: 'A tuition login cannot add a Coaching Centre. To run a coaching centre, register it as a new Coaching Centre owner with a different email.' };
  if (origin === 'tuition') {
    if (o.activate === true) return { ok: true, mode: 'activate', origin };
    return { ok: false, code: 'failed-precondition', needsActivation: true, message: 'Your account started with Tuition. Add ' + NAME[product] + ' from "Add workspace" after signing in at /login.' };
  }
  if (origin === 'coaching') return { ok: false, code: 'permission-denied', message: 'This is a Coaching Centre account. Tuition and Exam Hub cannot be added to it. Use a different email for those.' };
  return { ok: false, code: 'permission-denied', message: 'This account is for Exam Hub only. Use a different email for a tuition or coaching account.' };
}

// What "Add workspace" may offer. have = { coaching: bool, exam: bool }. Coaching and exam first get nothing (W014, W015).
function addOptions(origin, have = {}) {
  if (origin !== 'tuition') return [];
  const out = [];
  if (!have.exam) out.push({ product: 'exam', name: 'Add Exam Hub', action: 'activateExam' });
  return out;
}

// A safe place to return to after sign-in: an internal path only (no other site, no protocol, no //), and one of this login's own places.
const NEXT = /^\/(?!\/)[a-z0-9\-/]{0,60}(\?[A-Za-z0-9=&%._-]{0,120})?(#\/[A-Za-z0-9/_=.-]{0,80})?$/;
function safeNext(next, items) {
  const s = String(next || '');
  if (!NEXT.test(s)) return '';
  const path = s.split(/[?#]/)[0].replace(/\/$/, '') || '/';
  if (path === '/account') return s; // the Account Centre
  return items.some((w) => String(w.url || '').split(/[?#]/)[0] === path) ? s : '';
}

// Mark 03 (W018): what to do with a return link (for example a mock-test invitation opened from WhatsApp).
//   ok       → one of this login's own places: go there
//   activate → a product this login may add (a tuition-first login and an Exam Hub link): ask to confirm, then go
//   blocked  → a product this login cannot have: say why and offer its own home
const PRODUCT_OF = { '/exam-hub': 'exam', '/tuition': 'tuition', '/coaching': 'coaching', '/app': 'school' };
function nextCheck(next, items, origin, adds) {
  const s = String(next || ''); if (!s) return null;
  const ok = safeNext(s, items); if (ok) return { status: 'ok', url: ok };
  if (!NEXT.test(s)) return { status: 'ignored' };
  const path = s.split(/[?#]/)[0].replace(/\/$/, '') || '/'; const product = PRODUCT_OF[path];
  if (!product) return { status: 'ignored' };
  if (product === 'exam' && (adds || []).some((a) => a.product === 'exam')) return { status: 'activate', product, url: s };
  const why = product === 'school' ? 'This link is for a school this login does not belong to. Ask the school to invite this email.' : (decide(origin, product).message || 'This link is for ' + NAME[product] + ', which this login does not have.');
  return { status: 'blocked', product, message: why };
}

function makeAccountPolicy({ db, HttpsError, Timestamp, baseTenantId }) {
  const originRef = (uid) => db.doc('accountOrigins/' + uid);
  // Accounts made before Mark 02 have no origin record: it is worked out once from what they registered.
  async function legacyOrigin(uid) {
    const [exam, inst] = await Promise.all([db.doc('examProfiles/' + uid).get(), db.doc('institutions/' + baseTenantId(uid)).get()]);
    if (inst.exists && ['tuition', 'coaching'].includes(inst.data().type)) return inst.data().type;
    if (exam.exists) return 'exam';
    return null;
  }
  async function originOf(uid) {
    const o = await originRef(uid).get();
    if (o.exists) return o.data().origin;
    return legacyOrigin(uid);
  }
  // Inside a transaction: read the stored origin (or the legacy one), decide, and claim the origin if none is stored yet.
  async function check(tx, uid, product, o = {}) {
    const ref = originRef(uid); const snap = await tx.get(ref);
    const origin = snap.exists ? snap.data().origin : (o.legacy === undefined ? null : o.legacy);
    const d = decide(origin, product, o);
    if (!d.ok) throw new HttpsError(d.code, d.message, d.needsActivation ? { needsActivation: true } : undefined);
    const claim = snap.exists ? null : () => tx.create(ref, { uid, origin: origin || product, source: origin ? 'existing-account' : 'first-registration', at: Timestamp.now() });
    return { ...d, origin: origin || product, claim };
  }
  const error = (d) => new HttpsError(d.code, d.message);
  return { originOf, legacyOrigin, check, error, decide };
}

module.exports = { decide, addOptions, safeNext, nextCheck, makeAccountPolicy, PRODUCTS, NAME };
