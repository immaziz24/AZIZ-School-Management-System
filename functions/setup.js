'use strict';
// Pricing roadmap, Phase 06: setup packages, setup project tracking and support reply deadlines.
// Projects live in setupProjects/{schoolId}. No database rule opens that collection: only these functions read or write it.

const PLAN_IDS = ['light', 'starter', 'elite', 'growth'];
// What each setup fee includes. A plan includes everything of the plans below it.
const ADDED = {
  light: [['template', 'Standard website template'], ['branding', 'School branding'], ['profile', 'School profile'], ['config', 'First configuration']],
  starter: [['import', 'Import of clean student and staff sheets'], ['roles', 'Role setup']],
  elite: [['styling', 'Enhanced website styling'], ['migration', 'Assisted data migration within the agreed scope'], ['workflows', 'Workflow setup'], ['readiness', 'Launch readiness review']],
  growth: [['design', 'Bespoke website design within the agreed scope'], ['advanced', 'Advanced workflow setup'], ['planning', 'Migration planning'], ['rollout', 'Dedicated rollout coordination']],
};
const PACKAGES = Object.fromEntries(PLAN_IDS.map((id, i) => [id, { training: i + 1, deliverables: PLAN_IDS.slice(0, i + 1).flatMap((p) => ADDED[p]) }]));
const STAGES = [['discovery', 'Discovery'], ['scope', 'Scope sign-off'], ['configuration', 'Configuration'], ['validation', 'Validation'], ['training', 'Training'], ['acceptance', 'Acceptance'], ['golive', 'Go-live']];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const whole = (v, min, max) => { const n = Number(v); return String(v ?? '').trim() !== '' && Number.isInteger(n) && n >= min && n <= max ? n : null; };
const isDate = (v) => DATE.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z'));

const newProject = (planId, today) => ({ planId, startedOn: today, stages: {}, done: {}, trainings: [], scope: null, fee: null });
const nextStage = (p) => (STAGES.find(([id]) => !p.stages[id]) || [''])[0];

// One change to a project. Returns { project } or { error }. The project passed in is not altered.
function change(project, action, data, today) {
  const p = JSON.parse(JSON.stringify(project));
  const d = data || {};
  const pack = PACKAGES[p.planId];
  const fail = (error) => ({ error });
  if (p.stages.golive && action !== 'reopen') return fail('This school is already live. Reopen the last step to change it.');
  if (action === 'scope') {
    if (!p.stages.discovery) return fail('Finish discovery first.');
    if (p.fee) return fail('The setup fee is recorded, so the agreed scope is fixed.');
    if (p.stages.configuration) return fail('Configuration has started. Reopen the steps to change the scope.');
    const records = whole(d.records, 0, 100000); const revisions = whole(d.revisions, 0, 20); const goLiveBy = str(d.goLiveBy, 10); const agreedWith = str(d.agreedWith, 80);
    if (records === null) return fail('Enter the number of records to migrate (0 if none).');
    if (revisions === null) return fail('Enter the number of revisions, 0 to 20.');
    if (!isDate(goLiveBy) || goLiveBy < today) return fail('Choose a go-live date from today onwards.');
    if (agreedWith.length < 2) return fail('Enter who at the school agreed this.');
    p.scope = { records, revisions, goLiveBy, agreedWith, agreedOn: today, note: str(d.note, 500) };
    p.stages.scope = { on: today, note: '' };
    return { project: p };
  }
  if (action === 'fee') {
    if (!p.scope) return fail('Record the agreed records, revisions and timeline before the setup fee.');
    if (p.fee) return fail('The setup fee is already recorded.');
    const amount = whole(d.amount, 1, 10000000); const on = str(d.on, 10) || today;
    if (amount === null) return fail('Enter the amount received in whole rupees.');
    if (!isDate(on) || on > today) return fail('Choose the date the money came, not a future date.');
    p.fee = { amount, on };
    return { project: p };
  }
  if (action === 'deliverable') {
    const key = str(d.key, 20);
    if (!pack.deliverables.some(([k]) => k === key)) return fail('That item is not in this package.');
    if (!p.scope) return fail('Get the scope signed off first.');
    if (p.stages.acceptance) return fail('The school has accepted. Reopen acceptance to change items.');
    if (d.done === true) p.done[key] = today; else delete p.done[key];
    return { project: p };
  }
  if (action === 'training') {
    if (!p.scope) return fail('Get the scope signed off first.');
    if (p.trainings.length >= pack.training) return fail('All ' + pack.training + ' training sessions of this package are recorded.');
    const on = str(d.on, 10) || today;
    if (!isDate(on) || on > today) return fail('Record a session after it has happened.');
    p.trainings.push({ on, note: str(d.note, 200) });
    return { project: p };
  }
  if (action === 'stage') {
    const id = str(d.id, 20);
    if (id === 'scope') return fail('Use the scope form for this step.');
    if (id !== nextStage(p)) return fail('Steps are completed in order.');
    if (id === 'training' && p.trainings.length < pack.training) return fail('Record all ' + pack.training + ' training sessions first.');
    const note = str(d.note, 500);
    if (id === 'golive' && !p.fee) return fail('Record the setup fee before the school goes live.');
    if (id === 'acceptance') {
      if (pack.deliverables.some(([k]) => !p.done[k])) return fail('Tick every item of the package first.');
      if (note.length < 2) return fail('Enter who at the school accepted the work.');
    }
    p.stages[id] = { on: today, note };
    return { project: p };
  }
  if (action === 'reopen') {
    const last = STAGES.map(([id]) => id).filter((id) => p.stages[id]).pop();
    if (!last) return fail('No step to reopen.');
    if (last === 'scope' && p.fee) return fail('The setup fee is recorded, so the agreed scope is fixed.');
    delete p.stages[last];
    if (last === 'scope') p.scope = null;
    return { project: p };
  }
  return fail('Unknown action.');
}

