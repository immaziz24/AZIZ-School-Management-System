// One-time, safe to re-run: adds two Super Admin callables for the Feature Manager draft to functions/index.js.
// adminFeatureDraftGet / adminFeatureDraftSave. Deploy them by name only after the owner says yes.
import fs from 'node:fs';
const f = 'functions/index.js'; const raw = fs.readFileSync(f, 'utf8');
if (raw.includes('adminFeatureDraftGet')) { console.log('already done'); process.exit(0); }
const nl = raw.includes('\r\n') ? '\r\n' : '\n';
const needle = "exports.adminPlanConfigPublish = onCall(";
const i = raw.indexOf(needle); if (i < 0 || raw.indexOf(needle, i + 1) >= 0) throw new Error('place not found exactly once');
const lineEnd = raw.indexOf('\n', i) + 1;
const add = ["// Four-plan Phase 04: Feature Manager draft (saves a draft only; nothing is published).",
  "const featureManagerApi = require('./featuremgr').makeFeatureManagerApi({ db, requirePlatformAdmin, adminAudit, now: () => Timestamp.now(), HttpsError });",
  "exports.adminFeatureDraftGet = onCall({ memory: '256MiB', timeoutSeconds: 30 }, (request) => featureManagerApi.get(request));",
  "exports.adminFeatureDraftSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, (request) => featureManagerApi.save(request));", ''].join(nl);
fs.writeFileSync(f, raw.slice(0, lineEnd) + add + raw.slice(lineEnd)); console.log('edited ' + f);
