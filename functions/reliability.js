'use strict';
// AZIZ One Mark 04 Phase 16 (ECO228, ECO233): what the server does when a phone reconnects.
//   teacherSyncWrites  a list of changes made offline. Each is answered on its own: applied, or refused with a reason.
//     - refused as "stale" when the record changed somewhere else after the phone last read it (the phone sends the version it read)
//     - refused as "not allowed" when the teacher no longer works at the place, or the change is for someone else's record
//   teacherResourceOpen  a link to a school or centre resource is opened only by someone who works there now, and only for that place's own files.
const { makeBase } = require('./mark4common');

const ALLOWED_HOSTS = ['azizschoolmanagementsystem.com', 'firebasestorage.googleapis.com', 'storage.googleapis.com'];
const REF = /^(institutions|schools)\/([A-Za-z0-9_-]{3,60})\/(materials|notices|files|assignments)\/[A-Za-z0-9_.-]{1,80}$/;

// Pure: is this write based on the latest version? version = updatedAtMs the phone read; current = what is stored now (0 when nothing is stored).
function staleCheck(baseVersion, current) {
  if (!Number.isInteger(baseVersion) || baseVersion < 0) return { ok: false, code: 'invalid', reason: 'This change has no version, so it cannot be applied safely.' };
  if (baseVersion !== current) return { ok: false, code: 'stale', reason: 'This was changed on another device after you last loaded it. Refresh and make the change again.' };
  return { ok: true };
}
// ECO233: a resource reference is a plain path to one of the place's own files, or an https link on an approved host. Nothing else.
function checkResource(ref) {
  if (typeof ref !== 'string' || ref.length > 300) return { ok: false, reason: 'That link is not valid.' };
  if (/^https:\/\//.test(ref)) { let u; try { u = new URL(ref); } catch { return { ok: false, reason: 'That link is not valid.' }; } if (u.username || u.password || !ALLOWED_HOSTS.includes(u.hostname)) return { ok: false, reason: 'That link is not on an approved AZIZ host.' }; return { ok: true, kind: 'url', url: u.toString() }; }
  const m = REF.exec(ref); if (!m || ref.includes('..')) return { ok: false, reason: 'That link is not valid.' };
  return { ok: true, kind: 'path', scope: m[1] === 'schools' ? 'school' : 'institution', scopeId: m[2] };
}

function makeReliabilityApi({ db, gate, HttpsError, clock = () => Date.now(), calendarSettings }) {
  const base = makeBase({ db, gate, HttpsError, clock });
  const KINDS = { calendarSettings: async (uid, w) => calendarSettings(uid, w) };
  async function syncWrites(request) {
    const uid = base.needUser(request); await base.limit('user:' + uid, 'teacher-sync');
    const list = (request.data || {}).writes; if (!Array.isArray(list) || !list.length || list.length > 25) throw new HttpsError('invalid-argument', 'Send between 1 and 25 changes.');
    const results = []; const places = await base.livePlaces(uid);
    for (const w of list) {
      const key = w && typeof w.key === 'string' ? w.key.slice(0, 60) : '';
      if (!w || !KINDS[w.kind]) { results.push({ key, ok: false, code: 'invalid', reason: 'Unknown kind of change.' }); continue; }
      if (w.uid !== undefined && w.uid !== uid) { results.push({ key, ok: false, code: 'not-allowed', reason: 'That record is not yours.' }); continue; }
      if (w.scopeId && !places.has(String(w.scopeId))) { results.push({ key, ok: false, code: 'not-allowed', reason: 'You no longer work at that place.' }); continue; }
      try { results.push({ key, ...(await KINDS[w.kind](uid, w)) }); } catch (error) { results.push({ key, ok: false, code: 'error', reason: error && error.message ? String(error.message).slice(0, 200) : 'Could not apply this change.' }); }
    }
    return { results, applied: results.filter((r) => r.ok).length, refused: results.filter((r) => !r.ok).length };
  }
  async function resourceOpen(request) {
    const uid = base.needUser(request); await base.limit('user:' + uid, 'teacher-sync'); const r = checkResource((request.data || {}).ref);
    if (!r.ok) throw new HttpsError('invalid-argument', r.reason);
    if (r.kind === 'path' && !(await base.livePlaces(uid)).has(r.scopeId)) throw new HttpsError('permission-denied', 'You do not have access to that resource.');
    if (r.kind === 'url') { const scopeId = String((request.data || {}).scopeId || ''); if (!(await base.livePlaces(uid)).has(scopeId)) throw new HttpsError('permission-denied', 'You do not have access to that resource.'); }
    return r.kind === 'url' ? { ok: true, url: r.url } : { ok: true, path: String(request.data.ref) };
  }
  return { syncWrites, resourceOpen };
}
module.exports = { staleCheck, checkResource, makeReliabilityApi };
