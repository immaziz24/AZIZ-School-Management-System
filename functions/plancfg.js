'use strict';
// Pricing roadmap, Phase 02: the four-plan configuration. Draft, preview, publish with a start date, and history.
// Kept in platformConfig/planCatalogue (no browser rule: only these functions read and write it).
// Publishing writes plans/{id} and planHistory only. It never touches a school's billing, so agreed prices stay.

const { PLAN_IDS } = require('./terms');
const features = require('./plan-features.json');

const NUMBERS = { monthlyPrice: 10000000, quarterlyPrice: 30000000, halfYearlyPrice: 60000000, yearlyPrice: 100000000, setupFee: 10000000, studentLimit: 1000000, staffLimit: 1000000, storageMb: 10000000 };
const LABELS = { name: 'name', description: 'description', order: 'display order', monthlyPrice: 'monthly price', quarterlyPrice: 'quarterly price', halfYearlyPrice: 'half-yearly price', yearlyPrice: 'yearly price', setupFee: 'setup fee', studentLimit: 'student limit', staffLimit: 'staff limit', storageMb: 'storage (MB)', active: 'available to schools' };
const TOTAL_FEATURES = 158;
const KEEP_VERSIONS = 20;
const CYCLES = [[1, 'Monthly', 'monthlyPrice'], [3, 'Quarterly', 'quarterlyPrice'], [6, 'Half-yearly', 'halfYearlyPrice'], [12, 'Yearly', 'yearlyPrice']];
const plan = (id, order, name, monthlyPrice, quarterlyPrice, halfYearlyPrice, yearlyPrice, setupFee, studentLimit, staffLimit, storageMb) => ({ id, name, description: '', order, monthlyPrice, quarterlyPrice, halfYearlyPrice, yearlyPrice, setupFee, studentLimit, staffLimit, storageMb, active: false });
const DEFAULTS = {
  plans: [
    plan('light', 1, 'AZIZ Light', 999, 2899, 5399, 9999, 3999, 150, 15, 1024),
    plan('starter', 2, 'Starter', 1999, 5799, 10799, 19999, 8999, 300, 30, 3072),
    plan('elite', 3, 'Elite', 2499, 7249, 13499, 24999, 19999, 750, 75, 10240),
    plan('growth', 4, 'Growth', 3999, 11599, 21599, 39999, 49999, 1500, 150, 25600),
  ],
  recommended: 'elite',
  badge: 'Recommended',
};

// Counts come from the list of feature numbers each plan starts with (numbers from docs/feature-registry-158.csv).
// Each plan includes the ones below it; Elite also gets every number no plan names.
function featureCounts(map = features) {
  const named = new Set([...map.light, ...map.starter, ...map.growth]);
  const light = map.light.length; const starter = light + map.starter.length;
  const elite = starter + (TOTAL_FEATURES - named.size);
  return { light, starter, elite, growth: elite + map.growth.length };
}

const whole = (v) => (typeof v === 'number' ? v : /^\d{1,10}$/.test(String(v ?? '').trim()) ? Number(v) : NaN);
const str = (v, max) => String(v ?? '').trim().slice(0, max);

function cleanDraft(data) {
  const list = Array.isArray(data && data.plans) ? data.plans : [];
  return {
    plans: PLAN_IDS.map((id) => {
      const p = list.find((x) => x && x.id === id) || {};
      const out = { id, name: str(p.name, 60), description: str(p.description, 200), order: whole(p.order), active: p.active === true };
      for (const k of Object.keys(NUMBERS)) out[k] = whole(p[k]);
      return out;
    }),
    recommended: PLAN_IDS.includes(data && data.recommended) ? data.recommended : '',
    badge: str(data && data.badge, 30),
  };
}

function problems(draft) {
  const out = [];
  for (const p of draft.plans) {
    const who = p.name || p.id;
    if (p.name.length < 2) out.push(p.id + ': type a plan name.');
    for (const [k, max] of Object.entries(NUMBERS)) if (!Number.isInteger(p[k]) || p[k] < 0 || p[k] > max) out.push(who + ': ' + LABELS[k] + ' must be a whole number from 0 to ' + max + '.');
    if (p.active && !(p.monthlyPrice > 0)) out.push(who + ': set a monthly price before making it available.');
    for (const [months, label, key] of CYCLES.slice(1)) {
      if (p[key] > p.monthlyPrice * months) out.push(who + ': ' + label.toLowerCase() + ' price is more than ' + months + ' months.');
      if (p.active && !(p[key] > 0)) out.push(who + ': set a ' + label.toLowerCase() + ' price before making it available.');
    }
  }
  if (draft.plans.map((p) => p.order).sort().join() !== '1,2,3,4') out.push('Display order must be 1, 2, 3 and 4, each used once.');
  if (draft.recommended && !draft.badge) out.push('Type the badge text, or choose no recommended plan.');
  return out;
}

