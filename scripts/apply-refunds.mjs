// Phase 09: Refund management and Cancellation management. node scripts\apply-refunds.mjs  (safe to run twice)
import fs from 'node:fs';
const rd = (f) => { const s = fs.readFileSync(f, 'utf8'); return { crlf: s.includes('\r\n'), s: s.replace(/\r\n/g, '\n') }; };
const wr = (f, o, s) => fs.writeFileSync(f, o.crlf ? s.replace(/\n/g, '\r\n') : s);
const stop = (m) => { console.error('STOP: ' + m + ' Nothing more was changed.'); process.exit(1); };
function patch(file, marker, edits) {
  const o = rd(file); let s = o.s; if (s.includes(marker)) { console.log(file + ': already done'); return; }
  for (const [from, to, label] of edits) { if (!s.includes(from)) stop('could not find ' + label + ' in ' + file + '.'); s = s.replace(from, to); }
  wr(file, o, s); console.log(file + ': updated');
}
const BLOCK = `
// ---- Phase 09: refund management and cancellation management (phase09-refunds) ----
// Server-only collections: platformRefunds, platformCancellations, platformReactivations (no browser rules). Nothing here refunds or cancels by itself.
const refundApi = require('./refunds').makeRefundApi({ db, Timestamp, requirePlatformAdmin, accessAudit, today: () => billIstDay(Date.now()), newId: newEventId, HttpsError,
  rzpRefund: (paymentId, paise, refundId) => rzpCall('POST', '/payments/' + encodeURIComponent(paymentId) + '/refund', { amount: paise, receipt: refundId, notes: { refundId } }) });
exports.adminRefundSettingsGet = onCall({ memory: '256MiB', timeoutSeconds: 30 }, (request) => refundApi.settings(request));
exports.adminRefundSettingsSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, (request) => refundApi.saveSettings(request));
exports.adminRefundCreate = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => refundApi.create(request));
exports.adminRefundApprove = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => refundApi.approve(request));
exports.adminRefundReject = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => refundApi.reject(request));
exports.adminRefundCancel = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => refundApi.cancel(request));
exports.adminRefundComplete = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => refundApi.complete(request));
exports.adminRefundProcess = onCall({ memory: '256MiB', timeoutSeconds: 120, secrets: [RZP_KEY_ID, RZP_KEY_SECRET] }, (request) => refundApi.process(request));
exports.adminRefundList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => refundApi.list(request));
const cancelApi = require('./cancellations').makeCancelApi({ db, Timestamp, requirePlatformAdmin, accessAudit, today: () => billIstDay(Date.now()), newId: newEventId, HttpsError });
exports.adminCancelSettingsGet = onCall({ memory: '256MiB', timeoutSeconds: 30 }, (request) => cancelApi.settings(request));
exports.adminCancelSettingsSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, (request) => cancelApi.saveSettings(request));
exports.adminSchoolCancel = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => cancelApi.cancel(request));
exports.adminSchoolCancelWithdraw = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => cancelApi.withdraw(request));
exports.adminSchoolReactivate = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => cancelApi.reactivate(request));
exports.adminCancelDateSet = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => cancelApi.setDate(request));
exports.adminCancelList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, (request) => cancelApi.list(request));
exports.cancellationsApplyDue = onSchedule({ schedule: '45 3 * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 300 }, async () => { const n = await cancelApi.applyDue(); logger.info('scheduled cancellations applied', { n }); });
`;
patch('functions/index.js', 'phase09-refunds', [["// ---- Batch 8: bus location (feature 082) ----", BLOCK + "\n// ---- Batch 8: bus location (feature 082) ----", 'the Batch 8 marker']]);
patch('public/admin.mjs', "name === 'refunds'", [["    else if (name === 'planhub') {", "    else if (name === 'refunds') { const m = await import('./refunds-admin.mjs?v=rf-1'); await m.viewRefunds({ h, show, toast }); }\n    else if (name === 'planhub') {", 'the planhub route']]);
{ const f = 'public/admin.html'; const o = rd(f); let s = o.s;
  if (s.includes('data-r="refunds"')) console.log(f + ': already has the menu entry');
  else { const m = s.match(/^([ \t]*)<a class="item" data-r="gst" href="#\/gst">GST and tax settings<\/a>/m); if (!m) stop('could not find the GST menu line in ' + f + '.');
    s = s.replace(m[0], m[0] + '\n' + m[1] + '<a class="item" data-r="refunds" href="#/refunds">Refunds and cancellations</a>'); wr(f, o, s); console.log(f + ': menu entry added'); } }
{ const f = '.htaccess'; const o = rd(f);
  if (/refunds-admin\\\.mjs/.test(o.s)) console.log(f + ': already allowed');
  else { if (!o.s.includes('gst-admin\\.mjs')) stop('could not find gst-admin\\.mjs in ' + f + '.'); wr(f, o, o.s.replace('gst-admin\\.mjs', 'gst-admin\\.mjs|refunds-admin\\.mjs')); console.log(f + ': allowed'); } }
console.log('Done.');
