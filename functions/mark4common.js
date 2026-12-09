'use strict';
// AZIZ One Mark 04 (Phases 14 to 16): helpers the four new modules share. Nothing here writes.
const MS = require('./membership');

function makeBase({ db, gate, HttpsError, clock = () => Date.now() }) {
  const needUser = (request) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); return request.auth.uid; };
  async function limit(key, bucket) {
    let r; try { r = await gate.takeRate(key, bucket); } catch { throw new HttpsError('unavailable', 'Could not check just now. Try again in a minute.'); }
    if (!r.ok) { const m = Math.max(1, Math.ceil((r.retryAfterMs || 60000) / 60000)); throw new HttpsError('resource-exhausted', 'Too many requests. Try again in about ' + m + ' minute' + (m === 1 ? '' : 's') + '.'); }
  }
  // The places this account works right now: a membership that ended, was archived or is suspended is not here (ECO194, ECO210, ECO224).
  async function livePlaces(uid) {
    const now = clock(); const places = new Map();
    const mems = await db.collection('identityMemberships').where('uid', '==', uid).limit(100).get();
    for (const m of mems.docs) if (MS.isLive(m.data(), now)) places.set(m.data().scopeId, { scope: m.data().scope, id: m.data().scopeId, type: m.data().type || '', role: m.data().role });
    const old = await db.collection('memberships').where('uid', '==', uid).limit(50).get();
    for (const m of old.docs) if (m.data().status === 'active' && !places.has(m.data().tenantId)) places.set(m.data().tenantId, { scope: 'institution', id: m.data().tenantId, type: '', role: m.data().role, teacherId: m.data().teacherId || '' });
    return places;
  }
  // Every membership the account ever had, live or not: used only to decide who may ask for an employment certificate.
  async function everPlaces(uid) {
    const out = new Map();
    const mems = await db.collection('identityMemberships').where('uid', '==', uid).limit(200).get();
    for (const m of mems.docs) { const d = m.data(); const o = out.get(d.scopeId); const startedMs = Number(d.startedMs || d.createdMs || 0); const endedMs = Number(d.endedMs || 0); if (!o || startedMs < o.startedMs) out.set(d.scopeId, { scope: d.scope, id: d.scopeId, type: d.type || '', role: d.role || '', startedMs, endedMs, live: MS.isLive(d, clock()) }); }
    const old = await db.collection('memberships').where('uid', '==', uid).limit(100).get();
    for (const m of old.docs) { const d = m.data(); if (!out.has(d.tenantId)) out.set(d.tenantId, { scope: 'institution', id: d.tenantId, type: '', role: d.role || '', startedMs: 0, endedMs: 0, live: d.status === 'active' }); }
    return out;
  }
  const isoDate = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')) ? v : '');
  return { needUser, limit, livePlaces, everPlaces, isoDate };
}
module.exports = { makeBase };