// For each cycle: the price, what it saves against paying monthly, the first year with setup once, and each renewal (no setup).
const totals = (p) => CYCLES.map(([months, name, key]) => ({ cycle: name, price: p[key], savings: p.monthlyPrice * months - p[key], firstYear: p[key] * (12 / months) + p.setupFee, renewal: p[key] }));

// What publishing would change, compared with the plans schools can see now.
function changes(draft, live) {
  const out = [];
  for (const p of draft.plans) {
    const old = live.plans[p.id];
    if (!old) { out.push(p.name + ': new plan, Rs ' + p.monthlyPrice + ' a month' + (p.active ? '' : ', switched off') + '.'); continue; }
    for (const k of Object.keys(LABELS)) if (old[k] !== undefined && old[k] !== p[k]) out.push(p.name + ': ' + LABELS[k] + ' ' + (old[k] === '' ? '(empty)' : old[k]) + ' -> ' + (p[k] === '' ? '(empty)' : p[k]));
  }
  if (draft.recommended !== live.recommended) out.push('Recommended plan: ' + (live.recommended || 'none') + ' -> ' + (draft.recommended || 'none'));
  else if (draft.badge !== live.badge) out.push('Badge text: ' + (live.badge || '(empty)') + ' -> ' + (draft.badge || '(empty)'));
  return out;
}

const realDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

