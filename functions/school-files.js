'use strict';
// Access Control Centre, Mark 01 Phase 05 (ACC027): school files (e-books and the staff document vault) are opened through the server.
// Before this, the website asked Storage for a download URL. Such a URL carries a permanent token: anyone holding it could open
// the file, and removing someone's access did not stop it. Now every opening is a fresh request: the server checks who is asking,
// exactly as storage.rules does, and sends the file itself. No link is created, so removing access stops the next opening at once.
// Each time a file is served, any old download token on it is removed, so links shared before also stop working
// (scripts/acc-revoke-file-links.mjs does the same for every file, with a dry run first).
// This cannot take back a copy someone already downloaded; nothing can.
const SCHOOL = /^[a-z][a-z0-9-]{2,29}$/;
const KINDS = {
  ebook: { dir: 'ebooks', id: /^EB-[A-Za-z0-9-]{1,30}$/, maxBytes: 20 * 1024 * 1024 },
  staffDoc: { dir: 'staffDocs', id: /^SD-[A-Za-z0-9-]{1,30}$/, maxBytes: 5 * 1024 * 1024 },
};

// Same decision as storage.rules: staff documents for the owner and principal; e-books also for teachers and active family logins
// (never on Light, or a custom plan based on Light).
function mayOpen(kind, member, family, familyPlanOk) {
  const active = member && member.active === true;
  if (active && ['owner', 'principal'].includes(member.role)) return true;
  if (kind === 'staffDoc') return false;
  if (active && member.role === 'teacher') return true;
  return !!(family && family.active === true && familyPlanOk);
}

function makeSchoolFiles({ db, bucket, HttpsError, Timestamp, rateGate }) {
  const fail = (code, m) => new HttpsError(code, m);
  async function open(request) {
    if (!request.auth) throw fail('unauthenticated', 'Sign in first.');
    const d = request.data || {}; const schoolId = String(d.schoolId || ''); const k = Object.prototype.hasOwnProperty.call(KINDS, d.kind) ? KINDS[d.kind] : null; const id = String(d.id || '');
    if (!SCHOOL.test(schoolId) || !k || !k.id.test(id)) throw fail('invalid-argument', 'Unknown file.');
    const uid = request.auth.uid; const base = 'schools/' + schoolId + '/';
    const [m, f] = await Promise.all([db.doc(base + 'members/' + uid).get(), db.doc(base + 'familyAccess/' + uid).get()]);
    const member = m.exists ? m.data() : null; const family = f.exists ? f.data() : null;
    const familyPlanOk = family && !member ? await require('./plan-gate').familyAllowed(db, schoolId) : false;
    if (!mayOpen(d.kind, member, family, familyPlanOk)) throw fail('permission-denied', 'You cannot open this file.');
    // Access Control Mark 03 (ACC058): eBooks switched off for students or parents in Role permissions.
    if (family && !member && d.kind === 'ebook' && !(await require('./role-policy').familyScreenOn(db, schoolId, family.relation, 'portal-ebooks'))) throw fail('permission-denied', 'The school has switched eBooks off in your portal.');
    if (rateGate) await rateGate(schoolId, 'file-open');
    const file = bucket().file(base.replace(/\/$/, '') + '/' + k.dir + '/' + id);
    const [meta] = await file.getMetadata().catch(() => [null]);
    if (!meta) throw fail('not-found', 'This file is not there any more.');
    if (Number(meta.size) > k.maxBytes) throw fail('failed-precondition', 'This file is too large to open here.');
    const [buf] = await file.download();
    // Old links stop working: drop the permanent download token, if the file has one.
    if (meta.metadata && meta.metadata.firebaseStorageDownloadTokens) await file.setMetadata({ metadata: { firebaseStorageDownloadTokens: null } }).catch(() => {});
    if (d.kind === 'staffDoc') {
      await db.collection(base + 'auditLog').add({ actor: uid, action: 'save', target: 'staffDocuments', docId: id, at: new Date().toISOString(), detail: 'Opened a staff document',
        kind: 'file-opened', source: 'server', serverAt: Timestamp.now() }).catch(() => {});
    }
    return { contentType: String(meta.contentType || 'application/octet-stream'), data: buf.toString('base64') };
  }
  return { open };
}

module.exports = { KINDS, mayOpen, makeSchoolFiles };
