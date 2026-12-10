// One-time, safe to re-run: adds three Super Admin callables to functions/index.js.
// adminFeatureDraftGet / adminFeatureDraftSave (Feature Manager draft) and adminPlanOverviewJobs (failed jobs card).
// Each part is added only if it is missing, so it also completes an earlier partial run. Deploy by name only after the owner says yes.
import fs from 'node:fs';
const f = 'functions/index.js'; let raw = fs.readFileSync(f, 'utf8');
const nl = raw.includes('\r\n') ? '\r\n' : '\n';
const needle = 'exports.adminPlanConfigPublish = onCall(';
const insertAfterPublish = (text) => {
  const i = raw.indexOf(needle); if (i < 0 || raw.indexOf(needle, i + 1) >= 0) throw new Error('place not found exactly once');
  const lineEnd = raw.indexOf('\n', i) + 1; raw = raw.slice(0, lineEnd) + text.join(nl) + nl + raw.slice(lineEnd);
};
let changed = false;
if (!raw.includes('adminFeatureDraftGet')) {
  insertAfterPublish(['// Four-plan Phase 04: Feature Manager draft (saves a draft only; nothing is published).',
    "const featureManagerApi = require('./featuremgr').makeFeatureManagerApi({ db, requirePlatformAdmin, adminAudit, now: () => Timestamp.now(), HttpsError });",
    "exports.adminFeatureDraftGet = onCall({ memory: '256MiB', timeoutSeconds: 30 }, (request) => featureManagerApi.get(request));",
    "exports.adminFeatureDraftSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, (request) => featureManagerApi.save(request));"]); changed = true;
}
if (!raw.includes('adminPlanOverviewJobs')) {
  insertAfterPublish(['// Four-plan Phase 04: failed background jobs for the Plan overview (read only).',
    "const planOverviewApi = require('./planoverview').makePlanOverviewApi({ db, requirePlatformAdmin });",
    "exports.adminPlanOverviewJobs = onCall({ memory: '256MiB', timeoutSeconds: 30 }, (request) => planOverviewApi.jobs(request));"]); changed = true;
}
if (changed) { fs.writeFileSync(f, raw); console.log('edited ' + f); } else console.log('already done');
