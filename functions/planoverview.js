'use strict';
// Four-plan Phase 04: failed background jobs for the Super Admin Plan overview. Read-only.
const failedOf = (d) => {
  const f = d.failed;
  return (typeof f === 'number' && f > 0) || (Array.isArray(f) && f.length > 0) || d.ok === false || d.status === 'failed' || (typeof d.error === 'string' && d.error !== '');
};
const iso = (v) => (v && typeof v.toDate === 'function' ? v.toDate().toISOString() : typeof v === 'string' ? v.slice(0, 30) : '');
function makePlanOverviewApi({ db, requirePlatformAdmin }) {
  return {
    async jobs(request) {
      await requirePlatformAdmin(request);
      const snap = await db.collection('platformJobs').orderBy('at', 'desc').limit(60).get();
      const rows = snap.docs.map((d) => ({ id: d.id, at: iso(d.data().at), failed: failedOf(d.data()) }));
      const bad = rows.filter((r) => r.failed);
      return { checked: rows.length, failed: bad.length, items: bad.slice(0, 10) };
    },
  };
}
module.exports = { makePlanOverviewApi, failedOf };
