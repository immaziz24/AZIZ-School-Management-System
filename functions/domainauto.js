'use strict';
// Gap fixes, batch 11: automatic verification of a school's own domain (feature 067). Plain functions, so they can be tested without DNS.
// The school proves it owns the domain by adding a TXT record only it knows. When that record is found AND the address already opens our site
// over a valid secure certificate, the request is verified by the server. Attaching the domain at the web host is still a manual step.
const crypto = require('crypto');

const PROOF_HOST = '_aziz-verify';
const PROOF_PREFIX = 'aziz-verify=';
function proofFor(salt, schoolId, domain) {
  return crypto.createHmac('sha256', String(salt)).update(String(schoolId) + '|' + String(domain).trim().toLowerCase()).digest('hex').slice(0, 32);
}
const proofValue = (token) => PROOF_PREFIX + token;
// resolveTxt returns a list of records, each a list of text pieces. DNS may add pieces together, so they are joined.
function txtMatches(records, token) {
  const want = proofValue(token);
  return (records || []).some((record) => (Array.isArray(record) ? record.join('') : String(record)).trim() === want);
}
// verify only when ownership is proven, no other school holds the address, and the address is healthy. 'conflict' means another school holds it.
function autoDecision({ proofOk, health, mapOwner, schoolId }) {
  if (!proofOk) return 'wait';
  if (mapOwner && mapOwner !== schoolId) return 'conflict';
  return health === 'healthy' ? 'verify' : 'wait';
}
module.exports = { PROOF_HOST, PROOF_PREFIX, proofFor, proofValue, txtMatches, autoDecision };
