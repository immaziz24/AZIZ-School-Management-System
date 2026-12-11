// Phase 10: Control Centre (money health check, audit log, teacher permissions, optional feature switches) + Super Admin "reason" boxes made optional.
// Safe to run twice. Writes nothing unless every required spot is found. The Super Admin tidy-up spots are "soft": if one is missing it is listed, not fatal.
import fs from 'node:fs'; import path from 'node:path';
const stop = (m) => { console.error('STOP: ' + m + ' Nothing was written.'); process.exit(1); };
const read = (f) => { const prev = [...jobs].reverse().find((j) => j.f === f); if (prev) return { f, crlf: prev.crlf, s: prev.out }; if (!fs.existsSync(f)) stop('could not find ' + f + '.'); const raw = fs.readFileSync(f, 'utf8'); return { f, crlf: raw.includes('\r\n'), s: raw.replace(/\r\n/g, '\n') }; };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.git') ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
var jobs = []; const skipped = [];
function patch(file, steps) {
  const r = read(file); let s = r.s; let changed = false;
  for (const [mark, a, b, what] of steps) { if (s.includes(mark)) continue; const n = s.split(a).length - 1; if (n !== 1) stop('could not find ' + what + ' in ' + file + ' (found ' + n + ').'); s = s.replace(a, () => b); changed = true; }
  if (changed) jobs.push({ ...r, out: s });
}
// soft: replace every copy of a with b; if none, remember it
function soft(file, steps) {
  if (!fs.existsSync(file)) { skipped.push(file + ' (file not found)'); return; } const r = read(file); let s = r.s; let changed = false;
  for (const [a, b, what] of steps) { const n = s.split(a).length - 1; if (n < 1) { if (!s.includes(b)) skipped.push(file + ': ' + what); continue; } s = s.split(a).join(b); changed = true; }
  if (changed) jobs.push({ ...r, out: s });
}
for (const f of ['functions/control10.js', 'public/control-ui.mjs']) if (!fs.existsSync(f)) stop(f + ' is missing.');
const BLOCK = `
// ---- Phase 10: Control Centre (money health check, audit log, teacher permissions, optional features) ----
const control10 = require('./control10').makeControl({ HttpsError, Timestamp, text, newId: (p) => p + '-' + nodeCrypto.randomBytes(5).toString('hex'), todayIST });
const ctrlCall10 = (name, fn, timeoutSeconds) => { exports[name] = onCall({ memory: '512MiB', timeoutSeconds: timeoutSeconds || 60 }, async (request) => { const data = request.data || {}; const ctx = await requireInstitution(request, data); return fn(ctx, data); }); };
ctrlCall10('tuitionIntegrityCheck', (c) => control10.integrityCheck(c), 120);
ctrlCall10('tuitionAuditList', (c, d) => control10.auditList(c, d));
ctrlCall10('tuitionPermsGet', (c) => control10.permsGet(c));
ctrlCall10('tuitionPermsSave', (c, d) => control10.permsSave(c, d));
exports.adminInstitutionOptionalSet = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const { tenantId, ref, inst } = await adminTenant(request.data); const d = request.data || {};
  const why = checkReasonOptional(d.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  const next = {}; for (const k of ['analytics', 'import', 'notifications']) next[k] = !d.optional || d.optional[k] !== false;
  await adminAudit(uid, email, 'institution-optional-features-changed', tenantId, why.reason, { before: inst.optional10 || {}, after: next });
  await ref.update({ optional10: next }); return { ok: true, optional10: next };
});
`;
{ const r = read('functions/index.js'); let s = r.s;
  if (!s.includes('const analytics09 =')) stop('Phase 09 is not in functions/index.js yet.');
  for (const name of ['requireInstitution', 'requirePlatformAdmin', 'adminTenant', 'adminAudit', 'checkReasonOptional', 'nodeCrypto']) if (!new RegExp('\\b' + name + '\\b').test(s)) stop('could not find ' + name + ' in functions/index.js.');
  const steps = [
    ["control10.gate(ctx, 'analytics')", 'return analyticsEngine09.report(ctx, data); });', "control10.gate(ctx, 'analytics'); return analyticsEngine09.report(ctx, data); });", 'the analytics callable'],
    ["control10.gate(c, 'import'); return migrationEngine07.preview", "importCall07('tuitionImportPreview', (c, d) => migrationEngine07.preview(c, d), 120);", "importCall07('tuitionImportPreview', (c, d) => { control10.gate(c, 'import'); return migrationEngine07.preview(c, d); }, 120);", 'the import preview callable'],
    ["control10.gate(c, 'import'); return migrationEngine07.commit", "importCall07('tuitionImportCommit', (c, d) => migrationEngine07.commit(c, d), 300);", "importCall07('tuitionImportCommit', (c, d) => { control10.gate(c, 'import'); return migrationEngine07.commit(c, d); }, 300);", 'the import commit callable'],
    ["control10.gate(c, 'notifications')", "notifyCall08('tuitionNotifyRefresh', (c) => notifyEngine08.refresh(c), 120);", "notifyCall08('tuitionNotifyRefresh', (c) => { control10.gate(c, 'notifications'); return notifyEngine08.refresh(c); }, 120);", 'the reminders refresh callable'],
    ["teacherAllowed(c, 'addNotes')", "s360Call('tuitionStudentNoteAdd', ['owner', 'teacher'], (c, d) => s360Engine.noteAdd(c, d));", "s360Call('tuitionStudentNoteAdd', ['owner', 'teacher'], async (c, d) => { if (!(await control10.teacherAllowed(c, 'addNotes'))) throw new HttpsError('permission-denied', 'The owner has switched this off for you.'); return s360Engine.noteAdd(c, d); });", 'the note callable'],
    ["teacherAllowed(c, 'viewProfile')", "s360Call('tuitionStudent360Get', ['owner', 'teacher'], (c, d) => s360Engine.profile(c, d), 120);", "s360Call('tuitionStudent360Get', ['owner', 'teacher'], async (c, d) => { if (!(await control10.teacherAllowed(c, 'viewProfile'))) throw new HttpsError('permission-denied', 'The owner has switched this off for you.'); return s360Engine.profile(c, d); }, 120);", 'the student 360 callable'],
    ['optional10: inst.optional10', 'featureKeys: ADMIN_FEATURE_KEYS[inst.type] || [],', 'optional10: inst.optional10 || {}, featureKeys: ADMIN_FEATURE_KEYS[inst.type] || [],', 'the school detail row'],
  ];
  for (const [mark, a, b, what] of steps) { if (s.includes(mark)) continue; const n = s.split(a).length - 1; if (n !== 1) stop('could not find ' + what + ' in functions/index.js (found ' + n + ').'); s = s.replace(a, () => b); }
  if (!s.includes('const control10 =')) s = s.replace(/\n*$/, '\n') + BLOCK; jobs.push({ ...r, out: s }); }
