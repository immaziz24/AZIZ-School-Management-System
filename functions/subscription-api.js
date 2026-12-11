'use strict';
// Four-plan subscriptions (Phase 06), the parts that touch records: bulk migration preview and approval, downgrade at renewal,
// and the nightly step that applies what was scheduled. Nothing here deletes a student, a file or a school record.
const S = require('./subscription');
const DAY = 86400000;
const fnum = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

module.exports = function make({ db, Timestamp, logger, reapply, publish, audit, HttpsError }) {
  const tail = async (schoolId, fields) => {
    try { await reapply(schoolId, fields); } catch (error) { logger.warn('Add-on limits not re-applied', error); }
    try { await publish([schoolId]); } catch (error) { logger.warn('Entitlements not refreshed', error); }
  };
  const snapshotOf = (plan, version, price, limits) => { try { return S.makeSnapshot({ plan, planVersion: version, price, limits, now: Date.now() }); } catch (e) { return null; } };

  // Nightly: apply a scheduled downgrade and a scheduled version move once their day has come.
  async function applyDue(schoolId, day) {
    const mainRef = db.doc('schools/' + schoolId + '/billing/main'); const out = { downgrade: false, version: false };
    let main = (await mainRef.get()).data() || {};
    if (main.pendingDowngradeOn && main.pendingDowngradeOn <= day) {
      const ref = db.doc('schools/' + schoolId + '/billing/pendingDowngrade'); const pd = await ref.get();
      if (pd.exists && pd.data().status === 'scheduled') {
        const { plan, fields } = pd.data();
        await mainRef.update({ ...fields, pendingDowngradeOn: '' });
        const snap = snapshotOf(plan, String(main.planVersion || 'v1'), fields.monthlyPrice, { students: fields.studentLimit, staff: fields.staffLimit, storageMb: fields.storageMb });
        if (snap) await db.doc('schools/' + schoolId + '/billing/snapshot').set(snap);
        await ref.update({ status: 'applied', appliedAt: Timestamp.now() }); await tail(schoolId, fields); out.downgrade = true;
      } else await mainRef.update({ pendingDowngradeOn: '' });
      main = (await mainRef.get()).data() || {};
    }
    if (main.pendingVersionOn && main.pendingVersionOn <= day) {
      const ref = db.doc('schools/' + schoolId + '/billing/pendingVersion'); const pv = await ref.get();
      if (pv.exists && pv.data().status === 'waiting') {
        const planDoc = await db.doc('plans/' + main.plan).get(); const p = planDoc.exists ? planDoc.data() : null;
        const fields = { planVersion: pv.data().version };
        // Customer protection: a new version never lowers a limit the school already has, and never changes its price here.
        if (p && p.active === true) for (const k of ['studentLimit', 'staffLimit', 'storageMb']) fields[k] = Math.max(fnum(main[k]), fnum(p[k]));
        await mainRef.update({ ...fields, pendingVersionOn: '' });
        const snap = snapshotOf(main.plan, pv.data().version, main.monthlyPrice, { students: fields.studentLimit || main.studentLimit, staff: fields.staffLimit || main.staffLimit, storageMb: fields.storageMb || main.storageMb });
        if (snap) await db.doc('schools/' + schoolId + '/billing/snapshot').set(snap);
        await ref.update({ status: 'applied', appliedAt: Timestamp.now() }); await tail(schoolId, fields); out.version = true;
      } else await mainRef.update({ pendingVersionOn: '' });
    }
    return out;
  }

  // The list of schools the change would reach. Read only.
  const change = (d, now) => {
    const version = typeof d.newVersion === 'string' ? d.newVersion.trim().slice(0, 40) : '';
    if (!version) throw new HttpsError('invalid-argument', 'Give the new plan version, for example v2.');
    const policy = d.policy === undefined ? 'new_only' : d.policy;
    if (!S.POLICIES.includes(policy)) throw new HttpsError('invalid-argument', 'The policy is new_only, renewal or immediate.');
    const kind = d.kind === 'security' ? 'security' : 'commercial';
    const noticeSentMs = Number.isFinite(Date.parse(d.noticeSentOn)) ? Date.parse(d.noticeSentOn) : now;
    return { kind, policy, newVersion: version, publishedMs: now, noticeSentMs, noticeDays: d.noticeDays === undefined ? 30 : Math.max(0, Math.min(365, Math.round(fnum(d.noticeDays)))) };
  };
  async function loadSubs() {
    const schools = await db.collection('schools').limit(501).get();
    if (schools.size > 500) throw new HttpsError('failed-precondition', 'More than 500 schools: split the migration.');
    const subs = [];
    for (const s of schools.docs) {
      const b = await db.doc('schools/' + s.id + '/billing/main').get(); if (!b.exists) continue; const x = b.data();
      const startedMs = Date.parse(x.startedOn); const created = Number.isFinite(startedMs) ? startedMs : (s.data().createdAt && s.data().createdAt.toMillis ? s.data().createdAt.toMillis() : 0);
      subs.push({ tenantId: s.id, createdMs: created, renewsOnMs: Date.parse(x.renewsOn) || 0, agreement: x.agreement || null, status: x.status });
    }
    return subs;
  }
  async function previewMigration(d) {
    const now = Date.now(); const c = change(d, now); const subs = (await loadSubs()).filter((s) => s.status !== 'trial');
    const p = S.migrationPreview(subs, c, { now }); const ids = (a) => a.map((r) => r.tenantId);
    return { ok: true, change: c, total: p.total, now: ids(p.now), atRenewal: p.atRenewal.map((r) => ({ tenantId: r.tenantId, on: new Date(r.at).toISOString().slice(0, 10) })), untouched: p.untouched.map((r) => ({ tenantId: r.tenantId, why: r.why })) };
  }
  async function applyMigration(d, actor) {
    if (d.approved !== true) throw new HttpsError('failed-precondition', 'Approval is required: preview first, then approve.');
    const now = Date.now(); const c = change(d, now); const subs = (await loadSubs()).filter((s) => s.status !== 'trial');
    if (Number(d.expectedTotal) !== subs.length) throw new HttpsError('failed-precondition', 'The number of schools changed since the preview. Preview again.');
    const r = S.migrationApply(subs, c, { now }, { approved: true }); let nowN = 0; let later = 0;
    for (const u of r.updates) {
      const main = db.doc('schools/' + u.tenantId + '/billing/main');
      if (u.set.planVersion) { await main.update({ pendingVersionOn: new Date(now).toISOString().slice(0, 10) }); await db.doc('schools/' + u.tenantId + '/billing/pendingVersion').set({ version: c.newVersion, status: 'waiting', requestedBy: actor.uid, at: Timestamp.now() }); nowN += 1; }
      else { await main.update({ pendingVersionOn: new Date(u.set.pendingAt).toISOString().slice(0, 10) }); await db.doc('schools/' + u.tenantId + '/billing/pendingVersion').set({ version: c.newVersion, status: 'waiting', requestedBy: actor.uid, at: Timestamp.now() }); later += 1; }
    }
    await audit(actor.uid, actor.email, 'plan-version-migration', '', { change: c, applyNow: nowN, atRenewal: later });
    return { ok: true, scheduledForTonight: nowN, scheduledForRenewal: later };
  }

  // A downgrade waits for the renewal date. Over-quota schools are told what to do; nothing is deleted.
  async function scheduleDowngrade(d, actor, today) {
    const schoolId = d.schoolId; const target = d.plan;
    const [mainSnap, planSnap, usageSnap] = await Promise.all([db.doc('schools/' + schoolId + '/billing/main').get(), db.doc('plans/' + target).get(), db.doc('schools/' + schoolId + '/usage/main').get()]);
    if (!mainSnap.exists) throw new HttpsError('not-found', 'The school has no billing record.'); if (!planSnap.exists || planSnap.data().active !== true) throw new HttpsError('not-found', 'That plan is not available.');
    const main = mainSnap.data(); const plan = planSnap.data(); const usage = usageSnap.exists ? usageSnap.data() : {};
    if (main.status !== 'active') throw new HttpsError('failed-precondition', 'Only an active school can schedule a downgrade.');
    if (fnum(main.cycleMonths) > 1) throw new HttpsError('failed-precondition', 'Quarterly and yearly schools use the plan change screen.');
    if (!main.renewsOn || main.renewsOn <= today) throw new HttpsError('failed-precondition', 'The school has no future renewal date.');
    const r = S.planDowngrade({ sub: { plan: main.plan, renewsOnMs: Date.parse(main.renewsOn) }, target, usage: { students: fnum(usage.students), staff: fnum(usage.staff), storageMb: fnum(usage.storageMb) }, limits: { students: fnum(plan.studentLimit), staff: fnum(plan.staffLimit), storageMb: fnum(plan.storageMb) }, grandfather: d.grandfather === true, now: Date.now() });
    if (!r.ok) throw new HttpsError('failed-precondition', 'That is not a downgrade.');
    if (r.status === 'needs-remediation') throw new HttpsError('failed-precondition', 'The school uses more than the new plan allows (' + r.over.map((o) => o.what).join(', ') + '). Export or archive records, or keep the current plan. Nothing was deleted or changed.');
    const keep = (k, used) => (r.grandfathered ? Math.max(fnum(plan[k]), fnum(used)) : fnum(plan[k]));
    const fields = { plan: target, monthlyPrice: fnum(plan.monthlyPrice), studentLimit: keep('studentLimit', usage.students), staffLimit: keep('staffLimit', usage.staff), storageMb: keep('storageMb', usage.storageMb) };
    await db.doc('schools/' + schoolId + '/billing/pendingDowngrade').set({ plan: target, fields, status: 'scheduled', effectiveOn: main.renewsOn, grandfathered: r.over, requestedBy: actor.uid, at: Timestamp.now() });
    await db.doc('schools/' + schoolId + '/billing/main').update({ pendingDowngradeOn: main.renewsOn });
    await audit(actor.uid, actor.email, 'downgrade-schedule', schoolId, { from: main.plan, to: target, effectiveOn: main.renewsOn, grandfathered: r.over });
    return { ok: true, effectiveOn: main.renewsOn, deletes: [], historicalRecords: 'kept', featuresLost: r.featuresLost, grandfathered: r.over };
  }
  async function cancelDowngrade(schoolId, actor) {
    await db.doc('schools/' + schoolId + '/billing/pendingDowngrade').set({ status: 'cancelled', at: Timestamp.now(), requestedBy: actor.uid });
    await db.doc('schools/' + schoolId + '/billing/main').update({ pendingDowngradeOn: '' });
    await audit(actor.uid, actor.email, 'downgrade-cancel', schoolId, {}); return { ok: true };
  }
  return { applyDue, previewMigration, applyMigration, scheduleDowngrade, cancelDowngrade };
};