function makePlanConfigApi({ db, requirePlatformAdmin, adminAudit, now, today, newId, HttpsError }) {
  const ref = () => db.doc('platformConfig/planCatalogue');
  const planRef = (id) => db.doc('plans/' + id);

  function liveView(config, snaps) {
    const version = (config.versions || []).find((v) => v.state === 'live');
    const plans = {};
    PLAN_IDS.forEach((id, i) => {
      if (!snaps[i].exists) return;
      const shown = version ? version.plans.find((p) => p.id === id) : null;
      plans[id] = { ...(shown ? { description: shown.description, order: shown.order } : {}), ...snaps[i].data() };
    });
    return { plans, recommended: version ? version.recommended : '', badge: version ? version.badge : '' };
  }

  // Writes one version to the live plans. Called inside a transaction, after all reads.
  function apply(tx, version, snaps) {
    PLAN_IDS.forEach((id, i) => {
      const p = version.plans.find((x) => x.id === id);
      const old = snaps[i].exists ? snaps[i].data() : null;
      const priceChanged = !old || ['monthlyPrice', 'quarterlyPrice', 'halfYearlyPrice', 'yearlyPrice', 'setupFee'].some((k) => old[k] !== p[k]);
      const historyId = priceChanged || !old.historyId ? newId('H') : old.historyId;
      if (historyId !== (old && old.historyId)) tx.set(db.doc('planHistory/' + historyId), { planId: id, by: version.publishedBy, at: now(), monthlyPrice: p.monthlyPrice, quarterlyPrice: p.quarterlyPrice, halfYearlyPrice: p.halfYearlyPrice, yearlyPrice: p.yearlyPrice, setupFee: p.setupFee, note: ('Version ' + version.number + (version.note ? ': ' + version.note : '')).slice(0, 200) });
      const doc = { name: p.name, features: (old && old.features) || [], active: p.active, historyId };
      for (const k of Object.keys(NUMBERS)) doc[k] = p[k];
      tx.set(planRef(id), doc);
    });
  }

  const readAll = async (get) => {
    const [configSnap, ...snaps] = await Promise.all([get(ref()), ...PLAN_IDS.map((id) => get(planRef(id)))]);
    return { config: configSnap.exists ? configSnap.data() : {}, snaps };
  };

  function view(config, snaps) {
    const live = liveView(config, snaps);
    let draft = config.draft;
    if (!draft) draft = { ...DEFAULTS, plans: DEFAULTS.plans.map((d) => { const old = live.plans[d.id]; if (!old) return d; const out = { ...d }; for (const k of Object.keys(d)) if (k !== 'id' && old[k] !== undefined) out[k] = old[k]; return out; }) };
    return {
      draft: { plans: draft.plans, recommended: draft.recommended, badge: draft.badge }, revision: (config.draft && config.draft.revision) || 0,
      problems: problems(draft), changes: changes(draft, live), counts: featureCounts(), today: today(), totals: draft.plans.map((p) => ({ name: p.name, rows: totals(p) })),
      versions: (config.versions || []).map((v) => ({ number: v.number, effectiveFrom: v.effectiveFrom, state: v.state, publishedAt: v.publishedAt, publishedByEmail: v.publishedByEmail, note: v.note })),
    };
  }

  return {
    async get(request) {
      await requirePlatformAdmin(request);
      const { config, snaps } = await readAll((r) => r.get());
      return view(config, snaps);
    },

    async save(request) {
      const { uid, email } = await requirePlatformAdmin(request);
      const draft = cleanDraft(request.data);
      const bad = problems(draft);
      if (bad.length) throw new HttpsError('invalid-argument', bad[0]);
      const result = await db.runTransaction(async (tx) => {
        const { config, snaps } = await readAll((r) => tx.get(r));
        const next = { ...config, draft: { ...draft, revision: ((config.draft && config.draft.revision) || 0) + 1, setBy: uid } };
        tx.set(ref(), next);
        return view(next, snaps);
      });
      await adminAudit(uid, email, 'plan-draft-saved', '', '', { revision: result.revision });
      return result;
    },

    async publish(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
      const data = request.data || {};
      const day = today();
      const effectiveFrom = str(data.effectiveFrom, 10) || day;
      if (!realDay(effectiveFrom) || effectiveFrom < day) throw new HttpsError('invalid-argument', 'The start date must be today or later.');
      const result = await db.runTransaction(async (tx) => {
        const { config, snaps } = await readAll((r) => tx.get(r));
        if (!config.draft || config.draft.revision !== data.revision) throw new HttpsError('failed-precondition', 'The draft changed. Preview it again, then publish.');
        const bad = problems(config.draft);
        if (bad.length) throw new HttpsError('failed-precondition', bad[0]);
        const dueNow = effectiveFrom === day;
        const version = {
          number: Math.max(0, ...(config.versions || []).map((v) => v.number)) + 1, effectiveFrom, state: dueNow ? 'live' : 'scheduled',
          publishedAt: now().toMillis(), publishedBy: uid, publishedByEmail: email, note: str(data.note, 150),
          plans: config.draft.plans, recommended: config.draft.recommended, badge: config.draft.badge,
        };
        // Only one change can be waiting: a newer publish cancels it.
        const older = (config.versions || []).map((v) => (v.state === 'scheduled' ? { ...v, state: 'cancelled' } : dueNow && v.state === 'live' ? { ...v, state: 'replaced' } : v));
        const next = { ...config, versions: [version, ...older].filter((v, i) => i < KEEP_VERSIONS || v.state === 'live') };
        if (dueNow) apply(tx, version, snaps);
        tx.set(ref(), next);
        return view(next, snaps);
      });
      await adminAudit(uid, email, 'plan-version-published', '', '', { version: result.versions[0].number, effectiveFrom });
      // The view above was built before the plans were written, so read it again.
      const { config, snaps } = await readAll((r) => r.get());
      return view(config, snaps);
    },

    // Daily job: makes a scheduled version live on its start date.
    async applyDue() {
      const day = today();
      const applied = await db.runTransaction(async (tx) => {
        const { config, snaps } = await readAll((r) => tx.get(r));
        const due = (config.versions || []).find((v) => v.state === 'scheduled' && v.effectiveFrom <= day);
        if (!due) return 0;
        apply(tx, due, snaps);
        tx.set(ref(), { ...config, versions: config.versions.map((v) => (v === due ? { ...v, state: 'live' } : v.state === 'live' ? { ...v, state: 'replaced' } : v)) });
        return due.number;
      });
      if (applied) await adminAudit('system', '', 'plan-version-applied', '', '', { version: applied });
      return applied;
    },
  };
}

module.exports = { DEFAULTS, totals, featureCounts, cleanDraft, problems, changes, makePlanConfigApi };