patch('public/institution.mjs', [
  ["'Notifications', 'Analytics', 'Control'],\n  coaching:", "'Notifications', 'Analytics'],\n  coaching:", "'Notifications', 'Analytics', 'Control'],\n  coaching:", 'the tuition menu'],
  ["'Notifications', 'Analytics', 'Control'],\n  teacher:", "'Notifications', 'Analytics'],\n  teacher:", "'Notifications', 'Analytics', 'Control'],\n  teacher:", 'the coaching menu'],
  ["args.section === 'Control' && !isTeacher", "  } else if (args.section === 'Notifications' && !isTeacher) {", "  } else if (args.section === 'Control' && !isTeacher) {\n    handled = true; import('./control-ui.mjs?v=ct-1').then((m) => m.mountControl(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Control Centre could not open: ' + (e && e.message ? e.message : 'try again.'))));\n  } else if (args.section === 'Notifications' && !isTeacher) {", 'the dispatch'],
  ["args.section !== 'Control') coachingExtras", "args.section !== 'Analytics') coachingExtras", "args.section !== 'Analytics' && args.section !== 'Control') coachingExtras", 'the coaching extras guard'],
]);
{ let n = 0; for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); if (h.s.includes('institution.mjs?v=tc-60')) { jobs.push({ ...h, out: h.s.replace(/institution\.mjs\?v=tc-60/g, 'institution.mjs?v=tc-61') }); n++; } }
  if (!n && !walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes('institution.mjs?v=tc-61'))) stop('could not find any page that loads institution.mjs?v=tc-60.'); }
for (const f of ['.htaccess', 'public/.htaccess']) { if (!fs.existsSync(f)) continue; const h = read(f); if (h.s.includes('analytics-ui\\.mjs') && !h.s.includes('control-ui\\.mjs')) jobs.push({ ...h, out: h.s.replace('analytics-ui\\.mjs', 'analytics-ui\\.mjs|control-ui\\.mjs') }); }

