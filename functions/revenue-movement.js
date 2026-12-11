'use strict';
// Phase 07: how the customer base moved in a period. Read only. Counts come from the plan-change audit log and the billing records.
// Setup fees and tax are never part of any figure here.
const ORDER = ['light', 'starter', 'elite', 'growth'];
const DAY_MS = 86400000; const IST_MS = 19800000;
const day = (ms) => new Date(ms + IST_MS).toISOString().slice(0, 10);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const rank = (p) => ORDER.indexOf(p);

function movement({ schools = [], audits = [], from, to }) {
  const out = { trialConversions: 0, upgrades: 0, downgrades: 0, sidewaysChanges: 0, churned: 0, currentlyCancelled: 0, cancelledWithoutDate: 0, activePaying: 0, trialsRunning: 0, churnRatePct: 0, changes: [] };
  const live = new Map(schools.filter((s) => !s.archived).map((s) => [s.id, s]));
  for (const a of audits) {
    if (!a || a.action !== 'change-plan' || !live.has(a.schoolId)) continue;
    const ms = num(a.atMs); if (!ms) continue; const d = day(ms); if (d < from || d > to) continue;
    let detail = {}; try { detail = JSON.parse(a.detail || '{}'); } catch (e) { continue; }
    const before = String(detail.before || ''); const after = String(detail.after || ''); if (!after || before === after) continue;
    let kind = 'sideways';
    if (before === 'trial' || before === '' || before === 'null') kind = rank(after) >= 0 ? 'trial-conversion' : 'sideways';
    else if (rank(before) >= 0 && rank(after) >= 0) kind = rank(after) > rank(before) ? 'upgrade' : rank(after) < rank(before) ? 'downgrade' : 'sideways';
    if (kind === 'trial-conversion') out.trialConversions += 1; else if (kind === 'upgrade') out.upgrades += 1; else if (kind === 'downgrade') out.downgrades += 1; else out.sidewaysChanges += 1;
    out.changes.push({ on: d, school: live.get(a.schoolId).name, from: before || 'none', to: after, kind });
  }
  for (const s of live.values()) {
    const b = s.billing; if (!b) continue;
    if (b.status === 'active' && b.plan !== 'trial' && num(b.monthlyPrice) > 0) out.activePaying += 1;
    if (b.status === 'trial' || b.plan === 'trial') out.trialsRunning += 1;
    if (b.status === 'cancelled') {
      out.currentlyCancelled += 1;
      const on = String(b.cancelledOn || ''); if (!on) out.cancelledWithoutDate += 1; else if (on >= from && on <= to) out.churned += 1;
    }
  }
  const base = out.activePaying + out.churned; out.churnRatePct = base ? Math.round((out.churned * 1000) / base) / 10 : 0;
  out.changes.sort((a, c) => a.on.localeCompare(c.on) || a.school.localeCompare(c.school));
  out.notes = ['Plan changes come from the audit log; a change made outside the Super Admin panel is not in it.', 'Churn counts schools whose cancellation date was recorded inside the period; ' + out.cancelledWithoutDate + ' cancelled school(s) have no date and are not counted.', 'Churn rate = churned / (paying now + churned).'];
  return out;
}
module.exports = { movement };
