'use strict';
// Phase 09 item 16: the free-trial lengths a school can be given. Published by the Super Admin; the first length is the default.
// Defaults stay 30, 60 and 90 days until changed. A school already on trial keeps the length it was given.
const DEFAULT = ['30', '60', '90'];
function clean(list) {
  const seen = []; for (const v of Array.isArray(list) ? list : String(list || '').split(/[\s,]+/)) { const n = typeof v === 'number' ? v : /^\d{1,3}$/.test(String(v).trim()) ? Number(v) : NaN; if (Number.isInteger(n) && n >= 1 && n <= 365 && !seen.includes(String(n))) seen.push(String(n)); }
  return seen.slice(0, 8);
}
function makeTrialApi({ db, Timestamp, requirePlatformAdmin, accessAudit, newId, today, HttpsError, target, now = () => Date.now() }) {
  const ref = () => db.doc('platformConfig/trialSettings'); let at = 0;
  const apply = (choices) => { const next = choices.length ? choices : DEFAULT; target.splice(0, target.length, ...next); };
  return {
    // Called at the start of the sign-up callables. Reads at most once a minute.
    async refresh() { if (now() - at < 60000) return; at = now(); try { const s = await ref().get(); if (s.exists) apply(clean(s.data().choices)); } catch (e) { /* keep the lengths already in memory */ } },
    async get(request) { await requirePlatformAdmin(request); const s = await ref().get(); const d = s.exists ? s.data() : {}; const choices = clean(d.choices); return { choices: choices.length ? choices : DEFAULT, version: d.version || 0, history: d.history || [] }; },
    async save(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const choices = clean((request.data || {}).choices);
      if (!choices.length) throw new HttpsError('invalid-argument', 'Type at least one trial length in days, for example 30, 60, 90.');
      const out = await db.runTransaction(async (tx) => {
        const s = await tx.get(ref()); const old = s.exists ? s.data() : {}; const before = clean(old.choices).length ? clean(old.choices) : DEFAULT;
        const version = (old.version || 0) + 1; const history = [...(old.history || []), { on: today(), by: email, choices }].slice(-20);
        tx.set(ref(), { choices, version, history, at: Timestamp.now(), by: uid });
        accessAudit(tx, uid, email, 'trial-settings', '', '', { before, after: choices, correlationId: newId('C') });
        return { choices, version };
      });
      apply(out.choices); at = now(); return out;
    },
  };
}
module.exports = { DEFAULT, clean, makeTrialApi };