// ---- Super Admin: no "reason" needed for the Super Admin's own actions. The boxes stay as an optional note; empty means "Super Admin action". ----
const D = "'Super Admin action'"; const PH = "placeholder: 'Reason (optional)'";
soft('public/billing2-admin.mjs', [
  ['reason: reason.value.trim()', 'reason: (reason.value.trim() || ' + D + ')', 'the reason sent with notes, coupons, GST and period close'],
  ['reason: applyWhy.value.trim()', 'reason: (applyWhy.value.trim() || ' + D + ')', 'the coupon apply reason'],
  ["placeholder: 'Why? (at least 10 characters, saved in the audit log)'", PH, 'the note reason hint'],
  ["placeholder: 'Why? (at least 10 characters)'", PH, 'the reason hints'],
  ["placeholder: 'Reason (at least 10 characters)'", PH, 'the apply reason hint'],
]);
soft('public/explorer-admin.mjs', [
  ["if (reason.length < 10) { toast('Write a reason of at least 10 characters.'); return; }", "if (reason.length < 10) reason = " + D + ';', 'the records reason check'],
  ["placeholder: 'Why do you need these records? (at least 10 characters)'", PH, 'the records reason hint'],
]);
soft('public/onboarding.mjs', [
  ["if (S.reason.trim().length < 10) { toast('Give a reason of at least 10 characters.'); root.querySelector('#ob-reason')?.focus(); return; }", '', 'the register-school reason check'],
  ['reason: S.reason.trim() }', 'reason: (S.reason.trim() || ' + D + ') }', 'the register-school reason'],
]);
soft('public/directory-admin.mjs', [
  ['reason: reason.value, confirm:', 'reason: (reason.value.trim() || ' + D + '), confirm:', 'the bulk status reason'],
  ["placeholder: 'Reason (at least 10 characters)'", PH, 'the bulk status reason hint'],
]);
soft('public/institutions-admin.mjs', [
  ['reason: privReason.value }', 'reason: (privReason.value.trim() || ' + D + ') }', 'the private records reason'],
  ["'Private records (reason required, always logged)'", "'Private records (always logged)'", 'the private records heading'],
]);
// Super Admin: switch the three optional modules on or off per school
soft('public/institutions-admin.mjs', [
  ["const priv = h('div', { class: 'card' },", "const optBox = (() => { const OPT = [['analytics', 'Analytics'], ['import', 'Student import'], ['notifications', 'Bulk reminders']]; const cur = d.optional10 || {}; const boxes = OPT.map(([k, label]) => { const c = h('input', { type: 'checkbox', 'aria-label': label }); c.checked = cur[k] !== false; return { k, c, label }; });\n    return h('div', { class: 'card' }, h('h3', {}, 'Optional modules'), h('p', { class: 'muted' }, 'Fees, dues, pause, history and profiles are never switched off.'), ...boxes.map((b) => h('div', {}, h('label', {}, b.c, ' ' + b.label))), h('button', { type: 'button', class: 'btn gold', onclick: async () => { try { const optional = {}; boxes.forEach((b) => { optional[b.k] = b.c.checked; }); await call('adminInstitutionOptionalSet', { tenantId: id, optional, reason: 'Super Admin action' }); toast('Saved.'); } catch (er) { toast(failText(er)); } } }, 'Save')); })();\n    const priv = h('div', { class: 'card' },", 'the private records card'],
  ["h('div', { class: 'card' }, h('h2', {}, d.name || d.tenantId),", "optBox, h('div', { class: 'card' }, h('h2', {}, d.name || d.tenantId),", 'the school card'],
]);
// make the browsers fetch the changed Super Admin files
soft('public/admin.mjs', [
  ["billing2-admin.mjs?v=m4b9-1", "billing2-admin.mjs?v=m4b9-2", 'billing2 version'], ["explorer-admin.mjs?v=b6-1", "explorer-admin.mjs?v=b6-2", 'explorer version'], ["directory-admin.mjs?v=b5-1", "directory-admin.mjs?v=b5-2", 'directory version'],
  ["institutions-admin.mjs?v=m3b11-1", "institutions-admin.mjs?v=m3b11-2", 'institutions version'], ["onboarding.mjs?v=batch-141-t09", "onboarding.mjs?v=batch-141-t10", 'onboarding version'],
]);
const merged = new Map(); for (const j of jobs) merged.set(j.f, j);
for (const j of merged.values()) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + merged.size); if (skipped.length) { console.log('Not changed (already done, or the code looks different):'); for (const s of skipped) console.log('  - ' + s); } console.log('Done.');