// ---- support (PRC059, PRC060). The owner set a first reply within 1 business day for every plan. Business days are Monday to Saturday.
const TIERS = { light: 'Standard', starter: 'Standard', elite: 'Priority', growth: 'Premium' };
function nextBusinessDay(date) {
  const day = new Date(date + 'T00:00:00Z');
  do { day.setUTCDate(day.getUTCDate() + 1); } while (day.getUTCDay() === 0);
  return day.toISOString().slice(0, 10);
}
const ticketDeadline = (planId, createdOn, today) => ({ dueOn: nextBusinessDay(isDate(createdOn) ? createdOn : today), priority: (TIERS[planId] || 'Standard') === 'Standard' ? 'normal' : 'high' });

function makeSetupApi({ db, requirePlatformAdmin, adminAudit, today, now, HttpsError }) {
  const schoolIdOf = (v) => { const id = str(v, 40); if (!/^[a-z0-9-]{1,40}$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown school.'); return id; };
  const view = (project) => project && {
    ...project, next: nextStage(project), training: PACKAGES[project.planId].training,
    deliverables: PACKAGES[project.planId].deliverables.map(([key, label]) => ({ key, label, on: project.done[key] || '' })),
  };
  return {
    async list(request) {
      await requirePlatformAdmin(request);
      const [schools, projects] = await Promise.all([db.collection('schools').limit(500).get(), db.collection('setupProjects').limit(500).get()]);
      const byId = new Map(projects.docs.map((s) => [s.id, s.data()]));
      const rows = schools.docs.map((s) => {
        const p = byId.get(s.id);
        return { id: s.id, name: String(s.data().name || s.id), planId: p ? p.planId : '', next: p ? nextStage(p) : '', live: Boolean(p && p.stages.golive), started: Boolean(p), goLiveBy: p && p.scope ? p.scope.goLiveBy : '' };
      }).sort((a, b) => b.started - a.started || a.live - b.live || a.name.localeCompare(b.name));
      return { rows, stages: STAGES, plans: PLAN_IDS, today: today() };
    },
    async get(request) {
      await requirePlatformAdmin(request);
      const id = schoolIdOf(request.data && request.data.schoolId);
      const [school, project, billing, price] = await Promise.all(['schools/' + id, 'setupProjects/' + id, 'schools/' + id + '/billing/main', 'schools/' + id + '/billing/price'].map((p) => db.doc(p).get()));
      if (!school.exists) throw new HttpsError('not-found', 'Unknown school.');
      const guess = [billing.exists && billing.data().plan, price.exists && price.data().planId].find((x) => PLAN_IDS.includes(x)) || '';
      return { id, name: String(school.data().name || id), planId: guess, project: view(project.exists ? project.data() : null), stages: STAGES, today: today() };
    },
    async save(request) {
      const { uid, email } = await requirePlatformAdmin(request);
      const input = request.data || {};
      const id = schoolIdOf(input.schoolId); const action = str(input.action, 20);
      const ref = db.doc('setupProjects/' + id);
      if (action === 'stage' && input.id === 'golive') {
        const unpaid = await db.collection('schools/' + id + '/invoices').where('status', 'in', ['due', 'overdue']).get();
        if (unpaid.docs.length) throw new HttpsError('failed-precondition', 'The school has ' + unpaid.docs.length + ' invoice(s) not fully paid. Record the payment first.');
      }
      const project = await db.runTransaction(async (tx) => {
        const [school, found] = [await tx.get(db.doc('schools/' + id)), await tx.get(ref)];
        if (!school.exists) throw new HttpsError('not-found', 'Unknown school.');
        let next;
        if (action === 'start') {
          if (found.exists) throw new HttpsError('already-exists', 'This school already has a setup project.');
          const planId = str(input.planId, 20);
          if (!PLAN_IDS.includes(planId)) throw new HttpsError('invalid-argument', 'Choose a plan.');
          next = newProject(planId, today());
        } else {
          if (!found.exists) throw new HttpsError('failed-precondition', 'Start the setup project first.');
          const out = change(found.data(), action, input, today());
          if (out.error) throw new HttpsError('failed-precondition', out.error);
          next = out.project;
        }
        tx.set(ref, { ...next, updatedAt: now(), updatedBy: uid });
        return next;
      });
      await adminAudit(uid, email, 'setup-' + action, id, '', { planId: project.planId });
      return { project: view(project) };
    },
  };
}

module.exports = { PACKAGES, STAGES, TIERS, newProject, nextStage, change, nextBusinessDay, ticketDeadline, makeSetupApi };
