'use strict';
// AZIZ One, Mark 01 Phase 02 (ECO016 to ECO030): the AZIZ Universal ID (AUID) engine.
// A server-only module. It touches two Firestore collections that have NO browser rule (Admin SDK only):
//   auidRegistry/{AUID}        one document per issued ID. Never deleted, never reused (status active or retired).
//   auidOwners/{subject}_{type}  one document per holder and ID type. Makes repeated requests return the same ID.
//                              The holder is the account (uid) for a teacher, and the tenant for a coaching centre or school, so a
//                              centre keeps its ID when ownership moves to another account.
// An AUID is a public label, not a credential: knowing one grants nothing (ECO018).
const crypto = require('node:crypto');

// 31 characters: no I, L, O, 0 or 1, so an ID read aloud or printed cannot be mistaken (ECO016).
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const TYPES = Object.freeze({ teacher: 'TCH', coaching: 'COA', school: 'SCH', person: 'USR' }); // USR: the personal Account Centre ID (ACC008), one per sign-in account
const AUID = /^(TCH|COA|SCH|USR)[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{9}$/;
// Existing contracts that must stay untouched (ECO017, ECO030): per-institution teacher ids, batches, tenants.
const LEGACY = Object.freeze({ teacher: /^TC-[A-Z0-9]{6,20}$/, batch: /^BT-[A-Z0-9]{6,20}$/, tenant: /^ins-[0-9a-f]{20}$/ });
const MAX_ATTEMPTS = 8;

function isAuid(v) { return typeof v === 'string' && AUID.test(v); }
function typeOf(auid) { if (!isAuid(auid)) return null; const p = auid.slice(0, 3); return Object.keys(TYPES).find((k) => TYPES[k] === p) || null; }
function isLegacyId(v) { return typeof v === 'string' && Object.values(LEGACY).some((r) => r.test(v)); }

// randomInt is uniform, so there is no modulo bias.
function generate(type, randomInt = crypto.randomInt) {
  const prefix = TYPES[type]; if (!prefix) throw new Error('Unknown AUID type');
  let body = ''; for (let i = 0; i < 9; i += 1) body += ALPHABET[randomInt(ALPHABET.length)];
  return prefix + body;
}

// Returns { auid, created }. Safe to call twice or in parallel for the same account: the owner document is read inside the
// transaction, so only one ID is ever created per (subject, type) (ECO024, ECO028). A collision on the registry retries with a fresh
// candidate (ECO023). A retired or existing ID is never handed out again because its registry document is never removed (ECO021).
async function reserveAuid({ db, uid, type, tenantId = null, subject = uid, now = () => new Date(), randomInt = crypto.randomInt, maxAttempts = MAX_ATTEMPTS }) {
  if (!TYPES[type]) throw new Error('Unknown AUID type');
  if (typeof uid !== 'string' || !uid || uid.includes('/')) throw new Error('A valid account is required');
  if (typeof subject !== 'string' || !subject || subject.includes('/')) throw new Error('A valid ID holder is required');
  const ownerRef = db.doc('auidOwners/' + subject + '_' + type);
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidate = generate(type, randomInt);
    const regRef = db.doc('auidRegistry/' + candidate);
    const out = await db.runTransaction(async (tx) => {
      const owner = await tx.get(ownerRef);
      if (owner.exists) return { auid: owner.data().auid, created: false };
      const reg = await tx.get(regRef);
      if (reg.exists) return { collision: true };
      const at = now();
      tx.create(regRef, { auid: candidate, type, uid, tenantId, status: 'active', createdAt: at });
      tx.create(ownerRef, { auid: candidate, type, uid, tenantId, createdAt: at });
      return { auid: candidate, created: true };
    });
    if (!out.collision) return out;
  }
  const e = new Error('Could not reserve an ID. Try again.'); e.code = 'resource-exhausted'; throw e;
}

// Retire, never delete, so the ID can never be issued again (ECO021).
async function retireAuid({ db, auid, now = () => new Date() }) {
  if (!isAuid(auid)) throw new Error('Not an AUID');
  const ref = db.doc('auidRegistry/' + auid);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw new Error('Unknown AUID');
    tx.update(ref, { status: 'retired', retiredAt: now() });
  });
}

// Exact-ID lookup for services. Returns only the minimum (ECO026): no uid, no tenant.
async function verifyAuid({ db, auid }) {
  if (!isAuid(auid)) return { valid: false };
  const s = await db.doc('auidRegistry/' + auid).get();
  if (!s.exists) return { valid: false };
  const d = s.data(); return { valid: d.status === 'active', type: d.type, status: d.status };
}

module.exports = { ALPHABET, TYPES, AUID, LEGACY, MAX_ATTEMPTS, isAuid, typeOf, isLegacyId, generate, reserveAuid, retireAuid, verifyAuid };
