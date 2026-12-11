'use strict';
// Phase 08: compare each school's recorded counters with the real number of records, fix them, and say what is wrong.
// A counter BELOW the real count is dangerous (it lets extra records through), so that and over-limit schools are alerts.
function judge({ recorded, real, limit }) {
  const out = [];
  const r = Number(recorded) || 0; const n = Number(real) || 0;
  if (r < n) out.push({ kind: 'quota-drift-low', detail: 'counter ' + r + ', real ' + n });
  else if (r > n + 2) out.push({ kind: 'quota-drift-high', detail: 'counter ' + r + ', real ' + n });
  if (limit > 0 && n > limit) out.push({ kind: 'quota-exceeded', detail: 'real ' + n + ', limit ' + limit });
  return out;
}
// Runs over a page of schools. Never deletes or blocks anything. fix=true writes the real number into usage/main.
async function checkSchool({ db, Timestamp, schoolId, alert, fix = true }) {
  const base = 'schools/' + schoolId;
  const [bill, use] = await Promise.all([db.doc(base + '/billing/main').get(), db.doc(base + '/usage/main').get()]);
  const counts = {};
  for (const n of ['students', 'staff']) counts[n] = (await db.collection(base + '/' + n).count().get()).data().count;
  const b = bill.exists ? bill.data() : {}; const u = use.exists ? use.data() : {}; const found = [];
  for (const [k, limit] of [['students', Number(b.studentLimit) || 0], ['staff', Number(b.staffLimit) || 0]]) {
    for (const f of judge({ recorded: u[k], real: counts[k], limit })) { found.push({ ...f, what: k }); if (alert) await alert(f.kind + '-' + k, schoolId, f.detail); }
  }
  if (Number(b.storageMb) > 0 && Number(u.storageMb) > Number(b.storageMb)) { const f = { kind: 'quota-exceeded', what: 'storage', detail: 'used ' + Math.round(Number(u.storageMb)) + ' MB, limit ' + Number(b.storageMb) + ' MB' }; found.push(f); if (alert) await alert('quota-exceeded-storage', schoolId, f.detail); }
  if (fix && use.exists && (Number(u.students) !== counts.students || Number(u.staff) !== counts.staff)) await db.doc(base + '/usage/main').set({ students: counts.students, staff: counts.staff, updatedAt: Timestamp.now() }, { merge: true });
  return found;
}
module.exports = { judge, checkSchool };
