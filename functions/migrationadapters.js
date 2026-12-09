'use strict';
// AZIZ One Phase 04: the database side of the migration engine (migration.js). Used by the live functions and by the emulator pilot test,
// so the pilot runs exactly the code that would run live. It READS schools, members, memberships and Auth accounts, and only ever
// creates or deletes documents when migration.js asks it to (never under schools/ or memberships/).
const { COUNTED } = require('./migration');

function makeMigrationAdapters({ db, auth }) {
  const pages = async function* (query, size) { let last = null; for (;;) { let q = query.orderBy('__name__').limit(size); if (last) q = q.startAfter(last); const p = await q.get(); if (p.empty) return; yield p; last = p.docs[p.docs.length - 1]; } };
  const schoolIdsAll = async () => { const ids = []; for await (const p of pages(db.collection('schools'), 200)) p.docs.forEach((d) => ids.push(d.id)); return ids; };
  return {
    async records(schoolIds) {
      const out = []; const ids = schoolIds.length ? schoolIds : await schoolIdsAll();
      for (const id of ids) {
        const members = await db.collection('schools/' + id + '/members').get();
        members.docs.forEach((m) => out.push({ source: 'school', scopeId: id, uid: m.id, role: String(m.data().role || ''), active: m.data().active === true }));
      }
      if (!schoolIds.length) for await (const p of pages(db.collection('memberships'), 500)) p.docs.forEach((m) => out.push({ source: 'institution', scopeId: String(m.data().tenantId || ''), uid: String(m.data().uid || ''), role: String(m.data().role || ''), active: m.data().status === 'active', teacherId: m.data().teacherId || '' }));
      return out;
    },
    async users(uids) {
      const map = {};
      for (let i = 0; i < uids.length; i += 100) {
        const r = await auth.getUsers(uids.slice(i, i + 100).map((uid) => ({ uid })));
        r.users.forEach((u) => { map[u.uid] = { email: u.email || '', emailVerified: u.emailVerified === true, phone: u.phoneNumber || '', name: u.displayName || '' }; });
      }
      return map;
    },
    // Counts of the old history per school. If the count query is unavailable the documents are counted one by one; a failure is never recorded as a number that could match.
    async counts(schoolIds) {
      const ids = schoolIds.length ? schoolIds : await schoolIdsAll(); const out = {};
      for (const id of ids) for (const c of COUNTED) {
        const col = db.collection('schools/' + id + '/' + c);
        try { out[id + '/' + c] = (await col.count().get()).data().count; }
        catch { out[id + '/' + c] = (await col.get()).size; }
      }
      return out;
    },
    async create(path, data) { try { await db.doc(path).create(data); return true; } catch (error) { if (error.code === 6) return false; throw error; } },
    async remove(path) { await db.doc(path).delete(); },
    async openCases() { const s = await db.collection('duplicateCases').where('status', '==', 'open').limit(200).get(); return s.docs.map((d) => ({ id: d.id, ...d.data() })); },
  };
}
module.exports = { makeMigrationAdapters };
