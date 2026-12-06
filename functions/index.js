// AZIZ School Management System: server-side jobs (Batch 64).
// 1. nightlyBackup: every night, copies each school's records to a file in Cloud Storage, reads the file back to check it,
//    keeps the newest 14 files per school and records the result in schools/<id>/settings/autoBackup.
// 2. pushOnNotice: sends a phone notification to linked families when a school posts a notice for families, all or a class.
// 3. pushOnFeeReminder: sends a phone notification to the family of a student when the owner sends a fee reminder.
// 4. listBackups / previewRestore / restoreBackup (Batch 66): the owner looks at the nightly copies, sees what a restore would change
//    and restores chosen lists. A restore never deletes anything, and a safety copy of today's records is saved first.
// Deploy with: firebase deploy --only functions
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { setGlobalOptions, logger } = require('firebase-functions/v2');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, Timestamp, FieldValue, FieldPath, AggregateField } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { getMessaging } = require('firebase-admin/messaging');

// This must be the region of your Firestore database (see the steps given with this batch). Scheduled jobs do not depend on it.
const REGION = 'asia-south1';
setGlobalOptions({ region: REGION, maxInstances: 5 });
initializeApp();
const db = getFirestore();

const BACKUP_COLLECTIONS = ["studentHistory", "storageRecords", "staffDocuments", "eBooks", "noticeAcks", "members", "students", "academicYears", "classes", "sections", "subjects", "classSubjects", "enrollments", "rollKeys", "exams", "marks", "attendance", "staffAttendance", "leaveRequests", "feeStructures", "payments", "notices", "timetable", "homework", "calendar", "books", "loans", "behaviour", "visitors", "substitutions", "routes", "transportRiders", "activities", "activityMembers", "inventory", "alumni", "expenses", "certificates", "tickets", "staffDirectory", "vendors", "minutes", "lostFound", "concessions", "achievements", "complaints", "assets", "sales", "syllabus", "trainings", "diary", "healthRecords", "lessonPlans", "ptmSlots", "payroll", "messages", "enquiries", "eventRegistrations", "familyAccess", "classTeachers", "teacherSlots", "teacherClasses", "departments", "auditLog", "scholarships", "scholarshipApps", "consentForms", "consentResponses", "staffProfiles", "hostelRooms", "hostelStays", "canteenMenu", "canteenPlans", "bookReservations", "workflowRules", "approvalRequests", "questionBank", "onlineTests", "onlineTestKeys", "onlineAttempts", "pickupPeople", "pickupLogs", "settings"];
const KEEP_BACKUPS = 14;
// Batch 83: the platform's backup policy (platformConfig/backupPolicy, set on the admin Backups page) decides how long copies are kept
// (keepDays, 7 to 3650) and how often they run (daily or weekly). With no policy: daily, kept 30 days (the same default the admin page shows).
async function readBackupPolicy() {
  try {
    const found = await db.doc('platformConfig/backupPolicy').get();
    const data = found.exists ? found.data() : {};
    const keepDays = Number.isInteger(data.keepDays) && data.keepDays >= 7 && data.keepDays <= 3650 ? data.keepDays : null;
    return { keepDays: keepDays ?? 30, weekly: data.frequency === 'weekly' };
  } catch (error) {
    logger.error('Could not read the backup policy; using the default', error);
    return { keepDays: 30, weekly: false };
  }
}

// Timestamps become { __ts: ISO text } so the file is plain JSON.
const plain = (value) => {
  if (value instanceof Timestamp) return { __ts: value.toDate().toISOString() };
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, plain(inner)]));
  return value;
};
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

async function backUpSchool(bucket, schoolId, keepDays) {
  const data = {};
  let docs = 0;
  for (const name of BACKUP_COLLECTIONS) {
    const snap = await db.collection('schools/' + schoolId + '/' + name).get();
    data[name] = snap.docs.map((record) => ({ id: record.id, data: plain(record.data()) }));
    docs += snap.size;
  }
  const date = today();
  const path = 'backups/' + schoolId + '/' + date + '.json';
  const file = bucket.file(path);
  const body = JSON.stringify({ schoolId, date, docs, collections: data });
  await file.save(body, { contentType: 'application/json', resumable: false });
  // Check the saved copy: read it back and compare the number of records in every list.
  const [saved] = await file.download();
  const back = JSON.parse(saved.toString('utf8'));
  const sameCounts = BACKUP_COLLECTIONS.every((name) => (back.collections[name] ?? []).length === data[name].length);
  if (!sameCounts) throw new Error('The saved copy does not match the records.');
  // Keep only the newest files.
  const [files] = await bucket.getFiles({ prefix: 'backups/' + schoolId + '/' });
  const names = files.map((item) => item.name).sort().reverse();
  // With a policy: remove copies older than keepDays, but never the newest 3. (KEEP_BACKUPS is only a fallback.)
  const cutoff = keepDays ? new Date(Date.now() + 330 * 60000 - keepDays * 86400000).toISOString().slice(0, 10) : null;
  const old = cutoff ? names.slice(3).filter((name) => name.split('/').pop().replace('.json', '') < cutoff) : names.slice(KEEP_BACKUPS);
  await Promise.all(old.map((name) => bucket.file(name).delete().catch(() => {})));
  await db.doc('schools/' + schoolId + '/settings/autoBackup').set({ date, docs, bytes: Buffer.byteLength(body), ok: true, path, verified: true });
  return docs;
}

exports.nightlyBackup = onSchedule({ schedule: '30 2 * * *', timeZone: 'Asia/Kolkata', memory: '1GiB', timeoutSeconds: 540, retryCount: 2 }, async () => {
  const policy = await readBackupPolicy();
  // Weekly policy: run only on Sundays (India time).
  if (policy.weekly && new Date(Date.now() + 330 * 60000).getUTCDay() !== 0) { logger.info('Weekly backup policy: skipped today'); return; }
  const bucket = getStorage().bucket();
  const schools = await db.collection('schools').select().get();
  const failed = [];
  let done = 0;
  for (const school of schools.docs) {
    // One school failing never stops the others.
    try {
      await backUpSchool(bucket, school.id, policy.keepDays);
      done += 1;
    } catch (error) {
      failed.push(school.id);
      logger.error('Backup failed for ' + school.id, error);
      await db.doc('schools/' + school.id + '/settings/autoBackup').set({ date: today(), ok: false, error: String(error.message || error).slice(0, 200) }).catch(() => {});
    }
  }
  await db.doc('platformJobs/backup-' + today()).set({ at: Timestamp.now(), schools: schools.size, done, failed });
  logger.info('Nightly backup finished', { schools: schools.size, done, failed });
});

async function sendToTokens(schoolId, tokenDocs, data) {
  const tokens = [...new Set(tokenDocs.map((record) => record.data().token).filter(Boolean))];
  if (!tokens.length) return 0;
  let sent = 0;
  for (let start = 0; start < tokens.length; start += 500) {
    const chunk = tokens.slice(start, start + 500);
    const result = await getMessaging().sendEachForMulticast({ tokens: chunk, data, webpush: { headers: { Urgency: 'high' } } });
    sent += result.successCount;
    // A token that is no longer valid (the family turned notifications off or reinstalled) is removed.
    const dead = result.responses.map((item, index) => ({ item, token: chunk[index] }))
      .filter(({ item }) => !item.success && ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'].includes(item.error?.code));
    for (const { token } of dead) {
      for (const record of tokenDocs.filter((found) => found.data().token === token)) await record.ref.delete().catch(() => {});
    }
  }
  return sent;
}

exports.pushOnNotice = onDocumentCreated('schools/{schoolId}/notices/{noticeId}', async (event) => {
  const notice = event.data?.data();
  if (!notice || !['all', 'families', 'class'].includes(notice.audience)) return;
  const tokens = db.collection('schools/' + event.params.schoolId + '/pushTokens');
  const snap = notice.audience === 'class' ? await tokens.where('classId', '==', notice.classId).get() : await tokens.get();
  const sent = await sendToTokens(event.params.schoolId, snap.docs, { title: String(notice.title).slice(0, 80), body: String(notice.body || '').slice(0, 140), url: './' });
  logger.info('Notice push', { school: event.params.schoolId, tokens: snap.size, sent });
});

exports.pushOnFeeReminder = onDocumentCreated('schools/{schoolId}/feeReminders/{reminderId}', async (event) => {
  const reminder = event.data?.data();
  if (!reminder) return;
  const snap = await db.collection('schools/' + event.params.schoolId + '/pushTokens').where('studentId', '==', reminder.studentId).get();
  const body = (reminder.message ? reminder.message + ' - ' : '') + 'Rs ' + reminder.amount + ' is overdue for ' + reminder.studentName + '.';
  const sent = await sendToTokens(event.params.schoolId, snap.docs, { title: 'Fee reminder', body: body.slice(0, 160), url: './' });
  logger.info('Fee reminder push', { school: event.params.schoolId, tokens: snap.size, sent });
});

// ---- Backup restore (Batch 66) ----
// Lists a restore never touches: who can sign in, the activity log and the settings records.
const NEVER_RESTORE = new Set(['members', 'familyAccess', 'auditLog', 'settings']);
const RESTORABLE = BACKUP_COLLECTIONS.filter((name) => !NEVER_RESTORE.has(name));
const SCHOOL_ID_PATTERN = /^[A-Za-z0-9_-]{1,60}$/;
const DATE_PATTERN = /^(\d{4}-\d{2}-\d{2}|pre-restore-\d{4}-\d{2}-\d{2}-\d{6})$/;

async function requireOwner(request) {
  const schoolId = request.data?.schoolId;
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  if (typeof schoolId !== 'string' || !SCHOOL_ID_PATTERN.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
  const member = await db.doc('schools/' + schoolId + '/members/' + request.auth.uid).get();
  if (!member.exists || member.data().active !== true || member.data().role !== 'owner') throw new HttpsError('permission-denied', 'Only the school owner can do this.');
  const billing = await db.doc('schools/' + schoolId + '/billing/main').get();
  if (billing.exists && ['suspended', 'cancelled'].includes(billing.data().status)) throw new HttpsError('failed-precondition', 'This school is read-only.');
  return schoolId;
}
function checkedDate(value) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) throw new HttpsError('invalid-argument', 'Choose a backup.');
  return value;
}
// Turns { __ts: ISO text } back into a timestamp.
const revive = (value) => {
  if (Array.isArray(value)) return value.map(revive);
  if (value && typeof value === 'object') {
    if (Object.keys(value).length === 1 && typeof value.__ts === 'string') return Timestamp.fromDate(new Date(value.__ts));
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, revive(inner)]));
  }
  return value;
};
async function readBackup(schoolId, date) {
  const file = getStorage().bucket().file('backups/' + schoolId + '/' + date + '.json');
  const [exists] = await file.exists();
  if (!exists) throw new HttpsError('not-found', 'That backup file was not found.');
  const [body] = await file.download();
  const parsed = JSON.parse(body.toString('utf8'));
  if (parsed.schoolId !== schoolId) throw new HttpsError('failed-precondition', 'That backup belongs to another school.');
  return parsed;
}
const sameData = (a, b) => JSON.stringify(plain(a)) === JSON.stringify(b);

exports.listBackups = onCall({ memory: '256MiB' }, async (request) => {
  const schoolId = await requireOwner(request);
  const [files] = await getStorage().bucket().getFiles({ prefix: 'backups/' + schoolId + '/' });
  return {
    backups: files.map((item) => ({ date: item.name.split('/').pop().replace('.json', ''), bytes: Number(item.metadata.size || 0) }))
      .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30),
  };
});

// Compares one backup with the records now. Counts only: nothing is changed.
exports.previewRestore = onCall({ memory: '1GiB', timeoutSeconds: 300 }, async (request) => {
  const schoolId = await requireOwner(request);
  const backup = await readBackup(schoolId, checkedDate(request.data.date));
  const lists = [];
  for (const name of RESTORABLE) {
    const saved = backup.collections?.[name];
    if (!Array.isArray(saved)) continue;
    const snap = await db.collection('schools/' + schoolId + '/' + name).get();
    const now = new Map(snap.docs.map((record) => [record.id, record.data()]));
    let missing = 0;
    let changed = 0;
    for (const item of saved) {
      if (!now.has(item.id)) missing += 1;
      else if (!sameData(now.get(item.id), item.data)) changed += 1;
    }
    const savedIds = new Set(saved.map((item) => item.id));
    const extra = [...now.keys()].filter((id) => !savedIds.has(id)).length;
    if (missing || changed || extra) lists.push({ name, inBackup: saved.length, now: now.size, missing, changed, extra });
  }
  return { date: backup.date, docs: backup.docs, lists };
});

// Restores chosen lists. mode 'missing' only adds records that are gone. mode 'overwrite' also puts back the saved version of records
// that were changed. Records created after the backup are never removed. A safety copy of the lists is saved first.
exports.restoreBackup = onCall({ memory: '1GiB', timeoutSeconds: 540 }, async (request) => {
  const schoolId = await requireOwner(request);
  const date = checkedDate(request.data.date);
  const mode = request.data.mode === 'overwrite' ? 'overwrite' : 'missing';
  const names = Array.isArray(request.data.lists) ? [...new Set(request.data.lists)].filter((name) => RESTORABLE.includes(name)) : [];
  if (!names.length) throw new HttpsError('invalid-argument', 'Choose at least one list.');
  const backup = await readBackup(schoolId, date);
  // Safety copy of the chosen lists as they are right now.
  const stamp = new Date(Date.now() + 330 * 60000).toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const safetyName = 'pre-restore-' + stamp.slice(0, 4) + '-' + stamp.slice(4, 6) + '-' + stamp.slice(6, 8) + '-' + stamp.slice(8, 14);
  const before = {};
  for (const name of names) {
    const snap = await db.collection('schools/' + schoolId + '/' + name).get();
    before[name] = snap.docs.map((record) => ({ id: record.id, data: plain(record.data()) }));
  }
  await getStorage().bucket().file('backups/' + schoolId + '/' + safetyName + '.json')
    .save(JSON.stringify({ schoolId, date: safetyName, docs: Object.values(before).reduce((sum, rows) => sum + rows.length, 0), collections: before }), { contentType: 'application/json', resumable: false });
  const done = {};
  let total = 0;
  for (const name of names) {
    const saved = backup.collections?.[name];
    if (!Array.isArray(saved)) continue;
    const now = new Map(before[name].map((item) => [item.id, item.data]));
    const todo = saved.filter((item) => !now.has(item.id) || (mode === 'overwrite' && !sameData(plain(revive(item.data)), now.get(item.id))));
    for (let start = 0; start < todo.length; start += 400) {
      const batch = db.batch();
      for (const item of todo.slice(start, start + 400)) batch.set(db.doc('schools/' + schoolId + '/' + name + '/' + item.id), revive(item.data));
      await batch.commit();
    }
    done[name] = todo.length;
    total += todo.length;
  }
  await db.doc('schools/' + schoolId + '/auditLog/L-RESTORE-' + Date.now().toString(36).toUpperCase()).set({
    actor: request.auth.uid, action: 'restore', target: 'backup', docId: date, at: new Date().toISOString(), detail: (mode + ': ' + names.join(', ') + ' (' + total + ' records)').slice(0, 300),
  }).catch(() => {});
  logger.info('Restore', { school: schoolId, date, mode, total });
  return { restored: total, lists: done, safetyCopy: safetyName };
});

// ---- Batch 68 ----
// 1. autoFeeReminders: every morning, sends a reminder to the family of each student whose fees are overdue, for schools whose owner
//    switched this on (settings/autoReminders). runFeeRemindersNow lets the owner run it at once. Each reminder is a feeReminders
//    record, so pushOnFeeReminder turns it into a phone notification and families see it on their dashboard.
// 2. securityAlerts: every sensitive entry in a school's activity log (voided payment, removed student, year change, restore...)
//    becomes a record in securityAlerts for the owner, and a burst of removals raises one extra alert.
// 3. healthCheck: every 6 hours (and on request from the platform administrator) checks the database and file storage, and the
//    latest backups, and writes the result to platformJobs/health.
const money = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

async function overdueFor(schoolId) {
  const base = 'schools/' + schoolId + '/';
  const settings = await db.doc(base + 'settings/academic').get();
  const yearId = settings.exists ? settings.data().activeYearId : null;
  if (!yearId) return { yearId: null, rows: [] };
  const [year, enrollments, students, structures, concessions, payments, riders, routes] = await Promise.all([
    db.doc(base + 'academicYears/' + yearId).get(),
    db.collection(base + 'enrollments').where('yearId', '==', yearId).get(),
    db.collection(base + 'students').where('status', '==', 'active').get(),
    db.collection(base + 'feeStructures').where('yearId', '==', yearId).get(),
    db.collection(base + 'concessions').get(),
    db.collection(base + 'payments').where('yearId', '==', yearId).get(),
    db.collection(base + 'transportRiders').get(),
    db.collection(base + 'routes').get(),
  ]);
  const today_ = today();
  const span = year.exists ? year.data() : null;
  const classOf = new Map(enrollments.docs.map((record) => [record.data().studentId, record.data().classId]));
  const heads = new Map();
  for (const record of structures.docs) {
    const item = record.data();
    if (!heads.has(item.classId)) heads.set(item.classId, []);
    heads.get(item.classId).push(item);
  }
  const concessionOf = new Map();
  for (const record of concessions.docs) {
    const item = record.data();
    if (span && !(item.givenOn >= span.startDate && item.givenOn <= span.endDate)) continue;
    concessionOf.set(item.studentId, (concessionOf.get(item.studentId) ?? 0) + money(item.amount));
  }
  const paidOf = new Map();
  for (const record of payments.docs) {
    const item = record.data();
    if (item.voided === true) continue;
    paidOf.set(item.studentId, (paidOf.get(item.studentId) ?? 0) + money(item.amount));
  }
  const monthly = new Map(routes.docs.map((record) => [record.id, money(record.data().monthlyFee)]));
  const transportOf = new Map(riders.docs.map((record) => [record.id, (monthly.get(record.data().routeId) ?? 0) * money(record.data().months)]));
  const rows = [];
  for (const student of students.docs) {
    const classId = classOf.get(student.id);
    if (!classId) continue;
    const list = heads.get(classId) ?? [];
    const transport = transportOf.get(student.id) ?? 0;
    const gross = list.reduce((sum, item) => sum + money(item.amount), 0) + transport;
    const concession = concessionOf.get(student.id) ?? 0;
    const dueByToday = list.filter((item) => !item.dueOn || item.dueOn <= today_).reduce((sum, item) => sum + money(item.amount), 0) + transport;
    const concessionOnPast = Math.max(0, concession - (gross - dueByToday));
    const overdue = Math.max(0, dueByToday - concessionOnPast - (paidOf.get(student.id) ?? 0));
    if (overdue > 0) rows.push({ studentId: student.id, studentName: String(student.data().name || '').slice(0, 80), amount: Math.round(overdue) });
  }
  return { yearId, rows };
}

async function sendAutoReminders(schoolId) {
  const base = 'schools/' + schoolId + '/';
  const setting = await db.doc(base + 'settings/autoReminders').get();
  const on = setting.exists && setting.data().on === true;
  if (!on) return { sent: 0, skipped: 0, ran: false };
  const minimum = Math.max(1, Math.round(money(setting.data().min)) || 1);
  const everyDays = Math.max(1, Math.round(money(setting.data().everyDays)) || 7);
  const message = typeof setting.data().message === 'string' ? setting.data().message.slice(0, 200) : '';
  const day = today();
  const since = new Date(Date.parse(day) - everyDays * 86400000).toISOString().slice(0, 10);
  const { rows } = await overdueFor(schoolId);
  const recent = await db.collection(base + 'feeReminders').where('createdOn', '>=', since).get();
  const reminded = new Set(recent.docs.map((record) => record.data().studentId));
  const todo = rows.filter((row) => row.amount >= minimum && !reminded.has(row.studentId)).sort((a, b) => b.amount - a.amount).slice(0, 500);
  for (let start = 0; start < todo.length; start += 400) {
    const batch = db.batch();
    for (const row of todo.slice(start, start + 400)) {
      batch.set(db.collection(base + 'feeReminders').doc('FR-' + db.collection('x').doc().id), {
        studentId: row.studentId, studentName: row.studentName, amount: row.amount, createdOn: day, ...(message ? { message } : {}), by: 'auto',
      });
    }
    await batch.commit();
  }
  const skipped = rows.length - todo.length;
  await db.doc(base + 'settings/autoRemindersLog').set({ date: day, sent: todo.length, skipped, at: Timestamp.now() });
  return { sent: todo.length, skipped, ran: true };
}

exports.autoFeeReminders = onSchedule({ schedule: '0 9 * * *', timeZone: 'Asia/Kolkata', memory: '512MiB', timeoutSeconds: 540 }, async () => {
  const schools = await db.collection('schools').select().get();
  let sent = 0;
  const failed = [];
  for (const school of schools.docs) {
    try {
      const billing = await db.doc('schools/' + school.id + '/billing/main').get();
      if (billing.exists && ['suspended', 'cancelled'].includes(billing.data().status)) continue;
      sent += (await sendAutoReminders(school.id)).sent;
    } catch (error) {
      failed.push(school.id);
      logger.error('Auto reminders failed for ' + school.id, error);
    }
  }
  await db.doc('platformJobs/reminders-' + today()).set({ at: Timestamp.now(), schools: schools.size, sent, failed });
});

exports.runFeeRemindersNow = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const schoolId = await requireOwner(request);
  const setting = await db.doc('schools/' + schoolId + '/settings/autoReminders').get();
  if (!setting.exists || setting.data().on !== true) throw new HttpsError('failed-precondition', 'Switch automatic reminders on and save first.');
  return sendAutoReminders(schoolId);
});

// Which activity-log entries raise a security alert.
const ALERT_RULES = {
  void: ['high', 'A payment was voided'],
  'close-year': ['high', 'An academic year was closed'],
  'activate-year': ['medium', 'An academic year was activated'],
  bulk: ['medium', 'A bulk change was made'],
  restore: ['high', 'A backup was restored'],
};
const SENSITIVE_REMOVALS = new Set(['students', 'payments', 'feeStructures', 'members', 'staffDirectory', 'marks', 'enrollments']);

exports.securityAlerts = onDocumentCreated('schools/{schoolId}/auditLog/{logId}', async (event) => {
  const entry = event.data?.data();
  if (!entry || typeof entry.action !== 'string') return;
  const { schoolId, logId } = event.params;
  const col = db.collection('schools/' + schoolId + '/securityAlerts');
  const at = typeof entry.at === 'string' ? entry.at : new Date().toISOString();
  const made = [];
  const rule = ALERT_RULES[entry.action];
  if (rule) {
    made.push({ id: 'A-' + logId, level: rule[0], title: rule[1], detail: (entry.target + ' ' + entry.docId + (entry.detail ? ' (' + entry.detail + ')' : '')).slice(0, 200) });
  } else if (entry.action === 'remove' && SENSITIVE_REMOVALS.has(entry.target)) {
    made.push({ id: 'A-' + logId, level: 'medium', title: 'A ' + entry.target + ' record was removed', detail: (entry.target + ' ' + entry.docId).slice(0, 200) });
  }
  // A night-time change (11 pm to 5 am, Indian time) by anyone.
  const hour = new Date(Date.parse(at) + 330 * 60000).getUTCHours();
  if (!made.length && ['save', 'remove', 'bulk'].includes(entry.action) && (hour >= 23 || hour < 5) && !String(logId).startsWith('L-RESTORE')) {
    made.push({ id: 'N-' + logId, level: 'low', title: 'A change was made at night', detail: (entry.action + ' ' + entry.target + ' ' + entry.docId).slice(0, 200) });
  }
  // A burst: 8 or more removals by one person in the last hour raises one alert for that hour.
  if (entry.action === 'remove') {
    const from = new Date(Date.parse(at) - 3600000).toISOString();
    const recent = await db.collection('schools/' + schoolId + '/auditLog').where('at', '>=', from).get();
    const mine = recent.docs.filter((record) => record.data().actor === entry.actor && record.data().action === 'remove').length;
    if (mine >= 8) made.push({ id: 'B-' + String(entry.actor).slice(0, 8) + '-' + at.slice(0, 13).replace(/[^0-9]/g, ''), level: 'high', title: mine + ' records removed within an hour', detail: 'One account removed many records quickly. Check the activity log.' });
  }
  for (const item of made) {
    // create() fails if the alert already exists, so repeated runs never make a second copy or undo "seen".
    await col.doc(item.id).create({ at, level: item.level, title: item.title, detail: item.detail, actor: String(entry.actor || '').slice(0, 60), seen: false }).catch(() => {});
  }
});

async function runHealth() {
  const out = { at: Timestamp.now(), ok: true, problems: [] };
  let started = Date.now();
  try { await db.doc('platformJobs/ping').set({ at: Timestamp.now() }); await db.doc('platformJobs/ping').get(); out.firestoreMs = Date.now() - started; } catch (error) { out.ok = false; out.firestoreMs = -1; out.problems.push('Database check failed.'); }
  started = Date.now();
  try { await getStorage().bucket().getFiles({ prefix: 'backups/', maxResults: 1 }); out.storageMs = Date.now() - started; } catch (error) { out.ok = false; out.storageMs = -1; out.problems.push('File storage check failed.'); }
  try {
    const schools = await db.collection('schools').select().get();
    out.schools = schools.size;
    const day = today();
    const yesterday = new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10);
    const stale = [];
    const failed = [];
    for (const school of schools.docs) {
      const log = await db.doc('schools/' + school.id + '/settings/autoBackup').get();
      if (!log.exists) stale.push(school.id);
      else if (log.data().ok !== true) failed.push(school.id);
      else if (log.data().date < yesterday) stale.push(school.id);
    }
    out.backupFailed = failed.slice(0, 20);
    out.backupStale = stale.slice(0, 20);
    if (failed.length) { out.ok = false; out.problems.push(failed.length + ' school(s) had a failed backup.'); }
    if (stale.length) out.problems.push(stale.length + ' school(s) have no backup from the last 2 days.');
  } catch (error) { out.ok = false; out.problems.push('Could not read the schools list.'); }
  if (out.firestoreMs > 3000 || out.storageMs > 3000) out.problems.push('Responses are slow (over 3 seconds).');
  const previous = await db.doc('platformJobs/health').get().catch(() => null);
  const history = ((previous && previous.exists && previous.data().history) || []).slice(-27);
  history.push({ at: out.at.toDate().toISOString(), ok: out.ok && !out.problems.length, firestoreMs: out.firestoreMs, storageMs: out.storageMs });
  out.history = history;
  await db.doc('platformJobs/health').set(out);
  return { ...out, at: out.at.toDate().toISOString() };
}

exports.healthCheck = onSchedule({ schedule: '15 */6 * * *', timeZone: 'Asia/Kolkata', memory: '512MiB', timeoutSeconds: 240 }, async () => { await runHealth(); });

exports.runHealthNow = onCall({ memory: '512MiB', timeoutSeconds: 240 }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const admin = await db.doc('platformAdmins/' + request.auth.uid).get();
  if (!admin.exists) throw new HttpsError('permission-denied', 'Only the platform administrator can do this.');
  return runHealth();
});

// ---- Batch 71: automatic billing (feature 071) ----
// For schools whose plan has autoBilling switched on by the platform administrator:
// 1. makes the invoice for the next renewal 7 days ahead (INV-AUTO-<period>, never twice),
// 2. marks unpaid invoices overdue once their due date has passed,
// 3. moves the renewal date one month forward once that renewal's invoice is paid,
// 4. makes the school read-only (status suspended) when an invoice is overdue by more than its grace days.
// It never takes a payment. The result goes to platformJobs/billing-<date>.
const addMonths = (text, count) => {
  const [year, month, day] = text.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + count, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return target.toISOString().slice(0, 10);
};
const addMonth = (text) => addMonths(text, 1);
// How many months one automatic invoice covers: 1 (monthly, the default), 3 (quarterly) or 12 (yearly).
const billCycleMonths = (plan) => ([3, 12].includes(Number(plan && plan.cycleMonths)) ? Number(plan.cycleMonths) : 1);
const addDaysText = (text, days) => new Date(Date.parse(text) + days * 86400000).toISOString().slice(0, 10);

async function billSchool(schoolId, day) {
  const out = { invoices: 0, overdue: 0, renewed: 0, suspended: 0 };
  const billingRef = db.doc('schools/' + schoolId + '/billing/main');
  const billing = await billingRef.get();
  if (!billing.exists) return out;
  const plan = billing.data();
  if (plan.autoBilling !== true || plan.status !== 'active' || !plan.renewsOn) return out;
  const invoices = db.collection('schools/' + schoolId + '/invoices');
  let renewsOn = plan.renewsOn;
  const period = renewsOn.slice(0, 7);
  const id = 'INV-AUTO-' + period;
  // 3. Renewal paid: move the date on (one month per night at most).
  const current = await invoices.doc(id).get();
  if (current.exists && current.data().status === 'paid' && renewsOn <= day) {
    renewsOn = addMonths(renewsOn, billCycleMonths(plan));
    await billingRef.update({ renewsOn });
    out.renewed += 1;
  }
  // 1. Invoice 7 days ahead for the (possibly new) renewal.
  const nextPeriod = renewsOn.slice(0, 7);
  const nextId = 'INV-AUTO-' + nextPeriod;
  if (renewsOn <= addDaysText(day, 7) && Number(plan.monthlyPrice) > 0) {
    await invoices.doc(nextId).create({ period: nextPeriod, amount: Math.round(Number(plan.monthlyPrice)) * billCycleMonths(plan), dueOn: renewsOn, status: 'due', note: 'Made automatically' })
      .then(() => { out.invoices += 1; }).catch(() => {});
  }
  // 2 and 4. Overdue invoices, and suspension after the grace days.
  const unpaid = await invoices.where('status', 'in', ['due', 'overdue']).get();
  let worst = null;
  for (const record of unpaid.docs) {
    const item = record.data();
    if (item.dueOn < day) {
      if (item.status === 'due') { await record.ref.update({ status: 'overdue' }); out.overdue += 1; }
      if (!worst || item.dueOn < worst) worst = item.dueOn;
    }
  }
  const grace = Math.max(0, Math.round(Number(plan.graceDays) || 0));
  if (worst && day > addDaysText(worst, grace)) {
    await billingRef.update({ status: 'suspended', note: ('Suspended automatically: invoice unpaid since ' + worst).slice(0, 200) });
    out.suspended += 1;
  }
  return out;
}

async function billingRun() {
  const day = today();
  const schools = await db.collection('schools').select().get();
  const total = { invoices: 0, overdue: 0, renewed: 0, suspended: 0 };
  const failed = [];
  for (const school of schools.docs) {
    try {
      const result = await billSchool(school.id, day);
      for (const key of Object.keys(total)) total[key] += result[key];
    } catch (error) {
      failed.push(school.id);
      logger.error('Billing failed for ' + school.id, error);
    }
  }
  await db.doc('platformJobs/billing-' + day).set({ at: Timestamp.now(), schools: schools.size, ...total, failed });
  return total;
}

exports.nightlyBilling = onSchedule({ schedule: '30 3 * * *', timeZone: 'Asia/Kolkata', memory: '512MiB', timeoutSeconds: 300 }, async () => { await billingRun(); });

exports.runBillingNow = onCall({ memory: '512MiB', timeoutSeconds: 300 }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const admin = await db.doc('platformAdmins/' + request.auth.uid).get();
  if (!admin.exists) throw new HttpsError('permission-denied', 'Only the platform administrator can do this.');
  return billingRun();
});

// ---- Batch 83: measured usage (features 089, 092) ----
// Once a day, and on demand for the platform administrator, this reads Google's own monitoring numbers for the project (Firestore reads,
// writes and deletes, and Cloud Storage downloads and size) and saves the last 30 days to platformJobs/usage. It needs the server account to have the
// "Monitoring Viewer" role (roles/monitoring.viewer). If that role is missing, the saved result says so and nothing else is affected.
const { applicationDefault } = require('firebase-admin/app');
async function monitoringSeries(metric, aligner) {
  const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
  const token = (await applicationDefault().getAccessToken()).access_token;
  const end = new Date();
  const params = new URLSearchParams({
    filter: 'metric.type="' + metric + '"',
    'interval.startTime': new Date(end.getTime() - 30 * 86400000).toISOString(),
    'interval.endTime': end.toISOString(),
    'aggregation.alignmentPeriod': '86400s',
    'aggregation.perSeriesAligner': aligner,
    'aggregation.crossSeriesReducer': 'REDUCE_SUM',
  });
  const res = await fetch('https://monitoring.googleapis.com/v3/projects/' + project + '/timeSeries?' + params.toString(), { headers: { Authorization: 'Bearer ' + token } });
  if (!res.ok) {
    const error = new Error('Monitoring answered ' + res.status + ': ' + (await res.text()).slice(0, 200));
    error.status = res.status;
    throw error;
  }
  const body = await res.json();
  const points = (body.timeSeries && body.timeSeries[0] && body.timeSeries[0].points) || [];
  return points.map((point) => ({ date: String(point.interval.endTime).slice(0, 10), value: Number(point.value.int64Value ?? point.value.doubleValue ?? 0) }));
}
async function takeUsage() {
  const result = { at: Timestamp.now(), ok: false, days: [] };
  try {
    const [reads, writes, deletes, sent, size] = await Promise.all([
      monitoringSeries('firestore.googleapis.com/document/read_count', 'ALIGN_SUM'),
      monitoringSeries('firestore.googleapis.com/document/write_count', 'ALIGN_SUM'),
      monitoringSeries('firestore.googleapis.com/document/delete_count', 'ALIGN_SUM'),
      monitoringSeries('storage.googleapis.com/network/sent_bytes_count', 'ALIGN_SUM'),
      monitoringSeries('storage.googleapis.com/storage/total_bytes', 'ALIGN_MEAN'),
    ]);
    const byDate = new Map();
    const put = (list, key) => { for (const point of list) { const row = byDate.get(point.date) || { date: point.date, reads: 0, writes: 0, deletes: 0, sentBytes: 0, storageBytes: 0 }; row[key] = Math.round(point.value); byDate.set(point.date, row); } };
    put(reads, 'reads'); put(writes, 'writes'); put(deletes, 'deletes'); put(sent, 'sentBytes'); put(size, 'storageBytes');
    result.days = [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 31);
    result.ok = true;
  } catch (error) {
    result.error = String(error.message || error).slice(0, 300);
    if (error.status === 403) result.hint = 'Give the server account the Monitoring Viewer role (roles/monitoring.viewer).';
    logger.error('Usage snapshot failed', error);
  }
  await db.doc('platformJobs/usage').set(result);
  return { ok: result.ok, days: result.days.length, error: result.error || null, hint: result.hint || null };
}
exports.usageSnapshot = onSchedule({ schedule: '10 4 * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 120 }, async () => { await takeUsage(); });
exports.runUsageNow = onCall({ memory: '256MiB', timeoutSeconds: 120 }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const admin = await db.doc('platformAdmins/' + request.auth.uid).get();
  if (!admin.exists) throw new HttpsError('permission-denied', 'Only the platform administrator can do this.');
  const usage = await takeUsage();
  usage.cost = await takeCost();
  return usage;
});

// ---- Batch 85: measured cost (feature 093) ----
// Reads the Cloud Billing export that the platform owner switches on in the Google Cloud console (Billing > Billing export > BigQuery export,
// dataset "billing_export" in this project). Nothing else can read cost. Until the export has data, the saved result says what is missing.
// Needs the server account to have BigQuery Job User on the project and BigQuery Data Viewer on the dataset.
async function takeCost() {
  const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
  const result = { at: Timestamp.now(), ok: false, months: [], services: [] };
  try {
    const token = (await applicationDefault().getAccessToken()).access_token;
    const run = async (sql) => {
      const res = await fetch('https://bigquery.googleapis.com/bigquery/v2/projects/' + project + '/queries', {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: sql, useLegacySql: false, timeoutMs: 60000, maximumBytesBilled: '1000000000' }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { const error = new Error('BigQuery answered ' + res.status + ': ' + String((body.error && body.error.message) || '').slice(0, 220)); error.status = res.status; throw error; }
      if (body.jobComplete === false) throw new Error('The cost query did not finish in time. Try again.');
      return (body.rows || []).map((row) => row.f.map((cell) => cell.v));
    };
    const table = '`' + project + '.billing_export.gcp_billing_export_v1_*`';
    const net = 'SUM(cost) + SUM(IFNULL((SELECT SUM(c.amount) FROM UNNEST(credits) c), 0))';
    const months = await run('SELECT FORMAT_DATE("%Y-%m", DATE(usage_start_time)) AS month, ' + net + ' AS cost, ANY_VALUE(currency) AS currency FROM ' + table +
      ' WHERE usage_start_time >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 200 DAY) GROUP BY month ORDER BY month DESC LIMIT 7');
    const services = await run('SELECT service.description AS service, ' + net + ' AS cost FROM ' + table +
      ' WHERE FORMAT_DATE("%Y-%m", DATE(usage_start_time)) = FORMAT_DATE("%Y-%m", CURRENT_DATE()) GROUP BY service ORDER BY cost DESC LIMIT 8');
    result.months = months.map(([month, cost, currency]) => ({ month, cost: Math.round(Number(cost) * 100) / 100, currency }));
    result.services = services.map(([name, cost]) => ({ name: String(name).slice(0, 60), cost: Math.round(Number(cost) * 100) / 100 }));
    result.ok = true;
    if (!result.months.length) result.note = 'The export is on but has no rows yet. Google adds the first rows within a day.';
  } catch (error) {
    result.error = String(error.message || error).slice(0, 300);
    if (error.status === 404 || /Not found/i.test(result.error)) result.hint = 'The billing export is not set up yet. In the Google Cloud console open Billing > Billing export, and turn on the standard BigQuery export into a dataset named billing_export.';
    else if (error.status === 403) result.hint = 'Give the server account BigQuery Job User on the project and BigQuery Data Viewer on the billing_export dataset.';
    logger.error('Cost snapshot failed', error);
  }
  await db.doc('platformJobs/cost').set(result);
  return { ok: result.ok, error: result.error || null, hint: result.hint || null, note: result.note || null };
}
exports.costSnapshot = onSchedule({ schedule: '40 4 * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 120 }, async () => { await takeCost(); });

// ---- Batch 86: failed sign-in detection (feature 097) ----
// Needs Firebase Authentication upgraded to Identity Platform with "User activity logging" switched on (Google Cloud console > Identity Platform >
// Settings). Google then writes one log entry per sign-in request to Cloud Logging, failures included. Once an hour (and on demand for the platform
// administrator) this reads the last 24 hours, counts failed password sign-ins, groups them by a masked email and flags any address with 5 or more.
// Only masked emails are saved. The server account needs the Logging Viewer role (roles/logging.viewer).
const maskEmail = (value) => {
  const text = String(value || '').toLowerCase();
  const at = text.indexOf('@');
  if (at < 1) return 'unknown';
  return text.slice(0, Math.min(2, at)) + '***' + text.slice(at);
};
async function scanFailedLogins() {
  const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
  const result = { at: Timestamp.now(), ok: false, attempts: 0, failed: 0, byEmail: [], suspicious: [], hours: [] };
  try {
    const token = (await applicationDefault().getAccessToken()).access_token;
    const since = new Date(Date.now() - 24 * 3600000).toISOString();
    const entries = [];
    let pageToken;
    for (let page = 0; page < 5; page += 1) {
      const res = await fetch('https://logging.googleapis.com/v2/entries:list', {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ resourceNames: ['projects/' + project], orderBy: 'timestamp desc', pageSize: 1000, ...(pageToken ? { pageToken } : {}),
          filter: 'logName="projects/' + project + '/logs/identitytoolkit.googleapis.com%2Frequests" AND timestamp>="' + since + '"' }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { const error = new Error('Logging answered ' + res.status + ': ' + String((body.error && body.error.message) || '').slice(0, 200)); error.status = res.status; throw error; }
      entries.push(...(body.entries || []));
      pageToken = body.nextPageToken;
      if (!pageToken) break;
    }
    const det = loginDetect(entries); Object.assign(result, { attempts: det.attempts, failed: det.failed, byEmail: det.byEmail, suspicious: det.suspicious, hours: det.hours }); if (det.shape) result.shape = det.shape;
    result.alerts = await upsertSecurityFindings(det.findings);
    result.ok = true;
    if (!entries.length) result.note = 'No sign-in activity is in the log yet. Check that User activity logging is switched on in Identity Platform settings.';
  } catch (error) {
    result.error = String(error.message || error).slice(0, 300);
    if (error.status === 403) result.hint = 'Give the server account the Logging Viewer role (roles/logging.viewer).';
    logger.error('Failed-login scan failed', error);
  }
  await db.doc('platformJobs/failedLogins').set(result);
  return { ok: result.ok, failed: result.failed, error: result.error || null, hint: result.hint || null, note: result.note || null };
}
exports.failedLoginScan = onSchedule({ schedule: '5 * * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 120 }, async () => { await scanFailedLogins(); });
exports.runLoginScanNow = onCall({ memory: '256MiB', timeoutSeconds: 120 }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const admin = await db.doc('platformAdmins/' + request.auth.uid).get();
  if (!admin.exists) throw new HttpsError('permission-denied', 'Only the platform administrator can do this.');
  return scanFailedLogins();
});

// ---- Batch 87: email (135), ticket classification (147) and failed-payment follow-up (146) ----
// Keys are never kept in the database or in the code. They live in Google Secret Manager under the names below; the server account needs
// the "Secret Manager Secret Accessor" role. With no key, email is skipped and ticket classification uses fixed keyword rules.
async function getSecret(name) {
  try {
    const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
    const token = (await applicationDefault().getAccessToken()).access_token;
    const res = await fetch('https://secretmanager.googleapis.com/v1/projects/' + project + '/secrets/' + name + '/versions/latest:access', { headers: { Authorization: 'Bearer ' + token } });
    if (!res.ok) return null;
    const body = await res.json();
    return Buffer.from(body.payload.data, 'base64').toString('utf8').trim() || null;
  } catch (error) {
    logger.error('Could not read secret ' + name, error);
    return null;
  }
}
async function requireAdmin(request) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const admin = await db.doc('platformAdmins/' + request.auth.uid).get();
  if (!admin.exists) throw new HttpsError('permission-denied', 'Only the platform administrator can do this.');
}

// Email through Resend. Settings come from platformConfig/email (provider must be "resend", plus a from address on a domain verified in Resend).
async function sendEmail({ to, subject, text }) {
  const cfg = ((await db.doc('platformConfig/email').get()).data()) || {};
  if (cfg.provider !== 'resend') return { ok: false, hint: 'Choose Resend as the mail service in Platform settings > Email.' };
  if (!cfg.fromAddress) return { ok: false, hint: 'Set the From address in Platform settings > Email.' };
  const key = await getSecret('RESEND_API_KEY');
  if (!key) return { ok: false, hint: 'Save the Resend key in Google Secret Manager as RESEND_API_KEY and give the server account the Secret Manager Secret Accessor role.' };
  const body = { from: cfg.senderName ? cfg.senderName + ' <' + cfg.fromAddress + '>' : cfg.fromAddress, to: [to], subject: String(subject).slice(0, 200),
    text: String(text).slice(0, 5000) + (cfg.footerNote ? '\n\n' + cfg.footerNote : ''), ...(cfg.replyTo ? { reply_to: cfg.replyTo } : {}) };
  const res = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) return { ok: false, error: 'Resend answered ' + res.status + ': ' + (await res.text()).slice(0, 200) };
  return { ok: true };
}
exports.sendTestEmail = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requireAdmin(request);
  const to = request.auth.token.email;
  if (!to) return { ok: false, error: 'Your account has no email address.' };
  const result = await sendEmail({ to, subject: 'AZIZ test email', text: 'This is a test email from the AZIZ Super Admin panel. If you can read it, platform email works.' });
  return { ...result, to };
});

// Ticket classification. With an Anthropic key in Secret Manager (ANTHROPIC_API_KEY) a model reads the ticket; otherwise fixed keyword rules decide.
// Only the subject and message of the ticket are sent, and only when the key exists. Results go to platformJobs/triage (the ticket itself is never changed).
const TICKET_CATEGORIES = ['billing', 'technical', 'account', 'data', 'feature', 'other'];
const TICKET_PRIORITIES = ['low', 'normal', 'high', 'urgent'];
function triageByRules(subject, body) {
  const text = (subject + ' ' + body).toLowerCase();
  const category = /invoice|payment|paid|refund|billing|subscription|charge|plan price/.test(text) ? 'billing'
    : /password|sign in|sign-in|login|log in|access|staff|invite|owner|account/.test(text) ? 'account'
    : /error|bug|crash|not working|doesn't work|does not work|slow|blank|stuck|broken/.test(text) ? 'technical'
    : /correct|wrong|delete|restore|duplicate|import|missing record|data/.test(text) ? 'data'
    : /feature|suggest|request|would like|please add|improve/.test(text) ? 'feature' : 'other';
  const priority = /urgent|asap|immediately|today|data loss|all students|cannot sign in|can't sign in|down\b/.test(text) ? 'urgent'
    : /not working|error|blocked|failed|cannot|can't|wrong amount/.test(text) ? 'high' : category === 'feature' ? 'low' : 'normal';
  return { category, priority, summary: String(subject).slice(0, 100), by: 'rules' };
}
async function triageTicket(ticket) {
  const key = await getSecret('ANTHROPIC_API_KEY');
  if (key) {
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: 200, messages: [{ role: 'user', content:
          'Classify this support ticket from a school using a school management system. Answer with JSON only: {"category": one of ' + TICKET_CATEGORIES.join('|') +
          ', "priority": one of ' + TICKET_PRIORITIES.join('|') + ', "summary": a summary of at most 100 characters}.\n\nSubject: ' + String(ticket.subject).slice(0, 200) + '\nMessage: ' + String(ticket.body).slice(0, 1500) }] }),
      });
      if (res.ok) {
        const out = await res.json();
        const text = (out.content && out.content[0] && out.content[0].text) || '';
        const found = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
        if (TICKET_CATEGORIES.includes(found.category) && TICKET_PRIORITIES.includes(found.priority)) return { category: found.category, priority: found.priority, summary: String(found.summary || '').slice(0, 100), by: 'ai' };
      } else logger.error('Ticket AI answered ' + res.status);
    } catch (error) { logger.error('Ticket AI failed; using rules', error); }
  }
  return triageByRules(ticket.subject, ticket.body);
}
async function saveTriage(ticketId, result) {
  const ref = db.doc('platformJobs/triage');
  await db.runTransaction(async (tx) => {
    const items = ((await tx.get(ref)).data() || {}).items || {};
    items[ticketId] = { ...result, at: Date.now() };
    const keys = Object.keys(items);
    if (keys.length > 300) for (const old of keys.sort((a, b) => items[a].at - items[b].at).slice(0, keys.length - 300)) delete items[old];
    tx.set(ref, { items, at: Timestamp.now() });
  });
}
exports.classifyTicket = onDocumentCreated('supportTickets/{ticketId}', async (event) => {
  const ticket = event.data && event.data.data();
  if (!ticket) return;
  await saveTriage(event.params.ticketId, await triageTicket(ticket));
});
exports.triageOpenTickets = onCall({ memory: '256MiB', timeoutSeconds: 180 }, async (request) => {
  await requireAdmin(request);
  const known = (((await db.doc('platformJobs/triage').get()).data()) || {}).items || {};
  const open = await db.collection('supportTickets').where('status', '==', 'open').limit(60).get();
  let done = 0; let by = '';
  for (const found of open.docs) {
    if (known[found.id] || done >= 20) continue;
    const result = await triageTicket(found.data());
    await saveTriage(found.id, result);
    by = result.by; done += 1;
  }
  return { done, by };
});

// Failed-payment follow-up. When the platform records a failed payment attempt on an invoice that is still unpaid, the school gets a payment notice
// in its dashboard (and an email to its owner when email is set up): the day after the next run, then every 3 days, at most 3 times, and never once
// the invoice is paid or the failed attempt is more than 14 days old. It never takes a payment. The result is saved to platformJobs/followups.
async function followUpRun() {
  const ref = db.doc('platformJobs/followups');
  const items = ((await ref.get()).data() || {}).items || {};
  const schools = await db.collection('schools').select().get();
  let sent = 0; let emailed = 0;
  for (const school of schools.docs) {
    try {
      const unpaid = await db.collection('schools/' + school.id + '/invoices').where('status', 'in', ['due', 'overdue']).get();
      for (const invoice of unpaid.docs) {
        const data = invoice.data();
        const failed = await invoice.ref.collection('payments').where('status', '==', 'failed').get();
        if (failed.empty) continue;
        const latest = Math.max(...failed.docs.map((entry) => (entry.data().at && entry.data().at.toMillis ? entry.data().at.toMillis() : 0)));
        if (!latest || Date.now() - latest > 14 * 86400000) continue;
        const balance = Math.max(0, (Number(data.amount) || 0) - (Number(data.amountPaid) || 0));
        const key = school.id + '_' + invoice.id;
        const seen = items[key] || { n: 0, last: 0 };
        if (balance <= 0 || seen.n >= 3 || (seen.n > 0 && Date.now() - seen.last < 3 * 86400000)) continue;
        const title = seen.n >= 2 ? 'Final reminder: payment for invoice ' + invoice.id : 'A payment for invoice ' + invoice.id + ' did not go through';
        const text = 'A payment attempt for invoice ' + invoice.id + ' did not go through. The balance still due is Rs ' + balance + (data.dueOn ? ' (due ' + data.dueOn + ')' : '') +
          '. Please pay using the instructions on the invoice, or contact AZIZ support if you already paid.';
        const id = 'M-AUTO-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
        await db.doc('platformMessages/' + id).set({ kind: 'payment', title, body: text, audience: 'Automatic follow-up', recipients: [school.id], by: 'system', at: Timestamp.now() });
        await db.doc('schools/' + school.id + '/platformInbox/' + id).set({ kind: 'payment', title, body: text, at: Timestamp.now() });
        items[key] = { n: seen.n + 1, last: Date.now() };
        sent += 1;
        const owners = await db.collection('invites').where('schoolId', '==', school.id).where('role', '==', 'owner').get();
        const to = owners.docs.map((entry) => entry.data().email).find(Boolean);
        if (to && (await sendEmail({ to, subject: title, text })).ok) emailed += 1;
      }
    } catch (error) { logger.error('Payment follow-up failed for ' + school.id, error); }
  }
  await ref.set({ items, at: Timestamp.now(), sent, emailed });
  return { sent, emailed };
}
exports.paymentFollowUp = onSchedule({ schedule: '0 10 * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 300 }, async () => { await followUpRun(); });
exports.runFollowUpNow = onCall({ memory: '256MiB', timeoutSeconds: 300 }, async (request) => { await requireAdmin(request); return followUpRun(); });

// ---------------------------------------------------------------------------------------------------------------------------------
// Batch 91: admissions desk, student and parent logins, yearly promotion. Everything that creates a login runs here (Admin SDK),
// never in the browser. The caller must be the owner, an admission/office staff member, or a principal the owner switched on.
// ---------------------------------------------------------------------------------------------------------------------------------
const { getAuth } = require('firebase-admin/auth');
const nodeCrypto = require('crypto');

const LOGIN_DOMAIN = 'login.aziz.school';
const loginEmail = (schoolId, loginId) => String(loginId).toLowerCase() + '@' + schoolId.toLowerCase() + '.' + LOGIN_DOMAIN;
const PW_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
function newPassword() {
  let out = '';
  for (let i = 0; i < 10; i += 1) out += PW_CHARS[nodeCrypto.randomInt(PW_CHARS.length)];
  return out;
}
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

async function requireDesk(request, { ownerOnly = false } = {}) {
  const schoolId = request.data?.schoolId;
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  if (typeof schoolId !== 'string' || !SCHOOL_ID_PATTERN.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
  const member = await db.doc('schools/' + schoolId + '/members/' + request.auth.uid).get();
  const role = member.exists && member.data().active === true ? member.data().role : '';
  const allowed = ownerOnly ? ['owner'] : ['owner', 'office', 'principal'];
  if (!allowed.includes(role)) throw new HttpsError('permission-denied', ownerOnly ? 'Only the school owner can do this.' : 'Only the owner, the admission staff or a principal who was given admissions access can do this.');
  if (role === 'principal') {
    const access = await db.doc('schools/' + schoolId + '/settings/principalAccess').get();
    if (access.exists && access.data().admissions === false) throw new HttpsError('permission-denied', 'The owner has not given the principal admissions access.');
  }
  const billing = await db.doc('schools/' + schoolId + '/billing/main').get();
  if (billing.exists && ['suspended', 'cancelled'].includes(billing.data().status)) throw new HttpsError('failed-precondition', 'This school is read-only.');
  return { schoolId, role, uid: request.auth.uid };
}

async function deskAudit(schoolId, uid, detail, docId) {
  await db.collection('schools/' + schoolId + '/auditLog').add({
    actor: uid, action: 'save', target: 'students', docId: String(docId).slice(0, 100), at: new Date().toISOString(), detail: String(detail).slice(0, 200),
  });
}

// Classes, sections, years and the active year, for the admit form and the promotion screen.
exports.admissionOptions = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { schoolId } = await requireDesk(request);
  const base = 'schools/' + schoolId;
  const [classes, sections, years, settings] = await Promise.all([
    db.collection(base + '/classes').get(), db.collection(base + '/sections').get(),
    db.collection(base + '/academicYears').get(), db.doc(base + '/settings/academic').get(),
  ]);
  return {
    activeYearId: settings.exists ? settings.data().activeYearId ?? '' : '',
    classes: classes.docs.map((d) => ({ id: d.id, name: d.data().name, order: d.data().order })).sort((a, b) => a.order - b.order),
    sections: sections.docs.map((d) => ({ id: d.id, classId: d.data().classId, name: d.data().name })),
    years: years.docs.map((d) => ({ id: d.id, label: d.data().label, status: d.data().status })),
  };
});

// Admit a student: record, class placement, and (if asked) the student and parent logins.
exports.admitStudent = onCall({ memory: '256MiB', timeoutSeconds: 120 }, async (request) => {
  const { schoolId, uid, role } = await requireDesk(request);
  const d = request.data || {};
  const admissionNo = text(d.admissionNo, 20);
  if (!/^[A-Za-z0-9-]{1,20}$/.test(admissionNo)) throw new HttpsError('invalid-argument', 'Admission number may use letters, numbers and hyphens only (up to 20).');
  const name = text(d.name, 120);
  const guardianName = text(d.guardianName, 120);
  const guardianPhone = text(d.guardianPhone, 20);
  if (!name || !guardianName) throw new HttpsError('invalid-argument', 'Enter the student name and the guardian name.');
  if (!/^[0-9+() -]{0,20}$/.test(guardianPhone)) throw new HttpsError('invalid-argument', 'The phone number may use digits, +, spaces, hyphens and brackets only.');
  const student = { admissionNo, name, guardianName, guardianPhone, status: 'active' };
  const dob = text(d.dob, 10);
  if (dob) { if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) throw new HttpsError('invalid-argument', 'Enter the date of birth as a date.'); student.dob = dob; }
  const gender = text(d.gender, 10);
  if (gender) { if (!['male', 'female', 'other'].includes(gender)) throw new HttpsError('invalid-argument', 'Choose a gender from the list.'); student.gender = gender; }
  for (const [key, max] of [['address', 200], ['motherName', 120], ['previousSchool', 120], ['guardianEmail', 100], ['tcNo', 40]]) {
    const value = text(d[key], max); if (value) student[key] = value;
  }
  const emergency = text(d.emergencyPhone, 20);
  if (emergency) { if (!/^[0-9+() -]{1,20}$/.test(emergency)) throw new HttpsError('invalid-argument', 'The emergency phone may use digits, +, spaces, hyphens and brackets only.'); student.emergencyPhone = emergency; }
  const DOCS = ['birth', 'tc', 'marksheet', 'aadhaar', 'photos', 'address', 'medical', 'other'];
  if (Array.isArray(d.docs)) { const docs = DOCS.filter((k) => d.docs.includes(k)); if (docs.length) student.docsReceived = docs; }

  const base = 'schools/' + schoolId;
  const studentId = admissionNo.toLowerCase();
  if ((await db.doc(base + '/students/' + studentId).get()).exists) throw new HttpsError('already-exists', 'Admission number ' + admissionNo + ' is already used.');
  const billing = await db.doc(base + '/billing/main').get();
  if (billing.exists && typeof billing.data().studentLimit === 'number') {
    const count = (await db.collection(base + '/students').count().get()).data().count;
    if (count >= billing.data().studentLimit) throw new HttpsError('resource-exhausted', 'Your plan allows ' + billing.data().studentLimit + ' students. Ask support to raise the limit.');
  }
  const settings = await db.doc(base + '/settings/academic').get();
  const yearId = settings.exists ? settings.data().activeYearId : '';
  const year = yearId ? await db.doc(base + '/academicYears/' + yearId).get() : null;
  if (!year || !year.exists || year.data().status !== 'active') throw new HttpsError('failed-precondition', 'There is no active academic year. Activate one first.');
  const sectionId = text(d.sectionId, 31);
  const section = await db.doc(base + '/sections/' + sectionId).get();
  if (!section.exists) throw new HttpsError('invalid-argument', 'Choose a class and section.');
  const classId = section.data().classId;
  const rolls = await db.collection(base + '/enrollments').where('yearId', '==', yearId).where('sectionId', '==', sectionId).get();
  const rollNo = Math.min(999, Math.max(0, ...rolls.docs.map((r) => r.data().rollNo)) + 1);
  if (rolls.size >= 999) throw new HttpsError('failed-precondition', 'That section is full.');
  const enquiryId = text(d.enquiryId, 40);
  if (enquiryId && !/^EQ-[A-Za-z0-9-]{1,30}$/.test(enquiryId)) throw new HttpsError('invalid-argument', 'Unknown enquiry.');

  // Logins. The student login ID is the admission number; one parent login (parent-<phone>) covers every child of the family.
  const auth = getAuth();
  const slips = [];
  const created = [];
  const writes = [];
  const wantStudent = d.studentLogin !== false;
  const wantParent = d.parentLogin !== false;
  try {
    if (wantStudent) {
      const password = newPassword();
      const user = await auth.createUser({ email: loginEmail(schoolId, admissionNo), password, displayName: name, emailVerified: true });
      created.push(user.uid);
      slips.push({ who: 'Student', loginId: admissionNo.toLowerCase(), password });
      writes.push([base + '/members/' + user.uid, { role: 'student', active: true, mustChange: true }]);
      writes.push([base + '/familyAccess/' + user.uid, { studentId, relation: 'student', active: true }]);
    }
    if (wantParent) {
      const digits = guardianPhone.replace(/\D/g, '');
      const parentId = 'parent-' + (digits.length >= 6 ? digits : admissionNo.toLowerCase());
      let existing = null;
      try { existing = await auth.getUserByEmail(loginEmail(schoolId, parentId)); } catch { /* no such login yet */ }
      if (existing) {
        const link = await db.doc(base + '/familyAccess/' + existing.uid).get();
        if (!link.exists || link.data().relation !== 'parent') throw new HttpsError('already-exists', 'The login ' + parentId + ' is already used by someone else.');
        const extra = [...(link.data().extraStudentIds ?? [])];
        if (extra.length >= 4) throw new HttpsError('failed-precondition', 'One parent login can show up to 5 children.');
        extra.push(studentId);
        writes.push([base + '/familyAccess/' + existing.uid, { ...link.data(), extraStudentIds: extra }]);
        slips.push({ who: 'Parent', loginId: parentId, password: null, note: 'This family already has a parent login. The new child now shows under it. The password is unchanged.' });
      } else {
        const password = newPassword();
        const user = await auth.createUser({ email: loginEmail(schoolId, parentId), password, displayName: guardianName, emailVerified: true });
        created.push(user.uid);
        slips.push({ who: 'Parent', loginId: parentId, password });
        writes.push([base + '/members/' + user.uid, { role: 'parent', active: true, mustChange: true }]);
        writes.push([base + '/familyAccess/' + user.uid, { studentId, relation: 'parent', active: true }]);
      }
    }
    const batch = db.batch();
    batch.set(db.doc(base + '/students/' + studentId), student);
    batch.set(db.doc(base + '/enrollments/' + yearId + '_' + studentId), { yearId, studentId, classId, sectionId, rollNo });
    batch.set(db.doc(base + '/rollKeys/' + yearId + '_' + sectionId + '_' + rollNo), { yearId, sectionId, rollNo, studentId });
    for (const [path, data] of writes) batch.set(db.doc(path), data);
    if (enquiryId) {
      const enquiry = await db.doc(base + '/enquiries/' + enquiryId).get();
      if (enquiry.exists) batch.set(enquiry.ref, { ...enquiry.data(), status: 'admitted', note: ('Admission no ' + admissionNo).slice(0, 300) });
    }
    await batch.commit();
  } catch (error) {
    await Promise.all(created.map((id) => auth.deleteUser(id).catch(() => {})));
    if (error instanceof HttpsError) throw error;
    if (error?.code === 'auth/email-already-exists') throw new HttpsError('already-exists', 'A login for this admission number or parent phone already exists.');
    logger.error('admitStudent failed', error);
    throw new HttpsError('internal', 'Could not admit the student. Nothing was saved.');
  }
  await deskAudit(schoolId, uid, 'Admitted ' + name + ' (' + admissionNo + ') by ' + role + (slips.length ? '; logins created' : ''), studentId);
  return { studentId, rollNo, classId, sectionId, slips };
});

// Give a student or parent login a new password (shown once, changed at first sign-in).
exports.resetFamilyPassword = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { schoolId, uid, role } = await requireDesk(request);
  if (role === 'principal') throw new HttpsError('permission-denied', 'Only the owner or the admission staff can reset a password.');
  const studentId = text(request.data?.studentId, 20).toLowerCase();
  const relation = request.data?.relation === 'student' ? 'student' : 'parent';
  if (!studentId) throw new HttpsError('invalid-argument', 'Enter the admission number.');
  const base = 'schools/' + schoolId;
  const links = await db.collection(base + '/familyAccess').where('relation', '==', relation).get();
  const hit = links.docs.find((l) => l.data().studentId === studentId || (l.data().extraStudentIds ?? []).includes(studentId));
  if (!hit) throw new HttpsError('not-found', 'No ' + relation + ' login is linked to that admission number.');
  const password = newPassword();
  await getAuth().updateUser(hit.id, { password });
  await db.doc(base + '/members/' + hit.id).set({ mustChange: true }, { merge: true });
  const user = await getAuth().getUser(hit.id);
  await deskAudit(schoolId, uid, 'Password reset for the ' + relation + ' login of ' + studentId + ' by ' + role, studentId);
  return { loginId: String(user.email).split('@')[0], password, relation };
});

// Yearly promotion. Preview first (apply false), then apply. Owner only. Students in the last class are left alone.
exports.promoteStudents = onCall({ memory: '512MiB', timeoutSeconds: 300 }, async (request) => {
  const { schoolId, uid } = await requireDesk(request, { ownerOnly: true });
  const d = request.data || {};
  const fromYearId = text(d.fromYearId, 20);
  const toYearId = text(d.toYearId, 20);
  if (!fromYearId || !toYearId || fromYearId === toYearId) throw new HttpsError('invalid-argument', 'Choose the old year and a different new year.');
  const base = 'schools/' + schoolId;
  const [fromYear, toYear] = await Promise.all([db.doc(base + '/academicYears/' + fromYearId).get(), db.doc(base + '/academicYears/' + toYearId).get()]);
  if (!fromYear.exists || !toYear.exists) throw new HttpsError('not-found', 'That academic year does not exist.');
  if (!['draft', 'active'].includes(toYear.data().status)) throw new HttpsError('failed-precondition', 'The new year must be open (draft or active).');
  const hold = new Set(Array.isArray(d.holdBack) ? d.holdBack.map(String) : []);
  const [classSnap, sectionSnap, enrollSnap, studentSnap, doneSnap] = await Promise.all([
    db.collection(base + '/classes').get(), db.collection(base + '/sections').get(),
    db.collection(base + '/enrollments').where('yearId', '==', fromYearId).get(),
    db.collection(base + '/students').get(), db.collection(base + '/enrollments').where('yearId', '==', toYearId).get(),
  ]);
  const classes = classSnap.docs.map((c) => ({ id: c.id, name: c.data().name, order: c.data().order })).sort((a, b) => a.order - b.order);
  const sections = sectionSnap.docs.map((s) => ({ id: s.id, classId: s.data().classId, name: s.data().name }));
  const students = new Map(studentSnap.docs.map((s) => [s.id, s.data()]));
  const already = new Set(doneSnap.docs.map((e) => e.data().studentId));
  const nextRoll = new Map();
  for (const e of doneSnap.docs) nextRoll.set(e.data().sectionId, Math.max(nextRoll.get(e.data().sectionId) ?? 0, e.data().rollNo));
  const className = (id) => classes.find((c) => c.id === id)?.name ?? id;
  const sectionName = (id) => sections.find((s) => s.id === id)?.name ?? id;
  const rows = [];
  const enrollments = enrollSnap.docs.map((e) => e.data()).sort((a, b) => (a.classId + a.sectionId).localeCompare(b.classId + b.sectionId) || a.rollNo - b.rollNo);
  for (const e of enrollments) {
    const s = students.get(e.studentId);
    const row = { studentId: e.studentId, name: s?.name ?? e.studentId, from: className(e.classId) + ' ' + sectionName(e.sectionId) };
    if (!s || s.status !== 'active') { rows.push({ ...row, action: 'skip', reason: 'Not an active student' }); continue; }
    if (already.has(e.studentId)) { rows.push({ ...row, action: 'skip', reason: 'Already placed in the new year' }); continue; }
    let toClassId; let reason = '';
    if (hold.has(e.studentId)) { toClassId = e.classId; reason = 'Kept in the same class'; }
    else {
      const index = classes.findIndex((c) => c.id === e.classId);
      const next = index >= 0 ? classes[index + 1] : undefined;
      if (!next) { rows.push({ ...row, action: 'final', reason: 'Last class: not moved' }); continue; }
      toClassId = next.id;
    }
    const wantedName = sectionName(e.sectionId);
    const options = sections.filter((x) => x.classId === toClassId);
    const target = options.find((x) => x.name === wantedName) ?? options[0];
    if (!target) { rows.push({ ...row, action: 'skip', reason: 'No section in ' + className(toClassId) }); continue; }
    const roll = (nextRoll.get(target.id) ?? 0) + 1;
    if (roll > 999) { rows.push({ ...row, action: 'skip', reason: 'Section full' }); continue; }
    nextRoll.set(target.id, roll);
    rows.push({ ...row, action: hold.has(e.studentId) ? 'hold' : 'promote', reason, to: className(toClassId) + ' ' + target.name, plan: { classId: toClassId, sectionId: target.id, rollNo: roll } });
  }
  const moving = rows.filter((r) => r.plan);
  if (d.apply === true) {
    for (let i = 0; i < moving.length; i += 200) {
      const batch = db.batch();
      for (const r of moving.slice(i, i + 200)) {
        batch.set(db.doc(base + '/enrollments/' + toYearId + '_' + r.studentId), { yearId: toYearId, studentId: r.studentId, ...r.plan });
        batch.set(db.doc(base + '/rollKeys/' + toYearId + '_' + r.plan.sectionId + '_' + r.plan.rollNo), { yearId: toYearId, sectionId: r.plan.sectionId, rollNo: r.plan.rollNo, studentId: r.studentId });
      }
      await batch.commit();
    }
    await db.collection(base + '/auditLog').add({ actor: uid, action: 'bulk', target: 'enrollments', docId: (fromYear.data().label + ' to ' + toYear.data().label).slice(0, 100), at: new Date().toISOString(), detail: ('Promotion: ' + moving.length + ' students moved, ' + (rows.length - moving.length) + ' not moved').slice(0, 200) });
  }
  return { applied: d.apply === true, moved: moving.length, rows: rows.slice(0, 1500).map(({ plan, ...rest }) => rest) };
});

// ---------------------------------------------------------------------------------------------------------------------
// Batch 98 and 99 (Registration Marks 1 and 2): trusted school registration for the Super Admin onboarding wizard.
// reserveSchoolId: picks a collision-safe school ID inside a transaction and holds it for one draft.
// checkSchoolDuplicates: warns about schools that look like the one being registered (a warning, never a block).
// saveOnboardingDraft / getOnboardingDraft / listOnboardingDrafts / deleteOnboardingDraft: drafts live behind these functions, not browser rules.
// registerSchool: validates the draft on the server, then creates the school, its billing record, the owner invitation and the audit entry
// in one transaction, and afterwards builds the academic structure (year, classes, sections, subjects). Repeating the call for the same
// draft returns the same school (idempotent) and finishes any academic setup that did not complete.
// ---------------------------------------------------------------------------------------------------------------------
const RESERVED_SCHOOL_IDS = ['www', 'admin', 'api', 'app', 'platform', 'school', 'aziz', 'public', 'support', 'demo', 'mail', 'ftp'];

// --- platform access rules begin (pure code: no database access, so the unit tests can run it on its own) ---
// Recent-MFA check, the same rule as mfaOk() in firestore.rules: when platformConfig/security.requireMfa is on, a sensitive action needs a sign-in that
// carried a second factor and is at most one hour old. While the switch is off this changes nothing, so nobody can be locked out by deploying it.
const MFA_MAX_AGE_SECONDS = 3600;
function mfaGate({ required, token, nowMs }) {
  if (required !== true) return { ok: true, code: 'not-required' };
  const factor = token && token.firebase && token.firebase.sign_in_second_factor;
  if (!factor) return { ok: false, code: 'mfa-missing' };
  const authTime = Number(token && token.auth_time);
  if (!Number.isFinite(authTime) || authTime * 1000 <= nowMs - MFA_MAX_AGE_SECONDS * 1000) return { ok: false, code: 'mfa-stale' };
  return { ok: true, code: 'mfa-ok' };
}
// --- platform access rules end ---

// Sensitive platform actions call this after the administrator check. A refusal is written to platformAudit (without secrets) and the caller is told what to do.
async function requireRecentMfa(request, uid, email) {
  const cfg = await db.doc('platformConfig/security').get();
  const verdict = mfaGate({ required: cfg.exists && cfg.data().requireMfa === true, token: request.auth.token, nowMs: Date.now() });
  if (verdict.ok) return;
  try { await adminAudit(uid, email, 'denied-' + verdict.code, '', 'A sensitive action was refused because the sign-in had no recent second factor.', { code: verdict.code }); } catch (error) { logger.error('Could not write the refusal to the audit log', error); }
  throw new HttpsError('failed-precondition', 'This action needs a recent sign-in with your authenticator app. Sign out, sign in again with the second step, then try again.');
}

async function requirePlatformAdmin(request, options = {}) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const admin = await db.doc('platformAdmins/' + request.auth.uid).get();
  if (!admin.exists) throw new HttpsError('permission-denied', 'Only a platform administrator can register schools.');
  const who = { uid: request.auth.uid, email: String(request.auth.token?.email || '') };
  if (options.sensitive === true) await requireRecentMfa(request, who.uid, who.email);
  return who;
}

// --- registration rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const NEW_SCHOOL_ID = /^[a-z][a-z0-9-]{2,29}$/;
const DRAFT_ID = /^OB-[A-Za-z0-9]{6,30}$/;
const CLASS_LADDER = ['Nursery', 'KG 1', 'KG 2', 'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10', 'Class 11', 'Class 12'];
const MONTH_NUMBERS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ATTENDANCE_METHODS = ['Manual', 'QR code', 'Selfie', 'Biometric', 'GPS'];
const EXAM_SYSTEMS = ['Two terms', 'Three terms', 'Semesters', 'Annual only', 'Unit tests and finals', 'Continuous assessment'];
const GRADING_SYSTEMS = ['Marks only', 'Percentage', 'Letter grades', '10-point grade (CGPA)', 'Division'];
const PAYMENT_METHODS = ['Cash', 'UPI', 'Bank transfer', 'Cheque', 'Card', 'Online gateway'];
const CURRENCIES = ['INR', 'BDT', 'NPR', 'AED', 'USD'];

// "St. Mary's Public School" -> "st-marys-public-school": lowercase, accents removed, letters and digits only, 3 to 30 characters.
function slugifySchoolName(name) {
  let slug = String(name || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!/^[a-z]/.test(slug)) slug = 'school-' + slug;
  slug = slug.slice(0, 30).replace(/-+$/g, '');
  if (slug.length < 3) slug = (slug + '-school').slice(0, 30);
  return slug;
}
const normalName = (name) => String(name || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\b(school|public|the|high|sr|secondary|jr|senior|junior)\b/g, ' ').replace(/\s+/g, ' ').trim();
// The same id rule the school app uses for classes, subjects and years.
const slugId = (value, max) => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '');
const splitList = (value) => String(value || '').split(',').map((x) => x.trim()).filter(Boolean);

const REQUIRED_REGISTRATION = ['name', 'schoolType', 'schoolLevel', 'genderComposition', 'medium', 'board', 'country', 'state', 'district', 'town', 'street', 'pin',
  'schoolPhone', 'schoolEmail', 'ownerName', 'ownerDesignation', 'ownerEmail', 'ownerMobile',
  'sessionLabel', 'lowestClass', 'highestClass', 'studentCount', 'teacherCount', 'planId'];
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE_PATTERN = /^\+?[0-9][0-9 -]{6,17}$/;
const COUNT_FIELDS = { studentCount: 100000, maxCapacity: 100000, teacherCount: 10000, nonTeachingCount: 10000, adminStaffCount: 10000, classroomCount: 5000, campusCount: 50 };
const MONEY_FIELDS = ['admissionFee', 'annualFee', 'examFee'];
const THEME_KEYS = ['classic', 'royal', 'emerald', 'crimson', 'midnight', 'teal', 'maroon', 'indigo', 'forest', 'sunrise', 'rose', 'charcoal', 'sky', 'saffron', 'ocean', 'slate', 'obsidian', 'champagne', 'sapphire', 'emerald-noir', 'ruby', 'rose-gold', 'sandstone', 'lavender', 'sage', 'blush', 'pearl', 'platinum', 'copper', 'abyss', 'amethyst', 'bordeaux', 'olive', 'denim', 'mocha', 'aurora'];
const DOMAIN_PREFERENCES = ['AZIZ subdomain only', 'Connect my own domain later', 'Connect my own domain now'];
const FACILITY_KEYS = ['facilityTransport', 'facilityHostel', 'facilityLibrary', 'facilityLab', 'facilityComputerLab', 'facilityCanteen', 'facilitySports'];
const RESERVED_SUBDOMAINS = ['www', 'app', 'admin', 'api', 'mail', 'smtp', 'ftp', 'cdn', 'static', 'assets', 'login', 'auth', 'dashboard', 'billing', 'support', 'help', 'status', 'blog', 'docs', 'test', 'demo', 'staging', 'dev', 'aziz', 'root', 'ns1', 'ns2'];
const HEX_COLOUR = /^#[0-9a-fA-F]{6}$/;
const DOMAIN_NAME = /^(?=.{4,100}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
// File slots. Images are public-site candidates (never published here); documents and photos of people stay private.
const UPLOAD_SLOTS = {
  logo: { kind: 'image', max: 1024 * 1024 }, favicon: { kind: 'image', max: 256 * 1024 }, heroImage: { kind: 'image', max: 2 * 1024 * 1024 },
  gallery1: { kind: 'image', max: 2 * 1024 * 1024 }, gallery2: { kind: 'image', max: 2 * 1024 * 1024 }, gallery3: { kind: 'image', max: 2 * 1024 * 1024 },
  gallery4: { kind: 'image', max: 2 * 1024 * 1024 }, gallery5: { kind: 'image', max: 2 * 1024 * 1024 }, gallery6: { kind: 'image', max: 2 * 1024 * 1024 },
  ownerPhoto: { kind: 'private-image', max: 1024 * 1024 }, principalPhoto: { kind: 'private-image', max: 1024 * 1024 },
  recognitionCert: { kind: 'document', max: 5 * 1024 * 1024 }, affiliationCert: { kind: 'document', max: 5 * 1024 * 1024 }, ownershipDoc: { kind: 'document', max: 5 * 1024 * 1024 },
};
// The type is decided from the first bytes of the file, never from its name or what the browser says. SVG and everything else is refused.
function sniffFile(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return { type: 'image/png', ext: 'png' };
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { type: 'image/jpeg', ext: 'jpg' };
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return { type: 'image/webp', ext: 'webp' };
  if (buf.slice(0, 5).toString('latin1') === '%PDF-') return { type: 'application/pdf', ext: 'pdf' };
  return null;
}
// What a slot accepts: images only for image slots; documents may also be a PDF.
function slotAccepts(slot, sniffed) {
  const rule = UPLOAD_SLOTS[slot];
  if (!rule || !sniffed) return false;
  return rule.kind === 'document' ? true : sniffed.type !== 'application/pdf';
}
// "Green-Valley " -> "green-valley"; null when it cannot be a subdomain.
function normalizeSubdomain(value) {
  const x = String(value || '').trim().toLowerCase();
  return /^[a-z][a-z0-9-]{1,28}[a-z0-9]$/.test(x) && !x.includes('--') ? x : null;
}
const socialHost = (url, hosts) => { try { const u = new URL(url); return u.protocol === 'https:' && hosts.includes(u.hostname.replace(/^www\./, '')) && !u.username && !u.password; } catch { return false; } };
const BILLING_CYCLES = ['Monthly', 'Yearly'];
const YES_NO = ['Yes', 'No'];
const TRIAL_CHOICES = ['30', '60', '90'];
const INVITATION_METHODS = ['Owner signs in at the app with the invited email', 'Email invitation (when email sending is set up)'];
const TWO_FACTOR_POLICIES = ['Optional', 'Required for owner and principal', 'Required for all staff'];
const LOGIN_ROLES = ['owner', 'principal', 'teacher', 'accountant', 'staff', 'office', 'parent', 'student'];
const RETENTION_OPTIONS = ['Standard (platform policy)', 'Extended (7 years)', 'Minimum allowed'];
const VERIFICATION_STATUSES = ['Unverified', 'Documents received', 'Verified', 'Rejected'];
// The versions of the legal documents an owner must accept. Change them when the documents change; every school then shows as pending again.
const LEGAL_VERSIONS = { terms: '2026-11-1', privacy: '2026-11-1' };
const toMinor = (rupees) => Math.round((Number(rupees) || 0) * 100);
// The one place prices are worked out. The browser only displays this; it is never trusted for totals. All money is in paise.
// A discount (percent) is taken off the recurring price only; the setup fee is shown as in the catalog. A trial means nothing is due now.
function buildQuote(plan, planId, v) {
  const cycle = v.billingCycle === 'Yearly' ? 'Yearly' : 'Monthly';
  const pct = /^[0-9]{1,3}$/.test(String(v.discountPercent ?? '0')) ? Number(v.discountPercent ?? 0) : 0;
  const monthlyMinor = toMinor(plan.monthlyPrice);
  const yearlyMinor = toMinor(plan.yearlyPrice);
  const listMinor = cycle === 'Yearly' ? yearlyMinor : monthlyMinor;
  const discountMinor = Math.round(listMinor * Math.min(Math.max(pct, 0), 100) / 100);
  const recurringMinor = listMinor - discountMinor;
  const setupMinor = toMinor(plan.setupFee);
  const trial = v.trialEnabled !== 'No';
  const trialDays = trial ? Number(TRIAL_CHOICES.includes(v.trialDays) ? v.trialDays : '30') : 0;
  return {
    planId, planName: String(plan.name || planId), planVersion: String(plan.historyId || ''), cycle, discountPercent: pct,
    monthlyMinor, yearlyMinor, setupMinor, listMinor, discountMinor, recurringMinor,
    monthlyEquivalentMinor: cycle === 'Yearly' ? Math.round(recurringMinor / 12) : recurringMinor,
    firstInvoiceMinor: recurringMinor + setupMinor, dueNowMinor: trial ? 0 : recurringMinor + setupMinor,
    trial, trialDays, studentLimit: Number(plan.studentLimit) || 0, staffLimit: Number(plan.staffLimit) || 0, storageMb: Number(plan.storageMb) || 0,
    features: Array.isArray(plan.features) ? plan.features.slice(0, 40).map((f) => String(f).slice(0, 80)) : [],
  };
}

// ----- Mark 5: confirmation PDF, welcome email text and audit redaction (pure code) -----
const INVITE_DAYS = 14;
const APP_URL = 'https://azizschoolmanagement.plateria.in/app';
// A small PDF writer: A4, Helvetica, text lines only. Text is converted to Latin-1 (other letters become '?'), so a name in another script
// shows with question marks in the PDF; the registration record itself is not changed.
function pdfSafe(value) { return String(value ?? '').replace(/[^\x20-\x7e -ÿ]/g, '?').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'); }
function buildPdf(lines) {
  const perPage = 44;
  const pages = [];
  for (let i = 0; i < Math.max(lines.length, 1); i += perPage) pages.push(lines.slice(i, i + perPage));
  const objects = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  const kids = [];
  pages.forEach((page, index) => {
    const pageId = 5 + index * 2; const contentId = pageId + 1;
    let y = 790; let stream = '';
    for (const line of page) {
      const size = line.size || 11;
      stream += 'BT /' + (line.bold ? 'F2' : 'F1') + ' ' + size + ' Tf 56 ' + y + ' Td (' + pdfSafe(String(line.text ?? '').slice(0, 110)) + ') Tj ET\n';
      y -= size + 6 + (line.gap || 0);
    }
    objects[pageId] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + contentId + ' 0 R >>';
    objects[contentId] = '<< /Length ' + Buffer.byteLength(stream, 'latin1') + ' >>\nstream\n' + stream + 'endstream';
    kids.push(pageId + ' 0 R');
  });
  objects[2] = '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + kids.length + ' >>';
  let out = '%PDF-1.4\n'; const offsets = [];
  for (let id = 1; id < objects.length; id += 1) { offsets[id] = Buffer.byteLength(out, 'latin1'); out += id + ' 0 obj\n' + objects[id] + '\nendobj\n'; }
  const xref = Buffer.byteLength(out, 'latin1');
  out += 'xref\n0 ' + objects.length + '\n0000000000 65535 f \n';
  for (let id = 1; id < objects.length; id += 1) out += String(offsets[id]).padStart(10, '0') + ' 00000 n \n';
  out += 'trailer\n<< /Size ' + objects.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return Buffer.from(out, 'latin1');
}
// The confirmation document. It carries no password, token or sign-in link.
function confirmationLines(info) {
  const money = (minor) => 'Rs ' + (Number(minor || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const row = (label, value) => ({ text: label + ': ' + (value === undefined || value === '' ? '-' : value) });
  return [
    { text: 'AZIZ School Management System', size: 18, bold: true, gap: 4 },
    { text: 'Registration confirmation', size: 14, bold: true, gap: 10 },
    row('Generated on', info.generatedOn),
    row('School name', info.name), row('School ID', info.schoolId), row('Registered on', info.registeredOn), { text: '', size: 6 },
    { text: 'Plan', bold: true },
    row('Plan', info.planName), row('Billing cycle', info.cycle), row('Recurring price', money(info.recurringMinor) + (info.discountPercent ? ' (after ' + info.discountPercent + '% discount)' : '')),
    row('Setup fee', money(info.setupMinor)), row('Free trial', info.trial ? info.trialDays + ' days' : 'No'), { text: '', size: 6 },
    { text: 'Status', bold: true },
    row('Verification', info.verificationStatus), row('Owner consent', info.consent), row('Activation', info.activationStatus),
    row('Owner login email', info.ownerEmail), row('Owner invitation', info.invitation), row('Website published', info.websitePublished ? 'Yes' : 'No'),
    row('Custom domain', info.domain), { text: '', size: 6 },
    { text: 'This document contains no passwords and no sign-in links.', size: 9 },
  ];
}
function welcomeEmailText(info) {
  return ['Hello ' + (info.ownerName || 'there') + ',', '',
    'Your school, ' + info.name + ', has been registered on AZIZ School Management System.', 'School ID: ' + info.schoolId, '',
    'To get started:', '1. Open ' + APP_URL, '2. Sign in, or create an account, with this email address: ' + info.ownerEmail,
    '3. Verify your email if asked, then accept the invitation for ' + info.name + '.', '4. Read and accept the terms and the privacy agreement.', '',
    'We never send passwords by email. If you were not expecting this message, you can ignore it.'].join('\n');
}
// Masks personal details in audit text: "owner@school.in" becomes "o***@school.in" and long digit runs are shortened.
function redactPersonal(value) {
  return String(value ?? '').replace(/([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g, '$1***@$2').replace(/\b(\d{2})\d{5,}(\d{2})\b/g, '$1******$2');
}
const TIME_PATTERN = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const classRange = (v) => { const a = CLASS_LADDER.indexOf(v.lowestClass); const b = CLASS_LADDER.indexOf(v.highestClass); return a >= 0 && b >= a ? CLASS_LADDER.slice(a, b + 1) : []; };
// Sections are stored as "Class 1=A,B|Class 2=A".
function parseSections(value) {
  const out = {};
  for (const part of String(value || '').split('|')) {
    const at = part.indexOf('=');
    if (at < 1) continue;
    out[part.slice(0, at).trim()] = splitList(part.slice(at + 1));
  }
  return out;
}
// "1500.50" -> 150050 (paise). Money is kept in minor units so nothing is rounded later.
function moneyToMinor(value) {
  const x = String(value || '').trim();
  if (!x) return 0;
  const [whole, cents = ''] = x.split('.');
  return Number(whole) * 100 + Number((cents + '00').slice(0, 2));
}
// Every value is stored as text. Returns the list of problems (empty when the draft is good).
function checkRegistration(v) {
  const problems = [];
  for (const key of REQUIRED_REGISTRATION) if (!String(v[key] ?? '').trim()) problems.push(key + ' is required');
  if (v.name && String(v.name).length > 120) problems.push('name is too long');
  if (v.schoolEmail && !EMAIL_PATTERN.test(v.schoolEmail)) problems.push('schoolEmail is not valid');
  if (v.ownerEmail && (!EMAIL_PATTERN.test(v.ownerEmail) || v.ownerEmail !== v.ownerEmail.toLowerCase())) problems.push('ownerEmail must be a lowercase email address');
  for (const key of ['schoolPhone', 'ownerMobile', 'ownerWhatsapp', 'principalMobile', 'adminPhone']) if (v[key] && !PHONE_PATTERN.test(v[key])) problems.push(key + ' is not a valid phone number');
  for (const key of ['principalEmail', 'adminEmail']) if (v[key] && !EMAIL_PATTERN.test(v[key])) problems.push(key + ' is not valid');
  if (v.country === 'India' && v.pin && !/^[1-9][0-9]{5}$/.test(v.pin)) problems.push('pin must be 6 digits for India');
  if (v.country !== 'India' && v.pin && !/^[A-Za-z0-9 -]{3,10}$/.test(v.pin)) problems.push('pin is not valid');
  if (v.estYear) { const year = Number(v.estYear); if (!Number.isInteger(year) || year < 1800 || year > new Date().getFullYear()) problems.push('estYear is not a valid year'); }
  if (v.udise && !/^[0-9]{11}$/.test(String(v.udise).replace(/\s/g, ''))) problems.push('udise must be 11 digits');
  if (v.board && !['none', 'state'].includes(v.board) && !String(v.affiliationNo || '').trim()) problems.push('affiliationNo is required for this board');

  // Mark 2: academic, capacity, timing and fees.
  const session = /^(20[0-9]{2})-([0-9]{2})$/.exec(v.sessionLabel || '');
  if (v.sessionLabel && (!session || (Number(session[1]) + 1) % 100 !== Number(session[2]))) problems.push('sessionLabel must look like 2026-27');
  for (const key of ['sessionStartMonth', 'sessionEndMonth']) if (v[key] && !MONTH_NUMBERS.includes(v[key])) problems.push(key + ' is not a month');
  if (v.lowestClass && !CLASS_LADDER.includes(v.lowestClass)) problems.push('lowestClass is not a listed class');
  if (v.highestClass && !CLASS_LADDER.includes(v.highestClass)) problems.push('highestClass is not a listed class');
  if (CLASS_LADDER.includes(v.lowestClass) && CLASS_LADDER.includes(v.highestClass) && CLASS_LADDER.indexOf(v.highestClass) < CLASS_LADDER.indexOf(v.lowestClass)) problems.push('highestClass must not be below lowestClass');
  const range = classRange(v);
  const offered = splitList(v.classesOffered);
  if (offered.some((c) => !range.includes(c))) problems.push('classesOffered must be inside the class range');
  const sections = parseSections(v.sectionsByClass);
  for (const [className, names] of Object.entries(sections)) {
    if (!range.includes(className)) problems.push('sections: ' + className.slice(0, 20) + ' is not in the class range');
    if (names.length > 8) problems.push('sections: ' + className.slice(0, 20) + ' has more than 8 sections');
    if (names.some((n) => !/^[A-Za-z0-9 ]{1,10}$/.test(n))) problems.push('sections: ' + className.slice(0, 20) + ' has an invalid section name');
  }
  const subjectNames = splitList(v.subjects);
  if (subjectNames.length > 40) problems.push('subjects: at most 40');
  if (subjectNames.some((n) => n.length > 80 || !slugId(n, 30))) problems.push('subjects: a name is not valid');
  if (v.examSystem && !EXAM_SYSTEMS.includes(v.examSystem)) problems.push('examSystem is not a listed option');
  if (v.gradingSystem && !GRADING_SYSTEMS.includes(v.gradingSystem)) problems.push('gradingSystem is not a listed option');
  for (const [key, max] of Object.entries(COUNT_FIELDS)) {
    if (v[key] === undefined || v[key] === '') continue;
    if (!/^[0-9]{1,6}$/.test(v[key]) || Number(v[key]) > max) problems.push(key + ' must be a whole number from 0 to ' + max);
  }
  if (v.campusCount && Number(v.campusCount) < 1) problems.push('campusCount must be at least 1');
  if (v.maxCapacity && v.studentCount && /^[0-9]+$/.test(v.maxCapacity) && /^[0-9]+$/.test(v.studentCount) && Number(v.maxCapacity) < Number(v.studentCount)) problems.push('maxCapacity is below the current student count');
  for (const key of ['openTime', 'closeTime', 'teacherReportTime']) if (v[key] && !TIME_PATTERN.test(v[key])) problems.push(key + ' must be a time like 08:30');
  if (v.openTime && v.closeTime && TIME_PATTERN.test(v.openTime) && TIME_PATTERN.test(v.closeTime) && v.closeTime <= v.openTime) problems.push('closeTime must be after openTime');
  if (v.teacherReportTime && v.closeTime && TIME_PATTERN.test(v.teacherReportTime) && TIME_PATTERN.test(v.closeTime) && v.teacherReportTime >= v.closeTime) problems.push('teacherReportTime must be before closeTime');
  const working = splitList(v.workingDays); const holidays = splitList(v.weeklyHolidays);
  if ([...working, ...holidays].some((d) => !WEEK_DAYS.includes(d))) problems.push('workingDays or weeklyHolidays has an unknown day');
  if (working.some((d) => holidays.includes(d))) problems.push('a day cannot be both a working day and a weekly holiday');
  if (v.lateGraceMinutes && (!/^[0-9]{1,3}$/.test(v.lateGraceMinutes) || Number(v.lateGraceMinutes) > 180)) problems.push('lateGraceMinutes must be 0 to 180');
  if (v.studentAttendanceMethod && !ATTENDANCE_METHODS.includes(v.studentAttendanceMethod)) problems.push('studentAttendanceMethod is not a listed option');
  const teacherMethods = splitList(v.teacherAttendanceMethods);
  if (teacherMethods.some((m) => !ATTENDANCE_METHODS.includes(m))) problems.push('teacherAttendanceMethods has an unknown option');
  const usesGps = v.studentAttendanceMethod === 'GPS' || teacherMethods.includes('GPS');
  if (usesGps && !v.geofenceRadius) problems.push('geofenceRadius is required when GPS attendance is chosen');
  if (v.geofenceRadius && (!/^[0-9]{2,4}$/.test(v.geofenceRadius) || Number(v.geofenceRadius) < 10 || Number(v.geofenceRadius) > 5000)) problems.push('geofenceRadius must be 10 to 5000 metres');
  if (v.currency && !CURRENCIES.includes(v.currency)) problems.push('currency is not a listed option');
  for (const key of MONEY_FIELDS) if (v[key] && !/^[0-9]{1,9}(\.[0-9]{1,2})?$/.test(v[key])) problems.push(key + ' must be an amount with at most 2 decimals');
  if (v.feeDueDay && (!/^[0-9]{1,2}$/.test(v.feeDueDay) || Number(v.feeDueDay) < 1 || Number(v.feeDueDay) > 28)) problems.push('feeDueDay must be 1 to 28');
  if (splitList(v.paymentMethods).some((m) => !PAYMENT_METHODS.includes(m))) problems.push('paymentMethods has an unknown option');
  // Mark 3: website, domain and facilities.
  if (v.websiteTheme && !THEME_KEYS.includes(v.websiteTheme)) problems.push('websiteTheme is not a listed theme');
  for (const key of ['brandPrimary', 'brandSecondary']) if (v[key] && !HEX_COLOUR.test(v[key])) problems.push(key + ' must be a colour like #1A2B3C');
  for (const [key, max] of [['principalMessage', 900], ['mission', 500], ['vision', 500]]) if (v[key] && String(v[key]).length > max) problems.push(key + ' is too long');
  if (v.preferredSubdomain && (!normalizeSubdomain(v.preferredSubdomain) || RESERVED_SUBDOMAINS.includes(v.preferredSubdomain))) problems.push('preferredSubdomain is not allowed (use 3 to 30 lowercase letters, numbers or single dashes)');
  if (v.domainPreference && !DOMAIN_PREFERENCES.includes(v.domainPreference)) problems.push('domainPreference is not a listed option');
  if (v.customDomain && !DOMAIN_NAME.test(v.customDomain)) problems.push('customDomain must look like school.example.com');
  if (v.domainPreference === 'Connect my own domain now' && !v.customDomain) problems.push('customDomain is required when you connect your own domain now');
  for (const [key, hosts] of [['facebookUrl', ['facebook.com', 'fb.com']], ['instagramUrl', ['instagram.com']], ['youtubeUrl', ['youtube.com', 'youtu.be']]]) {
    if (v[key] && (v[key].length > 300 || !socialHost(v[key], hosts))) problems.push(key + ' must be an https link on ' + hosts[0]);
  }
  for (const key of FACILITY_KEYS) if (v[key] && !['yes', 'no'].includes(v[key])) problems.push(key + ' must be yes or no');
  // Mark 4: commercial, login and security, verification.
  if (v.planId && !/^[A-Za-z0-9_-]{1,40}$/.test(v.planId)) problems.push('planId is not valid');
  if (v.trialEnabled && !YES_NO.includes(v.trialEnabled)) problems.push('trialEnabled must be Yes or No');
  if (v.trialDays && !TRIAL_CHOICES.includes(v.trialDays)) problems.push('trialDays must be 30, 60 or 90');
  if (v.billingCycle && !BILLING_CYCLES.includes(v.billingCycle)) problems.push('billingCycle is not a listed option');
  if (v.discountPercent && (!/^[0-9]{1,3}$/.test(v.discountPercent) || Number(v.discountPercent) > 100)) problems.push('discountPercent must be 0 to 100');
  if (v.invitationMethod && !INVITATION_METHODS.includes(v.invitationMethod)) problems.push('invitationMethod is not a listed option');
  if (v.twoFactorPolicy && !TWO_FACTOR_POLICIES.includes(v.twoFactorPolicy)) problems.push('twoFactorPolicy is not a listed option');
  const loginRoles = splitList(v.loginRoles);
  if (loginRoles.some((r) => !LOGIN_ROLES.includes(r))) problems.push('loginRoles has an unknown role');
  if (v.loginRoles !== undefined && v.loginRoles !== '' && !loginRoles.includes('owner')) problems.push('loginRoles must include owner');
  if (v.dataRetention && !RETENTION_OPTIONS.includes(v.dataRetention)) problems.push('dataRetention is not a listed option');
  if (v.verificationStatus && !VERIFICATION_STATUSES.includes(v.verificationStatus)) problems.push('verificationStatus is not a listed option');
  if (v.internalNotes && String(v.internalNotes).length > 500) problems.push('internalNotes is too long');
  return problems;
}
const DRAFT_KEYS = ['name', 'shortName', 'estYear', 'schoolType', 'schoolLevel', 'genderComposition', 'medium', 'motto', 'description', 'board', 'affiliationNo', 'udise',
  'recognitionNo', 'trustName', 'trustRegNo', 'country', 'state', 'district', 'block', 'town', 'street', 'pin', 'schoolPhone', 'schoolEmail', 'mapLocation',
  'ownerName', 'ownerDesignation', 'ownerEmail', 'ownerMobile', 'ownerWhatsapp', 'ownerAddress', 'principalName', 'principalEmail', 'principalMobile',
  'adminName', 'adminEmail', 'adminPhone',
  'sessionLabel', 'sessionStartMonth', 'sessionEndMonth', 'lowestClass', 'highestClass', 'classesOffered', 'sectionsByClass', 'subjects', 'examSystem', 'gradingSystem',
  'studentCount', 'maxCapacity', 'teacherCount', 'nonTeachingCount', 'adminStaffCount', 'classroomCount', 'campusCount',
  'openTime', 'closeTime', 'workingDays', 'weeklyHolidays', 'teacherReportTime', 'lateGraceMinutes', 'studentAttendanceMethod', 'teacherAttendanceMethods', 'geofenceRadius',
  'currency', 'admissionFee', 'tuitionFee', 'annualFee', 'examFee', 'feeDueDay', 'latePolicy', 'paymentMethods',
  'websiteTheme', 'brandPrimary', 'brandSecondary', 'principalMessage', 'mission', 'vision',
  'preferredSubdomain', 'customDomain', 'domainPreference', 'facebookUrl', 'instagramUrl', 'youtubeUrl',
  'facilityTransport', 'facilityHostel', 'facilityLibrary', 'facilityLab', 'facilityComputerLab', 'facilityCanteen', 'facilitySports',
  'planId', 'trialEnabled', 'trialDays', 'billingCycle', 'discountPercent', 'invitationMethod', 'twoFactorPolicy', 'loginRoles', 'dataRetention', 'verificationStatus', 'internalNotes'];
function cleanDraftValues(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new HttpsError('invalid-argument', 'Draft values are not valid.');
  const out = {};
  for (const [key, value] of Object.entries(values)) {
    if (!DRAFT_KEYS.includes(key)) throw new HttpsError('invalid-argument', 'Unknown field ' + String(key).slice(0, 30) + '.');
    if (typeof value !== 'string' || value.length > 1000) throw new HttpsError('invalid-argument', 'Field ' + key + ' is not valid.');
    if (value.trim()) out[key] = value.trim();
  }
  return out;
}
// What the school app needs, in its own shapes: one academic year, the classes, their sections, the subjects and the class-subject links.
// Class order follows the ladder; every offered class gets the subjects (the owner can change that later); a class with no sections gets A.
function buildAcademicPlan(v) {
  const session = /^(20[0-9]{2})-([0-9]{2})$/.exec(v.sessionLabel || '');
  const startYear = Number(session[1]);
  const startMonth = Number(v.sessionStartMonth || '4');
  const endMonth = Number(v.sessionEndMonth || '3');
  const endYear = endMonth >= startMonth ? startYear : startYear + 1;
  const pad = (n) => String(n).padStart(2, '0');
  const lastDay = new Date(Date.UTC(endYear, endMonth, 0)).getUTCDate();
  const yearId = slugId(v.sessionLabel, 20);
  const range = classRange(v);
  const offered = splitList(v.classesOffered).length ? range.filter((c) => splitList(v.classesOffered).includes(c)) : range;
  const sections = parseSections(v.sectionsByClass);
  const classes = offered.map((name) => ({ id: slugId(name, 20), data: { name, order: CLASS_LADDER.indexOf(name) + 1 } }));
  const sectionDocs = [];
  for (const klass of classes) {
    const names = sections[klass.data.name]?.length ? sections[klass.data.name] : ['A'];
    for (const name of names) { const suffix = slugId(name, 10); if (suffix) sectionDocs.push({ id: klass.id + '-' + suffix, data: { classId: klass.id, name } }); }
  }
  const subjects = []; const seen = new Set();
  for (const name of splitList(v.subjects)) {
    const id = slugId(name, 30);
    if (id && !seen.has(id)) { seen.add(id); subjects.push({ id, data: { name, code: name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() } }); }
  }
  const mappings = [];
  for (const klass of classes) for (const subject of subjects) mappings.push({ id: klass.id + '_' + subject.id, data: { classId: klass.id, subjectId: subject.id } });
  return {
    year: { id: yearId, data: { label: v.sessionLabel, startDate: startYear + '-' + pad(startMonth) + '-01', endDate: endYear + '-' + pad(endMonth) + '-' + pad(lastDay), status: 'active' } },
    classes, sections: sectionDocs, subjects, mappings,
  };
}
// --- registration rules end ---

// --- institution rules begin (Tuition & Coaching registration: pure code, no database access) ---
// Free tuition and coaching accounts live in their own collections (institutions, memberships), apart from schools. The plan,
// role and limits are chosen here from an allowlist; nothing about them is ever taken from the browser.
const INSTITUTION_TYPES = ['tuition', 'coaching'];
const ENTITLEMENT_VERSION = 1;
const FREE_PLANS = {
  tuition: { planId: 'tuition_free', featureCount: 20, limits: { activeStudents: 25, owners: 1, extraTeachers: 0, batches: 10, storageBytes: 10 * 1024 * 1024 } },
  coaching: { planId: 'coaching_free', featureCount: 30, limits: { activeStudents: 150, owners: 1, extraTeachers: 5, batches: 20, storageBytes: 50 * 1024 * 1024 } },
};
const TEACHING_MODES = ['offline', 'online', 'hybrid'];
const INSTITUTION_EXCLUDED = ['student and parent portals', 'online exams', 'online payment gateway', 'QR, selfie, biometric or GPS attendance', 'study material uploads', 'payroll', 'custom website or domain', 'AI features', 'automated SMS and WhatsApp'];
function institutionEntitlements(type, override) {
  const plan = FREE_PLANS[type];
  if (!plan) throw new HttpsError('invalid-argument', 'Choose Tuition or Coaching.');
  const ov = override || {};
  return { planId: plan.planId, version: ov.version || ENTITLEMENT_VERSION, features: ov.features || {}, featureIds: Array.from({ length: plan.featureCount }, (_, i) => i + 1), limits: { ...plan.limits, ...(ov.limits || {}) },
    manualFeesAndAttendance: true, brandingRequired: true, subscriptionInr: 0, trialExpiry: false, excluded: INSTITUTION_EXCLUDED };
}
function tenantIdFor(uid) { return 'ins-' + nodeCrypto.createHash('sha256').update('institution:' + String(uid)).digest('hex').slice(0, 20); }
const TENANT_ID = /^ins-[0-9a-f]{20}$/;
const listOf = (value, max, each) => (Array.isArray(value) ? value : String(value ?? '').split(','))
  .map((x) => String(x).trim().slice(0, each)).filter(Boolean).filter((x, i, all) => all.indexOf(x) === i).slice(0, max);
const INST_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const INST_PHONE = /^\+?[0-9][0-9 -]{6,17}$/;
// Checks a tuition or coaching form. Returns { ok, errors: {field: message}, clean }. The email always comes from the signed-in account.
// One stored form for a mobile number: spaces and dashes removed, and a plain 10-digit Indian number gets +91. A number that cannot be
// read this way is kept as typed, so an older profile is never refused for it.
function intlMobile(raw) {
  const d = String(raw || '').replace(/[\s-]/g, '');
  if (/^\+[1-9][0-9]{6,14}$/.test(d)) return d;
  if (/^[6-9][0-9]{9}$/.test(d)) return '+91' + d;
  if (/^0[6-9][0-9]{9}$/.test(d)) return '+91' + d.slice(1);
  if (/^91[6-9][0-9]{9}$/.test(d)) return '+' + d;
  return String(raw || '').trim().slice(0, 20);
}
function checkInstitution(type, values, nowYear = new Date().getUTCFullYear()) {
  const v = values || {};
  const errors = {};
  const clean = {};
  const req = (key, label, min, max) => { const t = typeof v[key] === 'string' ? v[key].trim().replace(/\s+/g, ' ') : ''; if (t.length < min) errors[key] = label + ' is required.'; else if (t.length > max) errors[key] = label + ' is too long.'; clean[key] = t.slice(0, max); };
  const opt = (key, max) => { clean[key] = typeof v[key] === 'string' ? v[key].trim().replace(/\s+/g, ' ').slice(0, max) : ''; };
  const email = typeof v.email === 'string' ? v.email.trim().toLowerCase() : '';
  if (!INST_EMAIL.test(email) || email.length > 120) errors.email = 'Enter a valid email address.'; clean.email = email.slice(0, 120);
  const mobile = typeof v.mobile === 'string' ? v.mobile.trim() : '';
  if (!INST_PHONE.test(mobile)) errors.mobile = 'Enter a mobile number with country code, for example +91 98300 12345.'; clean.mobile = mobile.slice(0, 20);
  // Tuition accounts register with a short form: classes, subjects, locality and teaching mode are set up later from the dashboard checklist,
  // so they are optional here (still checked when given). The tuition mobile is kept in one international form, for example +919830012345.
  const tuitionType = type === 'tuition';
  if (tuitionType && !errors.mobile) clean.mobile = intlMobile(mobile);
  const classes = listOf(v.classes, 20, 40); const subjects = listOf(v.subjects, 60, 40);
  if (!classes.length && !tuitionType) errors.classes = 'Choose at least one class.'; clean.classes = classes;
  if (!subjects.length && !tuitionType) errors.subjects = 'Choose at least one subject.'; clean.subjects = subjects;
  // Academic setup, set once in Settings and reused by the student form: default subjects for each class (kept even if a class is switched off, so
  // nothing is lost), archived subjects, reusable curriculum templates and the admission preferences.
  const csIn = v.classSubjects && typeof v.classSubjects === 'object' && !Array.isArray(v.classSubjects) ? v.classSubjects : {};
  const classSubjects = {};
  for (const c of Object.keys(csIn).slice(0, 40)) { if (!c || c.length > 40 || c === '__proto__' || /^__.*__$/.test(c) || c.includes('/')) continue; const l = listOf(csIn[c], 25, 40); if (l.length) classSubjects[c] = l; }
  clean.classSubjects = classSubjects;
  clean.archivedSubjects = listOf(v.archivedSubjects, 60, 40);
  // Monthly fee for each class, in paise (whole numbers only, up to Rs 10,00,000). New students in a class start with it; existing students are not changed.
  const cfIn = v.classFees && typeof v.classFees === 'object' && !Array.isArray(v.classFees) ? v.classFees : {};
  const classFees = {};
  for (const c of Object.keys(cfIn).slice(0, 40)) { if (!c || c.length > 40 || c === '__proto__' || /^__.*__$/.test(c) || c.includes('/')) continue; const n = cfIn[c]; if (Number.isInteger(n) && n > 0 && n <= 100000000) classFees[c] = n; }
  clean.classFees = classFees;
  { const g = Number(v.feeGraceDays); clean.feeGraceDays = Number.isInteger(g) && g >= 0 && g <= 15 ? g : 0; const dd = Number(v.defaultDueDay); clean.defaultDueDay = Number.isInteger(dd) && dd >= 1 && dd <= 28 ? dd : 10; }
  const templates = []; const tplIds = new Set();
  for (const t of (Array.isArray(v.templates) ? v.templates.slice(0, 20) : [])) {
    if (!t || typeof t !== 'object') continue;
    const id = typeof t.id === 'string' && /^TP-[A-Za-z0-9]{4,16}$/.test(t.id) ? t.id : ''; const name = typeof t.name === 'string' ? t.name.trim().replace(/\s+/g, ' ').slice(0, 50) : '';
    if (!id || !name || tplIds.has(id)) continue; tplIds.add(id);
    templates.push({ id, name, description: typeof t.description === 'string' ? t.description.trim().replace(/\s+/g, ' ').slice(0, 120) : '', subjects: listOf(t.subjects, 40, 40), classes: listOf(t.classes, 20, 40) });
  }
  clean.templates = templates;
  const prefIn = v.admissionPrefs && typeof v.admissionPrefs === 'object' && !Array.isArray(v.admissionPrefs) ? v.admissionPrefs : {};
  clean.admissionPrefs = Object.fromEntries(['autoAssign', 'allowCustomise', 'showAssigned', 'warnUnconfigured', 'autoDate', 'autoTime'].map((k) => [k, typeof prefIn[k] === 'boolean' ? prefIn[k] : true]));
  if (!TEACHING_MODES.includes(v.teachingMode) && !(tuitionType && (v.teachingMode === '' || v.teachingMode == null))) errors.teachingMode = 'Choose offline, online or hybrid.'; clean.teachingMode = TEACHING_MODES.includes(v.teachingMode) ? v.teachingMode : '';
  if (v.termsAccepted !== true) errors.termsAccepted = 'Accept the terms and privacy policy to continue.'; clean.termsAccepted = v.termsAccepted === true;
  if (type === 'tuition') {
    req('fullName', 'Full name', 2, 80); opt('tuitionName', 80); opt('locality', 120);
    if (clean.locality && clean.locality.length < 3) errors.locality = 'Address or locality is too short.';
    if (!clean.tuitionName) clean.tuitionName = clean.fullName;
    clean.displayName = clean.tuitionName;
  } else if (type === 'coaching') {
    req('centreName', 'Coaching centre name', 2, 100); req('ownerName', 'Owner name', 2, 80); req('address', 'Complete business address', 10, 240);
    const pin = typeof v.pin === 'string' ? v.pin.trim() : '';
    if (!/^[1-9][0-9]{5}$/.test(pin)) errors.pin = 'Enter a six-digit PIN code.'; clean.pin = pin;
    const year = v.establishmentYear === '' || v.establishmentYear == null ? null : Number(v.establishmentYear);
    if (year !== null && (!Number.isInteger(year) || year < 1900 || year > nowYear)) errors.establishmentYear = 'Enter a year from 1900 to ' + nowYear + '.'; clean.establishmentYear = year !== null && Number.isInteger(year) ? year : null;
    for (const [key, label, max] of [['teacherEstimate', 'Number of teachers', 5000], ['studentEstimate', 'Number of students', 100000]]) {
      const n = v[key] === '' || v[key] == null ? null : Number(v[key]);
      if (n !== null && (!Number.isInteger(n) || n < 0 || n > max)) errors[key] = label + ' must be a whole number from 0 to ' + max + '.';
      clean[key] = n !== null && Number.isInteger(n) ? n : null;
    }
    clean.displayName = clean.centreName;
  } else {
    errors.type = 'Choose Tuition or Coaching.';
  }
  return { ok: Object.keys(errors).length === 0, errors, clean };
}
// The records written for a new institution. role, plan, status and limits come from here, never from the request.
function buildInstitutionRecords(type, clean, { uid, tenantId, terms, privacy, now, override }) {
  const ent = institutionEntitlements(type, override);
  const profile = { ...clean }; delete profile.termsAccepted;
  return {
    institution: { type, planId: ent.planId, status: 'active', ownerUid: uid, ownerEmail: clean.email, name: clean.displayName, timezone: 'Asia/Kolkata', entitlementVersion: ent.version, features: ent.features,
      profile, limits: ent.limits, usage: { activeStudents: 0, batches: 0, extraTeachers: 0, storageBytes: 0 }, consent: { terms, privacy, acceptedAt: now },
      createdAt: now, verifiedAt: now },
    membership: { uid, tenantId, role: 'owner', status: 'active', type, assignedBatchIds: [], createdAt: now },
    entitlements: { ...ent, setAt: now },
  };
}
// --- institution rules end ---

// --- tuition rules begin (Tuition & Coaching shared engine: pure code, no database access) ---
// Money is always whole paise. Dates are YYYY-MM-DD text in Indian time. A fee cycle is YYYY-MM.
const MAX_FEE_PAISE = 100000000;
function rupeesToPaise(value) {
  const t = String(value ?? '').trim().replace(/,/g, '');
  if (!/^[0-9]{1,9}(\.[0-9]{1,2})?$/.test(t)) return null;
  const paise = Math.round(Number(t) * 100);
  return paise >= 0 && paise <= MAX_FEE_PAISE ? paise : null;
}
const ISO_DATE = /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;
function validDate(s) { if (!ISO_DATE.test(String(s))) return false; const d = new Date(s + 'T00:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; }
const validTime = (s) => /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(String(s));
function todayIST(nowMs = Date.now()) { return new Date(nowMs + 330 * 60000).toISOString().slice(0, 10); }
const cycleOf = (dateStr) => String(dateStr).slice(0, 7);
function daysInMonth(cycle) { const [y, m] = cycle.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
// The due day is clamped to the last day of shorter months (due day 31 in February is the 28th or 29th).
function dueDateFor(cycle, dueDay) { return cycle + '-' + String(Math.min(Math.max(1, dueDay), daysInMonth(cycle))).padStart(2, '0'); }
const chargeIdFor = (studentId, cycle) => studentId + '_' + cycle;
// paid, unpaid (not due yet or due today) or overdue (due date passed with a balance). Future cycles are never overdue.
function addDays(dateStr, n) { const d = new Date(dateStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
const daysBetween = (later, earlier) => Math.round((new Date(later + 'T00:00:00Z') - new Date(earlier + 'T00:00:00Z')) / 86400000);
// paid, waived (everything forgiven, nothing paid), unpaid (not due yet, or inside the grace days) or overdue (grace days over, balance left).
function chargeStatus(charge, today, graceDays = 0) {
  const balance = (charge.amountPaise || 0) - (charge.paidPaise || 0);
  if (balance <= 0) return (charge.waivedPaise || 0) > 0 && !(charge.paidPaise > 0) ? 'waived' : 'paid';
  return addDays(charge.dueDate, Math.max(0, graceDays | 0)) < today ? 'overdue' : 'unpaid';
}
const WORST = { overdue: 3, unpaid: 2, paid: 1, waived: 1 };
const worstStatus = (statuses) => statuses.reduce((a, b) => (WORST[b] > WORST[a] ? b : a), 'paid');
// Spreads a payment over charges. With a target charge it goes only there; otherwise oldest due date first. Overpayment is refused.
function allocatePayment(charges, amountPaise, targetId = '', allowAdvance = false) {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) return { error: 'Enter an amount above zero.' };
  const open = charges.filter((c) => (c.amountPaise - c.paidPaise) > 0).sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.id < b.id ? -1 : 1));
  const list = targetId ? open.filter((c) => c.id === targetId) : open;
  if (targetId && !list.length) return { error: 'That charge is already paid or does not exist.' };
  let left = amountPaise; const allocations = [];
  for (const c of list) { if (left <= 0) break; const take = Math.min(left, c.amountPaise - c.paidPaise); allocations.push({ chargeId: c.id, amountPaise: take }); left -= take; }
  if (left > 0 && !allowAdvance) return { error: 'That is more than the balance due. The most you can record is ' + (amountPaise - left) / 100 + ' rupees.' };
  return { allocations, advancePaise: left > 0 ? left : 0 };
}
// Fee plan: a student's monthly fee and due day can change from a chosen month. Older months keep the plan that applied then.
function nextCycle(cycle) { const [y, m] = cycle.split('-').map(Number); return m === 12 ? (y + 1) + '-01' : y + '-' + String(m + 1).padStart(2, '0'); }
function planFor(plan, cycle, fallback) { const list = (Array.isArray(plan) ? plan : []).filter((p) => p.from <= cycle).sort((a, b) => (a.from < b.from ? -1 : 1)); return list.length ? list[list.length - 1] : fallback; }
function updatePlan(plan, entry) { return [...(Array.isArray(plan) ? plan : []).filter((p) => p.from < entry.from), entry]; }
const receiptNoFor = (n) => 'R-' + String(n).padStart(6, '0');
const STUDENT_STATUSES = ['active', 'inactive', 'archived'];
const PAY_METHODS = ['cash', 'upi', 'bank', 'cheque', 'other'];
const METHOD_LABEL = { cash: 'Cash', upi: 'UPI', bank: 'Bank transfer', cheque: 'Cheque', debit_card: 'Debit card', credit_card: 'Credit card', other: 'Other', advance: 'Advance credit' };
const ATT_STATUSES = ['present', 'absent', 'late', 'excused'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
function cleanText(v, key, label, min, max, errors, out) {
  const t = typeof v[key] === 'string' ? v[key].trim().replace(/\s+/g, ' ') : '';
  if (t.length < min) errors[key] = label + (min ? ' is required.' : ' is invalid.'); else if (t.length > max) errors[key] = label + ' is too long.';
  out[key] = t.slice(0, max);
}
// A student or batch may have many subjects. Accepts a list, or the older single text, and returns up to 25 clean names.
function subjectList(v) {
  const raw = Array.isArray(v.subjects) ? v.subjects : String(v.subject || '').split(',');
  return raw.map((x) => String(x ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)).filter((x, i, a) => x && a.indexOf(x) === i).slice(0, 25);
}
function checkStudent(v, today = todayIST()) {
  const errors = {}; const c = {};
  cleanText(v, 'name', 'Student name', 2, 80, errors, c); cleanText(v, 'className', 'Class', 1, 40, errors, c); cleanText(v, 'schoolName', 'School name', 0, 100, errors, c);
  cleanText(v, 'guardianName', 'Guardian name', 2, 80, errors, c); c.subjects = subjectList(v); c.subject = c.subjects.join(', ').slice(0, 300); cleanText(v, 'address', 'Address', 0, 200, errors, c); cleanText(v, 'notes', 'Notes', 0, 300, errors, c);
  for (const [key, label, req] of [['guardianMobile', 'Guardian mobile', true], ['studentMobile', 'Student mobile', false]]) {
    const t = typeof v[key] === 'string' ? v[key].trim() : '';
    if ((req || t) && !/^\+?[0-9][0-9 -]{6,17}$/.test(t)) errors[key] = label + ' must be a valid number.'; c[key] = t.slice(0, 20);
  }
  c.batchId = typeof v.batchId === 'string' ? v.batchId.trim().slice(0, 40) : '';
  if (!validDate(v.joiningDate)) errors.joiningDate = 'Enter the joining date.'; c.joiningDate = String(v.joiningDate || '');
  c.joiningTime = v.joiningTime === '' || v.joiningTime == null ? '' : String(v.joiningTime);
  if (c.joiningTime && !validTime(c.joiningTime)) errors.joiningTime = 'Enter the time as HH:MM.';
  // The month the monthly fee starts from. A student who joins on the 20th can start next month, so the days already gone are not charged.
  { const joinCycle = validDate(v.joiningDate) ? String(v.joiningDate).slice(0, 7) : ''; const raw = typeof v.feeStartMonth === 'string' ? v.feeStartMonth.trim() : ''; c.feeStartCycle = joinCycle;
    if (raw) {
      if (!/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(raw)) errors.feeStartMonth = 'Choose the month the fee starts from.';
      else if (joinCycle && raw < joinCycle) errors.feeStartMonth = 'The fee cannot start before the joining month.';
      else if (joinCycle && (Number(raw.slice(0, 4)) - Number(joinCycle.slice(0, 4))) * 12 + Number(raw.slice(5)) - Number(joinCycle.slice(5)) > 24) errors.feeStartMonth = 'Choose a month within two years of joining.';
      else c.feeStartCycle = raw;
    } }
  for (const [key, label] of [['monthlyFee', 'Monthly fee'], ['monthlyDiscount', 'Monthly discount'], ['admissionFee', 'Admission fee'], ['openingBalance', 'Opening balance']]) {
    const raw = v[key] === '' || v[key] == null ? '0' : v[key]; const p = rupeesToPaise(raw);
    if (p === null) errors[key] = label + ' must be an amount in rupees.'; c[key + 'Paise'] = p === null ? 0 : p;
  }
  if (!errors.monthlyDiscount && !errors.monthlyFee && c.monthlyDiscountPaise > c.monthlyFeePaise) errors.monthlyDiscount = 'The discount cannot be more than the monthly fee.';
  const dd = Number(v.dueDay); if (!Number.isInteger(dd) || dd < 1 || dd > 31) errors.dueDay = 'Due day must be from 1 to 31.'; c.dueDay = Number.isInteger(dd) ? dd : 1;
  c.status = v.status === 'inactive' ? 'inactive' : 'active';
  c.gender = ['male', 'female', 'other'].includes(v.gender) ? v.gender : '';
  return { ok: Object.keys(errors).length === 0, errors, clean: c };
}
function checkBatch(v) {
  const errors = {}; const c = {};
  cleanText(v, 'name', 'Batch name', 2, 60, errors, c); cleanText(v, 'className', 'Class', 1, 40, errors, c);
  c.subjects = subjectList(v); c.subject = c.subjects.join(', ').slice(0, 300); if (!c.subjects.length) errors.subjects = 'Choose at least one subject.';
  const days = (Array.isArray(v.days) ? v.days : []).filter((d, i, a) => WEEKDAYS.includes(d) && a.indexOf(d) === i);
  if (!days.length) errors.days = 'Choose at least one day.'; c.days = days;
  c.startTime = String(v.startTime || ''); c.endTime = String(v.endTime || '');
  if (!validTime(c.startTime)) errors.startTime = 'Enter the start time.'; if (!validTime(c.endTime)) errors.endTime = 'Enter the end time.';
  if (!errors.startTime && !errors.endTime && c.endTime <= c.startTime) errors.endTime = 'The end time must be after the start time.';
  const capRaw = v.capacity === '' || v.capacity == null ? 0 : Number(v.capacity); if (!Number.isInteger(capRaw) || capRaw < 0 || capRaw > 500) errors.capacity = 'Enter the number of seats as a whole number up to 500, or leave it empty.'; c.capacity = Number.isInteger(capRaw) && capRaw >= 0 && capRaw <= 500 ? capRaw : 0;
  const feeRaw = v.fee === '' || v.fee == null ? '0' : v.fee; const fp = rupeesToPaise(feeRaw); if (fp === null) errors.fee = 'Fee must be an amount in rupees.'; c.feePaise = fp === null ? 0 : fp;
  return { ok: Object.keys(errors).length === 0, errors, clean: c };
}
function checkPayment(v, today = todayIST()) {
  const errors = {}; const amountPaise = rupeesToPaise(v.amount);
  if (amountPaise === null || amountPaise <= 0) errors.amount = 'Enter an amount above zero.';
  if (!PAY_METHODS.includes(v.method)) errors.method = 'Choose cash, UPI, bank transfer, cheque or other.';
  if (!validDate(v.paidOn)) errors.paidOn = 'Enter the payment date.'; else if (v.paidOn > today) errors.paidOn = 'The payment date cannot be in the future.';
  const note = typeof v.note === 'string' ? v.note.trim().slice(0, 100) : '';
  const key = typeof v.idempotencyKey === 'string' ? v.idempotencyKey.trim() : '';
  if (!/^[A-Za-z0-9-]{8,64}$/.test(key)) errors.idempotencyKey = 'Missing request key. Reload and try again.';
  const reference = typeof v.reference === 'string' ? v.reference.trim().replace(/\s+/g, ' ').slice(0, 40) : '';
  return { ok: Object.keys(errors).length === 0, errors, clean: { amountPaise, method: v.method, paidOn: v.paidOn, note, reference, idempotencyKey: key } };
}
// ---- Tuition payment methods (Batch P1) ----
// Seven ways to pay, each with its own details. Cash and a confirmed UPI, bank or card payment reduce the dues at once and get a receipt.
// A UPI or bank payment without its UTR, and every cheque, is kept as pending: it gets an acknowledgement only and reduces nothing until
// the owner verifies it or the cheque clears. A card's full number, CVV, PIN or OTP is never asked for and never stored.
const TUITION_METHODS = ['cash', 'upi', 'bank', 'cheque', 'debit_card', 'credit_card', 'other'];
const UPI_APPS = ['gpay', 'phonepe', 'paytm', 'bhim', 'amazonpay', 'bank_app', 'other'];
const BANK_MODES = ['neft', 'imps', 'rtgs', 'other'];
const CARD_NETWORKS = ['visa', 'mastercard', 'rupay', 'amex', 'other'];
const PAY_DEAD = ['reversed', 'failed', 'bounced', 'cancelled'];
function checkTuitionPayment(v, today = todayIST()) {
  // Older screens (the coaching Fees & Finance page) send no details: they keep the old rules exactly and post at once.
  if (!v.details || typeof v.details !== 'object') { const old = checkPayment(v, today); return { ...old, clean: { ...old.clean, details: {}, pending: '', refKey: '' } }; }
  const method = String(v.method || '');
  const base = checkPayment({ ...v, method: TUITION_METHODS.includes(method) ? 'cash' : '' }, today);
  const errors = { ...base.errors }; if (!TUITION_METHODS.includes(method)) errors.method = 'Choose how the money was paid.';
  const d = (v.details && typeof v.details === 'object') ? v.details : {};
  const t = (k, max) => (typeof d[k] === 'string' ? d[k].trim().replace(/\s+/g, ' ').slice(0, max) : '');
  const pick = (k, list) => (list.includes(d[k]) ? d[k] : '');
  // A full card number must never be stored, even by mistake in a note or a reference.
  const each = [base.clean.note, ...Object.entries(d).filter(([k]) => k !== 'account').map(([, x]) => String(x == null ? '' : x))]; const all = each.join(' | ');
  if (each.some((x) => /\d(?:[ -]?\d){12,}/.test(x)) && /card/.test(method)) errors.cardLast4 = 'Never type the full card number. Only the last 4 digits are allowed.';
  if (/\b(cvv|cvc|pin|otp)\b/i.test(all) && /card/.test(method)) errors.cardLast4 = 'Never write a card CVV, PIN or OTP here.';
  const out = {}; let pending = ''; let refKey = '';
  const wantPending = d.status === 'pending';
  if (method === 'cash') { out.receivedBy = t('receivedBy', 60); }
  else if (method === 'upi') {
    out.app = pick('app', UPI_APPS); out.utr = t('utr', 30).toUpperCase().replace(/\s/g, ''); out.payerName = t('payerName', 60); out.payerUpi = t('payerUpi', 60).toLowerCase(); out.account = t('account', 60);
    if (out.utr && !/^[A-Z0-9]{10,25}$/.test(out.utr)) errors.utr = 'The UTR / RRN is 12 digits for most UPI apps. Check it and try again.';
    if (out.payerUpi && !/^[a-z0-9._-]{2,256}@[a-z][a-z0-9.-]{1,64}$/.test(out.payerUpi)) errors.payerUpi = 'Enter a UPI ID like name@okbank, or leave it empty.';
    if (!wantPending && !out.utr) errors.utr = 'Enter the UTR / RRN to confirm this UPI payment, or save it as "Pending verification".';
    if (wantPending || !out.utr) pending = 'verification'; if (out.utr) refKey = 'utr:' + out.utr;
  } else if (method === 'bank') {
    out.mode = pick('mode', BANK_MODES) || 'neft'; out.utr = t('utr', 30).toUpperCase().replace(/\s/g, ''); out.senderName = t('senderName', 60); out.senderBank = t('senderBank', 60); out.account = t('account', 60);
    if (out.utr && !/^[A-Z0-9]{8,25}$/.test(out.utr)) errors.utr = 'Enter the UTR / transaction reference from the bank (letters and numbers).';
    if (!wantPending && !out.utr) errors.utr = 'Enter the UTR / reference to confirm this transfer, or save it as "Pending verification".';
    if (wantPending || !out.utr) pending = 'verification'; if (out.utr) refKey = 'utr:' + out.utr;
  } else if (method === 'cheque') {
    out.chequeNo = t('chequeNo', 10).replace(/\s/g, ''); out.chequeDate = t('chequeDate', 10); out.bankName = t('bankName', 60); out.holder = t('holder', 60); out.branch = t('branch', 60); out.account = t('account', 60);
    if (!/^[0-9]{6}$/.test(out.chequeNo)) errors.chequeNo = 'A cheque number has 6 digits.';
    if (!validDate(out.chequeDate)) errors.chequeDate = 'Enter the date written on the cheque.';
    else if (out.chequeDate < addDays(today, -90)) errors.chequeDate = 'This cheque is more than 3 months old and banks will not accept it.';
    else if (out.chequeDate > addDays(today, 180)) errors.chequeDate = 'The cheque date is too far ahead.';
    if (out.bankName.length < 2) errors.bankName = 'Enter the bank the cheque is drawn on.';
    out.chequeStatus = d.chequeStatus === 'deposited' ? 'deposited' : 'received'; pending = 'clearance';
    if (out.chequeNo) refKey = 'chq:' + out.chequeNo + ':' + out.bankName.toLowerCase().replace(/[^a-z0-9]/g, '');
  } else if (method === 'debit_card' || method === 'credit_card') {
    out.network = pick('network', CARD_NETWORKS); out.last4 = t('last4', 4); out.posRef = t('posRef', 30).toUpperCase(); out.terminal = t('terminal', 40); out.account = t('account', 60);
    if (!out.network) errors.network = 'Choose the card network.';
    if (out.last4 && !/^[0-9]{4}$/.test(out.last4)) errors.cardLast4 = 'Enter exactly the last 4 digits, or leave it empty.';
    if (out.posRef && !/^[A-Z0-9-]{4,30}$/.test(out.posRef)) errors.posRef = 'Enter the approval code or POS reference from the slip.';
    if (wantPending) pending = 'verification'; if (out.posRef) refKey = 'pos:' + out.posRef;
  } else if (method === 'other') {
    out.description = t('description', 60); out.reference = t('reference', 40);
    if (out.description.length < 3) errors.description = 'Say how it was paid (at least 3 characters).';
    if (wantPending) pending = 'verification';
  }
  out.proofNote = t('proofNote', 100);
  const reference = out.utr || out.chequeNo || out.posRef || out.reference || base.clean.reference;
  return { ok: Object.keys(errors).length === 0, errors, clean: { ...base.clean, method, reference, details: out, pending, refKey } };
}
// One short line for receipts and tables: "UPI · Google Pay · UTR 412345678901", "Cheque 123456 · SBI", "Visa debit card ****1234".
const UPI_APP_LABEL = { gpay: 'Google Pay', phonepe: 'PhonePe', paytm: 'Paytm', bhim: 'BHIM', amazonpay: 'Amazon Pay', bank_app: 'Bank app', other: '' };
const NET_LABEL = { visa: 'Visa', mastercard: 'Mastercard', rupay: 'RuPay', amex: 'Amex', other: '' };
function payDetailLine(method, d) {
  d = d || {};
  if (method === 'upi') return ['UPI', UPI_APP_LABEL[d.app] || '', d.utr ? 'UTR ' + d.utr : ''].filter(Boolean).join(' · ');
  if (method === 'bank') return [(d.mode && d.mode !== 'other' ? d.mode.toUpperCase() : 'Bank transfer'), d.senderBank || '', d.utr ? 'UTR ' + d.utr : ''].filter(Boolean).join(' · ');
  if (method === 'cheque') return ['Cheque ' + (d.chequeNo || ''), d.bankName || '', d.chequeDate ? 'dated ' + d.chequeDate.split('-').reverse().join('-') : ''].filter(Boolean).join(' · ');
  if (method === 'debit_card' || method === 'credit_card') return [[NET_LABEL[d.network] || '', method === 'debit_card' ? 'debit card' : 'credit card'].filter(Boolean).join(' ') + (d.last4 ? ' ****' + d.last4 : ''), d.posRef ? 'Ref ' + d.posRef : ''].filter(Boolean).join(' · ');
  if (method === 'other') return [d.description || 'Other', d.reference || ''].filter(Boolean).join(' · ');
  return METHOD_LABEL[method] || 'Cash';
}
// ---- Royal Executive receipts (Batch R1) ----
// Receipt numbers: R-000001 as before, or PREFIX-YYYY-000001 once the owner sets a prefix. The same counter is used, inside the payment
// transaction, so two payments at the same moment never share a number and a number is never reused, even after a reversal.
const RECEIPT_NO = /^(R-[0-9]{6,}|[A-Z0-9]{1,6}-[0-9]{4}-[0-9]{6,})$/;
const RECEIPT_SIZES = ['a4', 'a5', 'a6', 't80', 't58', 'digital'];
function receiptNoWith(prefix, n, today) { return prefix ? prefix + '-' + today.slice(0, 4) + '-' + String(n).padStart(6, '0') : receiptNoFor(n); }
function checkReceiptSettings(v) {
  const errors = {}; const t = (k, max) => (typeof v[k] === 'string' ? v[k].trim().replace(/\s+/g, ' ').slice(0, max) : '');
  const prefix = t('prefix', 6).toUpperCase(); if (prefix && !/^[A-Z0-9]{1,6}$/.test(prefix)) errors.prefix = 'Use 1 to 6 letters or numbers, for example AZT.';
  if (prefix === 'R' || prefix === 'ACK' || prefix === 'SR') errors.prefix = 'This prefix is reserved. Choose another, for example AZT.';
  const email = t('email', 100); if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Enter a valid email or leave it empty.';
  const website = t('website', 100); if (website && !/^(https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(website)) errors.website = 'Enter a website like www.example.com, or leave it empty.';
  const phone = t('phone', 40); if (phone && !/^[0-9+()\s/-]{6,40}$/.test(phone)) errors.phone = 'Enter a phone number, or leave it empty.';
  const clean = { displayName: t('displayName', 100), tagline: t('tagline', 100), address: t('address', 200), phone, email, website, prefix,
    defaultSize: RECEIPT_SIZES.includes(v.defaultSize) ? v.defaultSize : 'a5', signName: t('signName', 60), signTitle: t('signTitle', 60), thanks: t('thanks', 150),
    verify: v.verify !== false, guardianMobile: ['show', 'mask', 'hide'].includes(v.guardianMobile) ? v.guardianMobile : 'mask', showStudentId: v.showStudentId !== false, showBatch: v.showBatch !== false, showGuardian: v.showGuardian !== false };
  return { ok: Object.keys(errors).length === 0, errors, clean };
}
// Indian currency in words: 125050 paise -> "One Thousand Two Hundred Fifty Rupees and Fifty Paise Only".
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function words99(n) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''); }
function words999(n) { return [n >= 100 ? ONES[Math.floor(n / 100)] + ' Hundred' : '', n % 100 ? words99(n % 100) : ''].filter(Boolean).join(' '); }
function indianWords(n) {
  if (n === 0) return 'Zero'; const out = []; const crore = Math.floor(n / 1e7); n %= 1e7; const lakh = Math.floor(n / 1e5); n %= 1e5; const th = Math.floor(n / 1000); n %= 1000;
  if (crore) out.push(indianWords(crore) + ' Crore'); if (lakh) out.push(words99(lakh) + ' Lakh'); if (th) out.push(words99(th) + ' Thousand'); if (n) out.push(words999(n)); return out.join(' ');
}
function amountInWords(paise) { const p = Math.max(0, Math.round(Number(paise) || 0)); const r = Math.floor(p / 100); const ps = p % 100; return indianWords(r) + ' Rupee' + (r === 1 ? '' : 's') + (ps ? ' and ' + words99(ps) + ' Paise' : '') + ' Only'; }
function checkAttendanceEntries(entries, date, today = todayIST()) {
  if (!validDate(date)) return { error: 'Enter a valid date.' };
  if (date > today) return { error: 'Attendance cannot be marked for a future date.' };
  if (!Array.isArray(entries) || !entries.length || entries.length > 300) return { error: 'Choose the students to mark.' };
  const seen = new Set(); const out = [];
  for (const e of entries) {
    const studentId = String((e || {}).studentId || ''); const status = (e || {}).status;
    if (!/^ST-[A-Z0-9]{6,20}$/.test(studentId) || !ATT_STATUSES.includes(status)) return { error: 'One of the rows is not valid.' };
    if (seen.has(studentId)) return { error: 'A student is listed twice.' }; seen.add(studentId); out.push({ studentId, status });
  }
  return { entries: out };
}

// ---- Fees & Finance (Phase 1): discounts, waivers, extra fees, ageing and the class-wise picture. Pure code. ----
// A discount or a waiver lowers what is payable on ONE charge. The first amount is kept as originalAmountPaise so the ledger can show it.
function applyRelief(charge, type, amountPaise) {
  const paid = charge.paidPaise || 0; const balance = (charge.amountPaise || 0) - paid;
  if (type !== 'discount' && type !== 'waiver') return { error: 'Choose discount or waiver.' };
  if (balance <= 0) return { error: 'Nothing is due on this charge.' };
  const take = type === 'waiver' && (amountPaise == null || amountPaise === 0) ? balance : amountPaise;
  if (!Number.isInteger(take) || take <= 0) return { error: 'Enter an amount above zero.' };
  if (take > balance) return { error: 'That is more than the balance due (' + balance / 100 + ' rupees).' };
  return { taken: take, amountPaise: charge.amountPaise - take, balancePaise: balance - take, originalAmountPaise: charge.originalAmountPaise ?? charge.amountPaise,
    discountPaise: (charge.discountPaise || 0) + (type === 'discount' ? take : 0), waivedPaise: (charge.waivedPaise || 0) + (type === 'waiver' ? take : 0) };
}
// A student's own monthly discount comes off each new monthly charge. It never goes below zero and never changes charges already made.
function monthlyChargeAmounts(feePaise, discountPaise = 0) {
  const d = Math.min(Math.max(0, Number(discountPaise) || 0), feePaise);
  return { amountPaise: feePaise - d, originalAmountPaise: feePaise, discountPaise: d };
}
// How long a balance has been due: not yet due, 1-30, 31-60, 61-90 or over 90 days past the due date.
function ageingBucket(dueDate, today) { const d = daysBetween(today, dueDate); return d <= 0 ? 'current' : d <= 30 ? 'd30' : d <= 60 ? 'd60' : d <= 90 ? 'd90' : 'd90p'; }
function checkCharge(v) {
  const errors = {}; const kind = v.kind === 'exam' || v.kind === 'other' ? v.kind : '';
  if (!kind) errors.kind = 'Choose the fee type.';
  const title = typeof v.title === 'string' ? v.title.trim().replace(/\s+/g, ' ') : '';
  if (title.length < 2 || title.length > 60) errors.title = 'Write a title of 2 to 60 characters.';
  const amountPaise = rupeesToPaise(v.amount); if (amountPaise === null || amountPaise <= 0) errors.amount = 'Enter an amount above zero.';
  if (!validDate(v.dueDate)) errors.dueDate = 'Enter the due date.';
  const key = typeof v.idempotencyKey === 'string' ? v.idempotencyKey.trim() : ''; if (!/^[A-Za-z0-9-]{8,64}$/.test(key)) errors.idempotencyKey = 'Missing request key. Reload and try again.';
  const studentId = typeof v.studentId === 'string' ? v.studentId.trim() : ''; const className = typeof v.className === 'string' ? v.className.trim().slice(0, 40) : '';
  if (studentId && !/^ST-[A-Z0-9]{6,20}$/.test(studentId)) errors.studentId = 'Unknown student.';
  if (!studentId && !className) errors.studentId = 'Choose a student or a class.';
  return { ok: Object.keys(errors).length === 0, errors, clean: { kind, title, amountPaise, dueDate: String(v.dueDate || ''), studentId, className, idempotencyKey: key } };
}
// One pass over the active students and their charges. Returns a row for each student, a summary for each class and the totals.
// Collected = what was paid against the selected month's charges. Earlier dues stay linked to their own months and are shown separately.
function classSummary({ students, charges, cycle, today, grace = 0, classFees = {} }) {
  const rows = {}; const order = [];
  for (const s of students) { rows[s.id] = { studentId: s.id, name: s.name || '', className: s.className || 'No class', batchId: s.batchId || '', guardianName: s.guardianName || '', guardianMobile: s.guardianMobile || '',
    monthlyFeePaise: planFor(s.feePlan, cycle, s).monthlyFeePaise || 0, monthlyDiscountPaise: s.monthlyDiscountPaise || 0, advancePaise: s.advancePaise || 0, lastPaidOn: s.lastPaidOn || '', lastReminderOn: s.lastReminderOn || '', reminderCount: s.reminderCount || 0,
    billedPaise: 0, paidPaise: 0, balancePaise: 0, prevDuePaise: 0, nextDue: '', overdue: false, charges: 0, waivedAll: true }; order.push(s.id); }
  const ageing = { current: 0, d30: 0, d60: 0, d90: 0, d90p: 0 }; const seen = new Set();
  for (const c of charges) {
    if (seen.has(c.id)) continue; seen.add(c.id); const r = rows[c.studentId]; if (!r) continue;
    const bal = (c.amountPaise || 0) - (c.paidPaise || 0);
    if (c.cycle === cycle) { r.billedPaise += c.amountPaise || 0; r.paidPaise += c.paidPaise || 0; r.balancePaise += bal; r.charges += 1; if (!((c.waivedPaise || 0) > 0 && bal <= 0 && !(c.paidPaise > 0))) r.waivedAll = false; }
    else if (c.cycle < cycle) r.prevDuePaise += bal;
    if (bal > 0) { if (c.cycle <= cycle) { if (!r.nextDue || c.dueDate < r.nextDue) r.nextDue = c.dueDate; if (addDays(c.dueDate, Math.max(0, grace | 0)) < today) r.overdue = true; } ageing[ageingBucket(c.dueDate, today)] += bal; }
  }
  const list = order.map((id) => { const r = rows[id]; const owing = r.balancePaise + r.prevDuePaise;
    r.status = !r.charges && !r.prevDuePaise ? 'none' : owing <= 0 ? (r.charges && r.waivedAll ? 'waived' : 'paid') : r.paidPaise > 0 ? 'partial' : 'unpaid'; delete r.waivedAll; return r; });
  const classes = {};
  for (const r of list) {
    const c = classes[r.className] || (classes[r.className] = { className: r.className, classFeePaise: classFees[r.className] || 0, students: 0, billedPaise: 0, collectedPaise: 0, pendingPaise: 0, prevDuePaise: 0, paid: 0, partial: 0, unpaid: 0, overdue: 0 });
    c.students += 1; c.billedPaise += r.billedPaise; c.collectedPaise += r.paidPaise; c.pendingPaise += r.balancePaise; c.prevDuePaise += r.prevDuePaise;
    if (r.status === 'paid' || r.status === 'waived') c.paid += 1; else if (r.status === 'partial') c.partial += 1; else if (r.status === 'unpaid') c.unpaid += 1; if (r.overdue) c.overdue += 1;
  }
  for (const name of Object.keys(classFees)) if (!classes[name]) classes[name] = { className: name, classFeePaise: classFees[name], students: 0, billedPaise: 0, collectedPaise: 0, pendingPaise: 0, prevDuePaise: 0, paid: 0, partial: 0, unpaid: 0, overdue: 0 };
  const classList = Object.values(classes).map((c) => ({ ...c, percent: c.billedPaise > 0 ? Math.min(100, Math.round((c.collectedPaise * 100) / c.billedPaise)) : 0 })).sort((a, b) => String(a.className).localeCompare(String(b.className), 'en', { numeric: true }));
  const sum = (k) => list.reduce((t, r) => t + r[k], 0);
  const totals = { students: list.length, billedPaise: sum('billedPaise'), collectedPaise: sum('paidPaise'), pendingPaise: sum('balancePaise'), prevDuePaise: sum('prevDuePaise'), advancePaise: sum('advancePaise'), overdueStudents: list.filter((r) => r.overdue).length };
  totals.percent = totals.billedPaise > 0 ? Math.min(100, Math.round((totals.collectedPaise * 100) / totals.billedPaise)) : 0;
  return { rows: list, classes: classList, totals, ageing };
}
// Tuition setup checklist. Every step is worked out from what is really saved (the profile, the studio, pictures, receipt settings and
// students), so an account that was set up before the checklist existed is shown as done. A skipped step is only hidden from the
// to-do list: it never counts as done, so the percentage always matches the saved setup.
const SETUP_STEPS = ['profile', 'classes', 'subjects', 'mapping', 'fees', 'branding', 'student'];
function tuitionSetupSteps(input) {
  const i = input || {}; const p = i.profile || {}; const st = i.studio || {}; const pro = st.pro || {}; const design = st.design || {};
  const has = (x) => typeof x === 'string' ? x.trim() !== '' : x !== null && x !== undefined && x !== '';
  const classes = Array.isArray(p.classes) ? p.classes : []; const subjects = Array.isArray(p.subjects) ? p.subjects : [];
  const map = p.classSubjects && typeof p.classSubjects === 'object' ? p.classSubjects : {}; const fees = p.classFees && typeof p.classFees === 'object' ? p.classFees : {};
  const mapped = classes.filter((c) => Array.isArray(map[c]) && map[c].length).length; const priced = classes.filter((c) => Number.isInteger(fees[c]) && fees[c] > 0).length;
  const items = {
    profile: [['Tuition name', has(p.tuitionName)], ['Teacher name', has(p.fullName)], ['Qualification', has(pro.qualification)], ['Experience', pro.experienceYears !== null && pro.experienceYears !== undefined && pro.experienceYears !== ''],
      ['Locality', has(p.locality)], ['Teaching mode', has(p.teachingMode)], ['Photograph', i.hasPhoto === true]],
    classes: [['At least one class', classes.length > 0]],
    subjects: [['At least one subject', subjects.length > 0]],
    mapping: [['Subjects for every class', classes.length > 0 && mapped === classes.length]],
    fees: [['Monthly fee for every class', classes.length > 0 && priced === classes.length]],
    branding: [['Logo', i.hasLogo === true], ['Receipt branding', i.receiptSaved === true], ['Profile card or poster design', has(design.theme)]],
    student: [['First student added', Number(i.students) > 0]],
  };
  const ob = i.onboarding || {}; const skipped = Array.isArray(ob.skipped) ? ob.skipped.filter((k) => SETUP_STEPS.includes(k)) : [];
  const steps = SETUP_STEPS.map((id) => { const list = items[id]; const doneCount = list.filter((x) => x[1]).length;
    return { id, done: doneCount === list.length, doneCount, total: list.length, skipped: skipped.includes(id) && doneCount < list.length, items: list.map(([label, ok]) => ({ label, done: ok })),
      ...(id === 'mapping' ? { detail: mapped + '/' + classes.length } : id === 'fees' ? { detail: priced + '/' + classes.length } : {}) }; });
  const percent = Math.round((steps.reduce((a, x) => a + x.doneCount / x.total, 0) / steps.length) * 100);
  return { steps, percent, complete: steps.every((x) => x.done), dismissed: ob.dismissed === true };
}
// --- tuition rules end ---

// --- finance rules begin (Fees & Finance Phase 2: teacher salaries, expenses, recurring templates, other income; pure code) ---
const DEFAULT_EXPENSE_CATEGORIES = ['Rent', 'Electricity', 'Internet', 'Stationery', 'Marketing', 'Maintenance', 'Study material', 'Software', 'Miscellaneous'];
const DEFAULT_INCOME_CATEGORIES = ['Study material', 'Workshop', 'Late fee', 'Donation', 'Hall rent', 'Other'];
const MAX_CUSTOM_CATEGORIES = 30;
const prevCycle = (c) => { const [y, m] = String(c).split('-').map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); };
const CYCLE_OK = /^[0-9]{4}-(0[1-9]|1[0-2])$/;
// A category name the owner types: 2 to 40 characters, letters, numbers and simple punctuation.
function cleanCategory(name) {
  const t = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  if (t.length < 2 || t.length > 40) return { error: 'The category name must be 2 to 40 characters.' };
  if (!/^[\p{L}\p{N}][\p{L}\p{N} &/().,'-]*$/u.test(t)) return { error: 'Use letters, numbers and simple punctuation only.' };
  return { name: t };
}
// The built-in names first, then the owner's own, with no repeats (upper or lower case makes no difference).
function categoryList(defaults, custom) {
  const seen = new Set(); const out = [];
  for (const n of [...defaults, ...(Array.isArray(custom) ? custom : [])]) { const k = String(n).toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(String(n)); } }
  return out;
}
const pickCategory = (name, allowed) => { const k = String(name || '').trim().toLowerCase(); return (allowed || []).find((a) => a.toLowerCase() === k) || ''; };
// One expense or one other-income entry. `kind` is 'expense' or 'income'; the date key is `date` in both.
function checkMoneyEntry(v, kind, allowed, today = todayIST()) {
  const errors = {}; const amountPaise = rupeesToPaise(v.amount); const c = {};
  if (amountPaise === null || amountPaise <= 0) errors.amount = 'Enter an amount above zero.';
  c.category = pickCategory(v.category, allowed); if (!c.category) errors.category = 'Choose a category from the list.';
  cleanText(v, 'title', 'Title', 0, 80, errors, c); if (!c.title) c.title = c.category;
  if (!PAY_METHODS.includes(v.method)) errors.method = 'Choose cash, UPI, bank transfer, cheque or other.';
  if (!validDate(v.date)) errors.date = 'Enter the date.'; else if (v.date > today) errors.date = 'The date cannot be in the future.';
  cleanText(v, 'party', kind === 'income' ? 'Received from' : 'Paid to', 0, 60, errors, c); cleanText(v, 'reference', 'Reference', 0, 40, errors, c); cleanText(v, 'note', 'Remarks', 0, 100, errors, c);
  const key = typeof v.idempotencyKey === 'string' ? v.idempotencyKey.trim() : ''; if (!/^[A-Za-z0-9-]{8,64}$/.test(key)) errors.idempotencyKey = 'Missing request key. Reload and try again.';
  return { ok: Object.keys(errors).length === 0, errors, clean: { ...c, amountPaise, method: v.method, date: v.date, idempotencyKey: key } };
}
// A recurring expense template: it never posts by itself; the owner confirms "Post due expenses".
function checkTemplate(v, allowed, today = todayIST()) {
  const errors = {}; const c = {}; const amountPaise = rupeesToPaise(v.amount);
  if (amountPaise === null || amountPaise <= 0) errors.amount = 'Enter an amount above zero.';
  c.category = pickCategory(v.category, allowed); if (!c.category) errors.category = 'Choose a category from the list.';
  cleanText(v, 'title', 'Title', 2, 80, errors, c); cleanText(v, 'party', 'Paid to', 0, 60, errors, c);
  const day = Number(v.dayOfMonth); if (!Number.isInteger(day) || day < 1 || day > 28) errors.dayOfMonth = 'The day of the month must be from 1 to 28.';
  if (!PAY_METHODS.includes(v.method)) errors.method = 'Choose cash, UPI, bank transfer, cheque or other.';
  const start = v.startCycle ? String(v.startCycle) : cycleOf(today); if (!CYCLE_OK.test(start)) errors.startCycle = 'Choose the first month.';
  return { ok: Object.keys(errors).length === 0, errors, clean: { ...c, amountPaise, dayOfMonth: day, method: v.method, startCycle: start } };
}
// Which months of a template are due to be posted today: from its first month (or the month after the last one posted) up to today. At most 12 at a time.
function templateCycles(t, today = todayIST()) {
  const cur = cycleOf(today); let c = t.lastPostedCycle ? nextCycle(t.lastPostedCycle) : t.startCycle; if (c < t.startCycle) c = t.startCycle;
  const out = [];
  while (c <= cur && out.length < 12) { const date = c + '-' + String(t.dayOfMonth).padStart(2, '0'); if (date > today) break; out.push({ cycle: c, date }); c = nextCycle(c); }
  return out;
}
// The salary of a teacher is a list of {from, paise}; the last entry that starts on or before the month applies. No entry, or 0, means no salary due.
function salaryFor(plan, cycle) { let p = 0; let found = false; for (const e of (Array.isArray(plan) ? plan : []).slice().sort((a, b) => (a.from < b.from ? -1 : 1))) if (e.from <= cycle) { p = e.paise; found = true; } return found ? p : 0; }
// The months a teacher's salary is billed: from the first plan month to this month, never more than 24 months back.
function salaryCycles(plan, today = todayIST(), max = 24) {
  const list = (Array.isArray(plan) ? plan : []); if (!list.length) return [];
  const cur = cycleOf(today); let floor = cur; for (let i = 1; i < max; i += 1) floor = prevCycle(floor);
  let c = list.map((e) => e.from).sort()[0]; if (c < floor) c = floor; const out = [];
  while (c <= cur) { out.push(c); c = nextCycle(c); } return out;
}
function checkSalarySet(v, today = todayIST()) {
  const errors = {}; const raw = v.monthlySalary === undefined || v.monthlySalary === null ? '' : String(v.monthlySalary).trim(); const paise = raw === '' ? null : rupeesToPaise(raw);
  if (paise === null) errors.monthlySalary = 'Enter the monthly salary in rupees. Enter 0 to stop billing a salary.';
  const from = v.fromCycle ? String(v.fromCycle) : cycleOf(today); if (!CYCLE_OK.test(from)) errors.fromCycle = 'Choose the month the salary starts.';
  return { ok: Object.keys(errors).length === 0, errors, clean: { paise, from } };
}
// Bonus and deduction on one month. The reason is kept in the audit trail.
function salaryAmounts(basePaise, bonusPaise, deductionPaise, paidPaise = 0) {
  const net = basePaise + bonusPaise - deductionPaise;
  if (net < 0) return { error: 'The deduction is more than the salary for the month.' };
  if (net < paidPaise) return { error: 'Already paid ' + (paidPaise / 100) + ' rupees. The salary cannot be lower than what is paid; reverse a payment first.' };
  return { amountPaise: net, balancePaise: net - paidPaise };
}
function checkSalaryAdjust(v) {
  const errors = {}; const money = (x) => { const s = x === undefined || x === null || String(x).trim() === '' ? '0' : String(x); return rupeesToPaise(s); };
  const bonus = money(v.bonus); const deduction = money(v.deduction);
  if (bonus === null) errors.bonus = 'Enter the bonus in rupees.'; if (deduction === null) errors.deduction = 'Enter the deduction in rupees.';
  if (!CYCLE_OK.test(String(v.cycle || ''))) errors.cycle = 'Choose the month.';
  const reason = typeof v.reason === 'string' ? v.reason.trim().replace(/\s+/g, ' ').slice(0, 200) : ''; if (reason.length < 5) errors.reason = 'Write the reason (at least 5 characters). It is kept in the audit trail.';
  return { ok: Object.keys(errors).length === 0, errors, clean: { bonusPaise: bonus || 0, deductionPaise: deduction || 0, cycle: String(v.cycle || ''), reason } };
}
function checkSalaryPayment(v, today = todayIST()) {
  const base = checkPayment({ ...v, method: v.method }, today); const errors = { ...base.errors };
  const cycle = v.cycle ? String(v.cycle) : ''; if (cycle && !CYCLE_OK.test(cycle)) errors.cycle = 'Choose a valid month.';
  return { ok: Object.keys(errors).length === 0, errors, clean: { ...base.clean, cycle } };
}
// Pay oldest months first, or only one chosen month. Paying more than is due is refused (record a bonus first).
function allocateSalary(dues, amountPaise, targetCycle = '') {
  const open = dues.filter((d) => d.balancePaise > 0 && (!targetCycle || d.cycle === targetCycle)).sort((a, b) => (a.cycle < b.cycle ? -1 : 1));
  const total = open.reduce((s, d) => s + d.balancePaise, 0);
  if (!open.length) return { error: targetCycle ? 'That month has nothing left to pay.' : 'There is no salary due for this teacher.' };
  if (amountPaise > total) return { error: 'The most you can pay now is ' + (total / 100) + ' rupees. To pay more, add a bonus to the month first.' };
  let left = amountPaise; const allocations = [];
  for (const d of open) { if (left <= 0) break; const take = Math.min(left, d.balancePaise); allocations.push({ dueId: d.id, cycle: d.cycle, amountPaise: take }); left -= take; }
  return { allocations };
}
function sumByCategory(items) {
  const m = new Map(); for (const i of items) { const e = m.get(i.category) || { category: i.category, amountPaise: 0, count: 0 }; e.amountPaise += i.amountPaise; e.count += 1; m.set(i.category, e); }
  return [...m.values()].sort((a, b) => b.amountPaise - a.amountPaise || (a.category < b.category ? -1 : 1));
}
// ---- Fees & Finance Phase 3: daily register, monthly comparison, yearly summary. Pure code. Cash basis: money actually received and paid. ----
const fyStartYear = (date) => { const y = Number(String(date).slice(0, 4)); const m = Number(String(date).slice(5, 7)); return m >= 4 ? y : y - 1; };
const fyCycles = (sy) => Array.from({ length: 12 }, (_, i) => { const m = 4 + i; return m <= 12 ? sy + '-' + String(m).padStart(2, '0') : (sy + 1) + '-' + String(m - 12).padStart(2, '0'); });
const fyLabel = (sy) => 'FY ' + sy + '-' + String(sy + 1).slice(2);
function cyclesBetween(from, to, max = 24) { const out = []; if (!CYCLE_OK.test(String(from)) || !CYCLE_OK.test(String(to))) return out; let c = from; while (c <= to && out.length < max) { out.push(c); c = nextCycle(c); } return out; }
const pctChange = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 1000) / 10 : null);
// One row per month: fees collected, other income, salaries and expenses paid. Reversed entries are left out by the caller.
function foldSeries(cycles, parts) {
  const rows = cycles.map((c) => ({ cycle: c, feesPaise: 0, otherIncomePaise: 0, salariesPaise: 0, expensesPaise: 0, refundsPaise: 0 })); const idx = new Map(cycles.map((c, i) => [c, i]));
  const add = (list, key) => { for (const x of list || []) { const i = idx.get(String(x.date).slice(0, 7)); if (i !== undefined) rows[i][key] += x.amountPaise; } };
  add(parts.fees, 'feesPaise'); add(parts.incomes, 'otherIncomePaise'); add(parts.salaries, 'salariesPaise'); add(parts.expenses, 'expensesPaise'); add(parts.refunds, 'refundsPaise');
  for (const r of rows) { r.incomePaise = r.feesPaise + r.otherIncomePaise; r.outPaise = r.salariesPaise + r.expensesPaise + r.refundsPaise; r.surplusPaise = r.incomePaise - r.outPaise; }
  const totals = { feesPaise: 0, otherIncomePaise: 0, salariesPaise: 0, expensesPaise: 0, refundsPaise: 0, incomePaise: 0, outPaise: 0, surplusPaise: 0 }; for (const r of rows) for (const k of Object.keys(totals)) totals[k] += r[k];
  return { rows, totals };
}
const COMPARE_KEYS = ['feesPaise', 'otherIncomePaise', 'incomePaise', 'salariesPaise', 'expensesPaise', 'refundsPaise', 'outPaise', 'surplusPaise'];
function compareRows(now, before) { return COMPARE_KEYS.map((key) => ({ key, nowPaise: now[key] || 0, beforePaise: before[key] || 0, changePaise: (now[key] || 0) - (before[key] || 0), pct: pctChange(now[key] || 0, before[key] || 0) })); }
// Day book: every day with activity, money in (fees + other income) and money out (salaries + expenses), and the same by payment method.
function dayBook(items) {
  const days = new Map();
  for (const x of items) {
    const d = days.get(x.date) || { date: x.date, feesPaise: 0, otherIncomePaise: 0, salariesPaise: 0, expensesPaise: 0, refundsPaise: 0, methods: {} }; days.set(x.date, d);
    const key = { fee: 'feesPaise', income: 'otherIncomePaise', salary: 'salariesPaise', expense: 'expensesPaise', refund: 'refundsPaise' }[x.type]; if (!key) continue; d[key] += x.amountPaise;
    const m = d.methods[x.method] || { inPaise: 0, outPaise: 0 }; d.methods[x.method] = m; if (x.type === 'fee' || x.type === 'income') m.inPaise += x.amountPaise; else m.outPaise += x.amountPaise;
  }
  const out = [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const d of out) { d.inPaise = d.feesPaise + d.otherIncomePaise; d.outPaise = d.salariesPaise + d.expensesPaise + d.refundsPaise; d.netPaise = d.inPaise - d.outPaise; }
  const totals = { feesPaise: 0, otherIncomePaise: 0, salariesPaise: 0, expensesPaise: 0, refundsPaise: 0, inPaise: 0, outPaise: 0, netPaise: 0 }; for (const d of out) for (const k of Object.keys(totals)) totals[k] += d[k];
  return { days: out, totals };
}
// ---- Fees & Finance Phase 4: refunds and the audit history. Pure code. ----
// A refund returns money to a family. It either gives back unused advance credit, or gives back money paid for one fee (the fee is then no longer billed, so the balance does not change).
function checkRefund(v, today = todayIST()) {
  const errors = {}; const amountPaise = rupeesToPaise(v.amount); const source = v.source === 'advance' ? 'advance' : v.source === 'fee' ? 'fee' : '';
  if (amountPaise === null || amountPaise <= 0) errors.amount = 'Enter an amount above zero.'; if (!source) errors.source = 'Choose what is being refunded.';
  if (!/^ST-[A-Z0-9]{6,20}$/.test(String(v.studentId || ''))) errors.studentId = 'Choose a student.';
  const chargeId = typeof v.chargeId === 'string' ? v.chargeId.trim() : ''; if (source === 'fee' && !/^ST-[A-Z0-9]{6,20}_[A-Za-z0-9-]{3,10}$/.test(chargeId)) errors.chargeId = 'Choose the fee to refund.';
  if (!PAY_METHODS.includes(v.method)) errors.method = 'Choose how the money is returned.';
  if (!validDate(v.date)) errors.date = 'Enter the date.'; else if (v.date > today) errors.date = 'The date cannot be in the future.';
  const reason = typeof v.reason === 'string' ? v.reason.trim().replace(/\s+/g, ' ').slice(0, 200) : ''; if (reason.length < 5) errors.reason = 'Write the reason (at least 5 characters). It is kept in the audit trail.';
  const reference = typeof v.reference === 'string' ? v.reference.trim().replace(/\s+/g, ' ').slice(0, 40) : '';
  const key = typeof v.idempotencyKey === 'string' ? v.idempotencyKey.trim() : ''; if (!/^[A-Za-z0-9-]{8,64}$/.test(key)) errors.idempotencyKey = 'Missing request key. Reload and try again.';
  return { ok: Object.keys(errors).length === 0, errors, clean: { amountPaise, source, studentId: v.studentId, chargeId: source === 'fee' ? chargeId : '', method: v.method, date: v.date, reason, reference, idempotencyKey: key } };
}
// Money paid for one fee goes back: what was paid and what is billed both fall by the same amount, so the balance stays as it was.
function refundCharge(charge, amountPaise) {
  if (amountPaise > (charge.paidPaise || 0)) return { error: 'Only ' + ((charge.paidPaise || 0) / 100) + ' rupees were paid for this fee, so no more than that can be refunded.' };
  return { amountPaise: charge.amountPaise - amountPaise, paidPaise: charge.paidPaise - amountPaise, balancePaise: charge.balancePaise, refundedPaise: (charge.refundedPaise || 0) + amountPaise };
}
const FINANCE_ACTIONS = /^(payment-|charge-|fee-plan-|salary-|expense-|income-|category-|template-|recurring-|refund-|reminder-)/;
// --- finance rules end ---
// --- intelligence rules begin (AZIZ Intelligence Phase 1: financial analytics; pure code, integer paise) ---
const INTEL_MAX_DAYS = 1830; const INTEL_MAX_BUCKETS = 400;
const intelMonday = (date) => { const d = new Date(date + 'T00:00:00Z'); return addDays(date, -((d.getUTCDay() + 6) % 7)); };
const intelBucketKey = (date, grain) => (grain === 'month' ? String(date).slice(0, 7) : grain === 'week' ? intelMonday(date) : date);
// A period and (optionally) the one it is compared with. Dates are IST calendar dates.
function checkIntelPeriod(v, today = todayIST()) {
  const errors = {}; const from = v.from; const to = v.to;
  if (!validDate(from) || !validDate(to)) errors.period = 'Choose a start and an end date.';
  else if (from > to) errors.period = 'The start date must not be after the end date.';
  else if (from < '2000-01-01' || daysBetween(to, from) > INTEL_MAX_DAYS) errors.period = 'Choose a period of up to 5 years.';
  let prevFrom = ''; let prevTo = '';
  if (v.prevFrom || v.prevTo) { if (!validDate(v.prevFrom) || !validDate(v.prevTo) || v.prevFrom > v.prevTo || daysBetween(v.prevTo, v.prevFrom) > INTEL_MAX_DAYS) errors.compare = 'The comparison period is not valid.'; else { prevFrom = v.prevFrom; prevTo = v.prevTo; } }
  const grain = INTEL_GRAINS_OK.includes(v.grain) ? v.grain : 'month';
  return { ok: Object.keys(errors).length === 0, errors, clean: { from, to, prevFrom, prevTo, grain, className: cleanTextValue(v.className, 40), method: PAY_METHODS.includes(v.method) ? v.method : '', category: cleanTextValue(v.category, 40), today } };
}
const INTEL_GRAINS_OK = ['day', 'week', 'month'];
const cleanTextValue = (x, max) => (typeof x === 'string' ? x.trim().replace(/\s+/g, ' ').slice(0, max) : '');
// Buckets for a trend chart. Too many buckets are made coarser (day to week to month) so a chart stays readable.
function intelBuckets(from, to, grain) {
  const make = (g) => { const out = []; let d = g === 'month' ? from.slice(0, 7) + '-01' : g === 'week' ? intelMonday(from) : from;
    while (d <= to && out.length <= INTEL_MAX_BUCKETS + 1) { const key = intelBucketKey(d, g); const end = g === 'month' ? addDays(nextCycle(key) + '-01', -1) : g === 'week' ? addDays(d, 6) : d;
      out.push({ key, from: d < from ? from : d, to: end > to ? to : end }); d = addDays(end, 1); } return out; };
  let g = INTEL_GRAINS_OK.includes(grain) ? grain : 'month'; let b = make(g);
  if (b.length > INTEL_MAX_BUCKETS && g === 'day') { g = 'week'; b = make(g); } if (b.length > INTEL_MAX_BUCKETS && g === 'week') { g = 'month'; b = make(g); }
  return { grain: g, buckets: b };
}
const chargeKindOf = (id, nonMonthly) => (/_OPEN$/.test(id) ? 'opening' : /_ADM$/.test(id) ? 'admission' : /_\d{4}-\d{2}$/.test(id) ? 'monthly' : ((nonMonthly || {})[id] || 'other'));
const intelNet = (c) => c.amountPaise || 0; const intelPaid = (c) => Math.min(c.paidPaise || 0, c.amountPaise || 0);
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
// Fees billed in the period (by due date). Efficiency is what has been paid against exactly these charges divided by their net amount.
function intelFees(charges, today, grace) {
  const byStudent = new Map(); const kinds = {}; const status = { paid: 0, unpaid: 0, overdue: 0, waived: 0 }; let billed = 0, original = 0, discount = 0, waived = 0, paid = 0, balance = 0, overdueAmount = 0;
  for (const c of charges) { const net = intelNet(c); const p = intelPaid(c); const bal = net - p; billed += net; original += c.originalAmountPaise || net; discount += c.discountPaise || 0; waived += c.waivedPaise || 0; paid += p; balance += bal;
    const st = chargeStatus(c, today, grace); status[st] = (status[st] || 0) + 1; if (st === 'overdue') overdueAmount += bal;
    const k = c.kind || 'monthly'; const e = kinds[k] || (kinds[k] = { billedPaise: 0, paidPaise: 0, count: 0 }); e.billedPaise += net; e.paidPaise += p; e.count += 1;
    const s = byStudent.get(c.studentId) || { net: 0, paid: 0, overdue: false }; s.net += net; s.paid += p; if (st === 'overdue') s.overdue = true; byStudent.set(c.studentId, s); }
  const students = { billed: byStudent.size, paid: 0, partial: 0, unpaid: 0, overdue: 0 };
  for (const s of byStudent.values()) { if (s.net - s.paid <= 0) students.paid++; else if (s.paid > 0) students.partial++; else students.unpaid++; if (s.overdue) students.overdue++; }
  return { billedPaise: billed, originalPaise: original, discountPaise: discount, waivedPaise: waived, allocatedPaise: paid, outstandingPaise: balance, overduePaise: overdueAmount, efficiency: pct(paid, billed), charges: { count: charges.length, ...status }, students, byKind: kinds };
}
// Everything still owed today, by how late it is.
function intelOwed(open, today, grace, from) {
  const ageing = { current: 0, d30: 0, d60: 0, d90: 0, d90p: 0 }; const people = new Set(); const late = new Set(); let total = 0, overdueAmount = 0, overdueCount = 0, before = 0;
  for (const c of open) { const bal = intelNet(c) - intelPaid(c); if (bal <= 0) continue; total += bal; people.add(c.studentId); ageing[ageingBucket(addDays(c.dueDate, Math.max(0, grace | 0)), today)] += bal; if (c.dueDate < from) before += bal;
    if (chargeStatus(c, today, grace) === 'overdue') { overdueAmount += bal; overdueCount++; late.add(c.studentId); } }
  return { totalPaise: total, students: people.size, overduePaise: overdueAmount, overdueCharges: overdueCount, overdueStudents: late.size, previousPeriodPaise: before, ageing };
}
const EXPENSE_GROUPS = { rent: ['Rent'], utilities: ['Electricity', 'Internet', 'Water'], marketing: ['Marketing'], admin: ['Stationery', 'Software', 'Administrative', 'Printing'] };
function intelExpenses(expenses) {
  const groups = { rent: 0, utilities: 0, marketing: 0, admin: 0, other: 0 }; let recurring = 0, oneTime = 0, total = 0;
  for (const x of expenses) { total += x.amountPaise; const g = Object.keys(EXPENSE_GROUPS).find((k) => EXPENSE_GROUPS[k].includes(x.category)) || 'other'; groups[g] += x.amountPaise; if (x.recurring || x.templateId) recurring += x.amountPaise; else oneTime += x.amountPaise; }
  return { totalPaise: total, groups, recurringPaise: recurring, oneTimePaise: oneTime, byCategory: sumByCategory(expenses) };
}
// All the numbers of one period. parts hold cash records; charges hold fees due in the period; dues hold teacher salary months in the period.
function intelPeriodMetrics({ parts, charges, dues, nonMonthly, today, grace }) {
  const fees = intelFees(charges, today, grace); const cashFees = parts.fees.reduce((a, x) => a + x.amountPaise, 0); const advance = parts.fees.reduce((a, x) => a + (x.advancePaise || 0), 0);
  const income = parts.incomes.reduce((a, x) => a + x.amountPaise, 0); const salaries = parts.salaries.reduce((a, x) => a + x.amountPaise, 0); const refunds = parts.refunds.reduce((a, x) => a + x.amountPaise, 0);
  const exp = intelExpenses(parts.expenses); const accrued = dues.reduce((a, d) => a + (d.amountPaise || 0), 0); const dueBalance = dues.reduce((a, d) => a + (d.balancePaise || 0), 0);
  const bySource = { tuition: 0, admission: 0, other: 0, opening: 0 }; const byMethod = {};
  for (const p of parts.fees) { byMethod[p.method] = (byMethod[p.method] || 0) + p.amountPaise; for (const a of p.allocations || []) { const k = chargeKindOf(a.chargeId, nonMonthly); const key = k === 'monthly' ? 'tuition' : k === 'admission' ? 'admission' : k === 'opening' ? 'opening' : 'other'; bySource[key] += a.amountPaise; } }
  const cashIn = cashFees + income; const cashOut = salaries + exp.totalPaise + refunds;
  const incurred = accrued + exp.totalPaise; const billedRevenue = fees.billedPaise + income; const profit = billedRevenue - incurred - refunds;
  const pop = fees.students.billed;
  return { fees, cash: { feesReceivedPaise: cashFees, advanceReceivedPaise: advance, feesAppliedPaise: cashFees - advance, otherIncomePaise: income, salariesPaidPaise: salaries, expensesPaidPaise: exp.totalPaise, refundsPaise: refunds, inPaise: cashIn, outPaise: cashOut, netPaise: cashIn - cashOut, byMethod, receipts: parts.fees.length },
    revenue: { billedRevenuePaise: billedRevenue, bySource, perStudentBilledPaise: pop ? Math.round(fees.billedPaise / pop) : null, perStudentCashPaise: pop ? Math.round(cashFees / pop) : null },
    expense: { ...exp, salariesPaidPaise: salaries, salariesAccruedPaise: accrued, salariesPayableInPeriodPaise: dueBalance, incurredPaise: incurred, perStudentPaise: pop ? Math.round(incurred / pop) : null },
    profit: { operatingProfitPaise: profit, marginPct: billedRevenue > 0 ? Math.round((profit / billedRevenue) * 1000) / 10 : null, breakEvenPaise: incurred + refunds, coveragePct: incurred + refunds > 0 ? Math.round((billedRevenue / (incurred + refunds)) * 1000) / 10 : null, perStudentPaise: pop ? Math.round(profit / pop) : null, netCashPaise: cashIn - cashOut, students: pop } };
}
// One row per bucket for the trend charts.
function intelTrend(buckets, grain, parts, charges, dues = []) {
  const rows = buckets.map((b) => ({ key: b.key, from: b.from, to: b.to, feesPaise: 0, otherIncomePaise: 0, salariesPaise: 0, expensesPaise: 0, refundsPaise: 0, billedPaise: 0, allocatedPaise: 0, accruedPaise: 0 })); const at = new Map(rows.map((r) => [r.key, r]));
  const add = (list, dateKey, field, amt) => { for (const x of list) { const r = at.get(intelBucketKey(x[dateKey], grain)); if (r) r[field] += amt(x); } };
  add(parts.fees, 'date', 'feesPaise', (x) => x.amountPaise); add(parts.incomes, 'date', 'otherIncomePaise', (x) => x.amountPaise); add(parts.salaries, 'date', 'salariesPaise', (x) => x.amountPaise); add(parts.expenses, 'date', 'expensesPaise', (x) => x.amountPaise); add(parts.refunds, 'date', 'refundsPaise', (x) => x.amountPaise);
  add(charges, 'dueDate', 'billedPaise', (x) => x.amountPaise || 0); add(charges, 'dueDate', 'allocatedPaise', (x) => Math.min(x.paidPaise || 0, x.amountPaise || 0));
  // A teacher's monthly salary is spread over the days of its month, so a week or a day gets its fair share.
  for (const d of dues) { const dim = new Date(Date.UTC(Number(d.cycle.slice(0, 4)), Number(d.cycle.slice(5, 7)), 0)).getUTCDate(); for (const r of rows) { const a = r.from > d.cycle + '-01' ? r.from : d.cycle + '-01'; const e = d.cycle + '-' + String(dim).padStart(2, '0'); const z = r.to < e ? r.to : e; if (a <= z) r.accruedPaise += Math.round((d.amountPaise || 0) * (daysBetween(z, a) + 1) / dim); } }
  return rows.map((r) => ({ ...r, inPaise: r.feesPaise + r.otherIncomePaise, outPaise: r.salariesPaise + r.expensesPaise + r.refundsPaise, netPaise: r.feesPaise + r.otherIncomePaise - r.salariesPaise - r.expensesPaise - r.refundsPaise,
    profitPaise: r.billedPaise + r.otherIncomePaise - r.accruedPaise - r.expensesPaise - r.refundsPaise }));
}
// Class by class: billed, paid against those charges, still owed, and how many students are paid, part paid or unpaid.
function intelClasses(charges, classOf, today, grace) {
  const by = new Map(); for (const c of charges) { const k = classOf[c.studentId] || 'Unknown'; (by.get(k) || by.set(k, []).get(k)).push(c); }
  return [...by.entries()].map(([className, list]) => { const f = intelFees(list, today, grace); return { className, students: f.students.billed, billedPaise: f.billedPaise, collectedPaise: f.allocatedPaise, pendingPaise: f.outstandingPaise, overduePaise: f.overduePaise, efficiency: f.efficiency, paid: f.students.paid, partial: f.students.partial, unpaid: f.students.unpaid }; }).sort((a, b) => b.billedPaise - a.billedPaise || String(a.className).localeCompare(String(b.className), 'en', { numeric: true }));
}
// Next month: what the current fee plans will bill, and an estimate of what usually gets paid. Needs at least two closed months of history.
function intelForecast(students, recent, today, existingNext) {
  const next = nextCycle(cycleOf(today)); let expected = 0, count = 0, fromCharges = 0, fromPlans = 0; const have = existingNext || {};
  for (const s of students) { if (s.status !== 'active') continue;
    if (Object.prototype.hasOwnProperty.call(have, s.id)) { if (have[s.id] > 0) { expected += have[s.id]; fromCharges += have[s.id]; count++; } continue; }
    if ((s.feeStartCycle || s.joiningCycle || '0000-00') > next) continue; const pl = planFor(s.feePlan, next, s); if (!(pl && pl.monthlyFeePaise > 0)) continue; const amt = monthlyChargeAmounts(pl.monthlyFeePaise, s.monthlyDiscountPaise).amountPaise; if (amt > 0) { expected += amt; fromPlans += amt; count++; } }
  const effs = recent.filter((m) => m.efficiency !== null); const enough = effs.length >= 2; const eff = enough ? effs.reduce((a, m) => a + m.efficiency, 0) / effs.length : null;
  const outs = recent.filter((m) => m.outPaise > 0); const avgOut = outs.length >= 2 ? Math.round(outs.reduce((a, m) => a + m.outPaise, 0) / outs.length) : null;
  const projectedIn = eff === null ? null : Math.round(expected * eff / 100);
  return { cycle: next, students: count, expectedBillingPaise: expected, alreadyBilledPaise: fromCharges, fromFeePlansPaise: fromPlans, historicMonths: effs.length, collectionRatePct: eff === null ? null : Math.round(eff * 10) / 10, projectedCollectionPaise: projectedIn, projectedOutPaise: avgOut, projectedSurplusPaise: projectedIn !== null && avgOut !== null ? projectedIn - avgOut : null, isEstimate: true };
}
// ---- Phase 2: students, classes and batches ----
// Was a student on the roll on a given day? Uses the joining date and the status-change events kept in the audit trail. null = cannot be told (inactive now, no dated event).
function intelStatusAt(s, events, day) {
  if (!s.joiningDate || s.joiningDate > day) return false;
  const mine = (events || []).filter((e) => e.date <= day); if (mine.length) return mine[mine.length - 1].to === 'active';
  if ((events || []).length) return (events[0].from || 'active') === 'active'; // before the first recorded change the student had the status it moved away from
  return s.status === 'active' ? true : null;
}
function intelStudents({ students, events, from, to, buckets, today, limit }) {
  const byStudent = new Map(); for (const e of [...events].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) { (byStudent.get(e.studentId) || byStudent.set(e.studentId, []).get(e.studentId)).push(e); }
  const dayBefore = addDays(from, -1); const start = []; let active = 0, inactive = 0, archived = 0, undated = 0; const classes = {}; const gender = { male: 0, female: 0, other: 0, notRecorded: 0 };
  let newAdm = 0; const left = []; let durDays = 0, durN = 0;
  for (const s of students) {
    const ev = byStudent.get(s.id) || []; if (s.status === 'active') active++; else if (s.status === 'archived') archived++; else inactive++;
    if (s.status !== 'active' && !ev.length) undated++;
    if (s.status === 'active') { classes[s.className || 'Unknown'] = (classes[s.className || 'Unknown'] || 0) + 1; gender[['male', 'female', 'other'].includes(s.gender) ? s.gender : 'notRecorded']++; if (s.joiningDate && s.joiningDate <= today) { durDays += daysBetween(today, s.joiningDate); durN++; } }
    if (s.joiningDate && s.joiningDate >= from && s.joiningDate <= to) newAdm++;
    const was = intelStatusAt(s, ev, dayBefore); if (was === true) start.push(s);
    for (const e of ev) if (e.to !== 'active' && e.date >= from && e.date <= to) left.push({ studentId: s.id, date: e.date, to: e.to, reason: e.reason || '' });
  }
  const startIds = new Set(start.map((s) => s.id)); const leftFromStart = new Set(left.filter((l) => startIds.has(l.studentId)).map((l) => l.studentId)).size; const leftAll = new Set(left.map((l) => l.studentId)).size;
  const startCount = start.length; const endCount = students.filter((s) => intelStatusAt(s, byStudent.get(s.id) || [], to) === true).length;
  const rows = (buckets || []).map((b) => { const dayB = addDays(b.from, -1); const open = students.filter((s) => intelStatusAt(s, byStudent.get(s.id) || [], dayB) === true).length; const close = students.filter((s) => intelStatusAt(s, byStudent.get(s.id) || [], b.to > today ? today : b.to) === true).length;
    const joined = students.filter((s) => s.joiningDate >= b.from && s.joiningDate <= b.to).length; const gone = new Set(events.filter((e) => e.to !== 'active' && e.date >= b.from && e.date <= b.to).map((e) => e.studentId)).size;
    return { key: b.key, from: b.from, to: b.to, newAdmissions: joined, discontinued: gone, activeAtStart: open, activeAtEnd: close, retentionPct: open > 0 ? Math.round(((open - Math.min(gone, open)) / open) * 1000) / 10 : null }; });
  return { registered: students.length, active, inactive, archived, discontinuedNow: inactive + archived, undatedDiscontinued: undated,
    newAdmissions: newAdm, discontinuedInPeriod: leftAll, activeAtStart: startCount, activeAtEnd: endCount,
    retentionPct: startCount > 0 ? Math.round(((startCount - leftFromStart) / startCount) * 1000) / 10 : null, dropoutPct: startCount > 0 ? Math.round((leftFromStart / startCount) * 1000) / 10 : null,
    growthPct: startCount > 0 ? Math.round(((endCount - startCount) / startCount) * 1000) / 10 : null, avgEnrolmentDays: durN ? Math.round(durDays / durN) : null,
    classes, gender, genderRecorded: gender.male + gender.female + gender.other, trend: rows, left, capacity: { active, limit: limit || 0, usedPct: limit > 0 ? Math.round((active / limit) * 1000) / 10 : null } };
}
// One card per class (generated from the centre's own class list) and one row per batch.
function intelClassBatch({ classNames, students, batches, teachers, classFees, feeClasses, feeBatches, attendance, exams, marks }) {
  const active = students.filter((s) => s.status === 'active'); const tName = Object.fromEntries(teachers.map((t) => [t.id, t.name]));
  const attBy = (key) => { const m = {}; for (const a of attendance) { const k = key(a); if (!k) continue; const e = m[k] || (m[k] = { p: 0, t: 0 }); e.t++; if (a.status === 'present' || a.status === 'late') e.p++; } return m; };
  const batchOfId = Object.fromEntries(batches.map((b) => [b.id, b])); const attBatch = attBy((a) => a.batchId); const attClass = attBy((a) => (batchOfId[a.batchId] || {}).className);
  const examOf = Object.fromEntries(exams.map((e) => [e.id, e])); const exBatch = {}; const exClass = {};
  for (const m of marks) { const e = examOf[m.examId]; if (!e || !(e.maxMarks > 0) || typeof m.marks !== 'number') continue; const pctv = (m.marks / e.maxMarks) * 100; const b = exBatch[e.batchId] || (exBatch[e.batchId] = { s: 0, n: 0 }); b.s += pctv; b.n++; const c = exClass[(batchOfId[e.batchId] || {}).className] || (exClass[(batchOfId[e.batchId] || {}).className] = { s: 0, n: 0 }); c.s += pctv; c.n++; }
  const avg = (x) => (x && x.n ? Math.round((x.s / x.n) * 10) / 10 : null); const att = (x) => (x && x.t ? Math.round((x.p / x.t) * 1000) / 10 : null);
  const names = [...classNames]; for (const s of active) if (s.className && !names.includes(s.className)) names.push(s.className); for (const b of batches) if (b.className && !names.includes(b.className)) names.push(b.className);
  const fc = Object.fromEntries(feeClasses.map((c) => [c.className, c])); const fb = Object.fromEntries(feeBatches.map((c) => [c.className, c]));
  const classes = names.map((name) => { const bl = batches.filter((b) => b.className === name && b.status !== 'inactive'); const tIds = new Set(); for (const b of bl) for (const id of b.teacherIds || []) tIds.add(id); for (const t of teachers) if ((t.classes || []).includes(name) && t.status !== 'inactive') tIds.add(t.id);
    const subjects = new Set(); for (const b of bl) for (const x of b.subjects || []) subjects.add(x); const f = fc[name] || {};
    return { className: name, configured: classNames.includes(name), students: active.filter((s) => s.className === name).length, batches: bl.map((b) => ({ id: b.id, name: b.name })), teachers: [...tIds].map((id) => tName[id] || 'Teacher'), subjects: [...subjects],
      monthlyFeePaise: (classFees || {})[name] || 0, expectedPaise: f.billedPaise || 0, collectedPaise: f.collectedPaise || 0, pendingPaise: f.pendingPaise || 0, overduePaise: f.overduePaise || 0, efficiency: f.efficiency === undefined ? null : f.efficiency,
      paid: f.paid || 0, partial: f.partial || 0, unpaid: f.unpaid || 0, attendancePct: att(attClass[name]), examAvgPct: avg(exClass[name]) }; });
  const bRows = batches.filter((b) => b.status !== 'inactive').map((b) => { const f = fb[b.id] || {}; const n = active.filter((s) => s.batchId === b.id).length; const cap = b.capacity > 0 ? b.capacity : null;
    return { id: b.id, name: b.name, className: b.className, subjects: b.subjects || [], teachers: (b.teacherIds || []).map((id) => tName[id] || 'Teacher'), students: n, capacity: cap, utilisationPct: cap ? Math.round((n / cap) * 1000) / 10 : null, feePaise: b.feePaise || 0,
      expectedPaise: f.billedPaise || 0, collectedPaise: f.collectedPaise || 0, pendingPaise: f.pendingPaise || 0, efficiency: f.efficiency === undefined ? null : f.efficiency, attendancePct: att(attBatch[b.id]), examAvgPct: avg(exBatch[b.id]) }; });
  return { classes, batches: bRows };
}
// ---- Phase 3: attendance, academics, teachers and operations ----
const intelQuant = (sorted, q) => { if (!sorted.length) return null; const p = (sorted.length - 1) * q; const lo = Math.floor(p); const hi = Math.ceil(p); return Math.round((sorted[lo] + (sorted[hi] - sorted[lo]) * (p - lo)) * 10) / 10; };
const intelRate = (p, l, a) => (p + l + a > 0 ? Math.round(((p + l) / (p + l + a)) * 1000) / 10 : null);
// Attendance. Only marked records count; an unmarked day is never an absence. Approved leave ("excused") is shown separately and left out of the rate.
function intelAttendance({ records, students, events, from, to, buckets }) {
  const evOf = new Map(); for (const e of [...events].sort((a, b) => (a.date < b.date ? -1 : 1))) (evOf.get(e.studentId) || evOf.set(e.studentId, []).get(e.studentId)).push(e);
  const sOf = new Map(students.map((s) => [s.id, s])); const seen = new Set(); const kept = [];
  for (const r of records) { const k = r.date + '|' + r.batchId + '|' + r.studentId; if (seen.has(k)) continue; seen.add(k); const s = sOf.get(r.studentId); if (!s || r.date < from || r.date > to) continue; if (intelStatusAt(s, evOf.get(s.id) || [], r.date) === false) continue; if (!['present', 'absent', 'late', 'excused'].includes(r.status)) continue; kept.push(r); }
  const tot = { present: 0, absent: 0, late: 0, excused: 0 }; const by = (keyf) => { const m = new Map(); for (const r of kept) { const k = keyf(r); if (!k) continue; const e = m.get(k) || m.set(k, { present: 0, absent: 0, late: 0, excused: 0 }).get(k); e[r.status]++; } return m; };
  for (const r of kept) tot[r.status]++;
  const wd = (d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(d + 'T00:00:00Z').getUTCDay()];
  const withRate = (m) => [...m.entries()].map(([key, c]) => ({ key, ...c, marked: c.present + c.absent + c.late + c.excused, ratePct: intelRate(c.present, c.late, c.absent) }));
  const byDate = withRate(by((r) => r.date)).sort((a, b) => (a.key < b.key ? -1 : 1)); const byClass = withRate(by((r) => (sOf.get(r.studentId) || {}).className)).sort((a, b) => (a.key < b.key ? -1 : 1)); const byBatch = withRate(by((r) => r.batchId));
  const heat = {}; for (const r of kept) { const cn = (sOf.get(r.studentId) || {}).className || 'Unknown'; const e = ((heat[cn] = heat[cn] || {})[wd(r.date)] = (heat[cn] || {})[wd(r.date)] || { p: 0, l: 0, a: 0 }); if (r.status === 'present') e.p++; else if (r.status === 'late') e.l++; else if (r.status === 'absent') e.a++; }
  const heatRows = Object.entries(heat).map(([className, days]) => ({ className, days: Object.fromEntries(Object.entries(days).map(([d, c]) => [d, intelRate(c.p, c.l, c.a)])) }));
  const trend = (buckets || []).map((b) => { const c = { present: 0, absent: 0, late: 0, excused: 0 }; for (const r of kept) if (r.date >= b.from && r.date <= b.to) c[r.status]++; return { key: b.key, from: b.from, to: b.to, ...c, ratePct: intelRate(c.present, c.late, c.absent) }; });
  // Per student: absences, and the longest and the current run of absences over the days the student was marked.
  const perStudent = new Map(); for (const r of [...kept].sort((a, b) => (a.date < b.date ? -1 : 1))) { const e = perStudent.get(r.studentId) || perStudent.set(r.studentId, { present: 0, absent: 0, late: 0, excused: 0, run: 0, maxRun: 0, lastAbsent: '' }).get(r.studentId); e[r.status]++;
    if (r.status === 'absent') { e.run++; e.maxRun = Math.max(e.maxRun, e.run); e.lastAbsent = r.date; } else if (r.status !== 'excused') e.run = 0; }
  const studentsOut = [...perStudent.entries()].map(([id, e]) => { const s = sOf.get(id); return { id, name: s.name, className: s.className, batchId: s.batchId, present: e.present, absent: e.absent, late: e.late, excused: e.excused, marked: e.present + e.absent + e.late + e.excused, ratePct: intelRate(e.present, e.late, e.absent), maxStreak: e.maxRun, currentStreak: e.run, lastAbsent: e.lastAbsent }; })
    .sort((a, b) => b.absent - a.absent || b.currentStreak - a.currentStreak).slice(0, 400);
  return { totals: { ...tot, marked: kept.length, ratePct: intelRate(tot.present, tot.late, tot.absent), days: new Set(kept.map((r) => r.date)).size }, byDate, byClass, byBatch, heat: heatRows, trend, students: studentsOut };
}
// Examinations. Marks become a percentage of each exam's own maximum. A pass needs a pass mark on the exam; without one the exam is left out of pass and fail.
function intelAcademic({ exams, marks, students, batches, today }) {
  const batchOf = Object.fromEntries(batches.map((b) => [b.id, b])); const sOf = new Map(students.map((s) => [s.id, s])); const byExam = new Map(); for (const m of marks) (byExam.get(m.examId) || byExam.set(m.examId, []).get(m.examId)).push(m);
  let pass = 0, fail = 0, noPass = 0; const subj = {}; const cls = {}; const stu = {}; const pcts = []; const examRows = [];
  for (const e of [...exams].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    const list = byExam.get(e.id) || []; const entered = list.filter((m) => typeof m.marks === 'number'); const absent = list.length - entered.length; const b = batchOf[e.batchId] || {}; const sub = e.subject || 'General'; const cn = b.className || 'Unknown'; let ep = 0, ef = 0, sum = 0;
    for (const m of entered) { const p = Math.round((m.marks / e.maxMarks) * 1000) / 10; pcts.push(p); sum += p; (subj[sub] = subj[sub] || []).push(p); (cls[cn] = cls[cn] || []).push(p); const t = stu[m.studentId] || (stu[m.studentId] = { s: 0, n: 0, first: null, last: null, list: [] }); t.s += p; t.n++; t.list.push({ date: e.date, p });
      if (e.passMarks > 0) { if (m.marks >= e.passMarks) ep++; else ef++; } }
    if (e.passMarks > 0) { pass += ep; fail += ef; } else noPass += entered.length;
    examRows.push({ id: e.id, name: e.name, date: e.date, subject: e.subject || '', className: cn, batchName: b.name || '', maxMarks: e.maxMarks, passMarks: e.passMarks > 0 ? e.passMarks : null, entered: entered.length, absent, avgPct: entered.length ? Math.round((sum / entered.length) * 10) / 10 : null, passed: e.passMarks > 0 ? ep : null, failed: e.passMarks > 0 ? ef : null, marksEntered: list.length > 0 });
  }
  const avg = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null); const box = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? { min: s[0], q1: intelQuant(s, 0.25), median: intelQuant(s, 0.5), q3: intelQuant(s, 0.75), max: s[s.length - 1], n: s.length } : null; };
  const bins = Array.from({ length: 10 }, (_, i) => ({ from: i * 10, to: i === 9 ? 100 : i * 10 + 9.9, count: 0 })); for (const p of pcts) bins[Math.min(9, Math.floor(p / 10))].count++;
  const studentsOut = Object.entries(stu).map(([id, t]) => { const s = sOf.get(id) || {}; return { id, name: s.name || 'Student', className: s.className || '', avgPct: Math.round((t.s / t.n) * 10) / 10, exams: t.n, status: s.status || '' }; }).sort((a, b) => b.avgPct - a.avgPct);
  const done = exams.filter((e) => e.date <= today).length; const months = {}; for (const r of examRows) if (r.avgPct !== null) (months[r.date.slice(0, 7)] = months[r.date.slice(0, 7)] || []).push(r.avgPct);
  return { exams: { total: exams.length, held: done, upcoming: exams.filter((e) => e.date > today).length, withMarks: examRows.filter((r) => r.entered > 0).length }, avgPct: avg(pcts), pass, fail, passPct: pass + fail ? Math.round((pass / (pass + fail)) * 1000) / 10 : null, failPct: pass + fail ? Math.round((fail / (pass + fail)) * 1000) / 10 : null, resultsWithoutPassMark: noPass,
    subjects: Object.entries(subj).map(([name, a]) => ({ name, avgPct: avg(a), n: a.length, box: box(a) })).sort((a, b) => b.avgPct - a.avgPct), classes: Object.entries(cls).map(([name, a]) => ({ name, avgPct: avg(a), n: a.length })).sort((a, b) => b.avgPct - a.avgPct),
    histogram: bins, students: studentsOut.slice(0, 600), examRows: examRows.slice(-120), trend: Object.entries(months).sort().map(([k, a]) => ({ key: k, avgPct: avg(a) })) };
}
// One report per teacher. A weekly timetable slot is a schedule, not proof a class happened: a class counts as "held" only where the batch has attendance marked on that date.
function intelTeachers({ teachers, batches, sessions, marked, students, dues, payments, from, to, today }) {
  const days = []; const end = to < today ? to : today; for (let d = from; d <= end; d = addDays(d, 1)) days.push(d);
  const wd = (d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(d + 'T00:00:00Z').getUTCDay()]; const hours = (s) => Math.max(0, (toMinutes(s.endTime) - toMinutes(s.startTime)) / 60);
  const act = students.filter((s) => s.status === 'active');
  return teachers.map((t) => { const bl = batches.filter((b) => (b.teacherIds || []).includes(t.id) && b.status !== 'inactive'); const ss = sessions.filter((s) => s.teacherId === t.id);
    let sched = 0, held = 0, notRec = 0, hSched = 0, hHeld = 0; for (const d of days) for (const s of ss) { if (s.weekday !== wd(d)) continue; sched++; hSched += hours(s); if (marked.has(s.batchId + '|' + d)) { held++; hHeld += hours(s); } else notRec++; }
    const batchIds = new Set([...bl.map((b) => b.id), ...ss.map((s) => s.batchId)]); const stu = act.filter((s) => batchIds.has(s.batchId)).length; const td = dues.filter((d) => d.teacherId === t.id); const tp = payments.filter((p) => p.teacherId === t.id && p.status === 'posted');
    return { id: t.id, name: t.name, status: t.status || 'active', mobile: t.mobile || '', subjects: t.subjects || [], classes: [...new Set([...(t.classes || []), ...bl.map((b) => b.className)])], batches: bl.map((b) => b.name),
      weeklySlots: ss.length, weeklyHours: Math.round(ss.reduce((a, s) => a + hours(s), 0) * 10) / 10, scheduledClasses: sched, heldClasses: held, notRecordedClasses: notRec, scheduledHours: Math.round(hSched * 10) / 10, confirmedHours: Math.round(hHeld * 10) / 10, students: stu,
      salaryPayablePaise: td.reduce((a, d) => a + (d.amountPaise || 0), 0), salaryPaidPaise: td.reduce((a, d) => a + (d.paidPaise || 0), 0), salaryPendingPaise: td.reduce((a, d) => a + (d.balancePaise || 0), 0),
      history: tp.sort((a, b) => (a.paidOn < b.paidOn ? 1 : -1)).slice(0, 12).map((p) => ({ paidOn: p.paidOn, amountPaise: p.amountPaise, method: p.method, receiptNo: p.receiptNo || '' })) }; });
}
// Today, conflicts, gaps and plan usage.
function intelOperations({ sessions, batches, teachers, exams, today, nowMin, markedToday, conflictsOf, limits, usage, teacherLimit, activeTeachers }) {
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(today + 'T00:00:00Z').getUTCDay()]; const bName = Object.fromEntries(batches.map((b) => [b.id, b.name])); const tName = Object.fromEntries(teachers.map((t) => [t.id, t.name]));
  const todayList = sessions.filter((s) => s.weekday === wd).sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime)).map((s) => { const held = markedToday.has(s.batchId); const over = toMinutes(s.endTime) <= nowMin; const on = toMinutes(s.startTime) <= nowMin && nowMin < toMinutes(s.endTime);
    return { id: s.id, batchName: bName[s.batchId] || '', teacherName: tName[s.teacherId] || '', subject: s.subject || '', room: s.room || '', startTime: s.startTime, endTime: s.endTime, state: held ? 'held' : over ? 'not-recorded' : on ? 'ongoing' : 'upcoming' }; });
  const confl = []; const seen = new Set(); for (const s of sessions) for (const c of conflictsOf(s, sessions)) { const k = [s.id, c.sessionId].sort().join('|') + c.type; if (seen.has(k)) continue; seen.add(k); const o = sessions.find((x) => x.id === c.sessionId) || {};
    confl.push({ type: c.type, weekday: s.weekday, a: (bName[s.batchId] || '') + ' ' + s.startTime + '–' + s.endTime, b: (bName[o.batchId] || '') + ' ' + o.startTime + '–' + o.endTime, who: c.type === 'teacher' ? tName[s.teacherId] || '' : s.room || '' }); }
  const activeBatches = batches.filter((b) => b.status !== 'inactive'); const scheduledBatch = new Set(sessions.map((s) => s.batchId)); const busyTeachers = new Set([...sessions.map((s) => s.teacherId), ...activeBatches.flatMap((b) => b.teacherIds || [])]);
  const LABEL = { activeStudents: 'Active students', batches: 'Batches', extraTeachers: 'Extra teachers', storageBytes: 'Storage' }; const rows = [];
  for (const k of Object.keys(limits || {})) { if (!(k in (usage || {})) || !(limits[k] > 0)) continue; const pctv = Math.round(((usage[k] || 0) / limits[k]) * 1000) / 10; rows.push({ key: k, label: LABEL[k] || k, used: usage[k] || 0, limit: limits[k], pct: pctv, level: pctv >= 100 ? 100 : pctv >= 90 ? 90 : pctv >= 80 ? 80 : 0 }); }
  if (teacherLimit > 0) { const pctv = Math.round((activeTeachers / teacherLimit) * 1000) / 10; rows.push({ key: 'teachers', label: 'Teachers', used: activeTeachers, limit: teacherLimit, pct: pctv, level: pctv >= 100 ? 100 : pctv >= 90 ? 90 : pctv >= 80 ? 80 : 0 }); }
  return { today, weekday: wd, todayList, heldToday: todayList.filter((x) => x.state === 'held').length, conflicts: confl, upcomingExams: exams.filter((e) => e.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 10),
    unassignedBatches: activeBatches.filter((b) => !(b.teacherIds || []).length).map((b) => ({ id: b.id, name: b.name, className: b.className })), unscheduledBatches: activeBatches.filter((b) => !scheduledBatch.has(b.id)).map((b) => ({ id: b.id, name: b.name, className: b.className })),
    unassignedTeachers: teachers.filter((t) => t.status !== 'inactive' && !busyTeachers.has(t.id)).map((t) => ({ id: t.id, name: t.name })), usage: rows };
}
// ---- Phase 4: smart insights and forecasts (rule based, no AI, nothing is written here) ----
const INSIGHT_DEFAULTS = { collectionTargetPct: 85, capacityWarnPct: 85, absentTimes: 3, absentWindowDays: 30, attendanceDropPts: 5, expenseRisePct: 20, dueRisePct: 10, passRateMinPct: 50, overdueDays: 60, salaryOverdueDays: 7 };
const INSIGHT_LIMITS = { collectionTargetPct: [10, 100], capacityWarnPct: [50, 100], absentTimes: [2, 15], absentWindowDays: [7, 90], attendanceDropPts: [1, 50], expenseRisePct: [5, 200], dueRisePct: [5, 200], passRateMinPct: [10, 100], overdueDays: [15, 365], salaryOverdueDays: [1, 60] };
function checkInsightSettings(raw) {
  const clean = { ...INSIGHT_DEFAULTS }; const errors = {}; const src = raw && typeof raw === 'object' ? raw : {};
  for (const k of Object.keys(INSIGHT_DEFAULTS)) { if (src[k] === undefined || src[k] === null || src[k] === '') continue; const v = Number(src[k]); const [lo, hi] = INSIGHT_LIMITS[k]; if (!Number.isInteger(v) || v < lo || v > hi) errors[k] = 'Enter a whole number from ' + lo + ' to ' + hi + '.'; else clean[k] = v; }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, clean };
}
const monthsBetween = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
// When might the student limit be reached? Needs at least 3 full months of admissions history; otherwise no estimate is given.
function intelCapacityForecast({ active, limit, joins, exits, today }) {
  const out = { active, limit: limit || 0, free: limit > 0 ? Math.max(0, limit - active) : null, netPerMonth: null, monthsToFull: null, fullBy: null, enough: false, reason: '', isEstimate: true };
  if (!(limit > 0)) { out.reason = 'No student limit is set for this centre.'; return out; }
  if (active >= limit) { out.enough = true; out.monthsToFull = 0; out.fullBy = today.slice(0, 7); out.reason = 'The limit is already reached.'; return out; }
  const dates = joins.filter(Boolean).sort(); const cur = today.slice(0, 7);
  if (!dates.length || monthsBetween(dates[0].slice(0, 7), cur) < 3) { out.reason = 'Not enough history yet. An estimate needs at least 3 full months of admissions.'; return out; }
  const span = Math.min(6, monthsBetween(dates[0].slice(0, 7), cur)); let start = cur; for (let i = 0; i < span; i++) { const y = Number(start.slice(0, 4)); const m = Number(start.slice(5, 7)); start = m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'); }
  const inWin = (d) => d && d.slice(0, 7) >= start && d.slice(0, 7) < cur; const net = (joins.filter(inWin).length - exits.filter(inWin).length) / span;
  out.enough = true; out.netPerMonth = Math.round(net * 10) / 10;
  if (net <= 0) { out.reason = 'Enrolment is not growing, so the limit is not expected to be reached.'; return out; }
  const months = (limit - active) / net; out.monthsToFull = Math.round(months * 10) / 10;
  const y = Number(cur.slice(0, 4)); const m = Number(cur.slice(5, 7)) - 1 + Math.ceil(months); out.fullBy = (y + Math.floor(m / 12)) + '-' + String((m % 12) + 1).padStart(2, '0');
  out.reason = 'Based on average net admissions of ' + out.netPerMonth + ' a month over the last ' + span + ' months.'; return out;
}
// Students with repeated absences in the window. Excused leave is not counted.
function intelAbsentStudents(records, today, windowDays, minTimes) {
  const from = addDays(today, -(windowDays - 1)); const by = new Map();
  for (const r of records) { if (r.status !== 'absent' || r.date < from || r.date > today) continue; const e = by.get(r.studentId) || { studentId: r.studentId, absences: 0, lastDate: '' }; e.absences++; if (r.date > e.lastDate) e.lastDate = r.date; by.set(r.studentId, e); }
  return [...by.values()].filter((e) => e.absences >= minTimes).sort((a, b) => b.absences - a.absences || (a.lastDate < b.lastDate ? 1 : -1));
}
// Attendance of the last 14 days against the 14 days before. Both windows need at least 30 marked records.
function intelAttendanceShift(records, today) {
  const a0 = addDays(today, -13); const b1 = addDays(today, -14); const b0 = addDays(today, -27); const w = (from, to) => { let p = 0, n = 0; for (const r of records) { if (r.date < from || r.date > to || r.status === 'excused') continue; n++; if (r.status === 'present' || r.status === 'late') p++; } return { n, rate: n ? Math.round((p / n) * 1000) / 10 : null }; };
  const recent = w(a0, today); const prior = w(b0, b1); const enough = recent.n >= 30 && prior.n >= 30;
  return { recentRate: recent.rate, priorRate: prior.rate, recentN: recent.n, priorN: prior.n, enough, dropPts: enough ? Math.round((prior.rate - recent.rate) * 10) / 10 : null };
}
// Recent exams with a pass mark whose pass rate is under the target.
function intelExamAlerts({ exams, marks, today, minPct, windowDays }) {
  const from = addDays(today, -windowDays); const out = [];
  for (const e of exams) { if (!(e.passMarks >= 0) || e.passMarks === undefined || e.passMarks === null || e.date > today || e.date < from) continue; const mine = marks.filter((x) => x.examId === e.id && typeof x.marks === 'number'); if (mine.length < 5) continue; const pass = mine.filter((x) => x.marks >= e.passMarks).length; const rate = Math.round((pass / mine.length) * 1000) / 10; if (rate < minPct) out.push({ examId: e.id, name: e.name, date: e.date, batchName: e.batchName || '', passRatePct: rate, graded: mine.length }); }
  return out.sort((a, b) => a.passRatePct - b.passRatePct);
}
// Oldest and largest dues, per student. Ranked by amount owed.
function intelAgeingStudents(open, today, grace, nameOf, classOf) {
  const by = new Map(); for (const c of open) { const bal = intelNet(c) - intelPaid(c); if (bal <= 0) continue; const e = by.get(c.studentId) || { studentId: c.studentId, balancePaise: 0, oldestDue: c.dueDate, charges: 0 }; e.balancePaise += bal; e.charges++; if (c.dueDate < e.oldestDue) e.oldestDue = c.dueDate; by.set(c.studentId, e); }
  return [...by.values()].map((e) => ({ ...e, name: nameOf[e.studentId] || 'Student', className: classOf[e.studentId] || '', daysLate: Math.max(0, daysBetween(today, addDays(e.oldestDue, Math.max(0, grace | 0)))) })).sort((a, b) => b.balancePaise - a.balancePaise).slice(0, 15);
}
// Students worth a friendly follow-up. This is a list of facts for a conversation, not a score or a label.
function intelRetentionList({ students, absent, owing, settings }) {
  const sOf = Object.fromEntries(students.map((s) => [s.id, s])); const map = new Map();
  const add = (id, reason) => { const s = sOf[id]; if (!s || s.status !== 'active') return; const e = map.get(id) || { studentId: id, name: s.name, className: s.className, reasons: [] }; e.reasons.push(reason); map.set(id, e); };
  for (const a of absent) add(a.studentId, 'Absent ' + a.absences + ' times in the last ' + settings.absentWindowDays + ' days (last on ' + a.lastDate + ')');
  for (const o of owing) if (o.daysLate >= settings.overdueDays) add(o.studentId, 'Fees unpaid for ' + o.daysLate + ' days');
  return [...map.values()].sort((a, b) => b.reasons.length - a.reasons.length || (a.name < b.name ? -1 : 1)).slice(0, 50);
}
const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };
const rs = (p) => '₹' + (Math.round(p) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 });
const INSIGHT_CATEGORIES = { financial: 'Financial alerts', teacher: 'Teacher assignment alerts', attendance: 'Attendance alerts', academic: 'Academic alerts', capacity: 'Subscription capacity alerts', operational: 'Operational alerts' };
// A class has a teacher when ANY authoritative record says so: a batch of that class with teachers, a timetable session of such a batch with a teacher, or a teacher whose classes include it.
function intelClassesWithoutTeacher({ students, batches, sessions, teachers }) {
  const liveTeachers = new Set(teachers.filter((t) => t.status !== 'inactive').map((t) => t.id)); const batchesOf = {}; for (const b of batches) { if (b.status === 'inactive' || b.status === 'archived') continue; (batchesOf[b.className] = batchesOf[b.className] || []).push(b); }
  const out = [];
  for (const cn of [...new Set(students.filter((s) => s.status === 'active').map((s) => s.className).filter(Boolean))].sort((x, y) => String(x).localeCompare(String(y), 'en', { numeric: true }))) {
    const mine = batchesOf[cn] || []; const ids = new Set(mine.map((b) => b.id));
    const viaBatch = mine.some((b) => [...(b.teacherIds || []), ...(b.teacherId ? [b.teacherId] : [])].some((t) => liveTeachers.has(t))); const viaSession = sessions.some((x) => ids.has(x.batchId) && liveTeachers.has(x.teacherId)); const viaTeacher = teachers.some((t) => t.status !== 'inactive' && (t.classes || []).includes(cn));
    if (!viaBatch && !viaSession && !viaTeacher) out.push(cn);
  }
  return out;
}
// Last six closed months: fees billed, cash collected, money paid out and the share of billed fees paid. Used for the trend lines and the forecast.
function intelHistorySeries({ cycles, charges, parts, today, grace }) {
  const rows = foldSeries(cycles, parts).rows;
  return cycles.map((cy) => { const monthly = charges.filter((x) => x.cycle === cy && (x.kind || 'monthly') === 'monthly'); const f = intelFees(monthly, today, grace); const r = rows.find((x) => x.cycle === cy) || {};
    return { cycle: cy, billedPaise: f.billedPaise, collectedPaise: r.feesPaise || 0, outPaise: r.outPaise || 0, efficiency: f.efficiency, hasData: f.billedPaise > 0 || (r.feesPaise || 0) > 0 || (r.outPaise || 0) > 0 }; });
}
// One row for each student, found by student ID (never by name): what is owed, since when, the last payment, and why a friendly follow-up may help.
function intelFollowUps({ students, batches, open, absent, lastPay, today, grace, settings }) {
  const sOf = Object.fromEntries(students.map((s) => [s.id, s])); const bName = Object.fromEntries(batches.map((b) => [b.id, b.name])); const by = new Map();
  for (const c of open) { const bal = intelNet(c) - intelPaid(c); if (bal <= 0 || !sOf[c.studentId]) continue; const e = by.get(c.studentId) || { charges: [], total: 0 }; e.total += bal; e.charges.push({ id: c.id, cycle: c.cycle || '', kind: c.kind || 'monthly', dueDate: c.dueDate, balancePaise: bal, daysLate: Math.max(0, daysBetween(today, addDays(c.dueDate, Math.max(0, grace | 0)))) }); by.set(c.studentId, e); }
  const abs = Object.fromEntries(absent.map((a) => [a.studentId, a])); const ids = new Set([...by.keys(), ...Object.keys(abs)]); const rows = [];
  for (const id of ids) { const s = sOf[id]; if (!s || s.status !== 'active') continue; const e = by.get(id) || { charges: [], total: 0 }; const ch = e.charges.sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1)); const oldest = ch.length ? ch[0] : null; const days = oldest ? oldest.daysLate : 0; const reasons = [];
    if (abs[id]) reasons.push('Absent ' + abs[id].absences + ' times in the last ' + settings.absentWindowDays + ' days'); if (days >= settings.overdueDays) reasons.push('Fees unpaid for ' + days + ' days');
    if (!reasons.length) continue; rows.push({ studentId: id, name: s.name, className: s.className, batchName: bName[s.batchId] || '', outstandingPaise: e.total, oldestDue: oldest ? oldest.dueDate : '', daysOverdue: days, unpaidCharges: ch.length, lastPaymentDate: lastPay[id] || '', reasons, charges: ch.slice(0, 12) }); }
  return rows.sort((a, b) => b.outstandingPaise - a.outstandingPaise || (a.name < b.name ? -1 : 1)).slice(0, 300);
}
// The rules engine. Related alerts are grouped into one card with the affected items listed inside it.
function intelInsights(f) {
  const s = f.settings; const out = []; const cy = f.today.slice(0, 7);
  const add = (key, category, title, explanation, metric, priority, action, link, items) => out.push({ key: key + ':' + cy, rule: key, category, title, explanation, metric, priority, date: f.today, action, link, items: items || [] });
  const plural = (n, a, b) => (n === 1 ? a : b);
  if (f.collectionPct !== null && f.collectionPct !== undefined && f.collectionBilled > 0 && f.collectionPct < s.collectionTargetPct) add('collection-low', 'financial', 'Fee collection is below your target', 'This month ' + f.collectionPct + '% of the monthly fees billed so far have been paid. Your target is ' + s.collectionTargetPct + '%.', { label: 'Collected this month', value: f.collectionPct + '% of ' + s.collectionTargetPct + '% target' }, f.collectionPct < s.collectionTargetPct - 20 ? 'high' : 'medium', 'Open Fees and follow up with families who have not paid.', 'Fees');
  if (f.dues && f.dues.length === 2 && f.dues[1].unpaidPaise > 0 && f.dues[0].unpaidPaise > 0) { const rise = Math.round(((f.dues[1].unpaidPaise - f.dues[0].unpaidPaise) / f.dues[0].unpaidPaise) * 100); if (rise >= s.dueRisePct) add('dues-rising', 'financial', 'Unpaid fees are increasing', 'Fees still unpaid from ' + f.dues[1].cycle + ' are ' + rise + '% more than those still unpaid from ' + f.dues[0].cycle + '.', { label: 'Unpaid from ' + f.dues[1].cycle, value: rs(f.dues[1].unpaidPaise) + ' (was ' + rs(f.dues[0].unpaidPaise) + ')' }, 'medium', 'Review the pending list in Fees and set reminders.', 'Fees'); }
  if (f.out && f.out.length === 2 && f.out[0].outPaise > 0 && f.out[1].outPaise > 0) { const rise = Math.round(((f.out[1].outPaise - f.out[0].outPaise) / f.out[0].outPaise) * 100); if (rise >= s.expenseRisePct) add('expenses-up', 'financial', 'Spending went up compared with the month before', 'Money paid out in ' + f.out[1].cycle + ' was ' + rise + '% more than in ' + f.out[0].cycle + '.', { label: 'Money paid out ' + f.out[1].cycle, value: rs(f.out[1].outPaise) + ' (was ' + rs(f.out[0].outPaise) + ')' }, rise >= s.expenseRisePct * 2 ? 'high' : 'medium', 'Check the largest expense categories in Expenses.', 'Expenses'); }
  if (f.salary && f.salary.count > 0) { const late = f.salary.overdueCount; add('salary-pending', 'financial', 'Teacher salaries are pending', f.salary.count + ' salary ' + plural(f.salary.count, 'payment is', 'payments are') + ' still to be paid' + (late ? ', ' + late + ' from an earlier month' : '') + '.', { label: 'Salary still owed', value: rs(f.salary.totalPaise) }, late ? 'high' : 'medium', 'Open Teachers and record the salary payments.', 'Teachers'); }
  if (f.cash && f.cash.outPaise > f.cash.inPaise && f.cash.outPaise > 0) add('cash-out-over-in', 'financial', 'Cash paid out is more than cash received', 'This month cash payments were ' + rs(f.cash.outPaise) + ' and cash receipts were ' + rs(f.cash.inPaise) + '. Only the cash method is compared.', { label: 'Cash shortfall', value: rs(f.cash.outPaise - f.cash.inPaise) }, 'medium', 'Check that cash expenses are recorded correctly and deposit cash if needed.', 'Expenses');
  if (f.forecast && f.forecast.projectedSurplusPaise !== null && f.forecast.projectedSurplusPaise < 0) add('forecast-short', 'financial', 'Next month\'s collections may not cover expenses', 'Estimate: ' + rs(f.forecast.projectedCollectionPaise) + ' expected in, ' + rs(f.forecast.projectedOutPaise) + ' expected out. This is an estimate from the last ' + f.forecast.historicMonths + ' months.', { label: 'Estimated gap', value: rs(-f.forecast.projectedSurplusPaise) }, 'high', 'Plan collections early and review the biggest expenses.', 'Fees');
  const noT = f.classesWithoutTeacher || []; if (noT.length) add('classes-no-teacher', 'teacher', noT.length + ' ' + plural(noT.length, 'class requires', 'classes require') + ' a teacher assignment', 'No active batch, timetable session or teacher record links a teacher to ' + (noT.length === 1 ? 'this class' : 'these classes') + '.', { label: 'Classes', value: String(noT.length) }, 'high', 'Assign a teacher to a batch of each class.', 'Batches', noT.map((c) => ({ label: c, detail: 'Has active students, no teacher found' })));
  const eb = f.emptyBatches || []; if (eb.length) add('batch-empty', 'operational', eb.length + ' ' + plural(eb.length, 'batch has', 'batches have') + ' no students', 'These active batches have nobody enrolled.', { label: 'Empty batches', value: String(eb.length) }, 'low', 'Assign students to these batches or archive them.', 'Batches', eb.map((b) => ({ label: b.name, detail: 'No active students' })));
  if (f.conflictCount > 0) add('timetable-conflict', 'operational', 'Timetable conflicts found', f.conflictCount + ' ' + plural(f.conflictCount, 'clash', 'clashes') + ' between teachers or rooms in the weekly timetable.', { label: 'Conflicts', value: String(f.conflictCount) }, 'high', 'Open the Timetable and move one of the clashing sessions.', 'Timetable');
  if (f.attendance && f.attendance.enough && f.attendance.dropPts >= s.attendanceDropPts) add('attendance-down', 'attendance', 'Attendance has declined', 'Attendance in the last 14 days was ' + f.attendance.recentRate + '%, against ' + f.attendance.priorRate + '% in the 14 days before.', { label: 'Change', value: '-' + f.attendance.dropPts + ' points' }, f.attendance.dropPts >= s.attendanceDropPts * 2 ? 'high' : 'medium', 'Look at the Attendance page to see which batches dropped.', 'Attendance');
  if (f.absentCount > 0) add('repeat-absence', 'attendance', f.absentCount + ' ' + plural(f.absentCount, 'student was', 'students were') + ' absent ' + s.absentTimes + ' or more times', 'Counted over the last ' + s.absentWindowDays + ' days. Excused leave is not counted.', { label: 'Students', value: String(f.absentCount) }, 'medium', 'Check the follow-up centre below and speak with the families.', 'Attendance');
  const ex = f.examAlerts || []; if (ex.length) add('exams-low-pass', 'academic', ex.length + ' ' + plural(ex.length, 'exam has', 'exams have') + ' a low pass rate', 'Fewer than ' + s.passRateMinPct + '% of graded students reached the pass mark.', { label: 'Lowest pass rate', value: ex[0].passRatePct + '%' }, ex[0].passRatePct < s.passRateMinPct / 2 ? 'high' : 'medium', 'Review the results in Examinations and plan extra help.', 'Examinations', ex.slice(0, 10).map((e) => ({ label: e.name + (e.batchName ? ' (' + e.batchName + ')' : ''), detail: e.passRatePct + '% passed of ' + e.graded + ' graded' })));
  const near = (f.usage || []).filter((u) => u.pct >= s.capacityWarnPct); if (near.length) add('limits-near', 'capacity', plural(near.length, 'A plan limit is', near.length + ' plan limits are') + ' nearly reached', 'Your plan allows a fixed number of each of these.', { label: 'Highest', value: Math.max(...near.map((u) => u.pct)) + '%' }, near.some((u) => u.pct >= 100) ? 'high' : 'medium', 'Open Settings to see the plan and its limits.', 'Settings', near.map((u) => ({ label: u.label, detail: u.used + ' of ' + u.limit + ' used (' + u.pct + '%)' })));
  const fb = f.fullBatches || []; if (fb.length) add('batches-full', 'capacity', fb.length + ' ' + plural(fb.length, 'batch is', 'batches are') + ' nearly full', 'Seats are almost all taken.', { label: 'Batches', value: String(fb.length) }, fb.some((b) => b.students >= b.capacity) ? 'medium' : 'low', 'Plan another batch or increase the seats.', 'Batches', fb.map((b) => ({ label: b.name, detail: b.students + ' of ' + b.capacity + ' seats taken' })));
  if (f.capacity && f.capacity.enough && f.capacity.monthsToFull !== null && f.capacity.monthsToFull > 0 && f.capacity.monthsToFull <= 6) add('capacity-estimate', 'capacity', 'Student limit may be reached in about ' + Math.ceil(f.capacity.monthsToFull) + ' months', 'Estimate: ' + f.capacity.reason, { label: 'Students', value: f.capacity.active + ' / ' + f.capacity.limit }, 'medium', 'Open Settings to see the plan and its limits.', 'Settings');
  return out.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || (a.rule < b.rule ? -1 : 1));
}
// ---- Phase 5: monthly summaries and their reconciliation with the live records ----
const SUMMARY_KEYS = ['feesPaise', 'otherIncomePaise', 'salariesPaise', 'expensesPaise', 'refundsPaise'];
function intelSummaryOf(parts, cycle) {
  const row = foldSeries([cycle], parts).rows[0]; const out = { cycle }; for (const k of SUMMARY_KEYS) out[k] = row[k] || 0;
  out.counts = { fees: parts.fees.filter((x) => String(x.date).slice(0, 7) === cycle).length, incomes: parts.incomes.filter((x) => String(x.date).slice(0, 7) === cycle).length, salaries: parts.salaries.filter((x) => String(x.date).slice(0, 7) === cycle).length, expenses: parts.expenses.filter((x) => String(x.date).slice(0, 7) === cycle).length, refunds: parts.refunds.filter((x) => String(x.date).slice(0, 7) === cycle).length };
  return out;
}
// 'match' when every total and count is equal, 'missing' when nothing is stored, 'differs' otherwise (for example after an old payment was reversed).
function intelSummaryCompare(live, stored) {
  if (!stored) return { status: 'missing', diffs: [] }; const diffs = [];
  for (const k of SUMMARY_KEYS) if ((stored[k] || 0) !== live[k]) diffs.push({ key: k, livePaise: live[k], storedPaise: stored[k] || 0 });
  for (const k of Object.keys(live.counts)) if (((stored.counts || {})[k] || 0) !== live.counts[k]) diffs.push({ key: 'count-' + k, livePaise: live.counts[k], storedPaise: (stored.counts || {})[k] || 0 });
  return { status: diffs.length ? 'differs' : 'match', diffs };
}
// --- intelligence rules end ---


// --- coaching rules begin (coaching extras: teachers, subjects, timetable, exams, notices, logo; pure code) ---
const TEACHER_ID = /^TC-[A-Z0-9]{6,20}$/; const SUBJECT_ID = /^SB-[A-Z0-9]{6,20}$/; const SESSION_ID = /^SS-[A-Z0-9]{6,20}$/; const EXAM_ID = /^EX-[A-Z0-9]{6,20}$/; const NOTICE_ID = /^AN-[A-Z0-9]{6,20}$/;
const MAX_COACHING_TEACHERS = 10; // a coaching centre can have up to 10 teachers on the free plan; teachers are records only, they do not log in
const MAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/; const PHONE_OK = /^\+?[0-9][0-9 -]{6,17}$/;
function checkTeacher(v) {
  const errors = {}; const c = {};
  cleanText(v, 'name', 'Teacher name', 2, 80, errors, c); cleanText(v, 'notes', 'Notes', 0, 200, errors, c);
  const email = typeof v.email === 'string' ? v.email.trim().toLowerCase() : '';
  if (email && (!MAIL.test(email) || email.length > 120)) errors.email = 'Enter a valid email address, or leave it empty.'; c.email = MAIL.test(email) ? email.slice(0, 120) : '';
  const mobile = typeof v.mobile === 'string' ? v.mobile.trim() : '';
  if (mobile && !PHONE_OK.test(mobile)) errors.mobile = 'Mobile must be a valid number.'; c.mobile = mobile.slice(0, 20);
  c.subjects = subjectList(v);
  // Qualifications: the highest degree, the teaching training the owner wants on record, and a few plain details.
  cleanText(v, 'highestQualification', 'Highest qualification', 0, 80, errors, c); cleanText(v, 'qualificationSubject', 'Subject of higher education', 0, 80, errors, c); cleanText(v, 'otherQualifications', 'Other qualifications', 0, 150, errors, c); cleanText(v, 'address', 'Address', 0, 200, errors, c);
  for (const k of ['deled', 'bed', 'med', 'tet']) c[k] = v[k] === true || v[k] === 'yes' || v[k] === 'on';
  const exp = v.experienceYears === undefined || v.experienceYears === null ? '' : String(v.experienceYears).trim();
  if (exp === '') c.experienceYears = null; else if (!/^[0-9]{1,2}$/.test(exp) || Number(exp) > 60) { errors.experienceYears = 'Enter the years of experience from 0 to 60.'; c.experienceYears = null; } else c.experienceYears = Number(exp);
  const jd = typeof v.joiningDate === 'string' ? v.joiningDate.trim() : '';
  if (jd && !validDate(jd)) errors.joiningDate = 'Enter a valid joining date.'; c.joiningDate = jd && validDate(jd) ? jd : '';
  return { ok: Object.keys(errors).length === 0, errors, clean: c };
}
// A teacher's profile picture: a small PNG, JPEG or WebP kept apart from the teacher record, so the teacher list stays light.
function checkPhoto(dataUrl, maxBytes = 520 * 1024) {
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return { error: 'Choose a PNG, JPEG or WebP picture.' };
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 100 || buf.length > maxBytes) return { error: 'The photo must be under ' + Math.round(maxBytes / 1024) + ' KB. Try a smaller picture.' };
  const head = buf.subarray(0, 12);
  const okMagic = m[1] === 'png' ? head.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) : m[1] === 'jpeg' ? head.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) : (head.subarray(0, 4).toString() === 'RIFF' && head.subarray(8, 12).toString() === 'WEBP');
  if (!okMagic) return { error: 'That file is not a real ' + m[1].toUpperCase() + ' picture.' };
  return { ok: true, mime: 'image/' + m[1], bytes: buf.length, dataUrl: String(dataUrl) };
}
function checkSubject(v) {
  const errors = {}; const c = {};
  cleanText(v, 'name', 'Subject name', 2, 40, errors, c); cleanText(v, 'code', 'Code', 0, 10, errors, c); c.code = c.code.toUpperCase();
  return { ok: Object.keys(errors).length === 0, errors, clean: c };
}
const toMinutes = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
function checkSession(v) {
  const errors = {}; const c = {};
  c.batchId = String(v.batchId || '').trim(); c.teacherId = String(v.teacherId || '').trim();
  if (!/^BT-[A-Z0-9]{6,20}$/.test(c.batchId)) errors.batchId = 'Choose a batch.'; if (!TEACHER_ID.test(c.teacherId)) errors.teacherId = 'Choose a teacher.';
  if (!WEEKDAYS.includes(v.weekday)) errors.weekday = 'Choose a day.'; c.weekday = v.weekday;
  c.startTime = String(v.startTime || ''); c.endTime = String(v.endTime || '');
  if (!validTime(c.startTime)) errors.startTime = 'Enter the start time.'; if (!validTime(c.endTime)) errors.endTime = 'Enter the end time.';
  if (!errors.startTime && !errors.endTime && c.endTime <= c.startTime) errors.endTime = 'The end time must be after the start time.';
  cleanText(v, 'room', 'Room', 0, 30, errors, c); cleanText(v, 'subject', 'Subject', 0, 40, errors, c);
  return { ok: Object.keys(errors).length === 0, errors, clean: c };
}
// Conflicts a new session would cause: the same teacher, or the same room, at an overlapping time on the same day.
function findSessionConflicts(s, existing, ownId = '') {
  const out = [];
  for (const e of existing) {
    if (e.id === ownId || e.weekday !== s.weekday) continue;
    if (!(toMinutes(s.startTime) < toMinutes(e.endTime) && toMinutes(e.startTime) < toMinutes(s.endTime))) continue;
    if (e.teacherId === s.teacherId) out.push({ type: 'teacher', sessionId: e.id, startTime: e.startTime, endTime: e.endTime });
    else if (s.room && e.room && e.room.toLowerCase() === s.room.toLowerCase()) out.push({ type: 'room', sessionId: e.id, startTime: e.startTime, endTime: e.endTime });
  }
  return out;
}
function checkExam(v) {
  const errors = {}; const c = {};
  cleanText(v, 'name', 'Exam name', 2, 80, errors, c); cleanText(v, 'subject', 'Subject', 0, 40, errors, c);
  c.batchId = String(v.batchId || '').trim(); if (!/^BT-[A-Z0-9]{6,20}$/.test(c.batchId)) errors.batchId = 'Choose a batch.';
  if (!validDate(v.date)) errors.date = 'Enter the exam date.'; c.date = String(v.date || '');
  const max = Number(v.maxMarks); if (!Number.isInteger(max) || max < 1 || max > 1000) errors.maxMarks = 'Maximum marks must be a whole number from 1 to 1000.'; c.maxMarks = Number.isInteger(max) ? max : 0;
  { const raw = v.passMarks === '' || v.passMarks == null ? 0 : Number(v.passMarks); if (!Number.isFinite(raw) || raw < 0 || raw > c.maxMarks) errors.passMarks = 'The pass mark must be from 0 to the maximum marks, or empty.'; c.passMarks = Number.isFinite(raw) && raw >= 0 && raw <= c.maxMarks ? raw : 0; }
  return { ok: Object.keys(errors).length === 0, errors, clean: c };
}
// Marks must be between 0 and the exam maximum. A blank mark means absent.
function checkMarks(entries, max) {
  if (!Array.isArray(entries) || !entries.length || entries.length > 300) return { error: 'Choose the students to mark.' };
  const seen = new Set(); const out = [];
  for (const e of entries) {
    const studentId = String((e || {}).studentId || ''); if (!STUDENT_ID_RE.test(studentId)) return { error: 'One of the rows is not valid.' };
    if (seen.has(studentId)) return { error: 'A student is listed twice.' }; seen.add(studentId);
    const raw = (e || {}).marks === null || (e || {}).marks === undefined ? '' : String((e || {}).marks).trim();
    if (raw === '') { out.push({ studentId, marks: null }); continue; }
    if (!/^[0-9]{1,4}(\.[0-9]{1,2})?$/.test(raw)) return { error: 'Marks must be a number, for example 42 or 42.5.' };
    const n = Number(raw); if (n < 0 || n > max) return { error: 'Marks must be from 0 to ' + max + '.' };
    out.push({ studentId, marks: n });
  }
  return { entries: out };
}
const STUDENT_ID_RE = /^ST-[A-Z0-9]{6,20}$/;
function checkNotice(v) {
  const errors = {}; const c = {};
  cleanText(v, 'title', 'Title', 3, 100, errors, c); cleanText(v, 'body', 'Message', 3, 1000, errors, c); c.pinned = v.pinned === true || v.pinned === 'on';
  return { ok: Object.keys(errors).length === 0, errors, clean: c };
}
// The centre logo is a small picture stored with the centre record (no file storage needed). PNG, JPEG or WebP, at most 100 KB.
function checkLogo(dataUrl) {
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return { error: 'Choose a PNG, JPEG or WebP picture.' };
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 100 || buf.length > 100 * 1024) return { error: 'The logo must be under 100 KB. Try a smaller picture.' };
  const head = buf.subarray(0, 12);
  const okMagic = m[1] === 'png' ? head.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) : m[1] === 'jpeg' ? head.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) : (head.subarray(0, 4).toString() === 'RIFF' && head.subarray(8, 12).toString() === 'WEBP');
  if (!okMagic) return { error: 'That file is not a real ' + m[1].toUpperCase() + ' picture.' };
  return { ok: true, mime: 'image/' + m[1], bytes: buf.length, dataUrl: String(dataUrl) };
}
// --- coaching rules end ---
// --- institution admin rules begin (Super Admin controls for tuition and coaching: pure code) ---
const ADMIN_FEATURE_KEYS = { tuition: ['attendance', 'reports'], coaching: ['attendance', 'reports', 'teachers', 'subjects', 'timetable', 'exams', 'announcements', 'logo'] };
const ADMIN_LIMIT_FIELDS = [['activeStudents', 'Active students', 0, 5000], ['extraTeachers', 'Extra teachers', 0, 50], ['batches', 'Batches', 0, 200], ['storageMB', 'Storage in MB', 1, 2000]];
const INACTIVE_DAYS = 30;
// Quotas the Super Admin may set. Whole numbers inside fixed bounds; storage is entered in MB and kept in bytes.
function checkLimits(v) {
  const errors = {}; const limits = {};
  for (const [key, label, min, max] of ADMIN_LIMIT_FIELDS) {
    const n = Number((v || {})[key]);
    if (!Number.isInteger(n) || n < min || n > max) { errors[key] = label + ' must be a whole number from ' + min + ' to ' + max + '.'; continue; }
    if (key === 'storageMB') limits.storageBytes = n * 1024 * 1024; else limits[key] = n;
  }
  return { ok: Object.keys(errors).length === 0, errors, limits };
}
const checkReason = (r) => { const t = typeof r === 'string' ? r.trim() : ''; return t.length >= 5 && t.length <= 300 ? { ok: true, reason: t } : { ok: false, error: 'Write the reason (5 to 300 characters). It is saved in the audit log.' }; };
// Changes do not need a reason (the owner works without distraction). A reason is still saved when one is typed; the change is always audited.
const checkReasonOptional = (r) => { const t = typeof r === 'string' ? r.trim() : ''; return t.length <= 300 ? { ok: true, reason: t || 'No reason given' } : { ok: false, error: 'The reason is too long (300 characters at most).' }; };
// Only the known switches for the type are kept, and only true or false.
function cleanFeatures(type, obj) {
  const out = {}; for (const k of ADMIN_FEATURE_KEYS[type] || []) out[k] = !obj || obj[k] !== false && obj[k] !== 'false' && obj[k] !== 0;
  return out;
}
// never: not signed in since this was tracked; active: seen within 30 days; inactive: not seen for 30 days.
function activityState(lastSeenMs, nowMs) {
  if (!lastSeenMs) return 'never';
  return nowMs - lastSeenMs <= INACTIVE_DAYS * 86400000 ? 'active' : 'inactive';
}
// Totals shown on the Super Admin page, kept separate for tuition and coaching.
function summarizeInstitutions(rows, nowMs) {
  const blank = () => ({ accounts: 0, active: 0, suspended: 0, activeNow: 0, inactive: 0, never: 0, students: 0, teachers: 0, batches: 0, storageBytes: 0, interested: 0, converted: 0 });
  const out = { tuition: blank(), coaching: blank() };
  for (const r of rows) {
    const t = out[r.type]; if (!t) continue;
    t.accounts += 1; if (r.status === 'active') t.active += 1; else t.suspended += 1;
    const st = activityState(r.lastSeenMs, nowMs); if (st === 'active') t.activeNow += 1; else if (st === 'inactive') t.inactive += 1; else t.never += 1;
    const u = r.usage || {}; t.students += u.activeStudents || 0; t.teachers += u.extraTeachers || 0; t.batches += u.batches || 0; t.storageBytes += u.storageBytes || 0;
    if (r.conversion === 'interested') t.interested += 1; if (r.conversion === 'converted') t.converted += 1;
  }
  return out;
}
// A rough size guide from the counters we keep, NOT a bill. About one record per student, one fee charge per student per month (assume 12 a year),
// payments, attendance days and the small records around them. The real bill comes only from Google Cloud Billing.
function estimateRecords(usage) {
  const u = usage || {}; const students = u.activeStudents || 0;
  const records = students * (1 + 12 + 12 + 60) + (u.batches || 0) * 2 + (u.extraTeachers || 0) * 2;
  return { records, approxBytes: records * 700 + (u.storageBytes || 0) };
}
const CONVERSION_STATES = ['none', 'interested', 'converted'];
// Free-to-paid upgrade (SA-180): the Super Admin moves one account to a paid plan by hand after money has been received outside the app. Pure checking only.
function upgradeInput(data) {
  const d = data && typeof data === 'object' ? data : {}; const target = d.target;
  if (target === 'free') return { ok: true, target: 'free' };
  if (target !== 'paid') return { ok: false, error: 'Choose paid or free.' };
  const c = checkLimits(d.limits); if (!c.ok) return { ok: false, error: Object.values(c.errors)[0], errors: c.errors };
  const price = Number(d.monthlyInr); if (d.monthlyInr === '' || d.monthlyInr === null || d.monthlyInr === undefined || !Number.isInteger(price) || price < 1 || price > 10000000) return { ok: false, error: 'The monthly price is a whole number of rupees from 1 to 10,000,000.' };
  const note = typeof d.paymentNote === 'string' ? d.paymentNote.trim().slice(0, 200) : ''; if (!note) return { ok: false, error: 'Write how the payment was received (for example cash, UPI, receipt number).' };
  return { ok: true, target: 'paid', limits: c.limits, monthlyInr: price, paymentNote: note };
}
// Cost forecast (SA-257, SA-260): what a number of active students would cost each month, worked out from the same record estimate and from assumptions the Super Admin can change.
// The prices are ASSUMED figures in rupees, not Google's bill; the screen says so.
const CF_DEFAULTS = { readsPerStudent: 300, writesPerStudent: 40, rupeesPer100kReads: 2.55, rupeesPer100kWrites: 7.65, rupeesPerGbMonth: 15.3 };
function costForecast(students, input) {
  const n = students === null || students === undefined || students === '' ? NaN : Number(students); if (!Number.isInteger(n) || n < 0 || n > 1000000) return { ok: false, error: 'Students must be a whole number from 0 to 1,000,000.' };
  const a = { ...CF_DEFAULTS }; const given = input && typeof input === 'object' ? input : {};
  for (const k of Object.keys(CF_DEFAULTS)) { if (given[k] === undefined || given[k] === null || given[k] === '') continue; const v = Number(given[k]); if (!Number.isFinite(v) || v < 0 || v > 1000000) return { ok: false, error: 'Each assumption must be a number from 0 to 1,000,000.' }; a[k] = v; }
  const e = estimateRecords({ activeStudents: n }); const reads = n * a.readsPerStudent; const writes = n * a.writesPerStudent; const gb = e.approxBytes / 1073741824;
  const r2 = (v) => Math.round(v * 100) / 100; const cost = { reads: r2(reads / 100000 * a.rupeesPer100kReads), writes: r2(writes / 100000 * a.rupeesPer100kWrites), storage: r2(gb * a.rupeesPerGbMonth) };
  const total = r2(cost.reads + cost.writes + cost.storage);
  return { ok: true, students: n, records: e.records, approxBytes: e.approxBytes, reads, writes, monthlyInr: { ...cost, total }, perStudentInr: n > 0 ? r2(total / n) : 0, assumptions: a };
}
// --- institution admin rules end ---

exports.reserveSchoolId = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid } = await requirePlatformAdmin(request);
  const d = request.data || {};
  const draftId = text(d.draftId, 40);
  if (!DRAFT_ID.test(draftId)) throw new HttpsError('invalid-argument', 'Unknown draft.');
  const name = text(d.name, 120);
  const wanted = text(d.wanted, 30).toLowerCase();
  if (!name && !wanted) throw new HttpsError('invalid-argument', 'Enter the school name first.');
  if (wanted && !NEW_SCHOOL_ID.test(wanted)) throw new HttpsError('invalid-argument', 'Use 3 to 30 lowercase letters, numbers or dashes, starting with a letter.');
  const draftRef = db.doc('onboardingDrafts/' + draftId);
  const base = wanted || slugifySchoolName(name);
  const candidates = wanted ? [wanted] : [base, ...Array.from({ length: 98 }, (_, i) => (base.slice(0, 30 - String(i + 2).length - 1) + '-' + (i + 2)))];
  return db.runTransaction(async (tx) => {
    const draft = await tx.get(draftRef);
    if (!draft.exists || draft.data().status !== 'draft') throw new HttpsError('failed-precondition', 'This draft is not open.');
    const mine = draft.data().schoolId;
    // The ID is stable once held. It changes only when the admin asks for a different one (wanted).
    if (mine && !wanted) return { schoolId: mine, reused: true };
    for (const id of candidates) {
      if (RESERVED_SCHOOL_IDS.includes(id)) { if (wanted) throw new HttpsError('already-exists', 'That school ID is reserved.'); continue; }
      const [school, hold] = await Promise.all([tx.get(db.doc('schools/' + id)), tx.get(db.doc('schoolReservations/' + id))]);
      const heldByOther = hold.exists && hold.data().draftId !== draftId && hold.data().status !== 'released';
      if (school.exists || heldByOther) { if (wanted) throw new HttpsError('already-exists', 'That school ID is already used.'); continue; }
      if (mine && mine !== id) tx.set(db.doc('schoolReservations/' + mine), { status: 'released', releasedAt: Timestamp.now() }, { merge: true });
      tx.set(db.doc('schoolReservations/' + id), { draftId, by: uid, name, status: 'reserved', at: Timestamp.now() });
      tx.update(draftRef, { schoolId: id });
      return { schoolId: id, reused: false };
    }
    throw new HttpsError('already-exists', 'Could not find a free school ID. Type one yourself.');
  });
});

exports.checkSchoolDuplicates = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const d = request.data || {};
  const name = normalName(text(d.name, 120));
  const town = text(d.town, 80).toLowerCase();
  const udise = text(d.udise, 20).replace(/\s/g, '');
  const affiliation = text(d.affiliation, 40).toLowerCase();
  const found = [];
  const schools = await db.collection('schools').limit(1000).get();
  for (const s of schools.docs) {
    const x = s.data();
    const reg = (await db.doc('schools/' + s.id + '/registration/main').get()).data() || {};
    const otherName = normalName(x.name);
    const why = [];
    if (udise && reg.udise && String(reg.udise).replace(/\s/g, '') === udise) why.push('same UDISE+ code');
    if (affiliation && reg.affiliationNo && String(reg.affiliationNo).toLowerCase() === affiliation) why.push('same affiliation number');
    if (name && otherName && name === otherName) why.push('same name');
    else if (name && otherName && town && (name.includes(otherName) || otherName.includes(name)) && (String(x.address || '').toLowerCase().includes(town) || String(reg.town || '').toLowerCase() === town)) why.push('similar name in the same place');
    if (why.length) found.push({ id: s.id, name: x.name, reason: why.join(', ') });
  }
  return { matches: found.slice(0, 10) };
});

const draftView = (id, d) => ({ id, status: d.status, step: d.step, revision: d.revision, values: d.values || {}, schoolId: d.schoolId || '',
  files: Object.fromEntries(Object.entries(d.files || {}).map(([slot, f]) => [slot, { name: f.name, size: f.size, type: f.type }])),
  subdomain: d.subdomain || '', domainStatus: d.domainStatus || '',
  updatedAt: d.updatedAt ? d.updatedAt.toMillis() : 0, createdAt: d.createdAt ? d.createdAt.toMillis() : 0 });

exports.saveOnboardingDraft = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid } = await requirePlatformAdmin(request);
  const d = request.data || {};
  const draftId = text(d.draftId, 40);
  if (!DRAFT_ID.test(draftId)) throw new HttpsError('invalid-argument', 'Unknown draft.');
  const step = Number(d.step);
  if (!Number.isInteger(step) || step < 0 || step > 19) throw new HttpsError('invalid-argument', 'Unknown step.');
  const expected = Number(d.revision);
  if (!Number.isInteger(expected) || expected < 0) throw new HttpsError('invalid-argument', 'Unknown revision.');
  const values = cleanDraftValues(d.values);
  if (expected === 0 && !(await onboardingEnabled())) throw new HttpsError('failed-precondition', 'New registrations are switched off at the moment. Turn them on from the Register a school page.');
  const ref = db.doc('onboardingDrafts/' + draftId);
  return db.runTransaction(async (tx) => {
    const found = await tx.get(ref);
    const now = Timestamp.now();
    if (!found.exists) {
      if (expected !== 0) throw new HttpsError('not-found', 'That draft no longer exists.');
      tx.set(ref, { schemaVersion: 1, createdBy: uid, createdAt: now, updatedAt: now, revision: 1, status: 'draft', step, values });
      return { revision: 1 };
    }
    const current = found.data();
    if (current.status !== 'draft') throw new HttpsError('failed-precondition', 'This registration is already finished.');
    if (current.revision !== expected) throw new HttpsError('aborted', 'This draft was changed in another tab or window. Reload the page.');
    tx.update(ref, { values, step, revision: expected + 1, updatedAt: now });
    return { revision: expected + 1 };
  });
});

exports.getOnboardingDraft = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const draftId = text((request.data || {}).draftId, 40);
  if (!DRAFT_ID.test(draftId)) throw new HttpsError('invalid-argument', 'Unknown draft.');
  const found = await db.doc('onboardingDrafts/' + draftId).get();
  return found.exists ? { exists: true, draft: draftView(found.id, found.data()) } : { exists: false };
});

exports.listOnboardingDrafts = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const found = await db.collection('onboardingDrafts').where('status', '==', 'draft').limit(100).get();
  return { drafts: found.docs.map((x) => draftView(x.id, x.data())).sort((a, b) => b.updatedAt - a.updatedAt) };
});

exports.deleteOnboardingDraft = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const draftId = text((request.data || {}).draftId, 40);
  if (!DRAFT_ID.test(draftId)) throw new HttpsError('invalid-argument', 'Unknown draft.');
  const ref = db.doc('onboardingDrafts/' + draftId);
  await db.runTransaction(async (tx) => {
    const found = await tx.get(ref);
    if (found.exists && found.data().status !== 'draft') throw new HttpsError('failed-precondition', 'A finished registration cannot be deleted.');
    if (found.exists) {
      const hold = found.data().schoolId;
      if (hold) tx.set(db.doc('schoolReservations/' + hold), { status: 'released', releasedAt: Timestamp.now() }, { merge: true });
      const sub = found.data().subdomain;
      if (sub) tx.set(db.doc('subdomainReservations/' + sub), { status: 'released', releasedAt: Timestamp.now() }, { merge: true });
      tx.delete(ref);
    }
  });
  await deleteDraftFiles(draftId);
  return { ok: true };
});

// ----- Mark 4: price quote, owner consent and activation (all checked on the server) -----
exports.quoteSubscription = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const d = request.data || {};
  const catalog = await db.collection('plans').get();
  const plans = catalog.docs.filter((x) => x.data().active === true).map((x) => ({ id: x.id, name: String(x.data().name || x.id), monthlyPrice: Number(x.data().monthlyPrice) || 0 }))
    .sort((a, b) => a.monthlyPrice - b.monthlyPrice);
  const planId = text(d.planId, 40);
  if (!planId) return { plans, quote: null };
  const plan = catalog.docs.find((x) => x.id === planId);
  if (!plan || plan.data().active !== true) throw new HttpsError('invalid-argument', 'That plan is not available.');
  const values = { billingCycle: text(d.billingCycle, 10), discountPercent: text(d.discountPercent, 4), trialEnabled: text(d.trialEnabled, 3), trialDays: text(d.trialDays, 3) };
  if (values.discountPercent && (!/^[0-9]{1,3}$/.test(values.discountPercent) || Number(values.discountPercent) > 100)) throw new HttpsError('invalid-argument', 'The discount must be 0 to 100 percent.');
  return { plans, quote: buildQuote(plan.data(), plan.id, values) };
});

// What the owner sees when signing in: whether the terms and privacy agreement still need their acceptance.
exports.getConsentStatus = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const schoolId = await requireOwner(request);
  const reg = await db.doc('schools/' + schoolId + '/registration/main').get();
  if (!reg.exists || !reg.data().consent) return { applies: false };
  const done = await db.doc('schools/' + schoolId + '/registration/consent').get();
  const ok = done.exists && done.data().termsVersion === LEGAL_VERSIONS.terms && done.data().privacyVersion === LEGAL_VERSIONS.privacy;
  return { applies: true, pending: !ok, termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy, acceptedAt: ok ? done.data().at.toMillis() : 0 };
});

// Only the school's own owner, signed in with a verified email, can accept. A platform administrator cannot do this for them.
exports.acceptSchoolConsent = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const schoolId = await requireOwner(request);
  if (request.auth.token.email_verified !== true) throw new HttpsError('failed-precondition', 'Verify your email address first.');
  const d = request.data || {};
  if (d.terms !== true || d.privacy !== true) throw new HttpsError('invalid-argument', 'Tick both boxes to accept.');
  if (d.termsVersion !== LEGAL_VERSIONS.terms || d.privacyVersion !== LEGAL_VERSIONS.privacy) throw new HttpsError('failed-precondition', 'The documents were updated. Reload and read them again.');
  const reg = await db.doc('schools/' + schoolId + '/registration/main').get();
  if (!reg.exists) throw new HttpsError('failed-precondition', 'This school has no registration record.');
  const now = Timestamp.now();
  const auditId = 'A-' + Date.now().toString(36).toUpperCase() + nodeCrypto.randomBytes(3).toString('hex').toUpperCase();
  const batch = db.batch();
  batch.set(db.doc('schools/' + schoolId + '/registration/consent'), { termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy, acceptedBy: request.auth.uid, acceptedEmail: String(request.auth.token.email || ''), at: now, source: 'owner-app' });
  batch.set(db.doc('schools/' + schoolId + '/registration/main'), { consent: { status: 'accepted', requiredTermsVersion: LEGAL_VERSIONS.terms, requiredPrivacyVersion: LEGAL_VERSIONS.privacy, acceptedAt: now } }, { merge: true });
  batch.set(db.doc('platformAudit/' + auditId), { actor: request.auth.uid, actorEmail: String(request.auth.token.email || ''), action: 'owner-consent', schoolId, reason: 'Owner accepted the terms and privacy agreement',
    detail: JSON.stringify({ terms: LEGAL_VERSIONS.terms, privacy: LEGAL_VERSIONS.privacy }), at: now });
  await batch.commit();
  return { ok: true };
});

// ----- Mark 5: setup jobs, invitation expiry, welcome email, confirmation PDF and audit history -----
async function onboardingEnabled() {
  const flag = await db.doc('platformConfig/onboarding').get();
  return !(flag.exists && flag.data().enabled === false);
}
const recordJob = (draftId, patch) => db.doc('provisioningJobs/' + draftId).set({ ...patch, updatedAt: Timestamp.now() }, { merge: true }).catch((error) => logger.error('recordJob failed', draftId, error));
const newEventId = (prefix) => prefix + '-' + Date.now().toString(36).toUpperCase() + nodeCrypto.randomBytes(3).toString('hex').toUpperCase();

// Sends the owner's welcome email and records the result in emailOutbox. The recipient is always the owner email saved at registration,
// never something sent from the browser. The first automatic send for a registration uses a fixed record id, so a repeated request cannot send twice.
async function queueWelcome(schoolId, { draftId = '', manual = false } = {}) {
  const regRef = db.doc('schools/' + schoolId + '/registration/main');
  const reg = await regRef.get();
  if (!reg.exists || !reg.data().ownerEmail) return { status: 'failed', error: 'No owner email on record.' };
  const r = reg.data();
  const outboxId = manual ? newEventId('EM') : 'EM-' + (draftId || r.draftId || schoolId) + '-welcome';
  const ref = db.doc('emailOutbox/' + outboxId);
  try { await ref.create({ schoolId, to: r.ownerEmail, template: 'owner-welcome', status: 'queued', attempts: 0, correlationId: r.draftId || '', createdAt: Timestamp.now() }); }
  catch (error) { const old = await ref.get(); return { status: old.exists ? old.data().status : 'failed', outboxId, duplicate: true }; }
  let result;
  try { result = await sendEmail({ to: r.ownerEmail, subject: 'Your school is registered on AZIZ', text: welcomeEmailText({ ownerName: r.ownerName, name: r.name, schoolId, ownerEmail: r.ownerEmail }) }); }
  catch (error) { result = { ok: false, error: String(error?.message || error).slice(0, 200) }; }
  const status = result.ok ? 'sent' : (result.hint ? 'not-configured' : 'failed');
  const note = result.ok ? '' : String(result.hint || result.error || '').slice(0, 300);
  await ref.update({ status, attempts: 1, lastError: note, ...(result.ok ? { sentAt: Timestamp.now() } : {}) });
  await regRef.set({ welcomeEmail: { status, at: Timestamp.now(), outboxId, note } }, { merge: true });
  return { status, outboxId, note };
}

// ---- Tuition & Coaching free registration (Phase 1) ----
// Creates the institution after the email address is verified. Safe to repeat: the id comes from the account, so a retry returns the
// original record. One institution per account at launch.
exports.registerInstitution = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  if (request.auth.token.email_verified !== true) throw new HttpsError('failed-precondition', 'Verify your email address first.');
  const data = request.data || {};
  const type = text(data.type, 10);
  if (!INSTITUTION_TYPES.includes(type)) throw new HttpsError('invalid-argument', 'Choose Tuition or Coaching.');
  const uid = request.auth.uid;
  const email = String(request.auth.token.email || '').toLowerCase();
  const checked = checkInstitution(type, { ...(data.values || {}), email });
  if (!checked.ok) throw new HttpsError('invalid-argument', Object.values(checked.errors)[0], { errors: checked.errors });
  const tenantId = tenantIdFor(uid);
  const instRef = db.doc('institutions/' + tenantId);
  const memRef = db.doc('memberships/' + uid + '_' + tenantId);
  const now = Timestamp.now();
  const planDoc = await db.doc('platformConfig/institutionPlans').get();
  const recs = buildInstitutionRecords(type, checked.clean, { uid, tenantId, terms: LEGAL_VERSIONS.terms, privacy: LEGAL_VERSIONS.privacy, now, override: planDoc.exists ? planDoc.data()[type] : null });
  const outcome = await db.runTransaction(async (tx) => {
    const found = await tx.get(instRef);
    if (found.exists) return { created: false, type: found.data().type };
    tx.create(instRef, recs.institution);
    tx.create(memRef, recs.membership);
    tx.create(db.doc('institutions/' + tenantId + '/config/entitlements'), recs.entitlements);
    tx.create(db.doc('institutions/' + tenantId + '/audit/' + newEventId('A')), { actor: uid, action: 'institution-registered', type, planId: recs.institution.planId, at: now });
    return { created: true, type };
  });
  if (outcome.type !== type) throw new HttpsError('already-exists', 'This account already has a ' + outcome.type + ' account. Use that one.');
  return { tenantId, type, created: outcome.created };
});

// The institutions this account may open. Suspended ones are returned with their status so the page can show the restricted screen.
exports.resolveMyInstitutions = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const memberships = await db.collection('memberships').where('uid', '==', request.auth.uid).limit(10).get();
  const items = []; const seen = [];
  for (const m of memberships.docs) {
    const d = m.data();
    if (d.status !== 'active' || !TENANT_ID.test(String(d.tenantId || ''))) continue;
    const inst = await db.doc('institutions/' + d.tenantId).get();
    if (!inst.exists) continue;
    const i = inst.data();
    if (d.role === 'owner' && (!i.lastSeenAt || Date.now() - i.lastSeenAt.toMillis() > 6 * 3600000)) { try { await inst.ref.update({ lastSeenAt: Timestamp.now() }); } catch { /* tracking only */ } }
    seen.push({ uid: request.auth.uid, tenantId: d.tenantId, role: d.role, type: i.type });
    items.push(d.role === 'owner' ? { tenantId: d.tenantId, type: i.type, role: d.role, status: i.status, name: i.name, planId: i.planId, limits: i.limits, usage: i.usage, profile: i.profile || {} } : { tenantId: d.tenantId, type: i.type, role: d.role, status: i.status, name: i.name, teacherId: d.teacherId || '' });
  }
  const nowMs = Date.now(); await Promise.all(seen.map((w) => recordActivity(w, nowMs)));
  return { institutions: items, emailVerified: request.auth.token.email_verified === true };
});

// Sends the branded verification email through Resend, at most once every ten minutes per account. When Resend is not set up it says so,
// and the page falls back to the built-in Firebase email.
// --- email code rules begin ---
const OTP_MINUTES = 10; const OTP_MAX_WRONG = 5; const OTP_RESEND_SECONDS = 60; const OTP_MAX_PER_HOUR = 5;
const newOtpCode = () => String(nodeCrypto.randomInt(0, 1000000)).padStart(6, '0');
const hashOtp = (uid, code) => nodeCrypto.createHmac('sha256', 'otp:' + String(uid)).update(String(code)).digest('hex');
const sameHash = (a, b) => { const x = Buffer.from(String(a), 'hex'); const y = Buffer.from(String(b), 'hex'); return x.length === y.length && x.length > 0 && nodeCrypto.timingSafeEqual(x, y); };
// Decides whether a new code may be sent now. "sends" holds the times (ms) of earlier codes.
function otpSendDecision(sends, nowMs) {
  const recent = (sends || []).filter((t) => nowMs - t < 3600000);
  const last = recent.length ? Math.max(...recent) : 0;
  if (last && nowMs - last < OTP_RESEND_SECONDS * 1000) return { ok: false, status: 'wait', seconds: Math.ceil((OTP_RESEND_SECONDS * 1000 - (nowMs - last)) / 1000), sends: recent };
  if (recent.length >= OTP_MAX_PER_HOUR) return { ok: false, status: 'limit', sends: recent };
  return { ok: true, sends: [...recent, nowMs] };
}
// --- email code rules end ---

// Sends a 6-digit code to the signed-in account's own email address. The code is stored only as a hash, lasts 10 minutes and allows 5 wrong tries.
exports.sendInstitutionVerification = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const email = String(request.auth.token.email || '').toLowerCase();
  if (request.auth.token.email_verified === true) return { status: 'verified' };
  if (!email) throw new HttpsError('failed-precondition', 'Your account has no email address.');
  const uid = request.auth.uid; const ref = db.doc('emailCodes/' + uid); const code = newOtpCode(); const now = Date.now();
  const decision = await db.runTransaction(async (tx) => {
    const old = await tx.get(ref); const d = otpSendDecision(old.exists ? old.data().sends : [], now);
    if (!d.ok) return d;
    tx.set(ref, { hash: hashOtp(uid, code), email, expiresAt: Timestamp.fromMillis(now + OTP_MINUTES * 60000), wrong: 0, sends: d.sends, updatedAt: Timestamp.now() });
    return d;
  });
  if (!decision.ok) return { status: decision.status, seconds: decision.seconds || 0 };
  const result = await sendEmail({ to: email, subject: code + ' is your AZIZ verification code',
    text: 'Your AZIZ verification code is ' + code + '\n\nIt works for ' + OTP_MINUTES + ' minutes. Enter it on the registration page to finish creating your free account.\n\nIf you did not ask for this, ignore this email. Nobody at AZIZ will ever ask you for this code.' });
  if (!result.ok) { logger.error('Verification email failed: ' + (result.hint || result.error)); await ref.delete().catch(() => {}); return { status: 'failed' }; }
  return { status: 'sent', seconds: OTP_RESEND_SECONDS };
});

exports.verifyInstitutionOtp = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const uid = request.auth.uid; const code = String((request.data || {}).code || '').trim();
  if (!/^[0-9]{6}$/.test(code)) throw new HttpsError('invalid-argument', 'Enter the 6-digit code from the email.');
  const ref = db.doc('emailCodes/' + uid);
  const outcome = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().expiresAt.toMillis() < Date.now()) return 'expired';
    const d = snap.data();
    if (d.wrong >= OTP_MAX_WRONG) return 'locked';
    if (!sameHash(d.hash, hashOtp(uid, code))) { tx.update(ref, { wrong: d.wrong + 1 }); return d.wrong + 1 >= OTP_MAX_WRONG ? 'locked' : 'wrong'; }
    tx.delete(ref); return 'ok';
  });
  if (outcome === 'expired') throw new HttpsError('failed-precondition', 'That code has expired. Ask for a new one.');
  if (outcome === 'locked') throw new HttpsError('resource-exhausted', 'Too many wrong codes. Ask for a new code.');
  if (outcome === 'wrong') throw new HttpsError('invalid-argument', 'That code is not right. Check the email and try again.');
  await getAuth().updateUser(uid, { emailVerified: true });
  return { verified: true };
});

// ---- Tuition and coaching shared engine: students, batches, fees, payments, receipts, attendance (Phase 2) ----
// Every function checks the signed-in account, its active membership and the institution status first. The institution id is never
// trusted on its own: the membership record must belong to the caller. Collections live under institutions/{id}; no client rules.
async function requireMember(request, data, roles, feature) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const tenantId = text((data || {}).tenantId, 40);
  if (!TENANT_ID.test(tenantId)) throw new HttpsError('invalid-argument', 'Unknown institution.');
  const uid = request.auth.uid;
  const [m, i] = await Promise.all([db.doc('memberships/' + uid + '_' + tenantId).get(), db.doc('institutions/' + tenantId).get()]);
  if (!m.exists || m.data().uid !== uid || m.data().status !== 'active' || !i.exists) throw new HttpsError('permission-denied', 'You do not have access to this account.');
  if (!roles.includes(m.data().role)) throw new HttpsError('permission-denied', m.data().role === 'owner' ? 'You cannot do this.' : 'Only the owner can do this.');
  if (m.data().role === 'teacher' && i.data().type !== 'coaching') throw new HttpsError('permission-denied', 'You do not have access to this account.');
  if (i.data().status !== 'active') throw new HttpsError('failed-precondition', 'This account is suspended. Your records are safe.');
  let teacherClasses = [];
  if (m.data().role === 'teacher' && m.data().teacherId) { const td = await db.doc('institutions/' + tenantId + '/teachers/' + m.data().teacherId).get(); if (td.exists && Array.isArray(td.data().classes)) teacherClasses = td.data().classes; }
  if (feature && (i.data().features || {})[feature] === false) throw new HttpsError('failed-precondition', 'This feature is switched off for your plan. Write to support@azizschoolmanagementsystem.com if you need it.');
  return { uid, tenantId, role: m.data().role, teacherId: m.data().teacherId || '', teacherClasses, inst: i.data(), ref: i.ref, col: (name) => db.collection('institutions/' + tenantId + '/' + name), doc: (path) => db.doc('institutions/' + tenantId + '/' + path) };
}
const requireInstitution = (request, data) => requireMember(request, data, ['owner']);
// Coaching only: the owner, or a teacher where the function allows it.
async function requireCoaching(request, data, roles = ['owner'], feature) {
  const ctx = await requireMember(request, data, roles, feature);
  if (ctx.inst.type !== 'coaching') throw new HttpsError('failed-precondition', 'This feature is for coaching centres.');
  return ctx;
}
// A teacher reaches a batch only if the owner assigned them to it. The owner reaches every batch.
const canReachBatch = (ctx, batch) => ctx.role === 'owner' || (ctx.role === 'teacher' && ((Array.isArray(batch.teacherIds) && batch.teacherIds.includes(ctx.teacherId)) || (Array.isArray(ctx.teacherClasses) && ctx.teacherClasses.includes(batch.className))));
const newRecordId = (prefix) => prefix + '-' + Date.now().toString(36).toUpperCase() + nodeCrypto.randomBytes(2).toString('hex').toUpperCase();
const invalid = (checked) => new HttpsError('invalid-argument', Object.values(checked.errors)[0], { errors: checked.errors });
const STUDENT_ID = /^ST-[A-Z0-9]{6,20}$/;
const BATCH_ID = /^BT-[A-Z0-9]{6,20}$/;
const CYCLE = /^[0-9]{4}-(0[1-9]|1[0-2])$/;
const studentFields = (c, now) => ({ gender: c.gender || '', name: c.name, nameLower: c.name.toLowerCase(), className: c.className, schoolName: c.schoolName, guardianName: c.guardianName, guardianMobile: c.guardianMobile,
  studentMobile: c.studentMobile, address: c.address, subject: c.subject, subjects: c.subjects, batchId: c.batchId, joiningDate: c.joiningDate, joiningTime: c.joiningTime, joiningCycle: cycleOf(c.joiningDate), feeStartCycle: c.feeStartCycle || cycleOf(c.joiningDate),
  monthlyFeePaise: c.monthlyFeePaise, monthlyDiscountPaise: c.monthlyDiscountPaise || 0, dueDay: c.dueDay, admissionFeePaise: c.admissionFeePaise, openingBalancePaise: c.openingBalancePaise, notes: c.notes, updatedAt: now });

const graceOf = (ctx) => { const g = Number(((ctx.inst || {}).profile || {}).feeGraceDays); return Number.isInteger(g) && g >= 0 && g <= 15 ? g : 0; };
async function ensureCharges(ctx, cycle) {
  const students = await ctx.col('students').where('status', '==', 'active').limit(600).get();
  await Promise.all(students.docs.filter((d) => (d.data().feeStartCycle || d.data().joiningCycle) <= cycle && planFor(d.data().feePlan, cycle, d.data()).monthlyFeePaise > 0).map(async (d) => {
    const s = d.data(); const pl = planFor(s.feePlan, cycle, s);
    const amt = monthlyChargeAmounts(pl.monthlyFeePaise, s.monthlyDiscountPaise);
    try { await ctx.doc('feeCharges/' + chargeIdFor(d.id, cycle)).create({ studentId: d.id, cycle, kind: 'monthly', dueDate: dueDateFor(cycle, pl.dueDay), amountPaise: amt.amountPaise, originalAmountPaise: amt.originalAmountPaise, discountPaise: amt.discountPaise, paidPaise: 0, balancePaise: amt.amountPaise, createdAt: Timestamp.now() }); }
    catch (error) { if (error.code !== 6) throw error; return; }
    if ((s.advancePaise || 0) > 0) await useAdvance(ctx, d.id);
  }));
}

exports.tuitionStudentSave = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireInstitution(request, data);
  const checked = checkStudent(data.values || {});
  if (!checked.ok) throw invalid(checked);
  const c = checked.clean;
  const editing = text(data.studentId, 30);
  if (editing && !STUDENT_ID.test(editing)) throw new HttpsError('invalid-argument', 'Unknown student.');
  if (c.batchId) { const b = await ctx.doc('batches/' + c.batchId).get(); if (!BATCH_ID.test(c.batchId) || !b.exists || b.data().status !== 'active') throw new HttpsError('invalid-argument', 'Choose one of your active batches.');
    if (String((data.values || {}).monthlyFee ?? '').trim() === '' && b.data().feePaise > 0) c.monthlyFeePaise = b.data().feePaise; }
  // No fee typed and no batch fee: the fee set for the student's class in Settings → Fee Settings starts the student off.
  if (!editing && String((data.values || {}).monthlyFee ?? '').trim() === '' && !(c.monthlyFeePaise > 0)) { const cf = (((ctx.inst.profile || {}).classFees) || {})[c.className]; if (Number.isInteger(cf) && cf > 0) c.monthlyFeePaise = cf; }
  const now = Timestamp.now(); const cycle = cycleOf(todayIST());
  const studentId = editing || newRecordId('ST');
  const sRef = ctx.doc('students/' + studentId);
  await db.runTransaction(async (tx) => {
    const [inst, found] = await Promise.all([tx.get(ctx.ref), tx.get(sRef)]);
    if (editing) {
      if (!found.exists) throw new HttpsError('not-found', 'Unknown student.');
      if (found.data().status === 'archived') throw new HttpsError('failed-precondition', 'Reactivate this student before editing.');
      const old = found.data(); const fields = studentFields(c, now);
      delete fields.admissionFeePaise; delete fields.openingBalancePaise; delete fields.joiningCycle; delete fields.feeStartCycle;
      const oldPlan = Array.isArray(old.feePlan) && old.feePlan.length ? old.feePlan : [{ from: '0000-00', monthlyFeePaise: old.monthlyFeePaise, dueDay: old.dueDay }];
      if (c.monthlyFeePaise !== old.monthlyFeePaise || c.dueDay !== old.dueDay) {
        const asked = String(data.feeEffectiveFrom || ''); const from = CYCLE.test(asked) && asked >= cycle ? asked : nextCycle(cycle);
        const plan = updatePlan(oldPlan, { from, monthlyFeePaise: c.monthlyFeePaise, dueDay: c.dueDay }); const now_ = planFor(plan, cycle, old);
        fields.feePlan = plan; fields.monthlyFeePaise = now_.monthlyFeePaise; fields.dueDay = now_.dueDay;
        tx.create(ctx.doc('audit/' + newEventId('A')), { actor: ctx.uid, action: 'fee-plan-changed', studentId: editing, from, monthlyFeePaise: c.monthlyFeePaise, dueDay: c.dueDay, at: now });
      } else { fields.monthlyFeePaise = old.monthlyFeePaise; fields.dueDay = old.dueDay; }
      tx.update(sRef, fields);
      return;
    }
    const u = inst.data().usage || {}; const limit = (inst.data().limits || {}).activeStudents || 0;
    if (c.status === 'active' && (u.activeStudents || 0) + 1 > limit) throw new HttpsError('resource-exhausted', 'You have reached the free limit of ' + limit + ' active students. Archive a student or switch one to inactive first.');
    tx.create(sRef, { ...studentFields(c, now), feePlan: [{ from: c.feeStartCycle || cycleOf(c.joiningDate), monthlyFeePaise: c.monthlyFeePaise, dueDay: c.dueDay }], status: c.status, createdAt: now, createdBy: ctx.uid });
    const base = { studentId, paidPaise: 0, createdAt: now };
    if (c.openingBalancePaise > 0) tx.create(ctx.doc('feeCharges/' + studentId + '_OPEN'), { ...base, cycle: cycleOf(c.joiningDate), kind: 'opening', dueDate: c.joiningDate, amountPaise: c.openingBalancePaise, balancePaise: c.openingBalancePaise });
    if (c.admissionFeePaise > 0) tx.create(ctx.doc('feeCharges/' + studentId + '_ADM'), { ...base, cycle: cycleOf(c.joiningDate), kind: 'admission', dueDate: c.joiningDate, amountPaise: c.admissionFeePaise, balancePaise: c.admissionFeePaise });
    if (c.status === 'active' && c.monthlyFeePaise > 0 && (c.feeStartCycle || cycleOf(c.joiningDate)) <= cycle) { const amt = monthlyChargeAmounts(c.monthlyFeePaise, c.monthlyDiscountPaise); tx.create(ctx.doc('feeCharges/' + chargeIdFor(studentId, cycle)), { ...base, cycle, kind: 'monthly', dueDate: dueDateFor(cycle, c.dueDay), amountPaise: amt.amountPaise, originalAmountPaise: amt.originalAmountPaise, discountPaise: amt.discountPaise, balancePaise: amt.amountPaise }); }
    if (c.status === 'active') tx.update(ctx.ref, { 'usage.activeStudents': FieldValue.increment(1) });
  });
  return { studentId };
});

exports.tuitionStudentStatus = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireInstitution(request, data);
  const studentId = text(data.studentId, 30); const to = data.status;
  if (!STUDENT_ID.test(studentId) || !STUDENT_STATUSES.includes(to)) throw new HttpsError('invalid-argument', 'Check the student and the status.');
  const reason = text(data.reason, 200);
  if (to === 'archived' && reason.length < 3) throw new HttpsError('invalid-argument', 'Write a short reason for archiving.');
  const sRef = ctx.doc('students/' + studentId);
  await db.runTransaction(async (tx) => {
    const [inst, s] = await Promise.all([tx.get(ctx.ref), tx.get(sRef)]);
    if (!s.exists) throw new HttpsError('not-found', 'Unknown student.');
    const from = s.data().status; if (from === to) return;
    const delta = (to === 'active' ? 1 : 0) - (from === 'active' ? 1 : 0);
    const limit = (inst.data().limits || {}).activeStudents || 0;
    if (delta > 0 && ((inst.data().usage || {}).activeStudents || 0) + 1 > limit) throw new HttpsError('resource-exhausted', 'You have reached the free limit of ' + limit + ' active students.');
    tx.update(sRef, { status: to, statusReason: reason, updatedAt: Timestamp.now() });
    if (delta !== 0) tx.update(ctx.ref, { 'usage.activeStudents': FieldValue.increment(delta) });
    tx.create(ctx.doc('audit/' + newEventId('A')), { actor: ctx.uid, action: 'student-' + to, studentId, from, reason, at: Timestamp.now() });
  });
  return { ok: true };
});

exports.tuitionStudentList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireInstitution(request, data);
  const status = ['active', 'inactive', 'archived'].includes(data.status) ? data.status : 'all';
  let query = ctx.col('students'); if (status !== 'all') query = query.where('status', '==', status);
  const snap = await query.limit(500).get();
  const q = text(data.q, 60).toLowerCase(); const cls = text(data.className, 40); const batchId = text(data.batchId, 40);
  let rows = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((s) => (!cls || s.className === cls) && (!batchId || s.batchId === batchId) && (!q || s.nameLower.includes(q) || String(s.guardianMobile).includes(q) || s.guardianName.toLowerCase().includes(q)));
  rows.sort((a, b) => (a.nameLower < b.nameLower ? -1 : 1));
  const size = 25; const total = rows.length; const pages = Math.max(1, Math.ceil(total / size)); const page = Math.min(Math.max(1, Math.floor(Number(data.page)) || 1), pages);
  rows = rows.slice((page - 1) * size, page * size).map((s) => ({ id: s.id, gender: s.gender || '', name: s.name, className: s.className, schoolName: s.schoolName, guardianName: s.guardianName, guardianMobile: s.guardianMobile, studentMobile: s.studentMobile,
    address: s.address, subject: s.subject, subjects: s.subjects || [], batchId: s.batchId, joiningDate: s.joiningDate, joiningTime: s.joiningTime, monthlyFeePaise: s.monthlyFeePaise, dueDay: s.dueDay, admissionFeePaise: s.admissionFeePaise,
    openingBalancePaise: s.openingBalancePaise, monthlyDiscountPaise: s.monthlyDiscountPaise || 0, advancePaise: s.advancePaise || 0, feePlan: s.feePlan || [], status: s.status, notes: s.notes }));
  return { items: rows, total, page, pages };
});

exports.tuitionBatchSave = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireInstitution(request, data);
  const checked = checkBatch(data.values || {});
  if (!checked.ok) throw invalid(checked);
  const editing = text(data.batchId, 30);
  if (editing && !BATCH_ID.test(editing)) throw new HttpsError('invalid-argument', 'Unknown batch.');
  const batchId = editing || newRecordId('BT'); const ref = ctx.doc('batches/' + batchId); const now = Timestamp.now();
  await db.runTransaction(async (tx) => {
    const [inst, found] = await Promise.all([tx.get(ctx.ref), tx.get(ref)]);
    if (editing) { if (!found.exists || found.data().status !== 'active') throw new HttpsError('not-found', 'Unknown batch.'); tx.update(ref, { ...checked.clean, updatedAt: now }); return; }
    const limit = (inst.data().limits || {}).batches || 0;
    if (((inst.data().usage || {}).batches || 0) + 1 > limit) throw new HttpsError('resource-exhausted', 'You have reached the free limit of ' + limit + ' batches. Archive a batch first.');
    tx.create(ref, { ...checked.clean, status: 'active', createdAt: now, createdBy: ctx.uid });
    tx.update(ctx.ref, { 'usage.batches': FieldValue.increment(1) });
  });
  return { batchId };
});
exports.tuitionBatchArchive = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireInstitution(request, data);
  const batchId = text(data.batchId, 30); if (!BATCH_ID.test(batchId)) throw new HttpsError('invalid-argument', 'Unknown batch.');
  const ref = ctx.doc('batches/' + batchId);
  await db.runTransaction(async (tx) => {
    const b = await tx.get(ref); if (!b.exists || b.data().status !== 'active') throw new HttpsError('not-found', 'Unknown batch.');
    tx.update(ref, { status: 'archived', updatedAt: Timestamp.now() }); tx.update(ctx.ref, { 'usage.batches': FieldValue.increment(-1) });
    tx.create(ctx.doc('audit/' + newEventId('A')), { actor: ctx.uid, action: 'batch-archived', batchId, at: Timestamp.now() });
  });
  return { ok: true };
});
exports.tuitionBatchList = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const ctx = await requireMember(request, request.data, ['owner', 'teacher']);
  const snap = await ctx.col('batches').limit(100).get();
  const students = await ctx.col('students').where('status', '==', 'active').limit(600).get();
  const counts = {}; students.docs.forEach((d) => { const b = d.data().batchId; if (b) counts[b] = (counts[b] || 0) + 1; });
  const items = snap.docs.filter((d) => canReachBatch(ctx, d.data())).map((d) => { const x = { id: d.id, ...d.data(), createdAt: undefined, updatedAt: undefined, createdBy: undefined, students: counts[d.id] || 0 }; if (ctx.role !== 'owner') delete x.feePaise; return x; });
  return { items: items.sort((a, b) => (a.name < b.name ? -1 : 1)) };
});

exports.tuitionFees = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireInstitution(request, data);
  const today = todayIST(); const current = cycleOf(today);
  const cycle = CYCLE.test(String(data.cycle || '')) ? data.cycle : current;
  if (cycle === current) await ensureCharges(ctx, current);
  const open = data.scope === 'due'; const only = text(data.studentId, 30);
  if (only && !STUDENT_ID.test(only)) throw new HttpsError('invalid-argument', 'Unknown student.');
  const snap = only ? await ctx.col('feeCharges').where('studentId', '==', only).limit(300).get() : open ? await ctx.col('feeCharges').where('balancePaise', '>', 0).limit(600).get() : await ctx.col('feeCharges').where('cycle', '==', cycle).limit(600).get();
  const ids = [...new Set(snap.docs.map((d) => d.data().studentId))];
  const refs = ids.map((id) => ctx.doc('students/' + id)); const studs = refs.length ? await db.getAll(...refs) : [];
  const map = {}; studs.forEach((s) => { if (s.exists) map[s.id] = s.data(); });
  // Carry forward: what the student still owes from EARLIER items is shown next to this month's fee, so next month reads 3500 + 1000 = 4500.
  const openBy = {}; const pendingBy = {};
  // Money recorded but not yet confirmed (UPI without UTR, a cheque not yet cleared) is shown beside the dues; it does not reduce them.
  (await ctx.col('payments').where('status', '==', 'pending').limit(300).get()).docs.forEach((q) => { const y = q.data(); pendingBy[y.studentId] = (pendingBy[y.studentId] || 0) + y.amountPaise; });
  if (!only && !open) { const o = await ctx.col('feeCharges').where('balancePaise', '>', 0).limit(600).get(); o.docs.forEach((q) => { const y = q.data(); (openBy[y.studentId] = openBy[y.studentId] || []).push({ id: q.id, dueDate: y.dueDate, balancePaise: y.balancePaise }); }); }
  const items = snap.docs.map((d) => { const x = d.data(); const s = map[x.studentId] || {};
    const prevDuePaise = (openBy[x.studentId] || []).filter((o) => o.id !== d.id && o.dueDate < x.dueDate).reduce((t, o) => t + o.balancePaise, 0);
    return { id: d.id, studentId: x.studentId, studentName: s.name || '', className: s.className || '', guardianMobile: s.guardianMobile || '', kind: x.kind, title: x.title || '', cycle: x.cycle, dueDate: x.dueDate, amountPaise: x.amountPaise, paidPaise: x.paidPaise, balancePaise: x.balancePaise, prevDuePaise, pendingPaise: pendingBy[x.studentId] || 0, status: chargeStatus(x, today, graceOf(ctx)) }; })
    .sort((a, b) => (a.studentName < b.studentName ? -1 : a.studentName > b.studentName ? 1 : a.dueDate < b.dueDate ? -1 : 1));
  let roster = [];
  if (!only && !open) { const rs = await ctx.col('students').where('status', '==', 'active').limit(500).get(); roster = rs.docs.map((d) => ({ studentId: d.id, studentName: d.data().name || '', className: d.data().className || '', guardianMobile: d.data().guardianMobile || '', feeStart: d.data().feeStartCycle || d.data().joiningCycle || '' })).sort((a, b) => (a.studentName < b.studentName ? -1 : 1)); }
  return { cycle, scope: open ? 'due' : 'month', items, roster, today };
});

exports.tuitionChargeAdjust = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireInstitution(request, data);
  const chargeId = text(data.chargeId, 60); const reason = text(data.reason, 200); const amountPaise = rupeesToPaise(data.amount);
  if (!/^ST-[A-Z0-9]{6,20}_[A-Za-z0-9-]{3,10}$/.test(chargeId)) throw new HttpsError('invalid-argument', 'Unknown charge.');
  if (amountPaise === null) throw new HttpsError('invalid-argument', 'Enter the new amount in rupees.');
  if (reason.length < 5) throw new HttpsError('invalid-argument', 'Write the reason for the change (at least 5 characters).');
  const ref = ctx.doc('feeCharges/' + chargeId);
  await db.runTransaction(async (tx) => {
    const c = await tx.get(ref); if (!c.exists) throw new HttpsError('not-found', 'Unknown charge.');
    if (amountPaise < c.data().paidPaise) throw new HttpsError('failed-precondition', 'The new amount is less than what is already paid. Reverse a payment first.');
    tx.update(ref, { amountPaise, balancePaise: amountPaise - c.data().paidPaise });
    tx.create(ctx.doc('audit/' + newEventId('A')), { actor: ctx.uid, action: 'charge-adjusted', chargeId, from: c.data().amountPaise, to: amountPaise, reason, at: Timestamp.now() });
  });
  return { ok: true };
});

// Applies a payment to the student's open fees (the chosen item, or oldest first), keeps anything extra as advance credit (never dropped),
// and writes the receipt with a full snapshot: centre, student, fee lines, balances and payment details as they were at this moment, so a
// later change of name, class, batch or logo never changes a receipt already issued. The caller has already done every read.
// The centre details printed on a receipt: Receipt settings first, then the Profile Studio centre and teacher, then the registration profile. Nothing is hardcoded;
// a missing detail stays empty and the receipt leaves it out.
function liveBrand(instData, set, studioData) {
  const prof = (instData && instData.profile) || {}; const st = studioData || {}; const c = st.centre || {}; const pro = st.pro || {};
  return { name: set.displayName || c.name || (instData && instData.name) || '', owner: pro.name || prof.fullName || prof.ownerName || '', tagline: set.tagline || c.tagline || '',
    address: set.address || [c.address, c.city, c.district].filter(Boolean).join(', ') || prof.address || prof.locality || '', phone: set.phone || c.phone || pro.mobile || prof.mobile || prof.ownerMobile || '',
    email: set.email || pro.publicEmail || prof.email || prof.ownerEmail || '', website: set.website || c.website || '' };
}
function postTuitionPayment(tx, ctx, { inst, student, charges, p, target, batchName, now, fallback, rs, studio }) {
  let alloc = allocatePayment(charges, p.amountPaise, target, true);
  if (alloc.error && fallback && target) alloc = allocatePayment(charges, p.amountPaise, '', true);
  if (alloc.error) throw new HttpsError('failed-precondition', alloc.error);
  const set = (rs && rs.exists ? rs.data() : null) || {}; const today = todayIST();
  const n = ((inst.data().counters || {}).receipt || 0) + 1; const receiptNo = receiptNoWith(set.prefix || '', n, today);
  const byId = Object.fromEntries(charges.map((c) => [c.id, c]));
  const labelOf = (c) => (c.kind === 'monthly' ? 'Fee ' + c.cycle : c.kind === 'admission' ? 'Admission fee' : c.kind === 'exam' ? (c.title || 'Examination fee') : c.kind === 'other' ? (c.title || 'Other fee') : 'Opening balance');
  const CAT = { monthly: 'Monthly tuition fee', admission: 'Admission fee', exam: 'Examination fee', other: 'Other charges', opening: 'Previous balance' };
  for (const a of alloc.allocations) { const c = byId[a.chargeId]; tx.update(ctx.doc('feeCharges/' + c.id), { paidPaise: c.paidPaise + a.amountPaise, balancePaise: c.balancePaise - a.amountPaise }); }
  const owedBefore = charges.reduce((sum, c) => sum + c.balancePaise, 0); const adv = alloc.advancePaise || 0; const prof = inst.data().profile || {};
  const cur = cycleOf(p.paidOn); const currentDue = charges.filter((c) => c.cycle === cur).reduce((t, c) => t + c.balancePaise, 0);
  const stu = student.data(); tx.update(student.ref, { lastPaidOn: !stu.lastPaidOn || stu.lastPaidOn < p.paidOn ? p.paidOn : stu.lastPaidOn, ...(adv > 0 ? { advancePaise: (stu.advancePaise || 0) + adv } : {}) });
  const taken = Object.fromEntries(alloc.allocations.map((a) => [a.chargeId, a.amountPaise]));
  const stillOpen = charges.filter((c) => c.balancePaise - (taken[c.id] || 0) > 0).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
  const nextDue = stillOpen.length ? stillOpen[0].dueDate : (stu.status === 'active' && stu.monthlyFeePaise > 0 ? dueDateFor(nextCycle(cycleOf(today)), stu.dueDay || 5) : '');
  const balanceAfter = Math.max(0, owedBefore - (p.amountPaise - adv));
  const lines = alloc.allocations.map((a) => { const c = byId[a.chargeId]; return { label: labelOf(c), category: CAT[c.kind] || (c.title || 'Fee'), kind: c.kind || '', period: c.cycle || '', title: c.title || '',
    originalPaise: c.originalAmountPaise ?? c.amountPaise, discountPaise: (c.discountPaise || 0) + (c.waivedPaise || 0), latePaise: c.latePaise || 0, netPaise: c.amountPaise, dueBeforePaise: c.balancePaise, amountPaise: a.amountPaise }; })
    .concat(adv > 0 ? [{ label: 'Advance credit', category: 'Advance fee credit', kind: 'advance', period: '', amountPaise: adv }] : []);
  const verifyToken = set.verify === false ? '' : nodeCrypto.randomBytes(18).toString('base64url');
  if (verifyToken) tx.create(db.doc('receiptVerify/' + verifyToken), { tenantId: ctx.tenantId, receiptNo, createdAt: now });
  const brand = liveBrand(inst.data(), set, studio && studio.exists ? studio.data() : null);
  tx.create(ctx.doc('receipts/' + receiptNo), { v: 2, paymentId: p.paymentId, studentId: student.id, studentName: stu.name, guardianName: stu.guardianName || '', guardianMobile: stu.guardianMobile || '', className: stu.className || '', institutionName: brand.name,
    amountPaise: p.amountPaise, method: p.method, methodLine: payDetailLine(p.method, p.details), details: p.details || {}, paidOn: p.paidOn, time: new Date(Date.now() + 330 * 60000).toISOString().slice(11, 16), note: p.note, reference: p.reference,
    advancePaise: adv, advanceTotalPaise: (stu.advancePaise || 0) + adv, batchName, studentCode: student.id, payableBeforePaise: owedBefore, previousDuePaise: Math.max(0, owedBefore - currentDue), currentDuePaise: currentDue,
    centre: { address: brand.address, mobile: brand.phone, email: brand.email }, brand, assets: { logo: set.logoId || '', sign: set.signId || '', seal: set.sealId || '' },
    layout: { signName: set.signName || '', signTitle: set.signTitle || '', thanks: set.thanks || '', guardianMobile: set.guardianMobile || 'mask', showStudentId: set.showStudentId !== false, showBatch: set.showBatch !== false, showGuardian: set.showGuardian !== false, size: set.defaultSize || 'a5' },
    lines, balanceAfterPaise: balanceAfter, nextDueDate: nextDue, payStatus: lines.length === 1 && lines[0].kind === 'advance' ? 'advance' : balanceAfter > 0 ? 'partial' : 'paid',
    amountWords: amountInWords(p.amountPaise), collectedBy: (p.details && p.details.receivedBy) || prof.ownerName || '', recordedBy: ctx.uid, verifyToken, status: 'posted', createdAt: now });
  tx.update(ctx.ref, { 'counters.receipt': n });
  return { receiptNo, allocations: alloc.allocations, advancePaise: adv };
}
// The same UTR, cheque (number + bank) or card slip reference cannot be used twice, unless the earlier entry failed, bounced or was cancelled.
const REF_FIELD = (key) => (key.startsWith('chq:') ? 'chequeNo' : key.startsWith('pos:') ? 'posRef' : 'utr');
function refClash(snap, key, selfId) {
  const hit = snap ? snap.docs.find((d) => d.id !== selfId && !PAY_DEAD.includes(d.data().status)) : null; if (!hit) return;
  const msg = 'This ' + (key.startsWith('chq:') ? 'cheque' : key.startsWith('pos:') ? 'card slip reference' : 'UTR') + ' is already recorded on ' + (hit.data().receiptNo || hit.data().ackNo || 'another payment') + '. Check it is not the same payment twice.';
  throw new HttpsError('already-exists', msg, { errors: { [REF_FIELD(key)]: msg } });
}
async function batchNameOf(ctx, studentId) { const pre = await ctx.doc('students/' + studentId).get(); return pre.exists && pre.data().batchId ? (((await ctx.doc('batches/' + pre.data().batchId).get()).data() || {}).name || '') : ''; }

exports.tuitionPaymentRecord = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireInstitution(request, data);
  const checked = checkTuitionPayment(data);
  if (!checked.ok) throw invalid(checked);
  const p = checked.clean; const studentId = text(data.studentId, 30); const target = text(data.chargeId, 60);
  if (!STUDENT_ID.test(studentId)) throw new HttpsError('invalid-argument', 'Choose a student.');
  const batchName = await batchNameOf(ctx, studentId);
  const paymentId = 'P-' + nodeCrypto.createHash('sha256').update(ctx.tenantId + ':' + p.idempotencyKey).digest('hex').slice(0, 20).toUpperCase();
  const payRef = ctx.doc('payments/' + paymentId);
  return db.runTransaction(async (tx) => {
    const [inst, pay, student, chargesSnap, dup, rs, studio] = await Promise.all([tx.get(ctx.ref), tx.get(payRef), tx.get(ctx.doc('students/' + studentId)), tx.get(ctx.col('feeCharges').where('studentId', '==', studentId).limit(200)),
      p.refKey ? tx.get(ctx.col('payments').where('refKey', '==', p.refKey).limit(10)) : Promise.resolve(null), tx.get(ctx.doc('config/receiptSettings')), tx.get(ctx.doc('config/studio'))]);
    if (pay.exists) { const y = pay.data(); return { duplicate: true, paymentId, receiptNo: y.receiptNo || '', ackNo: y.ackNo || '', status: y.status, pendingKind: y.pendingKind || '' }; }
    if (!student.exists) throw new HttpsError('not-found', 'Unknown student.');
    refClash(dup, p.refKey, paymentId);
    const charges = chargesSnap.docs.map((d) => ({ id: d.id, ...d.data() })); const now = Timestamp.now();
    const base = { studentId, amountPaise: p.amountPaise, method: p.method, paidOn: p.paidOn, receivedOn: p.paidOn, note: p.note, reference: p.reference, details: p.details, refKey: p.refKey, target, recordedBy: ctx.uid, createdAt: now };
    if (p.pending) {
      // Money not yet confirmed: nothing is taken off the dues and it is not counted as collected. The plan is checked now so a mistake shows early.
      const test = allocatePayment(charges, p.amountPaise, target, true); if (test.error) throw new HttpsError('failed-precondition', test.error);
      const n = ((inst.data().counters || {}).ack || 0) + 1; const ackNo = 'ACK-' + String(n).padStart(6, '0');
      tx.create(payRef, { ...base, allocations: [], advancePaise: 0, receiptNo: '', ackNo, status: 'pending', pendingKind: p.pending });
      tx.update(ctx.ref, { 'counters.ack': n }); audit(tx, ctx, 'payment-pending', { paymentId, studentId, ackNo, amountPaise: p.amountPaise, method: p.method, pendingKind: p.pending });
      return { duplicate: false, paymentId, ackNo, receiptNo: '', status: 'pending', pendingKind: p.pending };
    }
    const r = postTuitionPayment(tx, ctx, { inst, student, charges, p: { ...p, paymentId }, target, batchName, now, rs, studio });
    tx.create(payRef, { ...base, advancePaise: r.advancePaise, allocations: r.allocations, receiptNo: r.receiptNo, status: 'posted' });
    audit(tx, ctx, 'payment-recorded', { paymentId, studentId, receiptNo: r.receiptNo, amountPaise: p.amountPaise, method: p.method });
    return { duplicate: false, paymentId, receiptNo: r.receiptNo, status: 'posted', advancePaise: r.advancePaise };
  });
});

// Moves a pending payment on: verify (UPI, bank, card, other), deposit / clear / bounce (cheque), or mark failed / cancelled.
// Only a verified payment or a cleared cheque reduces the dues and gets a receipt. Every step is kept in the audit trail with old and new status.
const PAY_ACTIONS = ['verify', 'deposit', 'clear', 'bounce', 'fail', 'cancel'];
exports.tuitionPaymentUpdate = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireInstitution(request, data);
  const paymentId = text(data.paymentId, 40); const action = String(data.action || ''); const reason = text(data.reason, 200);
  if (!/^P-[A-F0-9]{20}$/.test(paymentId)) throw new HttpsError('invalid-argument', 'Unknown payment.');
  if (!PAY_ACTIONS.includes(action)) throw new HttpsError('invalid-argument', 'Choose what to do with this payment.');
  const today = todayIST(); const on = data.date ? String(data.date) : today;
  if (!validDate(on) || on > today) throw new HttpsError('invalid-argument', 'Enter a valid date, not in the future.', { errors: { date: 'Enter a valid date, not in the future.' } });
  if (['bounce', 'fail', 'cancel'].includes(action) && reason.length < 5) throw new HttpsError('invalid-argument', 'Write the reason (at least 5 characters). It is kept in the audit trail.', { errors: { reason: 'Write the reason (at least 5 characters).' } });
  const ref = ctx.doc('payments/' + paymentId); const pre = await ref.get();
  if (!pre.exists) throw new HttpsError('not-found', 'Unknown payment.');
  const batchName = await batchNameOf(ctx, pre.data().studentId);
  const newUtr = String(data.utr || '').toUpperCase().replace(/\s/g, '').slice(0, 30);
  return db.runTransaction(async (tx) => {
    const pay = await tx.get(ref); const x = pay.data();
    if (x.status !== 'pending') throw new HttpsError('failed-precondition', 'This payment is no longer pending (it is ' + x.status + ').');
    const isCheque = x.method === 'cheque'; const d = { ...(x.details || {}) }; const now = Timestamp.now();
    if (['deposit', 'clear', 'bounce'].includes(action) && !isCheque) throw new HttpsError('failed-precondition', 'Only a cheque can be deposited, cleared or bounced.');
    if (action === 'verify' && isCheque) throw new HttpsError('failed-precondition', 'A cheque is confirmed by marking it cleared.');
    const log = (to, extra) => audit(tx, ctx, 'payment-' + action, { paymentId, studentId: x.studentId, amountPaise: x.amountPaise, from: x.status + (isCheque ? '/' + (d.chequeStatus || 'received') : ''), to, reason, date: on, ...(extra || {}) });
    if (action === 'deposit') {
      if (d.chequeStatus !== 'received') throw new HttpsError('failed-precondition', 'This cheque is already deposited.');
      d.chequeStatus = 'deposited'; d.depositedOn = on; tx.update(ref, { details: d }); log('pending/deposited'); return { ok: true, status: 'pending' };
    }
    if (action === 'bounce' || action === 'fail' || action === 'cancel') {
      const to = action === 'bounce' ? 'bounced' : action === 'fail' ? 'failed' : 'cancelled';
      if (isCheque) { d.chequeStatus = to; if (to === 'bounced') { d.bouncedOn = on; d.bounceReason = reason; } }
      tx.update(ref, { status: to, details: d, closedReason: reason, closedOn: on, closedBy: ctx.uid, closedAt: now }); log(to); return { ok: true, status: to };
    }
    // verify or clear: confirm the money and post it.
    let refKey = x.refKey || '';
    if (action === 'verify' && (x.method === 'upi' || x.method === 'bank') && !d.utr) {
      if (!/^[A-Z0-9]{8,25}$/.test(newUtr)) throw new HttpsError('invalid-argument', 'Enter the UTR / reference to verify this payment.', { errors: { utr: 'Enter the UTR / reference to verify this payment.' } });
      d.utr = newUtr; refKey = 'utr:' + newUtr;
    }
    const studentRef = ctx.doc('students/' + x.studentId);
    const [inst, student, chargesSnap, dup, rs, studio] = await Promise.all([tx.get(ctx.ref), tx.get(studentRef), tx.get(ctx.col('feeCharges').where('studentId', '==', x.studentId).limit(200)),
      refKey && refKey !== x.refKey ? tx.get(ctx.col('payments').where('refKey', '==', refKey).limit(10)) : Promise.resolve(null), tx.get(ctx.doc('config/receiptSettings')), tx.get(ctx.doc('config/studio'))]);
    if (!student.exists) throw new HttpsError('not-found', 'Unknown student.');
    refClash(dup, refKey, paymentId);
    if (isCheque) { d.chequeStatus = 'cleared'; d.clearedOn = on; } else { d.verifiedOn = on; } // only this Verify step makes the receipt say "Verified"
    const paidOn = isCheque ? on : x.paidOn; const charges = chargesSnap.docs.map((c) => ({ id: c.id, ...c.data() }));
    const p = { paymentId, amountPaise: x.amountPaise, method: x.method, details: d, paidOn, note: x.note || '', reference: d.utr || x.reference || '' };
    const r = postTuitionPayment(tx, ctx, { inst, student, charges, p, target: x.target || '', batchName, now, fallback: true, rs, studio });
    tx.update(ref, { status: 'posted', details: d, refKey, reference: p.reference, paidOn, allocations: r.allocations, advancePaise: r.advancePaise, receiptNo: r.receiptNo, confirmedBy: ctx.uid, confirmedAt: now });
    log('posted', { receiptNo: r.receiptNo }); return { ok: true, status: 'posted', receiptNo: r.receiptNo };
  });
});

exports.tuitionPaymentReverse = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireInstitution(request, data);
  const paymentId = text(data.paymentId, 40); const reason = text(data.reason, 200);
  if (!/^P-[A-F0-9]{20}$/.test(paymentId)) throw new HttpsError('invalid-argument', 'Unknown payment.');
  if (reason.length < 5) throw new HttpsError('invalid-argument', 'Write the reason for the reversal (at least 5 characters).');
  const ref = ctx.doc('payments/' + paymentId);
  await db.runTransaction(async (tx) => {
    const pay = await tx.get(ref); if (!pay.exists) throw new HttpsError('not-found', 'Unknown payment.');
    if (pay.data().status !== 'posted') throw new HttpsError('failed-precondition', 'This payment is already reversed.');
    const x = pay.data(); const sRef = ctx.doc('students/' + x.studentId);
    const [charges, sSnap, others] = await Promise.all([Promise.all(x.allocations.map((a) => tx.get(ctx.doc('feeCharges/' + a.chargeId)))), tx.get(sRef), tx.get(ctx.col('payments').where('studentId', '==', x.studentId).limit(200))]);
    let advance = sSnap.exists ? (sSnap.data().advancePaise || 0) : 0;
    if (x.kind === 'advance-use') advance += x.amountPaise;
    else if ((x.advancePaise || 0) > 0) { if (advance < x.advancePaise) throw new HttpsError('failed-precondition', 'Part of this payment was kept as advance credit and has since been used. Reverse the later credit use first.'); advance -= x.advancePaise; }
    x.allocations.forEach((a, i) => { if (charges[i].exists && charges[i].data().paidPaise < a.amountPaise) throw new HttpsError('failed-precondition', 'A refund was made against this fee. Reverse the refund first (Payments tab, Refunds).'); });
    x.allocations.forEach((a, i) => { const c = charges[i]; if (c.exists) tx.update(c.ref, { paidPaise: Math.max(0, c.data().paidPaise - a.amountPaise), balancePaise: c.data().balancePaise + a.amountPaise }); });
    const now = Timestamp.now();
    if (sSnap.exists) { const last = others.docs.filter((d) => d.id !== paymentId && d.data().status === 'posted' && d.data().kind !== 'advance-use').map((d) => d.data().paidOn).sort().pop() || ''; tx.update(sRef, { advancePaise: advance, lastPaidOn: last }); }
    tx.update(ref, { status: 'reversed', reversedAt: now, reversedBy: ctx.uid, reverseReason: reason });
    if (x.receiptNo) tx.update(ctx.doc('receipts/' + x.receiptNo), { status: 'reversed' });
    tx.create(ctx.doc('audit/' + newEventId('A')), { actor: ctx.uid, action: 'payment-reversed', paymentId, studentId: x.studentId, amountPaise: x.amountPaise, reason, at: now });
  });
  return { ok: true };
});

exports.tuitionPayments = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireInstitution(request, data);
  const studentId = text(data.studentId, 30);
  let snap;
  if (studentId) { if (!STUDENT_ID.test(studentId)) throw new HttpsError('invalid-argument', 'Unknown student.'); snap = await ctx.col('payments').where('studentId', '==', studentId).limit(200).get(); }
  else { const from = validDate(data.from) ? data.from : todayIST().slice(0, 8) + '01'; const to = validDate(data.to) ? data.to : '9999-12-31'; snap = await ctx.col('payments').where('paidOn', '>=', from).where('paidOn', '<=', to).limit(500).get(); }
  const ids = [...new Set(snap.docs.map((d) => d.data().studentId))];
  const studs = ids.length ? await db.getAll(...ids.map((id) => ctx.doc('students/' + id))) : []; const names = {}; studs.forEach((s) => { if (s.exists) names[s.id] = s.data().name; });
  const items = snap.docs.map((d) => { const x = d.data(); return { id: d.id, studentId: x.studentId, studentName: names[x.studentId] || '', amountPaise: x.amountPaise, method: x.method, paidOn: x.paidOn, receiptNo: x.receiptNo, status: x.status, kind: x.kind || '', reference: x.reference || '', advancePaise: x.advancePaise || 0, note: x.note, reverseReason: x.reverseReason || '', allocations: (x.allocations || []).map((l) => ({ chargeId: l.chargeId, amountPaise: l.amountPaise })),
    ackNo: x.ackNo || '', pendingKind: x.pendingKind || '', details: x.details || {}, methodLine: payDetailLine(x.method, x.details), closedReason: x.closedReason || '', receivedOn: x.receivedOn || x.paidOn }; })
    .sort((a, b) => (a.paidOn < b.paidOn ? 1 : a.paidOn > b.paidOn ? -1 : a.receiptNo < b.receiptNo ? 1 : -1));
  return { items };
});
// Pictures for receipts (logo, signature, seal) are kept once each under receiptAssets/{id}, named by their content, and never changed.
// A receipt keeps the ids it was issued with, so a new logo later does not change old receipts. Older receipts without ids use the current logo.
async function receiptAssetUrls(ctx, ids) {
  const want = [...new Set(ids.filter((x) => /^RA-[A-F0-9]{20}$/.test(x)))]; const out = {};
  if (want.length) (await db.getAll(...want.map((id) => ctx.doc('receiptAssets/' + id)))).forEach((d) => { if (d.exists) out[d.id] = d.data().dataUrl; });
  return out;
}
async function liveLogo(ctx) { const [a, b] = await db.getAll(ctx.doc('config/logo'), ctx.doc('config/studioLogo')); return a.exists ? a.data().dataUrl : b.exists ? b.data().dataUrl : ''; }
const VERIFY_BASE = 'https://azizschoolmanagementsystem.com/verify#';
function receiptOut(no, x, assets, logo) {
  const a = x.assets || {}; const { recordedBy, ...rest } = x;
  return { receiptNo: no, ...rest, kind: 'receipt', createdAt: x.createdAt && x.createdAt.toMillis ? x.createdAt.toMillis() : 0, amountWords: x.amountWords || amountInWords(x.amountPaise),
    logo: (a.logo && assets[a.logo]) || logo || '', sign: (a.sign && assets[a.sign]) || '', seal: (a.seal && assets[a.seal]) || '', verifyUrl: x.verifyToken ? VERIFY_BASE + x.verifyToken : '' };
}
// One receipt (R-…, PREFIX-YYYY-…) or one pending acknowledgement (ACK-…). Owner only, inside the owner's own institution.
exports.tuitionReceipt = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireInstitution(request, data);
  const ack = text(data.ackNo, 20);
  if (ack) {
    if (!/^ACK-[0-9]{6,}$/.test(ack)) throw new HttpsError('invalid-argument', 'Unknown acknowledgement.');
    const q = await ctx.col('payments').where('ackNo', '==', ack).limit(1).get(); if (q.empty) throw new HttpsError('not-found', 'Unknown acknowledgement.');
    const x = q.docs[0].data(); const [st, rs, studio] = await db.getAll(ctx.doc('students/' + x.studentId), ctx.doc('config/receiptSettings'), ctx.doc('config/studio')); const s = st.exists ? st.data() : {}; const set = rs.exists ? rs.data() : {};
    const assets = await receiptAssetUrls(ctx, [set.logoId || '', set.signId || '', set.sealId || '']); const logo = set.logoId ? '' : await liveLogo(ctx);
    return { kind: 'ack', receiptNo: ack, status: x.status, pendingKind: x.pendingKind || '', studentName: s.name || '', studentCode: x.studentId, className: s.className || '', guardianName: s.guardianName || '', guardianMobile: s.guardianMobile || '',
      amountPaise: x.amountPaise, amountWords: amountInWords(x.amountPaise), method: x.method, methodLine: payDetailLine(x.method, x.details), details: x.details || {}, paidOn: x.receivedOn || x.paidOn, note: x.note || '', lines: [], closedReason: x.closedReason || '',
      brand: liveBrand(ctx.inst, set, studio.exists ? studio.data() : null),
      layout: { signName: set.signName || '', signTitle: set.signTitle || '', thanks: '', guardianMobile: set.guardianMobile || 'mask', showStudentId: set.showStudentId !== false, showBatch: false, showGuardian: set.showGuardian !== false, size: set.defaultSize || 'a5' },
      logo: (set.logoId && assets[set.logoId]) || logo, sign: assets[set.signId] || '', seal: assets[set.sealId] || '', verifyUrl: '' };
  }
  const no = text(data.receiptNo, 24); if (!RECEIPT_NO.test(no)) throw new HttpsError('invalid-argument', 'Unknown receipt.');
  const ref = ctx.doc('receipts/' + no); const r = await ref.get(); if (!r.exists) throw new HttpsError('not-found', 'Unknown receipt.');
  let x = r.data();
  // A receipt issued before verification existed gets its verification code the first time it is opened (only that field is added).
  if (!x.verifyToken && x.status === 'posted') { const rs = await ctx.doc('config/receiptSettings').get(); if (!rs.exists || rs.data().verify !== false) {
    const token = nodeCrypto.randomBytes(18).toString('base64url'); const b = db.batch(); b.create(db.doc('receiptVerify/' + token), { tenantId: ctx.tenantId, receiptNo: no, createdAt: Timestamp.now() }); b.update(ref, { verifyToken: token }); await b.commit(); x = { ...x, verifyToken: token }; } }
  // Centre details missing from the saved receipt (older receipts kept only the registered name) are filled from the current Centre Profile for display.
  // Only how the centre is named and reached is filled in; every amount, date, status and number stays exactly as it was saved.
  const [rs2, studio] = await db.getAll(ctx.doc('config/receiptSettings'), ctx.doc('config/studio')); const live = liveBrand(ctx.inst, rs2.exists ? rs2.data() : {}, studio.exists ? studio.data() : null);
  const old = x.brand || {}; const brand = {}; for (const k of Object.keys(live)) brand[k] = (k === 'name' ? (old.name && old.name !== ctx.inst.name ? old.name : '') : old[k]) || live[k] || (k === 'name' ? old.name || x.institutionName || '' : '');
  x = { ...x, brand };
  const a = x.assets || {}; const assets = await receiptAssetUrls(ctx, [a.logo || '', a.sign || '', a.seal || '']); const logo = a.logo ? '' : await liveLogo(ctx);
  return receiptOut(no, x, assets, logo);
});
// Up to 50 receipts at once for one PDF (bulk download). Owner only.
exports.tuitionReceiptsBulk = onCall({ memory: '512MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireInstitution(request, data);
  const list = Array.isArray(data.receiptNos) ? [...new Set(data.receiptNos.map((x) => String(x)))].filter((x) => RECEIPT_NO.test(x)).slice(0, 50) : [];
  if (!list.length) throw new HttpsError('invalid-argument', 'Choose the receipts to download.');
  const docs = (await db.getAll(...list.map((no) => ctx.doc('receipts/' + no)))).filter((d) => d.exists);
  const assets = await receiptAssetUrls(ctx, docs.flatMap((d) => Object.values(d.data().assets || {}))); const logo = docs.some((d) => !(d.data().assets || {}).logo) ? await liveLogo(ctx) : '';
  return { items: docs.map((d) => receiptOut(d.id, d.data(), assets, logo)) };
});
// Receipt settings (Settings → Fee Settings → Receipt). Empty fields fall back to the Centre Profile and the Profile Studio centre details.
// Setup checklist on the tuition dashboard (owner only, tuition accounts only). It reads the saved setup and, when asked, keeps the
// owner's choice to skip a step or to hide the checklist in config/onboarding. Nothing else is written.
exports.tuitionSetupStatus = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireInstitution(request, data);
  if (ctx.inst.type !== 'tuition') throw new HttpsError('failed-precondition', 'The setup checklist is for tuition accounts.');
  const obRef = ctx.doc('config/onboarding');
  const act = text(data.action, 20); const step = text(data.step, 20);
  if (act) {
    if (!['skip', 'unskip', 'dismiss', 'restore'].includes(act) || ((act === 'skip' || act === 'unskip') && !SETUP_STEPS.includes(step))) throw new HttpsError('invalid-argument', 'Unknown checklist action.');
    const patch = act === 'dismiss' ? { dismissed: true } : act === 'restore' ? { dismissed: false } : { skipped: act === 'skip' ? FieldValue.arrayUnion(step) : FieldValue.arrayRemove(step) };
    await obRef.set({ ...patch, updatedAt: Timestamp.now(), by: ctx.uid }, { merge: true });
  }
  const [ob, studio, photo, logo, rs] = await db.getAll(obRef, ctx.doc('config/studio'), ctx.doc('config/studioPhoto'), ctx.doc('config/studioLogo'), ctx.doc('config/receiptSettings'), { fieldMask: ['bytes', 'logoId', 'updatedAt', 'pro', 'design', 'dismissed', 'skipped'] });
  const first = await ctx.col('students').limit(1).get();
  return tuitionSetupSteps({ profile: ctx.inst.profile || {}, studio: studio.exists ? studio.data() : null, hasPhoto: photo.exists, hasLogo: logo.exists || !!(rs.exists && rs.data().logoId),
    receiptSaved: rs.exists, students: first.size, onboarding: ob.exists ? ob.data() : {} });
});
exports.tuitionReceiptSettingsGet = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const ctx = await requireInstitution(request, request.data);
  const [rs, studio] = await db.getAll(ctx.doc('config/receiptSettings'), ctx.doc('config/studio')); const set = rs.exists ? rs.data() : {};
  const assets = await receiptAssetUrls(ctx, [set.logoId || '', set.signId || '', set.sealId || '']);
  const { updatedAt, by, ...settings } = set;
  return { settings: checkReceiptSettings(settings).clean, saved: rs.exists, logo: (set.logoId && assets[set.logoId]) || '', liveLogo: set.logoId ? '' : await liveLogo(ctx), sign: assets[set.signId] || '', seal: assets[set.sealId] || '', nextNo: ((ctx.inst.counters || {}).receipt || 0) + 1,
    defaults: (() => { const d = liveBrand(ctx.inst, {}, studio.exists ? studio.data() : null); return { displayName: d.name, tagline: d.tagline, address: d.address, phone: d.phone, email: d.email, website: d.website, signName: d.owner }; })() };
});
exports.tuitionReceiptSettingsSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireInstitution(request, data);
  const checked = checkReceiptSettings(data.values || {}); if (!checked.ok) throw invalid(checked);
  const ref = ctx.doc('config/receiptSettings'); const old = (await ref.get()).data() || {}; const ids = { logoId: old.logoId || '', signId: old.signId || '', sealId: old.sealId || '' }; const writes = [];
  for (const [key, field] of [['logo', 'logoId'], ['sign', 'signId'], ['seal', 'sealId']]) {
    const img = (data.images || {})[key];
    if (img === null || img === 'remove') ids[field] = '';
    else if (typeof img === 'string' && img) { const c = checkLogo(img); if (c.error) throw new HttpsError('invalid-argument', c.error.replace('logo', key === 'logo' ? 'logo' : key === 'sign' ? 'signature' : 'seal'), { errors: { [key]: c.error } });
      const id = 'RA-' + nodeCrypto.createHash('sha256').update(c.dataUrl).digest('hex').slice(0, 20).toUpperCase(); ids[field] = id; writes.push([id, c]); }
  }
  const now = Timestamp.now(); const batch = db.batch();
  for (const [id, c] of writes) batch.set(ctx.doc('receiptAssets/' + id), { dataUrl: c.dataUrl, mime: c.mime, bytes: c.bytes, createdAt: now, by: ctx.uid });
  batch.set(ref, { ...checked.clean, ...ids, updatedAt: now, by: ctx.uid });
  batch.create(ctx.doc('audit/' + newEventId('A')), { actor: ctx.uid, action: 'receipt-settings-saved', from: { prefix: old.prefix || '', verify: old.verify !== false }, to: { prefix: checked.clean.prefix, verify: checked.clean.verify }, at: now });
  await batch.commit(); return { ok: true };
});
// Public receipt check, opened from the QR code. Needs no sign-in, so it shows only what proves the receipt: centre, number, date, amount
// and whether it still stands. The code is 144 random bits, so receipts cannot be guessed or listed; nothing about the student is shown.
exports.tuitionReceiptVerify = onCall({ memory: '256MiB', timeoutSeconds: 20 }, async (request) => {
  const token = String((request.data || {}).token || ''); if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) throw new HttpsError('not-found', 'This receipt could not be found.');
  const v = await db.doc('receiptVerify/' + token).get(); if (!v.exists) throw new HttpsError('not-found', 'This receipt could not be found.');
  const { tenantId, receiptNo } = v.data(); const r = await db.doc('institutions/' + tenantId + '/receipts/' + receiptNo).get();
  if (!r.exists || r.data().verifyToken !== token) throw new HttpsError('not-found', 'This receipt could not be found.');
  const x = r.data(); const valid = x.status === 'posted';
  return { institutionName: (x.brand && x.brand.name) || x.institutionName || '', receiptNo, paidOn: x.paidOn, amountPaise: x.amountPaise, status: x.status === 'posted' ? 'Paid' : x.status === 'reversed' ? 'Reversed' : x.status === 'refunded' ? 'Refunded' : 'Not valid', valid };
});

exports.tuitionAttendanceGet = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireMember(request, data, ['owner', 'teacher'], 'attendance');
  const batchId = text(data.batchId, 30); const date = data.date;
  if (!BATCH_ID.test(batchId) || !validDate(date)) throw new HttpsError('invalid-argument', 'Choose a batch and a date.');
  const theBatch = await ctx.doc('batches/' + batchId).get(); if (!theBatch.exists || !canReachBatch(ctx, theBatch.data())) throw new HttpsError('permission-denied', 'This batch is not assigned to you.');
  const students = await ctx.col('students').where('status', '==', 'active').limit(600).get();
  const mine = students.docs.filter((d) => d.data().batchId === batchId).sort((a, b) => (a.data().nameLower < b.data().nameLower ? -1 : 1));
  const marks = mine.length ? await db.getAll(...mine.map((d) => ctx.doc('attendance/' + date + '_' + batchId + '_' + d.id))) : [];
  return { items: mine.map((d, i) => ({ studentId: d.id, name: d.data().name, status: marks[i].exists ? marks[i].data().status : '' })) };
});
exports.tuitionAttendanceMark = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireMember(request, data, ['owner', 'teacher'], 'attendance');
  const batchId = text(data.batchId, 30);
  if (!BATCH_ID.test(batchId)) throw new HttpsError('invalid-argument', 'Choose a batch.');
  const checked = checkAttendanceEntries(data.entries, data.date);
  if (checked.error) throw new HttpsError('invalid-argument', checked.error);
  const batch = await ctx.doc('batches/' + batchId).get();
  if (!batch.exists || batch.data().status !== 'active') throw new HttpsError('not-found', 'Unknown batch.');
  if (!canReachBatch(ctx, batch.data())) throw new HttpsError('permission-denied', 'This batch is not assigned to you.');
  const ids = checked.entries.map((e) => e.studentId);
  const studs = await db.getAll(...ids.map((id) => ctx.doc('students/' + id)));
  for (const s of studs) if (!s.exists || s.data().status !== 'active' || s.data().batchId !== batchId) throw new HttpsError('failed-precondition', 'Every student must be active and assigned to this batch.');
  const refs = checked.entries.map((e) => ctx.doc('attendance/' + data.date + '_' + batchId + '_' + e.studentId));
  const old = await db.getAll(...refs); const now = Timestamp.now(); const write = db.batch(); const changes = [];
  checked.entries.forEach((e, i) => {
    if (old[i].exists && old[i].data().status !== e.status) changes.push({ studentId: e.studentId, from: old[i].data().status, to: e.status });
    write.set(refs[i], { studentId: e.studentId, batchId, date: data.date, status: e.status, markedBy: ctx.uid, createdAt: old[i].exists ? old[i].data().createdAt : now, updatedAt: now });
  });
  if (changes.length) write.create(ctx.doc('audit/' + newEventId('A')), { actor: ctx.uid, action: 'attendance-corrected', batchId, date: data.date, changes: changes.slice(0, 100), at: now });
  await write.commit();
  return { saved: checked.entries.length, corrected: changes.length };
});
exports.tuitionAttendanceHistory = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireMember(request, data, ['owner', 'teacher'], 'attendance');
  if (!validDate(data.from) || !validDate(data.to) || data.to < data.from) throw new HttpsError('invalid-argument', 'Choose a start and an end date.');
  if ((new Date(data.to) - new Date(data.from)) / 86400000 > 92) throw new HttpsError('invalid-argument', 'Choose a range of at most 92 days.');
  const batchId = text(data.batchId, 30); const studentId = text(data.studentId, 30);
  if (ctx.role === 'teacher') { if (!BATCH_ID.test(batchId)) throw new HttpsError('invalid-argument', 'Choose a batch.'); const tb = await ctx.doc('batches/' + batchId).get(); if (!tb.exists || !canReachBatch(ctx, tb.data())) throw new HttpsError('permission-denied', 'This batch is not assigned to you.'); }
  const snap = await ctx.col('attendance').where('date', '>=', data.from).where('date', '<=', data.to).limit(3000).get();
  const rows = snap.docs.map((d) => d.data()).filter((x) => (!batchId || x.batchId === batchId) && (!studentId || x.studentId === studentId));
  const ids = [...new Set(rows.map((x) => x.studentId))].slice(0, 400);
  const studs = ids.length ? await db.getAll(...ids.map((id) => ctx.doc('students/' + id))) : []; const names = {}; studs.forEach((s) => { if (s.exists) names[s.id] = s.data().name; });
  const per = {};
  for (const x of rows) { const r = per[x.studentId] || (per[x.studentId] = { studentId: x.studentId, name: names[x.studentId] || '', present: 0, absent: 0, late: 0, excused: 0 }); r[x.status] += 1; }
  return { students: Object.values(per).sort((a, b) => (a.name < b.name ? -1 : 1)), records: rows.length, days: [...new Set(rows.map((x) => x.date))].length,
    items: rows.sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 300).map((x) => ({ date: x.date, studentId: x.studentId, name: names[x.studentId] || '', batchId: x.batchId, status: x.status })) };
});

exports.tuitionDashboard = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const ctx = await requireInstitution(request, request.data);
  const today = todayIST(); const cycle = cycleOf(today);
  await ensureCharges(ctx, cycle);
  const [month, open, pays] = await Promise.all([ctx.col('feeCharges').where('cycle', '==', cycle).limit(600).get(), ctx.col('feeCharges').where('balancePaise', '>', 0).limit(900).get(),
    ctx.col('payments').where('paidOn', '>=', cycle + '-01').where('paidOn', '<=', cycle + '-31').limit(900).get()]);
  const sum = (docs, f) => docs.reduce((t, d) => t + f(d.data()), 0);
  const u = ctx.inst.usage || {};
  return { activeStudents: u.activeStudents || 0, batches: u.batches || 0, limits: ctx.inst.limits, cycle,
    expectedPaise: sum(month.docs, (x) => (x.kind === 'monthly' ? x.amountPaise : 0)), collectedPaise: sum(pays.docs, (x) => (x.status === 'posted' && x.kind !== 'advance-use' ? x.amountPaise : 0)),
    pendingPaise: sum(open.docs, (x) => x.balancePaise), overdueCount: open.docs.filter((d) => chargeStatus(d.data(), today, graceOf(ctx)) === 'overdue').length, ...(await coachingDashboardExtra(ctx)) };
});
// Coaching dashboard extras: team size and a quick look at every active batch.
async function coachingDashboardExtra(ctx) {
  if (ctx.inst.type !== 'coaching') return {};
  const [teachers, batches, students] = await Promise.all([ctx.col('teachers').limit(60).get(), ctx.col('batches').where('status', '==', 'active').limit(100).get(), ctx.col('students').where('status', '==', 'active').limit(600).get()]);
  const counts = {}; students.docs.forEach((d) => { const b = d.data().batchId; if (b) counts[b] = (counts[b] || 0) + 1; });
  return { teachers: teachers.docs.filter((d) => d.data().status !== 'inactive').length, maxTeachers: MAX_COACHING_TEACHERS, batchOverview: batches.docs.map((d) => ({ id: d.id, name: d.data().name, className: d.data().className, students: counts[d.id] || 0, teachers: (d.data().teacherIds || []).length })).sort((a, b) => (a.name < b.name ? -1 : 1)) };
}
exports.tuitionReport = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireMember(request, data, ['owner'], 'reports');
  const cycle = CYCLE.test(String(data.cycle || '')) ? data.cycle : cycleOf(todayIST());
  const [month, open, pays] = await Promise.all([ctx.col('feeCharges').where('cycle', '==', cycle).limit(900).get(), ctx.col('feeCharges').where('balancePaise', '>', 0).limit(900).get(),
    ctx.col('payments').where('paidOn', '>=', cycle + '-01').where('paidOn', '<=', cycle + '-31').limit(900).get()]);
  const posted = pays.docs.map((d) => d.data()).filter((x) => x.status === 'posted' && x.kind !== 'advance-use');
  const byMethod = { cash: 0, upi: 0, bank: 0, cheque: 0, other: 0 }; posted.forEach((x) => { byMethod[x.method] = (byMethod[x.method] || 0) + x.amountPaise; });
  const billed = month.docs.reduce((t, d) => t + d.data().amountPaise, 0);
  const arrears = open.docs.filter((d) => d.data().dueDate < cycle + '-01').reduce((t, d) => t + d.data().balancePaise, 0);
  const outstanding = open.docs.filter((d) => d.data().dueDate <= cycle + '-31').reduce((t, d) => t + d.data().balancePaise, 0);
  return { cycle, billedPaise: billed, receiptsPaise: posted.reduce((t, x) => t + x.amountPaise, 0), receiptCount: posted.length, arrearsPaise: arrears, outstandingPaise: outstanding, byMethod };
});

// ---- Fees & Finance (Phase 1): advance credit, discounts and waivers, extra fees, the class-wise picture and the student ledger (coaching owner) ----
// Advance credit: money paid before any charge exists is kept on the student. When a charge appears, the credit settles it (oldest first). It is logged
// as a payment of kind "advance-use" with no receipt and is never counted as new cash; reversing it gives the credit back.
async function useAdvance(ctx, studentId) {
  const sRef = ctx.doc('students/' + studentId);
  return db.runTransaction(async (tx) => {
    const [s, cs] = await Promise.all([tx.get(sRef), tx.get(ctx.col('feeCharges').where('studentId', '==', studentId).limit(200))]);
    const adv = s.exists ? (s.data().advancePaise || 0) : 0; if (adv <= 0) return 0;
    const charges = cs.docs.map((d) => ({ id: d.id, ...d.data() })); const open = charges.reduce((t, c) => t + Math.max(0, c.amountPaise - c.paidPaise), 0);
    const take = Math.min(adv, open); if (take <= 0) return 0;
    const alloc = allocatePayment(charges, take, '', false); if (alloc.error) return 0;
    const byId = Object.fromEntries(charges.map((c) => [c.id, c]));
    for (const a of alloc.allocations) { const c = byId[a.chargeId]; tx.update(ctx.doc('feeCharges/' + c.id), { paidPaise: c.paidPaise + a.amountPaise, balancePaise: c.balancePaise - a.amountPaise }); }
    const paymentId = 'P-' + nodeCrypto.createHash('sha256').update(ctx.tenantId + ':adv:' + studentId + ':' + Date.now() + nodeCrypto.randomBytes(4).toString('hex')).digest('hex').slice(0, 20).toUpperCase();
    tx.create(ctx.doc('payments/' + paymentId), { studentId, amountPaise: take, method: 'advance', kind: 'advance-use', paidOn: todayIST(), note: 'Advance credit used', reference: '', advancePaise: 0, allocations: alloc.allocations, receiptNo: '', status: 'posted', recordedBy: 'system', createdAt: Timestamp.now() });
    tx.update(sRef, { advancePaise: adv - take });
    return take;
  });
}
// A discount or waiver on one charge. The reason is required and kept in the audit trail; the first amount is kept on the charge.
exports.coachingChargeRelief = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireCoaching(request, data, ['owner']);
  const chargeId = text(data.chargeId, 60); const type = data.type === 'waiver' ? 'waiver' : data.type === 'discount' ? 'discount' : ''; const reason = text(data.reason, 200);
  if (!/^ST-[A-Z0-9]{6,20}_[A-Za-z0-9-]{3,10}$/.test(chargeId)) throw new HttpsError('invalid-argument', 'Unknown charge.');
  if (!type) throw new HttpsError('invalid-argument', 'Choose discount or waiver.');
  if (reason.length < 5) throw new HttpsError('invalid-argument', 'Write the reason (at least 5 characters). It is kept in the audit trail.');
  const raw = data.amount === undefined || data.amount === null ? '' : String(data.amount).trim(); const amountPaise = raw === '' ? null : rupeesToPaise(raw);
  if (raw !== '' && amountPaise === null) throw new HttpsError('invalid-argument', 'Enter the amount in rupees.');
  const ref = ctx.doc('feeCharges/' + chargeId);
  await db.runTransaction(async (tx) => {
    const c = await tx.get(ref); if (!c.exists) throw new HttpsError('not-found', 'Unknown charge.');
    const r = applyRelief(c.data(), type, amountPaise); if (r.error) throw new HttpsError('failed-precondition', r.error);
    tx.update(ref, { amountPaise: r.amountPaise, balancePaise: r.balancePaise, originalAmountPaise: r.originalAmountPaise, discountPaise: r.discountPaise, waivedPaise: r.waivedPaise });
    tx.create(ctx.doc('audit/' + newEventId('A')), { actor: ctx.uid, action: 'charge-' + type, chargeId, studentId: c.data().studentId, from: c.data().amountPaise, to: r.amountPaise, amountPaise: r.taken, reason, at: Timestamp.now() });
  });
  return { ok: true };
});
// Exam fee or any other fee, for one student or for every active student of a class. Sending the same request twice makes nothing twice.
exports.coachingChargeAdd = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireCoaching(request, data, ['owner']);
  const checked = checkCharge(data); if (!checked.ok) throw invalid(checked); const c = checked.clean;
  let studs;
  if (c.studentId) { const d = await ctx.doc('students/' + c.studentId).get(); if (!d.exists) throw new HttpsError('not-found', 'Unknown student.'); studs = [d]; }
  else { const q = await ctx.col('students').where('status', '==', 'active').limit(400).get(); studs = q.docs.filter((d) => d.data().className === c.className); if (!studs.length) throw new HttpsError('failed-precondition', 'There are no active students in that class.'); }
  const idOf = (d) => d.id + '_X' + nodeCrypto.createHash('sha256').update(ctx.tenantId + ':' + c.idempotencyKey + ':' + d.id).digest('hex').slice(0, 8).toUpperCase();
  const existing = await db.getAll(...studs.map((d) => ctx.doc('feeCharges/' + idOf(d))));
  const todo = studs.filter((d, i) => !existing[i].exists); const now = Timestamp.now();
  for (let i = 0; i < todo.length; i += 400) {
    const batch = db.batch();
    for (const d of todo.slice(i, i + 400)) batch.create(ctx.doc('feeCharges/' + idOf(d)), { studentId: d.id, cycle: cycleOf(c.dueDate), kind: c.kind, title: c.title, dueDate: c.dueDate, amountPaise: c.amountPaise, originalAmountPaise: c.amountPaise, paidPaise: 0, balancePaise: c.amountPaise, createdAt: now, createdBy: ctx.uid });
    await batch.commit();
  }
  if (todo.length) await ctx.doc('audit/' + newEventId('A')).create({ actor: ctx.uid, action: 'charge-added', kind: c.kind, title: c.title, amountPaise: c.amountPaise, students: todo.length, className: c.className, studentId: c.studentId, at: now });
  for (const d of todo) if ((d.data().advancePaise || 0) > 0) await useAdvance(ctx, d.id);
  return { created: todo.length, skipped: studs.length - todo.length };
});
// The whole fees picture for one month: totals, ageing, a card for each class and a row for each active student (search and filters happen on the screen).
exports.coachingFeesByClass = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireCoaching(request, data, ['owner']);
  const today = todayIST(); const current = cycleOf(today); const cycle = CYCLE.test(String(data.cycle || '')) ? data.cycle : current;
  if (cycle === current) await ensureCharges(ctx, current);
  const [stu, cyc, open, bat] = await Promise.all([ctx.col('students').where('status', '==', 'active').limit(600).get(), ctx.col('feeCharges').where('cycle', '==', cycle).limit(900).get(),
    ctx.col('feeCharges').where('balancePaise', '>', 0).limit(900).get(), ctx.col('batches').limit(100).get()]);
  const names = {}; bat.docs.forEach((d) => { names[d.id] = d.data().name || ''; });
  const sum = classSummary({ students: stu.docs.map((d) => ({ id: d.id, ...d.data() })), charges: [...cyc.docs, ...open.docs].map((d) => ({ id: d.id, ...d.data() })), cycle, today, grace: graceOf(ctx), classFees: (ctx.inst.profile || {}).classFees || {} });
  return { cycle, today, graceDays: graceOf(ctx), totals: sum.totals, ageing: sum.ageing, classes: sum.classes, rows: sum.rows.map((r) => ({ ...r, batchName: names[r.batchId] || '' })) };
});
// One student's complete money history: every charge with its discounts and waivers, every payment, the advance credit and the lifetime totals.
exports.coachingStudentLedger = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireCoaching(request, data, ['owner']);
  const studentId = text(data.studentId, 30); if (!STUDENT_ID.test(studentId)) throw new HttpsError('invalid-argument', 'Unknown student.');
  const today = todayIST(); const grace = graceOf(ctx);
  const [s, cs, ps] = await Promise.all([ctx.doc('students/' + studentId).get(), ctx.col('feeCharges').where('studentId', '==', studentId).limit(300).get(), ctx.col('payments').where('studentId', '==', studentId).limit(300).get()]);
  if (!s.exists) throw new HttpsError('not-found', 'Unknown student.');
  const st = s.data(); const batch = st.batchId ? await ctx.doc('batches/' + st.batchId).get() : null;
  const charges = cs.docs.map((d) => { const x = d.data(); return { id: d.id, cycle: x.cycle, kind: x.kind, title: x.title || '', dueDate: x.dueDate, originalAmountPaise: x.originalAmountPaise ?? x.amountPaise, discountPaise: x.discountPaise || 0, waivedPaise: x.waivedPaise || 0,
    amountPaise: x.amountPaise, refundedPaise: x.refundedPaise || 0, paidPaise: x.paidPaise, balancePaise: x.balancePaise, status: chargeStatus(x, today, grace) }; }).sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.id < b.id ? -1 : 1));
  const payments = ps.docs.map((d) => { const x = d.data(); return { id: d.id, receiptNo: x.receiptNo || '', paidOn: x.paidOn, amountPaise: x.amountPaise, method: x.method, kind: x.kind || '', reference: x.reference || '', status: x.status, note: x.note || '', advancePaise: x.advancePaise || 0, reverseReason: x.reverseReason || '' }; })
    .sort((a, b) => (a.paidOn < b.paidOn ? 1 : a.paidOn > b.paidOn ? -1 : a.id < b.id ? 1 : -1));
  const total = (k) => charges.reduce((t, c) => t + c[k], 0); const cash = payments.filter((p) => p.status === 'posted' && p.kind !== 'advance-use');
  const open = charges.filter((c) => c.balancePaise > 0).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
  return { student: { id: studentId, name: st.name, className: st.className, batchName: batch && batch.exists ? batch.data().name : '', guardianName: st.guardianName, guardianMobile: st.guardianMobile, joiningDate: st.joiningDate, joiningTime: st.joiningTime || '', status: st.status,
      monthlyFeePaise: planFor(st.feePlan, current_(today), st).monthlyFeePaise || 0, monthlyDiscountPaise: st.monthlyDiscountPaise || 0, dueDay: planFor(st.feePlan, current_(today), st).dueDay || st.dueDay },
    totals: { originalPaise: total('originalAmountPaise'), discountPaise: total('discountPaise'), waivedPaise: total('waivedPaise'), billedPaise: total('amountPaise'), paidPaise: total('paidPaise'), outstandingPaise: total('balancePaise'), advancePaise: st.advancePaise || 0,
      lastPaidOn: cash.length ? cash.map((p) => p.paidOn).sort().pop() : '', nextDue: open.length ? open[0].dueDate : '' }, charges, payments, today };
});
function current_(today) { return cycleOf(today); }

// ---- Fees & Finance Phase 2: teacher salaries, expenses, recurring templates, other income. Owner only. ----
// Money is whole paise. Nothing is deleted: a wrong entry is reversed with a reason, and the audit trail keeps who did it and when.
const TEACHER_REF = /^TC-[A-Z0-9]{6,20}$/;
const srNo = (n) => 'SR-' + String(n).padStart(6, '0');
const idFrom = (ctx, prefix, key) => prefix + '-' + nodeCrypto.createHash('sha256').update(ctx.tenantId + ':' + key).digest('hex').slice(0, 20).toUpperCase();
const dateRange = (data) => { const t = todayIST(); const to = validDate(data.to) ? data.to : t; const from = validDate(data.from) ? data.from : to.slice(0, 8) + '01'; return { from, to }; };
async function categoriesOf(ctx) {
  const d = await ctx.doc('config/financeCategories').get(); const x = d.exists ? d.data() : {};
  return { expense: categoryList(DEFAULT_EXPENSE_CATEGORIES, x.expense), income: categoryList(DEFAULT_INCOME_CATEGORIES, x.income), customExpense: x.expense || [], customIncome: x.income || [] };
}
// One due per teacher per month, with a fixed id so opening the screen twice never makes two. A month's amount is fixed when it is created.
async function ensureSalaryDues(ctx, teacherId, t) {
  const cycles = salaryCycles(t.salaryPlan, todayIST());
  await Promise.all(cycles.map(async (cycle) => {
    const base = salaryFor(t.salaryPlan, cycle); if (base <= 0) return;
    try { await ctx.doc('salaryDues/' + teacherId + '_' + cycle).create({ teacherId, cycle, basePaise: base, bonusPaise: 0, deductionPaise: 0, amountPaise: base, paidPaise: 0, balancePaise: base, createdAt: Timestamp.now() }); }
    catch (error) { if (error.code !== 6) throw error; }
  }));
}
exports.coachingCategoryList = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const ctx = await requireCoaching(request, request.data, ['owner']); const c = await categoriesOf(ctx);
  return { expense: c.expense, income: c.income, customExpense: c.customExpense, customIncome: c.customIncome, defaultExpense: DEFAULT_EXPENSE_CATEGORIES, defaultIncome: DEFAULT_INCOME_CATEGORIES };
});
// Add or remove one of the owner's own categories. The built-in ones stay. Old entries keep the name they were saved with.
exports.coachingCategorySave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']);
  const kind = data.kind === 'income' ? 'income' : data.kind === 'expense' ? 'expense' : ''; if (!kind) throw new HttpsError('invalid-argument', 'Choose expense or income.');
  const defaults = kind === 'income' ? DEFAULT_INCOME_CATEGORIES : DEFAULT_EXPENSE_CATEGORIES; const ref = ctx.doc('config/financeCategories');
  return db.runTransaction(async (tx) => {
    const d = await tx.get(ref); const custom = (d.exists && Array.isArray(d.data()[kind]) ? d.data()[kind] : []).slice();
    if (data.remove) { const k = String(data.remove).toLowerCase(); const next = custom.filter((n) => n.toLowerCase() !== k); if (next.length === custom.length) throw new HttpsError('failed-precondition', 'Only your own categories can be removed.'); tx.set(ref, { [kind]: next, updatedAt: Timestamp.now() }, { merge: true }); audit(tx, ctx, 'category-removed', { kind, name: String(data.remove).slice(0, 40) }); return { ok: true }; }
    const c = cleanCategory(data.add); if (c.error) throw new HttpsError('invalid-argument', c.error);
    if (categoryList(defaults, custom).some((n) => n.toLowerCase() === c.name.toLowerCase())) throw new HttpsError('already-exists', 'That category is already in the list.');
    if (custom.length >= MAX_CUSTOM_CATEGORIES) throw new HttpsError('resource-exhausted', 'You can add up to ' + MAX_CUSTOM_CATEGORIES + ' categories. Remove one you no longer use.');
    tx.set(ref, { [kind]: [...custom, c.name], updatedAt: Timestamp.now() }, { merge: true }); audit(tx, ctx, 'category-added', { kind, name: c.name }); return { ok: true, name: c.name };
  });
});

// ---------- Teacher salaries ----------
exports.coachingSalarySet = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']);
  const teacherId = text(data.teacherId, 30); if (!TEACHER_REF.test(teacherId)) throw new HttpsError('invalid-argument', 'Choose a teacher.');
  const checked = checkSalarySet(data); if (!checked.ok) throw invalid(checked); const { paise, from } = checked.clean; const ref = ctx.doc('teachers/' + teacherId);
  await db.runTransaction(async (tx) => {
    const t = await tx.get(ref); if (!t.exists) throw new HttpsError('not-found', 'Unknown teacher.');
    const plan = (Array.isArray(t.data().salaryPlan) ? t.data().salaryPlan : []).filter((e) => e.from !== from).concat([{ from, paise }]).sort((a, b) => (a.from < b.from ? -1 : 1)).slice(-24);
    tx.update(ref, { salaryPlan: plan, monthlySalaryPaise: salaryFor(plan, cycleOf(todayIST())) });
    audit(tx, ctx, 'salary-set', { teacherId, from, amountPaise: paise });
  });
  return { ok: true };
});
exports.coachingSalaryOverview = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']);
  const today = todayIST(); const cycle = CYCLE.test(String(data.cycle || '')) ? data.cycle : cycleOf(today);
  const ts = await ctx.col('teachers').limit(60).get(); await Promise.all(ts.docs.map((d) => ensureSalaryDues(ctx, d.id, d.data())));
  const [mon, open, paid] = await Promise.all([ctx.col('salaryDues').where('cycle', '==', cycle).limit(100).get(), ctx.col('salaryDues').where('balancePaise', '>', 0).limit(400).get(), ctx.col('salaryPayments').where('paidOn', '>=', cycle + '-01').where('paidOn', '<=', cycle + '-31').limit(400).get()]);
  const thisMonth = {}; mon.docs.forEach((d) => { thisMonth[d.data().teacherId] = d.data(); }); const owed = {}; open.docs.forEach((d) => { const x = d.data(); owed[x.teacherId] = (owed[x.teacherId] || 0) + x.balancePaise; });
  const paidBy = {}; let paidTotal = 0; paid.docs.forEach((d) => { const x = d.data(); if (x.status !== 'posted') return; paidBy[x.teacherId] = (paidBy[x.teacherId] || 0) + x.amountPaise; paidTotal += x.amountPaise; });
  const items = ts.docs.map((d) => { const t = d.data(); const m = thisMonth[d.id]; const total = owed[d.id] || 0; const monthBalance = m ? m.balancePaise : 0;
    return { id: d.id, name: t.name, status: t.status || 'active', subjects: t.subjects || [], mobile: t.mobile || '', salaryPaise: salaryFor(t.salaryPlan, cycle), monthPayablePaise: m ? m.amountPaise : 0, monthPaidPaise: m ? m.paidPaise : 0, monthBalancePaise: monthBalance, earlierDuePaise: Math.max(0, total - monthBalance), totalDuePaise: total, paidInMonthPaise: paidBy[d.id] || 0 }; })
    .filter((x) => x.status !== 'inactive' || x.totalDuePaise > 0 || x.paidInMonthPaise > 0).sort((a, b) => b.totalDuePaise - a.totalDuePaise || (a.name < b.name ? -1 : 1));
  const sum = (k) => items.reduce((a, x) => a + x[k], 0);
  return { cycle, items, totals: { payablePaise: sum('monthPayablePaise'), duePaise: sum('totalDuePaise'), paidInMonthPaise: paidTotal, monthlyBillPaise: sum('salaryPaise') } };
});
exports.coachingSalaryLedger = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']);
  const teacherId = text(data.teacherId, 30); if (!TEACHER_REF.test(teacherId)) throw new HttpsError('invalid-argument', 'Choose a teacher.');
  const t = await ctx.doc('teachers/' + teacherId).get(); if (!t.exists) throw new HttpsError('not-found', 'Unknown teacher.'); const x = t.data();
  await ensureSalaryDues(ctx, teacherId, x);
  const [ds, ps] = await Promise.all([ctx.col('salaryDues').where('teacherId', '==', teacherId).limit(200).get(), ctx.col('salaryPayments').where('teacherId', '==', teacherId).limit(300).get()]);
  const dues = ds.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: undefined })).sort((a, b) => (a.cycle < b.cycle ? 1 : -1));
  const payments = ps.docs.map((d) => { const y = d.data(); return { id: d.id, receiptNo: y.receiptNo, paidOn: y.paidOn, amountPaise: y.amountPaise, method: y.method, reference: y.reference || '', note: y.note || '', status: y.status, reverseReason: y.reverseReason || '', cycles: (y.allocations || []).map((a) => a.cycle) }; })
    .sort((a, b) => (a.paidOn < b.paidOn ? 1 : a.paidOn > b.paidOn ? -1 : a.id < b.id ? 1 : -1));
  const tot = (k) => dues.reduce((a, d) => a + d[k], 0); const posted = payments.filter((p) => p.status === 'posted');
  return { teacher: { id: teacherId, name: x.name, mobile: x.mobile || '', subjects: x.subjects || [], status: x.status || 'active', salaryPaise: salaryFor(x.salaryPlan, cycleOf(todayIST())), plan: (x.salaryPlan || []).slice().sort((a, b) => (a.from < b.from ? 1 : -1)) },
    totals: { billedPaise: tot('amountPaise'), paidPaise: tot('paidPaise'), duePaise: tot('balancePaise'), bonusPaise: tot('bonusPaise'), deductionPaise: tot('deductionPaise'), lastPaidOn: posted.length ? posted.map((p) => p.paidOn).sort().pop() : '' }, dues, payments };
});
exports.coachingSalaryAdjust = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']);
  const teacherId = text(data.teacherId, 30); if (!TEACHER_REF.test(teacherId)) throw new HttpsError('invalid-argument', 'Choose a teacher.');
  const checked = checkSalaryAdjust(data); if (!checked.ok) throw invalid(checked); const a = checked.clean; const ref = ctx.doc('salaryDues/' + teacherId + '_' + a.cycle);
  await db.runTransaction(async (tx) => {
    const d = await tx.get(ref); if (!d.exists) throw new HttpsError('not-found', 'No salary is billed for that month.');
    const r = salaryAmounts(d.data().basePaise, a.bonusPaise, a.deductionPaise, d.data().paidPaise); if (r.error) throw new HttpsError('failed-precondition', r.error);
    tx.update(ref, { bonusPaise: a.bonusPaise, deductionPaise: a.deductionPaise, amountPaise: r.amountPaise, balancePaise: r.balancePaise });
    audit(tx, ctx, 'salary-adjusted', { teacherId, cycle: a.cycle, bonusPaise: a.bonusPaise, deductionPaise: a.deductionPaise, from: d.data().amountPaise, to: r.amountPaise, reason: a.reason });
  });
  return { ok: true };
});
exports.coachingSalaryPay = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']);
  const teacherId = text(data.teacherId, 30); if (!TEACHER_REF.test(teacherId)) throw new HttpsError('invalid-argument', 'Choose a teacher.');
  const checked = checkSalaryPayment(data); if (!checked.ok) throw invalid(checked); const p = checked.clean;
  const t = await ctx.doc('teachers/' + teacherId).get(); if (!t.exists) throw new HttpsError('not-found', 'Unknown teacher.');
  await ensureSalaryDues(ctx, teacherId, t.data());
  const paymentId = idFrom(ctx, 'SP', 'salary:' + p.idempotencyKey); const payRef = ctx.doc('salaryPayments/' + paymentId);
  return db.runTransaction(async (tx) => {
    const [inst, pay, ds] = await Promise.all([tx.get(ctx.ref), tx.get(payRef), tx.get(ctx.col('salaryDues').where('teacherId', '==', teacherId).limit(200))]);
    if (pay.exists) return { duplicate: true, paymentId, receiptNo: pay.data().receiptNo };
    const dues = ds.docs.map((d) => ({ id: d.id, ...d.data() })); const alloc = allocateSalary(dues, p.amountPaise, p.cycle); if (alloc.error) throw new HttpsError('failed-precondition', alloc.error);
    const byId = Object.fromEntries(dues.map((d) => [d.id, d])); const n = ((inst.data().counters || {}).salaryReceipt || 0) + 1; const receiptNo = srNo(n); const now = Timestamp.now(); const prof = inst.data().profile || {};
    const dueBefore = dues.reduce((s, d) => s + d.balancePaise, 0);
    for (const a of alloc.allocations) { const d = byId[a.dueId]; tx.update(ctx.doc('salaryDues/' + a.dueId), { paidPaise: d.paidPaise + a.amountPaise, balancePaise: d.balancePaise - a.amountPaise }); }
    tx.create(payRef, { teacherId, amountPaise: p.amountPaise, method: p.method, paidOn: p.paidOn, note: p.note, reference: p.reference, allocations: alloc.allocations, receiptNo, status: 'posted', recordedBy: ctx.uid, createdAt: now });
    tx.create(ctx.doc('salaryReceipts/' + receiptNo), { paymentId, teacherId, teacherName: t.data().name, teacherMobile: t.data().mobile || '', subjects: t.data().subjects || [], institutionName: inst.data().name, amountPaise: p.amountPaise, method: p.method, paidOn: p.paidOn, note: p.note, reference: p.reference,
      lines: alloc.allocations.map((a) => ({ cycle: a.cycle, amountPaise: a.amountPaise })), payableBeforePaise: dueBefore, balanceAfterPaise: dueBefore - p.amountPaise, centre: { address: prof.address || prof.locality || '', mobile: prof.mobile || '', email: prof.email || '' }, status: 'posted', createdAt: now });
    tx.update(ctx.ref, { 'counters.salaryReceipt': n }); audit(tx, ctx, 'salary-paid', { teacherId, paymentId, receiptNo, amountPaise: p.amountPaise });
    return { duplicate: false, paymentId, receiptNo };
  });
});
exports.coachingSalaryReverse = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']);
  const paymentId = text(data.paymentId, 40); const reason = text(data.reason, 200);
  if (!/^SP-[A-F0-9]{20}$/.test(paymentId)) throw new HttpsError('invalid-argument', 'Unknown payment.'); if (reason.length < 5) throw new HttpsError('invalid-argument', 'Write the reason for the reversal (at least 5 characters).');
  const ref = ctx.doc('salaryPayments/' + paymentId);
  await db.runTransaction(async (tx) => {
    const pay = await tx.get(ref); if (!pay.exists) throw new HttpsError('not-found', 'Unknown payment.'); if (pay.data().status !== 'posted') throw new HttpsError('failed-precondition', 'This payment is already reversed.');
    const x = pay.data(); const dues = await Promise.all(x.allocations.map((a) => tx.get(ctx.doc('salaryDues/' + a.dueId)))); const now = Timestamp.now();
    x.allocations.forEach((a, i) => { if (dues[i].exists) tx.update(dues[i].ref, { paidPaise: dues[i].data().paidPaise - a.amountPaise, balancePaise: dues[i].data().balancePaise + a.amountPaise }); });
    tx.update(ref, { status: 'reversed', reverseReason: reason, reversedAt: now, reversedBy: ctx.uid }); tx.update(ctx.doc('salaryReceipts/' + x.receiptNo), { status: 'reversed' });
    audit(tx, ctx, 'salary-reversed', { paymentId, receiptNo: x.receiptNo, teacherId: x.teacherId, amountPaise: x.amountPaise, reason });
  });
  return { ok: true };
});
exports.coachingSalaryReceipt = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const ctx = await requireCoaching(request, request.data, ['owner']); const no = text((request.data || {}).receiptNo, 20);
  if (!/^SR-[0-9]{6,}$/.test(no)) throw new HttpsError('invalid-argument', 'Unknown receipt.');
  const [r, logo] = await Promise.all([ctx.doc('salaryReceipts/' + no).get(), ctx.doc('config/logo').get()]); if (!r.exists) throw new HttpsError('not-found', 'Unknown receipt.');
  return { receiptNo: no, ...r.data(), createdAt: r.data().createdAt.toMillis(), logo: logo.exists ? logo.data().dataUrl : '' };
});

// ---------- Expenses, recurring templates, other income ----------
const entryOut = (d) => { const x = d.data(); return { id: d.id, category: x.category, title: x.title, amountPaise: x.amountPaise, date: x.date, method: x.method, party: x.party || '', reference: x.reference || '', note: x.note || '', status: x.status, recurring: !!x.templateId, reverseReason: x.reverseReason || '' }; };
async function listEntries(ctx, coll, data) {
  const { from, to } = dateRange(data); const s = await ctx.col(coll).where('date', '>=', from).where('date', '<=', to).limit(600).get();
  const items = s.docs.map(entryOut).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1)); const live = items.filter((i) => i.status === 'posted');
  return { from, to, items, byCategory: sumByCategory(live), totalPaise: live.reduce((a, i) => a + i.amountPaise, 0), count: live.length };
}
async function addEntry(ctx, data, coll, kind, prefix) {
  const cats = await categoriesOf(ctx); const checked = checkMoneyEntry(data, kind, cats[kind]); if (!checked.ok) throw invalid(checked); const c = checked.clean;
  const id = idFrom(ctx, prefix, kind + ':' + c.idempotencyKey); const ref = ctx.doc(coll + '/' + id);
  return db.runTransaction(async (tx) => {
    const d = await tx.get(ref); if (d.exists) return { duplicate: true, id };
    const { idempotencyKey, ...rest } = c; tx.create(ref, { ...rest, status: 'posted', recordedBy: ctx.uid, createdAt: Timestamp.now() }); audit(tx, ctx, kind + '-added', { id, category: c.category, amountPaise: c.amountPaise, date: c.date });
    return { duplicate: false, id };
  });
}
async function reverseEntry(ctx, data, coll, kind, idPattern) {
  const id = text(data.id, 80); const reason = text(data.reason, 200); if (!idPattern.test(id)) throw new HttpsError('invalid-argument', 'Unknown entry.'); if (reason.length < 5) throw new HttpsError('invalid-argument', 'Write the reason for the reversal (at least 5 characters).');
  const ref = ctx.doc(coll + '/' + id);
  await db.runTransaction(async (tx) => {
    const d = await tx.get(ref); if (!d.exists) throw new HttpsError('not-found', 'Unknown entry.'); if (d.data().status !== 'posted') throw new HttpsError('failed-precondition', 'This entry is already reversed.');
    tx.update(ref, { status: 'reversed', reverseReason: reason, reversedAt: Timestamp.now(), reversedBy: ctx.uid }); audit(tx, ctx, kind + '-reversed', { id, amountPaise: d.data().amountPaise, reason });
  });
  return { ok: true };
}
const tplOut = (d, today) => { const x = d.data(); const due = x.status === 'active' ? templateCycles(x, today) : []; return { id: d.id, category: x.category, title: x.title, amountPaise: x.amountPaise, dayOfMonth: x.dayOfMonth, method: x.method, party: x.party || '', startCycle: x.startCycle, lastPostedCycle: x.lastPostedCycle || '', status: x.status, due }; };
exports.coachingExpenseList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const today = todayIST();
  const [r, cats, ts] = await Promise.all([listEntries(ctx, 'expenses', data), categoriesOf(ctx), ctx.col('expenseTemplates').limit(60).get()]);
  const templates = ts.docs.map((d) => tplOut(d, today)).sort((a, b) => (a.title < b.title ? -1 : 1)); const pending = templates.reduce((a, t) => a + t.due.length, 0);
  return { ...r, categories: cats.expense, customCategories: cats.customExpense, templates, pendingCount: pending, pendingPaise: templates.reduce((a, t) => a + t.due.length * t.amountPaise, 0) };
});
exports.coachingExpenseAdd = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => { const data = request.data || {}; return addEntry(await requireCoaching(request, data, ['owner']), data, 'expenses', 'expense', 'XP'); });
exports.coachingExpenseReverse = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => { const data = request.data || {}; return reverseEntry(await requireCoaching(request, data, ['owner']), data, 'expenses', 'expense', /^(XP-[A-F0-9]{20}|RX-RT-[A-Z0-9]{6,20}_[0-9]{4}-[0-9]{2})$/); });
exports.coachingIncomeList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const [r, cats] = await Promise.all([listEntries(ctx, 'incomes', data), categoriesOf(ctx)]);
  return { ...r, categories: cats.income, customCategories: cats.customIncome };
});
exports.coachingIncomeAdd = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => { const data = request.data || {}; return addEntry(await requireCoaching(request, data, ['owner']), data, 'incomes', 'income', 'IN'); });
exports.coachingIncomeReverse = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => { const data = request.data || {}; return reverseEntry(await requireCoaching(request, data, ['owner']), data, 'incomes', 'income', /^IN-[A-F0-9]{20}$/); });
exports.coachingTemplateSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const cats = await categoriesOf(ctx);
  const editing = text(data.templateId, 30); if (editing && !/^RT-[A-Z0-9]{6,20}$/.test(editing)) throw new HttpsError('invalid-argument', 'Unknown template.');
  const checked = checkTemplate(data.values || {}, cats.expense); if (!checked.ok) throw invalid(checked); const now = Timestamp.now();
  if (editing) { const ref = ctx.doc('expenseTemplates/' + editing); const d = await ref.get(); if (!d.exists) throw new HttpsError('not-found', 'Unknown template.'); await ref.update({ ...checked.clean, updatedAt: now }); await ctx.doc('audit/' + newEventId('A')).create({ actor: ctx.uid, action: 'template-edited', templateId: editing, at: now }); return { templateId: editing }; }
  const all = await ctx.col('expenseTemplates').limit(60).get(); if (all.size >= 40) throw new HttpsError('resource-exhausted', 'You can keep up to 40 recurring templates. Pause or edit one you already have.');
  const templateId = newRecordId('RT'); await ctx.doc('expenseTemplates/' + templateId).create({ ...checked.clean, status: 'active', lastPostedCycle: '', createdAt: now, createdBy: ctx.uid });
  await ctx.doc('audit/' + newEventId('A')).create({ actor: ctx.uid, action: 'template-added', templateId, amountPaise: checked.clean.amountPaise, at: now }); return { templateId };
});
exports.coachingTemplateStatus = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const id = text(data.templateId, 30); const status = data.status === 'paused' ? 'paused' : data.status === 'active' ? 'active' : '';
  if (!/^RT-[A-Z0-9]{6,20}$/.test(id) || !status) throw new HttpsError('invalid-argument', 'Unknown template.'); const ref = ctx.doc('expenseTemplates/' + id); const d = await ref.get(); if (!d.exists) throw new HttpsError('not-found', 'Unknown template.');
  await ref.update({ status, updatedAt: Timestamp.now() }); await ctx.doc('audit/' + newEventId('A')).create({ actor: ctx.uid, action: 'template-' + status, templateId: id, at: Timestamp.now() }); return { ok: true };
});
// Posts every due month of every active template. One expense per template per month with a fixed id, so pressing the button twice never doubles anything.
exports.coachingRecurringRun = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const today = todayIST(); const ts = await ctx.col('expenseTemplates').where('status', '==', 'active').limit(60).get(); let posted = 0;
  for (const d of ts.docs) {
    const t = d.data(); const due = templateCycles(t, today); if (!due.length) continue;
    for (const c of due) {
      try { await ctx.doc('expenses/RX-' + d.id + '_' + c.cycle).create({ category: t.category, title: t.title, amountPaise: t.amountPaise, date: c.date, method: t.method, party: t.party || '', reference: '', note: 'Recurring', templateId: d.id, cycle: c.cycle, status: 'posted', recordedBy: ctx.uid, createdAt: Timestamp.now() }); posted += 1; }
      catch (error) { if (error.code !== 6) throw error; }
    }
    await d.ref.update({ lastPostedCycle: due[due.length - 1].cycle });
  }
  if (posted) await ctx.doc('audit/' + newEventId('A')).create({ actor: ctx.uid, action: 'recurring-posted', count: posted, at: Timestamp.now() });
  return { posted };
});

// ---- Fees & Finance Phase 3: money-in and money-out reports (owner only, read only). Cash basis. ----
const PERIOD_CAP = 4000;
async function financeParts(ctx, from, to) {
  const q = (coll, field) => ctx.col(coll).where(field, '>=', from).where(field, '<=', to).limit(PERIOD_CAP).get();
  const [p, s, e, i, rf] = await Promise.all([q('payments', 'paidOn'), q('salaryPayments', 'paidOn'), q('expenses', 'date'), q('incomes', 'date'), q('refunds', 'date')]);
  const live = (snap, dateKey) => snap.docs.filter((d) => d.data().status === 'posted').map((d) => ({ id: d.id, ...d.data(), date: d.data()[dateKey] }));
  return { truncated: [p, s, e, i, rf].some((x) => x.size >= PERIOD_CAP),
    fees: live(p, 'paidOn').filter((x) => x.kind !== 'advance-use'), salaries: live(s, 'paidOn'), expenses: live(e, 'date'), incomes: live(i, 'date'), refunds: live(rf, 'date'),
    reversed: [p, s, e, i, rf].reduce((a, x) => a + x.docs.filter((d) => d.data().status === 'reversed').length, 0) };
}
// Month by month (up to 24 months): fees collected, other income, salaries and expenses paid, the cash surplus, and the category breakdowns.
exports.coachingFinanceSeries = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']);
  const cycles = cyclesBetween(String(data.from || ''), String(data.to || ''), 24); if (!cycles.length) throw new HttpsError('invalid-argument', 'Choose the first and last month.');
  const parts = await financeParts(ctx, cycles[0] + '-01', cycles[cycles.length - 1] + '-31'); const f = foldSeries(cycles, parts); const byMethod = {};
  for (const x of parts.fees) byMethod[x.method] = (byMethod[x.method] || 0) + x.amountPaise;
  return { from: cycles[0], to: cycles[cycles.length - 1], rows: f.rows, totals: f.totals, expenseByCategory: sumByCategory(parts.expenses), incomeByCategory: sumByCategory(parts.incomes), feesByMethod: byMethod, truncated: parts.truncated, reversedCount: parts.reversed };
});
// The register: one row for each day with activity. With a single date it also lists every entry of that day.
exports.coachingDayBook = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const today = todayIST();
  const to = validDate(data.to) ? data.to : today; const from = validDate(data.from) ? data.from : to.slice(0, 8) + '01'; if (from > to) throw new HttpsError('invalid-argument', 'The start date must not be after the end date.');
  if (Date.parse(to) - Date.parse(from) > 93 * 86400000) throw new HttpsError('invalid-argument', 'Choose a period of up to 3 months.');
  const parts = await financeParts(ctx, from, to);
  const items = [...parts.fees.map((x) => ({ ...x, type: 'fee' })), ...parts.incomes.map((x) => ({ ...x, type: 'income' })), ...parts.salaries.map((x) => ({ ...x, type: 'salary' })), ...parts.expenses.map((x) => ({ ...x, type: 'expense' })), ...parts.refunds.map((x) => ({ ...x, type: 'refund' }))];
  const book = dayBook(items); const out = { from, to, ...book, truncated: parts.truncated, reversedCount: parts.reversed };
  if (from === to) {
    const [st, tc] = await Promise.all([ctx.col('students').limit(600).get(), ctx.col('teachers').limit(60).get()]); const sn = {}; st.docs.forEach((d) => { sn[d.id] = d.data().name; }); const tn = {}; tc.docs.forEach((d) => { tn[d.id] = d.data().name; });
    out.entries = items.map((x) => ({ id: x.id, type: x.type, direction: x.type === 'fee' || x.type === 'income' ? 'in' : 'out', method: x.method, amountPaise: x.amountPaise, label: x.type === 'fee' || x.type === 'refund' ? (sn[x.studentId] || 'Student') : x.type === 'salary' ? (tn[x.teacherId] || 'Teacher') : x.title || x.category,
      detail: x.type === 'refund' ? (x.source === 'advance' ? 'Advance credit returned' : 'Fee refunded') : x.type === 'fee' ? x.receiptNo || '' : x.type === 'salary' ? x.receiptNo || '' : x.category + (x.party ? ' · ' + x.party : ''), reference: x.reference || '', createdAt: x.createdAt && x.createdAt.toMillis ? x.createdAt.toMillis() : 0 }))
      .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
  }
  return out;
});

// ---- Fees & Finance Phase 4: refunds, audit history, reminders. Owner only. ----
exports.coachingRefund = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']);
  const checked = checkRefund(data); if (!checked.ok) throw invalid(checked); const r = checked.clean; const id = idFrom(ctx, 'RF', 'refund:' + r.idempotencyKey); const ref = ctx.doc('refunds/' + id);
  return db.runTransaction(async (tx) => {
    const [dup, st, ch] = await Promise.all([tx.get(ref), tx.get(ctx.doc('students/' + r.studentId)), r.source === 'fee' ? tx.get(ctx.doc('feeCharges/' + r.chargeId)) : Promise.resolve(null)]);
    if (dup.exists) return { duplicate: true, id }; if (!st.exists) throw new HttpsError('not-found', 'Unknown student.'); const now = Timestamp.now();
    if (r.source === 'advance') { const adv = st.data().advancePaise || 0; if (r.amountPaise > adv) throw new HttpsError('failed-precondition', 'This student has only ' + (adv / 100) + ' rupees of advance credit.'); tx.update(st.ref, { advancePaise: adv - r.amountPaise }); }
    else { if (!ch.exists || ch.data().studentId !== r.studentId) throw new HttpsError('not-found', 'Unknown fee.'); const x = refundCharge(ch.data(), r.amountPaise); if (x.error) throw new HttpsError('failed-precondition', x.error); tx.update(ch.ref, { amountPaise: x.amountPaise, paidPaise: x.paidPaise, balancePaise: x.balancePaise, refundedPaise: x.refundedPaise }); }
    const { idempotencyKey, ...rest } = r; tx.create(ref, { ...rest, studentName: st.data().name, status: 'posted', recordedBy: ctx.uid, createdAt: now });
    audit(tx, ctx, 'refund-paid', { refundId: id, studentId: r.studentId, source: r.source, chargeId: r.chargeId, amountPaise: r.amountPaise, reason: r.reason }); return { duplicate: false, id };
  });
});
exports.coachingRefundReverse = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const id = text(data.id, 40); const reason = text(data.reason, 200);
  if (!/^RF-[A-F0-9]{20}$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown refund.'); if (reason.length < 5) throw new HttpsError('invalid-argument', 'Write the reason for the reversal (at least 5 characters).');
  const ref = ctx.doc('refunds/' + id);
  await db.runTransaction(async (tx) => {
    const d = await tx.get(ref); if (!d.exists) throw new HttpsError('not-found', 'Unknown refund.'); if (d.data().status !== 'posted') throw new HttpsError('failed-precondition', 'This refund is already reversed.'); const x = d.data();
    if (x.source === 'advance') { const st = await tx.get(ctx.doc('students/' + x.studentId)); if (st.exists) tx.update(st.ref, { advancePaise: (st.data().advancePaise || 0) + x.amountPaise }); }
    else { const c = await tx.get(ctx.doc('feeCharges/' + x.chargeId)); if (c.exists) tx.update(c.ref, { amountPaise: c.data().amountPaise + x.amountPaise, paidPaise: c.data().paidPaise + x.amountPaise, refundedPaise: Math.max(0, (c.data().refundedPaise || 0) - x.amountPaise) }); }
    tx.update(ref, { status: 'reversed', reverseReason: reason, reversedAt: Timestamp.now(), reversedBy: ctx.uid }); audit(tx, ctx, 'refund-reversed', { refundId: id, studentId: x.studentId, amountPaise: x.amountPaise, reason });
  });
  return { ok: true };
});
exports.coachingRefundList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const { from, to } = dateRange(data);
  const s = await ctx.col('refunds').where('date', '>=', from).where('date', '<=', to).limit(400).get();
  const items = s.docs.map((d) => { const x = d.data(); return { id: d.id, studentId: x.studentId, studentName: x.studentName || '', source: x.source, chargeId: x.chargeId || '', amountPaise: x.amountPaise, method: x.method, date: x.date, reference: x.reference || '', reason: x.reason, status: x.status, reverseReason: x.reverseReason || '' }; }).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1));
  return { from, to, items, totalPaise: items.filter((i) => i.status === 'posted').reduce((a, i) => a + i.amountPaise, 0) };
});
// Every money action with who did it, when and why. Read only. Newest first.
exports.coachingAuditList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const t = todayIST(); const to = validDate(data.to) ? data.to : t; const from = validDate(data.from) ? data.from : addDays(to, -30);
  if (from > to) throw new HttpsError('invalid-argument', 'The start date must not be after the end date.'); if (Date.parse(to) - Date.parse(from) > 366 * 86400000) throw new HttpsError('invalid-argument', 'Choose a period of up to one year.');
  const lo = Timestamp.fromMillis(Date.parse(from + 'T00:00:00+05:30')); const hi = Timestamp.fromMillis(Date.parse(to + 'T23:59:59.999+05:30'));
  const [snap, st, tc] = await Promise.all([ctx.col('audit').where('at', '>=', lo).where('at', '<=', hi).limit(1500).get(), ctx.col('students').limit(600).get(), ctx.col('teachers').limit(60).get()]);
  const sn = {}; st.docs.forEach((d) => { sn[d.id] = d.data().name; }); const tn = {}; tc.docs.forEach((d) => { tn[d.id] = d.data().name; });
  const items = snap.docs.filter((d) => FINANCE_ACTIONS.test(String(d.data().action || ''))).map((d) => { const x = d.data(); return { id: d.id, at: x.at.toMillis(), action: x.action, by: x.actor === ctx.uid ? 'You' : 'Owner account', who: x.studentId ? sn[x.studentId] || '' : x.teacherId ? tn[x.teacherId] || '' : '', amountPaise: x.amountPaise === undefined ? null : x.amountPaise, reason: x.reason || '', ref: x.receiptNo || x.paymentId || x.refundId || x.chargeId || x.id || x.name || x.cycle || '' }; }).sort((a, b) => b.at - a.at);
  return { from, to, items, truncated: snap.size >= 1500 };
});
// The owner sent a reminder by WhatsApp (the app opens WhatsApp; the owner presses send). This only keeps a record of it.
exports.coachingReminderMark = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const studentId = text(data.studentId, 30); const tone = ['friendly', 'overdue', 'final'].includes(data.tone) ? data.tone : 'friendly';
  if (!STUDENT_ID.test(studentId)) throw new HttpsError('invalid-argument', 'Unknown student.'); const ref = ctx.doc('students/' + studentId);
  await db.runTransaction(async (tx) => { const s = await tx.get(ref); if (!s.exists) throw new HttpsError('not-found', 'Unknown student.'); tx.update(ref, { lastReminderOn: todayIST(), reminderCount: (s.data().reminderCount || 0) + 1 }); audit(tx, ctx, 'reminder-sent', { studentId, tone }); });
  return { ok: true };
});

// AZIZ Intelligence, Phase 1: financial analytics for a period, with an optional comparison period. Owner only, read only.
// Every figure comes from the real fee charges, payments, salary, expense, income and refund records, so it always agrees with Fees & Finance.
exports.coachingIntelligence = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const today = todayIST();
  const checked = checkIntelPeriod(data, today); if (!checked.ok) throw invalid(checked); const c = checked.clean; const grace = graceOf(ctx);
  const [stSnap, openSnap, nmSnap, openDueSnap, recentSnap, filtBatches] = await Promise.all([ctx.col('students').limit(1000).get(), ctx.col('feeCharges').where('balancePaise', '>', 0).limit(PERIOD_CAP).get(),
    ctx.col('feeCharges').where('kind', '!=', 'monthly').limit(PERIOD_CAP).get(), ctx.col('salaryDues').where('balancePaise', '>', 0).limit(1000).get(), ctx.col('payments').orderBy('createdAt', 'desc').limit(12).get(), ctx.col('batches').limit(100).get()]);
  const batchId = BATCH_ID.test(text(data.batchId, 30)) ? text(data.batchId, 30) : ''; const batchOf = {};
  const students = stSnap.docs.map((d) => ({ id: d.id, ...d.data() })); const classOf = Object.fromEntries(students.map((s) => [s.id, s.className])); const nameOf = Object.fromEntries(students.map((s) => [s.id, s.name]));
  for (const d of stSnap.docs) batchOf[d.id] = d.data().batchId || ''; const inClass = (x) => (!c.className || classOf[x.studentId] === c.className) && (!batchId || batchOf[x.studentId] === batchId); const okMethod = (x) => !c.method || x.method === c.method; const okCat = (x) => !c.category || x.category === c.category;
  const nonMonthly = Object.fromEntries(nmSnap.docs.map((d) => [d.id, d.data().kind || 'other']));
  const days = (cycle) => new Date(Date.UTC(Number(cycle.slice(0, 4)), Number(cycle.slice(5, 7)), 0)).getUTCDate();
  // Salary months that touch the period. A month only partly inside the period counts for the days inside it.
  const dueShare = (d, from, to) => { const first = d.cycle + '-01'; const last = d.cycle + '-' + String(days(d.cycle)).padStart(2, '0'); const a = from > first ? from : first; const b = to < last ? to : last; if (a > b) return null; const ratio = (daysBetween(b, a) + 1) / days(d.cycle); return { ...d, amountPaise: Math.round((d.amountPaise || 0) * ratio), balancePaise: Math.round((d.balancePaise || 0) * ratio) }; };
  const load = async (from, to) => {
    const q = (coll, field, a, b) => ctx.col(coll).where(field, '>=', a).where(field, '<=', b).limit(PERIOD_CAP).get();
    const [parts, chSnap, dueSnap] = await Promise.all([financeParts(ctx, from, to), q('feeCharges', 'dueDate', from, to), ctx.col('salaryDues').where('cycle', '>=', from.slice(0, 7)).where('cycle', '<=', to.slice(0, 7)).limit(2000).get()]);
    const filtered = { fees: parts.fees.filter((x) => inClass(x) && okMethod(x)), salaries: parts.salaries.filter(okMethod), expenses: parts.expenses.filter((x) => okMethod(x) && okCat(x)), incomes: parts.incomes.filter((x) => okMethod(x) && okCat(x)), refunds: parts.refunds.filter((x) => inClass(x) && okMethod(x)) };
    const charges = chSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter(inClass); const dues = dueSnap.docs.map((d) => dueShare(d.data(), from, to)).filter(Boolean);
    return { parts: filtered, charges, dues, rawDues: dueSnap.docs.map((d) => d.data()), truncated: parts.truncated || chSnap.size >= PERIOD_CAP, metrics: intelPeriodMetrics({ parts: filtered, charges, dues, nonMonthly, today, grace }) };
  };
  const cur = await load(c.from, c.to); const prev = c.prevFrom ? await load(c.prevFrom, c.prevTo) : null;
  const b = intelBuckets(c.from, c.to, c.grain); const trend = intelTrend(b.buckets, b.grain, cur.parts, cur.charges, cur.rawDues);
  const trendPrev = prev ? intelTrend(intelBuckets(c.prevFrom, c.prevTo, b.grain).buckets, b.grain, prev.parts, prev.charges, prev.rawDues) : null;
  const open = openSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter(inClass); const owed = intelOwed(open, today, grace, c.from);
  const active = students.filter((s) => s.status === 'active' && (!c.className || s.className === c.className)); const advance = active.reduce((a, s) => a + (s.advancePaise || 0), 0);
  const salaryOwed = openDueSnap.docs.reduce((a, d) => a + (d.data().balancePaise || 0), 0);
  // Forecast: the three closed months before this one.
  const last3 = []; { let m = cycleOf(today); for (let i = 0; i < 3; i++) { m = prevCycle(m); last3.unshift(m); } }
  const [hCh, hParts] = await Promise.all([ctx.col('feeCharges').where('cycle', 'in', last3).limit(PERIOD_CAP).get(), financeParts(ctx, last3[0] + '-01', last3[2] + '-31')]);
  const hist = foldSeries(last3, hParts).rows; const hCharges = hCh.docs.map((d) => d.data()).filter(inClass);
  const recent = last3.map((cy) => ({ efficiency: intelFees(hCharges.filter((x) => x.cycle === cy && (x.kind || 'monthly') === 'monthly'), today, grace).efficiency, outPaise: (hist.find((r) => r.cycle === cy) || {}).outPaise || 0 }));
  const forecast = intelForecast(students.filter((s) => !c.className || s.className === c.className), recent, today);
  let lifetime = null; if (data.lifetime === true) { const all = await financeParts(ctx, '2000-01-01', today); const fi = all.fees.filter(inClass).reduce((a, x) => a + x.amountPaise, 0); const inc = all.incomes.reduce((a, x) => a + x.amountPaise, 0); const out = all.salaries.reduce((a, x) => a + x.amountPaise, 0) + all.expenses.reduce((a, x) => a + x.amountPaise, 0) + all.refunds.filter(inClass).reduce((a, x) => a + x.amountPaise, 0); lifetime = { receivedPaise: fi + inc, paidOutPaise: out, netCashPaise: fi + inc - out, truncated: all.truncated }; }
  const u = ctx.inst.usage || {}; const lim = ctx.inst.limits || {}; const tSnap = await ctx.col('teachers').limit(60).get(); const teachersActive = tSnap.docs.filter((d) => d.data().status !== 'inactive').length; const subSnap = await ctx.col('subjects').limit(80).get(); const subjectsActive = subSnap.docs.filter((d) => d.data().status === 'active').length;
  const tName = Object.fromEntries(tSnap.docs.map((d) => [d.id, d.data().name])); const byT = new Map(); for (const x of cur.parts.salaries) byT.set(x.teacherId, (byT.get(x.teacherId) || 0) + x.amountPaise);
  const salaryByTeacher = [...byT.entries()].map(([id, paidPaise]) => ({ teacherId: id, name: tName[id] || 'Teacher', paidPaise })).sort((a, b) => b.paidPaise - a.paidPaise);
  return { period: { from: c.from, to: c.to, prevFrom: c.prevFrom, prevTo: c.prevTo, grain: b.grain }, today, generatedAt: Date.now(), filters: { className: c.className, method: c.method, category: c.category, batchId }, filterOptions: { batches: filtBatches.docs.filter((d) => d.data().status !== 'inactive').map((d) => ({ id: d.id, name: d.data().name || '', className: d.data().className || '' })) },
    current: cur.metrics, previous: prev ? prev.metrics : null, trend, trendPrev, classes: intelClasses(cur.charges, classOf, today, grace), owed: { ...owed, advanceHeldPaise: advance, salaryOwedPaise: salaryOwed }, forecast, lifetime, salaryByTeacher,
    centre: { activeStudents: active.length, students: u.activeStudents || 0, teachers: teachersActive, subjects: subjectsActive, batches: u.batches || 0, limits: lim },
    recentPayments: recentSnap.docs.filter((d) => d.data().status === 'posted' && d.data().kind !== 'advance-use').slice(0, 8).map((d) => ({ id: d.id, studentName: nameOf[d.data().studentId] || '', amountPaise: d.data().amountPaise, method: d.data().method, paidOn: d.data().paidOn, receiptNo: d.data().receiptNo || '' })),
    truncated: cur.truncated || (prev ? prev.truncated : false) };
});


// AZIZ Intelligence Phase 2: students, and classes and batches. Owner only, read only.
const IST_DAY = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(ms));
async function loadStudentsAndEvents(ctx) {
  const [stSnap, evSnap] = await Promise.all([ctx.col('students').limit(1000).get(), ctx.col('audit').where('action', 'in', ['student-inactive', 'student-archived', 'student-active']).limit(2000).get()]);
  const students = stSnap.docs.map((d) => { const x = d.data(); return { id: d.id, name: x.name || '', className: x.className || '', batchId: x.batchId || '', status: x.status || 'active', joiningDate: x.joiningDate || '', gender: x.gender || '', feePlan: x.feePlan, monthlyFeePaise: x.monthlyFeePaise, monthlyDiscountPaise: x.monthlyDiscountPaise, feeStartCycle: x.feeStartCycle, joiningCycle: x.joiningCycle }; });
  const events = evSnap.docs.map((d) => { const x = d.data(); return { studentId: x.studentId, to: String(x.action).replace('student-', ''), from: x.from || '', reason: x.reason || '', date: x.at && x.at.toMillis ? IST_DAY(x.at.toMillis()) : '' }; }).filter((e) => e.studentId && e.date);
  return { students, events, truncated: stSnap.size >= 1000 || evSnap.size >= 2000 };
}
exports.coachingStudentIntelligence = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const today = todayIST();
  const checked = checkIntelPeriod(data, today); if (!checked.ok) throw invalid(checked); const c = checked.clean;
  const { students, events, truncated } = await loadStudentsAndEvents(ctx); const limit = (ctx.inst.limits || {}).activeStudents || 0;
  const b = intelBuckets(c.from, c.to, c.grain); const current = intelStudents({ students, events, from: c.from, to: c.to, buckets: b.buckets, today, limit });
  const previous = c.prevFrom ? intelStudents({ students, events, from: c.prevFrom, to: c.prevTo, buckets: [], today, limit }) : null;
  const rows = students.map((s) => ({ id: s.id, name: s.name, className: s.className, batchId: s.batchId, status: s.status, joiningDate: s.joiningDate, gender: s.gender }));
  const nameOf = Object.fromEntries(students.map((s) => [s.id, s.name])); const classOfS = Object.fromEntries(students.map((s) => [s.id, s.className]));
  return { period: { from: c.from, to: c.to, prevFrom: c.prevFrom, prevTo: c.prevTo, grain: b.grain }, today, generatedAt: Date.now(), current: { ...current, left: current.left.map((l) => ({ ...l, name: nameOf[l.studentId] || '', className: classOfS[l.studentId] || '' })) }, previous: previous && { ...previous, left: undefined, trend: undefined }, students: rows, truncated };
});
exports.coachingClassIntelligence = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const today = todayIST();
  const checked = checkIntelPeriod(data, today); if (!checked.ok) throw invalid(checked); const c = checked.clean; const grace = graceOf(ctx);
  const [stSnap, bSnap, tSnap, chSnap, attSnap, exSnap] = await Promise.all([ctx.col('students').limit(1000).get(), ctx.col('batches').limit(100).get(), ctx.col('teachers').limit(60).get(),
    ctx.col('feeCharges').where('dueDate', '>=', c.from).where('dueDate', '<=', c.to).limit(PERIOD_CAP).get(), ctx.col('attendance').where('date', '>=', c.from).where('date', '<=', c.to).limit(5000).get(), ctx.col('exams').where('date', '>=', c.from).where('date', '<=', c.to).limit(200).get()]);
  const students = stSnap.docs.map((d) => ({ id: d.id, ...d.data() })); const batches = bSnap.docs.map((d) => ({ id: d.id, ...d.data() })); const teachers = tSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const exams = exSnap.docs.map((d) => ({ id: d.id, ...d.data() })); const marks = []; let markTrunc = false;
  for (let i = 0; i < exams.length && marks.length < PERIOD_CAP; i += 10) { const snap = await ctx.col('marks').where('examId', 'in', exams.slice(i, i + 10).map((e) => e.id)).limit(PERIOD_CAP).get(); snap.docs.forEach((d) => marks.push(d.data())); if (snap.size >= PERIOD_CAP) markTrunc = true; }
  const charges = chSnap.docs.map((d) => ({ id: d.id, ...d.data() })); const classOf = Object.fromEntries(students.map((s) => [s.id, s.className])); const batchOf = Object.fromEntries(students.map((s) => [s.id, s.batchId || 'none']));
  const feeClasses = intelClasses(charges, classOf, today, grace); const feeBatches = intelClasses(charges, batchOf, today, grace).map((r) => ({ ...r, className: r.className }));
  const profile = ctx.inst.profile || {}; const result = intelClassBatch({ classNames: Array.isArray(profile.classes) ? profile.classes : [], students, batches, teachers, classFees: profile.classFees || {}, feeClasses, feeBatches, attendance: attSnap.docs.map((d) => d.data()), exams, marks });
  const used = (ctx.inst.usage || {}).batches || batches.filter((b) => b.status !== 'inactive').length; const limits = ctx.inst.limits || {};
  const capRows = result.batches.filter((x) => x.capacity); const capTotal = capRows.reduce((a, x) => a + x.capacity, 0); const capUsed = capRows.reduce((a, x) => a + x.students, 0);
  return { period: { from: c.from, to: c.to }, today, generatedAt: Date.now(), ...result, subscription: { batchesUsed: used, batchLimit: limits.batches || 0 }, classroom: { batchesWithCapacity: capRows.length, seats: capTotal, seated: capUsed, utilisationPct: capTotal ? Math.round((capUsed / capTotal) * 1000) / 10 : null },
    truncated: chSnap.size >= PERIOD_CAP || attSnap.size >= 5000 || markTrunc };
});
// AZIZ Intelligence Phase 3: teachers, attendance, academics, operations. Owner only, read only.
const ATT_CAP = 12000;
const loadAttendance = (ctx, from, to) => ctx.col('attendance').where('date', '>=', from).where('date', '<=', to).limit(ATT_CAP).get();
async function loadMarks(ctx, exams) { const marks = []; let cut = false; for (let i = 0; i < exams.length && marks.length < PERIOD_CAP * 1.5; i += 10) { const snap = await ctx.col('marks').where('examId', 'in', exams.slice(i, i + 10).map((e) => e.id)).limit(PERIOD_CAP).get(); snap.docs.forEach((d) => marks.push(d.data())); if (snap.size >= PERIOD_CAP) cut = true; } return { marks, cut }; }
const periodOut = (c, grain) => ({ from: c.from, to: c.to, prevFrom: c.prevFrom, prevTo: c.prevTo, grain });
exports.coachingTeacherIntelligence = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const today = todayIST();
  const checked = checkIntelPeriod(data, today); if (!checked.ok) throw invalid(checked); const c = checked.clean; const b = intelBuckets(c.from, c.to, c.grain);
  const [tSnap, bSnap, sSnap, stSnap, attSnap, dueSnap, paySnap] = await Promise.all([ctx.col('teachers').limit(60).get(), ctx.col('batches').limit(100).get(), ctx.col('sessions').limit(300).get(), ctx.col('students').limit(1000).get(), loadAttendance(ctx, c.from, c.to),
    ctx.col('salaryDues').where('cycle', '>=', c.from.slice(0, 7)).where('cycle', '<=', c.to.slice(0, 7)).limit(2000).get(), ctx.col('salaryPayments').where('paidOn', '>=', c.from).where('paidOn', '<=', c.to).limit(PERIOD_CAP).get()]);
  const marked = new Set(attSnap.docs.map((d) => d.data().batchId + '|' + d.data().date));
  const rows = intelTeachers({ teachers: tSnap.docs.map((d) => ({ id: d.id, ...d.data() })), batches: bSnap.docs.map((d) => ({ id: d.id, ...d.data() })), sessions: sSnap.docs.map((d) => ({ id: d.id, ...d.data() })), marked, students: stSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    dues: dueSnap.docs.map((d) => d.data()), payments: paySnap.docs.map((d) => d.data()), from: c.from, to: c.to, today });
  const trend = b.buckets.map((k) => { const mine = sSnap.docs.map((d) => d.data()); let hrs = 0; for (let d = k.from > c.from ? k.from : c.from; d <= (k.to < today ? k.to : today) && d <= c.to; d = addDays(d, 1)) for (const s of mine) { const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(d + 'T00:00:00Z').getUTCDay()]; if (s.weekday === wd && marked.has(s.batchId + '|' + d)) hrs += Math.max(0, (toMinutes(s.endTime) - toMinutes(s.startTime)) / 60); } return { key: k.key, from: k.from, confirmedHours: Math.round(hrs * 10) / 10 }; });
  return { period: periodOut(c, b.grain), today, generatedAt: Date.now(), teachers: rows, trend, attendanceTracked: false, truncated: attSnap.size >= ATT_CAP || paySnap.size >= PERIOD_CAP };
});
exports.coachingAttendanceIntelligence = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const today = todayIST();
  const checked = checkIntelPeriod(data, today); if (!checked.ok) throw invalid(checked); const c = checked.clean; const b = intelBuckets(c.from, c.to, c.grain);
  const [{ students, events, truncated }, attSnap, prevSnap, bSnap] = await Promise.all([loadStudentsAndEvents(ctx), loadAttendance(ctx, c.from, c.to), c.prevFrom ? loadAttendance(ctx, c.prevFrom, c.prevTo) : Promise.resolve(null), ctx.col('batches').limit(100).get()]);
  const rec = (snap) => snap.docs.map((d) => d.data()); const cur = intelAttendance({ records: rec(attSnap), students, events, from: c.from, to: c.to, buckets: b.buckets });
  const prev = prevSnap ? intelAttendance({ records: rec(prevSnap), students, events, from: c.prevFrom, to: c.prevTo, buckets: [] }).totals : null;
  const bName = Object.fromEntries(bSnap.docs.map((d) => [d.id, d.data().name])); const bClass = Object.fromEntries(bSnap.docs.map((d) => [d.id, d.data().className]));
  return { period: periodOut(c, b.grain), today, generatedAt: Date.now(), current: { ...cur, byBatch: cur.byBatch.map((x) => ({ ...x, name: bName[x.key] || 'Batch', className: bClass[x.key] || '' })), students: cur.students.map((s) => ({ ...s, batchName: bName[s.batchId] || '' })) }, previous: prev, teacherAttendanceTracked: false, truncated: truncated || attSnap.size >= ATT_CAP };
});
exports.coachingAcademicIntelligence = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const today = todayIST();
  const checked = checkIntelPeriod(data, today); if (!checked.ok) throw invalid(checked); const c = checked.clean;
  const [exSnap, upSnap, bSnap, { students, events }, attSnap] = await Promise.all([ctx.col('exams').where('date', '>=', c.from).where('date', '<=', c.to).limit(300).get(), ctx.col('exams').where('date', '>=', today).limit(100).get(), ctx.col('batches').limit(100).get(), loadStudentsAndEvents(ctx), loadAttendance(ctx, c.from, c.to)]);
  const exams = exSnap.docs.map((d) => ({ id: d.id, ...d.data() })); const { marks, cut } = await loadMarks(ctx, exams); const batches = bSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const r = intelAcademic({ exams, marks, students, batches, today }); const upcoming = upSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b2) => (a.date < b2.date ? -1 : 1)); const bName = Object.fromEntries(batches.map((b) => [b.id, b.name]));
  const att = intelAttendance({ records: attSnap.docs.map((d) => d.data()), students, events, from: c.from, to: c.to, buckets: [] }); const attOf = Object.fromEntries(att.students.map((s) => [s.id, s.ratePct]));
  return { period: { from: c.from, to: c.to }, today, generatedAt: Date.now(), ...r, exams: { ...r.exams, upcoming: upcoming.length }, upcomingList: upcoming.slice(0, 10).map((e) => ({ id: e.id, name: e.name, date: e.date, subject: e.subject || '', batchName: bName[e.batchId] || '' })),
    students: r.students.map((s) => ({ ...s, attendancePct: attOf[s.id] === undefined ? null : attOf[s.id] })), truncated: cut || attSnap.size >= ATT_CAP || exSnap.size >= 300 };
});
exports.coachingOperationsIntelligence = onCall({ memory: '512MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const today = todayIST();
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()); const nowMin = toMinutes(hm.replace('24:', '00:'));
  const [sSnap, bSnap, tSnap, eSnap, stSnap, attSnap, pSnap, xSnap] = await Promise.all([ctx.col('sessions').limit(300).get(), ctx.col('batches').limit(100).get(), ctx.col('teachers').limit(60).get(), ctx.col('exams').where('date', '>=', today).limit(100).get(), ctx.col('students').limit(1000).get(),
    ctx.col('attendance').where('date', '==', today).limit(3000).get(), ctx.col('payments').orderBy('createdAt', 'desc').limit(20).get(), ctx.col('expenses').orderBy('date', 'desc').limit(15).get()]);
  const batches = bSnap.docs.map((d) => ({ id: d.id, ...d.data() })); const teachers = tSnap.docs.map((d) => ({ id: d.id, ...d.data() })); const sessions = sSnap.docs.map((d) => ({ id: d.id, ...d.data() })); const students = stSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const exams = eSnap.docs.map((d) => ({ id: d.id, ...d.data() })); const bName = Object.fromEntries(batches.map((b) => [b.id, b.name])); const nameOf = Object.fromEntries(students.map((s) => [s.id, s.name]));
  const ops = intelOperations({ sessions, batches, teachers, exams: exams.map((e) => ({ ...e, batchName: bName[e.batchId] || '' })), today, nowMin, markedToday: new Set(attSnap.docs.map((d) => d.data().batchId)), conflictsOf: (s, all) => findSessionConflicts(s, all, s.id), limits: ctx.inst.limits || {}, usage: ctx.inst.usage || {}, teacherLimit: MAX_COACHING_TEACHERS, activeTeachers: teachers.filter((t) => t.status !== 'inactive').length });
  return { ...ops, generatedAt: Date.now(), upcomingExams: ops.upcomingExams.map((e) => ({ id: e.id, name: e.name, date: e.date, subject: e.subject || '', batchName: e.batchName })),
    recentAdmissions: [...students].filter((s) => s.joiningDate).sort((a, b) => (a.joiningDate < b.joiningDate ? 1 : -1)).slice(0, 8).map((s) => ({ id: s.id, name: s.name, className: s.className, joiningDate: s.joiningDate })),
    recentPayments: pSnap.docs.filter((d) => d.data().status === 'posted' && d.data().kind !== 'advance-use').slice(0, 8).map((d) => ({ id: d.id, studentName: nameOf[d.data().studentId] || '', amountPaise: d.data().amountPaise, method: d.data().method, paidOn: d.data().paidOn })),
    recentExpenses: xSnap.docs.filter((d) => d.data().status === 'posted').slice(0, 8).map((d) => ({ id: d.id, category: d.data().category, title: d.data().title || d.data().note || '', amountPaise: d.data().amountPaise, date: d.data().date })) };
});
// AZIZ Intelligence Phase 4: smart insights and forecasts. Owner only. The read callable changes nothing; the small update callable keeps
// the owner's alert settings and which alerts they dismissed or marked resolved (never touches fees, students or any financial record).
const INSIGHT_KEY = /^[A-Za-z0-9_-]{3,90}:\d{4}-\d{2}$/;
exports.coachingInsightsIntelligence = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const today = todayIST(); const grace = graceOf(ctx); const cyNow = cycleOf(today); const cyNext = nextCycle(cyNow);
  const last6 = []; { let m = cyNow; for (let i = 0; i < 6; i++) { m = prevCycle(m); last6.unshift(m); } }
  const [se, bSnap, tSnap, sSnap, attSnap, openSnap, salSnap, hCh, hParts, curCh, curParts, nextCh, exSnap, setSnap, stateSnap, paySnap, metaSnap] = await Promise.all([loadStudentsAndEvents(ctx), ctx.col('batches').limit(100).get(), ctx.col('teachers').limit(60).get(), ctx.col('sessions').limit(300).get(),
    loadAttendance(ctx, addDays(today, -59), today), ctx.col('feeCharges').where('balancePaise', '>', 0).limit(PERIOD_CAP).get(), ctx.col('salaryDues').where('balancePaise', '>', 0).limit(1000).get(),
    ctx.col('feeCharges').where('cycle', 'in', last6).limit(PERIOD_CAP * 2).get(), financeParts(ctx, last6[0] + '-01', last6[5] + '-31'), ctx.col('feeCharges').where('cycle', '==', cyNow).limit(PERIOD_CAP).get(), ctx.col('feeCharges').where('cycle', '==', cyNext).limit(PERIOD_CAP).get(), financeParts(ctx, cyNow + '-01', today),
    ctx.col('exams').where('date', '>=', addDays(today, -60)).limit(100).get(), ctx.doc('config/insightSettings').get(), ctx.col('insightStates').limit(500).get(), ctx.col('payments').orderBy('createdAt', 'desc').limit(800).get(), ctx.doc('config/summaryMeta').get()]);
  const chk = checkInsightSettings(setSnap.exists ? setSnap.data() : {}); const settings = chk.ok ? chk.clean : { ...INSIGHT_DEFAULTS };
  const students = se.students; const batches = bSnap.docs.map((d) => ({ id: d.id, ...d.data() })); const teachers = tSnap.docs.map((d) => ({ id: d.id, ...d.data() })); const sessions = sSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const records = attSnap.docs.map((d) => d.data()); const open = openSnap.docs.map((d) => ({ id: d.id, ...d.data() })); const activeS = students.filter((s) => s.status === 'active'); const classOf = Object.fromEntries(students.map((s) => [s.id, s.className]));
  // Money: six closed months of history, this month so far, and next month's charges if they already exist
  const hCharges = hCh.docs.map((d) => d.data()); const series = intelHistorySeries({ cycles: last6, charges: hCharges, parts: hParts, today, grace });
  const unpaidOf = (cy) => hCharges.filter((x) => x.cycle === cy).reduce((a, x) => a + Math.max(0, intelNet(x) - intelPaid(x)), 0); const dues = [last6[4], last6[5]].map((cy) => ({ cycle: cy, unpaidPaise: unpaidOf(cy) })); const out = [last6[4], last6[5]].map((cy) => ({ cycle: cy, outPaise: series.find((r) => r.cycle === cy).outPaise }));
  const dueSoFar = curCh.docs.map((d) => d.data()).filter((x) => (x.kind || 'monthly') === 'monthly' && x.dueDate <= today); const feeNow = intelFees(dueSoFar, today, grace);
  const existingNext = {}; for (const d of nextCh.docs) { const x = d.data(); if ((x.kind || 'monthly') === 'monthly') existingNext[x.studentId] = intelNet(x); }
  const forecast = intelForecast(students, series.slice(3).map((r) => ({ efficiency: r.efficiency, outPaise: r.outPaise })), today, existingNext);
  const cashIn = curParts.fees.filter((x) => x.method === 'cash').reduce((a, x) => a + x.amountPaise, 0) + curParts.incomes.filter((x) => x.method === 'cash').reduce((a, x) => a + x.amountPaise, 0);
  const cashOut = curParts.expenses.filter((x) => x.method === 'cash').reduce((a, x) => a + x.amountPaise, 0) + curParts.salaries.filter((x) => x.method === 'cash').reduce((a, x) => a + x.amountPaise, 0);
  const salDocs = salSnap.docs.map((d) => d.data()); const salary = { count: salDocs.length, totalPaise: salDocs.reduce((a, x) => a + (x.balancePaise || 0), 0), overdueCount: salDocs.filter((x) => String(x.cycle) < cyNow).length };
  // Operations
  const confl = []; const seen = new Set(); for (const s of sessions) for (const c of findSessionConflicts(s, sessions, s.id)) { const k = [s.id, c.sessionId].sort().join('|') + c.type; if (!seen.has(k)) { seen.add(k); confl.push(k); } }
  const activeBatches = batches.filter((b) => b.status !== 'inactive'); const inBatch = new Map(); for (const s of activeS) inBatch.set(s.batchId, (inBatch.get(s.batchId) || 0) + 1);
  const emptyBatches = activeBatches.filter((b) => !inBatch.get(b.id)).map((b) => ({ id: b.id, name: b.name }));
  const fullBatches = activeBatches.filter((b) => b.capacity > 0 && (inBatch.get(b.id) || 0) >= Math.ceil(b.capacity * settings.capacityWarnPct / 100)).map((b) => ({ id: b.id, name: b.name, capacity: b.capacity, students: inBatch.get(b.id) || 0 }));
  const classesWithoutTeacher = intelClassesWithoutTeacher({ students, batches, sessions, teachers });
  const ops = intelOperations({ sessions, batches, teachers, exams: [], today, nowMin: 0, markedToday: new Set(), conflictsOf: () => [], limits: ctx.inst.limits || {}, usage: ctx.inst.usage || {}, teacherLimit: MAX_COACHING_TEACHERS, activeTeachers: teachers.filter((t) => t.status !== 'inactive').length });
  // Attendance and exams
  const absent = intelAbsentStudents(records, today, settings.absentWindowDays, settings.absentTimes); const shift = intelAttendanceShift(records, today);
  const exams = exSnap.docs.map((d) => ({ id: d.id, ...d.data() })); const bName = Object.fromEntries(batches.map((b) => [b.id, b.name])); const withPass = exams.filter((e) => typeof e.passMarks === 'number'); const mk = withPass.length ? await loadMarks(ctx, withPass) : { marks: [], cut: false };
  const examAlerts = intelExamAlerts({ exams: withPass.map((e) => ({ ...e, batchName: bName[e.batchId] || '' })), marks: mk.marks, today, minPct: settings.passRateMinPct, windowDays: 60 });
  // Capacity
  const lim = (ctx.inst.limits || {}).activeStudents || 0; const capacity = intelCapacityForecast({ active: activeS.length, limit: lim, joins: students.map((s) => s.joiningDate).filter(Boolean), exits: se.events.filter((e) => e.to !== 'active').map((e) => e.date), today });
  // Receivables
  const owed = intelOwed(open, today, grace, today); const lastPay = {}; for (const d of paySnap.docs) { const x = d.data(); if (x.status !== 'posted' || x.kind === 'advance-use' || !x.studentId) continue; if (!lastPay[x.studentId] || x.paidOn > lastPay[x.studentId]) lastPay[x.studentId] = x.paidOn; }
  const followAll = intelFollowUps({ students, batches, open, absent, lastPay, today, grace, settings });
  const nameOf = Object.fromEntries(students.map((s) => [s.id, s.name])); const topDues = intelAgeingStudents(open, today, grace, nameOf, classOf);
  const byClass = new Map(); const perStudent = new Map(); for (const c of open) { const bal = intelNet(c) - intelPaid(c); if (bal <= 0) continue; const cn = classOf[c.studentId] || 'Unassigned'; const e = byClass.get(cn) || { className: cn, balancePaise: 0, ids: new Set() }; e.balancePaise += bal; e.ids.add(c.studentId); byClass.set(cn, e); const d = Math.max(0, daysBetween(today, addDays(c.dueDate, Math.max(0, grace | 0)))); perStudent.set(c.studentId, Math.max(perStudent.get(c.studentId) || 0, d)); }
  const lateDays = [...perStudent.values()].filter((d) => d > 0); const outstanding = { totalPaise: owed.totalPaise, students: owed.students, averagePaise: owed.students ? Math.round(owed.totalPaise / owed.students) : null, overdueStudents: owed.overdueStudents, overdueAvgDays: lateDays.length ? Math.round(lateDays.reduce((a, b) => a + b, 0) / lateDays.length) : null, overdueMaxDays: lateDays.length ? Math.max(...lateDays) : null,
    byClass: [...byClass.values()].map((e) => ({ className: e.className, balancePaise: e.balancePaise, students: e.ids.size })).sort((a, b) => b.balancePaise - a.balancePaise) };
  const facts = { today, settings, collectionPct: feeNow.efficiency, collectionBilled: dueSoFar.length >= 5 ? feeNow.billedPaise : 0, dues, out, salary, classesWithoutTeacher, emptyBatches, attendance: shift, absentCount: absent.length, examAlerts, conflictCount: confl.length, cash: { inPaise: cashIn, outPaise: cashOut }, forecast, usage: ops.usage, fullBatches, capacity };
  const states = Object.fromEntries(stateSnap.docs.map((d) => [d.data().key, { state: d.data().state, at: d.data().at && d.data().at.toMillis ? d.data().at.toMillis() : 0 }]));
  const insights = intelInsights(facts).map((i) => ({ ...i, state: (states[i.key] || {}).state || 'open', stateAt: (states[i.key] || {}).at || 0 }));
  const actions = insights.filter((i) => i.state === 'open').slice(0, 8).map((i) => ({ title: i.action, priority: i.priority, link: i.link, because: i.title }));
  const meta = metaSnap.exists ? metaSnap.data() : null;
  return { today, generatedAt: Date.now(), settings, defaults: INSIGHT_DEFAULTS, limits: INSIGHT_LIMITS, categories: INSIGHT_CATEGORIES, insights, actions, forecast, capacity,
    series: [...series, { cycle: forecast.cycle, billedPaise: forecast.expectedBillingPaise, collectedPaise: forecast.projectedCollectionPaise, outPaise: forecast.projectedOutPaise, efficiency: forecast.collectionRatePct, estimate: true, hasData: true }],
    followUps: followAll, followUpTotal: followAll.length, ageing: { ...owed.ageing, totalPaise: owed.totalPaise, students: owed.students, overduePaise: owed.overduePaise }, ageingStudents: topDues, outstanding, collection: { pct: feeNow.efficiency, billedPaise: feeNow.billedPaise, targetPct: settings.collectionTargetPct, eligible: dueSoFar.length >= 5 },
    centre: { activeStudents: activeS.length, limit: lim }, summaryMeta: { lastSaveAt: meta && meta.lastSaveAt && meta.lastSaveAt.toMillis ? meta.lastSaveAt.toMillis() : 0 },
    truncated: se.truncated || attSnap.size >= ATT_CAP || openSnap.size >= PERIOD_CAP || hCh.size >= PERIOD_CAP * 2 || hParts.truncated || curParts.truncated || mk.cut };
});
exports.coachingInsightUpdate = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const kind = text(data.kind, 12);
  if (kind === 'settings') { const c = checkInsightSettings(data.values); if (!c.ok) throw invalid(c); await ctx.doc('config/insightSettings').set({ ...c.clean, updatedBy: ctx.uid, updatedAt: Timestamp.now() }); await ctx.doc('audit/' + newEventId('A')).create({ actor: ctx.uid, action: 'insight-settings-changed', at: Timestamp.now() }); return { ok: true, settings: c.clean }; }
  if (kind === 'state') {
    const key = text(data.key, 100); if (!INSIGHT_KEY.test(key)) throw new HttpsError('invalid-argument', 'Unknown insight.'); const state = text(data.state, 12); if (!['dismissed', 'resolved', 'open'].includes(state)) throw new HttpsError('invalid-argument', 'Choose dismissed, resolved or open.');
    const ref = ctx.doc('insightStates/' + key.replace(':', '_')); await ref.set({ key, state, by: ctx.uid, at: Timestamp.now() }); return { ok: true, key, state };
  }
  throw new HttpsError('invalid-argument', 'Unknown request.');
});
// AZIZ Intelligence Phase 5: monthly summaries for closed months. The check only reads. The save rebuilds each closed month from the live
// records on the server (the browser sends nothing but how many months) and writes one document per month with a fixed id, so repeating it is safe.
const closedMonths = (today, n) => { const out = []; let m = cycleOf(today); for (let i = 0; i < n; i++) { m = prevCycle(m); out.unshift(m); } return out; };
const monthsAsked = (data) => { const n = Number(data.months === undefined ? 12 : data.months); if (!Number.isInteger(n) || n < 1 || n > 24) throw new HttpsError('invalid-argument', 'Choose 1 to 24 months.'); return n; };
async function liveSummaries(ctx, cycles) {
  const out = []; for (let i = 0; i < cycles.length; i += 4) out.push(...await Promise.all(cycles.slice(i, i + 4).map(async (cy) => { const parts = await financeParts(ctx, cy + '-01', cy + '-31'); return { cycle: cy, truncated: parts.truncated, live: intelSummaryOf(parts, cy) }; }))); return out;
}
exports.coachingSummaryIntelligence = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const today = todayIST(); const cycles = closedMonths(today, monthsAsked(data));
  const [live, snap, metaSnap] = await Promise.all([liveSummaries(ctx, cycles), ctx.col('analyticsSummaries').limit(60).get(), ctx.doc('config/summaryMeta').get()]); const stored = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
  const rows = live.map((x) => { const st = stored[x.cycle] || null; const cmp = x.truncated ? { status: 'too-large', diffs: [] } : intelSummaryCompare(x.live, st); return { cycle: x.cycle, live: x.live, storedAt: st && st.generatedAt && st.generatedAt.toMillis ? st.generatedAt.toMillis() : 0, ...cmp }; });
  return { today, generatedAt: Date.now(), lastSaveAt: metaSnap.exists && metaSnap.data().lastSaveAt && metaSnap.data().lastSaveAt.toMillis ? metaSnap.data().lastSaveAt.toMillis() : 0, rows, counts: { match: rows.filter((r) => r.status === 'match').length, differs: rows.filter((r) => r.status === 'differs').length, missing: rows.filter((r) => r.status === 'missing').length, tooLarge: rows.filter((r) => r.status === 'too-large').length } };
});
exports.coachingSummarySave = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner']); const today = todayIST(); const cycles = closedMonths(today, monthsAsked(data));
  const metaRef = ctx.doc('config/summaryMeta'); const metaSnap = await metaRef.get(); if (metaSnap.exists && metaSnap.data().lastSaveAt && Date.now() - metaSnap.data().lastSaveAt.toMillis() < 60000) throw new HttpsError('resource-exhausted', 'The summaries were rebuilt a moment ago. Wait a minute and try again.');
  await metaRef.set({ lastSaveAt: Timestamp.now(), by: ctx.uid });
  const live = await liveSummaries(ctx, cycles); let saved = 0; const skipped = [];
  for (const x of live) { if (x.truncated) { skipped.push(x.cycle); continue; } await ctx.doc('analyticsSummaries/' + x.cycle).set({ ...x.live, generatedAt: Timestamp.now(), by: ctx.uid, version: 1 }); saved++; }
  return { ok: true, saved, skipped };
});
exports.institutionProfileSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireInstitution(request, data);
  const merged = { ...(ctx.inst.profile || {}), ...(data.values || {}), email: ctx.inst.ownerEmail, termsAccepted: true };
  const checked = checkInstitution(ctx.inst.type, merged);
  if (!checked.ok) throw new HttpsError('invalid-argument', Object.values(checked.errors)[0], { errors: checked.errors });
  const profile = { ...checked.clean }; delete profile.termsAccepted;
  await ctx.ref.update({ profile, name: checked.clean.displayName });
  return { ok: true, name: checked.clean.displayName };
});

// Every night (Indian time) the month's fee charge is created for each active student. One charge per student per month, with a fixed id,
// so a repeat run or a manual open of the Fees page never creates a second one.
exports.generateInstitutionCharges = onSchedule({ schedule: '30 1 * * *', timeZone: 'Asia/Kolkata', memory: '512MiB', timeoutSeconds: 540 }, async () => {
  const cycle = cycleOf(todayIST()); let last = null; let count = 0;
  for (;;) {
    let q = db.collection('institutions').where('status', '==', 'active').orderBy('__name__').limit(100); if (last) q = q.startAfter(last);
    const page = await q.get(); if (page.empty) break;
    for (const d of page.docs) {
      try { await ensureCharges({ col: (n) => db.collection('institutions/' + d.id + '/' + n), doc: (p) => db.doc('institutions/' + d.id + '/' + p) }, cycle); count += 1; }
      catch (error) { logger.error('Could not create charges for ' + d.id, error); }
    }
    last = page.docs[page.docs.length - 1];
  }
  logger.info('Fee charges ensured for ' + count + ' institutions, cycle ' + cycle);
});

// ---- Coaching centre extras (Phase 3): teachers, subjects, timetable, exams and marks, announcements, logo, batch reports ----
// Same rules as the shared engine: every call checks the signed-in account and its active membership. A teacher reaches only the batches
// the owner assigned to them, and never sees fees.
const inviteIdFor = (email) => nodeCrypto.createHash('sha256').update('teacher-invite:' + String(email).toLowerCase()).digest('hex').slice(0, 40);
const weekdayOf = (date) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(date + 'T00:00:00Z').getUTCDay()];
const audit = (tx, ctx, action, extra) => tx.create(ctx.doc('audit/' + newEventId('A')), { actor: ctx.uid, action, ...(extra || {}), at: Timestamp.now() });

exports.coachingTeacherSave = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner'], 'teachers');
  const editing = text(data.teacherId, 30); if (editing && !TEACHER_ID.test(editing)) throw new HttpsError('invalid-argument', 'Unknown teacher.');
  const values = { ...(data.values || {}) };
  if (editing) { const old = await ctx.doc('teachers/' + editing).get(); if (!old.exists) throw new HttpsError('not-found', 'Unknown teacher.'); }
  const checked = checkTeacher(values); if (!checked.ok) throw invalid(checked);
  const now = Timestamp.now();
  if (editing) { await ctx.doc('teachers/' + editing).update({ ...checked.clean, nameLower: checked.clean.name.toLowerCase(), updatedAt: now }); return { teacherId: editing }; }
  const teacherId = newRecordId('TC');
  await db.runTransaction(async (tx) => {
    const all = await tx.get(ctx.col('teachers').limit(60));
    if (all.docs.filter((d) => d.data().status !== 'inactive').length >= MAX_COACHING_TEACHERS) throw new HttpsError('resource-exhausted', 'A coaching centre can have up to ' + MAX_COACHING_TEACHERS + ' teachers. Switch one off first.');
    tx.create(ctx.doc('teachers/' + teacherId), { ...checked.clean, nameLower: checked.clean.name.toLowerCase(), status: 'active', createdAt: now, createdBy: ctx.uid });
    audit(tx, ctx, 'teacher-added', { teacherId });
  });
  return { teacherId };
});

// Switch a teacher off or back on. Teachers are records only (they do not log in), so this only hides them from assignment lists and frees a place in the limit of 10.
exports.coachingTeacherStatus = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner'], 'teachers');
  const teacherId = text(data.teacherId, 30); if (!TEACHER_ID.test(teacherId)) throw new HttpsError('invalid-argument', 'Unknown teacher.');
  const want = data.status === 'active' ? 'active' : 'inactive'; const ref = ctx.doc('teachers/' + teacherId);
  await db.runTransaction(async (tx) => {
    const [t, all] = await Promise.all([tx.get(ref), tx.get(ctx.col('teachers').limit(60))]); if (!t.exists) throw new HttpsError('not-found', 'Unknown teacher.');
    const wasOn = t.data().status !== 'inactive';
    if (want === 'active' && !wasOn && all.docs.filter((d) => d.data().status !== 'inactive').length >= MAX_COACHING_TEACHERS) throw new HttpsError('resource-exhausted', 'A coaching centre can have up to ' + MAX_COACHING_TEACHERS + ' teachers. Switch another one off first.');
    tx.update(ref, { status: want, updatedAt: Timestamp.now() }); audit(tx, ctx, 'teacher-' + want, { teacherId });
  });
  return { ok: true };
});

exports.coachingTeacherList = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const ctx = await requireCoaching(request, request.data, ['owner'], 'teachers');
  const [t, b] = await Promise.all([ctx.col('teachers').limit(100).get(), ctx.col('batches').where('status', '==', 'active').limit(100).get()]);
  const assigned = {}; b.docs.forEach((d) => (d.data().teacherIds || []).forEach((id) => { (assigned[id] = assigned[id] || []).push({ id: d.id, name: d.data().name }); }));
  return { items: t.docs.map((d) => ({ id: d.id, name: d.data().name, email: d.data().email, mobile: d.data().mobile, subjects: d.data().subjects || [], classes: d.data().classes || [], notes: d.data().notes || '', highestQualification: d.data().highestQualification || '', qualificationSubject: d.data().qualificationSubject || '', otherQualifications: d.data().otherQualifications || '', address: d.data().address || '', deled: d.data().deled === true, bed: d.data().bed === true, med: d.data().med === true, tet: d.data().tet === true, experienceYears: d.data().experienceYears ?? null, joiningDate: d.data().joiningDate || '', hasPhoto: d.data().hasPhoto === true, photoW: d.data().photoW || 0, photoH: d.data().photoH || 0, status: d.data().status, batches: assigned[d.id] || [] })).sort((x, y) => (x.name < y.name ? -1 : 1)) };
});

// Called by a teacher after their email is verified. If the owner invited that email, the account becomes a teacher of that centre.
exports.acceptTeacherInvite = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  if (request.auth.token.email_verified !== true) throw new HttpsError('failed-precondition', 'Verify your email address first.');
  const uid = request.auth.uid; const email = String(request.auth.token.email || '').toLowerCase(); if (!email) return { accepted: false };
  const mine = await db.collection('memberships').where('uid', '==', uid).limit(1).get(); if (!mine.empty) return { accepted: false, reason: 'already-member' };
  const inviteRef = db.doc('teacherInvites/' + inviteIdFor(email)); const inv = await inviteRef.get();
  if (!inv.exists || inv.data().status !== 'pending' || inv.data().email !== email) return { accepted: false };
  const { tenantId, teacherId } = inv.data();
  const out = await db.runTransaction(async (tx) => {
    const tRef = db.doc('institutions/' + tenantId + '/teachers/' + teacherId);
    const [i, t, again] = await Promise.all([tx.get(db.doc('institutions/' + tenantId)), tx.get(tRef), tx.get(inviteRef)]);
    if (!i.exists || i.data().type !== 'coaching' || !t.exists || t.data().status !== 'invited' || again.data().status !== 'pending') return { accepted: false };
    const now = Timestamp.now();
    tx.create(db.doc('memberships/' + uid + '_' + tenantId), { uid, tenantId, role: 'teacher', teacherId, status: 'active', createdAt: now });
    tx.update(tRef, { status: 'active', uid, acceptedAt: now }); tx.update(inviteRef, { status: 'accepted', uid, updatedAt: now });
    tx.create(db.doc('institutions/' + tenantId + '/audit/' + newEventId('A')), { actor: uid, action: 'teacher-joined', teacherId, at: now });
    return { accepted: true, type: 'coaching' };
  });
  return out;
});

// Choose which teachers teach a batch (the owner only). Teachers then see that batch, its students and its attendance.
exports.coachingAssign = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner'], 'teachers');
  const batchId = text(data.batchId, 30); if (!BATCH_ID.test(batchId)) throw new HttpsError('invalid-argument', 'Unknown batch.');
  const ids = [...new Set(Array.isArray(data.teacherIds) ? data.teacherIds.map((x) => String(x)) : [])]; if (ids.length > 10 || ids.some((x) => !TEACHER_ID.test(x))) throw new HttpsError('invalid-argument', 'Choose up to 10 teachers.');
  const [b, ts] = await Promise.all([ctx.doc('batches/' + batchId).get(), ids.length ? db.getAll(...ids.map((id) => ctx.doc('teachers/' + id))) : []]);
  if (!b.exists || b.data().status !== 'active') throw new HttpsError('not-found', 'Unknown batch.');
  if (ts.some((t) => !t.exists || t.data().status === 'inactive')) throw new HttpsError('invalid-argument', 'One of the teachers is not available.');
  await db.runTransaction(async (tx) => { tx.update(ctx.doc('batches/' + batchId), { teacherIds: ids, updatedAt: Timestamp.now() }); audit(tx, ctx, 'batch-teachers-set', { batchId, count: ids.length }); });
  return { ok: true };
});

// A teacher's profile picture (the owner only). Stored apart from the teacher record; the teacher record only remembers that a photo exists.
exports.coachingTeacherPhotoSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner'], 'teachers');
  const teacherId = text(data.teacherId, 30); if (!TEACHER_ID.test(teacherId)) throw new HttpsError('invalid-argument', 'Unknown teacher.');
  const tRef = ctx.doc('teachers/' + teacherId); if (!(await tRef.get()).exists) throw new HttpsError('not-found', 'Unknown teacher.');
  if (data.remove === true) { await ctx.doc('teacherPhotos/' + teacherId).delete(); await tRef.update({ hasPhoto: false, photoW: 0, photoH: 0, updatedAt: Timestamp.now() }); return { ok: true, removed: true }; }
  // Two versions: the master (for the profile card and PDF) and a small thumbnail (for lists and small previews). A Firestore record holds under 1 MB, so the master stays under 520 KB.
  const checked = checkPhoto(data.dataUrl); if (checked.error) throw new HttpsError('invalid-argument', checked.error);
  const thumb = data.thumbUrl ? checkPhoto(data.thumbUrl, 40 * 1024) : null; if (thumb && thumb.error) throw new HttpsError('invalid-argument', thumb.error);
  const dim = (n) => (Number.isInteger(n) && n >= 1 && n <= 8000 ? n : 0); const width = dim(data.width); const height = dim(data.height);
  await ctx.doc('teacherPhotos/' + teacherId).set({ dataUrl: checked.dataUrl, thumb: thumb ? thumb.dataUrl : '', mime: checked.mime, bytes: checked.bytes, width, height, updatedAt: Timestamp.now(), by: ctx.uid });
  await tRef.update({ hasPhoto: true, photoW: width, photoH: height, updatedAt: Timestamp.now() }); return { ok: true, bytes: checked.bytes };
});
exports.coachingTeacherPhotoGet = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner'], 'teachers');
  const teacherId = text(data.teacherId, 30); if (!TEACHER_ID.test(teacherId)) throw new HttpsError('invalid-argument', 'Unknown teacher.');
  const p = await ctx.doc('teacherPhotos/' + teacherId).get(); const want = data.size === 'thumb';
  return { dataUrl: p.exists ? (want && p.data().thumb ? p.data().thumb : p.data().dataUrl) : '', thumb: want && p.exists && !!p.data().thumb, width: p.exists ? p.data().width || 0 : 0, height: p.exists ? p.data().height || 0 : 0 };
});

// Choose which teachers teach a class (the owner only). A teacher then reaches every batch of that class, and the class shows against their name.
exports.coachingAssignClasses = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner'], 'teachers');
  const className = text(data.className, 40); const known = (((ctx.inst.profile || {}).classes) || []);
  if (!className || !known.includes(className)) throw new HttpsError('invalid-argument', 'Choose one of your classes.');
  const ids = [...new Set(Array.isArray(data.teacherIds) ? data.teacherIds.map((x) => String(x)) : [])]; if (ids.length > 10 || ids.some((x) => !TEACHER_ID.test(x))) throw new HttpsError('invalid-argument', 'Choose up to 10 teachers.');
  const all = await ctx.col('teachers').limit(100).get(); const byId = {}; all.docs.forEach((d) => { byId[d.id] = d; });
  if (ids.some((id) => !byId[id] || byId[id].data().status === 'inactive')) throw new HttpsError('invalid-argument', 'One of the teachers is not available.');
  await db.runTransaction(async (tx) => {
    for (const d of all.docs) { const has = Array.isArray(d.data().classes) ? d.data().classes : []; const want = ids.includes(d.id); const next = want ? [...new Set([...has, className])] : has.filter((c) => c !== className);
      if (next.length !== has.length || next.some((c, i) => c !== has[i])) tx.update(d.ref, { classes: next.slice(0, 20), updatedAt: Timestamp.now() }); }
    audit(tx, ctx, 'class-teachers-set', { className, count: ids.length });
  });
  return { ok: true };
});

exports.coachingSubjectSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner'], 'subjects');
  const checked = checkSubject(data.values || {}); if (!checked.ok) throw invalid(checked);
  const editing = text(data.subjectId, 30); if (editing && !SUBJECT_ID.test(editing)) throw new HttpsError('invalid-argument', 'Unknown subject.');
  const all = await ctx.col('subjects').limit(80).get(); const lower = checked.clean.name.toLowerCase();
  if (all.docs.some((d) => d.id !== editing && d.data().status === 'active' && d.data().nameLower === lower)) throw new HttpsError('already-exists', 'That subject already exists.', { errors: { name: 'That subject already exists.' } });
  if (!editing && all.size >= 60) throw new HttpsError('resource-exhausted', 'You have reached 60 subjects. Archive one first.');
  const subjectId = editing || newRecordId('SB'); const ref = ctx.doc('subjects/' + subjectId);
  if (editing) { if (!(await ref.get()).exists) throw new HttpsError('not-found', 'Unknown subject.'); await ref.update({ ...checked.clean, nameLower: lower, updatedAt: Timestamp.now() }); }
  else await ref.create({ ...checked.clean, nameLower: lower, status: 'active', createdAt: Timestamp.now(), createdBy: ctx.uid });
  return { subjectId };
});
exports.coachingSubjectArchive = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner'], 'subjects'); const id = text(data.subjectId, 30); if (!SUBJECT_ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown subject.');
  const ref = ctx.doc('subjects/' + id); if (!(await ref.get()).exists) throw new HttpsError('not-found', 'Unknown subject.');
  await ref.update({ status: data.restore === true ? 'active' : 'archived', updatedAt: Timestamp.now() }); return { ok: true };
});
exports.coachingSubjectList = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const ctx = await requireCoaching(request, request.data, ['owner', 'teacher'], 'subjects');
  const snap = await ctx.col('subjects').limit(80).get();
  return { items: snap.docs.map((d) => ({ id: d.id, name: d.data().name, code: d.data().code || '', status: d.data().status })).sort((a, b) => (a.name < b.name ? -1 : 1)) };
});

// Timetable. A save that would put one teacher, or one room, in two places at once is not saved; the page shows the clash and the owner may save anyway.
exports.coachingSessionSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner'], 'timetable');
  const checked = checkSession(data.values || {}); if (!checked.ok) throw invalid(checked);
  const editing = text(data.sessionId, 30); if (editing && !SESSION_ID.test(editing)) throw new HttpsError('invalid-argument', 'Unknown class.');
  const [b, t, all] = await Promise.all([ctx.doc('batches/' + checked.clean.batchId).get(), ctx.doc('teachers/' + checked.clean.teacherId).get(), ctx.col('sessions').limit(300).get()]);
  if (!b.exists || b.data().status !== 'active') throw new HttpsError('invalid-argument', 'Choose one of your active batches.');
  if (!t.exists || t.data().status === 'inactive') throw new HttpsError('invalid-argument', 'Choose one of your active teachers.');
  const clashes = findSessionConflicts(checked.clean, all.docs.map((d) => ({ id: d.id, ...d.data() })), editing);
  if (clashes.length && data.force !== true) return { saved: false, conflicts: clashes };
  if (!editing && all.size >= 200) throw new HttpsError('resource-exhausted', 'You have reached 200 timetable entries.');
  const sessionId = editing || newRecordId('SS'); const ref = ctx.doc('sessions/' + sessionId);
  if (editing) { if (!(await ref.get()).exists) throw new HttpsError('not-found', 'Unknown class.'); await ref.update({ ...checked.clean, updatedAt: Timestamp.now() }); }
  else await ref.create({ ...checked.clean, createdAt: Timestamp.now(), createdBy: ctx.uid });
  return { saved: true, sessionId };
});
exports.coachingSessionDelete = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner'], 'timetable'); const id = text(data.sessionId, 30); if (!SESSION_ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown class.');
  await ctx.doc('sessions/' + id).delete(); return { ok: true };
});
exports.coachingSessionList = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const ctx = await requireCoaching(request, request.data, ['owner', 'teacher'], 'timetable');
  const [s, b, t] = await Promise.all([ctx.col('sessions').limit(300).get(), ctx.col('batches').limit(100).get(), ctx.col('teachers').limit(100).get()]);
  const bn = {}; b.docs.forEach((d) => { bn[d.id] = d.data().name; }); const tn = {}; t.docs.forEach((d) => { tn[d.id] = d.data().name; });
  let rows = s.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: undefined, updatedAt: undefined, createdBy: undefined, batchName: bn[d.data().batchId] || '', teacherName: tn[d.data().teacherId] || '' }));
  if (ctx.role === 'teacher') rows = rows.filter((x) => x.teacherId === ctx.teacherId);
  const order = (x) => WEEKDAYS.indexOf(x.weekday) * 10000 + toMinutes(x.startTime);
  return { items: rows.sort((a, b2) => order(a) - order(b2)) };
});

// Exams and marks. The owner reaches every batch; a teacher only the batches assigned to them.
exports.coachingExamSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner', 'teacher'], 'exams');
  const checked = checkExam(data.values || {}); if (!checked.ok) throw invalid(checked);
  const b = await ctx.doc('batches/' + checked.clean.batchId).get(); if (!b.exists || b.data().status !== 'active' || !canReachBatch(ctx, b.data())) throw new HttpsError('permission-denied', 'This batch is not assigned to you.');
  const editing = text(data.examId, 30); if (editing && !EXAM_ID.test(editing)) throw new HttpsError('invalid-argument', 'Unknown exam.');
  const examId = editing || newRecordId('EX'); const ref = ctx.doc('exams/' + examId);
  if (editing) {
    const old = await ref.get(); if (!old.exists || old.data().batchId !== checked.clean.batchId) throw new HttpsError('not-found', 'Unknown exam.');
    if (old.data().marksEntered && old.data().maxMarks !== checked.clean.maxMarks) throw new HttpsError('failed-precondition', 'Marks are already entered, so the maximum marks cannot change.', { errors: { maxMarks: 'Marks are already entered.' } });
    await ref.update({ ...checked.clean, updatedAt: Timestamp.now() });
  } else {
    const n = await ctx.col('exams').limit(500).get(); if (n.size >= 400) throw new HttpsError('resource-exhausted', 'You have reached 400 exams.');
    await ref.create({ ...checked.clean, marksEntered: false, createdAt: Timestamp.now(), createdBy: ctx.uid });
  }
  return { examId };
});
exports.coachingExamList = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner', 'teacher'], 'exams');
  const [e, b] = await Promise.all([ctx.col('exams').limit(500).get(), ctx.col('batches').limit(100).get()]);
  const reach = {}; b.docs.forEach((d) => { if (canReachBatch(ctx, d.data())) reach[d.id] = d.data().name; });
  const batchId = text(data.batchId, 30);
  const items = e.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: undefined, updatedAt: undefined, createdBy: undefined, batchName: reach[d.data().batchId] })).filter((x) => x.batchName && (!batchId || x.batchId === batchId));
  return { items: items.sort((a, c) => (a.date < c.date ? 1 : -1)).slice(0, 200) };
});
async function examForMarks(ctx, data) {
  const examId = text(data.examId, 30); if (!EXAM_ID.test(examId)) throw new HttpsError('invalid-argument', 'Unknown exam.');
  const ex = await ctx.doc('exams/' + examId).get(); if (!ex.exists) throw new HttpsError('not-found', 'Unknown exam.');
  const b = await ctx.doc('batches/' + ex.data().batchId).get(); if (!b.exists || !canReachBatch(ctx, b.data())) throw new HttpsError('permission-denied', 'This batch is not assigned to you.');
  return { examId, exam: ex.data(), ref: ex.ref };
}
exports.coachingMarksGet = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner', 'teacher'], 'exams'); const { examId, exam } = await examForMarks(ctx, data);
  const [studs, marks] = await Promise.all([ctx.col('students').where('batchId', '==', exam.batchId).where('status', '==', 'active').limit(300).get(), ctx.col('marks').where('examId', '==', examId).limit(400).get()]);
  const got = {}; marks.docs.forEach((d) => { got[d.data().studentId] = d.data().marks; });
  const items = studs.docs.map((d) => ({ studentId: d.id, name: d.data().name, marks: got[d.id] === undefined ? null : got[d.id], entered: got[d.id] !== undefined })).sort((a, b) => (a.name < b.name ? -1 : 1));
  const scored = items.filter((x) => x.marks !== null).map((x) => x.marks);
  return { exam: { id: examId, name: exam.name, subject: exam.subject, date: exam.date, maxMarks: exam.maxMarks }, items,
    summary: { students: items.length, absent: items.filter((x) => x.entered && x.marks === null).length, highest: scored.length ? Math.max(...scored) : null, average: scored.length ? Math.round((scored.reduce((t, x) => t + x, 0) / scored.length) * 100) / 100 : null } };
});
exports.coachingMarksSave = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner', 'teacher'], 'exams'); const { examId, exam, ref } = await examForMarks(ctx, data);
  const checked = checkMarks(data.entries, exam.maxMarks); if (checked.error) throw new HttpsError('invalid-argument', checked.error);
  const studs = await db.getAll(...checked.entries.map((e) => ctx.doc('students/' + e.studentId)));
  if (studs.some((s) => !s.exists || s.data().batchId !== exam.batchId)) throw new HttpsError('invalid-argument', 'One of the students is not in this batch.');
  const now = Timestamp.now(); const batch = db.batch();
  for (const e of checked.entries) batch.set(ctx.doc('marks/' + examId + '_' + e.studentId), { examId, studentId: e.studentId, batchId: exam.batchId, marks: e.marks, by: ctx.uid, at: now });
  batch.update(ref, { marksEntered: true, updatedAt: now }); batch.create(ctx.doc('audit/' + newEventId('A')), { actor: ctx.uid, action: 'marks-saved', examId, count: checked.entries.length, at: now });
  await batch.commit(); return { saved: checked.entries.length };
});

exports.coachingNoticeSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner'], 'announcements');
  const checked = checkNotice(data.values || {}); if (!checked.ok) throw invalid(checked);
  const editing = text(data.noticeId, 30); if (editing && !NOTICE_ID.test(editing)) throw new HttpsError('invalid-argument', 'Unknown announcement.');
  const noticeId = editing || newRecordId('AN'); const ref = ctx.doc('notices/' + noticeId);
  if (editing) { if (!(await ref.get()).exists) throw new HttpsError('not-found', 'Unknown announcement.'); await ref.update({ ...checked.clean, updatedAt: Timestamp.now() }); }
  else { const n = await ctx.col('notices').limit(150).get(); if (n.size >= 100) throw new HttpsError('resource-exhausted', 'You have 100 announcements. Delete old ones first.'); await ref.create({ ...checked.clean, createdAt: Timestamp.now(), createdBy: ctx.uid }); }
  return { noticeId };
});
exports.coachingNoticeDelete = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner'], 'announcements'); const id = text(data.noticeId, 30); if (!NOTICE_ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown announcement.');
  await ctx.doc('notices/' + id).delete(); return { ok: true };
});
exports.coachingNoticeList = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const ctx = await requireCoaching(request, request.data, ['owner', 'teacher'], 'announcements');
  const snap = await ctx.col('notices').limit(120).get();
  const items = snap.docs.map((d) => ({ id: d.id, title: d.data().title, body: d.data().body, pinned: d.data().pinned === true, createdAt: d.data().createdAt.toMillis() }));
  return { items: items.sort((a, b) => (a.pinned === b.pinned ? b.createdAt - a.createdAt : a.pinned ? -1 : 1)) };
});

// Fee structure by batch: what each batch bills, collects and still owes for a month (owner only).
exports.coachingFeesByBatch = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data);
  const cycle = CYCLE.test(String(data.cycle || '')) ? data.cycle : cycleOf(todayIST());
  await ensureCharges(ctx, cycle);
  const [b, s, c] = await Promise.all([ctx.col('batches').where('status', '==', 'active').limit(100).get(), ctx.col('students').where('status', '==', 'active').limit(600).get(), ctx.col('feeCharges').where('cycle', '==', cycle).limit(900).get()]);
  const batchOf = {}; s.docs.forEach((d) => { batchOf[d.id] = d.data().batchId || ''; });
  const rows = {}; const row = (id, name, fee) => rows[id] || (rows[id] = { batchId: id, name, feePaise: fee, students: 0, billedPaise: 0, collectedPaise: 0, pendingPaise: 0 });
  b.docs.forEach((d) => row(d.id, d.data().name, d.data().feePaise || 0)); const none = row('', 'No batch', 0);
  s.docs.forEach((d) => { (rows[d.data().batchId] || none).students += 1; });
  c.docs.forEach((d) => { const x = d.data(); const r = rows[batchOf[x.studentId]] || none; r.billedPaise += x.amountPaise; r.pendingPaise += x.balancePaise; r.collectedPaise += x.amountPaise - x.balancePaise; });
  return { cycle, items: Object.values(rows).filter((r) => r.batchId || r.students || r.billedPaise).sort((x, y) => (x.name < y.name ? -1 : 1)) };
});

// Attendance percentage per batch for a date range (owner only).
exports.coachingAttendanceReport = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data);
  if (!validDate(data.from) || !validDate(data.to) || data.to < data.from) throw new HttpsError('invalid-argument', 'Choose a start and an end date.');
  if ((new Date(data.to) - new Date(data.from)) / 86400000 > 92) throw new HttpsError('invalid-argument', 'Choose a range of at most 92 days.');
  const [b, a] = await Promise.all([ctx.col('batches').limit(100).get(), ctx.col('attendance').where('date', '>=', data.from).where('date', '<=', data.to).limit(5000).get()]);
  const rows = {}; b.docs.forEach((d) => { rows[d.id] = { batchId: d.id, name: d.data().name, present: 0, absent: 0, late: 0, excused: 0, days: new Set() }; });
  a.docs.forEach((d) => { const x = d.data(); const r = rows[x.batchId]; if (r && r[x.status] !== undefined) { r[x.status] += 1; r.days.add(x.date); } });
  return { items: Object.values(rows).map((r) => { const total = r.present + r.absent + r.late + r.excused; return { batchId: r.batchId, name: r.name, present: r.present, absent: r.absent, late: r.late, excused: r.excused, days: r.days.size, total, percent: total ? Math.round(((r.present + r.late) / total) * 1000) / 10 : null }; }).filter((r) => r.total).sort((x, y) => (x.name < y.name ? -1 : 1)), truncated: a.size >= 5000 };
});

// What a teacher sees first: their batches, today's classes and the latest announcements. No fees.
exports.coachingTeacherHome = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const ctx = await requireCoaching(request, request.data, ['teacher']);
  const [b, st, s, n] = await Promise.all([ctx.col('batches').where('status', '==', 'active').limit(100).get(), ctx.col('students').where('status', '==', 'active').limit(600).get(), ctx.col('sessions').where('teacherId', '==', ctx.teacherId).limit(100).get(), ctx.col('notices').limit(120).get()]);
  const counts = {}; st.docs.forEach((d) => { if (d.data().batchId) counts[d.data().batchId] = (counts[d.data().batchId] || 0) + 1; });
  const mine = b.docs.filter((d) => canReachBatch(ctx, d.data())); const names = {}; b.docs.forEach((d) => { names[d.id] = d.data().name; });
  const today = todayIST(); const wd = weekdayOf(today);
  return { today, batches: mine.map((d) => ({ id: d.id, name: d.data().name, className: d.data().className, students: counts[d.id] || 0 })),
    classesToday: s.docs.map((d) => ({ ...d.data(), id: d.id, batchName: names[d.data().batchId] || '' })).filter((x) => x.weekday === wd).sort((a, c) => toMinutes(a.startTime) - toMinutes(c.startTime)).map((x) => ({ id: x.id, batchName: x.batchName, startTime: x.startTime, endTime: x.endTime, room: x.room, subject: x.subject })),
    notices: n.docs.map((d) => ({ id: d.id, title: d.data().title, body: d.data().body, pinned: d.data().pinned === true, createdAt: d.data().createdAt.toMillis() })).sort((a, c) => (a.pinned === c.pinned ? c.createdAt - a.createdAt : a.pinned ? -1 : 1)).slice(0, 5) };
});

// --- studio rules begin (Tuition profile studio: pure code, no database access) ---
// The teacher's professional profile, centre details, card design and photograph. One record per tuition centre, so every teacher has their
// own settings. Everything is checked here again; nothing from the browser is trusted. The registered account email is never part of this record.
const STUDIO_THEMES = ['obsidian', 'midnight', 'emerald', 'ivory', 'burgundy', 'platinum',
  // posters (promotional, profile and admission collections) and business cards; the names match public/poster.mjs and public/bizcard.mjs
  'imperial', 'signature', 'royal', 'emerald_p', 'burgundy_p', 'ivory_p', 'midnight_p', 'obsidian_exec', 'glass', 'editorial', 'minimal', 'admissions', 'home', 'batch',
  'bc_gold', 'bc_navy', 'bc_ivory', 'bc_portrait', 'bc_emerald', 'bc_platinum'];
const STUDIO_HEAD_FONTS = ['', 'Playfair Display', 'Cormorant Garamond', 'DM Serif Display', 'Manrope', 'Montserrat', 'Inter', 'Outfit'];
const STUDIO_FONTS = ['cormorant', 'playfair', 'cinzel', 'baskerville'];
const STUDIO_SIZES = ['square', 'portrait34', 'portrait', 'story', 'landscape', 'l32', 'l43', 'banner', 'a4', 'a4l', 'card_in', 'card_us', 'card_eu', 'card_v'];
const STUDIO_ADMISSION = ['', 'Admissions open', 'Limited seats', 'Waiting list', 'Admissions closed'];
const STUDIO_SERVICES = ['Offline tuition', 'Online tuition', 'Hybrid tuition', 'Home tuition', 'Individual tuition', 'Group tuition'];
const STUDIO_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const STUDIO_CARD_FRONT = ['centre', 'designation', 'qual', 'phone', 'whatsapp', 'email', 'website', 'loc', 'spec'];
const STUDIO_CARD_BACK = ['subjects', 'classes', 'boards', 'medium', 'teaching', 'exp', 'timings', 'phone', 'whatsapp', 'email', 'website', 'address', 'qr'];
const STUDIO_SHOW = ['logo', 'contact', 'email', 'qual', 'exp', 'subjects', 'classes', 'board', 'medium', 'achievements', 'services', 'bio', 'address', 'admission', 'qr', 'name', 'centre', 'designation', 'whatsapp', 'website', 'timings'];
const STUDIO_URL = /^https?:\/\/[^\s<>"']{3,280}$/i;
const STUDIO_HEX = /^#[0-9a-fA-F]{6}$/;
const STUDIO_PHOTO_MAX = 700 * 1024;
const STUDIO_LOGO_MAX = 200 * 1024;
function checkStudio(values, nowYear = new Date().getUTCFullYear()) {
  const v = values && typeof values === 'object' ? values : {};
  const errors = {};
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const pro = obj(v.pro); const centre = obj(v.centre); const design = obj(v.design); const crop = obj(v.photoCrop);
  const str = (o, key, max) => String(typeof o[key] === 'string' ? o[key] : '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max);
  const one = (o, key, max) => str(o, key, max).replace(/\s*\n+\s*/g, ' ');
  const phone = (o, key, where) => { const t = one(o, key, 20); if (t && !INST_PHONE.test(t)) errors[where + '.' + key] = 'Enter a valid phone number, for example +91 98300 12345.'; return t; };
  const url = (o, key, where, handle) => { const t = one(o, key, 300); if (!t) return ''; if (handle && /^@[A-Za-z0-9._]{1,30}$/.test(t)) return t; if (!STUDIO_URL.test(t)) errors[where + '.' + key] = 'Enter a web address that starts with https://'; return STUDIO_URL.test(t) || (handle && /^@/.test(t)) ? t : ''; };
  const allow = (o, key, allowed, where) => { const t = one(o, key, 40); if (t && !allowed.includes(t)) { errors[where + '.' + key] = 'Choose one of the listed options.'; return ''; } return t; };
  const pick = (o, key, allowed, max) => listOf(o[key], max, 40).filter((x) => allowed.includes(x));
  const p = {
    name: one(pro, 'name', 80), designation: one(pro, 'designation', 80), mobile: phone(pro, 'mobile', 'pro'), whatsapp: phone(pro, 'whatsapp', 'pro'), publicEmail: one(pro, 'publicEmail', 120).toLowerCase(),
    bio: str(pro, 'bio', 500), qualification: one(pro, 'qualification', 100), extraQuals: str(pro, 'extraQuals', 200), university: one(pro, 'university', 100), certifications: str(pro, 'certifications', 200),
    experienceYears: null, subjects: listOf(pro.subjects, 30, 40), specialization: one(pro, 'specialization', 100), classes: listOf(pro.classes, 25, 40), boards: listOf(pro.boards, 10, 30), medium: listOf(pro.medium, 8, 30),
    methodology: str(pro, 'methodology', 300), achievements: str(pro, 'achievements', 300), awards: str(pro, 'awards', 200), services: pick(pro, 'services', STUDIO_SERVICES, 6), days: pick(pro, 'days', STUDIO_DAYS, 7),
    hours: one(pro, 'hours', 60), admission: allow(pro, 'admission', STUDIO_ADMISSION, 'pro'),
  };
  if (p.name.length < 2) errors['pro.name'] = 'Enter the teacher\'s full name.';
  if (p.publicEmail && (!INST_EMAIL.test(p.publicEmail) || p.publicEmail.length > 120)) errors['pro.publicEmail'] = 'Enter a valid email address.';
  if (pro.experienceYears !== '' && pro.experienceYears != null) { const n = Number(pro.experienceYears); if (!Number.isInteger(n) || n < 0 || n > 70) errors['pro.experienceYears'] = 'Years of experience must be a whole number from 0 to 70.'; else p.experienceYears = n; }
  const yr = centre.estYear === '' || centre.estYear == null ? null : Number(centre.estYear);
  if (yr !== null && (!Number.isInteger(yr) || yr < 1900 || yr > nowYear)) errors['centre.estYear'] = 'Enter a year from 1900 to ' + nowYear + '.';
  const pin = one(centre, 'pin', 10); if (pin && !/^[1-9][0-9]{5}$/.test(pin)) errors['centre.pin'] = 'Enter a six-digit PIN code.';
  const c = {
    name: one(centre, 'name', 100), tagline: one(centre, 'tagline', 100), estYear: yr !== null && Number.isInteger(yr) ? yr : null, address: one(centre, 'address', 160), landmark: one(centre, 'landmark', 80),
    city: one(centre, 'city', 60), district: one(centre, 'district', 60), state: one(centre, 'state', 60), pin: /^[1-9][0-9]{5}$/.test(pin) ? pin : '', mapsUrl: url(centre, 'mapsUrl', 'centre'),
    phone: phone(centre, 'phone', 'centre'), whatsapp: phone(centre, 'whatsapp', 'centre'), website: url(centre, 'website', 'centre'), facebook: url(centre, 'facebook', 'centre'), instagram: url(centre, 'instagram', 'centre', true),
    youtube: url(centre, 'youtube', 'centre'), admission: allow(centre, 'admission', STUDIO_ADMISSION, 'centre'), classes: listOf(centre.classes, 25, 40), subjects: listOf(centre.subjects, 30, 40), timings: one(centre, 'timings', 160), newBatch: one(centre, 'newBatch', 120),
  };
  const hex = (key) => { const t = one(design, key, 9); if (t && !STUDIO_HEX.test(t)) { errors['design.' + key] = 'Use a colour like #D5B775.'; return ''; } return t.toUpperCase(); };
  const num = (key, lo, hi, dflt, whole) => { const n = Number(design[key]); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, whole ? Math.round(n) : Math.round(n * 100) / 100)) : dflt; };
  const oneOf = (key, allowed, dflt) => (allowed.includes(design[key]) ? design[key] : dflt);
  const flags = (v, keys) => { const o = obj(v); const out = {}; for (const k of keys) if (typeof o[k] === 'boolean') out[k] = o[k]; return out; };
  const showIn = obj(design.show); const show = {};
  for (const k of STUDIO_SHOW) show[k] = typeof showIn[k] === 'boolean' ? showIn[k] : (k === 'email' || k === 'qr' ? false : true);
  const d = {
    theme: oneOf('theme', STUDIO_THEMES, 'obsidian'), font: oneOf('font', STUDIO_FONTS, 'cormorant'), bg: hex('bg'), accent: hex('accent'), text: hex('text'), portraitSize: num('portraitSize', 0.36, 0.5, 0.43, false),
    portraitX: num('portraitX', -50, 50, 0, true), portraitY: num('portraitY', -50, 50, 0, true), align: oneOf('align', ['left', 'right'], 'left'), border: oneOf('border', ['none', 'fine', 'double'], 'fine'),
    shadow: design.shadow !== false, tagline: one(design, 'tagline', 100), qrTarget: oneOf('qrTarget', ['website', 'whatsapp', 'maps'], 'website'), size: oneOf('size', STUDIO_SIZES, 'portrait'), show,
    // poster templates: use the background-removed picture, and its zoom and position
    bgRemove: design.bgRemove !== false, posterZoom: num('posterZoom', 0.6, 2.5, 1, false), posterX: num('posterX', -50, 50, 0, true), posterY: num('posterY', -50, 50, 0, true),
    // V2 designer: fonts, text sizes, crop, layout and print options, each limited to a safe range
    headFont: oneOf('headFont', STUDIO_HEAD_FONTS, ''), bodyFont: oneOf('bodyFont', STUDIO_HEAD_FONTS, ''), nameScale: num('nameScale', 0.8, 1.2, 1, false), centreScale: num('centreScale', 0.8, 1.2, 1, false),
    infoScale: num('infoScale', 0.85, 1.2, 1, false), phoneScale: num('phoneScale', 0.8, 1.2, 1, false), portraitScale: num('portraitScale', 0.85, 1.15, 1, false), spacing: num('spacing', 0.8, 1.25, 1, false),
    cropMode: oneOf('cropMode', ['auto', 'head', 'chest', 'waist', 'three', 'full'], 'auto'), logoPos: oneOf('logoPos', ['auto', 'left', 'right', 'none'], 'auto'), footer: oneOf('footer', ['', 'slant', 'pill', 'bar', 'full'], ''),
    cardPhoto: design.cardPhoto !== false, bleed: design.bleed === true, marks: design.marks === true,
    // V3 graphics engine: photo look, photo side and which details sit on each side of a business card
    photoBright: num('photoBright', -30, 30, 0, true), photoContrast: num('photoContrast', -30, 30, 0, true), photoSat: num('photoSat', -40, 30, 0, true),
    photoShadow: num('photoShadow', 0, 100, 60, true), photoFeather: num('photoFeather', 0, 10, 0, true), photoSide: oneOf('photoSide', ['auto', 'left', 'right'], 'auto'),
    cardFront: flags(design.cardFront, STUDIO_CARD_FRONT), cardBack: flags(design.cardBack, STUDIO_CARD_BACK),
  };
  const zoom = Number(crop.z); const cx = Number(crop.cx); const cy = Number(crop.cy);
  const photoCrop = { z: Number.isFinite(zoom) ? Math.min(4, Math.max(1, Math.round(zoom * 100) / 100)) : 1, cx: Number.isFinite(cx) ? Math.min(1, Math.max(0, Math.round(cx * 1000) / 1000)) : 0.5, cy: Number.isFinite(cy) ? Math.min(1, Math.max(0, Math.round(cy * 1000) / 1000)) : 0.5, shape: crop.shape === 'square' ? 'square' : 'portrait' };
  return { ok: Object.keys(errors).length === 0, errors, clean: { pro: p, centre: c, design: d, photoCrop } };
}
// A picture sent as a data URL: real PNG, JPEG or WebP bytes, within the size limit.
function checkStudioImage(dataUrl, maxBytes, label) {
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return { error: 'Choose a JPG, PNG or WebP picture for the ' + label + '.' };
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 100) return { error: 'That ' + label + ' file looks empty.' };
  if (buf.length > maxBytes) return { error: 'The ' + label + ' is too large after optimising (limit ' + Math.round(maxBytes / 1024) + ' KB). Try a smaller picture.' };
  const head = buf.subarray(0, 12);
  const okMagic = m[1] === 'png' ? head.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) : m[1] === 'jpeg' ? head.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) : (head.subarray(0, 4).toString() === 'RIFF' && head.subarray(8, 12).toString() === 'WEBP');
  if (!okMagic) return { error: 'That file is not a real ' + m[1].toUpperCase() + ' picture.' };
  return { ok: true, mime: 'image/' + m[1], bytes: buf.length, dataUrl: String(dataUrl) };
}
// --- studio rules end ---

// Tuition profile studio. Owner only, tuition accounts only, and the tenant is taken from the caller's own membership record.
exports.institutionStudioGet = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const ctx = await requireMember(request, request.data, ['owner']);
  if (ctx.inst.type !== 'tuition') throw new HttpsError('failed-precondition', 'The profile studio is for tuition accounts.');
  const [s, ph, lg, co] = await Promise.all([ctx.doc('config/studio').get(), ctx.doc('config/studioPhoto').get(), ctx.doc('config/studioLogo').get(), ctx.doc('config/studioCutout').get()]);
  const d = s.exists ? s.data() : {};
  return { exists: s.exists, pro: d.pro || {}, centre: d.centre || {}, design: d.design || {}, photoCrop: d.photoCrop || null,
    photo: ph.exists ? { dataUrl: ph.data().dataUrl, bytes: ph.data().bytes } : null, logo: lg.exists ? { dataUrl: lg.data().dataUrl, bytes: lg.data().bytes } : null, cutout: co.exists ? { dataUrl: co.data().dataUrl, bytes: co.data().bytes } : null,
    updatedAt: d.updatedAt && d.updatedAt.toMillis ? d.updatedAt.toMillis() : 0 };
});
exports.institutionStudioSave = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const data = request.data || {};
  const ctx = await requireMember(request, data, ['owner']);
  if (ctx.inst.type !== 'tuition') throw new HttpsError('failed-precondition', 'The profile studio is for tuition accounts.');
  const checked = checkStudio(data.values);
  if (!checked.ok) throw invalid(checked);
  // Everything is checked before anything is written, so a bad upload never replaces the picture that is already saved.
  const photoIn = data.photo && typeof data.photo === 'object' ? data.photo : {}; const logoIn = data.logo && typeof data.logo === 'object' ? data.logo : {};
  const cutIn = data.cutout && typeof data.cutout === 'object' ? data.cutout : {};
  let photo = null; let logo = null; let cutout = null;
  if (photoIn.dataUrl) { photo = checkStudioImage(photoIn.dataUrl, STUDIO_PHOTO_MAX, 'photograph'); if (photo.error) throw new HttpsError('invalid-argument', photo.error, { errors: { photo: photo.error } }); }
  if (cutIn.dataUrl) { cutout = checkStudioImage(cutIn.dataUrl, STUDIO_PHOTO_MAX, 'background-removed photograph'); if (cutout.error) throw new HttpsError('invalid-argument', cutout.error, { errors: { photo: cutout.error } }); }
  if (logoIn.dataUrl) { logo = checkStudioImage(logoIn.dataUrl, STUDIO_LOGO_MAX, 'logo'); if (logo.error) throw new HttpsError('invalid-argument', logo.error, { errors: { logo: logo.error } }); }
  const now = Timestamp.now(); const batch = db.batch();
  const photoRef = ctx.doc('config/studioPhoto'); const logoRef = ctx.doc('config/studioLogo');
  if (photo) batch.set(photoRef, { dataUrl: photo.dataUrl, mime: photo.mime, bytes: photo.bytes, updatedAt: now, by: ctx.uid });
  else if (photoIn.remove === true) batch.delete(photoRef);
  // The background-removed copy belongs to the photograph: a new or removed photograph drops the old copy.
  const cutRef = ctx.doc('config/studioCutout');
  if (cutout) batch.set(cutRef, { dataUrl: cutout.dataUrl, mime: cutout.mime, bytes: cutout.bytes, updatedAt: now, by: ctx.uid });
  else if (photo || photoIn.remove === true || cutIn.remove === true) batch.delete(cutRef);
  if (logo) batch.set(logoRef, { dataUrl: logo.dataUrl, mime: logo.mime, bytes: logo.bytes, updatedAt: now, by: ctx.uid });
  else if (logoIn.remove === true) batch.delete(logoRef);
  batch.set(ctx.doc('config/studio'), { ...checked.clean, updatedAt: now, by: ctx.uid });
  await batch.commit();
  return { ok: true, updatedAt: now.toMillis(), photoBytes: photo ? photo.bytes : null, cutoutBytes: cutout ? cutout.bytes : null, logoBytes: logo ? logo.bytes : null };
});

// Centre logo for receipts: a small picture kept with the centre record.
exports.institutionLogoSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const data = request.data || {}; const ctx = await requireCoaching(request, data, ['owner'], 'logo');
  if (data.remove === true) { await ctx.doc('config/logo').delete(); await ctx.ref.update({ 'usage.storageBytes': 0 }); return { ok: true, removed: true }; }
  const checked = checkLogo(data.dataUrl); if (checked.error) throw new HttpsError('invalid-argument', checked.error);
  await ctx.doc('config/logo').set({ dataUrl: checked.dataUrl, mime: checked.mime, bytes: checked.bytes, updatedAt: Timestamp.now(), by: ctx.uid });
  await ctx.ref.update({ 'usage.storageBytes': checked.bytes }); return { ok: true, bytes: checked.bytes };
});
exports.institutionLogoGet = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const ctx = await requireCoaching(request, request.data, ['owner', 'teacher'], 'logo'); const l = await ctx.doc('config/logo').get();
  return { dataUrl: l.exists ? l.data().dataUrl : '' };
});

// ---- Super Admin controls for tuition and coaching (Phase 4) ----
// Platform administrators only (the platformAdmins list). These functions use the Admin SDK, which bypasses the database rules, so each one checks the
// administrator first, requires a reason for every change and for every look at private records, and writes platformAudit before it answers.
const adminAudit = (uid, email, action, tenantId, reason, detail) => db.doc('platformAudit/' + newEventId('A')).set({ actor: uid, actorEmail: email, action, schoolId: '', tenantId, reason: String(reason || '').slice(0, 300), detail: JSON.stringify(detail || {}).slice(0, 1500), at: Timestamp.now() });
const adminTenant = async (data) => {
  const tenantId = text((data || {}).tenantId, 40); if (!TENANT_ID.test(tenantId)) throw new HttpsError('invalid-argument', 'Unknown institution.');
  const ref = db.doc('institutions/' + tenantId); const snap = await ref.get(); if (!snap.exists) throw new HttpsError('not-found', 'Unknown institution.');
  return { tenantId, ref, inst: snap.data() };
};
const instRow = (id, d) => ({ tenantId: id, type: d.type, name: d.name || '', ownerEmail: d.ownerEmail || '', status: d.status || 'active', planId: d.planId || '', createdMs: d.createdAt && d.createdAt.toMillis ? d.createdAt.toMillis() : 0,
  lastSeenMs: d.lastSeenAt && d.lastSeenAt.toMillis ? d.lastSeenAt.toMillis() : 0, usage: d.usage || {}, limits: d.limits || {}, conversion: d.conversion || 'none', entitlementVersion: d.entitlementVersion || 1, limitsCustom: d.limitsCustom === true,
  city: (d.profile && (d.profile.locality || d.profile.address)) || '' });

// --- directory rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const DIR_FAMILIES = ['all', 'school', 'tuition', 'coaching'];
function dirPageSize(n) { const v = Math.floor(Number(n)); if (!Number.isFinite(v)) return 25; return Math.min(50, Math.max(1, v)); }
function dirSegments(family) {
  if (family === 'school') return [{ coll: 'schools' }];
  if (family === 'tuition' || family === 'coaching') return [{ coll: 'institutions', type: family }];
  return [{ coll: 'schools' }, { coll: 'institutions' }];
}
function dirCursorEncode(cursor) { return Buffer.from(JSON.stringify({ s: cursor.seg, a: cursor.after }), 'utf8').toString('base64url'); }
// Returns null for anything that is not a cursor this server made, so a tampered cursor is refused and never used in a query.
function dirCursorDecode(raw, segmentCount) {
  if (raw === undefined || raw === null || raw === '') return { seg: 0, after: '' };
  if (typeof raw !== 'string' || raw.length > 240) return null;
  try {
    const o = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (!o || !Number.isInteger(o.s) || o.s < 0 || o.s >= segmentCount || typeof o.a !== 'string' || o.a.length > 120 || o.a.includes('/')) return null;
    return { seg: o.s, after: o.a };
  } catch (e) { return null; }
}
// The database search is case sensitive, so a typed name is tried as typed, in lower case, in upper case and with capital letters.
function dirSearchVariants(q) {
  const t = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!t) return [];
  const title = t.toLowerCase().replace(/(^|\s)([a-z])/g, (m, a, b) => a + b.toUpperCase());
  const first = t.charAt(0).toUpperCase() + t.slice(1);
  return Array.from(new Set([t, t.toLowerCase(), t.toUpperCase(), title, first]));
}
const dirMs = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : 0);
const dirCut = (v) => (typeof v === 'string' ? v.slice(0, 120) : '');
function dirRow(coll, id, d, billing) {
  if (coll === 'schools') {
    return { family: 'school', id, name: dirCut(d.name), ownerEmail: dirCut(d.contactEmail), city: dirCut(d.address),
      status: d.archived ? 'archived' : (billing && billing.status) || 'no plan', plan: dirCut(billing && billing.plan), createdMs: dirMs(d.createdAt) };
  }
  const p = d.profile || {};
  return { family: d.type === 'coaching' ? 'coaching' : 'tuition', id, name: dirCut(d.name), ownerEmail: dirCut(d.ownerEmail), city: dirCut(p.locality || p.address),
    status: d.status || 'active', plan: dirCut(d.planId), createdMs: dirMs(d.createdAt) };
}
const dirStatusOk = (row, status) => !status || row.status === status;
// --- directory rules end ---

// --- dashboard rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const DASH_ALERT_CAP = 100;
const dashN = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
function dashMonthStart(nowMs) { return new Date(nowMs + 330 * 60000).toISOString().slice(0, 8) + '01'; }
const dashReceived = (p) => { const a = p && p.amountPaid; if (a !== undefined && a !== null && a !== '' && Number.isFinite(Number(a))) return Math.max(0, Number(a)); return p && p.status === 'paid' ? Math.max(0, dashN(p.amount)) : 0; };
function dashStatus(s) { return s.archived ? 'archived' : (s.billing && s.billing.status) || 'no plan'; }
// schools: [{ id, name, archived, billing, usage, unpaid: [{ amount, status }], paid: [{ amountPaid }] }]; institutions: [{ id, name, type, status, usage, limits }]
function dashAggregate({ schools, institutions, nowMs }) {
  const todayIst = new Date(nowMs + 330 * 60000).toISOString().slice(0, 10);
  const sc = { total: schools.length, archived: 0, active: 0, trial: 0, suspended: 0, cancelled: 0, noPlan: 0, students: 0, staff: 0 };
  const money = { mrr: 0, outstanding: 0, overdueCount: 0, collectedThisMonth: 0 };
  const alerts = [];
  for (const s of schools) {
    const st = dashStatus(s); const b = s.billing || {}; const u = s.usage || {};
    if (st === 'archived') sc.archived++; else if (st === 'no plan') sc.noPlan++; else if (st in sc) sc[st]++;
    sc.students += dashN(u.students); sc.staff += dashN(u.staff);
    if (st === 'active') money.mrr += dashN(b.monthlyPrice);
    const unpaid = s.unpaid || []; let overdueSum = 0; let overdueN = 0;
    for (const i of unpaid) { const left = Math.max(0, dashN(i.amount) - dashReceived(i)); money.outstanding += left; if (i.status === 'overdue' || (i.dueOn && String(i.dueOn) < todayIst)) { overdueN++; overdueSum += left; } }
    money.overdueCount += overdueN;
    for (const p of s.paid || []) money.collectedThisMonth += dashReceived(p);
    const at = (level, text) => alerts.push({ level, family: 'school', id: s.id, name: s.name || s.id, text });
    if (overdueN) at('bad', overdueN + ' overdue invoice(s), ₹' + overdueSum.toLocaleString('en-IN'));
    if ((st === 'suspended' || st === 'cancelled')) at('bad', 'School is ' + st);
    if (st === 'trial' && b.trialEndsMs) { const days = Math.ceil((dashN(b.trialEndsMs) - nowMs) / 86400000); if (days <= 7) at('warn', days < 0 ? 'Trial ended ' + (-days) + ' day(s) ago' : 'Trial ends in ' + days + ' day(s)'); }
    if (b.storageMb && u.storageMb && u.storageMb / b.storageMb >= 0.9) at('warn', 'Storage is at ' + Math.round(u.storageMb / b.storageMb * 100) + '% of its limit');
    if (b.studentLimit && u.students && u.students / b.studentLimit >= 0.9) at('warn', 'Students are at ' + Math.round(u.students / b.studentLimit * 100) + '% of the plan limit');
  }
  const blank = () => ({ total: 0, active: 0, suspended: 0, other: 0, students: 0, teachers: 0 });
  const ins = { tuition: blank(), coaching: blank() };
  for (const i of institutions) {
    const fam = i.type === 'coaching' ? 'coaching' : 'tuition'; const g = ins[fam]; const u = i.usage || {}; const l = i.limits || {};
    const status = i.status || 'active';
    g.total++; if (status === 'active') g.active++; else if (status === 'suspended') g.suspended++; else g.other++;
    g.students += dashN(u.activeStudents); g.teachers += dashN(u.extraTeachers);
    if (status === 'suspended') alerts.push({ level: 'bad', family: fam, id: i.id, name: i.name || i.id, text: 'Account is suspended' });
    if (l.activeStudents && u.activeStudents && u.activeStudents / l.activeStudents >= 0.9) alerts.push({ level: 'warn', family: fam, id: i.id, name: i.name || i.id, text: 'Students are at ' + Math.round(u.activeStudents / l.activeStudents * 100) + '% of the plan limit' });
  }
  alerts.sort((a, b) => (a.level === b.level ? 0 : a.level === 'bad' ? -1 : 1));
  return { schools: sc, institutions: ins, totals: { tenants: sc.total + ins.tuition.total + ins.coaching.total, students: sc.students + ins.tuition.students + ins.coaching.students },
    money, alertCount: alerts.length, alerts: alerts.slice(0, DASH_ALERT_CAP), monthStart: dashMonthStart(nowMs) };
}
// --- dashboard rules end ---

// --- account access rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const ACCESS_UID = /^[A-Za-z0-9_-]{6,128}$/;
function staffStatusPlan(current, wanted) {
  if (wanted !== 'active' && wanted !== 'revoked') return { ok: false, error: 'Choose revoke or restore.' };
  if (current !== 'active' && current !== 'revoked') return { ok: false, error: 'This staff record has an unknown status.' };
  if (current === wanted) return { ok: true, change: false, revokeSessions: false };
  return { ok: true, change: true, revokeSessions: wanted === 'revoked' };
}
// members: [{ uid, role, active }]. Turning off the only active owner is refused, so a school is never left with nobody in charge.
function ownerChangePlan(members, targetUid, wantActive) {
  const owners = members.filter((m) => m.role === 'owner'); const target = owners.find((m) => m.uid === targetUid);
  if (!target) return { ok: false, error: 'That person is not an owner of this school.' };
  if ((target.active === true) === (wantActive === true)) return { ok: true, change: false, revokeSessions: false };
  if (wantActive !== true && !owners.some((m) => m.active === true && m.uid !== targetUid)) return { ok: false, error: 'This is the only active owner. Invite or activate another owner first.' };
  return { ok: true, change: true, revokeSessions: wantActive !== true };
}
// Completing a transfer: one owner stays, every other active owner is switched off in the same step.
function transferPlan(members, keepUid) {
  const owners = members.filter((m) => m.role === 'owner'); const keep = owners.find((m) => m.uid === keepUid);
  if (!keep || keep.active !== true) return { ok: false, error: 'The owner to keep must be an active owner of this school.' };
  return { ok: true, deactivate: owners.filter((m) => m.active === true && m.uid !== keepUid).map((m) => m.uid) };
}
// --- account access rules end ---

// Mark 1 batch B4 (SA-144, SA-028): staff and owner access changes made on the server. Each one is audited, needs a recent second factor,
// and signs the affected person out (their refresh tokens are revoked) so a revoked person cannot keep a session going.
const revokeSessions = async (uid) => { try { await getAuth().revokeRefreshTokens(uid); return true; } catch (error) { logger.error('Could not sign the person out everywhere', error); return false; } };
const accessReason = (value) => { const reason = text(value, 300); if (reason.length < 10) throw new HttpsError('invalid-argument', 'Give a reason of at least 10 characters.'); return reason; };
const accessAudit = (tx, uid, email, action, schoolId, reason, detail) => { const id = newEventId('A'); tx.set(db.doc('platformAudit/' + id), { actor: uid, actorEmail: email, action, schoolId, tenantId: '', reason, detail: JSON.stringify(detail).slice(0, 1500), at: Timestamp.now() }); return id; };

exports.adminStaffSetStatus = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const staffUid = text(d.staffUid, 128); const status = text(d.status, 10); const reason = accessReason(d.reason);
  if (!ACCESS_UID.test(staffUid)) throw new HttpsError('invalid-argument', 'Unknown staff member.');
  const ref = db.doc('platformStaff/' + staffUid);
  const out = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists) throw new HttpsError('not-found', 'Unknown staff member.');
    const plan = staffStatusPlan(snap.data().status, status); if (!plan.ok) throw new HttpsError('invalid-argument', plan.error);
    if (!plan.change) return { unchanged: true, revokeSessions: false };
    const auditId = accessAudit(tx, uid, email, status === 'revoked' ? 'staff-revoke' : 'staff-restore', '', reason, { staffUid, email: String(snap.data().email || '') });
    tx.update(ref, { status, revokedAt: status === 'revoked' ? Timestamp.now() : FieldValue.delete(), changedAt: Timestamp.now(), auditId });
    return { unchanged: false, revokeSessions: plan.revokeSessions };
  });
  const sessionsRevoked = out.revokeSessions ? await revokeSessions(staffUid) : false;
  return { ok: true, unchanged: out.unchanged, sessionsRevoked };
});

const ownersOf = async (tx, schoolId) => (await tx.get(db.collection('schools/' + schoolId + '/members').where('role', '==', 'owner'))).docs.map((m) => ({ uid: m.id, role: 'owner', active: m.data().active === true }));

exports.adminOwnerSetActive = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const schoolId = text(d.schoolId, 40); const ownerUid = text(d.ownerUid, 128); const reason = accessReason(d.reason);
  if (!NEW_SCHOOL_ID.test(schoolId) || !ACCESS_UID.test(ownerUid) || typeof d.active !== 'boolean') throw new HttpsError('invalid-argument', 'Unknown school or owner.');
  const out = await db.runTransaction(async (tx) => {
    const plan = ownerChangePlan(await ownersOf(tx, schoolId), ownerUid, d.active); if (!plan.ok) throw new HttpsError('failed-precondition', plan.error);
    if (!plan.change) return { unchanged: true, revokeSessions: false };
    const auditId = accessAudit(tx, uid, email, d.active ? 'activate-owner' : 'deactivate-owner', schoolId, reason, { owner: ownerUid });
    tx.update(db.doc('schools/' + schoolId + '/members/' + ownerUid), { active: d.active });
    return { unchanged: false, revokeSessions: plan.revokeSessions, auditId };
  });
  const sessionsRevoked = out.revokeSessions ? await revokeSessions(ownerUid) : false;
  return { ok: true, unchanged: out.unchanged, sessionsRevoked };
});

exports.adminOwnerTransferComplete = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const schoolId = text(d.schoolId, 40); const keepUid = text(d.keepUid, 128); const reason = accessReason(d.reason);
  if (!NEW_SCHOOL_ID.test(schoolId) || !ACCESS_UID.test(keepUid)) throw new HttpsError('invalid-argument', 'Unknown school or owner.');
  const dropped = await db.runTransaction(async (tx) => {
    const plan = transferPlan(await ownersOf(tx, schoolId), keepUid); if (!plan.ok) throw new HttpsError('failed-precondition', plan.error);
    if (!plan.deactivate.length) return [];
    accessAudit(tx, uid, email, 'complete-ownership-transfer', schoolId, reason, { keep: keepUid, deactivated: plan.deactivate });
    plan.deactivate.forEach((ownerUid) => tx.update(db.doc('schools/' + schoolId + '/members/' + ownerUid), { active: false }));
    return plan.deactivate;
  });
  let signedOut = 0; for (const ownerUid of dropped) if (await revokeSessions(ownerUid)) signedOut++;
  return { ok: true, deactivated: dropped.length, signedOut };
});

// Mark 1 batch B3 (SA-001 to SA-010): the dashboard numbers are worked out on the server in one call, for schools and for tuition and coaching accounts.
// Schools are read by id in batches (no per-school round trips from the browser). Money stays in whole rupees, as the plans and invoices store it.
exports.adminDashboardSummary = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request);
  const nowMs = Date.now(); const monthStart = dashMonthStart(nowMs);
  const [schoolSnap, instSnap] = await Promise.all([
    db.collection('schools').select('name', 'archived').limit(3001).get(),
    db.collection('institutions').select('name', 'type', 'status', 'usage', 'limits').limit(5001).get(),
  ]);
  const schoolDocs = schoolSnap.docs.slice(0, 3000); let incomplete = 0;
  const schools = schoolDocs.map((d) => ({ id: d.id, name: String(d.get('name') || ''), archived: d.get('archived') === true, billing: null, usage: null, unpaid: [], paid: [] }));
  for (let i = 0; i < schools.length; i += 300) {
    const part = schools.slice(i, i + 300);
    const refs = part.flatMap((s) => [db.doc('schools/' + s.id + '/billing/main'), db.doc('schools/' + s.id + '/usage/main')]);
    const docs = refs.length ? await db.getAll(...refs) : [];
    part.forEach((s, k) => {
      const b = docs[k * 2]; const u = docs[k * 2 + 1];
      if (b.exists) { const x = b.data(); s.billing = { status: x.status, plan: x.plan, monthlyPrice: x.monthlyPrice, storageMb: x.storageMb, studentLimit: x.studentLimit, trialEndsMs: x.trialEnds && x.trialEnds.toMillis ? x.trialEnds.toMillis() : 0 }; }
      if (u.exists) s.usage = u.data();
    });
  }
  let next = 0;
  const worker = async () => {
    while (next < schools.length) {
      const s = schools[next++];
      try {
        const base = db.collection('schools/' + s.id + '/invoices');
        const [unpaid, paid] = await Promise.all([
          base.where('status', 'in', ['due', 'overdue']).select('amount', 'amountPaid', 'status', 'dueOn').get(),
          base.where('paidOn', '>=', monthStart).select('amount', 'amountPaid', 'status').get(),
        ]);
        s.unpaid = unpaid.docs.map((x) => x.data()); s.paid = paid.docs.map((x) => x.data());
      } catch (error) { incomplete++; logger.warn('Dashboard could not read the invoices of one school', error); }
    }
  };
  await Promise.all(Array.from({ length: 15 }, worker));
  const institutions = instSnap.docs.slice(0, 5000).map((d) => ({ id: d.id, name: String(d.get('name') || ''), type: d.get('type'), status: d.get('status'), usage: d.get('usage') || {}, limits: d.get('limits') || {} }));
  const result = dashAggregate({ schools, institutions, nowMs });
  return { ...result, now: nowMs, truncated: schoolSnap.size > 3000 || instSnap.size > 5000, incompleteSchools: incomplete };
});

// --- revenue rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const revN = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
// Older paid invoices have no amountPaid field, only status "paid", so those count as paid in full.
function revReceived(i) { const a = i && i.amountPaid; if (a !== undefined && a !== null && a !== '' && Number.isFinite(Number(a))) return Math.max(0, Number(a)); return i && i.status === 'paid' ? Math.max(0, revN(i.amount)) : 0; }
const REV_DAY = 86400000;
function revIst(nowMs) { return new Date(nowMs + 330 * 60000).toISOString(); }
function revMonths(nowMs, count) {
  const now = revIst(nowMs); let y = Number(now.slice(0, 4)); let m = Number(now.slice(5, 7)); const out = [];
  for (let k = 0; k < count; k++) { out.unshift(y + '-' + String(m).padStart(2, '0')); m--; if (m === 0) { m = 12; y--; } }
  return out;
}
function revDayNumber(text) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || '')); return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / REV_DAY) : NaN; }
const REV_AGEING = [['notDue', 'Not yet due'], ['d1', '1 to 30 days late'], ['d31', '31 to 60 days late'], ['d61', '61 to 90 days late'], ['d90', 'Over 90 days late']];
function revBucket(daysLate) { return daysLate <= 0 ? 'notDue' : daysLate <= 30 ? 'd1' : daysLate <= 60 ? 'd31' : daysLate <= 90 ? 'd61' : 'd90'; }
// schools: [{ id, name, archived, billing: { plan, status, monthlyPrice, startedOn } | null, invoices: [{ amount, amountPaid, refunded, status, dueOn, paidOn }] }]
// institutions: [{ type, status }]. All money is whole rupees, as the plans and invoices store it. Archived schools never count as paying, but money they paid still counts as revenue.
function revAggregate({ schools, institutions, nowMs }) {
  const months = revMonths(nowMs, 6); const monthIndex = new Map(months.map((m, k) => [m, k]));
  const today = revIst(nowMs).slice(0, 10); const todayNo = revDayNumber(today);
  const byMonth = months.map((month) => ({ month, collected: 0, newSubscriptions: 0 }));
  const planMap = new Map(); const ageing = {}; for (const [key] of REV_AGEING) ageing[key] = { count: 0, amount: 0 };
  let mrr = 0; let paying = 0; let totalRevenue = 0; let refundedTotal = 0; let collectedThisMonth = 0;
  let converted = 0; let inTrial = 0; let lost = 0; let churned = 0; let lostMrr = 0;
  const thisMonth = months[months.length - 1];
  for (const s of schools) {
    const b = s.billing; if (!b) continue;
    const live = !s.archived; const paid = b.plan !== 'trial'; const price = revN(b.monthlyPrice);
    const planKey = live ? String(b.plan || 'none') : '';
    let row = null; if (planKey) { row = planMap.get(planKey) || { plan: planKey, schools: 0, mrr: 0, collected: 0 }; row.schools++; planMap.set(planKey, row); }
    if (live && b.status === 'active' && paid) { mrr += price; paying++; if (row) row.mrr += price; }
    if (live && paid && (b.status === 'active' || b.status === 'suspended')) converted++;
    if (live && b.status === 'trial') inTrial++;
    if (!paid && b.status === 'cancelled') lost++;
    if (paid && b.status === 'cancelled') { churned++; lostMrr += price; }
    const started = String(b.startedOn || '').slice(0, 7);
    if (paid && live && monthIndex.has(started)) byMonth[monthIndex.get(started)].newSubscriptions++;
    for (const i of s.invoices || []) {
      const net = revReceived(i) - revN(i.refunded);
      totalRevenue += net; refundedTotal += revN(i.refunded); if (row) row.collected += net;
      const paidMonth = String(i.paidOn || '').slice(0, 7);
      if (monthIndex.has(paidMonth)) { byMonth[monthIndex.get(paidMonth)].collected += net; if (paidMonth === thisMonth) collectedThisMonth += net; }
      if (live && i.status !== 'paid') {
        const owing = Math.max(0, revN(i.amount) - revReceived(i)); if (!owing) continue;
        const due = revDayNumber(i.dueOn); const late = Number.isFinite(due) ? todayNo - due : 0;
        const bucket = ageing[revBucket(late)]; bucket.count++; bucket.amount += owing;
      }
    }
  }
  const trialBase = converted + inTrial + lost; const churnBase = paying + churned;
  const free = { tuition: 0, coaching: 0 };
  for (const i of institutions || []) { if (i.status === 'active' || !i.status) free[i.type === 'coaching' ? 'coaching' : 'tuition']++; }
  const ageingRows = REV_AGEING.map(([key, label]) => ({ key, label, count: ageing[key].count, amount: ageing[key].amount }));
  return {
    mrr, arr: mrr * 12, payingSchools: paying, arps: paying ? Math.round(mrr / paying) : 0,
    totalRevenue, refundedTotal, collectedThisMonth, months: byMonth,
    newSubscriptionsSixMonths: byMonth.reduce((t, m) => t + m.newSubscriptions, 0),
    trial: { converted, inTrial, lost, ratePct: trialBase ? Math.round(converted / trialBase * 100) : 0 },
    churn: { churned, lostMrr, ratePct: churnBase ? Math.round(churned / churnBase * 1000) / 10 : 0 },
    byPlan: [...planMap.values()].sort((a, c) => c.mrr - a.mrr || a.plan.localeCompare(c.plan)),
    forecast: revForecast({ mrr, arps: paying ? Math.round(mrr / paying) : 0, inTrial, ratePct: trialBase ? Math.round(converted / trialBase * 100) : 0 }),
    ageing: ageingRows, receivable: ageingRows.reduce((t, r) => t + r.amount, 0), freeAccounts: free, today,
  };
}
// A plain projection, not a prediction: today's MRR plus the trials expected to convert at today's conversion rate. It assumes no growth and no churn.
function revForecast({ mrr, arps, inTrial, ratePct }) { const nextMonthMrr = mrr + Math.round(inTrial * ratePct / 100 * arps); return { nextMonthMrr, next12Months: nextMonthMrr * 12, basis: 'Current MRR plus ' + inTrial + ' trial(s) at a ' + ratePct + '% conversion rate. No growth or churn assumed.' }; }
// Money received in one month (YYYY-MM), after refunds, counted on the paid date.
function revMonthCollected(schools, month) { let sum = 0; for (const s of schools) for (const i of s.invoices || []) if (String(i.paidOn || '').slice(0, 7) === month) sum += revReceived(i) - revN(i.refunded); return sum; }
// Money received after refunds, by month and by plan, for the profit and loss report. Archived schools count: their money was received.
function plRevenue(schools, months) {
  const byMonth = {}; const byPlan = {}; const want = new Set(months);
  for (const s of schools) { for (const i of s.invoices || []) { const m = String(i.paidOn || '').slice(0, 7); if (!want.has(m)) continue; const net = revReceived(i) - revN(i.refunded); byMonth[m] = (byMonth[m] || 0) + net; const p = String((s.billing && s.billing.plan) || 'none'); byPlan[p] = (byPlan[p] || 0) + net; } }
  return { byMonth, byPlan };
}
// --- revenue rules end ---

// Mark 2 batch B1 (SA-051 to SA-058, SA-228): revenue and business numbers worked out on the server for every school (and the free tuition and coaching accounts counted beside them).
// Reads every school's plan and invoices (15 at a time) for the revenue numbers and for closing a period.
async function loadRevenueSchools() {
  const [schoolSnap, instSnap] = await Promise.all([
    db.collection('schools').select('name', 'archived').limit(3001).get(),
    db.collection('institutions').select('type', 'status').limit(5001).get(),
  ]);
  const schools = schoolSnap.docs.slice(0, 3000).map((d) => ({ id: d.id, name: String(d.get('name') || ''), archived: d.get('archived') === true, billing: null, invoices: [] }));
  let incomplete = 0;
  for (let i = 0; i < schools.length; i += 300) {
    const part = schools.slice(i, i + 300);
    const docs = part.length ? await db.getAll(...part.map((s) => db.doc('schools/' + s.id + '/billing/main'))) : [];
    part.forEach((s, k) => { if (docs[k].exists) { const x = docs[k].data(); s.billing = { plan: String(x.plan || ''), status: String(x.status || ''), monthlyPrice: x.monthlyPrice, startedOn: String(x.startedOn || '') }; } });
  }
  const priced = schools.filter((s) => s.billing); let next = 0;
  const worker = async () => {
    while (next < priced.length) {
      const s = priced[next++];
      try { s.invoices = (await db.collection('schools/' + s.id + '/invoices').select('amount', 'amountPaid', 'refunded', 'status', 'dueOn', 'paidOn').get()).docs.map((x) => x.data()); }
      catch (error) { incomplete++; logger.warn('Revenue could not read the invoices of one school', error); }
    }
  };
  await Promise.all(Array.from({ length: 15 }, worker));
  const institutions = instSnap.docs.slice(0, 5000).map((d) => ({ type: d.get('type'), status: d.get('status') }));
  return { schools, institutions, incomplete, truncated: schoolSnap.size > 3000 || instSnap.size > 5000 };
}

exports.adminRevenueAnalytics = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request);
  const nowMs = Date.now();
  const data = await loadRevenueSchools();
  const noteSnap = await db.collection('platformBillingNotes').select('kind', 'amount').limit(5001).get();
  let credits = 0; let debits = 0; for (const n of noteSnap.docs.slice(0, 5000)) { if (n.get('kind') === 'credit') credits += Number(n.get('amount')) || 0; else debits += Number(n.get('amount')) || 0; }
  const out = revAggregate({ schools: data.schools, institutions: data.institutions, nowMs });
  return { ...out, notes: { credits, debits }, receivableAfterNotes: Math.max(0, out.receivable - credits + debits), now: nowMs, truncated: data.truncated || noteSnap.size > 5000, incompleteSchools: data.incomplete };
});

// --- billing rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const billN = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const BILL_DAY = 86400000;
const billDayNo = (t) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(t || '')); return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / BILL_DAY) : NaN; };
const billDate = (t) => { const n = billDayNo(t); return Number.isFinite(n) && new Date(n * BILL_DAY).toISOString().slice(0, 10) === t; };
const billIstDay = (nowMs) => new Date(nowMs + 330 * 60000).toISOString().slice(0, 10);
// Money received on an invoice. Older paid invoices have no amountPaid field, only status "paid", so those count as paid in full.
function invReceived(inv) { const a = inv && inv.amountPaid; if (a !== undefined && a !== null && a !== '' && Number.isFinite(Number(a))) return Math.max(0, Number(a)); return inv && inv.status === 'paid' ? Math.max(0, billN(inv.amount)) : 0; }
// The real state of an invoice today, from its due date and what was received (the stored status can be out of date).
function invState(inv, today) {
  const amount = Math.max(0, billN(inv.amount)); const received = invReceived(inv);
  const owing = inv.status === 'paid' ? 0 : Math.max(0, amount - received);
  const due = billDayNo(inv.dueOn); const daysLate = Number.isFinite(due) ? billDayNo(today) - due : 0;
  const state = owing === 0 ? 'paid' : daysLate > 0 ? 'overdue' : received > 0 ? 'part' : 'due';
  return { amount, received, owing, state, daysLate: Math.max(0, daysLate) };
}
const BILL_RANK = { invoice: 0, 'debit-note': 1, refund: 2, payment: 3, 'credit-note': 4 };
// invoices: [{ id, period, amount, amountPaid, refunded, status, dueOn, paidOn }]; notes: [{ id, kind: 'credit'|'debit', amount, date, invoiceId, reason, couponCode }].
// An invoice is a debit on its due date; money received is a credit on the paid date (or the due date if no paid date was saved); a refund is a debit.
function buildStatement({ invoices, notes, from, to }) {
  const lines = [];
  for (const i of invoices || []) {
    const date = billDate(i.dueOn) ? i.dueOn : (/^\d{4}-\d{2}$/.test(String(i.period || '')) ? i.period + '-01' : '');
    if (!date) continue; const ref = String(i.id || '');
    lines.push({ date, type: 'invoice', ref, text: 'Invoice ' + (i.period || ref), debit: Math.max(0, billN(i.amount)), credit: 0 });
    const got = invReceived(i); if (got > 0) lines.push({ date: billDate(i.paidOn) ? i.paidOn : date, type: 'payment', ref, text: 'Payment received' + (billDate(i.paidOn) ? '' : ' (date not recorded)'), debit: 0, credit: got });
    const back = Math.max(0, billN(i.refunded)); if (back > 0) lines.push({ date: billDate(i.paidOn) ? i.paidOn : date, type: 'refund', ref, text: 'Refund', debit: back, credit: 0 });
  }
  for (const n of notes || []) {
    if (!billDate(n.date)) continue; const credit = n.kind === 'credit';
    lines.push({ date: n.date, type: credit ? 'credit-note' : 'debit-note', ref: String(n.id || ''), text: (credit ? 'Credit note' : 'Debit note') + (n.couponCode ? ' (coupon ' + n.couponCode + ')' : '') + (n.invoiceId ? ' for ' + n.invoiceId : ''), debit: credit ? 0 : billN(n.amount), credit: credit ? billN(n.amount) : 0 });
  }
  lines.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : BILL_RANK[a.type] - BILL_RANK[b.type] || (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0)));
  const lo = billDate(from) ? from : ''; const hi = billDate(to) ? to : '';
  let opening = 0; const shown = [];
  for (const l of lines) { if (lo && l.date < lo) opening += l.debit - l.credit; else if (!hi || l.date <= hi) shown.push({ ...l }); }
  let run = opening; let debits = 0; let credits = 0;
  for (const l of shown) { run += l.debit - l.credit; l.balance = run; debits += l.debit; credits += l.credit; }
  return { opening, debits, credits, closing: run, lines: shown };
}
// Change of plan part-way through a month: credit for the unused days of the old price, charge for the same days at the new price. Days are counted inclusive.
function prorate({ oldMonthly, newMonthly, changeOn }) {
  if (!billDate(changeOn)) return { ok: false, error: 'Give the change date as YYYY-MM-DD.' };
  const o = Math.round(billN(oldMonthly)); const n = Math.round(billN(newMonthly));
  if (o < 0 || n < 0 || o > 10000000 || n > 10000000) return { ok: false, error: 'Prices must be whole rupees from 0 to 10,000,000.' };
  const y = +changeOn.slice(0, 4); const m = +changeOn.slice(5, 7); const d = +changeOn.slice(8, 10);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate(); const left = days - d + 1;
  const credit = Math.round(o * left / days); const charge = Math.round(n * left / days);
  return { ok: true, daysInMonth: days, daysLeft: left, credit, charge, net: charge - credit, from: changeOn, to: changeOn.slice(0, 8) + String(days).padStart(2, '0') };
}
// GST on an amount. inclusive: the amount already contains the tax. Same state: tax is split into CGST and SGST; other state: IGST.
function gstSplit({ amount, ratePct, inclusive, sameState }) {
  const a = Math.max(0, Math.round(billN(amount))); const r = billN(ratePct);
  const base = inclusive ? Math.round(a * 100 / (100 + r)) : a; const tax = inclusive ? a - base : Math.round(a * r / 100);
  const out = { base, tax, total: base + tax, cgst: 0, sgst: 0, igst: 0 };
  if (sameState) { out.cgst = Math.floor(tax / 2); out.sgst = tax - out.cgst; } else out.igst = tax;
  return out;
}
const COUPON_CODE = /^[A-Z0-9]{4,20}$/;
function cleanCoupon(d) {
  const code = String((d && d.code) || '').trim().toUpperCase(); const kind = d && d.kind; const value = Number(d && d.value);
  const maxUses = d && d.maxUses !== undefined && d.maxUses !== '' ? Number(d.maxUses) : 0; const expiresOn = String((d && d.expiresOn) || '').trim();
  if (!COUPON_CODE.test(code)) return { ok: false, error: 'A coupon code is 4 to 20 letters and numbers.' };
  if (kind !== 'percent' && kind !== 'fixed') return { ok: false, error: 'Choose percent or fixed amount.' };
  if (!Number.isInteger(value) || value < 1 || (kind === 'percent' ? value > 100 : value > 1000000)) return { ok: false, error: kind === 'percent' ? 'A percentage is a whole number from 1 to 100.' : 'A fixed discount is whole rupees from 1 to 1,000,000.' };
  if (!Number.isInteger(maxUses) || maxUses < 0 || maxUses > 100000) return { ok: false, error: 'Maximum uses is a whole number from 0 (no limit) to 100000.' };
  if (expiresOn && !billDate(expiresOn)) return { ok: false, error: 'The expiry date must be YYYY-MM-DD.' };
  return { ok: true, coupon: { code, kind, value, maxUses, expiresOn } };
}
// invoice: the state from invState, with the credit already given on it taken off. A coupon is a credit note, never a change to the invoice itself.
function couponPlan(coupon, invoice, today) {
  if (!coupon || coupon.active !== true) return { ok: false, error: 'This coupon is not active.' };
  if (coupon.expiresOn && coupon.expiresOn < today) return { ok: false, error: 'This coupon has expired.' };
  if (coupon.maxUses > 0 && billN(coupon.uses) >= coupon.maxUses) return { ok: false, error: 'This coupon has been used the most times allowed.' };
  if (!(invoice.owing > 0)) return { ok: false, error: 'This invoice has nothing left to pay.' };
  const raw = coupon.kind === 'percent' ? Math.floor(invoice.amount * coupon.value / 100) : coupon.value; const amount = Math.min(raw, invoice.owing);
  if (amount < 1) return { ok: false, error: 'The discount would be less than one rupee.' };
  return { ok: true, amount };
}
// closedMonths: ['YYYY-MM']. invoiceOwing is only given when the note is tied to an invoice, and already has earlier credit taken off.
function noteCheck({ kind, amount, date, invoiceOwing, closedMonths }) {
  if (kind !== 'credit' && kind !== 'debit') return { ok: false, error: 'Choose credit note or debit note.' };
  if (!Number.isInteger(amount) || amount < 1 || amount > 10000000) return { ok: false, error: 'The amount is whole rupees from 1 to 10,000,000.' };
  if (!billDate(date)) return { ok: false, error: 'The date must be YYYY-MM-DD.' };
  if ((closedMonths || []).includes(date.slice(0, 7))) return { ok: false, error: 'The period ' + date.slice(0, 7) + ' is closed. Reopen it first, or date the note in an open period.' };
  if (kind === 'credit' && invoiceOwing !== undefined && invoiceOwing !== null && amount > invoiceOwing) return { ok: false, error: 'A credit note cannot be more than what is still owed on the invoice (Rs ' + invoiceOwing + ').' };
  return { ok: true };
}
// Closing a period fixes a snapshot of its figures. Only a month that has fully ended can be closed.
function periodPlan({ month, wantClosed, existingClosed, nowMs }) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month))) return { ok: false, error: 'The month must be YYYY-MM.' };
  if (typeof wantClosed !== 'boolean') return { ok: false, error: 'Choose close or reopen.' };
  if (wantClosed && month >= billIstDay(nowMs).slice(0, 7)) return { ok: false, error: 'Only a month that has ended can be closed.' };
  return { ok: true, change: (existingClosed === true) !== wantClosed };
}
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/;
function cleanTax(d) {
  const gstin = String((d && d.gstin) || '').trim().toUpperCase(); const legalName = String((d && d.legalName) || '').trim().slice(0, 120);
  const stateCode = String((d && d.stateCode) || '').trim(); const ratePct = Number(d && d.ratePct); const sac = String((d && d.sac) || '').trim().slice(0, 10);
  if (gstin && !GSTIN.test(gstin)) return { ok: false, error: 'The GSTIN is not in the right shape (15 characters, for example 29ABCDE1234F1Z5).' };
  if (!/^\d{2}$/.test(stateCode)) return { ok: false, error: 'The state code is two digits, for example 19 for West Bengal.' };
  if (gstin && gstin.slice(0, 2) !== stateCode) return { ok: false, error: 'The first two digits of the GSTIN must match the state code.' };
  if (!Number.isFinite(ratePct) || ratePct < 0 || ratePct > 28) return { ok: false, error: 'The GST rate is from 0 to 28 percent.' };
  if (sac && !/^\d{4,8}$/.test(sac)) return { ok: false, error: 'The SAC code is 4 to 8 digits.' };
  return { ok: true, tax: { gstin, legalName, stateCode, ratePct, inclusive: !!(d && d.inclusive), sac } };
}
// --- billing rules end ---

// Mark 2 batch B2 (SA-044, SA-222 to SA-226, SA-229, SA-230): statements, credit and debit notes, coupons, plan-change quotes, GST settings and period closing.
// Notes, coupons, tax settings and periods live in platform-only collections that have no browser rules, so only these functions can reach them. Invoices themselves are never changed here.
const billSchoolId = (d) => { const id = text((d || {}).schoolId, 40); if (!NEW_SCHOOL_ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown school.'); return id; };
const billInvoiceId = (v) => { const id = text(v, 60); if (id && !/^[A-Za-z0-9_-]{1,60}$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown invoice.'); return id; };
const billReason = (v) => { const r = text(v, 300); if (r.length < 10) throw new HttpsError('invalid-argument', 'Give a reason of at least 10 characters.'); return r; };
const noteRow = (d) => { const x = d.data(); return { id: d.id, schoolId: x.schoolId, kind: x.kind, amount: x.amount, date: x.date, invoiceId: x.invoiceId || '', couponCode: x.couponCode || '', reason: x.reason || '', createdAtMs: x.createdAt && x.createdAt.toMillis ? x.createdAt.toMillis() : 0, by: x.byEmail || '' }; };
const closedMonthsList = async () => (await db.collection('platformPeriods').where('closed', '==', true).get()).docs.map((d) => d.id);
const taxConfig = async () => { const d = await db.doc('platformConfig/tax').get(); return d.exists ? d.data() : null; };
const invoiceOwingAfterCredit = async (tx, schoolId, invoiceId, today) => {
  const inv = await tx.get(db.doc('schools/' + schoolId + '/invoices/' + invoiceId)); if (!inv.exists) throw new HttpsError('not-found', 'That invoice does not exist.');
  const state = invState(inv.data(), today);
  const earlier = await tx.get(db.collection('platformBillingNotes').where('schoolId', '==', schoolId).where('invoiceId', '==', invoiceId));
  let credited = 0; let debited = 0; for (const n of earlier.docs) { if (n.get('kind') === 'credit') credited += Number(n.get('amount')) || 0; else debited += Number(n.get('amount')) || 0; }
  return { ...state, owing: Math.max(0, state.owing - credited + debited), amount: state.amount };
};

exports.adminAccountStatement = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const d = request.data || {}; const schoolId = billSchoolId(d); const from = text(d.from, 10); const to = text(d.to, 10);
  if ((from && !billDate(from)) || (to && !billDate(to))) throw new HttpsError('invalid-argument', 'Dates must be YYYY-MM-DD.');
  const [school, invs, notes, tax] = await Promise.all([db.doc('schools/' + schoolId).get(), db.collection('schools/' + schoolId + '/invoices').limit(2000).get(), db.collection('platformBillingNotes').where('schoolId', '==', schoolId).limit(2000).get(), taxConfig()]);
  if (!school.exists) throw new HttpsError('not-found', 'Unknown school.');
  const statement = buildStatement({ invoices: invs.docs.map((x) => ({ id: x.id, ...x.data() })), notes: notes.docs.map((x) => ({ id: x.id, ...x.data() })), from, to });
  let gst = null;
  if (tax && tax.ratePct !== undefined) {
    const billed = statement.lines.filter((l) => l.type === 'invoice').reduce((t, l) => t + l.debit, 0); const place = String(school.get('stateCode') || '');
    gst = { ...gstSplit({ amount: billed, ratePct: tax.ratePct, inclusive: tax.inclusive === true, sameState: !place || place === tax.stateCode }), ratePct: tax.ratePct, inclusive: tax.inclusive === true, placeKnown: !!place, gstin: tax.gstin || '' };
  }
  return { school: { id: school.id, name: String(school.get('name') || '') }, from, to, ...statement, gst, today: billIstDay(Date.now()) };
});

exports.adminBillingNoteCreate = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const schoolId = billSchoolId(d); const invoiceId = billInvoiceId(d.invoiceId); const reason = billReason(d.reason);
  const today = billIstDay(Date.now()); const date = text(d.date, 10) || today; const closed = await closedMonthsList();
  const id = newEventId('N');
  await db.runTransaction(async (tx) => {
    if (!(await tx.get(db.doc('schools/' + schoolId))).exists) throw new HttpsError('not-found', 'Unknown school.');
    const owing = invoiceId ? (await invoiceOwingAfterCredit(tx, schoolId, invoiceId, today)).owing : null;
    const check = noteCheck({ kind: d.kind, amount: d.amount, date, invoiceOwing: owing, closedMonths: closed }); if (!check.ok) throw new HttpsError('failed-precondition', check.error);
    const auditId = accessAudit(tx, uid, email, d.kind === 'credit' ? 'billing-credit-note' : 'billing-debit-note', schoolId, reason, { noteId: id, amount: d.amount, invoiceId, date });
    tx.create(db.doc('platformBillingNotes/' + id), { schoolId, kind: d.kind, amount: d.amount, date, invoiceId, couponCode: '', reason, byUid: uid, byEmail: email, auditId, createdAt: Timestamp.now() });
  });
  return { ok: true, id };
});

exports.adminBillingNoteList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const schoolId = text((request.data || {}).schoolId, 40);
  if (schoolId && !NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
  const snap = schoolId ? await db.collection('platformBillingNotes').where('schoolId', '==', schoolId).limit(300).get() : await db.collection('platformBillingNotes').orderBy('createdAt', 'desc').limit(100).get();
  const items = snap.docs.map(noteRow).sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 100);
  return { items };
});

exports.adminCouponSave = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const reason = billReason(d.reason); const c = cleanCoupon(d); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
  const ref = db.doc('platformCoupons/' + c.coupon.code);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref); const auditId = accessAudit(tx, uid, email, snap.exists ? 'coupon-update' : 'coupon-create', '', reason, c.coupon);
    if (snap.exists) tx.update(ref, { ...c.coupon, active: d.active !== false, auditId, changedAt: Timestamp.now() });
    else tx.create(ref, { ...c.coupon, active: d.active !== false, uses: 0, auditId, createdBy: email, createdAt: Timestamp.now() });
  });
  return { ok: true, code: c.coupon.code };
});

exports.adminCouponList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const snap = await db.collection('platformCoupons').limit(200).get();
  return { items: snap.docs.map((x) => { const v = x.data(); return { code: x.id, kind: v.kind, value: v.value, maxUses: v.maxUses || 0, uses: v.uses || 0, expiresOn: v.expiresOn || '', active: v.active === true }; }).sort((a, b) => a.code.localeCompare(b.code)) };
});

exports.adminCouponApply = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const schoolId = billSchoolId(d); const invoiceId = billInvoiceId(d.invoiceId); const reason = billReason(d.reason);
  const code = text(d.code, 20).toUpperCase(); if (!invoiceId || !COUPON_CODE.test(code)) throw new HttpsError('invalid-argument', 'Give an invoice and a coupon code.');
  const today = billIstDay(Date.now()); const closed = await closedMonthsList(); const noteId = 'NC_' + schoolId + '_' + invoiceId;
  return db.runTransaction(async (tx) => {
    const cref = db.doc('platformCoupons/' + code); const coupon = await tx.get(cref); if (!coupon.exists) throw new HttpsError('not-found', 'No such coupon.');
    if ((await tx.get(db.doc('platformBillingNotes/' + noteId))).exists) throw new HttpsError('already-exists', 'A coupon was already applied to this invoice.');
    const inv = await invoiceOwingAfterCredit(tx, schoolId, invoiceId, today);
    const plan = couponPlan({ ...coupon.data(), code }, inv, today); if (!plan.ok) throw new HttpsError('failed-precondition', plan.error);
    const check = noteCheck({ kind: 'credit', amount: plan.amount, date: today, invoiceOwing: inv.owing, closedMonths: closed }); if (!check.ok) throw new HttpsError('failed-precondition', check.error);
    const auditId = accessAudit(tx, uid, email, 'coupon-apply', schoolId, reason, { code, invoiceId, amount: plan.amount });
    tx.create(db.doc('platformBillingNotes/' + noteId), { schoolId, kind: 'credit', amount: plan.amount, date: today, invoiceId, couponCode: code, reason, byUid: uid, byEmail: email, auditId, createdAt: Timestamp.now() });
    tx.update(cref, { uses: (Number(coupon.data().uses) || 0) + 1 });
    return { ok: true, amount: plan.amount, noteId };
  });
});

// A quote only: nothing is written. The result can be issued as a credit note and a debit note if the owner agrees.
exports.adminPlanChangeQuote = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const d = request.data || {}; const schoolId = billSchoolId(d);
  const b = await db.doc('schools/' + schoolId + '/billing/main').get(); if (!b.exists) throw new HttpsError('not-found', 'This school has no billing record.');
  const oldMonthly = Number(b.get('monthlyPrice')) || 0; const newMonthly = Number(d.newMonthly); const changeOn = text(d.changeOn, 10) || billIstDay(Date.now());
  if (!Number.isFinite(newMonthly)) throw new HttpsError('invalid-argument', 'Give the new monthly price in whole rupees.');
  const q = prorate({ oldMonthly, newMonthly, changeOn }); if (!q.ok) throw new HttpsError('invalid-argument', q.error);
  return { schoolId, oldMonthly, newMonthly: Math.round(newMonthly), ...q };
});

exports.adminTaxGet = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => { await requirePlatformAdmin(request); return { tax: await taxConfig() }; });
exports.adminTaxSet = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const reason = billReason(d.reason); const c = cleanTax(d); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
  await db.runTransaction(async (tx) => { const auditId = accessAudit(tx, uid, email, 'tax-settings', '', reason, c.tax); tx.set(db.doc('platformConfig/tax'), { ...c.tax, auditId, changedBy: email, changedAt: Timestamp.now() }); });
  return { ok: true, tax: c.tax };
});

exports.adminPeriodList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const snap = await db.collection('platformPeriods').limit(120).get();
  return { items: snap.docs.map((x) => { const v = x.data(); return { month: x.id, closed: v.closed === true, snapshot: v.snapshot || null, closedAtMs: v.closedAt && v.closedAt.toMillis ? v.closedAt.toMillis() : 0, closedBy: v.closedBy || '' }; }).sort((a, b) => (a.month < b.month ? 1 : -1)) };
});

exports.adminPeriodSet = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const month = text(d.month, 7); const reason = billReason(d.reason); const ref = db.doc('platformPeriods/' + month);
  const existing = await ref.get(); const plan = periodPlan({ month, wantClosed: d.closed, existingClosed: existing.exists && existing.data().closed === true, nowMs: Date.now() });
  if (!plan.ok) throw new HttpsError('invalid-argument', plan.error); if (!plan.change) return { ok: true, unchanged: true };
  let snapshot = null;
  if (d.closed) { const data = await loadRevenueSchools(); const out = revAggregate({ schools: data.schools, institutions: data.institutions, nowMs: Date.now() }); snapshot = { collected: revMonthCollected(data.schools, month), receivableAtClose: out.receivable, mrrAtClose: out.mrr, incompleteSchools: data.incomplete }; }
  await db.runTransaction(async (tx) => {
    const auditId = accessAudit(tx, uid, email, d.closed ? 'period-close' : 'period-reopen', '', reason, { month, snapshot });
    if (d.closed) tx.set(ref, { closed: true, snapshot, closedAt: Timestamp.now(), closedBy: email, auditId });
    else tx.set(ref, { closed: false, reopenedAt: Timestamp.now(), reopenedBy: email, auditId, snapshot: existing.exists ? existing.data().snapshot || null : null });
  });
  return { ok: true, unchanged: false, snapshot };
});

// --- expense rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const expN = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const expDate = (t) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(t || '')); return !!m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === t; };
const EXP_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
// direct = what it costs to run the service for customers (hosting, domain, Firebase); everything else is an operating cost.
const EXP_CATEGORIES = [
  { key: 'hosting', label: 'Hosting', group: 'direct' }, { key: 'domain', label: 'Domain names', group: 'direct' }, { key: 'firebase', label: 'Firebase and cloud', group: 'direct' },
  { key: 'payroll', label: 'Employee salaries', group: 'operating' }, { key: 'contractor', label: 'Contractors', group: 'operating' }, { key: 'marketing', label: 'Marketing', group: 'operating' },
  { key: 'commission', label: 'Sales commissions', group: 'operating' }, { key: 'tools', label: 'Software and tools', group: 'operating' }, { key: 'legal', label: 'Legal and accounting', group: 'operating' }, { key: 'other', label: 'Other', group: 'operating' }];
const EXP_PRODUCTS = ['', 'schools', 'tuition', 'coaching'];
const expCategory = (key) => EXP_CATEGORIES.find((c) => c.key === key);
// d: { date, category, vendor, amount, note, product, schoolId, basis, ratePct }. Whole rupees. A commission with a rate must equal rate x basis, so the figure can be checked.
function cleanExpense(d, today, closedMonths) {
  d = d || {}; const date = String(d.date || '').trim(); const category = String(d.category || ''); const vendor = String(d.vendor || '').trim().slice(0, 80); const note = String(d.note || '').trim().slice(0, 200);
  const product = String(d.product || ''); const amount = d.amount;
  if (!expDate(date)) return { ok: false, error: 'The date must be YYYY-MM-DD.' };
  if (date > today) return { ok: false, error: 'An expense cannot be dated in the future. Use a recurring expense for later months.' };
  if (!expCategory(category)) return { ok: false, error: 'Choose a category.' };
  if (!vendor) return { ok: false, error: 'Say who was paid.' };
  if (!Number.isInteger(amount) || amount < 1 || amount > 100000000) return { ok: false, error: 'The amount is whole rupees from 1 to 100,000,000.' };
  if (!EXP_PRODUCTS.includes(product)) return { ok: false, error: 'Choose schools, tuition, coaching or leave the product blank.' };
  if ((closedMonths || []).includes(date.slice(0, 7))) return { ok: false, error: 'The period ' + date.slice(0, 7) + ' is closed. Reopen it first, or date the expense in an open period.' };
  const out = { date, month: date.slice(0, 7), category, vendor, amount, note, product, schoolId: '', basis: 0, ratePct: 0 };
  if (category === 'commission' && d.ratePct !== undefined && d.ratePct !== null && d.ratePct !== '') {
    const rate = Number(d.ratePct); const basis = d.basis;
    if (!Number.isFinite(rate) || rate <= 0 || rate > 100) return { ok: false, error: 'The commission rate is above 0 and at most 100 percent.' };
    if (!Number.isInteger(basis) || basis < 1) return { ok: false, error: 'Give the sales amount the commission is worked out on (whole rupees).' };
    if (amount !== Math.round(basis * rate / 100)) return { ok: false, error: 'The amount should be ' + Math.round(basis * rate / 100) + ' (' + rate + '% of ' + basis + ').' };
    out.basis = basis; out.ratePct = rate; out.schoolId = String(d.schoolId || '').trim().slice(0, 40);
  }
  return { ok: true, expense: out };
}
function cleanRecurring(d) {
  d = d || {}; const category = String(d.category || ''); const vendor = String(d.vendor || '').trim().slice(0, 80); const amount = d.amount; const day = d.dayOfMonth; const start = String(d.startMonth || ''); const end = String(d.endMonth || ''); const product = String(d.product || '');
  if (!expCategory(category)) return { ok: false, error: 'Choose a category.' };
  if (!vendor) return { ok: false, error: 'Say who is paid.' };
  if (!Number.isInteger(amount) || amount < 1 || amount > 100000000) return { ok: false, error: 'The amount is whole rupees from 1 to 100,000,000.' };
  if (!Number.isInteger(day) || day < 1 || day > 28) return { ok: false, error: 'The day of the month is 1 to 28.' };
  if (!EXP_MONTH.test(start)) return { ok: false, error: 'The first month must be YYYY-MM.' };
  if (end && (!EXP_MONTH.test(end) || end < start)) return { ok: false, error: 'The last month must be YYYY-MM and not before the first.' };
  if (!EXP_PRODUCTS.includes(product)) return { ok: false, error: 'Choose schools, tuition, coaching or leave the product blank.' };
  return { ok: true, recurring: { category, vendor, amount, dayOfMonth: day, startMonth: start, endMonth: end, product } };
}
// The date a recurring expense falls on in a month, or '' when it is not due yet (or not at all).
function recurringDue(rec, month, today) {
  if (!rec || rec.active !== true || !EXP_MONTH.test(month)) return '';
  if (month < rec.startMonth || (rec.endMonth && month > rec.endMonth)) return '';
  const date = month + '-' + String(rec.dayOfMonth).padStart(2, '0'); return date <= today ? date : '';
}
function expMonthsBetween(from, to, max) {
  if (!EXP_MONTH.test(from) || !EXP_MONTH.test(to) || from > to) return null; const out = []; let y = +from.slice(0, 4); let m = +from.slice(5, 7);
  while ((y + '-' + String(m).padStart(2, '0')) <= to) { out.push(y + '-' + String(m).padStart(2, '0')); m++; if (m === 13) { m = 1; y++; } if (out.length > max) return null; }
  return out;
}
const expPct = (part, whole) => (whole > 0 ? Math.round(part / whole * 1000) / 10 : null);
// Profit and loss on a cash basis: revenue is money received (after refunds) in the month; costs are the expenses dated in the month. Voided entries are left out.
// revenueByMonth: { 'YYYY-MM': rupees }; revenueByPlan: { plan: rupees } for the whole range; expenses: [{ month, category, amount, product, voided }].
function plAggregate({ months, expenses, revenueByMonth, revenueByPlan }) {
  const rows = months.map((month) => ({ month, revenue: expN((revenueByMonth || {})[month]), direct: 0, operating: 0 }));
  const idx = new Map(months.map((m, k) => [m, k])); const cat = new Map(EXP_CATEGORIES.map((c) => [c.key, 0]));
  const prod = { schools: 0, tuition: 0, coaching: 0 }; let shared = 0;
  for (const e of expenses || []) {
    if (e.voided === true || !idx.has(e.month)) continue; const c = expCategory(e.category); if (!c) continue; const amt = Math.max(0, expN(e.amount));
    cat.set(c.key, cat.get(c.key) + amt); rows[idx.get(e.month)][c.group] += amt;
    if (e.product && e.product in prod) prod[e.product] += amt; else shared += amt;
  }
  for (const r of rows) { r.gross = r.revenue - r.direct; r.net = r.gross - r.operating; }
  const t = rows.reduce((a, r) => ({ revenue: a.revenue + r.revenue, direct: a.direct + r.direct, operating: a.operating + r.operating }), { revenue: 0, direct: 0, operating: 0 });
  const gross = t.revenue - t.direct; const net = gross - t.operating;
  const schoolsRevenue = Object.values(revenueByPlan || {}).reduce((a, v) => a + expN(v), 0);
  const products = [['schools', 'Schools (paid plans)', schoolsRevenue], ['tuition', 'Tuition teachers (free plan)', 0], ['coaching', 'Coaching centres (free plan)', 0]].map(([key, label, revenue]) => ({ key, label, revenue, expenses: prod[key], profit: revenue - prod[key] }));
  return { months: rows, totals: { ...t, gross, net, grossMarginPct: expPct(gross, t.revenue), operatingMarginPct: expPct(net, t.revenue) },
    categories: EXP_CATEGORIES.map((c) => ({ key: c.key, label: c.label, group: c.group, amount: cat.get(c.key) })), products, sharedExpenses: shared,
    plans: Object.entries(revenueByPlan || {}).map(([plan, revenue]) => ({ plan, revenue })).sort((a, b) => b.revenue - a.revenue || a.plan.localeCompare(b.plan)),
    basis: 'Cash basis: revenue is money received in the month after refunds, costs are expenses dated in the month. Costs without a product are shared and not split between products.' };
}
// --- expense rules end ---

// Mark 2 batch B3 (SA-211 to SA-220): AZIZ's own business costs and profit. Expenses and recurring rules live in platform-only collections with no browser rules.
// An expense is never edited: a wrong one is voided with a reason and entered again, so the audit trail stays whole.
const expReason = (v) => { const r = text(v, 300); if (r.length < 10) throw new HttpsError('invalid-argument', 'Give a reason of at least 10 characters.'); return r; };
const expRow = (d) => { const x = d.data(); return { id: d.id, date: x.date, month: x.month, category: x.category, vendor: x.vendor, amount: x.amount, note: x.note || '', product: x.product || '', ratePct: x.ratePct || 0, basis: x.basis || 0, recurringId: x.recurringId || '', voided: x.voided === true, voidReason: x.voidReason || '', by: x.byEmail || '' }; };

exports.adminExpenseSave = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const reason = expReason(d.reason); const today = billIstDay(Date.now());
  const c = cleanExpense(d, today, await closedMonthsList()); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
  const id = newEventId('E');
  await db.runTransaction(async (tx) => {
    const auditId = accessAudit(tx, uid, email, 'expense-add', '', reason, { id, category: c.expense.category, amount: c.expense.amount, date: c.expense.date });
    tx.create(db.doc('platformExpenses/' + id), { ...c.expense, voided: false, byUid: uid, byEmail: email, auditId, createdAt: Timestamp.now() });
  });
  return { ok: true, id };
});

exports.adminExpenseVoid = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const id = text(d.id, 60); const reason = expReason(d.reason); if (!/^[A-Za-z0-9_-]{3,80}$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown expense.');
  const closed = await closedMonthsList(); const ref = db.doc('platformExpenses/' + id);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists) throw new HttpsError('not-found', 'Unknown expense.');
    if (snap.data().voided === true) return { ok: true, unchanged: true };
    if (closed.includes(snap.data().month)) throw new HttpsError('failed-precondition', 'The period ' + snap.data().month + ' is closed. Reopen it first.');
    const auditId = accessAudit(tx, uid, email, 'expense-void', '', reason, { id, amount: snap.data().amount });
    tx.update(ref, { voided: true, voidReason: reason, voidedBy: email, voidedAt: Timestamp.now(), voidAuditId: auditId });
    return { ok: true, unchanged: false };
  });
});

exports.adminExpenseList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const d = request.data || {}; const month = text(d.month, 7); const category = text(d.category, 20);
  if (month && !EXP_MONTH.test(month)) throw new HttpsError('invalid-argument', 'The month must be YYYY-MM.');
  if (category && !expCategory(category)) throw new HttpsError('invalid-argument', 'Unknown category.');
  const snap = month ? await db.collection('platformExpenses').where('month', '==', month).limit(500).get() : await db.collection('platformExpenses').orderBy('createdAt', 'desc').limit(200).get();
  const items = snap.docs.map(expRow).filter((x) => !category || x.category === category).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1));
  const live = items.filter((x) => !x.voided);
  return { items, total: live.reduce((t, x) => t + x.amount, 0), count: live.length, categories: EXP_CATEGORIES };
});

exports.adminRecurringSave = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const reason = expReason(d.reason); const existingId = text(d.id, 60);
  if (existingId && !/^[A-Za-z0-9_-]{3,80}$/.test(existingId)) throw new HttpsError('invalid-argument', 'Unknown recurring expense.');
  const c = cleanRecurring(d); if (!c.ok) throw new HttpsError('invalid-argument', c.error); const id = existingId || newEventId('R'); const ref = db.doc('platformRecurring/' + id);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref); if (existingId && !snap.exists) throw new HttpsError('not-found', 'Unknown recurring expense.');
    const auditId = accessAudit(tx, uid, email, existingId ? 'recurring-update' : 'recurring-add', '', reason, { id, ...c.recurring, active: d.active !== false });
    if (snap.exists) tx.update(ref, { ...c.recurring, active: d.active !== false, auditId, changedAt: Timestamp.now() });
    else tx.create(ref, { ...c.recurring, active: d.active !== false, byEmail: email, auditId, createdAt: Timestamp.now() });
  });
  return { ok: true, id };
});

exports.adminRecurringList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const snap = await db.collection('platformRecurring').limit(200).get();
  return { items: snap.docs.map((x) => ({ id: x.id, ...x.data(), createdAt: undefined, changedAt: undefined })).sort((a, b) => (a.category + a.vendor).localeCompare(b.category + b.vendor)) };
});

// Makes the entries that are due for one month. Each one has a fixed id (recurring id + month), so running it twice never doubles an expense.
async function recurringGenerate(month, today, closed, actor) {
  const recs = await db.collection('platformRecurring').where('active', '==', true).limit(500).get(); const out = { created: 0, existing: 0, skipped: 0 };
  for (const r of recs.docs) {
    const date = recurringDue({ ...r.data(), active: true }, month, today); if (!date) { out.skipped++; continue; }
    if (closed.includes(month)) { out.skipped++; continue; } const x = r.data();
    try { await db.doc('platformExpenses/RX_' + r.id + '_' + month).create({ date, month, category: x.category, vendor: x.vendor, amount: x.amount, note: 'Recurring', product: x.product || '', schoolId: '', basis: 0, ratePct: 0, recurringId: r.id, voided: false, byUid: 'system', byEmail: actor, createdAt: Timestamp.now() }); out.created++; }
    catch (error) { if (error && (error.code === 6 || error.code === 'already-exists')) out.existing++; else throw error; }
  }
  return out;
}
exports.adminRecurringRun = onCall({ memory: '256MiB', timeoutSeconds: 120 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const month = text(d.month, 7); const reason = expReason(d.reason); const today = billIstDay(Date.now());
  if (!EXP_MONTH.test(month) || month > today.slice(0, 7)) throw new HttpsError('invalid-argument', 'Choose this month or an earlier one (YYYY-MM).');
  const out = await recurringGenerate(month, today, await closedMonthsList(), email);
  await db.doc('platformAudit/' + newEventId('A')).set({ actor: uid, actorEmail: email, action: 'recurring-run', schoolId: '', tenantId: '', reason, detail: JSON.stringify({ month, ...out }).slice(0, 1500), at: Timestamp.now() });
  return { ok: true, ...out };
});
exports.expenseRecurringScheduled = onSchedule({ schedule: '10 4 * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 120 }, async () => {
  try { const today = billIstDay(Date.now()); const out = await recurringGenerate(today.slice(0, 7), today, await closedMonthsList(), 'system'); await db.doc('platformJobs/expenses-' + today).set({ at: Timestamp.now(), ...out }); }
  catch (error) { logger.error('Recurring expenses failed', error); }
});

exports.adminProfitLoss = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request);
  const d = request.data || {}; const now = billIstDay(Date.now()).slice(0, 7); const to = text(d.to, 7) || now; const from = text(d.from, 7) || (to.slice(0, 4) + '-01');
  const months = expMonthsBetween(from, to, 24); if (!months) throw new HttpsError('invalid-argument', 'Choose a range of 1 to 24 months, as YYYY-MM.');
  if (to > now) throw new HttpsError('invalid-argument', 'The range cannot end in the future.');
  const [data, snap] = await Promise.all([loadRevenueSchools(), db.collection('platformExpenses').where('month', '>=', from).where('month', '<=', to).limit(5001).get()]);
  const rev = plRevenue(data.schools, months);
  const out = plAggregate({ months, expenses: snap.docs.slice(0, 5000).map((x) => x.data()), revenueByMonth: rev.byMonth, revenueByPlan: rev.byPlan });
  return { ...out, from, to, truncated: data.truncated || snap.size > 5000, incompleteSchools: data.incomplete };
});

// --- plan rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const plnN = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const plnDate = (t) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(t || '')); return !!m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === t; };
const plnAddMonths = (date, n) => { const y = +date.slice(0, 4); const m = +date.slice(5, 7) - 1 + n; const first = new Date(Date.UTC(y + Math.floor(m / 12), ((m % 12) + 12) % 12, 1)); const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate(); return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(+date.slice(8, 10), last))).toISOString().slice(0, 10); };
// Works out what a plan change writes. billing: the school's current billing record (or null); plan: the plans/{id} record; usage: the school's usage record.
// A move to a cheaper plan before the contract end needs confirmEarly. Limits below current use are reported, not blocked.
function planChangePlan({ billing, plan, today, contractMonths, confirmEarly, usage }) {
  const b = billing || {}; const u = usage || {}; const months = contractMonths === undefined || contractMonths === null || contractMonths === '' ? 0 : contractMonths;
  if (!plan || plan.active !== true) return { ok: false, error: 'That plan is not available.' };
  for (const k of ['monthlyPrice', 'studentLimit', 'staffLimit', 'storageMb']) if (!Number.isFinite(Number(plan[k])) || Number(plan[k]) < 0) return { ok: false, error: 'The plan has an invalid ' + k + '.' };
  if (!Number.isInteger(months) || months < 0 || months > 36) return { ok: false, error: 'The contract length is 0 to 36 months.' };
  if (billing && b.plan === plan.id && b.status !== 'trial') return { ok: false, error: 'The school is already on this plan.' };
  const oldPrice = plnN(b.monthlyPrice); const newPrice = plnN(plan.monthlyPrice);
  const early = !!b.contractEndsOn && String(b.contractEndsOn) > today && newPrice < oldPrice;
  if (early && confirmEarly !== true) return { ok: false, contract: true, error: 'The contract runs until ' + b.contractEndsOn + '. Moving to a cheaper plan now needs your confirmation.' };
  const fields = { plan: plan.id, studentLimit: plnN(plan.studentLimit), staffLimit: plnN(plan.staffLimit), storageMb: plnN(plan.storageMb), monthlyPrice: newPrice };
  if (!billing || b.plan === 'trial' || !b.startedOn) fields.startedOn = today;
  if (billing && b.status === 'trial') fields.status = 'active';
  if (months > 0) fields.contractEndsOn = plnAddMonths(today, months);
  const over = [];
  if (plnN(plan.studentLimit) > 0 && plnN(u.students) > plnN(plan.studentLimit)) over.push('students');
  if (plnN(plan.staffLimit) > 0 && plnN(u.staff) > plnN(plan.staffLimit)) over.push('staff');
  if (plnN(plan.storageMb) > 0 && plnN(u.storageMb) > plnN(plan.storageMb)) over.push('storage');
  return { ok: true, fields, early, overLimit: over, oldMonthly: oldPrice, newMonthly: newPrice };
}
// Extends a trial. The new end is counted from the later of the current end and now, and may be at most 120 days from now.
function trialExtendPlan({ status, trialEndsMs, nowMs, days }) {
  if (status !== 'trial') return { ok: false, error: 'Only a school on trial can have its trial extended.' };
  if (!Number.isInteger(days) || days < 1 || days > 90) return { ok: false, error: 'Extend by 1 to 90 days.' };
  const base = Math.max(plnN(trialEndsMs), nowMs); const end = base + days * 86400000;
  if (end - nowMs > 120 * 86400000) return { ok: false, error: 'A trial cannot run more than 120 days from today.' };
  return { ok: true, newEndsMs: end };
}
// The six onboarding steps and how far a trial school has got.
function trialProgressOf({ school, ownerJoined, usage, trialEndsMs, nowMs }) {
  const s = school || {}; const u = usage || {};
  const steps = [['Owner joined', ownerJoined === true], ['Profile filled in', !!(s.contactEmail && s.phone && s.address)], ['Classes set up', plnN(u.classes) > 0], ['Staff added', plnN(u.staff) > 0], ['Students added', plnN(u.students) > 0], ['First payment recorded', plnN(u.payments) > 0]].map(([label, done]) => ({ label, done }));
  const done = steps.filter((x) => x.done).length; const days = plnN(trialEndsMs) > 0 ? Math.ceil((trialEndsMs - nowMs) / 86400000) : null;
  return { steps, done, total: steps.length, daysLeft: days, atRisk: days !== null && days <= 7 && done < 4 };
}
// Plan limits against use. level: ok, warn from 80 percent, over from 100 percent. A limit of 0 means no limit is set.
function limitRowOf({ billing, usage }) {
  const b = billing || {}; const u = usage || {}; const mk = (used, limit) => { const l = plnN(limit); const x = plnN(used); const pct = l > 0 ? Math.round(x / l * 100) : null; return { used: x, limit: l, pct, level: pct === null ? 'none' : pct >= 100 ? 'over' : pct >= 80 ? 'warn' : 'ok' }; };
  const students = mk(u.students, b.studentLimit); const staff = mk(u.staff, b.staffLimit); const storage = mk(u.storageMb, b.storageMb);
  const rank = { none: 0, ok: 1, warn: 2, over: 3 }; const worst = [students, staff, storage].reduce((a, x) => (rank[x.level] > rank[a] ? x.level : a), 'none');
  return { students, staff, storage, worst, worstPct: Math.max(students.pct || 0, staff.pct || 0, storage.pct || 0) };
}
const plnRoll = (id) => [...String(id)].reduce((t, ch) => (t * 31 + ch.charCodeAt(0)) % 100, 7);
// Which features a school may use: the same decision the Feature access screen makes, now made on the server. features: [{ key, state, rollout, plans, roles }]; overrides: { key: 'on' | 'off' }.
function entitlementsOf({ schoolId, plan, features, overrides }) {
  const off = []; const beta = []; const roles = {}; const ov = overrides || {};
  for (const f of features || []) {
    const o = ov[f.key]; let on;
    if (f.state === 'off') on = false; else if (o === 'off') on = false; else if (o === 'on') on = true; else if (f.state === 'beta') on = false;
    else if ((f.plans || []).length && !f.plans.includes(plan)) on = false; else if (plnN(f.rollout) < 100 && plnRoll(schoolId) >= plnN(f.rollout)) on = false; else on = true;
    if (!on) off.push(f.key); if (f.state === 'beta') beta.push(f.key); if ((f.roles || []).length) roles[f.key] = f.roles;
  }
  return { off, beta, roles };
}
// --- plan rules end ---

// Mark 2 batch B4 (SA-037 to SA-039, SA-122, SA-124): plan changes, trial length, trial progress, plan limits and entitlements, decided on the server.
const plnReason = (v) => { const r = text(v, 300); if (r.length < 10) throw new HttpsError('invalid-argument', 'Give a reason of at least 10 characters.'); return r; };
const plnSchoolId = (v) => { const id = text(v, 40); if (!NEW_SCHOOL_ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown school.'); return id; };
const plnMs = (t) => (t && t.toMillis ? t.toMillis() : 0);

// Saves the entitlements of the given schools from the feature catalogue, the plan and the per-school overrides.
async function entitlementsPublish(schoolIds) {
  const catalogue = (await db.collection('featureCatalogue').limit(500).get()).docs.map((d) => { const x = d.data(); return { key: d.id, state: x.state, rollout: x.rollout, plans: Array.isArray(x.plans) ? x.plans : [], roles: Array.isArray(x.roles) ? x.roles : [] }; });
  let done = 0; let next = 0;
  const worker = async () => {
    while (next < schoolIds.length) {
      const id = schoolIds[next++];
      const [bill, ovs] = await Promise.all([db.doc('schools/' + id + '/billing/main').get(), db.collection('schools/' + id + '/featureOverrides').limit(200).get()]);
      const overrides = {}; for (const d of ovs.docs) overrides[d.id] = d.data().mode;
      const e = entitlementsOf({ schoolId: id, plan: bill.exists ? String(bill.data().plan || '') : '', features: catalogue, overrides });
      await db.doc('schools/' + id + '/entitlements/main').set({ ...e, at: Timestamp.now() }); done++;
    }
  };
  await Promise.all(Array.from({ length: 10 }, worker));
  return done;
}

exports.adminSchoolPlanChange = onCall({ memory: '256MiB', timeoutSeconds: 120 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const schoolId = plnSchoolId(d.schoolId); const planId = text(d.plan, 30); const reason = plnReason(d.reason); const today = billIstDay(Date.now());
  const result = await db.runTransaction(async (tx) => {
    const [school, bill, usage, plan] = await Promise.all([tx.get(db.doc('schools/' + schoolId)), tx.get(db.doc('schools/' + schoolId + '/billing/main')), tx.get(db.doc('schools/' + schoolId + '/usage/main')), tx.get(db.doc('plans/' + planId))]);
    if (!school.exists) throw new HttpsError('not-found', 'Unknown school.'); if (!plan.exists) throw new HttpsError('not-found', 'Unknown plan.');
    const p = planChangePlan({ billing: bill.exists ? bill.data() : null, plan: { id: plan.id, ...plan.data() }, today, contractMonths: d.contractMonths, confirmEarly: d.confirmEarly === true, usage: usage.exists ? usage.data() : null });
    if (!p.ok) throw new HttpsError('failed-precondition', p.error);
    const prorated = bill.exists && bill.data().plan !== 'trial' && p.oldMonthly > 0 ? prorate({ oldMonthly: p.oldMonthly, newMonthly: p.newMonthly, changeOn: today }) : null;
    const auditId = accessAudit(tx, uid, email, 'change-plan', schoolId, reason, { before: bill.exists ? bill.data().plan || null : null, after: plan.id, early: p.early, overLimit: p.overLimit, net: prorated && prorated.ok ? prorated.net : null });
    if (bill.exists) tx.update(bill.ref, p.fields); else tx.set(bill.ref, { ...p.fields, status: 'active' });
    return { ok: true, plan: plan.id, fields: p.fields, early: p.early, overLimit: p.overLimit, proration: prorated && prorated.ok ? prorated : null, auditId };
  });
  let entitlementsUpdated = true; try { await entitlementsPublish([schoolId]); } catch (error) { entitlementsUpdated = false; logger.warn('Entitlements were not refreshed after a plan change', error); }
  return { ...result, entitlementsUpdated };
});

exports.adminTrialExtend = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const schoolId = plnSchoolId(d.schoolId); const reason = plnReason(d.reason); const ref = db.doc('schools/' + schoolId + '/billing/main');
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists) throw new HttpsError('not-found', 'The school has no billing record.');
    const x = snap.data(); const p = trialExtendPlan({ status: x.status, trialEndsMs: plnMs(x.trialEnds), nowMs: Date.now(), days: d.days });
    if (!p.ok) throw new HttpsError('failed-precondition', p.error);
    const auditId = accessAudit(tx, uid, email, 'trial-extend', schoolId, reason, { days: d.days, before: plnMs(x.trialEnds), after: p.newEndsMs });
    tx.update(ref, { trialEnds: Timestamp.fromMillis(p.newEndsMs) });
    return { ok: true, trialEndsMs: p.newEndsMs, auditId };
  });
});

exports.adminTrialOverview = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now();
  const snap = await db.collection('schools').select('name', 'archived', 'contactEmail', 'phone', 'address').limit(3001).get(); const all = snap.docs.slice(0, 3000).filter((s) => s.get('archived') !== true);
  const bills = []; for (let i = 0; i < all.length; i += 300) bills.push(...(await db.getAll(...all.slice(i, i + 300).map((s) => db.doc('schools/' + s.id + '/billing/main')))));
  const trials = []; let converted = 0; let lost = 0;
  all.forEach((s, k) => { const b = bills[k]; if (!b.exists) return; const x = b.data(); if (x.status === 'trial') trials.push({ s, x }); else if (x.plan !== 'trial' && ['active', 'suspended'].includes(x.status)) converted++; else if (x.plan === 'trial' && x.status === 'cancelled') lost++; });
  const shown = trials.slice(0, 300); const items = [];
  let next = 0;
  const worker = async () => {
    while (next < shown.length) {
      const { s, x } = shown[next++]; const [usage, owners] = await Promise.all([db.doc('schools/' + s.id + '/usage/main').get(), db.collection('schools/' + s.id + '/members').where('role', '==', 'owner').where('active', '==', true).limit(1).get()]);
      const p = trialProgressOf({ school: { contactEmail: s.get('contactEmail'), phone: s.get('phone'), address: s.get('address') }, ownerJoined: owners.size > 0, usage: usage.exists ? usage.data() : {}, trialEndsMs: plnMs(x.trialEnds), nowMs });
      items.push({ id: s.id, name: String(s.get('name') || ''), plan: x.plan || '', ...p });
    }
  };
  await Promise.all(Array.from({ length: 10 }, worker));
  items.sort((a, b) => (a.daysLeft === null ? 9999 : a.daysLeft) - (b.daysLeft === null ? 9999 : b.daysLeft) || a.name.localeCompare(b.name));
  const total = converted + trials.length + lost;
  return { items, trialCount: trials.length, converted, lost, conversionPct: total ? Math.round(converted / total * 100) : 0, atRisk: items.filter((x) => x.atRisk).length, truncated: trials.length > 300 || snap.size > 3000, now: nowMs };
});

exports.adminLimitsReport = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request);
  const snap = await db.collection('schools').select('name', 'archived').limit(3001).get(); const all = snap.docs.slice(0, 3000).filter((s) => s.get('archived') !== true);
  const rows = [];
  for (let i = 0; i < all.length; i += 150) {
    const part = all.slice(i, i + 150); const docs = await db.getAll(...part.flatMap((s) => [db.doc('schools/' + s.id + '/billing/main'), db.doc('schools/' + s.id + '/usage/main')]));
    part.forEach((s, k) => { const b = docs[k * 2]; if (!b.exists) return; const u = docs[k * 2 + 1]; rows.push({ id: s.id, name: String(s.get('name') || ''), plan: b.data().plan || '', ...limitRowOf({ billing: b.data(), usage: u.exists ? u.data() : {} }) }); });
  }
  rows.sort((a, b) => b.worstPct - a.worstPct || a.name.localeCompare(b.name));
  const count = (lvl) => rows.filter((r) => r.worst === lvl).length;
  return { items: rows.slice(0, 200), over: count('over'), warn: count('warn'), total: rows.length, truncated: snap.size > 3000,
    note: 'Student and staff limits are enforced by the database rules. The storage limit is enforced for records saved in the database; file uploads to Cloud Storage are checked for size and type only, so storage use here is a report, not a hard stop.' };
});

exports.adminEntitlementsPublish = onCall({ memory: '512MiB', timeoutSeconds: 300 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const reason = plnReason(d.reason); let ids;
  if (d.schoolId) { const id = plnSchoolId(d.schoolId); if (!(await db.doc('schools/' + id).get()).exists) throw new HttpsError('not-found', 'Unknown school.'); ids = [id]; }
  else { const snap = await db.collection('schools').select('archived').limit(3001).get(); ids = snap.docs.slice(0, 3000).filter((s) => s.get('archived') !== true).map((s) => s.id); }
  const count = await entitlementsPublish(ids);
  await db.doc('platformAudit/' + newEventId('A')).set({ actor: uid, actorEmail: email, action: 'entitlements-publish', schoolId: d.schoolId ? ids[0] : '', tenantId: '', reason, detail: JSON.stringify({ schools: count }).slice(0, 500), at: Timestamp.now() });
  return { ok: true, schools: count };
});

exports.adminPlanList = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  await requirePlatformAdmin(request);
  const snap = await db.collection('plans').limit(200).get();
  return { items: snap.docs.map((d) => { const x = d.data(); return { id: d.id, name: String(x.name || d.id), active: x.active === true, monthlyPrice: plnN(x.monthlyPrice), studentLimit: plnN(x.studentLimit), staffLimit: plnN(x.staffLimit), storageMb: plnN(x.storageMb) }; }).sort((a, b) => a.monthlyPrice - b.monthlyPrice || a.id.localeCompare(b.id)) };
});

// --- insight rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const insN = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const insPct = (part, whole) => (insN(whole) > 0 ? Math.round(insN(part) / insN(whole) * 100) : null);
const insLevel = (pct) => (pct === null ? 'none' : pct >= 100 ? 'full' : pct >= 85 ? 'near' : 'ok');
// Seats used in each batch. A batch with capacity 0 has no seat limit.
function batchSeatRows(batches, studentsByBatch) {
  return (batches || []).map((b) => { const used = insN((studentsByBatch || {})[b.id]); const capacity = insN(b.capacity); const pct = insPct(used, capacity); return { id: b.id, name: String(b.name || ''), className: String(b.className || ''), subject: String(b.subject || ''), students: used, capacity, pct, level: insLevel(pct) }; })
    .sort((a, b) => (b.pct === null ? -1 : b.pct) - (a.pct === null ? -1 : a.pct) || a.name.localeCompare(b.name));
}
// Where an account is in setup: 0 registered, 1 first batch, 2 first student, 3 first attendance, 4 first fee payment. Each step needs the one before it.
function funnelStage({ batches, students, attendance, payments }) {
  let s = 0; if (insN(batches) > 0) { s = 1; if (insN(students) > 0) { s = 2; if (insN(attendance) > 0) { s = 3; if (insN(payments) > 0) s = 4; } } } return s;
}
const FUNNEL_LABELS = ['Registered', 'Created a batch', 'Added a student', 'Marked attendance', 'Recorded a fee payment'];
// How long since the owner last used the account: ok within 30 days, then 30-59, 60-89 and 90 or more days. never = no sign-in recorded.
function retentionBand(lastSeenMs, nowMs) {
  if (!insN(lastSeenMs)) return 'never'; const d = Math.floor((nowMs - lastSeenMs) / 86400000); return d < 30 ? 'active' : d < 60 ? 'quiet30' : d < 90 ? 'quiet60' : 'quiet90';
}
// One account's row. c holds the counts read from its own records over the last 30 days.
function accountInsight({ row, c, nowMs }) {
  const u = row.usage || {}; const l = row.limits || {}; const studentsPct = insPct(u.activeStudents, l.activeStudents);
  const stage = funnelStage({ batches: c.batches, students: c.students, attendance: c.attendance30, payments: c.paymentsPosted30 + c.paymentsPending30 });
  return { tenantId: row.tenantId, type: row.type, name: row.name, status: row.status, planId: row.planId, ownerEmail: row.ownerEmail, conversion: row.conversion,
    students: insN(c.students), studentLimit: insN(l.activeStudents), studentsPct, studentsLevel: insLevel(studentsPct), batches: insN(c.batches), batchLimit: insN(l.batches), teachers: insN(c.teachers), teacherLimit: insN(l.extraTeachers),
    attendance30: insN(c.attendance30), lastAttendance: c.lastAttendance || '', paymentsPosted30: insN(c.paymentsPosted30), paymentsPending30: insN(c.paymentsPending30), collected30Paise: insN(c.collected30Paise),
    exams30: insN(c.exams30), examsMarked30: insN(c.examsMarked30), stage, retention: retentionBand(row.lastSeenMs, nowMs), createdMs: insN(row.createdMs), lastSeenMs: insN(row.lastSeenMs),
    usesAttendance: insN(c.attendance30) > 0, usesFees: insN(c.paymentsPosted30) + insN(c.paymentsPending30) > 0, usesExams: insN(c.exams30) > 0 };
}
// Totals across one type of account. Percentages are of accounts that are not suspended.
function insightRollup(items) {
  const live = items.filter((x) => x.status === 'active'); const n = live.length; const sum = (f) => live.reduce((t, x) => t + f(x), 0);
  const funnel = FUNNEL_LABELS.map((label, i) => ({ label, accounts: live.filter((x) => x.stage >= i).length }));
  const bands = { active: 0, quiet30: 0, quiet60: 0, quiet90: 0, never: 0 }; for (const x of live) bands[x.retention]++;
  return { accounts: items.length, live: n, suspended: items.length - n, students: sum((x) => x.students), teachers: sum((x) => x.teachers), batches: sum((x) => x.batches), collected30Paise: sum((x) => x.collected30Paise),
    attendancePct: insPct(live.filter((x) => x.usesAttendance).length, n), feesPct: insPct(live.filter((x) => x.usesFees).length, n), examsPct: insPct(live.filter((x) => x.usesExams).length, n),
    nearStudentLimit: live.filter((x) => x.studentsLevel === 'near' || x.studentsLevel === 'full').length, pendingReceipts: sum((x) => x.paymentsPending30), funnel, retention: bands,
    interested: items.filter((x) => x.conversion === 'interested').length, converted: items.filter((x) => x.conversion === 'converted').length };
}
// Attendance rate for one batch from its marks: present and late count as attended.
function attendanceRate(marks) { let total = 0; let ok = 0; for (const m of marks || []) { total++; if (m.status === 'present' || m.status === 'late') ok++; } return { marks: total, pct: insPct(ok, total) }; }
// --- insight rules end ---

// Mark 2 batch B5 (SA-171 to SA-185): what is happening inside tuition and coaching accounts, read from their own records. Read-only: nothing here changes an account.
async function insightCounts(tenantId, from, today) {
  const col = (p) => db.collection('institutions/' + tenantId + '/' + p);
  const [students, batches, teachers, att, lastAtt, pays, exams] = await Promise.all([
    col('students').where('status', '==', 'active').count().get(), col('batches').where('status', '==', 'active').count().get(), col('teachers').where('status', '==', 'active').count().get(),
    col('attendance').where('date', '>=', from).count().get(), col('attendance').orderBy('date', 'desc').limit(1).get(),
    col('payments').where('paidOn', '>=', from).select('status', 'amountPaise').limit(2000).get(), col('exams').where('date', '>=', from).select('marksEntered').limit(500).get()]);
  let posted = 0; let pending = 0; let paise = 0; for (const p of pays.docs) { const x = p.data(); if (x.status === 'posted') { posted++; paise += insN(x.amountPaise); } else if (x.status === 'pending') pending++; }
  return { students: students.data().count, batches: batches.data().count, teachers: teachers.data().count, attendance30: att.data().count, lastAttendance: lastAtt.empty ? '' : String(lastAtt.docs[0].get('date') || ''), paymentsPosted30: posted, paymentsPending30: pending, collected30Paise: paise,
    exams30: exams.size, examsMarked30: exams.docs.filter((e) => e.get('marksEntered') === true).length };
}
exports.adminInstitutionInsights = onCall({ memory: '512MiB', timeoutSeconds: 300 }, async (request) => {
  await requirePlatformAdmin(request); const type = text((request.data || {}).type, 10); if (!['tuition', 'coaching'].includes(type)) throw new HttpsError('invalid-argument', 'Choose tuition or coaching.');
  const nowMs = Date.now(); const today = billIstDay(nowMs); const from = new Date(nowMs + 330 * 60000 - 30 * 86400000).toISOString().slice(0, 10);
  const snap = await db.collection('institutions').where('type', '==', type).limit(301).get(); const docs = snap.docs.slice(0, 300); const items = []; let failed = 0; let next = 0;
  const worker = async () => {
    while (next < docs.length) {
      const d = docs[next++]; const row = instRow(d.id, d.data());
      try { items.push(accountInsight({ row, c: await insightCounts(d.id, from, today), nowMs })); } catch (error) { failed++; logger.warn('Could not read the records of one account', error); }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  items.sort((a, b) => a.name.localeCompare(b.name) || a.tenantId.localeCompare(b.tenantId));
  return { type, items, rollup: insightRollup(items), funnelLabels: FUNNEL_LABELS, from, today, truncated: snap.size > 300, failedAccounts: failed, now: nowMs };
});

exports.adminInstitutionBatchReport = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const { tenantId, inst } = await adminTenant(request.data);
  if (!['tuition', 'coaching'].includes(inst.type)) throw new HttpsError('failed-precondition', 'This is not a tuition or coaching account.');
  const nowMs = Date.now(); const from = new Date(nowMs + 330 * 60000 - 30 * 86400000).toISOString().slice(0, 10); const col = (p) => db.collection('institutions/' + tenantId + '/' + p);
  const [bSnap, sSnap, aSnap, eSnap] = await Promise.all([col('batches').where('status', '==', 'active').limit(200).get(), col('students').where('status', '==', 'active').select('batchId').limit(5001).get(),
    col('attendance').where('date', '>=', from).select('batchId', 'status').limit(20001).get(), col('exams').where('date', '>=', from).select('batchId', 'marksEntered').limit(500).get()]);
  const byBatch = {}; for (const s of sSnap.docs.slice(0, 5000)) { const k = s.get('batchId'); if (k) byBatch[k] = (byBatch[k] || 0) + 1; }
  const marks = {}; for (const a of aSnap.docs.slice(0, 20000)) { const k = a.get('batchId'); (marks[k] = marks[k] || []).push({ status: a.get('status') }); }
  const exams = {}; for (const e of eSnap.docs) { const k = e.get('batchId'); exams[k] = exams[k] || { held: 0, marked: 0 }; exams[k].held++; if (e.get('marksEntered') === true) exams[k].marked++; }
  const rows = batchSeatRows(bSnap.docs.map((d) => ({ id: d.id, ...d.data() })), byBatch).map((r) => ({ ...r, attendance: attendanceRate(marks[r.id]), exams: exams[r.id] || { held: 0, marked: 0 } }));
  const subjects = {}; for (const r of rows) for (const s of String(r.subject).split(',').map((x) => x.trim()).filter(Boolean)) { subjects[s] = subjects[s] || { batches: 0, students: 0 }; subjects[s].batches++; subjects[s].students += r.students; }
  const p = inst.profile || {}; const row = instRow(tenantId, inst);
  return { tenantId, type: inst.type, name: row.name, status: row.status, ownerEmail: row.ownerEmail, city: row.city, planId: row.planId, createdMs: row.createdMs, lastSeenMs: row.lastSeenMs, limits: row.limits, usage: row.usage, classes: Object.keys(p.classFees || {}).length,
    batches: rows, subjects: Object.entries(subjects).map(([subject, v]) => ({ subject, ...v })).sort((a, b) => b.students - a.students || a.subject.localeCompare(b.subject)), truncated: sSnap.size > 5000 || aSnap.size > 20000, from, now: nowMs };
});

// --- schedule rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const schN = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const schDate = (t) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(t || '')); return !!m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === t; };
const schAddDays = (text, days) => new Date(Date.parse(text) + days * 86400000).toISOString().slice(0, 10);
// The same month step the nightly job uses: the same day next month, or the last day when that month is shorter.
const schAddMonths = (text, n) => { const [y, m, d] = text.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(d, last)); return t.toISOString().slice(0, 10); };
const schAddMonth = (text) => schAddMonths(text, 1);
const schCycle = (v) => ([3, 12].includes(Number(v)) ? Number(v) : 1);
// The next renewals and the day each invoice is made (7 days ahead), as the nightly job will do them.
function scheduleDates(renewsOn, count, cycleMonths) { const out = []; if (!schDate(renewsOn)) return out; const c = schCycle(cycleMonths); for (let i = 0; i < count; i++) { const d = schAddMonths(renewsOn, i * c); out.push({ renewsOn: d, invoiceOn: schAddDays(d, -7), period: d.slice(0, 7) }); } return out; }
// Where a school stands in the automatic billing cycle. autoInvoice: { exists, status } for INV-AUTO-<renewal month>; unpaid: [{ dueOn, status }].
function scheduleState({ billing, autoInvoice, unpaid, day }) {
  if (!billing) return { state: 'none', why: 'No billing record.' }; const b = billing;
  if (b.autoBilling !== true) return { state: 'off', why: 'Automatic billing is switched off.' };
  if (b.status !== 'active') return { state: 'inactive', why: 'The school is ' + (b.status || 'without a status') + ', so no invoice is made.' };
  if (!schDate(b.renewsOn)) return { state: 'misconfigured', why: 'No valid renewal date is set.' };
  if (!(schN(b.monthlyPrice) > 0)) return { state: 'misconfigured', why: 'The monthly price is 0, so no invoice is made.' };
  if ((unpaid || []).some((x) => String(x.dueOn || '') < day)) return { state: 'overdue', why: 'An invoice is past its due date.' };
  const ai = autoInvoice || {};
  if (ai.exists && ai.status === 'paid' && b.renewsOn <= day) return { state: 'will-renew', why: 'The renewal is paid; the next night moves the date on.' };
  if (ai.exists && ai.status !== 'paid') return { state: 'waiting-payment', why: 'The renewal invoice is made and unpaid.' };
  if (b.renewsOn <= schAddDays(day, 7)) return { state: 'invoice-due', why: 'The invoice is made tonight.' };
  return { state: 'scheduled', why: 'Next invoice on ' + schAddDays(b.renewsOn, -7) + '.' };
}
const SCH_RANK = { misconfigured: 0, overdue: 1, inactive: 2, 'waiting-payment': 3, 'invoice-due': 4, 'will-renew': 5, scheduled: 6, off: 7, none: 8 };
// What the Super Admin may set: switch on or off, the renewal date (today up to 400 days ahead) and the grace days (0 to 60).
function cleanSchedule(d, billing, today) {
  d = d || {}; const b = billing || {}; const out = {};
  if (typeof d.autoBilling !== 'boolean') return { ok: false, error: 'Say whether automatic billing is on or off.' }; out.autoBilling = d.autoBilling;
  const renews = d.renewsOn === undefined || d.renewsOn === '' ? b.renewsOn : d.renewsOn;
  if (d.renewsOn !== undefined && d.renewsOn !== '') { if (!schDate(d.renewsOn)) return { ok: false, error: 'The renewal date must be YYYY-MM-DD.' }; if (d.renewsOn < today || d.renewsOn > schAddDays(today, 400)) return { ok: false, error: 'The renewal date must be from today to 400 days ahead.' }; out.renewsOn = d.renewsOn; }
  if (d.cycleMonths !== undefined && d.cycleMonths !== '') { if (![1, 3, 12].includes(d.cycleMonths)) return { ok: false, error: 'The billing cycle is 1, 3 or 12 months.' }; out.cycleMonths = d.cycleMonths; }
  if (d.graceDays !== undefined && d.graceDays !== '') { if (!Number.isInteger(d.graceDays) || d.graceDays < 0 || d.graceDays > 60) return { ok: false, error: 'Grace days are 0 to 60.' }; out.graceDays = d.graceDays; }
  if (d.autoBilling) { if (b.status !== 'active') return { ok: false, error: 'Only an active school can be billed automatically.' }; if (!(schN(b.monthlyPrice) > 0)) return { ok: false, error: 'Set a monthly price above 0 first.' }; if (!schDate(renews)) return { ok: false, error: 'Give the renewal date.' }; }
  return { ok: true, fields: out };
}
// --- schedule rules end ---

// --- bank rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const bnkDate = (t) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(t || '')); return !!m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === t; };
const bnkHash = (s) => { let h = 5381; for (const ch of String(s)) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return h.toString(36).padStart(7, '0'); };
const bnkWords = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w.length >= 3);
// One pasted bank statement row. Only credits (money in) are kept. amount is rupees with up to 2 decimals, stored as paise.
function cleanBankRow(r, today) {
  r = r || {}; const date = String(r.date || '').trim(); const raw = String(r.amount === undefined || r.amount === null ? '' : r.amount).replace(/[,\s₹]/g, ''); const description = String(r.description || '').trim().slice(0, 200); const reference = String(r.reference || '').trim().slice(0, 60);
  if (!bnkDate(date)) return { ok: false, error: 'The date must be YYYY-MM-DD.' }; if (date > today) return { ok: false, error: 'The date is in the future.' };
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(raw)) return { ok: false, error: 'The amount must be a positive number of rupees.' }; const amountPaise = Math.round(Number(raw) * 100); if (amountPaise < 1) return { ok: false, error: 'The amount must be above 0.' };
  if (!description && !reference) return { ok: false, error: 'Give a description or a reference.' };
  return { ok: true, row: { date, amountPaise, description, reference } };
}
// The id of a line. Identical rows in one import get 1, 2, 3 so none is lost, and importing the same file again produces the same ids, so nothing is doubled.
function bankLineIds(rows) { const seen = new Map(); return rows.map((r) => { const base = r.date.replace(/-/g, '') + '_' + r.amountPaise + '_' + bnkHash(r.reference + '|' + r.description); const n = (seen.get(base) || 0) + 1; seen.set(base, n); return 'BL_' + base + '_' + n; }); }
// Suggests invoices for a line. invoices: [{ schoolId, schoolName, invoiceId, period, owing }] (whole rupees owing). Exact amount is the main signal; the school's name or id and the invoice id or period in the text add to it.
function suggestMatches(line, invoices) {
  const text = bnkWords(line.description + ' ' + line.reference); const raw = (line.description + ' ' + line.reference).toLowerCase(); const out = [];
  for (const inv of invoices || []) {
    let score = 0; const reasons = [];
    if (line.amountPaise === inv.owing * 100) { score += 60; reasons.push('amount equals what is owing'); }
    else if (line.amountPaise < inv.owing * 100 && line.amountPaise % 100 === 0) { score += 10; reasons.push('part payment of what is owing'); }
    const nameWords = bnkWords(inv.schoolName); const hit = nameWords.filter((w) => text.includes(w)).length;
    if (nameWords.length && hit === nameWords.length) { score += 30; reasons.push('school name found'); } else if (hit > 0) { score += 15; reasons.push('part of the school name found'); }
    if (raw.includes(String(inv.schoolId).toLowerCase())) { score += 30; reasons.push('school id found'); }
    if (inv.invoiceId && raw.includes(String(inv.invoiceId).toLowerCase())) { score += 10; reasons.push('invoice number found'); }
    if (score >= 40) out.push({ schoolId: inv.schoolId, schoolName: inv.schoolName, invoiceId: inv.invoiceId, period: inv.period, owing: inv.owing, score, reasons });
  }
  return out.sort((a, b) => b.score - a.score || a.schoolName.localeCompare(b.schoolName) || a.invoiceId.localeCompare(b.invoiceId)).slice(0, 5);
}
// Can this line be matched to the invoice? The matched lines for the invoice plus this one may not exceed what is owing (in paise).
function matchCheck({ line, owing, alreadyMatchedPaise }) {
  if (!line || line.status !== 'open') return { ok: false, error: 'This line is already ' + ((line && line.status) || 'missing') + '.' };
  if (!(owing > 0)) return { ok: false, error: 'This invoice has nothing owing.' };
  if (alreadyMatchedPaise + line.amountPaise > owing * 100) return { ok: false, error: 'Together with the lines already matched, this is more than the ' + owing + ' rupees owing.' };
  return { ok: true };
}
// --- bank rules end ---

// Mark 2 batch B6 (SA-221, SA-227): the automatic billing schedule made visible and controllable, and bank statement reconciliation. Reconciliation only records matches: it never marks an invoice paid.
const schReason = (v) => { const r = text(v, 300); if (r.length < 10) throw new HttpsError('invalid-argument', 'Give a reason of at least 10 characters.'); return r; };

exports.adminBillingScheduleOverview = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const day = billIstDay(Date.now());
  const snap = await db.collection('schools').select('name', 'archived').limit(3001).get(); const all = snap.docs.slice(0, 3000).filter((s) => s.get('archived') !== true);
  const bills = []; for (let i = 0; i < all.length; i += 300) bills.push(...(await db.getAll(...all.slice(i, i + 300).map((s) => db.doc('schools/' + s.id + '/billing/main')))));
  const priced = all.map((s, k) => ({ s, b: bills[k] })).filter((x) => x.b.exists); const items = []; let next = 0;
  const worker = async () => {
    while (next < priced.length) {
      const { s, b } = priced[next++]; const x = b.data(); let autoInvoice = { exists: false }; let unpaid = [];
      if (x.autoBilling === true && schDate(x.renewsOn)) {
        const [ai, up] = await Promise.all([db.doc('schools/' + s.id + '/invoices/INV-AUTO-' + x.renewsOn.slice(0, 7)).get(), db.collection('schools/' + s.id + '/invoices').where('status', 'in', ['due', 'overdue']).select('dueOn', 'status').get()]);
        autoInvoice = { exists: ai.exists, status: ai.exists ? ai.data().status : '' }; unpaid = up.docs.map((d) => d.data());
      }
      const st = scheduleState({ billing: x, autoInvoice, unpaid, day });
      items.push({ id: s.id, name: String(s.get('name') || ''), plan: x.plan || '', status: x.status || '', autoBilling: x.autoBilling === true, renewsOn: x.renewsOn || '', monthlyPrice: schN(x.monthlyPrice), graceDays: schN(x.graceDays), state: st.state, why: st.why, cycleMonths: schCycle(x.cycleMonths), next: x.autoBilling === true ? scheduleDates(x.renewsOn, 3, x.cycleMonths) : [] });
    }
  };
  await Promise.all(Array.from({ length: 10 }, worker));
  items.sort((a, b) => SCH_RANK[a.state] - SCH_RANK[b.state] || a.name.localeCompare(b.name));
  const jobs = await db.getAll(db.doc('platformJobs/billing-' + day), db.doc('platformJobs/billing-' + schAddDays(day, -1))); const j = jobs.find((x) => x.exists);
  const counts = {}; for (const it of items) counts[it.state] = (counts[it.state] || 0) + 1;
  return { items, counts, lastRun: j ? { day: j.id.replace('billing-', ''), invoices: schN(j.data().invoices), overdue: schN(j.data().overdue), renewed: schN(j.data().renewed), suspended: schN(j.data().suspended), failed: (j.data().failed || []).length } : null, today: day, truncated: snap.size > 3000 };
});

exports.adminBillingScheduleSet = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const schoolId = text(d.schoolId, 40); if (!NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.'); const reason = schReason(d.reason); const ref = db.doc('schools/' + schoolId + '/billing/main'); const today = billIstDay(Date.now());
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists) throw new HttpsError('not-found', 'The school has no billing record.');
    const c = cleanSchedule(d, snap.data(), today); if (!c.ok) throw new HttpsError('failed-precondition', c.error);
    const auditId = accessAudit(tx, uid, email, 'billing-schedule', schoolId, reason, { before: { autoBilling: snap.data().autoBilling === true, renewsOn: snap.data().renewsOn || '', graceDays: snap.data().graceDays || 0, cycleMonths: schCycle(snap.data().cycleMonths) }, after: c.fields });
    tx.update(ref, c.fields); return { ok: true, fields: c.fields, auditId, next: c.fields.autoBilling ? scheduleDates(c.fields.renewsOn || snap.data().renewsOn, 3, c.fields.cycleMonths || snap.data().cycleMonths) : [] };
  });
});

// Every invoice with money owing, across live schools, for matching. Whole rupees owing = amount less what has been received.
async function loadOwingInvoices() {
  const snap = await db.collection('schools').select('name', 'archived').limit(3001).get(); const all = snap.docs.slice(0, 3000).filter((s) => s.get('archived') !== true); const out = []; let next = 0;
  const worker = async () => {
    while (next < all.length) {
      const s = all[next++];
      try { const inv = await db.collection('schools/' + s.id + '/invoices').where('status', 'in', ['due', 'overdue']).select('amount', 'amountPaid', 'status', 'period').get();
        for (const i of inv.docs) { const x = i.data(); const owing = Math.max(0, schN(x.amount) - schN(x.amountPaid)); if (owing > 0) out.push({ schoolId: s.id, schoolName: String(s.get('name') || ''), invoiceId: i.id, period: String(x.period || ''), owing }); } }
      catch (error) { logger.warn('Could not read the invoices of one school for reconciliation', error); }
    }
  };
  await Promise.all(Array.from({ length: 10 }, worker)); return out;
}
const bnkRow = (d) => { const x = d.data(); return { id: d.id, date: x.date, amountPaise: x.amountPaise, description: x.description || '', reference: x.reference || '', status: x.status, schoolId: x.schoolId || '', invoiceId: x.invoiceId || '', note: x.note || '' }; };

exports.adminBankImport = onCall({ memory: '256MiB', timeoutSeconds: 120 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const reason = schReason(d.reason); const today = billIstDay(Date.now());
  if (!Array.isArray(d.rows) || !d.rows.length || d.rows.length > 500) throw new HttpsError('invalid-argument', 'Send 1 to 500 rows.');
  const clean = []; const rejected = []; d.rows.forEach((r, i) => { const c = cleanBankRow(r, today); if (c.ok) clean.push(c.row); else rejected.push({ row: i + 1, error: c.error }); });
  const ids = bankLineIds(clean); let created = 0; let duplicates = 0;
  for (let i = 0; i < clean.length; i++) {
    try { await db.doc('platformBankLines/' + ids[i]).create({ ...clean[i], status: 'open', schoolId: '', invoiceId: '', byEmail: email, createdAt: Timestamp.now() }); created++; }
    catch (error) { if (error && (error.code === 6 || error.code === 'already-exists')) duplicates++; else throw error; }
  }
  await db.doc('platformAudit/' + newEventId('A')).set({ actor: uid, actorEmail: email, action: 'bank-import', schoolId: '', tenantId: '', reason, detail: JSON.stringify({ created, duplicates, rejected: rejected.length }), at: Timestamp.now() });
  return { ok: true, created, duplicates, rejected: rejected.slice(0, 50), rejectedCount: rejected.length };
});

exports.adminBankList = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const status = text((request.data || {}).status, 10) || 'open'; if (!['open', 'matched', 'ignored'].includes(status)) throw new HttpsError('invalid-argument', 'Unknown status.');
  const snap = await db.collection('platformBankLines').where('status', '==', status).limit(301).get(); const lines = snap.docs.slice(0, 300).map(bnkRow).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? -1 : 1));
  let items = lines;
  if (status === 'open' && lines.length) { const owing = await loadOwingInvoices(); items = lines.map((l) => ({ ...l, suggestions: suggestMatches(l, owing) })); }
  if (status === 'matched' && lines.length) {
    const refs = lines.map((l) => db.doc('schools/' + l.schoolId + '/invoices/' + l.invoiceId)); const docs = await db.getAll(...refs);
    items = lines.map((l, i) => { const x = docs[i].exists ? docs[i].data() : null; const left = x ? Math.max(0, schN(x.amount) - schN(x.amountPaid)) : 0; return { ...l, invoiceOwing: left, paymentRecorded: !!x && (x.status === 'paid' || left * 100 < l.amountPaise || left === 0) }; });
  }
  const sum = async (st) => { const s = await db.collection('platformBankLines').where('status', '==', st).limit(2000).get(); return { count: s.size, paise: s.docs.reduce((t, x) => t + schN(x.get('amountPaise')), 0) }; };
  const [o, m, g] = await Promise.all([sum('open'), sum('matched'), sum('ignored')]);
  return { items, summary: { open: o, matched: m, ignored: g }, truncated: snap.size > 300 };
});

exports.adminBankMatch = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const lineId = text(d.lineId, 80); const schoolId = text(d.schoolId, 40); const invoiceId = text(d.invoiceId, 80); const reason = schReason(d.reason);
  if (!/^BL_[A-Za-z0-9_]{5,70}$/.test(lineId) || !NEW_SCHOOL_ID.test(schoolId) || !/^[A-Za-z0-9_-]{3,80}$/.test(invoiceId)) throw new HttpsError('invalid-argument', 'Choose a line and an invoice.');
  const others = await db.collection('platformBankLines').where('status', '==', 'matched').where('invoiceId', '==', invoiceId).limit(200).get(); const sameSchool = others.docs.filter((x) => x.get('schoolId') === schoolId); const matchedPaise = sameSchool.reduce((t, x) => t + schN(x.get('amountPaise')), 0);
  return db.runTransaction(async (tx) => {
    const [line, inv] = await Promise.all([tx.get(db.doc('platformBankLines/' + lineId)), tx.get(db.doc('schools/' + schoolId + '/invoices/' + invoiceId))]);
    if (!line.exists) throw new HttpsError('not-found', 'Unknown line.'); if (!inv.exists) throw new HttpsError('not-found', 'Unknown invoice.');
    const x = inv.data(); const owing = Math.max(0, schN(x.amount) - schN(x.amountPaid)); const c = matchCheck({ line: line.data(), owing, alreadyMatchedPaise: matchedPaise }); if (!c.ok) throw new HttpsError('failed-precondition', c.error);
    const auditId = accessAudit(tx, uid, email, 'bank-match', schoolId, reason, { lineId, invoiceId, amountPaise: line.data().amountPaise });
    tx.update(line.ref, { status: 'matched', schoolId, invoiceId, note: reason, matchedBy: email, matchedAt: Timestamp.now(), auditId }); return { ok: true, owing, auditId };
  });
});

exports.adminBankRelease = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const lineId = text(d.lineId, 80); const reason = schReason(d.reason); const to = d.ignore === true ? 'ignored' : 'open';
  if (!/^BL_[A-Za-z0-9_]{5,70}$/.test(lineId)) throw new HttpsError('invalid-argument', 'Choose a line.');
  return db.runTransaction(async (tx) => {
    const line = await tx.get(db.doc('platformBankLines/' + lineId)); if (!line.exists) throw new HttpsError('not-found', 'Unknown line.');
    const st = line.data().status; if (st === to) return { ok: true, unchanged: true }; if (to === 'ignored' && st !== 'open') throw new HttpsError('failed-precondition', 'Only an open line can be ignored. Undo its match first.');
    const auditId = accessAudit(tx, uid, email, to === 'ignored' ? 'bank-ignore' : 'bank-unmatch', line.data().schoolId || '', reason, { lineId, from: st });
    tx.update(line.ref, { status: to, schoolId: '', invoiceId: '', note: to === 'ignored' ? reason : '', auditId }); return { ok: true, unchanged: false };
  });
});

// --- crm rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const CRM_STAGES = ['new', 'contacted', 'demo-scheduled', 'demo-done', 'proposal', 'negotiation', 'won', 'lost'];
const CRM_NEXT = { new: ['contacted', 'lost'], contacted: ['demo-scheduled', 'proposal', 'lost'], 'demo-scheduled': ['demo-done', 'contacted', 'lost'], 'demo-done': ['proposal', 'demo-scheduled', 'lost'], proposal: ['negotiation', 'won', 'lost'], negotiation: ['won', 'proposal', 'lost'], won: [], lost: ['contacted'] };
const CRM_SOURCES = ['website', 'referral', 'social', 'call', 'event', 'partner', 'other'];
const CRM_TYPES = ['school', 'tuition', 'coaching'];
const CRM_LOST = ['price', 'no-budget', 'competitor', 'no-response', 'not-ready', 'other'];
const CRM_QUOTE_STATUS = ['draft', 'sent', 'accepted', 'rejected'];
const crmTxt = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const crmIsDate = (t) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(t || '')); return !!m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === t; };
const crmAddDays = (t, n) => new Date(Date.parse(t) + n * 86400000).toISOString().slice(0, 10);
const crmInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const crmOpen = (l) => l.stage !== 'won' && l.stage !== 'lost';
// A new lead, or the changed fields of one (partial). Returns { ok, fields } or { ok: false, error }.
function cleanLead(d, today, partial) {
  d = d || {}; const f = {}; const has = (k) => d[k] !== undefined;
  if (!partial || has('name')) { const v = crmTxt(d.name, 80); if (v.length < 2) return { ok: false, error: 'Give the school or centre name (2 to 80 characters).' }; f.name = v; }
  if (!partial || has('contactName')) f.contactName = crmTxt(d.contactName, 60);
  if (!partial || has('phone')) { const v = crmTxt(d.phone, 20); if (v && !/^\+?[0-9 -]{7,18}$/.test(v)) return { ok: false, error: 'The phone number looks wrong.' }; f.phone = v; }
  if (!partial || has('email')) { const v = crmTxt(d.email, 100).toLowerCase(); if (v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return { ok: false, error: 'The email looks wrong.' }; f.email = v; }
  if (!partial || has('type')) { if (!CRM_TYPES.includes(d.type)) return { ok: false, error: 'Choose school, tuition or coaching.' }; f.type = d.type; }
  if (!partial || has('city')) f.city = crmTxt(d.city, 60);
  if (!partial || has('source')) { if (!CRM_SOURCES.includes(d.source)) return { ok: false, error: 'Choose a lead source.' }; f.source = d.source; }
  if (!partial || has('value')) { const v = d.value === undefined || d.value === '' ? 0 : d.value; if (!crmInt(v, 0, 10000000)) return { ok: false, error: 'The expected monthly value is whole rupees from 0 to 10,000,000.' }; f.value = v; }
  if (has('nextFollowUp')) { if (d.nextFollowUp === '') f.nextFollowUp = ''; else { if (!crmIsDate(d.nextFollowUp)) return { ok: false, error: 'The follow-up date must be YYYY-MM-DD.' }; if (d.nextFollowUp < today) return { ok: false, error: 'The follow-up date is in the past.' }; if (d.nextFollowUp > crmAddDays(today, 365)) return { ok: false, error: 'The follow-up date is more than a year away.' }; f.nextFollowUp = d.nextFollowUp; } }
  else if (!partial) f.nextFollowUp = '';
  if (!partial || has('notes')) f.notes = crmTxt(d.notes, 500);
  return { ok: true, fields: f };
}
// Moving a lead to a new stage. Returns { ok, fields, text } where fields are written on the lead.
function crmStageChange({ lead, to, data, today }) {
  data = data || {}; if (!CRM_STAGES.includes(to)) return { ok: false, error: 'Unknown stage.' };
  if (!(CRM_NEXT[lead.stage] || []).includes(to)) return { ok: false, error: 'A lead in "' + lead.stage + '" cannot move to "' + to + '".' };
  const f = { stage: to, stageOn: today }; let text = 'Moved to ' + to;
  if (to === 'demo-scheduled') { if (!crmIsDate(data.demoOn) || data.demoOn < today || data.demoOn > crmAddDays(today, 180)) return { ok: false, error: 'Give the demo date (today to 180 days ahead).' }; const t = data.demoTime === undefined || data.demoTime === '' ? '' : data.demoTime; if (t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) return { ok: false, error: 'The demo time must be HH:MM.' }; f.demoOn = data.demoOn; f.demoTime = t; text += ' for ' + data.demoOn + (t ? ' ' + t : ''); }
  if (to === 'lost') { if (!CRM_LOST.includes(data.lostReason)) return { ok: false, error: 'Choose why the deal was lost.' }; f.lostReason = data.lostReason; f.nextFollowUp = ''; text += ' (' + data.lostReason + ')'; }
  if (to === 'won') { f.wonOn = today; f.nextFollowUp = ''; }
  if (lead.stage === 'lost') f.lostReason = '';
  if ((lead.stage === 'demo-scheduled') && to !== 'demo-done' && to !== 'demo-scheduled') { f.demoOn = ''; f.demoTime = ''; }
  return { ok: true, fields: f, text };
}
const crmPct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : null);
function pipelineSummary(leads) { const out = CRM_STAGES.map((s) => ({ stage: s, count: 0, value: 0 })); for (const l of leads) { const r = out[CRM_STAGES.indexOf(l.stage)]; if (r) { r.count++; r.value += l.value || 0; } } return { stages: out, open: leads.filter(crmOpen).length, openValue: leads.filter(crmOpen).reduce((t, l) => t + (l.value || 0), 0) }; }
function conversionStats(leads, today) {
  const won = leads.filter((l) => l.stage === 'won'); const lost = leads.filter((l) => l.stage === 'lost'); const group = (key, keys) => keys.map((k) => { const g = leads.filter((l) => (l[key] || '') === k); const w = g.filter((l) => l.stage === 'won').length; const x = g.filter((l) => l.stage === 'lost').length; return { key: k, leads: g.length, won: w, lost: x, rate: crmPct(w, w + x) }; }).filter((r) => r.leads > 0);
  const days = won.filter((l) => crmIsDate(l.createdDay) && crmIsDate(l.wonOn)).map((l) => Math.round((Date.parse(l.wonOn) - Date.parse(l.createdDay)) / 86400000));
  const owners = [...new Set(leads.map((l) => l.owner || ''))].sort(); const months = []; for (let i = 5; i >= 0; i--) { const [y, m] = today.slice(0, 7).split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7); months.push({ month: d, won: won.filter((l) => String(l.wonOn || '').slice(0, 7) === d).length, value: won.filter((l) => String(l.wonOn || '').slice(0, 7) === d).reduce((t, l) => t + (l.value || 0), 0) }); }
  const reasons = CRM_LOST.map((r) => ({ reason: r, count: lost.filter((l) => l.lostReason === r).length })).filter((r) => r.count > 0).sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
  return { leads: leads.length, won: won.length, lost: lost.length, rate: crmPct(won.length, won.length + lost.length), avgDaysToWin: days.length ? Math.round(days.reduce((t, n) => t + n, 0) / days.length) : null, bySource: group('source', CRM_SOURCES), byOwner: group('owner', owners), byType: group('type', CRM_TYPES), months, lostReasons: reasons };
}
function followUps(leads, today) {
  const open = leads.filter((l) => crmOpen(l) && crmIsDate(l.nextFollowUp)); const row = (l) => ({ id: l.id, name: l.name, owner: l.owner || '', stage: l.stage, on: l.nextFollowUp });
  const by = (a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : a.name.localeCompare(b.name));
  return { overdue: open.filter((l) => l.nextFollowUp < today).map(row).sort(by), today: open.filter((l) => l.nextFollowUp === today).map(row).sort(by), soon: open.filter((l) => l.nextFollowUp > today && l.nextFollowUp <= crmAddDays(today, 7)).map(row).sort(by), none: leads.filter((l) => crmOpen(l) && !crmIsDate(l.nextFollowUp)).length };
}
function upcomingDemos(leads, today) { return leads.filter((l) => l.stage === 'demo-scheduled' && crmIsDate(l.demoOn) && l.demoOn >= today).map((l) => ({ id: l.id, name: l.name, owner: l.owner || '', on: l.demoOn, time: l.demoTime || '' })).sort((a, b) => (a.on + a.time < b.on + b.time ? -1 : a.on + a.time > b.on + b.time ? 1 : a.name.localeCompare(b.name))); }
function cleanTarget(d) {
  d = d || {}; if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(d.month || ''))) return { ok: false, error: 'Choose the month.' };
  const rep = crmTxt(d.rep, 100).toLowerCase(); if (!rep || (rep !== 'all' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(rep))) return { ok: false, error: 'Choose "all" or a team member email.' };
  const wc = d.wonCount === undefined || d.wonCount === '' ? 0 : d.wonCount; const wv = d.wonValue === undefined || d.wonValue === '' ? 0 : d.wonValue;
  if (!crmInt(wc, 0, 1000) || !crmInt(wv, 0, 100000000)) return { ok: false, error: 'The deal target is 0 to 1000 and the value target is whole rupees up to 100,000,000.' }; if (wc === 0 && wv === 0) return { ok: false, error: 'Set a deal target or a value target.' };
  return { ok: true, target: { month: d.month, rep, wonCount: wc, wonValue: wv } };
}
function targetProgress(target, leads) {
  const got = leads.filter((l) => l.stage === 'won' && String(l.wonOn || '').slice(0, 7) === target.month && (target.rep === 'all' || (l.owner || '') === target.rep)); const value = got.reduce((t, l) => t + (l.value || 0), 0);
  return { month: target.month, rep: target.rep, wonCount: target.wonCount, wonValue: target.wonValue, wonActual: got.length, valueActual: value, countPct: crmPct(got.length, target.wonCount), valuePct: crmPct(value, target.wonValue) };
}
function cleanQuote(d, today) {
  d = d || {}; const label = crmTxt(d.label, 80); if (label.length < 2) return { ok: false, error: 'Give the quotation a name, such as the plan.' };
  if (!crmInt(d.monthlyPrice, 1, 10000000)) return { ok: false, error: 'The monthly price is whole rupees above 0.' }; if (![1, 3, 12].includes(d.months)) return { ok: false, error: 'The quotation covers 1, 3 or 12 months.' };
  const disc = d.discountPct === undefined || d.discountPct === '' ? 0 : d.discountPct; if (!crmInt(disc, 0, 100)) return { ok: false, error: 'The discount is 0 to 100 percent.' };
  if (!crmIsDate(d.validUntil) || d.validUntil < today || d.validUntil > crmAddDays(today, 120)) return { ok: false, error: 'The quotation must be valid until a date from today to 120 days ahead.' };
  return { ok: true, quote: { label, monthlyPrice: d.monthlyPrice, months: d.months, discountPct: disc, validUntil: d.validUntil, total: Math.round(d.monthlyPrice * d.months * (100 - disc) / 100) } };
}
// --- crm rules end ---

// Mark 3 batch B1 (SA-231 to SA-240): the sales CRM. Leads, quotations and targets live in server-only collections, so no browser can read or write them directly. Nothing here sends an email, takes a payment or creates a school.
const crmRep = async (email) => { const v = crmTxt(email, 100).toLowerCase(); if (!v) return ''; const [s, a] = await Promise.all([db.collection('platformStaff').where('email', '==', v).limit(5).get(), db.collection('platformAdmins').where('email', '==', v).limit(5).get()]); if (s.docs.some((x) => x.get('status') !== 'revoked') || !a.empty) return v; throw new HttpsError('failed-precondition', 'That person is not a team member.'); };
const crmId = (v, p) => { const id = text(v, 60); if (!new RegExp('^' + p + '-[A-Za-z0-9-]{4,40}$').test(id)) throw new HttpsError('invalid-argument', 'Unknown record.'); return id; };
const crmLead = (d) => { const x = d.data(); return { id: d.id, name: x.name || '', contactName: x.contactName || '', phone: x.phone || '', email: x.email || '', type: x.type || '', city: x.city || '', source: x.source || '', value: schN(x.value), stage: x.stage || 'new', owner: x.owner || '', nextFollowUp: x.nextFollowUp || '', demoOn: x.demoOn || '', demoTime: x.demoTime || '', lostReason: x.lostReason || '', wonOn: x.wonOn || '', createdDay: x.createdDay || '', stageOn: x.stageOn || '', notes: x.notes || '', history: Array.isArray(x.history) ? x.history : [] }; };
const crmHist = (list, by, textLine) => [...(Array.isArray(list) ? list : []), { at: Date.now(), by, text: textLine }].slice(-40);
async function crmLoadLeads() { const snap = await db.collection('platformLeads').limit(2001).get(); return { leads: snap.docs.slice(0, 2000).map(crmLead), truncated: snap.size > 2000 }; }

exports.adminLeadSave = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request); const d = request.data || {}; const today = billIstDay(Date.now()); const update = d.leadId !== undefined && d.leadId !== '';
  const c = cleanLead(d, today, update); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
  const owner = d.owner !== undefined ? await crmRep(d.owner) : undefined;
  if (!update) {
    const id = newEventId('L'); const ref = db.doc('platformLeads/' + id);
    await db.runTransaction(async (tx) => { const auditId = accessAudit(tx, uid, email, 'lead-create', '', 'Sales lead added', { leadId: id, source: c.fields.source }); tx.create(ref, { ...c.fields, stage: 'new', stageOn: today, owner: owner || '', createdDay: today, createdAt: Timestamp.now(), createdBy: email, history: crmHist([], email, 'Lead added'), auditId }); });
    return { ok: true, id };
  }
  const id = crmId(d.leadId, 'L'); const ref = db.doc('platformLeads/' + id);
  await db.runTransaction(async (tx) => { const snap = await tx.get(ref); if (!snap.exists) throw new HttpsError('not-found', 'Unknown lead.'); const x = snap.data(); if (x.stage === 'won' || x.stage === 'lost') { if (c.fields.nextFollowUp) throw new HttpsError('failed-precondition', 'A closed lead has no follow-up.'); }
    const fields = { ...c.fields, ...(owner !== undefined ? { owner } : {}) }; const auditId = accessAudit(tx, uid, email, owner !== undefined && owner !== (x.owner || '') ? 'lead-assign' : 'lead-update', '', 'Sales lead changed', { leadId: id, fields: Object.keys(fields) });
    tx.update(ref, { ...fields, history: crmHist(x.history, email, owner !== undefined && owner !== (x.owner || '') ? 'Assigned to ' + (owner || 'nobody') : 'Details changed'), auditId, updatedAt: Timestamp.now() }); });
  return { ok: true, id };
});

exports.adminLeadStage = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request); const d = request.data || {}; const id = crmId(d.leadId, 'L'); const today = billIstDay(Date.now()); const note = text(d.note, 200);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(db.doc('platformLeads/' + id)); if (!snap.exists) throw new HttpsError('not-found', 'Unknown lead.');
    const lead = { ...snap.data(), id }; const c = crmStageChange({ lead, to: text(d.to, 20), data: d, today }); if (!c.ok) throw new HttpsError('failed-precondition', c.error);
    const auditId = accessAudit(tx, uid, email, 'lead-stage', '', 'Sales lead moved', { leadId: id, from: lead.stage, to: c.fields.stage });
    tx.update(snap.ref, { ...c.fields, history: crmHist(lead.history, email, c.text + (note ? ': ' + note : '')), auditId, updatedAt: Timestamp.now() }); return { ok: true, stage: c.fields.stage };
  });
});

exports.adminLeadList = onCall({ memory: '512MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const d = request.data || {}; const stage = text(d.stage, 20); const source = text(d.source, 20); const owner = text(d.owner, 100).toLowerCase(); const q = text(d.q, 60).toLowerCase();
  if (stage && !CRM_STAGES.includes(stage)) throw new HttpsError('invalid-argument', 'Unknown stage.'); if (source && !CRM_SOURCES.includes(source)) throw new HttpsError('invalid-argument', 'Unknown source.');
  const { leads, truncated } = await crmLoadLeads();
  const items = leads.filter((l) => (!stage || l.stage === stage) && (!source || l.source === source) && (!owner || (owner === 'none' ? !l.owner : l.owner === owner)) && (!q || (l.name + ' ' + l.contactName + ' ' + l.city + ' ' + l.phone + ' ' + l.email).toLowerCase().includes(q)))
    .sort((a, b) => (a.stageOn < b.stageOn ? 1 : a.stageOn > b.stageOn ? -1 : a.name.localeCompare(b.name))).slice(0, 300);
  return { items, total: leads.length, truncated, stages: CRM_STAGES, sources: CRM_SOURCES, lostReasons: CRM_LOST };
});

exports.adminSalesOverview = onCall({ memory: '512MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const today = billIstDay(Date.now()); const { leads, truncated } = await crmLoadLeads(); const month = today.slice(0, 7);
  const ts = await db.collection('platformTargets').where('month', '==', month).limit(100).get();
  return { today, truncated, pipeline: pipelineSummary(leads), conversion: conversionStats(leads, today), followUps: followUps(leads, today), demos: upcomingDemos(leads, today), targets: ts.docs.map((t) => targetProgress(t.data(), leads)).sort((a, b) => a.rep.localeCompare(b.rep)) };
});

exports.adminTargetSet = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const reason = schReason(d.reason); const c = cleanTarget(d); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
  if (c.target.rep !== 'all') await crmRep(c.target.rep); const id = c.target.month + '_' + c.target.rep.replace(/[^a-z0-9]/g, '-'); const ref = db.doc('platformTargets/' + id);
  return db.runTransaction(async (tx) => { const before = await tx.get(ref); const auditId = accessAudit(tx, uid, email, 'sales-target', '', reason, { id, before: before.exists ? { wonCount: before.data().wonCount, wonValue: before.data().wonValue } : null, after: { wonCount: c.target.wonCount, wonValue: c.target.wonValue } }); tx.set(ref, { ...c.target, setBy: email, auditId, at: Timestamp.now() }); return { ok: true, id, auditId }; });
});

exports.adminQuoteSave = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const today = billIstDay(Date.now()); const leadId = crmId(d.leadId, 'L');
  if (d.quoteId !== undefined && d.quoteId !== '') { const id = crmId(d.quoteId, 'Q'); const status = text(d.status, 10); if (!CRM_QUOTE_STATUS.includes(status)) throw new HttpsError('invalid-argument', 'Unknown status.');
    return db.runTransaction(async (tx) => { const q = await tx.get(db.doc('platformQuotes/' + id)); if (!q.exists || q.data().leadId !== leadId) throw new HttpsError('not-found', 'Unknown quotation.'); const x = q.data(); if (x.status === 'accepted' || x.status === 'rejected') throw new HttpsError('failed-precondition', 'A finished quotation cannot change.'); if (status === 'draft' && x.status !== 'draft') throw new HttpsError('failed-precondition', 'A sent quotation cannot go back to draft.'); if (status === x.status) return { ok: true, unchanged: true };
      const auditId = accessAudit(tx, uid, email, 'quote-status', '', 'Quotation status changed', { quoteId: id, from: x.status, to: status }); tx.update(q.ref, { status, auditId, updatedAt: Timestamp.now() }); return { ok: true, unchanged: false }; }); }
  const c = cleanQuote(d, today); if (!c.ok) throw new HttpsError('invalid-argument', c.error); const id = newEventId('Q');
  return db.runTransaction(async (tx) => { const lead = await tx.get(db.doc('platformLeads/' + leadId)); if (!lead.exists) throw new HttpsError('not-found', 'Unknown lead.'); const auditId = accessAudit(tx, uid, email, 'quote-create', '', 'Quotation saved', { quoteId: id, leadId, total: c.quote.total });
    tx.create(db.doc('platformQuotes/' + id), { ...c.quote, leadId, status: 'draft', createdBy: email, createdAt: Timestamp.now(), auditId }); return { ok: true, id, total: c.quote.total }; });
});

exports.adminQuoteList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const leadId = crmId((request.data || {}).leadId, 'L'); const snap = await db.collection('platformQuotes').where('leadId', '==', leadId).limit(101).get(); const today = billIstDay(Date.now());
  return { items: snap.docs.slice(0, 100).map((q) => { const x = q.data(); return { id: q.id, label: x.label, monthlyPrice: x.monthlyPrice, months: x.months, discountPct: x.discountPct, total: x.total, validUntil: x.validUntil, status: x.status, expired: x.status !== 'accepted' && x.validUntil < today }; }).sort((a, b) => (a.id < b.id ? 1 : -1)) };
});

// --- account money rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const amN = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const amIsDate = (t) => /^\d{4}-\d{2}-\d{2}$/.test(String(t || ''));
const amDaysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
// The last n months ending with the month of today, oldest first, as YYYY-MM.
function amMonths(today, n) { const [y, m] = today.slice(0, 7).split('-').map(Number); const out = []; for (let i = n - 1; i >= 0; i--) out.push(new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7)); return out; }
// Active students per class, biggest class first. A student with no class goes under "No class".
function classDistribution(students) { const m = new Map(); for (const s of students || []) { const k = String(s.className || '').trim() || 'No class'; m.set(k, (m.get(k) || 0) + 1); } const total = (students || []).length; return [...m.entries()].map(([className, count]) => ({ className, count, pct: total ? Math.round((count / total) * 100) : 0 })).sort((a, b) => b.count - a.count || a.className.localeCompare(b.className)); }
// Fees: what is still owed (and how late), and what was collected, in paise. charges are the ones with a balance; payments are every payment since the first month shown.
function feeOverview({ charges, payments, today, months }) {
  const ageing = { notDue: 0, d30: 0, d60: 0, d90: 0, d90p: 0 }; let outstanding = 0; let overdue = 0; const debtors = new Set(); const late = new Set();
  for (const c of charges || []) { const bal = amN(c.amountPaise) - amN(c.paidPaise); if (bal <= 0) continue; outstanding += bal; debtors.add(c.studentId);
    const late_ = amIsDate(c.dueDate) ? amDaysBetween(c.dueDate, today) : 0; if (late_ <= 0) ageing.notDue += bal; else { overdue += bal; late.add(c.studentId); if (late_ <= 30) ageing.d30 += bal; else if (late_ <= 60) ageing.d60 += bal; else if (late_ <= 90) ageing.d90 += bal; else ageing.d90p += bal; } }
  const byMonth = Object.fromEntries(months.map((m) => [m, 0])); let collected30 = 0; let pending = 0; let posted = 0; const from30 = new Date(Date.parse(today) - 30 * 86400000).toISOString().slice(0, 10);
  for (const p of payments || []) { if (p.status === 'pending') { pending++; continue; } if (p.status !== 'posted' || p.kind === 'advance-use') continue; posted++; const m = String(p.paidOn || '').slice(0, 7); if (m in byMonth) byMonth[m] += amN(p.amountPaise); if (String(p.paidOn || '') >= from30 && String(p.paidOn || '') <= today) collected30 += amN(p.amountPaise); }
  return { outstandingPaise: outstanding, overduePaise: overdue, debtors: debtors.size, overdueDebtors: late.size, ageing, collectedByMonth: months.map((m) => ({ month: m, paise: byMonth[m] })), collected30Paise: collected30, pendingReceipts: pending, postedPayments: posted };
}
// Money out: salaries and expenses paid per month and in total, and expenses by category. Only posted entries count; reversed ones are left out.
function expenseSummary({ expenses, salaries, months }) {
  const rows = months.map((m) => ({ month: m, salariesPaise: 0, expensesPaise: 0 })); const idx = Object.fromEntries(months.map((m, i) => [m, i])); const cats = new Map(); let salaryTotal = 0; let expenseTotal = 0; let salaryCount = 0; let expenseCount = 0;
  for (const s of salaries || []) { if (s.status !== 'posted') continue; salaryCount++; salaryTotal += amN(s.amountPaise); const i = idx[String(s.paidOn || '').slice(0, 7)]; if (i !== undefined) rows[i].salariesPaise += amN(s.amountPaise); }
  for (const e of expenses || []) { if (e.status !== 'posted') continue; expenseCount++; expenseTotal += amN(e.amountPaise); const i = idx[String(e.date || '').slice(0, 7)]; if (i !== undefined) rows[i].expensesPaise += amN(e.amountPaise); const k = String(e.category || '').trim() || 'Other'; const c = cats.get(k) || { category: k, paise: 0, count: 0 }; c.paise += amN(e.amountPaise); c.count++; cats.set(k, c); }
  return { rows, salariesPaise: salaryTotal, expensesPaise: expenseTotal, outPaise: salaryTotal + expenseTotal, salaryPayments: salaryCount, expenseEntries: expenseCount, byCategory: [...cats.values()].sort((a, b) => b.paise - a.paise || a.category.localeCompare(b.category)) };
}
// Coaching growth across the platform: new centres per month, the running total, how many are live and quiet now, and the students they hold. items are instRow records.
function growthSeries(items, nowMs, months) {
  const today = new Date(nowMs + 330 * 60000).toISOString().slice(0, 10); const list = amMonths(today, months); const inst = (i) => new Date(i.createdMs + 330 * 60000).toISOString().slice(0, 7); const known = items.filter((i) => i.createdMs > 0);
  const before = known.filter((i) => inst(i) < list[0]).length; let running = before;
  const rows = list.map((m) => { const n = known.filter((i) => inst(i) === m).length; running += n; return { month: m, newCentres: n, totalCentres: running }; });
  const live = items.filter((i) => i.status === 'active'); const quiet = live.filter((i) => !(i.lastSeenMs > 0 && nowMs - i.lastSeenMs <= 30 * 86400000)).length;
  const students = live.reduce((t, i) => t + amN((i.usage || {}).activeStudents), 0);
  const last = rows[rows.length - 1]; const prev = rows.length > 1 ? rows[rows.length - 2] : null;
  return { rows, total: items.length, live: live.length, suspended: items.filter((i) => i.status !== 'active').length, activeNow: live.length - quiet, quiet, students, undated: items.length - known.length, monthOnMonthPct: prev && prev.newCentres > 0 ? Math.round(((last.newCentres - prev.newCentres) / prev.newCentres) * 100) : null };
}
// --- account money rules end ---

// Mark 3 batch B2 (SA-186 to SA-188, SA-190): read-only money and growth reports for tuition and coaching accounts. Nothing here writes any record.
exports.adminAccountMoneyReport = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const { tenantId, inst } = await adminTenant(request.data);
  if (!['tuition', 'coaching'].includes(inst.type)) throw new HttpsError('failed-precondition', 'This is not a tuition or coaching account.');
  const nowMs = Date.now(); const today = billIstDay(nowMs); const months = amMonths(today, 6); const from = months[0] + '-01'; const col = (p) => db.collection('institutions/' + tenantId + '/' + p);
  const [stu, ch, pay, exp, sal] = await Promise.all([col('students').where('status', '==', 'active').select('className').limit(5001).get(), col('feeCharges').where('balancePaise', '>', 0).select('studentId', 'amountPaise', 'paidPaise', 'dueDate').limit(5001).get(),
    col('payments').where('paidOn', '>=', from).select('status', 'amountPaise', 'paidOn', 'kind').limit(4001).get(), col('expenses').where('date', '>=', from).select('status', 'amountPaise', 'date', 'category').limit(4001).get(), col('salaryPayments').where('paidOn', '>=', from).select('status', 'amountPaise', 'paidOn').limit(4001).get()]);
  const row = instRow(tenantId, inst); const data = (s, n) => s.docs.slice(0, n).map((d) => d.data());
  return { tenantId, type: inst.type, name: row.name, status: row.status, today, months, classes: classDistribution(data(stu, 5000)), activeStudents: Math.min(stu.size, 5000), fees: feeOverview({ charges: data(ch, 5000), payments: data(pay, 4000), today, months }), money: expenseSummary({ expenses: data(exp, 4000), salaries: data(sal, 4000), months }),
    truncated: stu.size > 5000 || ch.size > 5000 || pay.size > 4000 || exp.size > 4000 || sal.size > 4000, now: nowMs };
});

exports.adminCoachingGrowth = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const snap = await db.collection('institutions').where('type', '==', 'coaching').limit(2001).get();
  const items = snap.docs.slice(0, 2000).map((d) => instRow(d.id, d.data())); return { ...growthSeries(items, nowMs, 12), truncated: snap.size > 2000, now: nowMs };
});

// --- activity rules begin (pure code: no database access, so the unit tests can run it on its own) ---
// Mark 3, batch B3 (SA-191 to SA-195): one small record per user, per account, per day, written when that user opens the app.
// A "session" starts when the user comes back after 30 quiet minutes. All of it is an estimate from sign-in opens, not a stopwatch.
const ACT_GAP_MS = 30 * 60000; const ACT_TOUCH_MS = 10 * 60000; const ACT_KEEP_DAYS = 120;
const actDay = (ms) => new Date((Number(ms) || 0) + 330 * 60000).toISOString().slice(0, 10);
const actClean = (v) => String(v || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 128);
const actId = (day, tenantId, uid) => day + '_' + actClean(tenantId) + '_' + actClean(uid);
function actNext(cur, nowMs, who) {
  if (!cur) return { create: { day: actDay(nowMs), uid: actClean(who.uid), tenantId: actClean(who.tenantId), role: actClean(who.role).slice(0, 20) || 'unknown', type: actClean(who.type).slice(0, 20), firstMs: nowMs, lastMs: nowMs, opens: 1, sessions: 1, activeMs: 0 } };
  const last = Number(cur.lastMs) || 0; if (nowMs - last < ACT_TOUCH_MS) return null;
  // Time between two opens counts as active time only when it is under 30 minutes (the same gap that starts a new session). An estimate, not a stopwatch.
  return { update: { lastMs: nowMs, opens: (Number(cur.opens) || 0) + 1, sessions: (Number(cur.sessions) || 0) + (nowMs - last > ACT_GAP_MS ? 1 : 0), activeMs: (Number(cur.activeMs) || 0) + (nowMs - last <= ACT_GAP_MS ? nowMs - last : 0) } };
}
const actDays = (nowMs, n) => { const out = []; for (let i = n - 1; i >= 0; i--) out.push(actDay(nowMs - i * 86400000)); return out; };
function activityStats(rows, nowMs) {
  const list = (rows || []).filter((r) => r && typeof r.day === 'string' && r.uid); const days30 = actDays(nowMs, 30); const today = days30[29]; const d7 = new Set(days30.slice(23)); const d30 = new Set(days30);
  const users = (pred) => new Set(list.filter(pred).map((r) => r.uid)); const count = (pred) => users(pred).size;
  const daily = days30.map((day) => ({ day, activeUsers: count((r) => r.day === day), sessions: list.filter((r) => r.day === day).reduce((t, r) => t + (Number(r.sessions) || 0), 0), centres: new Set(list.filter((r) => r.day === day).map((r) => r.tenantId)).size }));
  const dau = count((r) => r.day === today); const wau = count((r) => d7.has(r.day)); const mau = count((r) => d30.has(r.day));
  const activeNow = count((r) => nowMs - (Number(r.lastMs) || 0) <= ACT_GAP_MS && nowMs >= (Number(r.lastMs) || 0));
  const roleNames = [...new Set(list.filter((r) => d30.has(r.day)).map((r) => r.role || 'unknown'))].sort();
  const byRole = roleNames.map((role) => ({ role, today: count((r) => r.role === role && r.day === today), week: count((r) => r.role === role && d7.has(r.day)), month: count((r) => r.role === role && d30.has(r.day)), lastMs: list.filter((r) => r.role === role).reduce((m, r) => Math.max(m, Number(r.lastMs) || 0), 0) })).sort((a, b) => b.month - a.month || a.role.localeCompare(b.role));
  const byType = ['tuition', 'coaching'].map((type) => ({ type, today: count((r) => r.type === type && r.day === today), week: count((r) => r.type === type && d7.has(r.day)), month: count((r) => r.type === type && d30.has(r.day)) }));
  const sessionsToday = list.filter((r) => r.day === today).reduce((t, r) => t + (Number(r.sessions) || 0), 0);
  return { today, dau, wau, mau, stickinessPct: mau ? Math.round((dau / mau) * 100) : 0, activeNow, sessionsToday, sessionsPerUserToday: dau ? Math.round((sessionsToday / dau) * 10) / 10 : 0, centresToday: new Set(list.filter((r) => r.day === today).map((r) => r.tenantId)).size, centresWeek: new Set(list.filter((r) => d7.has(r.day)).map((r) => r.tenantId)).size, centresMonth: new Set(list.filter((r) => d30.has(r.day)).map((r) => r.tenantId)).size, daily, byRole, byType, firstDay: list.reduce((m, r) => (!m || r.day < m ? r.day : m), '') };
}
// --- activity rules end ---

// Records that this person opened the app today. It only ever writes the platformActivity records, never anything the school can see, and a failure never stops sign-in.
const recordActivity = async (who, nowMs) => {
  try {
    const ref = db.doc('platformActivity/' + actId(actDay(nowMs), who.tenantId, who.uid));
    await db.runTransaction(async (tx) => { const s = await tx.get(ref); const w = actNext(s.exists ? s.data() : null, nowMs, who); if (!w) return; if (w.create) tx.create(ref, w.create); else tx.update(ref, w.update); });
  } catch (e) { logger.warn('activity not recorded', String((e && e.message) || e).slice(0, 120)); }
};

exports.adminActivityReport = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const data = request.data || {}; const wanted = text(data.tenantId, 40);
  if (wanted && !TENANT_ID.test(wanted)) throw new HttpsError('invalid-argument', 'Unknown institution.');
  const from = actDays(nowMs, 30)[0]; const snap = await db.collection('platformActivity').where('day', '>=', from).limit(20001).get();
  const rows = snap.docs.slice(0, 20000).map((d) => d.data()).filter((r) => !wanted || r.tenantId === wanted);
  return { ...activityStats(rows, nowMs), tenantId: wanted, truncated: snap.size > 20000, now: nowMs };
});

// Old daily records are removed every night; 120 days is kept so a longer view can be added later.
exports.activityPrune = onSchedule({ schedule: '45 4 * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 300 }, async () => {
  const cutoff = actDay(Date.now() - ACT_KEEP_DAYS * 86400000); let removed = 0;
  for (let i = 0; i < 20; i++) { const snap = await db.collection('platformActivity').where('day', '<=', cutoff).limit(400).get(); if (snap.empty) break; const batch = db.batch(); snap.docs.forEach((d) => batch.delete(d.ref)); await batch.commit(); removed += snap.size; if (snap.size < 400) break; }
  logger.info('activity pruned', removed);
});

// --- cost attribution rules begin (pure code: no database access, so the unit tests can run it on its own) ---
// Mark 3, batch B4 (SA-251 to SA-255): Google only reports Firestore, Functions and sign-in numbers for the whole project, never per account.
// So each account is given a SHARE of the project figures, worked out from how much it is used (app opens), and every figure here is an estimate.
const CA_RATES = { reads: 0.03, writes: 0.09, deletes: 0.01 };
const caRound = (n, d) => { const m = Math.pow(10, d); return Math.round((Number(n) || 0) * m) / m; };
const caSum = (list, key) => (list || []).reduce((t, x) => t + (Number(x && x[key]) || 0), 0);
function caShares(tenants) {
  const rows = tenants || []; const opens = caSum(rows, 'opens'); const users = caSum(rows, 'users'); const records = caSum(rows, 'records');
  const basis = opens > 0 ? 'activity' : (records > 0 ? 'records' : 'none');
  return rows.map((t) => ({ tenantId: t.tenantId, usage: basis === 'activity' ? (Number(t.opens) || 0) / opens : (basis === 'records' ? (Number(t.records) || 0) / records : 0), people: users > 0 ? (Number(t.users) || 0) / users : (basis === 'records' && records > 0 ? (Number(t.records) || 0) / records : 0), basis }));
}
function caServiceCosts(services) {
  const pick = (re) => caRound((services || []).filter((s) => re.test(String(s.name || ''))).reduce((t, s) => t + (Number(s.cost) || 0), 0), 2);
  return { firestore: pick(/firestore/i), functions: pick(/functions|cloud run/i), auth: pick(/identity platform|authentication/i) };
}
function costAttribution({ tenants, usage, services, tcPct }) {
  const u = { reads: Number((usage || {}).reads) || 0, writes: Number((usage || {}).writes) || 0, deletes: Number((usage || {}).deletes) || 0 };
  const tc = (Number.isInteger(tcPct) && tcPct >= 1 && tcPct <= 100 ? tcPct : 100) / 100; const cost = caServiceCosts(services);
  const w = { reads: u.reads * CA_RATES.reads, writes: u.writes * CA_RATES.writes, deletes: u.deletes * CA_RATES.deletes }; const wt = w.reads + w.writes + w.deletes;
  const part = (k) => (wt > 0 ? w[k] / wt : 0); const shares = caShares(tenants); const byId = new Map((tenants || []).map((t) => [t.tenantId, t]));
  const rows = shares.map((s) => { const t = byId.get(s.tenantId) || {};
    const r = { tenantId: s.tenantId, name: t.name || '', type: t.type || '', sharePct: caRound(s.usage * 100, 2), reads: Math.round(u.reads * tc * s.usage), writes: Math.round(u.writes * tc * s.usage), deletes: Math.round(u.deletes * tc * s.usage),
      readCost: caRound(cost.firestore * tc * part('reads') * s.usage, 2), writeCost: caRound(cost.firestore * tc * part('writes') * s.usage, 2), deleteCost: caRound(cost.firestore * tc * part('deletes') * s.usage, 2), functionsCost: caRound(cost.functions * tc * s.usage, 2), authCost: caRound(cost.auth * tc * s.people, 2) };
    r.totalCost = caRound(r.readCost + r.writeCost + r.deleteCost + r.functionsCost + r.authCost, 2); return r; })
    .sort((a, b) => b.totalCost - a.totalCost || b.reads - a.reads || String(a.tenantId).localeCompare(String(b.tenantId)));
  const allocated = { reads: caSum(rows, 'reads'), writes: caSum(rows, 'writes'), deletes: caSum(rows, 'deletes'), cost: caRound(caSum(rows, 'totalCost'), 2) };
  return { rows, basis: shares.length ? shares[0].basis : 'none', project: { ...u, firestoreCost: cost.firestore, functionsCost: cost.functions, authCost: cost.auth }, allocated, tcPct: Math.round(tc * 100) };
}
// --- cost attribution rules end ---

const COST_ATTR_DOC = 'platformConfig/costAttribution';
exports.adminCostAttribution = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const from = actDays(nowMs, 30)[0];
  const [usageSnap, costSnap, cfgSnap, instSnap, actSnap] = await Promise.all([db.doc('platformJobs/usage').get(), db.doc('platformJobs/cost').get(), db.doc(COST_ATTR_DOC).get(), db.collection('institutions').limit(2001).get(), db.collection('platformActivity').where('day', '>=', from).limit(20001).get()]);
  const usageDoc = usageSnap.exists ? usageSnap.data() : null; const costDoc = costSnap.exists ? costSnap.data() : null; const cfg = cfgSnap.exists ? cfgSnap.data() : {};
  const days = usageDoc && usageDoc.ok ? (usageDoc.days || []).slice(0, 30) : []; const usage = { reads: caSum(days, 'reads'), writes: caSum(days, 'writes'), deletes: caSum(days, 'deletes') };
  const opens = new Map(); const people = new Map();
  for (const d of actSnap.docs.slice(0, 20000)) { const r = d.data(); if (!r.tenantId) continue; opens.set(r.tenantId, (opens.get(r.tenantId) || 0) + (Number(r.opens) || 0)); if (!people.has(r.tenantId)) people.set(r.tenantId, new Set()); people.get(r.tenantId).add(r.uid); }
  const tenants = instSnap.docs.slice(0, 2000).map((d) => { const x = d.data(); return { tenantId: d.id, name: x.name || '', type: x.type, opens: opens.get(d.id) || 0, users: people.has(d.id) ? people.get(d.id).size : 0, records: estimateRecords(x.usage).records }; }).filter((t) => t.type === 'tuition' || t.type === 'coaching');
  const out = costAttribution({ tenants, usage, services: costDoc && costDoc.ok ? costDoc.services : [], tcPct: cfg.tuitionCoachingPct });
  const currency = costDoc && costDoc.ok && costDoc.months && costDoc.months[0] ? costDoc.months[0].currency || '' : '';
  return { ...out, rows: out.rows.slice(0, 100), accounts: out.rows.length, currency, haveUsage: days.length > 0, usageDays: days.length, haveCost: !!(costDoc && costDoc.ok && (costDoc.services || []).length), costHint: costDoc && !costDoc.ok ? String(costDoc.hint || costDoc.error || '').slice(0, 300) : '', usageHint: usageDoc && !usageDoc.ok ? String(usageDoc.hint || usageDoc.error || '').slice(0, 300) : '', tcPctSet: Number.isInteger(cfg.tuitionCoachingPct), truncated: actSnap.size > 20000 || instSnap.size > 2000, now: nowMs };
});

// The share of the project's Firestore, Functions and sign-in use that belongs to tuition and coaching accounts (the rest is schools and the platform itself).
exports.adminCostAttributionSet = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const data = request.data || {};
  const pct = data.tuitionCoachingPct; if (!Number.isInteger(pct) || pct < 1 || pct > 100) throw new HttpsError('invalid-argument', 'The share is a whole number from 1 to 100.');
  const why = checkReason(data.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  await db.runTransaction(async (tx) => { tx.set(db.doc(COST_ATTR_DOC), { tuitionCoachingPct: pct, changedBy: uid, changedAt: Timestamp.now() }, { merge: true }); accessAudit(tx, uid, email, 'cost-share-set', '', why.reason, { tuitionCoachingPct: pct }); });
  return { tuitionCoachingPct: pct };
});

// --- feature access rules begin (pure code: no database access, so the unit tests can run it on its own) ---
// Mark 3, batch B5 (SA-074 to SA-080): the same decision the Feature access screen makes in the browser, made again on the server so it can be explained,
// previewed, checked against what is stored, and applied from one trusted place. A test keeps the two copies identical.
const FC_ROLES = ['owner', 'principal', 'teacher', 'accountant', 'student', 'parent'];
const fcRoll = (id) => [...String(id)].reduce((t, ch) => (t * 31 + ch.charCodeAt(0)) % 100, 7);
function fcEval(school, f, override) {
  const plan = school.plan || '';
  if (f.state === 'off') return { on: false, code: 'global-off', why: 'Switched off for every school.' };
  if (override === 'off') return { on: false, code: 'override-off', why: 'Switched off for this school by an override.' };
  if (override === 'on') return { on: true, code: 'override-on', why: 'Switched on for this school by an override' + (f.state === 'beta' ? ' (beta access).' : '.') };
  if (f.state === 'beta') return { on: false, code: 'beta-no-access', why: 'In beta, and this school has not been given access.' };
  if (f.plans.length && !f.plans.includes(plan)) return { on: false, code: 'plan', why: 'The plan ' + (plan || '(none)') + ' does not include it. Included in: ' + f.plans.join(', ') + '.' };
  if (f.rollout < 100 && fcRoll(school.id) >= f.rollout) return { on: false, code: 'rollout', why: 'Gradual rollout at ' + f.rollout + '%: this school sits at position ' + fcRoll(school.id) + ' of 100 and is not reached yet.' };
  return { on: true, code: 'on', why: f.rollout < 100 ? 'Included by plan and reached by the ' + f.rollout + '% rollout (position ' + fcRoll(school.id) + ').' : 'Included.' };
}
function fcEntitlements(school, features, overrides) {
  const off = []; const beta = []; const roles = {};
  for (const f of features) { if (!fcEval(school, f, (overrides || {})[f.key]).on) off.push(f.key); if (f.state === 'beta') beta.push(f.key); if (f.roles.length) roles[f.key] = f.roles; }
  return { off, beta, roles };
}
function fcNormal(e) { const x = e || {}; const arr = (v) => (Array.isArray(v) ? v.map(String).sort() : []); const roles = {}; for (const k of Object.keys(x.roles || {}).sort()) roles[k] = arr(x.roles[k]); return { off: arr(x.off), beta: arr(x.beta), roles }; }
function fcDiff(stored, computed) {
  if (!stored) return { same: false, missing: true, turnOn: [], turnOff: [], beta: [], roles: [] };
  const a = fcNormal(stored); const b = fcNormal(computed); const set = (l) => new Set(l);
  const turnOff = b.off.filter((k) => !set(a.off).has(k)); const turnOn = a.off.filter((k) => !set(b.off).has(k));
  const betaChanged = [...new Set([...a.beta.filter((k) => !set(b.beta).has(k)), ...b.beta.filter((k) => !set(a.beta).has(k))])].sort();
  const rolesChanged = [...new Set([...Object.keys(a.roles), ...Object.keys(b.roles)])].filter((k) => JSON.stringify(a.roles[k] || null) !== JSON.stringify(b.roles[k] || null)).sort();
  return { same: !turnOn.length && !turnOff.length && !betaChanged.length && !rolesChanged.length, missing: false, turnOn: turnOn.sort(), turnOff: turnOff.sort(), beta: betaChanged, roles: rolesChanged };
}
function fcCleanDraft(d) {
  const x = d || {}; const key = typeof x.key === 'string' ? x.key.trim() : ''; if (!/^[a-z][a-z0-9-]{1,29}$/.test(key)) return { ok: false, error: 'The key is 2 to 30 lowercase letters, numbers or dashes, starting with a letter.' };
  if (!['live', 'beta', 'off'].includes(x.state)) return { ok: false, error: 'The state is live, beta or off.' };
  if (!Number.isInteger(x.rollout) || x.rollout < 0 || x.rollout > 100) return { ok: false, error: 'Rollout is a whole number from 0 to 100.' };
  const list = (v, max) => (Array.isArray(v) ? v.map((s) => String(s).trim()).filter(Boolean).slice(0, max) : null);
  const plans = list(x.plans, 30); const roles = list(x.roles, 10); if (!plans || !roles) return { ok: false, error: 'Plans and roles are lists.' };
  if (roles.some((r) => !FC_ROLES.includes(r))) return { ok: false, error: 'Roles must be from: ' + FC_ROLES.join(', ') + '.' };
  return { ok: true, feature: { key, label: String(x.label || key).slice(0, 60), state: x.state, rollout: x.rollout, plans, roles } };
}
function fcPreview(schools, overridesById, before, after) {
  let gain = 0; let lose = 0; let keep = 0; const gained = []; const lost = [];
  for (const s of schools) { const ov = (overridesById[s.id] || {})[after.key]; const was = before ? fcEval(s, before, ov).on : true; const now = fcEval(s, after, ov).on; if (!was && now) { gain++; if (gained.length < 20) gained.push(s.id); } else if (was && !now) { lose++; if (lost.length < 20) lost.push(s.id); } else keep++; }
  return { schools: schools.length, gain, lose, unchanged: keep, gained, lost, onAfter: schools.filter((s) => fcEval(s, after, (overridesById[s.id] || {})[after.key]).on).length };
}
// --- feature access rules end ---

const fcLoad = async () => {
  const [cat, sch] = await Promise.all([db.collection('featureCatalogue').limit(300).get(), db.collection('schools').limit(501).get()]);
  const features = cat.docs.map((d) => { const x = d.data(); return { key: d.id, label: String(x.label || d.id), description: String(x.description || ''), state: x.state === 'beta' || x.state === 'off' ? x.state : 'live', rollout: Number.isInteger(x.rollout) ? x.rollout : 100, plans: Array.isArray(x.plans) ? x.plans.map(String) : [], roles: Array.isArray(x.roles) ? x.roles.map(String) : [] }; }).sort((a, b) => a.label.localeCompare(b.label));
  const docs = sch.docs.slice(0, 500).filter((d) => d.data().archived !== true); const billings = docs.length ? await db.getAll(...docs.map((d) => db.doc('schools/' + d.id + '/billing/main'))) : [];
  const schools = docs.map((d, i) => ({ id: d.id, name: String(d.data().name || ''), plan: billings[i] && billings[i].exists ? String(billings[i].data().plan || '') : '' }));
  const overridesById = {}; await Promise.all(schools.map(async (s) => { const snap = await db.collection('schools/' + s.id + '/featureOverrides').get(); const m = {}; for (const d of snap.docs) m[d.id] = d.data().mode; overridesById[s.id] = m; }));
  return { features, schools, overridesById, truncated: sch.size > 500 };
};

exports.adminFeatureExplain = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const schoolId = text((request.data || {}).schoolId, 40); if (!NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
  const snap = await db.doc('schools/' + schoolId).get(); if (!snap.exists) throw new HttpsError('not-found', 'Unknown school.');
  const [cat, bill, ov, ent] = await Promise.all([db.collection('featureCatalogue').limit(300).get(), db.doc('schools/' + schoolId + '/billing/main').get(), db.collection('schools/' + schoolId + '/featureOverrides').get(), db.doc('schools/' + schoolId + '/entitlements/main').get()]);
  const school = { id: schoolId, plan: bill.exists ? String(bill.data().plan || '') : '' }; const overrides = {}; for (const d of ov.docs) overrides[d.id] = d.data().mode;
  const features = cat.docs.map((d) => { const x = d.data(); return { key: d.id, label: String(x.label || d.id), state: x.state === 'beta' || x.state === 'off' ? x.state : 'live', rollout: Number.isInteger(x.rollout) ? x.rollout : 100, plans: Array.isArray(x.plans) ? x.plans.map(String) : [], roles: Array.isArray(x.roles) ? x.roles.map(String) : [] }; }).sort((a, b) => a.label.localeCompare(b.label));
  const rows = features.map((f) => { const e = fcEval(school, f, overrides[f.key]); return { key: f.key, label: f.label, state: f.state, rollout: f.rollout, plans: f.plans, roles: f.roles, override: overrides[f.key] || '', on: e.on, code: e.code, why: e.why }; });
  const stored = ent.exists ? ent.data() : null; const drift = fcDiff(stored, fcEntitlements(school, features, overrides));
  return { schoolId, name: String(snap.data().name || ''), plan: school.plan, bucket: fcRoll(schoolId), rows, drift, storedAtMs: stored && stored.at && stored.at.toMillis ? stored.at.toMillis() : 0 };
});

// What a change to one feature WOULD do, before it is saved. Nothing is written.
exports.adminFeaturePreview = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const c = fcCleanDraft((request.data || {}).draft); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
  const { features, schools, overridesById, truncated } = await fcLoad(); const before = features.find((f) => f.key === c.feature.key) || null;
  return { key: c.feature.key, isNew: !before, ...fcPreview(schools, overridesById, before, c.feature), truncated };
});

// Compares what each school's app currently reads (entitlements/main) with what the rules give today. Nothing is written.
exports.adminFeatureDrift = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const { features, schools, overridesById, truncated } = await fcLoad();
  const ents = schools.length ? await db.getAll(...schools.map((s) => db.doc('schools/' + s.id + '/entitlements/main'))) : []; const items = [];
  schools.forEach((s, i) => { const d = fcDiff(ents[i].exists ? ents[i].data() : null, fcEntitlements(s, features, overridesById[s.id])); if (!d.same) items.push({ schoolId: s.id, name: s.name, plan: s.plan, ...d }); });
  return { schools: schools.length, features: features.length, drifted: items.length, items: items.slice(0, 100), truncated, now: Date.now() };
});

// Feature change history: every feature-* entry in the audit log, newest first, optionally for one feature key.
exports.adminFeatureHistory = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const key = text((request.data || {}).key, 30); if (key && !/^[a-z][a-z0-9-]{1,29}$/.test(key)) throw new HttpsError('invalid-argument', 'Unknown feature.');
  const snap = await db.collection('platformAudit').where('action', '>=', 'feature-').where('action', '<=', 'feature-~').limit(500).get(); const ms = (v) => (v && v.toMillis ? v.toMillis() : 0);
  const items = snap.docs.map((d) => d.data()).filter((x) => !key || String(x.detail || '').includes('"key":"' + key + '"') || String(x.detail || '').includes(key)).sort((a, b) => ms(b.at) - ms(a.at)).slice(0, 100).map((x) => ({ atMs: ms(x.at), actor: String(x.actorEmail || ''), action: String(x.action || ''), schoolId: String(x.schoolId || ''), reason: String(x.reason || ''), detail: String(x.detail || '').slice(0, 600) }));
  return { items, key };
});

// Saves the entitlements the rules give today for every school that differs (or one named school), and writes one audit entry.
exports.adminFeatureApply = onCall({ memory: '512MiB', timeoutSeconds: 180 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const data = request.data || {};
  const why = checkReason(data.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error); const only = text(data.schoolId, 40); if (only && !NEW_SCHOOL_ID.test(only)) throw new HttpsError('invalid-argument', 'Unknown school.');
  const { features, schools, overridesById, truncated } = await fcLoad(); const pick = only ? schools.filter((s) => s.id === only) : schools; if (only && !pick.length) throw new HttpsError('not-found', 'Unknown school.');
  const ents = pick.length ? await db.getAll(...pick.map((s) => db.doc('schools/' + s.id + '/entitlements/main'))) : []; const todo = [];
  pick.forEach((s, i) => { const computed = fcEntitlements(s, features, overridesById[s.id]); if (!fcDiff(ents[i].exists ? ents[i].data() : null, computed).same) todo.push([s.id, computed]); });
  for (let i = 0; i < todo.length; i += 400) { const batch = db.batch(); for (const [id, e] of todo.slice(i, i + 400)) batch.set(db.doc('schools/' + id + '/entitlements/main'), { ...e, at: Timestamp.now() }); await batch.commit(); }
  await db.doc('platformAudit/' + newEventId('A')).set({ actor: uid, actorEmail: email, action: 'feature-apply', schoolId: only, reason: why.reason, detail: JSON.stringify({ updated: todo.length, checked: pick.length, source: 'server' }), at: Timestamp.now() });
  return { checked: pick.length, updated: todo.length, truncated };
});

// --- domain health rules begin (pure code: no database access, so the unit tests can run it on its own) ---
// Mark 3, batch B6 (SA-061 to SA-064): real DNS and HTTPS certificate checks made from the server, instead of the browser's guess.
const DM_BASES = ['azizschoolmanagementsystem.com', 'azizschoolmanagement.plateria.in']; const DM_WARN_DAYS = 14;
function dmIsPublicIp(ip) {
  const s = String(ip || '').trim().toLowerCase();
  const v4 = s.match(/^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) { const [a, b] = [Number(v4[1]), Number(v4[2])]; if ([v4[1], v4[2], v4[3], v4[4]].some((x) => Number(x) > 255)) return false;
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19))); }
  if (s.includes(':')) return !(s === '::' || s === '::1' || s.startsWith('fe8') || s.startsWith('fe9') || s.startsWith('fea') || s.startsWith('feb') || s.startsWith('fc') || s.startsWith('fd') || s.startsWith('ff') || s.startsWith('::ffff:'));
  return false;
}
const dmTrim = (h) => String(h || '').trim().toLowerCase().replace(/\.$/, '');
function dmDnsVerdict({ host, cnames, a, aaaa, baseA }) {
  const c = (cnames || []).map(dmTrim); const addr = (a || []).map(String); const base = (baseA || []).map(String);
  const ours = (x) => DM_BASES.some((b) => x === b || x.endsWith('.' + b));
  if (c.some(ours)) return { ok: true, kind: 'cname', detail: 'CNAME to ' + c.find(ours) };
  if (addr.length && base.length && addr.some((x) => base.includes(x))) return { ok: true, kind: 'a', detail: 'A record ' + addr.find((x) => base.includes(x)) + ' matches our own address' };
  if (!c.length && !addr.length && !(aaaa || []).length) return { ok: false, kind: 'none', detail: 'No DNS record found for ' + host + ' yet.' };
  return { ok: false, kind: 'wrong', detail: 'It points somewhere else: ' + [...c.map((x) => 'CNAME ' + x), ...addr.map((x) => 'A ' + x)].slice(0, 4).join(', ') + '.' };
}
function dmTlsVerdict(t, nowMs) {
  if (!t || t.reached !== true) return { state: 'unreachable', daysLeft: null, detail: (t && t.error) || 'Could not open a secure connection on port 443.' };
  const days = Number.isFinite(t.validToMs) ? Math.floor((t.validToMs - nowMs) / 86400000) : null;
  if (days !== null && days < 0) return { state: 'expired', daysLeft: days, detail: 'The certificate expired ' + (-days) + ' day(s) ago.' };
  if (t.hostMatches === false) return { state: 'invalid', daysLeft: days, detail: 'The certificate is not issued for this address.' };
  if (t.authorized === false) return { state: 'invalid', daysLeft: days, detail: 'The certificate is not trusted' + (t.error ? ' (' + t.error + ')' : '') + '.' };
  if (days !== null && days <= DM_WARN_DAYS) return { state: 'expiring', daysLeft: days, detail: 'The certificate ends in ' + days + ' day(s).' };
  return { state: 'active', daysLeft: days, detail: days === null ? 'The certificate is valid.' : 'The certificate is valid for ' + days + ' more day(s).' };
}
function dmStatus(dns, tls) { if (!dns.ok) return dns.kind === 'none' ? 'dns-missing' : 'dns-wrong'; if (tls.state === 'active') return 'healthy'; return 'tls-' + tls.state; }
function dmOverview({ requests, map, checks, nowMs }) {
  const rows = []; const inMap = new Set(Object.keys(map || {})); const seen = new Set();
  for (const r of requests || []) { seen.add(r.domain); const c = (checks || {})[r.domain]; const live = r.status === 'verified'; const published = inMap.has(r.domain) && map[r.domain] === r.schoolId;
    let state = 'not-checked'; if (c) state = c.status; const ageDays = c ? Math.floor((nowMs - c.checkedMs) / 86400000) : null; const problems = [];
    if (live && !published) problems.push('Marked verified but not published in the address map.'); if (!live && published) problems.push('Published in the address map but the request is not verified.');
    if (live && !c) problems.push('Never checked from the server.'); if (live && c && c.status !== 'healthy') problems.push(c.detail || state); if (live && c && ageDays > 3) problems.push('Last server check is ' + ageDays + ' days old.');
    rows.push({ domain: r.domain, schoolId: r.schoolId, schoolName: r.schoolName || '', requestId: r.requestId, requestStatus: r.status, published, state, daysLeft: c ? c.daysLeft : null, checkedMs: c ? c.checkedMs : 0, problems }); }
  const orphans = [...inMap].filter((h) => !seen.has(h)).map((h) => ({ domain: h, schoolId: map[h] }));
  const order = (x) => (x.problems.length ? 0 : 1);
  return { rows: rows.sort((a, b) => order(a) - order(b) || String(a.domain).localeCompare(String(b.domain))), orphans, counts: { total: rows.length, problems: rows.filter((x) => x.problems.length).length, healthy: rows.filter((x) => x.state === 'healthy').length, expiring: rows.filter((x) => x.state === 'tls-expiring').length } };
}
// --- domain health rules end ---

// Looks up DNS and the certificate for one address. It only ever connects to a PUBLIC address it has just looked up, on port 443, so a stored name can never be used to reach a private network.
async function probeDomain(host, nowMs) {
  const dns = require('dns').promises; const tlsMod = require('tls'); const attempt = async (fn) => { try { return await fn(); } catch { return []; } };
  const [cnames, a, aaaa, ...baseLists] = await Promise.all([attempt(() => dns.resolveCname(host)), attempt(() => dns.resolve4(host)), attempt(() => dns.resolve6(host)), ...DM_BASES.map((b) => attempt(() => dns.resolve4(b)))]);
  const baseA = [].concat(...baseLists); const dnsV = dmDnsVerdict({ host, cnames, a, aaaa, baseA }); let tlsRaw = { reached: false, error: 'No public address to connect to.' };
  const target = (a || []).find(dmIsPublicIp); if (!target && (a || []).length) tlsRaw = { reached: false, error: 'The name points to a private address, so it was not contacted.' };
  if (target) tlsRaw = await new Promise((resolve) => {
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    try {
      const socket = tlsMod.connect({ host: target, port: 443, servername: host, rejectUnauthorized: false, timeout: 7000 }, () => {
        try { const cert = socket.getPeerCertificate(); const exp = cert && cert.valid_to ? Date.parse(cert.valid_to) : NaN; const mismatch = cert && Object.keys(cert).length ? tlsMod.checkServerIdentity(host, cert) : new Error('no certificate');
          finish({ reached: true, authorized: socket.authorized === true, error: socket.authorizationError ? String(socket.authorizationError).slice(0, 80) : '', validToMs: Number.isFinite(exp) ? exp : NaN, hostMatches: !mismatch, issuer: cert && cert.issuer ? String(cert.issuer.O || cert.issuer.CN || '').slice(0, 60) : '' }); } catch (e) { finish({ reached: false, error: 'Could not read the certificate.' }); }
        socket.end();
      });
      socket.on('error', (e) => finish({ reached: false, error: String((e && e.code) || (e && e.message) || 'error').slice(0, 60) })); socket.on('timeout', () => { finish({ reached: false, error: 'Timed out.' }); socket.destroy(); });
    } catch (e) { finish({ reached: false, error: 'Could not connect.' }); }
  });
  const tlsV = dmTlsVerdict(tlsRaw, nowMs);
  return { host, checkedMs: nowMs, status: dmStatus(dnsV, tlsV), dns: dnsV, tls: { ...tlsV, issuer: tlsRaw.issuer || '', validToMs: Number.isFinite(tlsRaw.validToMs) ? tlsRaw.validToMs : 0 }, detail: dnsV.ok ? tlsV.detail : dnsV.detail, daysLeft: tlsV.daysLeft };
}
const dmSave = (r, schoolId, requestId) => db.doc('platformDomainChecks/' + r.host).set({ host: r.host, schoolId, requestId, checkedMs: r.checkedMs, status: r.status, detail: r.detail, daysLeft: r.daysLeft, dns: r.dns, tls: r.tls });

// Checks one school's domain request from the server and saves the result for the overview. It changes nothing on the school or the request.
exports.adminDomainCheck = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const d = request.data || {}; const schoolId = text(d.schoolId, 40); const requestId = text(d.requestId, 60);
  if (!NEW_SCHOOL_ID.test(schoolId) || !requestId || requestId.includes('/')) throw new HttpsError('invalid-argument', 'Unknown domain request.');
  const snap = await db.doc('schools/' + schoolId + '/domainRequests/' + requestId).get(); if (!snap.exists) throw new HttpsError('not-found', 'Unknown domain request.');
  const host = dmTrim(snap.data().domain); if (!DOMAIN_NAME.test(host)) throw new HttpsError('failed-precondition', 'The stored address is not a valid domain name.');
  const r = await probeDomain(host, Date.now()); await dmSave(r, schoolId, requestId); return r;
});

// Every domain request of every school with its last server check, and the problems found.
exports.adminDomainOverview = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now();
  const [sch, mapSnap] = await Promise.all([db.collection('schools').limit(501).get(), db.collection('domainMap').limit(1001).get()]);
  const requests = []; await Promise.all(sch.docs.slice(0, 500).map(async (s) => { const q = await db.collection('schools/' + s.id + '/domainRequests').get(); for (const d of q.docs) { const x = d.data(); if (DOMAIN_NAME.test(dmTrim(x.domain))) requests.push({ domain: dmTrim(x.domain), schoolId: s.id, schoolName: String(s.data().name || ''), requestId: d.id, status: String(x.status || '') }); } }));
  const map = {}; for (const d of mapSnap.docs) map[d.id] = d.data().schoolId; const checks = {}; const hosts = [...new Set(requests.map((r) => r.domain))];
  if (hosts.length) { const got = await db.getAll(...hosts.map((h) => db.doc('platformDomainChecks/' + h))); got.forEach((g, i) => { if (g.exists) checks[hosts[i]] = g.data(); }); }
  return { ...dmOverview({ requests, map, checks, nowMs }), truncated: sch.size > 500 || mapSnap.size > 1000, now: nowMs };
});

// Every night: re-check up to 40 published addresses, oldest check first, so an expiring certificate or a changed DNS record shows up on the overview before visitors see it.
exports.domainWatch = onSchedule({ schedule: '20 5 * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 300 }, async () => {
  const nowMs = Date.now(); const map = await db.collection('domainMap').limit(1001).get(); const items = map.docs.map((d) => ({ host: d.id, schoolId: d.data().schoolId }));
  const got = items.length ? await db.getAll(...items.map((i) => db.doc('platformDomainChecks/' + i.host))) : []; const age = (g) => (g.exists ? Number(g.data().checkedMs) || 0 : 0);
  const todo = items.map((i, n) => ({ ...i, at: age(got[n]) })).sort((a, b) => a.at - b.at).slice(0, 40); let done = 0;
  for (const i of todo) { try { await dmSave(await probeDomain(i.host, Date.now()), i.schoolId, ''); done++; } catch (e) { logger.warn('domain check failed', i.host, String((e && e.message) || e).slice(0, 80)); } }
  logger.info('domain watch', done, nowMs);
});

// --- theme market rules begin (pure code: no database access, so the unit tests can run it on its own) ---
// Mark 3, batch B7 (SA-067 to SA-072): marketplace themes made on the server. The old Themes screen writes from the browser with no checks; these rules
// validate a theme, judge how readable it is, describe what changed between versions, and decide who may be given a premium theme.
const TM_MAX = 12; const TM_HEX = /^#[0-9a-fA-F]{6}$/; const TM_KEY = /^mk-[a-z0-9]{3,12}$/;
const tmLum = (hex) => { const c = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const tmContrast = (a, b) => { const x = tmLum(a); const y = tmLum(b); return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100; };
// The school page darkens the main colour by a quarter for its top bar; the preview must show the same colour.
const tmDim = (hex) => '#' + [1, 3, 5].map((at) => Math.round(parseInt(hex.slice(at, at + 2), 16) * 0.75).toString(16).padStart(2, '0')).join('');
function tmClean(d) {
  const x = d || {}; const label = typeof x.label === 'string' ? x.label.replace(/\s+/g, ' ').trim() : '';
  if (label.length < 1 || label.length > 40) return { ok: false, error: 'The theme name is 1 to 40 characters.' };
  if (/[\u0000-\u001f\u007f]/.test(label)) return { ok: false, error: 'The theme name has characters that are not allowed.' };
  const colours = {}; for (const k of ['navy', 'ivory', 'gold']) { if (typeof x[k] !== 'string' || !TM_HEX.test(x[k])) return { ok: false, error: 'The ' + (k === 'navy' ? 'main' : k === 'ivory' ? 'background' : 'accent') + ' colour must be a six-digit hex colour such as #0b1f3a.' }; colours[k] = x[k].toLowerCase(); }
  if (x.premium !== undefined && typeof x.premium !== 'boolean') return { ok: false, error: 'Premium is yes or no.' };
  return { ok: true, theme: { label, navy: colours.navy, ivory: colours.ivory, gold: colours.gold, premium: x.premium === true } };
}
function tmCheck(t) {
  if (!t || !TM_HEX.test(String(t.navy)) || !TM_HEX.test(String(t.ivory)) || !TM_HEX.test(String(t.gold))) return { ratios: {}, problems: ['The saved colours are not valid hex colours.'], warnings: [] };
  const ratios = { text: tmContrast(t.navy, t.ivory), accent: tmContrast(t.gold, t.ivory), accentOnMain: tmContrast(t.gold, t.navy) }; const problems = []; const warnings = [];
  if (ratios.text < 3) problems.push('The main colour on the background is too hard to read (contrast ' + ratios.text + ' to 1, at least 3 is needed). Use a darker main colour or a lighter background.');
  else if (ratios.text < 4.5) warnings.push('The main colour on the background is readable but weak (contrast ' + ratios.text + ' to 1; 4.5 is comfortable for body text).');
  if (ratios.accent < 3) warnings.push('The accent colour is hard to see on the background (contrast ' + ratios.accent + ' to 1), so highlights and links may fade.');
  if (ratios.accentOnMain < 3) warnings.push('The accent colour is hard to see on the main colour (contrast ' + ratios.accentOnMain + ' to 1), so headings in accent colour may fade.');
  return { ratios, problems, warnings };
}
function tmClash(items, entry) {
  const problems = []; const warnings = []; const other = (items || []).filter((i) => i && i.key !== entry.key);
  if (other.some((i) => String(i.label || '').toLowerCase() === entry.label.toLowerCase())) problems.push('Another marketplace theme already has this name.');
  const same = other.find((i) => String(i.navy).toLowerCase() === entry.navy && String(i.ivory).toLowerCase() === entry.ivory && String(i.gold).toLowerCase() === entry.gold);
  if (same) warnings.push('The colours are exactly the same as "' + String(same.label || same.key) + '".');
  return { problems, warnings };
}
function tmChanges(prev, next) {
  if (!prev) return ['new theme']; const out = []; for (const k of ['label', 'navy', 'ivory', 'gold']) if (String(prev[k] || '').toLowerCase() !== String(next[k] || '').toLowerCase()) out.push(k); if ((prev.premium === true) !== (next.premium === true)) out.push('premium'); return out;
}
const tmNextVersion = (item, rows) => Math.max(Number(item && item.version) || 0, ...rows.map((r) => Number(r.version) || 0)) + 1;
const tmPremiumOk = (ent) => !(ent && Array.isArray(ent.off) && ent.off.includes('premium-themes'));
// rows: one per school, { id, name, theme, premiumOk }. Which schools use each marketplace theme.
function tmUse(rows) {
  const use = {}; for (const r of rows) { if (!TM_KEY.test(String(r.theme))) continue; const u = use[r.theme] || (use[r.theme] = { count: 0, names: [] }); u.count++; if (u.names.length < 8) u.names.push(r.name || r.id); } return use;
}
// Schools wearing a theme they should not: one that has been removed (the page falls back to the default colours), or a premium theme without Premium themes.
function tmProblems(rows, items) {
  const out = []; for (const r of rows) {
    if (!TM_KEY.test(String(r.theme))) continue; const item = (items || []).find((i) => i && i.key === r.theme);
    if (!item) out.push({ schoolId: r.id, name: r.name, theme: r.theme, kind: 'removed' }); else if (item.premium === true && r.premiumOk !== true) out.push({ schoolId: r.id, name: r.name, theme: r.theme, label: String(item.label || ''), kind: 'premium-off' });
  } return out;
}
function tmAssign(theme, items, premiumOk) {
  if (typeof theme !== 'string') return { ok: false, error: 'Choose a theme.' }; if (THEME_KEYS.includes(theme)) return { ok: true };
  if (!TM_KEY.test(theme)) return { ok: false, error: 'That is not a known theme.' }; const item = (items || []).find((i) => i && i.key === theme);
  if (!item) return { ok: false, error: 'That marketplace theme is not published.' };
  if (item.premium === true && premiumOk !== true) return { ok: false, error: 'This is a premium theme and the school\'s plan does not include Premium themes.' }; return { ok: true };
}
// --- theme market rules end ---

const tmNewKey = (items) => { for (let n = 0; n < 20; n++) { const k = 'mk-' + nodeCrypto.randomBytes(4).toString('hex').slice(0, 6); if (!items.some((i) => i.key === k)) return k; } throw new HttpsError('aborted', 'Try again.'); };
const tmItems = (snap) => (snap.exists && Array.isArray(snap.data().items) ? snap.data().items.filter((i) => i && typeof i.key === 'string') : []);
const tmLoad = async () => {
  const [market, sch] = await Promise.all([db.doc('platformConfig/marketplace').get(), db.collection('schools').limit(501).get()]); const items = tmItems(market);
  const docs = sch.docs.slice(0, 500).filter((d) => d.data().archived !== true);
  const [ex, en] = docs.length ? await Promise.all([db.getAll(...docs.map((d) => db.doc('schools/' + d.id + '/site/extras'))), db.getAll(...docs.map((d) => db.doc('schools/' + d.id + '/entitlements/main')))]) : [[], []];
  const rows = docs.map((d, i) => ({ id: d.id, name: String(d.data().name || ''), theme: ex[i].exists ? String(ex[i].data().theme || '') : '', premiumOk: tmPremiumOk(en[i].exists ? en[i].data() : null) }));
  return { items, rows, truncated: sch.size > 500 };
};
const tmShow = (i) => ({ key: i.key, label: String(i.label || ''), navy: String(i.navy || ''), ivory: String(i.ivory || ''), gold: String(i.gold || ''), premium: i.premium === true, version: Number(i.version) || 1 });

// Every marketplace theme with its readability check and how many schools use it, plus the schools wearing a theme they should not.
exports.adminThemeList = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const { items, rows, truncated } = await tmLoad(); const use = tmUse(rows);
  return { limit: TM_MAX, items: items.map((i) => ({ ...tmShow(i), check: tmCheck(i), schools: (use[i.key] || {}).count || 0, names: (use[i.key] || {}).names || [] })), problems: tmProblems(rows, items).slice(0, 100), schools: rows.length, truncated };
});

// What publishing or updating a theme would do: the checks, the top-bar colour the school page will use, and who is affected. Nothing is written.
exports.adminThemePreview = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const d = (request.data || {}).draft || {}; const c = tmClean(d); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
  const wanted = text(d.key, 20); if (wanted && !TM_KEY.test(wanted)) throw new HttpsError('invalid-argument', 'That is not a marketplace theme.');
  const { items, rows } = await tmLoad(); const existing = wanted ? items.find((i) => i.key === wanted) : null; if (wanted && !existing) throw new HttpsError('not-found', 'This theme is not in the marketplace (it may have been removed).');
  const entry = { key: wanted, ...c.theme }; const check = tmCheck(entry); const clash = tmClash(items, entry); const using = rows.filter((r) => existing && r.theme === existing.key);
  const hist = existing ? await db.collection('themeHistory').where('themeKey', '==', existing.key).get() : null;
  return { theme: c.theme, dim: tmDim(c.theme.navy), ratios: check.ratios, problems: [...check.problems, ...clash.problems, ...(!existing && items.length >= TM_MAX ? ['Twelve themes are published. Remove one first.'] : [])], warnings: [...check.warnings, ...clash.warnings],
    isNew: !existing, version: existing ? tmNextVersion(existing, hist.docs.map((x) => x.data())) : 1, changes: tmChanges(existing, entry), usedBy: using.length, wouldLosePremium: existing && c.theme.premium && existing.premium !== true ? using.filter((r) => r.premiumOk !== true).length : 0 };
});

// Publishes a new theme, or saves a new version of one. The check, the version number, the history entry and the audit entry are written together.
exports.adminThemeSave = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const data = request.data || {}; const why = checkReason(data.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  const draft = data.draft || {}; const c = tmClean(draft); if (!c.ok) throw new HttpsError('invalid-argument', c.error); const wanted = text(draft.key, 20); if (wanted && !TM_KEY.test(wanted)) throw new HttpsError('invalid-argument', 'That is not a marketplace theme.');
  if (wanted && !Number.isInteger(data.expectedVersion)) throw new HttpsError('invalid-argument', 'Reload the theme and try again.');
  return db.runTransaction(async (tx) => {
    const items = tmItems(await tx.get(db.doc('platformConfig/marketplace'))); const existing = wanted ? items.find((i) => i.key === wanted) : null;
    if (wanted && !existing) throw new HttpsError('not-found', 'This theme is not in the marketplace (it may have been removed).');
    if (!existing && items.length >= TM_MAX) throw new HttpsError('failed-precondition', 'Remove a theme first. Twelve is the limit.');
    if (existing && (Number(existing.version) || 1) !== data.expectedVersion) throw new HttpsError('aborted', 'This theme changed after you opened it. Reload and try again.');
    const key = existing ? existing.key : tmNewKey(items); const entry = { key, ...c.theme }; const check = tmCheck(entry); const clash = tmClash(items, entry); const problems = [...check.problems, ...clash.problems];
    if (problems.length) throw new HttpsError('invalid-argument', problems.join(' '));
    const hist = existing ? await tx.get(db.collection('themeHistory').where('themeKey', '==', key)) : null; const version = existing ? tmNextVersion(existing, hist.docs.map((x) => x.data())) : 1; entry.version = version;
    tx.set(db.doc('platformConfig/marketplace'), { items: existing ? items.map((i) => (i.key === key ? entry : i)) : [...items, entry] });
    tx.set(db.doc('themeHistory/' + newEventId('T')), { themeKey: key, label: entry.label, navy: entry.navy, ivory: entry.ivory, gold: entry.gold, premium: entry.premium, version, by: uid, at: Timestamp.now() });
    accessAudit(tx, uid, email, existing ? 'theme-update' : 'theme-publish', '', why.reason, { theme: key, label: entry.label, version, changes: tmChanges(existing, entry) });
    return { key, version, warnings: [...check.warnings, ...clash.warnings] };
  });
});

// Puts a theme back to the colours of an earlier version. It is saved as a NEW version, so the history is never rewritten.
exports.adminThemeRollback = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const data = request.data || {}; const why = checkReason(data.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  const key = text(data.key, 20); if (!TM_KEY.test(key) || !Number.isInteger(data.version)) throw new HttpsError('invalid-argument', 'Choose a theme version.');
  return db.runTransaction(async (tx) => {
    const items = tmItems(await tx.get(db.doc('platformConfig/marketplace'))); const existing = items.find((i) => i.key === key); if (!existing) throw new HttpsError('not-found', 'This theme is not in the marketplace. A removed theme has to be created again.');
    const hist = (await tx.get(db.collection('themeHistory').where('themeKey', '==', key))).docs.map((x) => x.data()); const target = hist.find((r) => r.version === data.version);
    if (!target || target.removed === true) throw new HttpsError('not-found', 'That version is not available.');
    const c = tmClean({ label: target.label, navy: target.navy, ivory: target.ivory, gold: target.gold, premium: target.premium === true }); if (!c.ok) throw new HttpsError('failed-precondition', 'That version has colours that are no longer valid.');
    const entry = { key, ...c.theme }; const clash = tmClash(items, entry); if (clash.problems.length) throw new HttpsError('failed-precondition', clash.problems.join(' '));
    const version = tmNextVersion(existing, hist); entry.version = version;
    tx.set(db.doc('platformConfig/marketplace'), { items: items.map((i) => (i.key === key ? entry : i)) });
    tx.set(db.doc('themeHistory/' + newEventId('T')), { themeKey: key, label: entry.label, navy: entry.navy, ivory: entry.ivory, gold: entry.gold, premium: entry.premium, version, by: uid, at: Timestamp.now() });
    accessAudit(tx, uid, email, 'theme-rollback', '', why.reason, { theme: key, label: entry.label, version, restoredFrom: data.version, changes: tmChanges(existing, entry) });
    return { key, version, restoredFrom: data.version };
  });
});

// Takes a theme out of the marketplace. A school page that still names it falls back to the default colours, so the schools affected are returned.
exports.adminThemeRemove = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const data = request.data || {}; const why = checkReason(data.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  const key = text(data.key, 20); if (!TM_KEY.test(key)) throw new HttpsError('invalid-argument', 'Choose a theme.');
  const out = await db.runTransaction(async (tx) => {
    const items = tmItems(await tx.get(db.doc('platformConfig/marketplace'))); const existing = items.find((i) => i.key === key); if (!existing) throw new HttpsError('not-found', 'This theme is not in the marketplace.');
    const hist = (await tx.get(db.collection('themeHistory').where('themeKey', '==', key))).docs.map((x) => x.data()); const version = tmNextVersion(existing, hist); const s = tmShow(existing);
    tx.set(db.doc('platformConfig/marketplace'), { items: items.filter((i) => i.key !== key) });
    tx.set(db.doc('themeHistory/' + newEventId('T')), { themeKey: key, label: s.label, navy: s.navy, ivory: s.ivory, gold: s.gold, premium: s.premium, version, removed: true, by: uid, at: Timestamp.now() });
    accessAudit(tx, uid, email, 'theme-remove', '', why.reason, { theme: key, label: s.label, version }); return { key, version };
  });
  const { rows } = await tmLoad(); const affected = rows.filter((r) => r.theme === key); return { ...out, affectedCount: affected.length, affected: affected.slice(0, 50).map((r) => ({ id: r.id, name: r.name })) };
});

// Sets the theme of ONE school. A premium theme is refused when the school's plan does not include Premium themes.
exports.adminThemeAssign = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const data = request.data || {}; const why = checkReason(data.reason);
  if (!why.ok) throw new HttpsError('invalid-argument', why.error); const schoolId = text(data.schoolId, 40); if (!NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
  const theme = text(data.theme, 40);
  return db.runTransaction(async (tx) => {
    const [school, ent, market, extras] = await Promise.all([tx.get(db.doc('schools/' + schoolId)), tx.get(db.doc('schools/' + schoolId + '/entitlements/main')), tx.get(db.doc('platformConfig/marketplace')), tx.get(db.doc('schools/' + schoolId + '/site/extras'))]);
    if (!school.exists) throw new HttpsError('not-found', 'Unknown school.'); const verdict = tmAssign(theme, tmItems(market), tmPremiumOk(ent.exists ? ent.data() : null)); if (!verdict.ok) throw new HttpsError('failed-precondition', verdict.error);
    const old = extras.exists ? extras.data() : {}; tx.set(db.doc('schools/' + schoolId + '/site/extras'), { ...old, theme });
    accessAudit(tx, uid, email, 'theme-assign', schoolId, why.reason, { before: String(old.theme || ''), after: theme }); return { schoolId, before: String(old.theme || ''), after: theme };
  });
});

// The versions of one theme, newest first, with what changed in each.
exports.adminThemeHistory = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const key = text((request.data || {}).key, 20); if (!TM_KEY.test(key)) throw new HttpsError('invalid-argument', 'Choose a theme.');
  const [snap, market] = await Promise.all([db.collection('themeHistory').where('themeKey', '==', key).limit(300).get(), db.doc('platformConfig/marketplace').get()]); const live = tmItems(market).find((i) => i.key === key); const ms = (v) => (v && v.toMillis ? v.toMillis() : 0);
  const rows = snap.docs.map((d) => d.data()).sort((a, b) => (Number(a.version) || 0) - (Number(b.version) || 0)); let prev = null; const out = [];
  for (const r of rows) { out.push({ version: Number(r.version) || 0, label: String(r.label || ''), navy: String(r.navy || ''), ivory: String(r.ivory || ''), gold: String(r.gold || ''), premium: r.premium === true, removed: r.removed === true, by: String(r.by || '').slice(0, 8), atMs: ms(r.at), changes: prev ? tmChanges(prev, r) : ['first version'] }); prev = r; }
  return { key, live: live ? tmShow(live) : null, versions: out.reverse() };
});

// --- storage rules begin (pure code: no database access, so the unit tests can run it on its own) ---
// Mark 3, batch B8 (SA-081 to SA-088): what each school really stores, counted from the files in Cloud Storage, set against what the school is allowed.
// Warning levels match the Storage screen: 80% getting full, 90% warning, 100% over the limit.
const SM_MB = 1048576; const SM_STALE_MS = 7 * 86400000; const SM_MAX_MB = 10000000; const SM_FILE_CAP = 5000;
const smDay = (ms) => new Date(ms + 330 * 60000).toISOString().slice(0, 10);
const smMb = (bytes) => Math.round((Number(bytes) || 0) / SM_MB * 100) / 100;
const smMbText = (mb) => (mb >= 1024 && mb % 1024 === 0 ? mb / 1024 + ' GB' : mb + ' MB');
// files: what Cloud Storage lists, { name, size }. Counts the bytes under one prefix and groups them by the folder just below it.
function smSummarise(files, prefix) {
  let bytes = 0; let count = 0; const folders = {};
  for (const f of files || []) {
    const name = String((f && f.name) || ''); if (!name.startsWith(prefix) || name.endsWith('/')) continue;
    const size = Math.max(0, Number(f.size) || 0); const rest = name.slice(prefix.length); const folder = rest.includes('/') ? rest.split('/')[0] : '(root)';
    bytes += size; count++; if (!folders[folder] && Object.keys(folders).length >= 20) continue; const x = folders[folder] || (folders[folder] = { bytes: 0, files: 0 }); x.bytes += size; x.files++;
  }
  return { bytes, files: count, folders };
}
function smLevel(usedMb, limitMb) {
  if (!(limitMb > 0)) return { level: 'none', pct: 0 }; const pct = Math.round(usedMb / limitMb * 100);
  return { level: pct >= 100 ? 'over' : pct >= 90 ? 'high' : pct >= 80 ? 'warn' : 'ok', pct };
}
// Reported is what the school's own app says. Measured is counted from the real files. A difference of under 1 MB, or 10% or less, is not a mismatch.
function smReconcile(reportedMb, measuredMb) {
  if (measuredMb === null || measuredMb === undefined) return { state: 'not-measured', diffMb: 0 };
  const diff = Math.round((measuredMb - reportedMb) * 100) / 100; const base = Math.max(measuredMb, reportedMb);
  if (Math.abs(diff) < 1 || (base > 0 && Math.abs(diff) / base <= 0.1)) return { state: 'match', diffMb: diff };
  return { state: diff > 0 ? 'more-stored-than-reported' : 'less-stored-than-reported', diffMb: diff };
}
// s: { id, name, plan, limitMb, reportedMb, checkedMb, m }, where m is the saved measurement or null. The real count wins over a typed-in figure; the larger of it and the reported figure is used.
function smRow(s, nowMs) {
  const m = s.m || null; const measuredMb = m ? smMb(m.bytes) : null; const reported = Number(s.reportedMb) || 0; const checked = s.checkedMb === null || s.checkedMb === undefined ? null : Number(s.checkedMb) || 0;
  let usedMb; let source;
  if (measuredMb !== null) { usedMb = Math.max(reported, measuredMb); source = measuredMb >= reported ? 'measured' : 'reported'; } else if (checked !== null && checked > reported) { usedMb = checked; source = 'typed'; } else { usedMb = reported; source = reported > 0 ? 'reported' : 'none'; }
  const lv = smLevel(usedMb, s.limitMb); const measuredMs = m ? Number(m.measuredMs) || 0 : 0;
  return { schoolId: s.id, name: s.name, plan: s.plan || '', limitMb: s.limitMb || 0, reportedMb: reported, measuredMb, backupMb: m ? smMb(m.backupBytes) : 0, usedMb: Math.round(usedMb * 100) / 100, source, pct: lv.pct, level: lv.level,
    reconcile: smReconcile(reported, measuredMb), measuredMs, stale: !measuredMs || nowMs - measuredMs > SM_STALE_MS, truncated: !!(m && m.truncated), changed: !!(m && m.prevLevel && m.prevLevel !== lv.level), prevLevel: m && m.prevLevel ? m.prevLevel : '', folders: m && m.folders ? m.folders : {} };
}
const SM_RANK = { over: 4, high: 3, warn: 2, ok: 1, none: 0 };
function smTotals(rows, bucketBytes) {
  const t = { schools: rows.length, allocatedMb: 0, usedMb: 0, measuredMb: 0, backupMb: 0, over: 0, high: 0, warn: 0, notMeasured: 0, stale: 0, mismatched: 0 };
  for (const r of rows) { t.allocatedMb += r.limitMb; t.usedMb += r.usedMb; t.measuredMb += r.measuredMb || 0; t.backupMb += r.backupMb; if (r.level === 'over') t.over++; else if (r.level === 'high') t.high++; else if (r.level === 'warn') t.warn++; if (r.measuredMb === null) t.notMeasured++; else if (r.stale) t.stale++; if (r.reconcile.state !== 'match' && r.reconcile.state !== 'not-measured') t.mismatched++; }
  for (const k of ['allocatedMb', 'usedMb', 'measuredMb', 'backupMb']) t[k] = Math.round(t[k] * 100) / 100; const bucketMb = smMb(bucketBytes);
  t.bucketMb = bucketMb; t.unaccountedMb = bucketMb > 0 ? Math.round((bucketMb - t.measuredMb - t.backupMb) * 100) / 100 : null; return t;
}
const smSort = (rows) => rows.slice().sort((a, b) => SM_RANK[b.level] - SM_RANK[a.level] || b.pct - a.pct || String(a.name).localeCompare(String(b.name)));
// Retention is a published policy. This only works out what it WOULD cover; nothing is deleted.
const rtDefaults = { selfieDays: 365, visitorDays: 365, messageDays: 730, archivedSchoolDays: 365 };
function rtPolicy(p) { const out = { ...rtDefaults }; for (const k of Object.keys(rtDefaults)) { const v = p && p[k]; if (Number.isInteger(v) && v >= 1 && v <= 3650) out[k] = v; } return out; }
const rtOlderDay = (nowMs, days) => smDay(nowMs - (days + 1) * 86400000);
function rtArchived(schools, days, nowMs) {
  const cutoff = smDay(nowMs - days * 86400000); const out = [];
  for (const s of schools) { if (s.archived !== true) continue; const on = typeof s.archivedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.archivedOn) ? s.archivedOn : ''; const age = on ? Math.floor((Date.parse(smDay(nowMs)) - Date.parse(on)) / 86400000) : null; out.push({ schoolId: s.id, name: s.name, archivedOn: on, ageDays: age, eligible: on !== '' && on <= cutoff }); }
  return out.sort((a, b) => (b.ageDays === null ? -1 : b.ageDays) - (a.ageDays === null ? -1 : a.ageDays));
}
// --- storage rules end ---

// Counts what is stored for one school: its own files, and its nightly backups (which do not count against its allowance).
async function smProbe(schoolId) {
  const bucket = getStorage().bucket();
  const list = async (prefix) => { const [files] = await bucket.getFiles({ prefix, maxResults: SM_FILE_CAP + 1, autoPaginate: false }); return { files: files.slice(0, SM_FILE_CAP).map((f) => ({ name: f.name, size: f.metadata && f.metadata.size })), truncated: files.length > SM_FILE_CAP }; };
  const own = await list('schools/' + schoolId + '/'); const back = await list('backups/' + schoolId + '/');
  const a = smSummarise(own.files, 'schools/' + schoolId + '/'); const b = smSummarise(back.files, 'backups/' + schoolId + '/');
  return { bytes: a.bytes, files: a.files, folders: a.folders, backupBytes: b.bytes, backupFiles: b.files, truncated: own.truncated || back.truncated };
}
const smSchoolRow = (id, d, billing, usage, m, nowMs) => smRow({ id, name: String(d.name || ''), plan: billing ? String(billing.plan || '') : '', limitMb: billing ? Number(billing.storageMb) || 0 : 0, reportedMb: usage ? Number(usage.storageMb) || 0 : 0, checkedMb: billing && billing.storageCheckedMb !== undefined ? billing.storageCheckedMb : null, m }, nowMs);
// Writes the storage warning into the school's inbox and keeps a copy in the platform message log (same shape as the automatic payment reminders).
async function smWarnSchool(schoolId, row, nowMs) {
  const full = row.level === 'over'; const title = full ? 'Your storage is full' : row.level === 'high' ? 'Your storage is almost full' : 'Your storage is getting full';
  const body = 'Your school has used ' + row.pct + '% of its storage allowance (' + row.usedMb + ' of ' + row.limitMb + ' MB).' + (full ? ' New files may be refused until space is freed or the allowance is raised.' : ' Please delete files you no longer need or ask AZIZ support for more storage.');
  const id = 'M-STOR-' + row.level.toUpperCase() + '-' + smDay(nowMs).replace(/-/g, '');
  const msgId = id + '-' + schoolId.slice(0, 20); // the inbox copy uses the same id, so Delivery tracking can find it
  await db.doc('platformMessages/' + msgId).set({ kind: 'storage', title, body, audience: 'Automatic storage warning', recipients: [schoolId], by: 'system', at: Timestamp.fromMillis(nowMs) });
  await db.doc('schools/' + schoolId + '/platformInbox/' + msgId).set({ kind: 'storage', title, body, at: Timestamp.fromMillis(nowMs) });
}
// Counts one school, saves the count, and remembers the level it had before so a change can be shown.
async function smMeasureOne(schoolId, nowMs) {
  const [school, billing, usage, old] = await Promise.all([db.doc('schools/' + schoolId).get(), db.doc('schools/' + schoolId + '/billing/main').get(), db.doc('schools/' + schoolId + '/usage/main').get(), db.doc('platformStorage/' + schoolId).get()]);
  if (!school.exists) throw new HttpsError('not-found', 'Unknown school.'); const p = await smProbe(schoolId); const was = old.exists ? old.data() : {};
  const m = { ...p, measuredMs: nowMs }; const row = smSchoolRow(schoolId, school.data(), billing.exists ? billing.data() : null, usage.exists ? usage.data() : null, m, nowMs);
  const doc = { ...p, measuredMs: nowMs, level: row.level, prevLevel: was.level && was.level !== row.level ? was.level : (was.prevLevel || ''), levelMs: was.level && was.level !== row.level ? nowMs : (was.levelMs || nowMs) };
  // A school that reaches 80, 90 or 100 percent of its allowance is told once per level in its inbox (SA-084). Falling back below a level lets it be told again later.
  const told = String(was.notifiedLevel || ''); const rankNow = SM_RANK[row.level] || 0; const rankTold = SM_RANK[told] || 0; let notified = rankNow >= 2 ? (rankNow < rankTold ? row.level : told) : '';
  if (rankNow >= 2 && rankNow > rankTold) { try { await smWarnSchool(schoolId, row, nowMs); notified = row.level; } catch (e) { notified = told; logger.warn('storage warning not sent', schoolId, String((e && e.message) || e).slice(0, 200)); } }
  doc.notifiedLevel = notified;
  await db.doc('platformStorage/' + schoolId).set(doc);
  // Upload blocking (SA-085): the Storage rules compare the school's plan allowance with usage/main.storageMb, so the real count is copied there on every count. The school's own files are never deleted; only new uploads are refused once it is over.
  let usageNow = usage.exists ? usage.data() : null;
  const realMb = Math.round(smMb(p.bytes) * 100) / 100;
  if (billing.exists && !p.truncated && Math.abs((Number(usageNow && usageNow.storageMb) || 0) - realMb) >= 0.01) {
    try { await db.doc('schools/' + schoolId + '/usage/main').set({ storageMb: realMb }, { merge: true }); usageNow = { ...(usageNow || {}), storageMb: realMb }; } catch (e) { logger.warn('storage usage sync failed', schoolId, String((e && e.message) || e).slice(0, 200)); }
  }
  return smSchoolRow(schoolId, school.data(), billing.exists ? billing.data() : null, usageNow, doc, nowMs);
}
const smLoadSchools = async () => {
  const sch = await db.collection('schools').limit(501).get(); const docs = sch.docs.slice(0, 500);
  const refs = (suffix) => docs.map((d) => db.doc('schools/' + d.id + suffix)); const [bill, use, meas] = docs.length ? await Promise.all([db.getAll(...refs('/billing/main')), db.getAll(...refs('/usage/main')), db.getAll(...docs.map((d) => db.doc('platformStorage/' + d.id)))]) : [[], [], []];
  return { docs, bill, use, meas, truncated: sch.size > 500 };
};

// Every school's allowance, reported use, measured use, level and reconciliation, with the storage requests waiting. Nothing is written.
exports.adminStorageOverview = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const { docs, bill, use, meas, truncated } = await smLoadSchools();
  const [usageJob, reqs] = await Promise.all([db.doc('platformJobs/usage').get(), db.collection('storageRequests').where('status', '==', 'pending').limit(200).get()]);
  const rows = []; docs.forEach((d, i) => { const x = d.data(); if (x.archived === true || !bill[i].exists) return; rows.push(smSchoolRow(d.id, x, bill[i].data(), use[i].exists ? use[i].data() : null, meas[i].exists ? meas[i].data() : null, nowMs)); });
  const days = usageJob.exists && usageJob.data().ok ? (usageJob.data().days || []).filter((x) => Number(x.storageBytes) > 0).sort((a, b) => String(a.date).localeCompare(String(b.date))) : []; const bucketBytes = days.length ? Number(days[days.length - 1].storageBytes) : 0;
  return { rows: smSort(rows).slice(0, 300), totals: smTotals(rows, bucketBytes), requests: reqs.docs.map((d) => { const r = d.data(); return { id: d.id, schoolId: String(r.schoolId || ''), mb: Number(r.mb) || 0, note: String(r.note || '').slice(0, 300), createdOn: String(r.createdOn || '') }; }), truncated, now: nowMs };
});

// Counts the real files of one school (or of the 25 schools measured longest ago) and saves the result.
exports.adminStorageMeasure = onCall({ memory: '512MiB', timeoutSeconds: 300 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const only = text((request.data || {}).schoolId, 40); if (only && !NEW_SCHOOL_ID.test(only)) throw new HttpsError('invalid-argument', 'Unknown school.');
  if (only) return { rows: [await smMeasureOne(only, nowMs)] };
  const { docs, meas } = await smLoadSchools(); const todo = docs.map((d, i) => ({ id: d.id, at: meas[i].exists ? Number(meas[i].data().measuredMs) || 0 : 0, archived: d.data().archived === true })).filter((x) => !x.archived).sort((a, b) => a.at - b.at).slice(0, 25);
  const rows = []; for (const t of todo) { try { rows.push(await smMeasureOne(t.id, nowMs)); } catch (e) { logger.warn('storage measure failed', t.id, String((e && e.message) || e).slice(0, 200)); } } return { rows, asked: todo.length };
});

// Every night: count the files of up to 60 schools, oldest count first, so the overview and the warnings are never stale for long.
exports.storageWatch = onSchedule({ schedule: '50 4 * * *', timeZone: 'Asia/Kolkata', memory: '512MiB', timeoutSeconds: 540 }, async () => {
  const nowMs = Date.now(); const { docs, meas } = await smLoadSchools(); const todo = docs.map((d, i) => ({ id: d.id, at: meas[i].exists ? Number(meas[i].data().measuredMs) || 0 : 0, archived: d.data().archived === true })).filter((x) => !x.archived).sort((a, b) => a.at - b.at).slice(0, 60); let done = 0;
  for (const t of todo) { try { await smMeasureOne(t.id, Date.now()); done++; } catch (e) { logger.warn('storage watch failed', t.id, String((e && e.message) || e).slice(0, 200)); } } logger.info('storage watch', done, nowMs);
});

// Sets the storage allowance of ONE school. Setting it below what the school already uses needs a second, explicit confirmation.
exports.adminStorageAllocate = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const data = request.data || {}; const why = checkReason(data.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  const schoolId = text(data.schoolId, 40); if (!NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.'); const mb = data.storageMb; if (!Number.isInteger(mb) || mb < 0 || mb > SM_MAX_MB) throw new HttpsError('invalid-argument', 'The allowance is a whole number of MB from 0 to ' + SM_MAX_MB + '.');
  return db.runTransaction(async (tx) => {
    const [bill, use, meas] = await Promise.all([tx.get(db.doc('schools/' + schoolId + '/billing/main')), tx.get(db.doc('schools/' + schoolId + '/usage/main')), tx.get(db.doc('platformStorage/' + schoolId))]);
    if (!bill.exists) throw new HttpsError('failed-precondition', 'This school has no plan record yet.'); const before = Number(bill.data().storageMb) || 0;
    const usedMb = Math.max(use.exists ? Number(use.data().storageMb) || 0 : 0, meas.exists ? smMb(meas.data().bytes) : 0);
    if (mb > 0 && usedMb > mb && data.confirmBelowUse !== true) throw new HttpsError('failed-precondition', 'The school already uses ' + usedMb + ' MB, which is more than ' + mb + ' MB. Confirm to set it anyway.');
    tx.update(db.doc('schools/' + schoolId + '/billing/main'), { storageMb: mb }); accessAudit(tx, uid, email, 'storage-allocate', schoolId, why.reason, { before, after: mb, usedMb });
    return { schoolId, before, after: mb, usedMb };
  });
});

// Corrects the figure a school REPORTS to the figure counted from its real files. Needs a count made within the last 7 days; only the reported storage number changes.
exports.adminStorageSyncReported = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const data = request.data || {}; const why = checkReason(data.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  const schoolId = text(data.schoolId, 40); if (!NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.'); const nowMs = Date.now();
  return db.runTransaction(async (tx) => {
    const [school, use, meas] = await Promise.all([tx.get(db.doc('schools/' + schoolId)), tx.get(db.doc('schools/' + schoolId + '/usage/main')), tx.get(db.doc('platformStorage/' + schoolId))]);
    if (!school.exists) throw new HttpsError('not-found', 'Unknown school.'); if (!meas.exists || !(Number(meas.data().measuredMs) > 0)) throw new HttpsError('failed-precondition', 'Count this school first.');
    const m = meas.data(); if (nowMs - Number(m.measuredMs) > SM_STALE_MS) throw new HttpsError('failed-precondition', 'The last count is more than 7 days old. Count again first.'); if (m.truncated === true) throw new HttpsError('failed-precondition', 'The file list was cut short, so the count is not complete.');
    const old = use.exists ? use.data() : {}; const before = Number(old.storageMb) || 0; const after = Math.round(smMb(m.bytes) * 100) / 100;
    tx.set(db.doc('schools/' + schoolId + '/usage/main'), { ...old, storageMb: after }); accessAudit(tx, uid, email, 'storage-sync-reported', schoolId, why.reason, { before, after });
    return { schoolId, before, after };
  });
});

// Approves or rejects a request for extra storage. Approving adds the space to the school's allowance and can raise a priced invoice; rejecting changes nothing else.
exports.adminStorageRequestDecide = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const data = request.data || {}; const why = checkReason(data.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  const id = text(data.requestId, 60); if (!/^SR-[A-Za-z0-9-]{1,27}$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown request.'); const decision = data.decision; if (decision !== 'approved' && decision !== 'rejected') throw new HttpsError('invalid-argument', 'Approve or reject.');
  const price = data.priceInr === undefined ? 0 : data.priceInr; if (!Number.isInteger(price) || price < 0 || price > 100000000 || (price > 0 && decision !== 'approved')) throw new HttpsError('invalid-argument', 'The price is a whole number of rupees, only when approving.');
  const reply = text(data.reply, 300); const nowMs = Date.now();
  return db.runTransaction(async (tx) => {
    const reqSnap = await tx.get(db.doc('storageRequests/' + id)); if (!reqSnap.exists) throw new HttpsError('not-found', 'Unknown request.'); const r = reqSnap.data(); if (r.status !== 'pending') throw new HttpsError('failed-precondition', 'This request was already decided.');
    const schoolId = String(r.schoolId || ''); if (!NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('failed-precondition', 'The request names an unknown school.'); const mb = Number(r.mb) || 0; let after = null;
    if (decision === 'approved') {
      const [bill, inv] = await Promise.all([tx.get(db.doc('schools/' + schoolId + '/billing/main')), tx.get(db.doc('schools/' + schoolId + '/invoices/INV-' + id))]); if (!bill.exists) throw new HttpsError('failed-precondition', 'This school has no plan record yet.');
      if (price > 0 && inv.exists) throw new HttpsError('failed-precondition', 'An invoice for this request already exists.'); after = Math.min(SM_MAX_MB, (Number(bill.data().storageMb) || 0) + mb); tx.update(db.doc('schools/' + schoolId + '/billing/main'), { storageMb: after });
      if (price > 0) tx.set(db.doc('schools/' + schoolId + '/invoices/INV-' + id), { period: smDay(nowMs).slice(0, 7), amount: price, dueOn: smDay(nowMs + 7 * 86400000), status: 'due', note: ('Extra storage ' + smMbText(mb)).slice(0, 200) });
    }
    tx.update(db.doc('storageRequests/' + id), { status: decision, decidedOn: smDay(nowMs), ...(reply ? { reply } : {}) });
    accessAudit(tx, uid, email, decision === 'approved' ? 'storage-request-approve' : 'storage-request-reject', schoolId, why.reason, { request: id, mb, after, price }); return { requestId: id, schoolId, decision, mb, newLimitMb: after, invoiced: price > 0 };
  });
});

// A dry run of the retention policy: which archived schools are old enough to be reviewed for deletion, and (for one school) how many visitor logs, staff selfies and messages are older than the policy. Nothing is deleted.
exports.adminRetentionReport = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const only = text((request.data || {}).schoolId, 40); if (only && !NEW_SCHOOL_ID.test(only)) throw new HttpsError('invalid-argument', 'Unknown school.');
  const [polSnap, sch, holdSnap] = await Promise.all([db.doc('platformConfig/retention').get(), db.collection('schools').limit(501).get(), db.collection('platformHolds').where('active', '==', true).limit(500).get()]); const policy = rtPolicy(polSnap.exists ? polSnap.data() : null); const held = new Set(holdSnap.docs.map((x) => x.id));
  const archived = rtArchived(sch.docs.slice(0, 500).map((d) => ({ id: d.id, name: String(d.data().name || ''), archived: d.data().archived, archivedOn: d.data().archivedOn })), policy.archivedSchoolDays, nowMs).map((a) => ({ ...a, held: held.has(a.schoolId), eligible: a.eligible && !held.has(a.schoolId) })); let school = null;
  if (only) {
    const s = await db.doc('schools/' + only).get(); if (!s.exists) throw new HttpsError('not-found', 'Unknown school.'); const count = async (q) => (await q.count().get()).data().count;
    const [visitors, selfies, messages] = await Promise.all([count(db.collection('schools/' + only + '/visitors').where('date', '<=', rtOlderDay(nowMs, policy.visitorDays))), count(db.collection('schools/' + only + '/staffSelfies').where('date', '<=', rtOlderDay(nowMs, policy.selfieDays))), count(db.collection('schools/' + only + '/messages').where('createdAt', '<=', Timestamp.fromMillis(nowMs - policy.messageDays * 86400000)))]);
    school = { schoolId: only, name: String(s.data().name || ''), visitors, selfies, messages };
  }
  return { policy, archived: archived.slice(0, 200), eligible: archived.filter((a) => a.eligible).length, school, truncated: sch.size > 500, enforced: false };
});

// --- backup health rules begin ---
// Mark 4 batch B1 (SA-089 to SA-094, SA-103 to SA-108): pure rules for judging backups, the retention they keep, restore drills and the monitoring figures.
const BK_DAY_MS = 86400000;
const bkDay = (ms) => new Date(ms + 330 * 60000).toISOString().slice(0, 10);
const bkDayNum = (d) => { if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return null; const ms = Date.parse(d + 'T00:00:00Z'); return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === d ? Math.floor(ms / BK_DAY_MS) : null; };
function bkPolicy(d) {
  const x = d || {};
  return { keepDays: Number.isInteger(x.keepDays) && x.keepDays >= 7 && x.keepDays <= 3650 ? x.keepDays : 30, weekly: x.frequency === 'weekly', alertAfterHours: Number.isInteger(x.alertAfterHours) && x.alertAfterHours >= 6 && x.alertAfterHours <= 720 ? x.alertAfterHours : 48 };
}
// Whole days a backup may be old before it counts as stale: the alert hours rounded up, and at least 8 when backups only run weekly.
const bkLimitDays = (p) => Math.max(Math.ceil(p.alertAfterHours / 24), p.weekly ? 8 : 1);
// log: the school's settings/autoBackup record, or null.
function bkSchool(log, nowMs, policy) {
  if (!log) return { state: 'none', date: '', ageDays: null, error: '', docs: 0, bytes: 0, verified: false };
  const date = typeof log.date === 'string' ? log.date : ''; const n = bkDayNum(date); const ageDays = n === null ? null : bkDayNum(bkDay(nowMs)) - n;
  const base = { date, ageDays, error: '', docs: Number(log.docs) || 0, bytes: Number(log.bytes) || 0, verified: log.verified === true };
  if (log.ok !== true) return { ...base, state: 'failed', error: String(log.error || '').slice(0, 200) };
  if (ageDays === null || ageDays > bkLimitDays(policy)) return { ...base, state: 'stale' };
  return { ...base, state: 'ok' };
}
const BK_RANK = { failed: 0, none: 1, stale: 2, ok: 3 };
const bkSort = (rows) => rows.slice().sort((a, b) => BK_RANK[a.state] - BK_RANK[b.state] || String(a.name).localeCompare(String(b.name)));
function bkSummarise(rows) {
  const s = { schools: rows.length, ok: 0, failed: 0, stale: 0, none: 0, unverified: 0, bytes: 0, docs: 0 };
  for (const r of rows) { s[r.state] += 1; if (r.state === 'ok' && !r.verified) s.unverified += 1; s.bytes += r.bytes; s.docs += r.docs; }
  return s;
}
// dates: newest first. docs: the platformJobs/backup-<date> record or null for each date.
function bkRuns(dates, docs, policy, nowMs) {
  const today = bkDay(nowMs); const hour = new Date(nowMs + 19800000).getUTCHours();
  return dates.map((date, i) => {
    const d = docs[i];
    if (d) { const failed = Array.isArray(d.failed) ? d.failed.length : 0; const schools = Number(d.schools) || 0; const done = Number(d.done) || 0; return { date, state: failed || done < schools ? 'partial' : 'complete', schools, done, failed }; }
    if (policy.weekly && new Date(date + 'T00:00:00Z').getUTCDay() !== 0) return { date, state: 'skipped', schools: 0, done: 0, failed: 0 };
    if (date === today && hour < 4) return { date, state: 'pending', schools: 0, done: 0, failed: 0 };
    return { date, state: 'missing', schools: 0, done: 0, failed: 0 };
  });
}
// The alerts the nightly watch raises: one per kind per day, written in the same shape as the other security alerts.
function bkFindings(summary, runs, nowMs) {
  const day = bkDay(nowMs); const out = []; const mk = (kind, severity, count, text) => out.push({ key: kind + '|backups|' + day, kind, severity, subject: 'backups', label: 'Backups', count, firstAtMs: nowMs, lastAtMs: nowMs, text });
  if (summary.failed > 0) mk('backup-failed', 'high', summary.failed, summary.failed + ' school' + (summary.failed === 1 ? '' : 's') + ' had a failed backup');
  const missing = runs.slice(0, 3).filter((r) => r.state === 'missing'); if (missing.length) mk('backup-missing', 'high', missing.length, 'No backup run was recorded on ' + missing.map((r) => r.date).join(', '));
  const behind = summary.stale + summary.none; if (behind > 0) mk('backup-stale', 'medium', behind, behind + ' school' + (behind === 1 ? ' has' : 's have') + ' no recent backup');
  return out;
}
// names: file names under backups/<school>/. The nightly job keeps the newest 3 and removes dated copies older than keepDays. It never removes pre-restore safety copies.
function bkRetention(names, keepDays, nowMs) {
  const dated = []; let safety = 0;
  for (const n of Array.isArray(names) ? names : []) { const m = /\/(\d{4}-\d{2}-\d{2})\.json$/.exec(String(n)); if (m) dated.push(m[1]); else if (/\/pre-restore-[0-9-]+\.json$/.test(String(n))) safety += 1; }
  dated.sort().reverse(); const cutoff = bkDay(nowMs - keepDays * BK_DAY_MS); const overdue = dated.slice(3).filter((d) => d < cutoff).length;
  return { copies: dated.length, safetyCopies: safety, overdue, newest: dated[0] || '', oldest: dated[dated.length - 1] || '', cutoff };
}
const BK_SCHOOL = /^[A-Za-z0-9_-]{1,60}$/;
function bkDrillCheck(d, nowMs) {
  const x = d || {}; const problems = []; const schoolId = typeof x.schoolId === 'string' ? x.schoolId.trim() : ''; const backupDate = typeof x.backupDate === 'string' ? x.backupDate.trim() : '';
  if (!BK_SCHOOL.test(schoolId)) problems.push('Choose a school.'); const n = bkDayNum(backupDate); if (n === null || n > bkDayNum(bkDay(nowMs))) problems.push('The backup date must be a real date that is not in the future.');
  if (x.outcome !== 'passed' && x.outcome !== 'failed') problems.push('Say whether the drill passed or failed.');
  const minutes = x.minutes === undefined || x.minutes === null || x.minutes === '' ? null : x.minutes; if (minutes !== null && (!Number.isInteger(minutes) || minutes < 0 || minutes > 100000)) problems.push('Minutes is a whole number from 0 to 100000.');
  const notes = typeof x.notes === 'string' ? x.notes.trim().slice(0, 300) : ''; if (x.notes !== undefined && typeof x.notes !== 'string') problems.push('Notes are text.');
  return { ok: !problems.length, problems, value: { schoolId, backupDate, outcome: x.outcome, minutes, notes } };
}
// job: a platformJobs record (usage, cost or health) or null. nowMs: now. maxAgeH: how old a good result may be before it is called stale.
function infStatus(job, nowMs, maxAgeH) {
  if (!job) return { state: 'never-run', ageHours: null, error: '', hint: '', note: '' };
  const atMs = job.at && typeof job.at.toMillis === 'function' ? job.at.toMillis() : 0; const ageHours = atMs ? Math.round(((nowMs - atMs) / 3600000) * 10) / 10 : null;
  const base = { ageHours, error: String(job.error || '').slice(0, 300), hint: String(job.hint || '').slice(0, 300), note: String(job.note || '').slice(0, 300) };
  if (job.ok !== true) return { ...base, state: 'error' };
  if (ageHours === null || ageHours > maxAgeH) return { ...base, state: 'stale' };
  return { ...base, state: 'fresh' };
}
// --- backup health rules end ---

// Loads every school's backup record, the policy and the last 14 nightly runs. Nothing is written.
async function bkLoad(nowMs) {
  const [polSnap, sch] = await Promise.all([db.doc('platformConfig/backupPolicy').get(), db.collection('schools').limit(501).get()]); const policy = bkPolicy(polSnap.exists ? polSnap.data() : null);
  const docs = sch.docs.slice(0, 500); const logs = docs.length ? await db.getAll(...docs.map((d) => db.doc('schools/' + d.id + '/settings/autoBackup'))) : [];
  const rows = docs.map((d, i) => ({ schoolId: d.id, name: String(d.data().name || ''), archived: d.data().archived === true, ...bkSchool(logs[i].exists ? logs[i].data() : null, nowMs, policy) })).filter((r) => !r.archived).map(({ archived, ...r }) => r);
  const dates = Array.from({ length: 14 }, (_, i) => bkDay(nowMs - i * BK_DAY_MS)); const runDocs = await db.getAll(...dates.map((d) => db.doc('platformJobs/backup-' + d)));
  const runs = bkRuns(dates, runDocs.map((x) => (x.exists ? x.data() : null)), policy, nowMs);
  return { policy, rows: bkSort(rows), summary: bkSummarise(rows), runs, truncated: sch.size > 500 };
}

// Backup health for every school, the nightly runs, the last restore drills, and (for one school) how its saved copies sit against the retention policy. Read only.
exports.adminBackupHealth = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const only = text((request.data || {}).schoolId, 60); if (only && !BK_SCHOOL.test(only)) throw new HttpsError('invalid-argument', 'Unknown school.');
  const h = await bkLoad(nowMs); const drills = await db.collection('platformDrills').orderBy('date', 'desc').limit(10).get(); let retention = null;
  if (only) { const [files] = await getStorage().bucket().getFiles({ prefix: 'backups/' + only + '/', maxResults: 1000, autoPaginate: false }); retention = { schoolId: only, ...bkRetention(files.map((f) => f.name), h.policy.keepDays, nowMs), keepDays: h.policy.keepDays }; }
  return { policy: h.policy, summary: h.summary, rows: h.rows.slice(0, 300), runs: h.runs, drills: drills.docs.map((d) => { const v = d.data(); return { id: d.id, date: String(v.date || ''), what: String(v.what || ''), result: String(v.result || ''), minutes: Number.isInteger(v.minutes) ? v.minutes : null }; }), retention, truncated: h.truncated, now: nowMs };
});

// Every morning, after the nightly backup: raise one alert per kind per day (failed backups, a missing run, schools with no recent backup) in the security alerts list.
exports.backupWatch = onSchedule({ schedule: '45 3 * * *', timeZone: 'Asia/Kolkata', memory: '512MiB', timeoutSeconds: 240 }, async () => {
  try { const nowMs = Date.now(); const h = await bkLoad(nowMs); const found = bkFindings(h.summary, h.runs, nowMs); const r = await upsertSecurityFindings(found); logger.info('backup watch', h.summary, r); } catch (e) { logger.error('backup watch failed', e); }
});

// Compares one saved backup with the records now, for a restore drill. Counts only: nothing is changed.
exports.adminRestorePreview = onCall({ memory: '1GiB', timeoutSeconds: 300 }, async (request) => {
  await requirePlatformAdmin(request); const data = request.data || {}; const schoolId = text(data.schoolId, 60); if (!BK_SCHOOL.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
  const date = checkedDate(data.date); const backup = await readBackup(schoolId, date); const lists = [];
  for (const name of RESTORABLE) {
    const saved = backup.collections && backup.collections[name]; if (!Array.isArray(saved)) continue; const snap = await db.collection('schools/' + schoolId + '/' + name).get(); const now = new Map(snap.docs.map((r) => [r.id, r.data()])); let missing = 0; let changed = 0;
    for (const item of saved) { if (!now.has(item.id)) missing += 1; else if (!sameData(now.get(item.id), item.data)) changed += 1; }
    const ids = new Set(saved.map((i) => i.id)); const extra = [...now.keys()].filter((id) => !ids.has(id)).length; if (missing || changed || extra) lists.push({ name, inBackup: saved.length, now: now.size, missing, changed, extra });
  }
  return { schoolId, date: backup.date, docs: backup.docs, lists };
});

// Records a restore drill in the drill log. The saved backup it names must exist, so a drill cannot be logged for a backup that is not there.
exports.adminDrillRecord = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const data = request.data || {}; const why = checkReason(data.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  const nowMs = Date.now(); const c = bkDrillCheck(data, nowMs); if (!c.ok) throw new HttpsError('invalid-argument', c.problems.join(' ')); const v = c.value;
  const sch = await db.doc('schools/' + v.schoolId).get(); if (!sch.exists) throw new HttpsError('not-found', 'Unknown school.'); const backup = await readBackup(v.schoolId, checkedDate(v.backupDate));
  const what = ('Restore drill: ' + v.schoolId + ', backup ' + v.backupDate).slice(0, 200); const result = ((v.outcome === 'passed' ? 'Passed' : 'Failed') + '. The backup file was read back (' + (Number(backup.docs) || 0) + ' records).' + (v.notes ? ' ' + v.notes : '')).slice(0, 500);
  const id = newEventId('DR'); const item = { date: bkDay(nowMs), what, result, ...(v.minutes !== null ? { minutes: v.minutes } : {}) };
  await db.runTransaction(async (tx) => { tx.create(db.doc('platformDrills/' + id), item); accessAudit(tx, uid, email, 'drill-record', v.schoolId, why.reason, { drill: id, backupDate: v.backupDate, outcome: v.outcome }); });
  return { id, ...item };
});

// Where each monitoring figure comes from and whether it is real: measured by Google, missing a role, never run, or stale. Read only.
exports.adminInfraStatus = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const [usage, cost, health] = await Promise.all([db.doc('platformJobs/usage').get(), db.doc('platformJobs/cost').get(), db.doc('platformJobs/health').get()]);
  const u = usage.exists ? usage.data() : null; const c = cost.exists ? cost.data() : null; const hl = health.exists ? health.data() : null;
  const days = u && u.ok === true && Array.isArray(u.days) ? u.days.slice(0, 31).map((x) => ({ date: String(x.date || ''), reads: Number(x.reads) || 0, writes: Number(x.writes) || 0, deletes: Number(x.deletes) || 0, sentBytes: Number(x.sentBytes) || 0, storageBytes: Number(x.storageBytes) || 0 })) : [];
  const months = c && c.ok === true && Array.isArray(c.months) ? c.months.slice(0, 7).map((x) => ({ month: String(x.month || ''), cost: Number(x.cost) || 0, currency: String(x.currency || '') })) : [];
  return { usage: infStatus(u, nowMs, 36), cost: infStatus(c, nowMs, 36), health: { ...infStatus(hl, nowMs, 8), problems: hl && Array.isArray(hl.problems) ? hl.problems.slice(0, 10).map((p) => String(p).slice(0, 200)) : [], firestoreMs: hl && Number.isFinite(hl.firestoreMs) ? hl.firestoreMs : null, storageMs: hl && Number.isFinite(hl.storageMs) ? hl.storageMs : null, history: hl && Array.isArray(hl.history) ? hl.history.slice(-28).map((x) => ({ at: String(x.at || ''), ok: x.ok === true })) : [] }, days, months, costNote: 'Cost figures come from the Google billing export once it is switched on. Until then none are shown.', now: nowMs };
});

// --- governance rules begin ---
// Mark 4 batch B2 (SA-113, SA-114, SA-266, SA-268 to SA-270): pure rules for legal holds, the retention policy, bulk-export approval, staff access reviews and support deadlines.
const GV_DAY = 86400000;
const gvDay = (ms) => new Date(ms + 330 * 60000).toISOString().slice(0, 10);
const gvDayNum = (d) => { if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return null; const ms = Date.parse(d + 'T00:00:00Z'); return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === d ? Math.floor(ms / GV_DAY) : null; };
const GV_AREAS = ['students', 'guardians', 'teachers', 'staff', 'attendance', 'academic', 'finance', 'documents'];
const GV_EXPORT_ID = /^X-[A-Za-z0-9-]{4,40}$/;
const GV_APPROVAL_DAYS = 7;
const gvInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
// The same four numbers and ranges the retention rules in firestore.rules accept.
function gvRetentionCheck(d) {
  const x = d || {}; const problems = [];
  if (!gvInt(x.selfieDays, 1, 3650)) problems.push('Staff selfies: 1 to 3650 days.'); if (!gvInt(x.visitorDays, 1, 3650)) problems.push('Visitor logs: 1 to 3650 days.');
  if (!gvInt(x.messageDays, 1, 3650)) problems.push('Messages: 1 to 3650 days.'); if (!gvInt(x.archivedSchoolDays, 30, 3650)) problems.push('Archived schools: 30 to 3650 days.');
  return { ok: !problems.length, problems, value: { selfieDays: x.selfieDays, visitorDays: x.visitorDays, messageDays: x.messageDays, archivedSchoolDays: x.archivedSchoolDays } };
}
function gvExportCheck(d) {
  const x = d || {}; const problems = []; const areas = Array.isArray(x.areas) ? [...new Set(x.areas)] : []; const purpose = typeof x.purpose === 'string' ? x.purpose.trim() : '';
  if (!areas.length || areas.length > GV_AREAS.length || areas.some((a) => !GV_AREAS.includes(a))) problems.push('Choose at least one data area from the list.'); if (purpose.length < 10 || purpose.length > 300) problems.push('Say what the export is for (10 to 300 characters).');
  return { ok: !problems.length, problems, value: { areas: GV_AREAS.filter((a) => areas.includes(a)), purpose } };
}
function gvExportState(x, nowMs) {
  if (!x) return 'unknown'; if (x.status === 'approved') return Number(x.expiresMs) > 0 && nowMs > Number(x.expiresMs) ? 'expired' : 'approved'; return ['pending', 'rejected', 'closed'].includes(x.status) ? x.status : 'unknown';
}
// Two people: the person who asked cannot approve, unless they are the only administrator (then it is allowed and recorded as a self-approval).
function gvCanDecide(x, deciderUid, adminCount) {
  if (!x || x.status !== 'pending') return { ok: false, self: false, error: 'This request was already decided.' };
  if (deciderUid === x.requestedBy) return Number(adminCount) <= 1 ? { ok: true, self: true, error: '' } : { ok: false, self: true, error: 'A second administrator must decide this request.' };
  return { ok: true, self: false, error: '' };
}
// people: [{ kind, uid, email, role, status, joinedMs }]; lastMap: uid -> last audit action (ms). A person who is active but has done nothing for 60 days (or ever, in the window) is flagged.
function gvReviewRows(people, lastMap, nowMs) {
  const out = (Array.isArray(people) ? people : []).map((p) => { const last = Number(lastMap && lastMap[p.uid]) || 0; const quietDays = last ? Math.floor((nowMs - last) / GV_DAY) : null; const flags = [];
    if (p.status === 'active' && (last === 0 || quietDays > 60)) flags.push(last === 0 ? 'no-recent-activity' : 'quiet-over-60-days'); if (p.status === 'revoked') flags.push('revoked');
    return { kind: p.kind, uid: p.uid, email: p.email, role: p.role, status: p.status, joinedMs: Number(p.joinedMs) || 0, lastActionMs: last, quietDays, flags }; });
  return out.sort((a, b) => b.flags.filter((f) => f !== 'revoked').length - a.flags.filter((f) => f !== 'revoked').length || String(a.email).localeCompare(String(b.email)));
}
const GV_PRIORITY = { urgent: 0, high: 1, normal: 2, low: 3 };
function gvSla(t, today) {
  const status = ['open', 'answered', 'closed'].includes(t && t.status) ? t.status : 'open'; const created = gvDayNum(t && t.createdOn); const now = gvDayNum(today); const due = gvDayNum(t && t.dueOn); const priority = GV_PRIORITY[t && t.priority] !== undefined ? t.priority : 'normal';
  const base = { priority, status, ageDays: created === null || now === null ? null : now - created, dueOn: due === null ? '' : t.dueOn, assigned: !!(t && t.assignedTo), overdueDays: 0 };
  if (status === 'closed') return { ...base, state: 'closed', closedNoReply: !(t && typeof t.reply === 'string' && t.reply.trim()) };
  if (due === null) return { ...base, state: 'no-deadline', closedNoReply: false }; const left = due - now;
  if (left < 0) return { ...base, state: 'overdue', overdueDays: -left, closedNoReply: false }; if (left === 0) return { ...base, state: 'due-today', closedNoReply: false }; return { ...base, state: left <= 2 ? 'due-soon' : 'on-track', closedNoReply: false };
}
function gvSlaSummary(rows) {
  const s = { open: 0, overdue: 0, dueToday: 0, dueSoon: 0, noDeadline: 0, overdueUrgentHigh: 0, unassignedUrgent: 0, closed: 0, closedNoReply: 0 };
  for (const r of rows) { if (r.state === 'closed') { s.closed += 1; if (r.closedNoReply) s.closedNoReply += 1; continue; } s.open += 1; if (r.state === 'overdue') { s.overdue += 1; if (r.priority === 'urgent' || r.priority === 'high') s.overdueUrgentHigh += 1; } else if (r.state === 'due-today') s.dueToday += 1; else if (r.state === 'due-soon') s.dueSoon += 1; else if (r.state === 'no-deadline') s.noDeadline += 1; if (r.priority === 'urgent' && !r.assigned) s.unassignedUrgent += 1; }
  return s;
}
function gvSlaFindings(sum, nowMs) {
  const day = gvDay(nowMs); const out = []; const mk = (kind, severity, count, text) => out.push({ key: kind + '|support|' + day, kind, severity, subject: 'support', label: 'Support', count, firstAtMs: nowMs, lastAtMs: nowMs, text });
  if (sum.overdue > 0) mk('support-overdue', sum.overdueUrgentHigh > 0 ? 'high' : 'medium', sum.overdue, sum.overdue + ' support ticket' + (sum.overdue === 1 ? ' is' : 's are') + ' past the deadline' + (sum.overdueUrgentHigh ? ' (' + sum.overdueUrgentHigh + ' urgent or high)' : ''));
  if (sum.unassignedUrgent > 0) mk('support-unassigned', 'high', sum.unassignedUrgent, sum.unassignedUrgent + ' urgent ticket' + (sum.unassignedUrgent === 1 ? ' has' : 's have') + ' nobody assigned');
  return out;
}
// --- governance rules end ---

const gvMs = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : 0);

// A legal hold on a school: while it is on, the retention dry run never lists that school as ready for deletion.
exports.adminLegalHoldPlace = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const why = checkReason(d.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  const schoolId = text(d.schoolId, 40); if (!NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.'); const caseRef = text(d.caseRef, 60); if (d.caseRef !== undefined && d.caseRef !== '' && caseRef.length < 3) throw new HttpsError('invalid-argument', 'A case reference is 3 to 60 characters.');
  return db.runTransaction(async (tx) => {
    const [sch, hold] = await Promise.all([tx.get(db.doc('schools/' + schoolId)), tx.get(db.doc('platformHolds/' + schoolId))]); if (!sch.exists) throw new HttpsError('not-found', 'Unknown school.'); if (hold.exists && hold.data().active === true) throw new HttpsError('failed-precondition', 'This school is already under a legal hold.');
    const nowMs = Date.now(); tx.set(db.doc('platformHolds/' + schoolId), { schoolId, active: true, caseRef, reason: why.reason, placedBy: uid, placedByEmail: email, placedAtMs: nowMs, releasedAtMs: 0, releasedBy: '', releaseReason: '' }); accessAudit(tx, uid, email, 'legal-hold-place', schoolId, why.reason, { caseRef });
    return { schoolId, active: true, caseRef, placedAtMs: nowMs };
  });
});
exports.adminLegalHoldRelease = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const why = checkReason(d.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  const schoolId = text(d.schoolId, 40); if (!NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
  return db.runTransaction(async (tx) => {
    const hold = await tx.get(db.doc('platformHolds/' + schoolId)); if (!hold.exists || hold.data().active !== true) throw new HttpsError('failed-precondition', 'This school is not under a legal hold.');
    const nowMs = Date.now(); tx.set(db.doc('platformHolds/' + schoolId), { ...hold.data(), active: false, releasedAtMs: nowMs, releasedBy: uid, releaseReason: why.reason }); accessAudit(tx, uid, email, 'legal-hold-release', schoolId, why.reason, { caseRef: String(hold.data().caseRef || '') });
    return { schoolId, active: false, releasedAtMs: nowMs };
  });
});
exports.adminLegalHoldList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const snap = await db.collection('platformHolds').limit(300).get(); const names = snap.docs.length ? await db.getAll(...snap.docs.map((x) => db.doc('schools/' + x.id))) : [];
  const rows = snap.docs.map((x, i) => { const v = x.data(); return { schoolId: x.id, name: names[i].exists ? String(names[i].data().name || '') : '', active: v.active === true, caseRef: String(v.caseRef || ''), reason: String(v.reason || ''), placedByEmail: String(v.placedByEmail || ''), placedAtMs: Number(v.placedAtMs) || 0, releasedAtMs: Number(v.releasedAtMs) || 0, releaseReason: String(v.releaseReason || '') }; });
  return { holds: rows.sort((a, b) => Number(b.active) - Number(a.active) || b.placedAtMs - a.placedAtMs) };
});

// Sets the retention periods. The same four numbers and ranges the rules allow; the dry run reads this record.
exports.adminRetentionPolicySet = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const why = checkReason(d.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  const c = gvRetentionCheck(d); if (!c.ok) throw new HttpsError('invalid-argument', c.problems.join(' '));
  return db.runTransaction(async (tx) => { const old = await tx.get(db.doc('platformConfig/retention')); const before = old.exists ? old.data() : null; tx.set(db.doc('platformConfig/retention'), c.value); accessAudit(tx, uid, email, 'retention-policy-set', '', why.reason, { before, after: c.value }); return { policy: c.value }; });
});

// Bulk export approval. This records the request, the second person's decision and the end of the approval; it does not itself export anything.
exports.adminExportRequest = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const schoolId = text(d.schoolId, 40); if (!NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
  const c = gvExportCheck(d); if (!c.ok) throw new HttpsError('invalid-argument', c.problems.join(' ')); const sch = await db.doc('schools/' + schoolId).get(); if (!sch.exists) throw new HttpsError('not-found', 'Unknown school.');
  const id = newEventId('X'); const nowMs = Date.now(); const item = { schoolId, areas: c.value.areas, purpose: c.value.purpose, status: 'pending', requestedBy: uid, requestedByEmail: email, requestedAtMs: nowMs, decidedBy: '', decidedByEmail: '', decidedAtMs: 0, decisionNote: '', selfApproved: false, expiresMs: 0, closedAtMs: 0, closeNote: '' };
  await db.runTransaction(async (tx) => { tx.create(db.doc('platformExports/' + id), item); accessAudit(tx, uid, email, 'export-request', schoolId, c.value.purpose, { id, areas: c.value.areas }); }); return { id, status: 'pending' };
});
exports.adminExportDecide = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const why = checkReason(d.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  const id = text(d.requestId, 60); if (!GV_EXPORT_ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown request.'); if (d.decision !== 'approved' && d.decision !== 'rejected') throw new HttpsError('invalid-argument', 'Approve or reject.');
  const admins = await db.collection('platformAdmins').limit(5).get();
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(db.doc('platformExports/' + id)); if (!snap.exists) throw new HttpsError('not-found', 'Unknown request.'); const x = snap.data(); const can = gvCanDecide(x, uid, admins.size); if (!can.ok) throw new HttpsError('failed-precondition', can.error);
    const hold = await tx.get(db.doc('platformHolds/' + String(x.schoolId || '_'))); if (d.decision === 'approved' && hold.exists && hold.data().active === true) throw new HttpsError('failed-precondition', 'This school is under a legal hold. Release the hold before approving an export.');
    const nowMs = Date.now(); const next = { ...x, status: d.decision, decidedBy: uid, decidedByEmail: email, decidedAtMs: nowMs, decisionNote: why.reason, selfApproved: can.self, expiresMs: d.decision === 'approved' ? nowMs + GV_APPROVAL_DAYS * GV_DAY : 0 };
    tx.set(db.doc('platformExports/' + id), next); accessAudit(tx, uid, email, d.decision === 'approved' ? 'export-approve' : 'export-reject', String(x.schoolId || ''), why.reason, { id, selfApproved: can.self }); return { id, status: d.decision, selfApproved: can.self, expiresMs: next.expiresMs };
  });
});
exports.adminExportClose = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const why = checkReason(d.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  const id = text(d.requestId, 60); if (!GV_EXPORT_ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown request.');
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(db.doc('platformExports/' + id)); if (!snap.exists) throw new HttpsError('not-found', 'Unknown request.'); const x = snap.data(); const nowMs = Date.now(); if (gvExportState(x, nowMs) !== 'approved') throw new HttpsError('failed-precondition', 'Only an approved request that has not expired can be closed.');
    tx.set(db.doc('platformExports/' + id), { ...x, status: 'closed', closedAtMs: nowMs, closeNote: why.reason }); accessAudit(tx, uid, email, 'export-close', String(x.schoolId || ''), why.reason, { id }); return { id, status: 'closed' };
  });
});
exports.adminExportList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const snap = await db.collection('platformExports').orderBy('requestedAtMs', 'desc').limit(100).get();
  return { requests: snap.docs.map((s) => { const x = s.data(); return { id: s.id, schoolId: String(x.schoolId || ''), areas: Array.isArray(x.areas) ? x.areas : [], purpose: String(x.purpose || ''), state: gvExportState(x, nowMs), requestedByEmail: String(x.requestedByEmail || ''), requestedAtMs: Number(x.requestedAtMs) || 0, decidedByEmail: String(x.decidedByEmail || ''), decisionNote: String(x.decisionNote || ''), selfApproved: x.selfApproved === true, expiresMs: Number(x.expiresMs) || 0, closeNote: String(x.closeNote || '') }; }), now: nowMs };
});

// Who has platform access, and who has done nothing lately. Read only. The last 90 days of the audit trail are used to find each person's last action.
async function gvPeople(nowMs) {
  const [admins, staff, audit] = await Promise.all([db.collection('platformAdmins').limit(50).get(), db.collection('platformStaff').limit(200).get(), db.collection('platformAudit').where('at', '>=', Timestamp.fromMillis(nowMs - 90 * GV_DAY)).orderBy('at', 'desc').limit(3000).get()]);
  const last = {}; for (const a of audit.docs) { const v = a.data(); const at = gvMs(v.at); if (v.actor && at > (last[v.actor] || 0)) last[v.actor] = at; }
  const people = [...admins.docs.map((x) => ({ kind: 'admin', uid: x.id, email: String(x.data().email || ''), role: 'administrator', status: 'active', joinedMs: gvMs(x.data().createdAt) })), ...staff.docs.map((x) => ({ kind: 'staff', uid: x.id, email: String(x.data().email || ''), role: String(x.data().role || ''), status: x.data().status === 'revoked' ? 'revoked' : 'active', joinedMs: gvMs(x.data().joinedAt) }))];
  return { rows: gvReviewRows(people, last, nowMs), truncated: audit.size >= 3000 };
}
exports.adminAccessReviewReport = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const p = await gvPeople(nowMs); const rev = await db.collection('platformReviews').orderBy('atMs', 'desc').limit(5).get();
  return { rows: p.rows, flagged: p.rows.filter((r) => r.flags.some((f) => f !== 'revoked')).length, truncated: p.truncated, reviews: rev.docs.map((r) => ({ id: r.id, atMs: Number(r.data().atMs) || 0, byEmail: String(r.data().byEmail || ''), people: Number(r.data().people) || 0, flagged: Number(r.data().flagged) || 0, notes: String(r.data().notes || '') })), now: nowMs };
});
// Records that the review was done. The counts are worked out on the server, not taken from the browser.
exports.adminAccessReviewRecord = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const notes = text(d.notes, 500); if (notes.length < 10) throw new HttpsError('invalid-argument', 'Write what you found, at least 10 characters.');
  const nowMs = Date.now(); const p = await gvPeople(nowMs); const flagged = p.rows.filter((r) => r.flags.some((f) => f !== 'revoked')).length; const id = newEventId('R');
  await db.runTransaction(async (tx) => { tx.create(db.doc('platformReviews/' + id), { atMs: nowMs, by: uid, byEmail: email, people: p.rows.length, flagged, notes }); accessAudit(tx, uid, email, 'access-review', '', notes, { id, people: p.rows.length, flagged }); }); return { id, people: p.rows.length, flagged };
});

// Support deadlines: every open ticket against its due date, plus closed tickets that were closed without any reply. Read only.
async function gvTickets(nowMs) {
  const today = gvDay(nowMs); const [open, closed] = await Promise.all([db.collection('supportTickets').where('status', 'in', ['open', 'answered']).limit(1000).get(), db.collection('supportTickets').where('status', '==', 'closed').limit(300).get()]);
  const rows = [...open.docs, ...closed.docs].map((x) => { const v = x.data(); return { id: x.id, schoolId: String(v.schoolId || ''), subject: String(v.subject || '').slice(0, 120), assignedEmail: String(v.assignedEmail || ''), createdOn: String(v.createdOn || ''), ...gvSla(v, today) }; });
  return { rows, summary: gvSlaSummary(rows), truncated: open.size >= 1000 };
}
exports.adminSupportSla = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const t = await gvTickets(nowMs); const ORDER = { overdue: 0, 'due-today': 1, 'due-soon': 2, 'no-deadline': 3, 'on-track': 4, closed: 5 };
  const shown = t.rows.filter((r) => r.state !== 'closed' || r.closedNoReply).sort((a, b) => ORDER[a.state] - ORDER[b.state] || GV_PRIORITY[a.priority] - GV_PRIORITY[b.priority] || b.overdueDays - a.overdueDays);
  return { summary: t.summary, rows: shown.slice(0, 300), truncated: t.truncated, now: nowMs };
});
exports.supportSlaWatch = onSchedule({ schedule: '30 8 * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 120 }, async () => {
  try { const nowMs = Date.now(); const t = await gvTickets(nowMs); const r = await upsertSecurityFindings(gvSlaFindings(t.summary, nowMs)); logger.info('support sla watch', t.summary, r); } catch (e) { logger.error('support sla watch failed', e); }
});

// --- quality rules begin ---
// Mark 4 batch B3 (SA-271, SA-273, SA-275, SA-279, SA-280): pure rules for the release register, error grouping and trends, release-to-error comparison, health uptime and quality alerts.
const QL_DAY = 86400000;
const qlDay = (ms) => new Date(ms + 330 * 60000).toISOString().slice(0, 10);
const QL_KINDS = ['feature', 'fix', 'security', 'maintenance'];
function qlReleaseCheck(d) {
  const x = d || {}; const problems = []; const version = typeof x.version === 'string' ? x.version.trim() : ''; const title = typeof x.title === 'string' ? x.title.trim() : ''; const notes = typeof x.notes === 'string' ? x.notes.trim() : ''; const commit = typeof x.commit === 'string' ? x.commit.trim().toLowerCase() : '';
  if (!/^[0-9A-Za-z][0-9A-Za-z._-]{0,29}$/.test(version)) problems.push('Version: letters, numbers, dots, dashes (for example 2.4.0).'); if (title.length < 3 || title.length > 80) problems.push('Title: 3 to 80 characters.');
  if (notes.length > 1000) problems.push('Notes: at most 1000 characters.'); if (!QL_KINDS.includes(x.kind)) problems.push('Choose what kind of release it is.'); if (x.commit !== undefined && x.commit !== '' && !/^[0-9a-f]{7,40}$/.test(commit)) problems.push('Commit: 7 to 40 characters of 0-9 and a-f.');
  return { ok: !problems.length, problems, value: { version, title, notes, kind: x.kind, commit } };
}
const qlNorm = (m) => String(m || '').trim().toLowerCase().replace(/[0-9a-f]{8,}/g, 'id').replace(/\d+/g, 'n').slice(0, 120);
// rows: [{ atMs, uid, schoolId, message, page }]. Groups the same problem together over the last 7 days.
function qlErrors(rows, nowMs) {
  const groups = new Map(); const perDay = {}; let total7 = 0; let total24 = 0; let prev24 = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    const at = Number(r.atMs) || 0; const age = nowMs - at; if (age < 0 || age >= 7 * QL_DAY) continue; total7 += 1; if (age < QL_DAY) total24 += 1; else if (age < 2 * QL_DAY) prev24 += 1; const dk = qlDay(at); perDay[dk] = (perDay[dk] || 0) + 1;
    const key = qlNorm(r.message); if (!key) continue; let g = groups.get(key); if (!g) { g = { key, sample: String(r.message || '').trim().slice(0, 200), count: 0, count24h: 0, users: new Set(), schools: new Set(), pages: {}, firstMs: at, lastMs: at }; groups.set(key, g); }
    g.count += 1; if (age < QL_DAY) g.count24h += 1; if (r.uid) g.users.add(r.uid); if (r.schoolId) g.schools.add(r.schoolId); const pg = String(r.page || '').slice(0, 120); if (pg) g.pages[pg] = (g.pages[pg] || 0) + 1; if (at < g.firstMs) g.firstMs = at; if (at > g.lastMs) g.lastMs = at;
  }
  const out = [...groups.values()].map((g) => ({ key: g.key, sample: g.sample, count: g.count, count24h: g.count24h, users: g.users.size, schools: g.schools.size, page: Object.entries(g.pages).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] ? Object.entries(g.pages).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0] : '', firstMs: g.firstMs, lastMs: g.lastMs }))
    .sort((a, b) => b.count24h - a.count24h || b.count - a.count || (a.key < b.key ? -1 : 1)).slice(0, 50);
  const days = []; for (let i = 6; i >= 0; i--) { const d = qlDay(nowMs - i * QL_DAY); days.push({ date: d, count: perDay[d] || 0 }); }
  return { total7, total24, prev24, days, groups: out };
}
// For each release: errors in the 24 hours before and the 24 hours after it went live. The after window is marked open while it is still running.
function qlSince(releases, errorMs, nowMs) {
  return (Array.isArray(releases) ? releases : []).map((r) => { const at = Number(r.atMs) || 0; let before = 0; let after = 0; for (const e of errorMs) { if (e >= at - QL_DAY && e < at) before += 1; else if (e >= at && e < at + QL_DAY) after += 1; } return { id: r.id, before24h: before, after24h: after, windowOpen: at + QL_DAY > nowMs, covered: at - QL_DAY >= nowMs - 7 * QL_DAY }; });
}
// history: [{ ok, firestoreMs, storageMs }] (newest last). A latency of -1 means the check failed and is left out of the averages.
function qlUptime(history) {
  const h = Array.isArray(history) ? history.filter((x) => x && typeof x === 'object') : []; const lat = (k) => h.map((x) => Number(x[k])).filter((n) => Number.isFinite(n) && n >= 0); const avg = (a) => (a.length ? Math.round(a.reduce((s, n) => s + n, 0) / a.length) : null); const f = lat('firestoreMs'); const s = lat('storageMs');
  const okN = h.filter((x) => x.ok === true).length; return { runs: h.length, okRuns: okN, uptimePct: h.length ? Math.round((okN / h.length) * 1000) / 10 : null, avgFirestoreMs: avg(f), maxFirestoreMs: f.length ? Math.max(...f) : null, avgStorageMs: avg(s), maxStorageMs: s.length ? Math.max(...s) : null };
}
function qlFindings(err, healthAtMs, history, nowMs) {
  const day = qlDay(nowMs); const out = []; const mk = (kind, severity, count, text) => out.push({ key: kind + '|quality|' + day, kind, severity, subject: 'quality', label: 'Quality', count, firstAtMs: nowMs, lastAtMs: nowMs, text });
  if (err.total24 >= 20 && err.total24 >= 2 * Math.max(err.prev24, 5)) mk('error-spike', err.total24 >= 50 ? 'high' : 'medium', err.total24, err.total24 + ' app errors in the last 24 hours, against ' + err.prev24 + ' the day before');
  const rep = err.groups.filter((g) => g.count24h >= 10 && g.users >= 3); if (rep.length) mk('error-repeat', 'medium', rep.length, rep.length + ' error' + (rep.length === 1 ? ' is' : 's are') + ' hitting 3 or more people repeatedly');
  const hrs = healthAtMs ? (nowMs - healthAtMs) / 3600000 : null; if (hrs === null || hrs > 12) mk('health-stale', 'high', 1, hrs === null ? 'The health check has never run' : 'The health check has not run for ' + Math.floor(hrs) + ' hours');
  const last = (Array.isArray(history) ? history : []).slice(-4); if (last.length === 4 && last.filter((x) => x && x.ok !== true).length >= 3) mk('health-failing', 'high', 3, 'The health check failed in at least 3 of its last 4 runs');
  return out;
}
// --- quality rules end ---

const qlMs = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : 0);
async function qlErrorRows(nowMs) {
  const snap = await db.collection('errorReports').where('at', '>=', Timestamp.fromMillis(nowMs - 7 * QL_DAY)).orderBy('at', 'desc').limit(2000).get();
  return { rows: snap.docs.map((d) => { const v = d.data(); return { atMs: qlMs(v.at), uid: String(v.uid || ''), schoolId: String(v.schoolId || ''), message: String(v.message || ''), page: String(v.page || '') }; }), truncated: snap.size >= 2000 };
}
// Quality overview: grouped app errors, how each recent release compares with the day before it, and the health-check record. Read only.
exports.adminQualityOverview = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const [er, rel, hs] = await Promise.all([qlErrorRows(nowMs), db.collection('platformReleases').orderBy('atMs', 'desc').limit(50).get(), db.doc('platformJobs/health').get()]);
  const errors = qlErrors(er.rows, nowMs); const releases = rel.docs.map((d) => ({ id: d.id, ...d.data() })); const cmp = qlSince(releases, er.rows.map((r) => r.atMs), nowMs); const h = hs.exists ? hs.data() : null;
  return { errors, truncated: er.truncated, releases: releases.map((r, i) => ({ id: r.id, version: String(r.version || ''), title: String(r.title || ''), notes: String(r.notes || ''), kind: String(r.kind || ''), commit: String(r.commit || ''), atMs: Number(r.atMs) || 0, byEmail: String(r.byEmail || ''), status: r.status === 'rolled-back' ? 'rolled-back' : 'live', rollbackNote: String(r.rollbackNote || ''), rolledBackAtMs: Number(r.rolledBackAtMs) || 0, ...cmp[i] })),
    health: h ? { atMs: qlMs(h.at), ok: h.ok === true, problems: Array.isArray(h.problems) ? h.problems.slice(0, 10).map((p) => String(p).slice(0, 200)) : [], ...qlUptime(h.history) } : null, environments: 'One live project only. There is no separate staging copy, so releases are recorded here as they go live.', now: nowMs };
});
exports.adminReleaseAdd = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const c = qlReleaseCheck(request.data); if (!c.ok) throw new HttpsError('invalid-argument', c.problems.join(' ')); const id = 'v-' + c.value.version.toLowerCase(); const nowMs = Date.now();
  try { await db.runTransaction(async (tx) => { tx.create(db.doc('platformReleases/' + id), { ...c.value, atMs: nowMs, by: uid, byEmail: email, status: 'live', rollbackNote: '', rolledBackAtMs: 0 }); accessAudit(tx, uid, email, 'release-add', '', c.value.title, { id, version: c.value.version, kind: c.value.kind }); }); } catch (e) { if (e && (e.code === 'already-exists' || e.code === 6)) throw new HttpsError('failed-precondition', 'This version is already recorded.'); throw e; }
  return { id, version: c.value.version };
});
// Records that a release was taken back. It does not change the live site; the code is reverted in GitHub and redeployed by you.
exports.adminReleaseRollback = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const why = checkReason(d.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error); const id = text(d.releaseId, 60); if (!/^v-[0-9a-z][0-9a-z._-]{0,29}$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown release.');
  return db.runTransaction(async (tx) => { const s = await tx.get(db.doc('platformReleases/' + id)); if (!s.exists) throw new HttpsError('not-found', 'Unknown release.'); if (s.data().status === 'rolled-back') throw new HttpsError('failed-precondition', 'This release is already marked as rolled back.');
    const nowMs = Date.now(); tx.set(db.doc('platformReleases/' + id), { ...s.data(), status: 'rolled-back', rollbackNote: why.reason, rolledBackAtMs: nowMs }); accessAudit(tx, uid, email, 'release-rollback', '', why.reason, { id, version: String(s.data().version || '') }); return { id, status: 'rolled-back' }; });
});
exports.qualityWatch = onSchedule({ schedule: '40 */6 * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 120 }, async () => {
  try { const nowMs = Date.now(); const [er, hs] = await Promise.all([qlErrorRows(nowMs), db.doc('platformJobs/health').get()]); const h = hs.exists ? hs.data() : null; const r = await upsertSecurityFindings(qlFindings(qlErrors(er.rows, nowMs), h ? qlMs(h.at) : 0, h ? h.history : [], nowMs)); logger.info('quality watch', r); } catch (e) { logger.error('quality watch failed', e); }
});

// --- notify rules begin ---
// Mark 4 batch B4 (SA-116 to SA-120): pure rules for automatic renewal and payment reminders, the cooldown between reminders, and delivery and read tracking. Delivery is inside the app only.
const NF_DAY = 86400000;
const NF_KINDS = ['renewal', 'payment'];
const nfInt = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
function nfPolicy(p) { const x = p || {}; return { autoRenewal: x.autoRenewal === true, autoPayment: x.autoPayment === true, renewalDays: nfInt(x.renewalDays, 1, 30, 7), cooldownDays: nfInt(x.cooldownDays, 1, 60, 7) }; }
function nfPolicyCheck(d) {
  const x = d || {}; const problems = []; if (typeof x.autoRenewal !== 'boolean' || typeof x.autoPayment !== 'boolean') problems.push('Choose on or off for each automatic reminder.');
  if (!Number.isInteger(x.renewalDays) || x.renewalDays < 1 || x.renewalDays > 30) problems.push('Renewal notice: 1 to 30 days before.'); if (!Number.isInteger(x.cooldownDays) || x.cooldownDays < 1 || x.cooldownDays > 60) problems.push('Wait between reminders: 1 to 60 days.');
  return { ok: !problems.length, problems, value: { autoRenewal: x.autoRenewal === true, autoPayment: x.autoPayment === true, renewalDays: x.renewalDays, cooldownDays: x.cooldownDays } };
}
// billing: the school's billing record (status, trialEnds Timestamp-like, renewsOn 'YYYY-MM-DD'); overdue: how many overdue invoices. One school can match more than one reason.
function nfReasons(billing, overdue, nowMs, days) {
  const b = billing || {}; const out = []; const trialMs = b.trialEnds && typeof b.trialEnds.toMillis === 'function' ? b.trialEnds.toMillis() : 0;
  if (b.status === 'trial' && trialMs) { const left = Math.ceil((trialMs - nowMs) / NF_DAY); if (left <= days && left >= -14) out.push({ kind: 'renewal', reason: left < 0 ? 'trial-ended' : 'trial-ending', daysLeft: left }); }
  if (b.status === 'active' && typeof b.renewsOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.renewsOn) && Number.isFinite(Date.parse(b.renewsOn))) { const left = Math.ceil((Date.parse(b.renewsOn) - nowMs) / NF_DAY); if (left <= days && left >= -14) out.push({ kind: 'renewal', reason: 'plan-renewal', daysLeft: left }); }
  if (Number(overdue) > 0) out.push({ kind: 'payment', reason: 'invoice-overdue', daysLeft: null, count: Number(overdue) });
  return out;
}
function nfMessage(reason, daysLeft, count) {
  if (reason === 'trial-ending') return { title: 'Your trial ends ' + (daysLeft <= 0 ? 'today' : 'in ' + daysLeft + ' day' + (daysLeft === 1 ? '' : 's')), body: 'Your AZIZ trial is about to end. Contact AZIZ to choose a plan and continue without a break.' };
  if (reason === 'trial-ended') return { title: 'Your trial has ended', body: 'Your AZIZ trial has ended. Contact AZIZ to choose a plan so your school can keep using the system.' };
  if (reason === 'plan-renewal') return { title: daysLeft < 0 ? 'Your plan renewal date has passed' : 'Your plan renews ' + (daysLeft === 0 ? 'today' : 'in ' + daysLeft + ' day' + (daysLeft === 1 ? '' : 's')), body: 'Please check that your AZIZ invoice is paid so your school runs without interruption.' };
  return { title: 'Payment overdue', body: 'You have ' + (count === 1 ? 'an overdue AZIZ invoice' : count + ' overdue AZIZ invoices') + '. Please pay using the instructions on the invoice, or contact AZIZ support if you already paid.' };
}
// ledger: { 'schoolId_kind': lastSentMs }. Returns what is due, and whether the wait since the last reminder has passed.
function nfPlan(rows, ledger, policy, nowMs) {
  const out = []; for (const r of Array.isArray(rows) ? rows : []) for (const x of nfReasons(r.billing, r.overdue, nowMs, policy.renewalDays)) { const last = Number(ledger && ledger[r.schoolId + '_' + x.kind]) || 0; const m = nfMessage(x.reason, x.daysLeft, x.count); out.push({ schoolId: r.schoolId, name: r.name, kind: x.kind, reason: x.reason, daysLeft: x.daysLeft, count: x.count || 0, lastMs: last, sendable: !last || nowMs - last >= policy.cooldownDays * NF_DAY, title: m.title, body: m.body }); }
  return out.sort((a, b) => Number(b.sendable) - Number(a.sendable) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) || (a.kind < b.kind ? -1 : 1));
}
// sent: [{ id, kind, title, atMs, recipients }]; inbox: { 'messageId|schoolId': readAtMs or 0 for delivered and unread, absent when not delivered }.
function nfStats(sent, inbox, nowMs) {
  const rows = []; const per = {};
  for (const m of Array.isArray(sent) ? sent : []) {
    let delivered = 0; let read = 0; const rec = (m.recipients || []).slice(0, 100);
    for (const s of rec) { const k = m.id + '|' + s; if (!(k in inbox)) continue; delivered += 1; const p = (per[s] = per[s] || { sentOld: 0, read: 0 }); if (inbox[k]) { read += 1; p.read += 1; } if (nowMs - m.atMs > 7 * NF_DAY) p.sentOld += 1; }
    rows.push({ id: m.id, kind: m.kind, title: m.title, atMs: m.atMs, recipients: (m.recipients || []).length, checked: rec.length, delivered, read, readPct: delivered ? Math.round((read / delivered) * 100) : null });
  }
  const silent = Object.entries(per).filter(([, p]) => p.sentOld > 0 && p.read === 0).map(([schoolId]) => schoolId).sort();
  return { rows, silent };
}
// --- notify rules end ---
const nfMs = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : 0);
async function nfLoad(nowMs) {
  const sch = await db.collection('schools').limit(501).get(); const live = sch.docs.slice(0, 500).filter((d) => d.data().archived !== true); const bills = live.length ? await db.getAll(...live.map((d) => db.doc('schools/' + d.id + '/billing/main'))) : [];
  const rows = []; for (let i = 0; i < live.length; i += 20) { const part = live.slice(i, i + 20); const counts = await Promise.all(part.map((d) => db.collection('schools/' + d.id + '/invoices').where('status', '==', 'overdue').count().get().then((c) => c.data().count))); part.forEach((d, j) => rows.push({ schoolId: d.id, name: String(d.data().name || d.id), billing: bills[i + j].exists ? bills[i + j].data() : null, overdue: counts[j] })); }
  const led = await db.doc('platformJobs/notify').get(); const pol = await db.doc('platformConfig/notifyPolicy').get();
  return { rows, ledger: (led.exists && led.data().items) || {}, policy: nfPolicy(pol.exists ? pol.data() : null), truncated: sch.size > 500 };
}
// Sends the due reminders for the given kinds: one inbox copy per school, one log entry per message text, and the ledger of what was sent when. Delivery is inside the app only.
async function nfSend(kinds, nowMs, by, byEmail, audience) {
  const L = await nfLoad(nowMs); const due = nfPlan(L.rows, L.ledger, L.policy, nowMs).filter((x) => x.sendable && kinds.includes(x.kind)).slice(0, 100); if (!due.length) return { sent: 0, schools: 0 };
  const groups = new Map(); for (const x of due) { const k = x.kind + '|' + x.title + '|' + x.body; if (!groups.has(k)) groups.set(k, { kind: x.kind, title: x.title, body: x.body, ids: [] }); groups.get(k).ids.push(x.schoolId); }
  const items = { ...L.ledger }; let auditId = '';
  await db.runTransaction(async (tx) => {
    if (by !== 'system') auditId = accessAudit(tx, by, byEmail, 'notify-send', '', 'Reminders: ' + kinds.join(', '), { schools: due.length, kinds });
    for (const g of groups.values()) { const id = newEventId('M'); const log = { kind: g.kind, title: g.title, body: g.body, audience: audience, recipients: g.ids, by, at: Timestamp.fromMillis(nowMs) }; if (auditId) log.auditId = auditId; tx.set(db.doc('platformMessages/' + id), log); for (const s of g.ids) { tx.set(db.doc('schools/' + s + '/platformInbox/' + id), { kind: g.kind, title: g.title, body: g.body, at: Timestamp.fromMillis(nowMs) }); items[s + '_' + g.kind] = nowMs; } }
    tx.set(db.doc('platformJobs/notify'), { items, at: Timestamp.fromMillis(nowMs) });
  });
  return { sent: groups.size, schools: due.length };
}
exports.adminNotifyPreview = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const L = await nfLoad(nowMs); const plan = nfPlan(L.rows, L.ledger, L.policy, nowMs);
  return { policy: L.policy, due: plan.map((x) => ({ schoolId: x.schoolId, name: x.name, kind: x.kind, reason: x.reason, daysLeft: x.daysLeft, count: x.count, sendable: x.sendable, lastMs: x.lastMs, title: x.title })).slice(0, 300), sendable: plan.filter((x) => x.sendable).length, truncated: L.truncated, now: nowMs };
});
exports.adminNotifyPolicySet = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const why = checkReason(d.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error); const c = nfPolicyCheck(d); if (!c.ok) throw new HttpsError('invalid-argument', c.problems.join(' '));
  return db.runTransaction(async (tx) => { const old = await tx.get(db.doc('platformConfig/notifyPolicy')); tx.set(db.doc('platformConfig/notifyPolicy'), c.value); accessAudit(tx, uid, email, 'notify-policy-set', '', why.reason, { before: old.exists ? old.data() : null, after: c.value }); return { policy: c.value }; });
});
exports.adminNotifyRun = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; if (!NF_KINDS.includes(d.kind)) throw new HttpsError('invalid-argument', 'Choose renewal or payment reminders.');
  return nfSend([d.kind], Date.now(), uid, email, 'Reminder sent by ' + email);
});
// Each morning, sends the reminders the policy has switched on. Both are off until an administrator turns them on.
exports.notifyWatch = onSchedule({ schedule: '20 9 * * *', timeZone: 'Asia/Kolkata', memory: '512MiB', timeoutSeconds: 300 }, async () => {
  try { const nowMs = Date.now(); const pol = await db.doc('platformConfig/notifyPolicy').get(); const p = nfPolicy(pol.exists ? pol.data() : null); const kinds = [...(p.autoRenewal ? ['renewal'] : []), ...(p.autoPayment ? ['payment'] : [])]; if (!kinds.length) return; logger.info('notify watch', await nfSend(kinds, nowMs, 'system', '', 'Automatic reminder')); } catch (e) { logger.error('notify watch failed', e); }
});
// Delivery and reading for the latest messages (checks up to 100 schools per message), and schools that have not opened anything sent over a week ago. Read only.
exports.adminMessageStats = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const snap = await db.collection('platformMessages').orderBy('at', 'desc').limit(15).get();
  const sent = snap.docs.map((d) => ({ id: d.id, kind: String(d.data().kind || ''), title: String(d.data().title || ''), atMs: nfMs(d.data().at), recipients: Array.isArray(d.data().recipients) ? d.data().recipients : [] })); const inbox = {};
  for (const m of sent) { const rec = m.recipients.slice(0, 100); const docs = rec.length ? await db.getAll(...rec.map((s) => db.doc('schools/' + s + '/platformInbox/' + m.id))) : []; docs.forEach((x, i) => { if (x.exists) inbox[m.id + '|' + rec[i]] = nfMs(x.data().readAt); }); }
  const st = nfStats(sent, inbox, nowMs); const ids = st.silent.slice(0, 100); const names = ids.length ? await db.getAll(...ids.map((s) => db.doc('schools/' + s))) : [];
  return { messages: st.rows, silent: ids.map((s, i) => ({ schoolId: s, name: names[i].exists ? String(names[i].data().name || s) : s })), now: nowMs };
});

// --- usage rules begin (pure code: no database access, so the unit tests can run it on its own) ---
// Mark 4, batch B5 (SA-201 to SA-205): which sections of the tuition and coaching apps are opened. One small record per account per day holds only a count per section:
// no names, no student or fee details. The page is the official menu of each app, so an unknown section name is ignored.
const US_NAV = {
  tuition: ['Dashboard', 'Students', 'Batches', 'Fees', 'Attendance', 'Reports', 'Settings'],
  coaching: ['Dashboard', 'Students', 'Teachers', 'Subjects', 'Batches', 'Fees', 'Expenses', 'Attendance', 'Timetable', 'Examinations', 'Announcements', 'Reports', 'Settings'],
  teacher: ['Dashboard', 'Batches', 'Attendance', 'Timetable', 'Examinations', 'Announcements'],
};
const US_FEATURES = [...new Set([...US_NAV.tuition, ...US_NAV.coaching])];
const US_MAX_PER_CALL = 5; const US_MAX_CALLS_PER_DAY = 2000;
const usIds = (list, allowed) => { const out = []; for (const x of Array.isArray(list) ? list : []) { if (typeof x === 'string' && (allowed || US_FEATURES).includes(x) && !out.includes(x)) out.push(x); if (out.length >= US_MAX_PER_CALL) break; } return out; };
const usId = (day, tenantId) => day + '_' + actClean(tenantId);
const usFull = (cur) => Boolean(cur) && (Number(cur.calls) || 0) >= US_MAX_CALLS_PER_DAY;
function usNext(cur, nowMs, who, ids) {
  const features = { ...((cur && cur.features) || {}) };
  for (const id of ids) features[id] = (Number(features[id]) || 0) + 1;
  return { day: actDay(nowMs), tenantId: actClean(who.tenantId), type: actClean(who.type).slice(0, 20), planId: actClean(who.planId).slice(0, 40), features, calls: (cur ? Number(cur.calls) || 0 : 0) + 1, lastMs: nowMs };
}
const usOpens = (r, f) => Math.max(0, Number(r && r.features && r.features[f]) || 0);
// rows: the daily records; tenants: the accounts that exist now ([{ tenantId, type, planId }]). Records of removed accounts are ignored.
function usStats(rows, tenants, nowMs) {
  const known = new Map((tenants || []).filter((t) => t && t.tenantId).map((t) => [t.tenantId, t]));
  const list = (rows || []).filter((r) => r && typeof r.day === 'string' && known.has(r.tenantId));
  const days30 = actDays(nowMs, 30); const cur = new Set(days30); const prev = new Set(actDays(nowMs - 30 * 86400000, 30));
  const inCur = list.filter((r) => cur.has(r.day)); const inPrev = list.filter((r) => prev.has(r.day));
  const sum = (rs, f) => rs.reduce((t, r) => t + usOpens(r, f), 0);
  const users = (rs, f) => new Set(rs.filter((r) => usOpens(r, f) > 0).map((r) => r.tenantId));
  const features = US_FEATURES.map((feature) => {
    const opens = sum(inCur, feature); const before = sum(inPrev, feature);
    return { feature, opens, accounts: users(inCur, feature).size, before, changePct: before > 0 ? Math.round(((opens - before) / before) * 100) : null };
  });
  const most = features.filter((x) => x.opens > 0).sort((a, b) => b.opens - a.opens || b.accounts - a.accounts || a.feature.localeCompare(b.feature)).slice(0, 10);
  const least = features.filter((x) => x.feature !== 'Dashboard').sort((a, b) => a.opens - b.opens || a.accounts - b.accounts || a.feature.localeCompare(b.feature)).slice(0, 10);
  const adopt = (members, names) => { const ids = new Set(members.map((t) => t.tenantId)); return names.map((feature) => { const n = users(inCur.filter((r) => ids.has(r.tenantId)), feature).size; return { feature, accounts: n, pct: ids.size ? Math.round((n / ids.size) * 100) : 0 }; }); };
  const byType = ['tuition', 'coaching'].map((type) => { const members = [...known.values()].filter((t) => t.type === type); return { type, accounts: members.length, features: adopt(members, US_NAV[type]) }; });
  const planIds = [...new Set([...known.values()].map((t) => t.planId || 'none'))].sort();
  const byPlan = planIds.map((planId) => { const members = [...known.values()].filter((t) => (t.planId || 'none') === planId); return { planId, accounts: members.length, features: adopt(members, US_FEATURES) }; });
  const days56 = actDays(nowMs, 56); const total = known.size; const weeks = [];
  for (let i = 0; i < 8; i++) { const set = new Set(days56.slice(i * 7, i * 7 + 7)); const rs = list.filter((r) => set.has(r.day)); const using = new Set(rs.filter((r) => US_FEATURES.some((f) => usOpens(r, f) > 0)).map((r) => r.tenantId)).size; weeks.push({ from: days56[i * 7], opens: rs.reduce((t, r) => t + US_FEATURES.reduce((s, f) => s + usOpens(r, f), 0), 0), accounts: using, adoptionPct: total ? Math.round((using / total) * 100) : 0 }); }
  const usingNow = new Set(inCur.filter((r) => US_FEATURES.some((f) => usOpens(r, f) > 0)).map((r) => r.tenantId)).size;
  return { accounts: total, accountsUsing: usingNow, opens: features.reduce((t, x) => t + x.opens, 0), most, least, byType, byPlan, weeks, features, firstDay: list.reduce((m, r) => (!m || r.day < m ? r.day : m), '') };
}
// --- usage rules end ---

// Called by the tuition and coaching apps when someone opens a section. It checks the person belongs to the account, keeps only official section names and adds to today's counts.
exports.recordFeatureUse = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const ctx = await requireMember(request, request.data, ['owner', 'teacher']);
  const ids = usIds((request.data || {}).features, ctx.role === 'teacher' ? US_NAV.teacher : (US_NAV[ctx.inst.type] || []));
  if (!ids.length) return { ok: true, recorded: 0 };
  const nowMs = Date.now(); const ref = db.doc('platformUsage/' + usId(actDay(nowMs), ctx.tenantId)); let done = 0;
  await recordActivity({ uid: ctx.uid, tenantId: ctx.tenantId, role: ctx.role, type: ctx.inst.type }, nowMs);
  await db.runTransaction(async (tx) => { const s = await tx.get(ref); const cur = s.exists ? s.data() : null; if (usFull(cur)) return; tx.set(ref, usNext(cur, nowMs, { tenantId: ctx.tenantId, type: ctx.inst.type, planId: ctx.inst.planId }, ids)); done = ids.length; });
  return { ok: true, recorded: done };
});

exports.adminUsageAnalytics = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const from = actDays(nowMs, 60)[0];
  const [snap, inst] = await Promise.all([db.collection('platformUsage').where('day', '>=', from).limit(20001).get(), db.collection('institutions').select('type', 'planId', 'status').limit(2001).get()]);
  const tenants = inst.docs.slice(0, 2000).map((d) => ({ tenantId: d.id, type: d.data().type, planId: String(d.data().planId || ''), status: d.data().status || 'active' })).filter((t) => t.status !== 'archived');
  return { ...usStats(snap.docs.slice(0, 20000).map((d) => d.data()), tenants, nowMs), truncated: snap.size > 20000 || inst.size > 2000, now: nowMs };
});

// Old daily usage records are removed every night, keeping the same 120 days as the activity records.
exports.usagePrune = onSchedule({ schedule: '50 4 * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 300 }, async () => {
  const cutoff = actDay(Date.now() - ACT_KEEP_DAYS * 86400000); let removed = 0;
  for (let i = 0; i < 20; i++) { const snap = await db.collection('platformUsage').where('day', '<=', cutoff).limit(400).get(); if (snap.empty) break; const batch = db.batch(); snap.docs.forEach((d) => batch.delete(d.ref)); await batch.commit(); removed += snap.size; if (snap.size < 400) break; }
  logger.info('usage pruned', removed);
});

// --- comms rules begin (pure code: no database access, so the unit tests can run it on its own) ---
// Mark 4, batch B6 (SA-281, SA-284): message templates with fill-in words, and messages that go out at a chosen time. Delivery is inside each school's own dashboard only.
const CS_KINDS = ['announcement', 'renewal', 'payment', 'maintenance', 'targeted'];
const CS_FILL = ['schoolName', 'planName']; const CS_MAX_SCHOOLS = 450; const CS_MAX_TEMPLATES = 100;
const CS_MIN_AHEAD_MS = 5 * 60000; const CS_MAX_AHEAD_MS = 90 * 86400000; const CS_STUCK_MS = 30 * 60000; const CS_PER_RUN = 3;
const csFillOk = (s) => [...String(s).matchAll(/\{([A-Za-z]*)\}/g)].every((m) => CS_FILL.includes(m[1]));
const csRender = (s, vars) => String(s).replace(/\{(schoolName|planName)\}/g, (m, k) => String((vars && vars[k]) || '').slice(0, 80));
function csTemplateCheck(v) {
  const x = v || {}; const errors = []; const name = text(x.name, 60); const title = text(x.title, 100); const body = text(x.body, 1000);
  if (name.length < 3) errors.push('Give the template a name of at least 3 characters.');
  if (!CS_KINDS.includes(x.kind)) errors.push('Choose a message type.');
  if (title.length < 3) errors.push('The title needs at least 3 characters.');
  if (body.length < 5) errors.push('The message needs at least 5 characters.');
  if (!csFillOk(title) || !csFillOk(body)) errors.push('Only {schoolName} and {planName} can be used inside curly brackets.');
  return errors.length ? { ok: false, error: errors[0], errors } : { ok: true, clean: { name, kind: x.kind, title, body } };
}
function csAudienceCheck(audience, ids) {
  const a = typeof audience === 'string' ? audience : '';
  if (a === 'all' || ['status:trial', 'status:active', 'status:suspended'].includes(a) || /^plan:[A-Za-z0-9_-]{1,40}$/.test(a)) return { ok: true, clean: { audience: a, ids: [] } };
  if (a === 'ids') { const list = [...new Set((Array.isArray(ids) ? ids : []).map((i) => (typeof i === 'string' ? i.trim() : '')).filter((i) => /^[A-Za-z0-9_-]{1,40}$/.test(i)))]; if (!list.length) return { ok: false, error: 'Add at least one school ID.' }; if (list.length > CS_MAX_SCHOOLS) return { ok: false, error: 'At most ' + CS_MAX_SCHOOLS + ' schools at a time.' }; return { ok: true, clean: { audience: 'ids', ids: list } }; }
  return { ok: false, error: 'Choose who receives it.' };
}
// rows: [{ schoolId, name, archived, status, plan }]. Archived schools never receive anything. A chosen ID that is not a live school is skipped.
function csResolve(rows, audience, ids) {
  const live = (rows || []).filter((r) => r && r.schoolId && r.archived !== true); let out;
  if (audience === 'all') out = live; else if (audience === 'ids') { const want = new Set(ids || []); out = live.filter((r) => want.has(r.schoolId)); }
  else if (String(audience).startsWith('status:')) out = live.filter((r) => (r.status || 'no plan') === audience.slice(7)); else if (String(audience).startsWith('plan:')) out = live.filter((r) => r.plan === audience.slice(5)); else out = [];
  return out.slice(0, CS_MAX_SCHOOLS);
}
const csLabel = (audience, planName) => (audience === 'all' ? 'All schools (not archived)' : audience === 'ids' ? 'Chosen schools' : audience === 'status:trial' ? 'Schools on trial' : audience === 'status:active' ? 'Active schools' : audience === 'status:suspended' ? 'Suspended schools' : 'Schools on the ' + (planName || String(audience).slice(5)) + ' plan');
function csWhenCheck(sendAtMs, nowMs) {
  const t = Number(sendAtMs); if (!Number.isFinite(t)) return { ok: false, error: 'Choose a date and time.' };
  if (t < nowMs + CS_MIN_AHEAD_MS) return { ok: false, error: 'Choose a time at least 5 minutes from now.' };
  if (t > nowMs + CS_MAX_AHEAD_MS) return { ok: false, error: 'Choose a time within the next 90 days.' };
  return { ok: true, ms: Math.round(t) };
}
// rows: scheduled records. Returns what the watcher should do: send the oldest due ones (a few at a time) and give up on any that began sending long ago and never finished.
function csDue(rows, nowMs) {
  const list = (rows || []).filter((r) => r && r.id);
  return { send: list.filter((r) => r.status === 'pending' && Number(r.sendAtMs) <= nowMs).sort((a, b) => Number(a.sendAtMs) - Number(b.sendAtMs) || String(a.id).localeCompare(String(b.id))).slice(0, CS_PER_RUN),
    stuck: list.filter((r) => r.status === 'sending' && nowMs - (Number(r.claimedMs) || 0) > CS_STUCK_MS) };
}
// --- comms rules end ---

const csReason = (v) => { const r = text(v, 300); return r.length >= 5 ? { ok: true, reason: r } : { ok: false, error: 'Give a reason of at least 5 characters.' }; };
async function csSchoolRows() {
  const sch = await db.collection('schools').limit(501).get(); const docs = sch.docs.slice(0, 500);
  const bills = docs.length ? await db.getAll(...docs.map((d) => db.doc('schools/' + d.id + '/billing/main'))) : [];
  return { rows: docs.map((d, i) => { const b = bills[i].exists ? bills[i].data() : null; return { schoolId: d.id, name: String(d.data().name || d.id), archived: d.data().archived === true, status: (b && b.status) || 'no plan', plan: (b && b.plan) || '' }; }), truncated: sch.size > 500 };
}

exports.adminTemplateList = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  await requirePlatformAdmin(request); const snap = await db.collection('platformTemplates').limit(200).get();
  const items = snap.docs.map((d) => { const x = d.data(); return { id: d.id, name: x.name, kind: x.kind, title: x.title, body: x.body, updatedMs: Number(x.updatedMs) || 0 }; }).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return { items, kinds: CS_KINDS, fill: CS_FILL };
});

exports.adminTemplateSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request); const d = request.data || {}; const c = csTemplateCheck(d); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
  const id = d.id === undefined || d.id === '' ? '' : text(d.id, 40); if (id && !/^TPL-[A-Za-z0-9_-]+$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown template.');
  const nowMs = Date.now(); const newId = id || newEventId('TPL');
  await db.runTransaction(async (tx) => {
    const ref = db.doc('platformTemplates/' + newId); const found = await tx.get(ref);
    if (id && !found.exists) throw new HttpsError('not-found', 'That template no longer exists.');
    if (!id) { const count = await db.collection('platformTemplates').limit(CS_MAX_TEMPLATES + 1).get(); if (count.size >= CS_MAX_TEMPLATES) throw new HttpsError('failed-precondition', 'You can keep up to ' + CS_MAX_TEMPLATES + ' templates. Delete one first.'); }
    accessAudit(tx, uid, email, id ? 'template-updated' : 'template-created', '', 'Template: ' + c.clean.name, { id: newId, kind: c.clean.kind });
    tx.set(ref, { ...c.clean, updatedMs: nowMs, by: uid });
  });
  return { ok: true, id: newId };
});

exports.adminTemplateDelete = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request); const id = text((request.data || {}).id, 40); if (!/^TPL-[A-Za-z0-9_-]+$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown template.');
  await db.runTransaction(async (tx) => { const ref = db.doc('platformTemplates/' + id); const s = await tx.get(ref); if (!s.exists) throw new HttpsError('not-found', 'That template no longer exists.'); accessAudit(tx, uid, email, 'template-deleted', '', 'Template: ' + String(s.data().name || id), { id }); tx.delete(ref); });
  return { ok: true };
});

exports.adminSchedulePreview = onCall({ memory: '512MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const d = request.data || {}; const a = csAudienceCheck(d.audience, d.ids); if (!a.ok) throw new HttpsError('invalid-argument', a.error);
  const { rows, truncated } = await csSchoolRows(); const picked = csResolve(rows, a.clean.audience, a.clean.ids); const first = picked[0];
  return { count: picked.length, names: picked.slice(0, 10).map((r) => r.name), sample: first ? { title: csRender(text(d.title, 100), { schoolName: first.name, planName: first.plan }), body: csRender(text(d.body, 1000), { schoolName: first.name, planName: first.plan }) } : null, truncated };
});

exports.adminScheduleCreate = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const nowMs = Date.now();
  let content = d; if (d.templateId) { const t = await db.doc('platformTemplates/' + text(d.templateId, 40)).get(); if (!t.exists) throw new HttpsError('not-found', 'That template no longer exists.'); content = t.data(); }
  const c = csTemplateCheck({ name: 'scheduled', kind: content.kind, title: content.title, body: content.body }); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
  const a = csAudienceCheck(d.audience, d.ids); if (!a.ok) throw new HttpsError('invalid-argument', a.error); const w = csWhenCheck(d.sendAtMs, nowMs); if (!w.ok) throw new HttpsError('invalid-argument', w.error); const why = csReason(d.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  const { rows } = await csSchoolRows(); if (!csResolve(rows, a.clean.audience, a.clean.ids).length) throw new HttpsError('failed-precondition', 'No school matches that audience right now.');
  const id = newEventId('S'); let auditId = '';
  await db.runTransaction(async (tx) => { auditId = accessAudit(tx, uid, email, 'message-scheduled', '', why.reason, { id, audience: a.clean.audience, sendAtMs: w.ms, title: c.clean.title }); tx.set(db.doc('platformScheduled/' + id), { kind: c.clean.kind, title: c.clean.title, body: c.clean.body, audience: a.clean.audience, ids: a.clean.ids, sendAtMs: w.ms, status: 'pending', by: uid, byEmail: email, createdMs: nowMs, reason: why.reason, auditId }); });
  return { ok: true, id, sendAtMs: w.ms };
});

exports.adminScheduleCancel = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request); const id = text((request.data || {}).id, 40); const why = csReason((request.data || {}).reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  if (!/^S-[A-Za-z0-9_-]+$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown scheduled message.');
  await db.runTransaction(async (tx) => { const ref = db.doc('platformScheduled/' + id); const s = await tx.get(ref); if (!s.exists) throw new HttpsError('not-found', 'That scheduled message no longer exists.'); if (s.data().status !== 'pending') throw new HttpsError('failed-precondition', 'It is already ' + s.data().status + ', so it cannot be cancelled.'); accessAudit(tx, uid, email, 'schedule-cancelled', '', why.reason, { id }); tx.update(ref, { status: 'cancelled', cancelledMs: Date.now() }); });
  return { ok: true };
});

exports.adminScheduleList = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  await requirePlatformAdmin(request); const [snap, plans] = await Promise.all([db.collection('platformScheduled').orderBy('createdMs', 'desc').limit(50).get(), db.collection('plans').limit(50).get()]);
  return { items: snap.docs.map((d) => { const x = d.data(); return { id: d.id, kind: x.kind, title: x.title, audience: x.audience, ids: x.ids || [], sendAtMs: x.sendAtMs, status: x.status, schools: Number(x.schools) || 0, messageId: x.messageId || '', error: x.error || '', byEmail: x.byEmail || '', createdMs: x.createdMs }; }), plans: plans.docs.map((d) => ({ id: d.id, name: String(d.data().name || d.id) })), now: Date.now() };
});

// Sends one scheduled message: one master record, and one message in each chosen school's own inbox with its own name and plan filled in.
async function csDeliver(s, nowMs) {
  const { rows } = await csSchoolRows(); const picked = csResolve(rows, s.audience, s.ids);
  if (!picked.length) return { ok: false, error: 'No school matched when the time came.' };
  const split = mqSkip(s.kind, await mqLoadPrefs(picked.map((r) => r.schoolId)), picked); const sendTo = split.send;
  if (!sendTo.length) return { ok: false, error: 'Every matching school has switched off this kind of notice, so nothing was sent.' };
  const id = newEventId('M'); let auditId = '';
  await db.runTransaction(async (tx) => {
    auditId = accessAudit(tx, s.by, s.byEmail || '', 'scheduled-send', '', 'Scheduled message ' + s.id, { schools: sendTo.length, title: s.title, switchedOff: split.skipped.length });
    tx.set(db.doc('platformMessages/' + id), { kind: s.kind, title: s.title, body: s.body, audience: csLabel(s.audience), recipients: sendTo.map((r) => r.schoolId), by: s.by, at: Timestamp.fromMillis(nowMs), auditId });
    for (const r of sendTo) tx.set(db.doc('schools/' + r.schoolId + '/platformInbox/' + id), { kind: s.kind, title: csRender(s.title, { schoolName: r.name, planName: r.plan }), body: csRender(s.body, { schoolName: r.name, planName: r.plan }), at: Timestamp.fromMillis(nowMs) });
  });
  return { ok: true, messageId: id, schools: sendTo.length };
}

exports.commsSendWatch = onSchedule({ schedule: '*/15 * * * *', timeZone: 'Asia/Kolkata', memory: '512MiB', timeoutSeconds: 300 }, async () => {
  const nowMs = Date.now(); const snap = await db.collection('platformScheduled').where('status', 'in', ['pending', 'sending']).limit(200).get();
  const due = csDue(snap.docs.map((d) => ({ id: d.id, ...d.data() })), nowMs);
  for (const s of due.stuck) await db.doc('platformScheduled/' + s.id).update({ status: 'failed', error: 'It started sending but did not finish. Check the delivery report before sending again.' });
  for (const s of due.send) {
    const ref = db.doc('platformScheduled/' + s.id); let claimed = false;
    await db.runTransaction(async (tx) => { const cur = await tx.get(ref); if (cur.exists && cur.data().status === 'pending') { tx.update(ref, { status: 'sending', claimedMs: nowMs }); claimed = true; } });
    if (!claimed) continue;
    try { const r = await csDeliver(s, nowMs); await ref.update(r.ok ? { status: 'sent', sentMs: nowMs, messageId: r.messageId, schools: r.schools } : { status: 'failed', error: r.error }); }
    catch (e) { logger.error('scheduled message failed', s.id, String((e && e.message) || e).slice(0, 120)); await ref.update({ status: 'failed', error: 'Something went wrong while sending. Nothing was marked as delivered.' }); }
  }
});

// --- marketing rules begin (pure code: no database access, so the unit tests can run it on its own) ---
// Mark 4, batch B7 (SA-241 to SA-245): referral and partner codes, campaign tracking links with UTM tags, where each new tuition or coaching signup came from, and a record of rewards owed.
// Rewards are only recorded here. Nothing is paid by the system: payouts are made by hand outside AZIZ and then marked as paid.
const MK_SITE = 'https://azizschoolmanagementsystem.com/register'; const MK_KINDS = ['referrer', 'affiliate']; const MK_MAX_RECORDS = 300; const MK_MAX_RUPEES = 100000; const MK_NEW_DAYS = 7;
const mkTag = (v) => String(v == null ? '' : v).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
const mkCodeOf = (v) => String(v == null ? '' : v).trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
function mkPartnerCheck(v, creating) {
  const x = v || {}; const errors = []; const name = text(x.name, 60); const contact = text(x.contact, 100); const rewardNote = text(x.rewardNote, 200); const code = mkCodeOf(x.code);
  if (name.length < 3) errors.push('Give the partner a name of at least 3 characters.');
  if (!MK_KINDS.includes(x.kind)) errors.push('Choose referrer or affiliate.');
  if (!['active', 'paused'].includes(x.status)) errors.push('Choose active or paused.');
  if (creating && !/^[A-Z0-9]{4,20}$/.test(code)) errors.push('The code needs 4 to 20 letters or numbers.');
  return errors.length ? { ok: false, error: errors[0], errors } : { ok: true, clean: { name, kind: x.kind, status: x.status, contact, rewardNote, ...(creating ? { code } : {}) } };
}
function mkCampaignCheck(v) {
  const x = v || {}; const errors = []; const name = text(x.name, 60); const source = mkTag(x.source); const medium = mkTag(x.medium); const campaign = mkTag(x.campaign); const partnerId = x.partnerId ? text(x.partnerId, 40) : '';
  if (name.length < 3) errors.push('Give the campaign a name of at least 3 characters.');
  if (!source) errors.push('Add a source, for example facebook or school-visit.'); if (!medium) errors.push('Add a medium, for example social or flyer.'); if (!campaign) errors.push('Add a campaign tag, for example january-offer.');
  if (partnerId && !/^P-[A-Za-z0-9_-]+$/.test(partnerId)) errors.push('Unknown partner.');
  if (!['active', 'ended'].includes(x.status)) errors.push('Choose active or ended.');
  return errors.length ? { ok: false, error: errors[0], errors } : { ok: true, clean: { name, source, medium, campaign, partnerId, status: x.status } };
}
const mkLink = (c, code) => MK_SITE + '?utm_source=' + c.source + '&utm_medium=' + c.medium + '&utm_campaign=' + c.campaign + (code ? '&ref=' + code : '');
// What a signup page may send. Anything else is dropped; text is cut to safe characters. Returns null when there is nothing to record.
function mkAttrClean(raw) {
  const x = raw || {}; const out = { source: mkTag(x.utm_source), medium: mkTag(x.utm_medium), campaign: mkTag(x.utm_campaign), ref: mkCodeOf(x.ref) };
  return out.source || out.medium || out.campaign || out.ref ? out : null;
}
function mkRewardCheck(v) {
  const x = v || {}; const errors = []; const note = text(x.note, 300); const amount = Number(x.amountRupees); const tenantId = x.tenantId ? text(x.tenantId, 40) : '';
  if (!/^P-[A-Za-z0-9_-]+$/.test(String(x.partnerId || ''))) errors.push('Choose a partner.');
  if (!Number.isInteger(amount) || amount < 1 || amount > MK_MAX_RUPEES) errors.push('The amount must be a whole number of rupees from 1 to ' + MK_MAX_RUPEES + '.');
  if (note.length < 5) errors.push('Give a reason of at least 5 characters.');
  if (tenantId && !/^ins-[0-9a-f]{20}$/.test(tenantId)) errors.push('Unknown account.');
  return errors.length ? { ok: false, error: errors[0], errors } : { ok: true, clean: { partnerId: x.partnerId, tenantId, amountRupees: amount, note } };
}
const MK_NEXT = { pending: ['approved', 'void'], approved: ['paid', 'void'], paid: [], void: [] };
const mkRewardNext = (from, to) => (MK_NEXT[from] || []).includes(to);
const mkPaidPlan = (planId) => Boolean(planId) && !/_free$/.test(String(planId));
// att: attribution records; plans: { accountId: planId }; partners: [{ id, name, code }]; rewards: [{ partnerId, amountRupees, status }].
function mkReport(att, plans, partners, rewards, nowMs) {
  const rows = (att || []).filter((a) => a && a.tenantId); const paid = (a) => mkPaidPlan(plans && plans[a.tenantId]);
  const group = (key) => { const m = new Map(); for (const a of rows) { const k = a[key] || 'none'; const g = m.get(k) || { name: k, signups: 0, paid: 0 }; g.signups++; if (paid(a)) g.paid++; m.set(k, g); } return [...m.values()].sort((a, b) => b.signups - a.signups || a.name.localeCompare(b.name)); };
  const sum = (list, status) => list.filter((r) => r.status === status).reduce((t, r) => t + (Number(r.amountRupees) || 0), 0);
  const byPartner = (partners || []).map((p) => { const mine = rows.filter((a) => a.partnerId === p.id); const rw = (rewards || []).filter((r) => r.partnerId === p.id); return { id: p.id, name: p.name, code: p.code, signups: mine.length, paid: mine.filter(paid).length, pendingRupees: sum(rw, 'pending'), approvedRupees: sum(rw, 'approved'), paidRupees: sum(rw, 'paid') }; }).sort((a, b) => b.signups - a.signups || a.name.localeCompare(b.name));
  const signups = rows.length; const paidCount = rows.filter(paid).length;
  return { signups, last30: rows.filter((a) => nowMs - (Number(a.createdMs) || 0) <= 30 * 86400000).length, withPartner: rows.filter((a) => a.partnerId).length, paid: paidCount, paidPct: signups ? Math.round((paidCount / signups) * 100) : 0, bySource: group('source'), byMedium: group('medium'), byCampaign: group('campaign'), byPartner };
}
// --- marketing rules end ---

const mkId = (v, prefix) => { const s = text(v, 40); return new RegExp('^' + prefix + '-[A-Za-z0-9_-]+$').test(s) ? s : ''; };

exports.adminPartnerList = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  await requirePlatformAdmin(request); const snap = await db.collection('platformPartners').limit(MK_MAX_RECORDS).get();
  return { items: snap.docs.map((d) => { const x = d.data(); return { id: d.id, name: x.name, kind: x.kind, status: x.status, contact: x.contact || '', rewardNote: x.rewardNote || '', code: x.code, createdMs: Number(x.createdMs) || 0 }; }).sort((a, b) => String(a.name).localeCompare(String(b.name))) };
});

exports.adminPartnerSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request); const d = request.data || {}; const id = d.id ? mkId(d.id, 'P') : ''; if (d.id && !id) throw new HttpsError('invalid-argument', 'Unknown partner.');
  const c = mkPartnerCheck(d, !id); if (!c.ok) throw new HttpsError('invalid-argument', c.error); const newId = id || newEventId('P'); const nowMs = Date.now();
  await db.runTransaction(async (tx) => {
    const ref = db.doc('platformPartners/' + newId); const found = await tx.get(ref);
    if (id) { if (!found.exists) throw new HttpsError('not-found', 'That partner no longer exists.'); tx.update(ref, { ...c.clean, updatedMs: nowMs }); }
    else {
      const all = await db.collection('platformPartners').limit(MK_MAX_RECORDS + 1).get(); if (all.size >= MK_MAX_RECORDS) throw new HttpsError('failed-precondition', 'You can keep up to ' + MK_MAX_RECORDS + ' partners.');
      const codeRef = db.doc('platformPartnerCodes/' + c.clean.code); const taken = await tx.get(codeRef); if (taken.exists) throw new HttpsError('already-exists', 'That code is already used by another partner.');
      tx.set(codeRef, { partnerId: newId }); tx.set(ref, { ...c.clean, createdMs: nowMs, by: uid });
    }
    accessAudit(tx, uid, email, id ? 'partner-updated' : 'partner-created', '', 'Partner: ' + c.clean.name, { id: newId, kind: c.clean.kind, status: c.clean.status });
  });
  return { ok: true, id: newId };
});

exports.adminCampaignList = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  await requirePlatformAdmin(request); const [snap, partners] = await Promise.all([db.collection('platformCampaigns').limit(MK_MAX_RECORDS).get(), db.collection('platformPartners').limit(MK_MAX_RECORDS).get()]);
  const codeOf = new Map(partners.docs.map((p) => [p.id, p.data().code]));
  return { items: snap.docs.map((d) => { const x = d.data(); return { id: d.id, name: x.name, source: x.source, medium: x.medium, campaign: x.campaign, partnerId: x.partnerId || '', status: x.status, link: mkLink(x, x.partnerId ? codeOf.get(x.partnerId) || '' : ''), createdMs: Number(x.createdMs) || 0 }; }).sort((a, b) => b.createdMs - a.createdMs), partners: partners.docs.map((p) => ({ id: p.id, name: p.data().name })) };
});

exports.adminCampaignSave = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request); const d = request.data || {}; const id = d.id ? mkId(d.id, 'C') : ''; if (d.id && !id) throw new HttpsError('invalid-argument', 'Unknown campaign.');
  const c = mkCampaignCheck(d); if (!c.ok) throw new HttpsError('invalid-argument', c.error); const newId = id || newEventId('C'); const nowMs = Date.now();
  await db.runTransaction(async (tx) => {
    const ref = db.doc('platformCampaigns/' + newId); const found = await tx.get(ref); if (id && !found.exists) throw new HttpsError('not-found', 'That campaign no longer exists.');
    if (c.clean.partnerId) { const p = await tx.get(db.doc('platformPartners/' + c.clean.partnerId)); if (!p.exists) throw new HttpsError('not-found', 'That partner no longer exists.'); }
    if (!id) { const all = await db.collection('platformCampaigns').limit(MK_MAX_RECORDS + 1).get(); if (all.size >= MK_MAX_RECORDS) throw new HttpsError('failed-precondition', 'You can keep up to ' + MK_MAX_RECORDS + ' campaigns.'); }
    accessAudit(tx, uid, email, id ? 'campaign-updated' : 'campaign-created', '', 'Campaign: ' + c.clean.name, { id: newId });
    tx.set(ref, { ...c.clean, createdMs: id ? Number(found.data().createdMs) || nowMs : nowMs, updatedMs: nowMs, by: uid });
  });
  return { ok: true, id: newId };
});

exports.adminMarketingReport = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now();
  const [att, partners, rewards] = await Promise.all([db.collection('platformAttribution').limit(5001).get(), db.collection('platformPartners').limit(MK_MAX_RECORDS).get(), db.collection('platformRewards').limit(2001).get()]);
  const rows = att.docs.slice(0, 5000).map((d) => d.data()); const plans = {}; const ids = rows.map((r) => r.tenantId).filter(Boolean);
  for (let i = 0; i < ids.length; i += 200) { const got = await db.getAll(...ids.slice(i, i + 200).map((t) => db.doc('institutions/' + t))); got.forEach((g, j) => { if (g.exists) plans[ids[i + j]] = g.data().planId || ''; }); }
  return { ...mkReport(rows, plans, partners.docs.map((p) => ({ id: p.id, name: p.data().name, code: p.data().code })), rewards.docs.slice(0, 2000).map((r) => r.data()), nowMs), truncated: att.size > 5000 || rewards.size > 2000, note: 'Counts start when the signup page is updated. Link clicks are not tracked: only signups are.', now: nowMs };
});

exports.adminRewardList = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  await requirePlatformAdmin(request); const pid = (request.data || {}).partnerId ? mkId(request.data.partnerId, 'P') : ''; if ((request.data || {}).partnerId && !pid) throw new HttpsError('invalid-argument', 'Unknown partner.');
  const [snap, partners] = await Promise.all([(pid ? db.collection('platformRewards').where('partnerId', '==', pid) : db.collection('platformRewards')).orderBy('createdMs', 'desc').limit(200).get(), db.collection('platformPartners').limit(MK_MAX_RECORDS).get()]);
  return { items: snap.docs.map((d) => { const x = d.data(); return { id: d.id, partnerId: x.partnerId, tenantId: x.tenantId || '', amountRupees: x.amountRupees, note: x.note, status: x.status, createdMs: x.createdMs, byEmail: x.byEmail || '' }; }), partners: partners.docs.map((p) => ({ id: p.id, name: p.data().name })) };
});

exports.adminRewardAdd = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const c = mkRewardCheck(request.data); if (!c.ok) throw new HttpsError('invalid-argument', c.error); const id = newEventId('R'); const nowMs = Date.now();
  await db.runTransaction(async (tx) => {
    const p = await tx.get(db.doc('platformPartners/' + c.clean.partnerId)); if (!p.exists) throw new HttpsError('not-found', 'That partner no longer exists.');
    const auditId = accessAudit(tx, uid, email, 'reward-recorded', '', c.clean.note, { id, partnerId: c.clean.partnerId, amountRupees: c.clean.amountRupees });
    tx.set(db.doc('platformRewards/' + id), { ...c.clean, status: 'pending', createdMs: nowMs, by: uid, byEmail: email, auditId });
  });
  return { ok: true, id };
});

exports.adminRewardSetStatus = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const id = mkId(d.id, 'R'); if (!id) throw new HttpsError('invalid-argument', 'Unknown reward.');
  const to = String(d.status || ''); if (!['approved', 'paid', 'void'].includes(to)) throw new HttpsError('invalid-argument', 'Choose approved, paid or void.'); const why = text(d.reason, 300); if (why.length < 5) throw new HttpsError('invalid-argument', 'Give a reason of at least 5 characters.');
  await db.runTransaction(async (tx) => {
    const ref = db.doc('platformRewards/' + id); const s = await tx.get(ref); if (!s.exists) throw new HttpsError('not-found', 'That reward no longer exists.');
    if (!mkRewardNext(s.data().status, to)) throw new HttpsError('failed-precondition', 'A ' + s.data().status + ' reward cannot become ' + to + '.');
    accessAudit(tx, uid, email, 'reward-' + to, '', why, { id, from: s.data().status, amountRupees: s.data().amountRupees }); tx.update(ref, { status: to, [to + 'Ms']: Date.now() });
  });
  return { ok: true };
});

// Called by the registration page right after a new account is created. It stores where the signup came from, once, for the account's owner, within a week of creating it. It never changes the account itself.
exports.recordSignupSource = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const ctx = await requireMember(request, request.data, ['owner']); const a = mkAttrClean(request.data); if (!a) return { ok: true, recorded: false };
  const created = ctx.inst.createdAt && ctx.inst.createdAt.toMillis ? ctx.inst.createdAt.toMillis() : 0; const nowMs = Date.now(); if (!created || nowMs - created > MK_NEW_DAYS * 86400000) return { ok: true, recorded: false };
  let recorded = false;
  await db.runTransaction(async (tx) => {
    const ref = db.doc('platformAttribution/' + ctx.tenantId); const found = await tx.get(ref); if (found.exists) return;
    let partnerId = ''; if (a.ref) { const code = await tx.get(db.doc('platformPartnerCodes/' + a.ref)); if (code.exists) { const p = await tx.get(db.doc('platformPartners/' + code.data().partnerId)); if (p.exists && p.data().status === 'active') partnerId = code.data().partnerId; } }
    tx.create(ref, { tenantId: ctx.tenantId, type: ctx.inst.type, source: a.source, medium: a.medium, campaign: a.campaign, ref: a.ref, partnerId, createdMs: nowMs }); recorded = true;
  });
  return { ok: true, recorded };
});

// --- monitor rules begin (pure code first, then the callables) ---
const MN_SITE = 'https://azizschoolmanagementsystem.com';
const MN_PATHS = ['/', '/features', '/pricing', '/about', '/contact', '/register', '/security', '/privacy', '/terms', '/admin', '/tuition', '/coaching'];
const MN_KEEP = 56; const MN_SLOW_MS = 3000; const MN_TIMEOUT_MS = 8000; const MN_MIN_GAP_MS = 60000;
const MN_BROWSERS = ['chrome', 'edge', 'firefox', 'safari', 'samsung', 'opera', 'ie', 'other']; const MN_OSES = ['windows', 'android', 'ios', 'macos', 'linux', 'chromeos', 'other']; const MN_DEVICES = ['mobile', 'tablet', 'desktop']; const MN_SCREENS = ['under600', 'w600', 'w1024', 'w1440', 'unknown'];
const MN_OLD = { chrome: 90, edge: 90, firefox: 90, safari: 14, samsung: 14, opera: 76 };
function mnUa(ua) {
  if (typeof ua !== 'string' || !ua.trim() || /bot|crawl|spider|monitor|headless/i.test(ua)) return null; const s = ua.slice(0, 400); const ver = (re) => { const m = s.match(re); return m ? parseInt(m[1], 10) : 0; };
  let browser = 'other'; let major = 0;
  if (/MSIE |Trident\//.test(s)) { browser = 'ie'; major = 0; } else if (/Edg(e|A|iOS)?\//.test(s)) { browser = 'edge'; major = ver(/Edg(?:e|A|iOS)?\/(\d+)/); } else if (/OPR\/|Opera/.test(s)) { browser = 'opera'; major = ver(/OPR\/(\d+)/); } else if (/SamsungBrowser\//.test(s)) { browser = 'samsung'; major = ver(/SamsungBrowser\/(\d+)/); }
  else if (/Firefox\/|FxiOS\//.test(s)) { browser = 'firefox'; major = ver(/(?:Firefox|FxiOS)\/(\d+)/); } else if (/CriOS\/|Chrome\//.test(s)) { browser = 'chrome'; major = ver(/(?:CriOS|Chrome)\/(\d+)/); } else if (/Safari\//.test(s) && /Version\//.test(s)) { browser = 'safari'; major = ver(/Version\/(\d+)/); }
  let os = 'other'; if (/iPhone|iPad|iPod/.test(s)) os = 'ios'; else if (/Android/.test(s)) os = 'android'; else if (/CrOS/.test(s)) os = 'chromeos'; else if (/Windows NT/.test(s)) os = 'windows'; else if (/Mac OS X/.test(s)) os = 'macos'; else if (/Linux/.test(s)) os = 'linux';
  let device = 'desktop'; if (/iPad|Tablet/.test(s) || (/Android/.test(s) && !/Mobile/.test(s))) device = 'tablet'; else if (/Mobi|iPhone|Android/.test(s)) device = 'mobile';
  const old = browser === 'ie' || (MN_OLD[browser] !== undefined && major > 0 && major < MN_OLD[browser]);
  return { browser, os, device, old };
}
function mnScreen(w) { const n = Number(w); if (!Number.isFinite(n) || n < 200 || n > 10000) return 'unknown'; return n < 600 ? 'under600' : n < 1024 ? 'w600' : n < 1440 ? 'w1024' : 'w1440'; }
const mnPct = (sorted, p) => (sorted.length ? sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)] : 0);
function mnStats(history, nowMs) {
  const rows = (Array.isArray(history) ? history : []).filter((e) => e && Array.isArray(e.results) && Number(e.atMs) > nowMs - 7 * 86400000); const by = {}; const dbl = [];
  for (const e of rows) { if (Number.isFinite(e.dbMs) && e.dbMs >= 0) dbl.push(e.dbMs); for (const r of e.results) { if (!r || typeof r.p !== 'string') continue; (by[r.p] = by[r.p] || []).push({ at: e.atMs, s: Number(r.s) || 0, ms: Number(r.ms) || 0 }); } }
  const routes = Object.keys(by).sort().map((p) => { const l = by[p].sort((a, b) => a.at - b.at); const good = l.filter((x) => x.s >= 200 && x.s < 300); const ms = good.map((x) => x.ms).sort((a, b) => a - b); const last = l[l.length - 1]; const prev = l[l.length - 2];
    const lastOk = last.s >= 200 && last.s < 300; const p95 = mnPct(ms, 0.95);
    return { path: p, checks: l.length, ok: good.length, uptimePct: Math.round((good.length / l.length) * 1000) / 10, p50: mnPct(ms, 0.5), p95, lastStatus: last.s, lastMs: last.ms, state: !lastOk ? (prev && !(prev.s >= 200 && prev.s < 300) ? 'broken' : 'failing') : p95 > MN_SLOW_MS ? 'slow' : 'ok' }; });
  const dbs = dbl.slice().sort((a, b) => a - b); const total = routes.reduce((a, r) => a + r.checks, 0); const okAll = routes.reduce((a, r) => a + r.ok, 0);
  return { checks: rows.length, lastCheckMs: rows.length ? Math.max(...rows.map((e) => Number(e.atMs) || 0)) : 0, routes, broken: routes.filter((r) => r.state === 'broken' || r.state === 'failing').map((r) => r.path), slow: routes.filter((r) => r.state === 'slow').map((r) => r.path), uptimePct: total ? Math.round((okAll / total) * 1000) / 10 : 0, db: { p50: mnPct(dbs, 0.5), p95: mnPct(dbs, 0.95), samples: dbs.length } };
}
function mnCompat(docs, nowMs, days) {
  const from = actDays(nowMs, days)[0]; const sum = { people: 0, old: 0, browser: {}, os: {}, device: {}, screen: {} };
  for (const d of Array.isArray(docs) ? docs : []) { if (!d || typeof d.day !== 'string' || d.day < from) continue; sum.people += Number(d.total) || 0; sum.old += Number(d.old) || 0; for (const k of ['browser', 'os', 'device', 'screen']) for (const [n, c] of Object.entries(d[k] || {})) sum[k][n] = (sum[k][n] || 0) + (Number(c) || 0); }
  const rank = (m) => Object.entries(m).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, n]) => ({ name, n, pct: sum.people ? Math.round((n / sum.people) * 100) : 0 }));
  return { people: sum.people, old: sum.old, oldPct: sum.people ? Math.round((sum.old / sum.people) * 100) : 0, browser: rank(sum.browser), os: rank(sum.os), device: rank(sum.device), screen: rank(sum.screen) };
}
async function mnProbe(fetchFn, path) {
  const t0 = Date.now(); const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), MN_TIMEOUT_MS);
  try { const res = await fetchFn(MN_SITE + path, { method: 'GET', redirect: 'follow', signal: ctl.signal, headers: { 'user-agent': 'AZIZ-monitor/1' } }); await res.arrayBuffer(); return { p: path, s: Number(res.status) || 0, ms: Date.now() - t0 }; } catch (e) { return { p: path, s: 0, ms: Date.now() - t0 }; } finally { clearTimeout(timer); }
}
async function mnRun(fetchFn) {
  const results = []; for (let i = 0; i < MN_PATHS.length; i += 4) results.push(...await Promise.all(MN_PATHS.slice(i, i + 4).map((p) => mnProbe(fetchFn, p))));
  const t0 = Date.now(); let dbMs = -1; try { await db.doc('platformJobs/health').get(); dbMs = Date.now() - t0; } catch (e) { dbMs = -1; }
  const nowMs = Date.now(); const ref = db.doc('platformJobs/routes'); const entry = { atMs: nowMs, dbMs, results };
  await db.runTransaction(async (tx) => { const s = await tx.get(ref); const old = s.exists && Array.isArray(s.data().history) ? s.data().history : []; tx.set(ref, { history: [...old, entry].slice(-MN_KEEP), updatedMs: nowMs }); });
  return entry;
}
// --- monitor rules end ---

exports.routeWatch = onSchedule({ schedule: '20 */3 * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 120 }, async () => { const e = await mnRun(fetch); logger.info('route watch', e.results.filter((r) => !(r.s >= 200 && r.s < 300)).length); });

exports.adminRouteCheckNow = onCall({ memory: '256MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const s = await db.doc('platformJobs/routes').get(); if (s.exists && Date.now() - (Number(s.data().updatedMs) || 0) < MN_MIN_GAP_MS) throw new HttpsError('resource-exhausted', 'A check ran less than a minute ago. Wait a little and try again.');
  const e = await mnRun(fetch); return { ok: true, failed: e.results.filter((r) => !(r.s >= 200 && r.s < 300)).length, checked: e.results.length };
});

exports.adminMonitorOverview = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const [r, c] = await Promise.all([db.doc('platformJobs/routes').get(), db.collection('platformCompat').where('day', '>=', actDays(nowMs, 30)[0]).limit(60).get()]);
  return { site: MN_SITE, watched: MN_PATHS.length, stats: mnStats(r.exists ? r.data().history : [], nowMs), compat: mnCompat(c.docs.map((d) => d.data()), nowMs, 30), slowMs: MN_SLOW_MS, now: nowMs };
});

exports.recordClientInfo = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const ctx = await requireMember(request, request.data, ['owner', 'teacher']); const raw = request.rawRequest; const cls = mnUa(raw && raw.headers ? raw.headers['user-agent'] : '');
  if (!cls) return { ok: true, recorded: false };
  const nowMs = Date.now(); const day = actDay(nowMs); const seenRef = db.doc('platformCompatSeen/' + day + '_' + nodeCrypto.createHash('sha256').update(ctx.uid + ':' + ctx.tenantId + ':' + day).digest('hex').slice(0, 24)); const dayRef = db.doc('platformCompat/' + day); let done = false; const screen = mnScreen((request.data || {}).w);
  await db.runTransaction(async (tx) => {
    const [seen, cur] = await Promise.all([tx.get(seenRef), tx.get(dayRef)]); if (seen.exists) return; const d = cur.exists ? cur.data() : { day, total: 0, old: 0, browser: {}, os: {}, device: {}, screen: {} }; const bump = (m, k) => ({ ...(m || {}), [k]: ((m || {})[k] || 0) + 1 });
    tx.set(dayRef, { day, total: (d.total || 0) + 1, old: (d.old || 0) + (cls.old ? 1 : 0), browser: bump(d.browser, cls.browser), os: bump(d.os, cls.os), device: bump(d.device, cls.device), screen: bump(d.screen, screen) }); tx.set(seenRef, { day }); done = true;
  });
  return { ok: true, recorded: done };
});

exports.compatPrune = onSchedule({ schedule: '55 4 * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 300 }, async () => {
  const cutoff = actDay(Date.now() - ACT_KEEP_DAYS * 86400000); let removed = 0;
  for (const col of ['platformCompatSeen', 'platformCompat']) for (let i = 0; i < 20; i++) { const snap = await db.collection(col).where('day', '<=', cutoff).limit(400).get(); if (snap.empty) break; const batch = db.batch(); snap.docs.forEach((d) => batch.delete(d.ref)); await batch.commit(); removed += snap.size; if (snap.size < 400) break; }
  logger.info('compat pruned', removed);
});

// --- tenant 360 rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const TENANT_FAMILIES = ['school', 'tuition', 'coaching'];
const TENANT360_ID = /^[A-Za-z0-9_-]{3,60}$/;
const tenantKey = (family, id) => (TENANT_FAMILIES.includes(family) && TENANT360_ID.test(String(id)) ? family + '_' + id : '');
function tenantKeyParse(key) {
  const m = /^(school|tuition|coaching)_([A-Za-z0-9_-]{3,60})$/.exec(String(key));
  return m ? { family: m[1], id: m[2] } : null;
}
// Tags are short lower-case labels, up to 10 per account, so the directory can be filtered by them.
function cleanTags(input) {
  if (!Array.isArray(input)) return { ok: false, error: 'Tags must be a list.' };
  const tags = [];
  for (const raw of input) {
    const t = String(raw == null ? '' : raw).trim().toLowerCase().replace(/\s+/g, '-');
    if (!t) continue;
    if (!/^[a-z0-9][a-z0-9-]{1,23}$/.test(t)) return { ok: false, error: 'A tag uses letters, numbers and dashes, 2 to 24 characters: "' + String(raw).slice(0, 30) + '" does not.' };
    if (!tags.includes(t)) tags.push(t);
  }
  if (tags.length > 10) return { ok: false, error: 'Use at most 10 tags.' };
  return { ok: true, tags };
}
// A plain, visible rule set (not a prediction): start at 100 and take points off for each warning sign. The reasons are returned so nothing is hidden.
function healthScore(s, nowMs) {
  let score = 100; const reasons = []; const take = (n, why) => { score -= n; reasons.push('-' + n + ': ' + why); };
  const day = 86400000;
  if (s.status === 'suspended' || s.status === 'cancelled') take(50, 'account is ' + s.status);
  else if (s.status === 'archived') take(40, 'account is archived');
  else if (s.status === 'no plan') take(10, 'no plan is set');
  if (s.status === 'trial' && s.trialEndsMs) { const days = Math.ceil((s.trialEndsMs - nowMs) / day); if (days < 0) take(20, 'trial ended ' + (-days) + ' day(s) ago'); else if (days <= 7) take(10, 'trial ends in ' + days + ' day(s)'); }
  if (s.overdueCount > 0) { const extra = Math.min(25, 5 * (s.overdueCount - 1)); take(15 + extra, s.overdueCount + ' overdue invoice(s)'); }
  if (s.family !== 'school') { if (!s.lastSeenMs) take(15, 'owner has not signed in yet'); else if (nowMs - s.lastSeenMs > 30 * day) take(20, 'no sign-in for over 30 days'); }
  if (s.studentLimit > 0 && s.students / s.studentLimit >= 0.9) take(5, 'students at ' + Math.round(s.students / s.studentLimit * 100) + '% of the limit');
  if (s.storageLimitMb > 0 && s.storageMb / s.storageLimitMb >= 0.9) take(5, 'storage at ' + Math.round(s.storageMb / s.storageLimitMb * 100) + '% of the limit');
  score = Math.max(0, Math.min(100, score));
  return { score, band: score >= 75 ? 'Healthy' : score >= 50 ? 'Watch' : 'At risk', reasons };
}
const dupName = (v) => String(v || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// list: [{ family, id, name, email, phone }] -> groups of two or more different accounts that share a name, an owner email or a phone number.
function duplicateGroups(list) {
  const by = { name: new Map(), 'owner-email': new Map(), phone: new Map() };
  const add = (kind, key, item) => { if (!key) return; const m = by[kind]; if (!m.has(key)) m.set(key, new Map()); m.get(key).set(item.family + '/' + item.id, { family: item.family, id: item.id, name: String(item.name || '').slice(0, 120) }); };
  for (const it of list) {
    add('name', dupName(it.name).length >= 4 ? dupName(it.name) : '', it);
    add('owner-email', String(it.email || '').trim().toLowerCase(), it);
    const digits = String(it.phone || '').replace(/\D/g, ''); add('phone', digits.length >= 10 ? digits.slice(-10) : '', it);
  }
  const groups = [];
  for (const kind of Object.keys(by)) for (const [key, members] of by[kind]) if (members.size >= 2) groups.push({ kind, key: kind === 'phone' ? '...' + key.slice(-4) : key, members: [...members.values()].slice(0, 20), size: members.size });
  return groups.sort((a, b) => b.size - a.size || a.kind.localeCompare(b.kind)).slice(0, 200);
}
// Bulk status change: a reviewed list, one fixed word plus the exact count must be typed, and at most 50 accounts at a time.
function bulkPlan({ items, status, confirm }) {
  if (status !== 'suspended' && status !== 'active') return { ok: false, error: 'Choose suspend or activate.' };
  if (!Array.isArray(items) || !items.length) return { ok: false, error: 'Choose at least one account.' };
  if (items.length > 50) return { ok: false, error: 'At most 50 accounts at a time.' };
  const seen = new Set(); const clean = [];
  for (const it of items) { const key = tenantKey(it && it.family, it && it.id); if (!key) return { ok: false, error: 'One of the chosen accounts is not valid.' }; if (!seen.has(key)) { seen.add(key); clean.push({ family: it.family, id: it.id }); } }
  const phrase = (status === 'suspended' ? 'SUSPEND ' : 'ACTIVATE ') + clean.length;
  return { ok: true, items: clean, phrase, confirmed: String(confirm || '').trim().toUpperCase() === phrase };
}
// --- tenant 360 rules end ---

// Mark 1 batch B5 (SA-154 to SA-160): Institution 360. Tags and notes live in platformTenantMeta (no browser rules, so only these functions can reach them).
const tenantFrom = (d) => {
  const family = text((d || {}).family, 10); const id = text((d || {}).id, 60); const key = tenantKey(family, id);
  if (!key) throw new HttpsError('invalid-argument', 'Unknown account.');
  return { family, id, key };
};
// One normalised picture of any account, school or institution, so profile, comparison and health use the same numbers.
async function tenantSnapshot(family, id) {
  const ms = (t) => (t && t.toMillis ? t.toMillis() : 0);
  if (family === 'school') {
    const [s, b, u, inv] = await Promise.all([db.doc('schools/' + id).get(), db.doc('schools/' + id + '/billing/main').get(), db.doc('schools/' + id + '/usage/main').get(),
      db.collection('schools/' + id + '/invoices').where('status', 'in', ['due', 'overdue']).select('amount', 'status').get()]);
    if (!s.exists) return null;
    const x = s.data(); const bill = b.exists ? b.data() : {}; const use = u.exists ? u.data() : {};
    const unpaid = inv.docs.map((i) => i.data()); const overdue = unpaid.filter((i) => i.status === 'overdue');
    return { family, id, name: String(x.name || ''), ownerEmail: String(x.contactEmail || ''), phone: String(x.phone || ''), city: String(x.address || '').slice(0, 120), ownerUid: '',
      status: x.archived ? 'archived' : bill.status || 'no plan', plan: String(bill.plan || ''), createdMs: ms(x.createdAt), students: Number(use.students) || 0, staff: Number(use.staff) || 0,
      studentLimit: Number(bill.studentLimit) || 0, storageMb: Number(use.storageMb) || 0, storageLimitMb: Number(bill.storageMb) || 0, trialEndsMs: ms(bill.trialEnds), lastSeenMs: 0,
      overdueCount: overdue.length, overdueAmount: overdue.reduce((t, i) => t + (Number(i.amount) || 0), 0), outstanding: unpaid.reduce((t, i) => t + (Number(i.amount) || 0), 0) };
  }
  const i = await db.doc('institutions/' + id).get();
  if (!i.exists || i.data().type !== family) return null;
  const x = i.data(); const use = x.usage || {}; const lim = x.limits || {}; const p = x.profile || {};
  return { family, id, name: String(x.name || ''), ownerEmail: String(x.ownerEmail || ''), phone: '', city: String(p.locality || p.address || '').slice(0, 120), ownerUid: String(x.ownerUid || ''),
    status: x.status || 'active', plan: String(x.planId || ''), createdMs: ms(x.createdAt), students: Number(use.activeStudents) || 0, staff: Number(use.extraTeachers) || 0,
    studentLimit: Number(lim.activeStudents) || 0, storageMb: (Number(use.storageBytes) || 0) / 1048576, storageLimitMb: (Number(lim.storageBytes) || 0) / 1048576, trialEndsMs: 0, lastSeenMs: ms(x.lastSeenAt),
    overdueCount: 0, overdueAmount: 0, outstanding: 0 };
}
const tenantExists = async (family, id) => { if (family === 'school') return (await db.doc('schools/' + id).get()).exists; const i = await db.doc('institutions/' + id).get(); return i.exists && i.data().type === family; };
const metaTags = async (keys) => { const docs = keys.length ? await db.getAll(...keys.map((k) => db.doc('platformTenantMeta/' + k))) : []; return docs.map((m) => (m.exists && Array.isArray(m.data().tags) ? m.data().tags : [])); };

exports.adminTenantProfile = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const { family, id, key } = tenantFrom(request.data);
  const snap = await tenantSnapshot(family, id); if (!snap) throw new HttpsError('not-found', 'Unknown account.');
  const now = Date.now();
  const [tags, notes, byEmail, byUid, schoolByEmail] = await Promise.all([metaTags([key]),
    db.collection('platformTenantMeta/' + key + '/notes').orderBy('at', 'desc').limit(30).get(),
    snap.ownerEmail ? db.collection('institutions').where('ownerEmail', '==', snap.ownerEmail).limit(20).select('name', 'type').get() : { docs: [] },
    snap.ownerUid ? db.collection('institutions').where('ownerUid', '==', snap.ownerUid).limit(20).select('name', 'type').get() : { docs: [] },
    snap.ownerEmail ? db.collection('schools').where('contactEmail', '==', snap.ownerEmail).limit(20).select('name').get() : { docs: [] }]);
  const related = new Map();
  const addRel = (fam, rid, name, why) => { if (fam === family && rid === id) return; const k = fam + '/' + rid; if (!related.has(k)) related.set(k, { family: fam, id: rid, name: String(name || ''), why: [] }); const r = related.get(k); if (!r.why.includes(why)) r.why.push(why); };
  byEmail.docs.forEach((x) => addRel(x.get('type') === 'coaching' ? 'coaching' : 'tuition', x.id, x.get('name'), 'same owner email'));
  byUid.docs.forEach((x) => addRel(x.get('type') === 'coaching' ? 'coaching' : 'tuition', x.id, x.get('name'), 'same owner sign-in'));
  schoolByEmail.docs.forEach((x) => addRel('school', x.id, x.get('name'), 'same contact email'));
  return { ...snap, ownerUid: undefined, tags: tags[0], health: healthScore(snap, now), now,
    notes: notes.docs.map((n) => ({ id: n.id, text: String(n.get('text') || ''), by: String(n.get('byEmail') || ''), atMs: n.get('at') && n.get('at').toMillis ? n.get('at').toMillis() : 0 })),
    related: [...related.values()] };
});

exports.adminTenantTagsSet = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request);
  const { family, id, key } = tenantFrom(request.data);
  const clean = cleanTags((request.data || {}).tags); if (!clean.ok) throw new HttpsError('invalid-argument', clean.error);
  if (!(await tenantExists(family, id))) throw new HttpsError('not-found', 'Unknown account.');
  const before = (await metaTags([key]))[0];
  const batch = db.batch();
  batch.set(db.doc('platformTenantMeta/' + key), { family, tenantId: id, tags: clean.tags, updatedAt: Timestamp.now(), updatedBy: uid }, { merge: true });
  batch.set(db.doc('platformAudit/' + newEventId('A')), { actor: uid, actorEmail: email, action: 'tenant-tags', schoolId: family === 'school' ? id : '', tenantId: family === 'school' ? '' : id, reason: '', detail: JSON.stringify({ before, after: clean.tags }).slice(0, 1500), at: Timestamp.now() });
  await batch.commit();
  return { ok: true, tags: clean.tags };
});

exports.adminTenantNoteAdd = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request);
  const { family, id, key } = tenantFrom(request.data);
  const body = text((request.data || {}).text, 1000);
  if (body.length < 3) throw new HttpsError('invalid-argument', 'Write a note of at least 3 characters.');
  if (!(await tenantExists(family, id))) throw new HttpsError('not-found', 'Unknown account.');
  const noteId = newEventId('N');
  await db.doc('platformTenantMeta/' + key + '/notes/' + noteId).set({ text: body, by: uid, byEmail: email, at: Timestamp.now() });
  return { ok: true, id: noteId };
});

exports.adminTenantCompare = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const items = (request.data || {}).items;
  if (!Array.isArray(items) || items.length < 2 || items.length > 4) throw new HttpsError('invalid-argument', 'Choose 2 to 4 accounts to compare.');
  const picked = items.map((x) => tenantFrom(x)); const now = Date.now();
  const snaps = await Promise.all(picked.map((p) => tenantSnapshot(p.family, p.id)));
  const tags = await metaTags(picked.map((p) => p.key));
  return { now, items: snaps.map((s, i) => (s ? { ...s, ownerUid: undefined, tags: tags[i], health: healthScore(s, now) } : { family: picked[i].family, id: picked[i].id, missing: true })) };
});

exports.adminDuplicateScan = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request);
  const [schools, insts] = await Promise.all([db.collection('schools').select('name', 'contactEmail', 'phone').limit(3001).get(), db.collection('institutions').select('name', 'type', 'ownerEmail').limit(5001).get()]);
  const list = [...schools.docs.slice(0, 3000).map((d) => ({ family: 'school', id: d.id, name: d.get('name'), email: d.get('contactEmail'), phone: d.get('phone') })),
    ...insts.docs.slice(0, 5000).map((d) => ({ family: d.get('type') === 'coaching' ? 'coaching' : 'tuition', id: d.id, name: d.get('name'), email: d.get('ownerEmail'), phone: '' }))];
  return { groups: duplicateGroups(list), scanned: list.length, truncated: schools.size > 3000 || insts.size > 5000 };
});

exports.adminBulkStatus = onCall({ memory: '512MiB', timeoutSeconds: 300 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {};
  const plan = bulkPlan({ items: d.items, status: d.status, confirm: d.confirm }); if (!plan.ok) throw new HttpsError('invalid-argument', plan.error);
  const reason = accessReason(d.reason); const status = d.status;
  if (d.dryRun === true) {
    const snaps = await Promise.all(plan.items.map((p) => tenantSnapshot(p.family, p.id)));
    return { dryRun: true, phrase: plan.phrase, items: plan.items.map((p, i) => ({ ...p, name: snaps[i] ? snaps[i].name : '', current: snaps[i] ? snaps[i].status : 'missing', willChange: !!snaps[i] && (status === 'suspended' ? snaps[i].status !== 'suspended' : snaps[i].status === 'suspended' || snaps[i].status === 'archived') })) };
  }
  if (!plan.confirmed) throw new HttpsError('failed-precondition', 'Type ' + plan.phrase + ' to confirm.');
  const results = [];
  for (const p of plan.items) {
    try {
      const snap = await tenantSnapshot(p.family, p.id);
      if (!snap) { results.push({ ...p, result: 'missing' }); continue; }
      const wasArchived = snap.status === 'archived';
      if (status === 'suspended' ? snap.status === 'suspended' : (snap.status !== 'suspended' && !wasArchived)) { results.push({ ...p, result: 'unchanged' }); continue; }
      const batch = db.batch(); const now = Timestamp.now();
      if (p.family === 'school') {
        const bref = db.doc('schools/' + p.id + '/billing/main'); const bill = await bref.get();
        if (bill.exists) batch.update(bref, { status }); else batch.set(bref, { plan: 'trial', status, studentLimit: 50, staffLimit: 10 });
        if (status === 'active' && wasArchived) batch.update(db.doc('schools/' + p.id), { archived: false, archivedOn: '' });
      } else {
        const ref = db.doc('institutions/' + p.id);
        batch.update(ref, { status, statusReason: reason, statusChangedAt: now });
        batch.set(ref.collection('audit').doc(newEventId('A')), { actor: uid, action: 'admin-' + status, at: now });
      }
      batch.set(db.doc('platformAudit/' + newEventId('A')), { actor: uid, actorEmail: email, action: p.family === 'school' ? (status === 'suspended' ? 'suspend-school' : 'activate-school') : (status === 'suspended' ? 'institution-suspended' : 'institution-reactivated'), schoolId: p.family === 'school' ? p.id : '', tenantId: p.family === 'school' ? '' : p.id, reason, detail: JSON.stringify({ bulk: true, before: snap.status, after: status }), at: now });
      await batch.commit(); results.push({ ...p, result: 'changed' });
    } catch (error) { logger.error('Bulk status change failed for one account', error); results.push({ ...p, result: 'failed' }); }
  }
  await db.doc('platformAudit/' + newEventId('A')).set({ actor: uid, actorEmail: email, action: 'bulk-status', schoolId: '', tenantId: '', reason, detail: JSON.stringify({ status, count: plan.items.length, changed: results.filter((r) => r.result === 'changed').length, ids: plan.items.map((p) => p.family + '/' + p.id) }).slice(0, 1500), at: Timestamp.now() });
  return { ok: true, results, changed: results.filter((r) => r.result === 'changed').length };
});

// --- explorer rules begin (pure code: no database access, so the unit tests can run it on its own) ---
// The explorer shows people and money records with the identifying parts hidden. A name keeps its first letters, a phone keeps its last two digits,
// an email keeps its first letter and domain, an id keeps its first and last two characters. Nothing else about a person leaves the server.
const mkWord = (w) => (w ? w.charAt(0) + '***' : '');
const maskName = (v) => String(v == null ? '' : v).trim().split(/\s+/).filter(Boolean).slice(0, 4).map(mkWord).join(' ');
const maskPhone = (v) => { const d = String(v == null ? '' : v).replace(/\D/g, ''); return d.length < 4 ? (d ? '***' : '') : '*'.repeat(Math.min(8, d.length - 2)) + d.slice(-2); };
const exMaskEmail = (v) => { const s = String(v == null ? '' : v).trim(); const at = s.indexOf('@'); return at < 1 ? '' : s.charAt(0) + '***' + s.slice(at); };
const maskId = (v) => { const s = String(v == null ? '' : v); return s.length <= 6 ? (s ? s.charAt(0) + '***' : '') : s.slice(0, 2) + '...' + s.slice(-2); };
const maskFile = (v) => { const s = String(v == null ? '' : v); const dot = s.lastIndexOf('.'); return (s.slice(0, 2) + '***' + (dot > 0 && s.length - dot <= 6 ? s.slice(dot) : '')).slice(0, 40); };
const exN = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const exS = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const EXPLORER_KINDS = ['students', 'guardians', 'teachers', 'staff', 'attendance', 'academic', 'finance', 'documents'];
const EXPLORER_SOURCES = {
  school: { students: { col: 'students' }, guardians: { col: 'students' }, teachers: { col: 'members', where: ['role', 'teacher'] }, staff: { col: 'staff' }, attendance: { col: 'attendance' }, academic: { col: 'marks' }, finance: { col: 'payments' }, documents: { col: 'storageRecords' } },
  institution: { students: { col: 'students' }, guardians: { col: 'students' }, teachers: { col: 'teachers' }, attendance: { col: 'attendance' }, academic: { col: 'marks' }, finance: { col: 'payments' } },
};
const explorerSource = (family, kind) => (EXPLORER_SOURCES[family === 'school' ? 'school' : 'institution'] || {})[kind] || null;
const EXPLORER_CURSOR = /^[A-Za-z0-9_.:-]{1,160}$/;
function explorerRow(family, kind, id, d) {
  const school = family === 'school';
  switch (kind) {
    case 'students': return { ref: maskId(id), name: maskName(d.name), status: exS(d.status, 20), guardian: maskName(d.guardianName), guardianPhone: maskPhone(d.guardianPhone || d.guardianMobile), group: exS(d.className, 40) };
    case 'guardians': return { ref: maskId(id), guardian: maskName(d.guardianName), phone: maskPhone(d.guardianPhone || d.guardianMobile), email: exMaskEmail(d.guardianEmail), mother: maskName(d.motherName) };
    case 'teachers': return school ? { ref: maskId(id), role: 'teacher', active: d.active === true } : { ref: maskId(id), name: maskName(d.name), email: exMaskEmail(d.email), status: exS(d.status, 20) };
    case 'staff': return { ref: maskId(id), name: maskName(d.name), position: exS(d.position, 80), email: exMaskEmail(d.email) };
    case 'attendance': return { ref: maskId(id), date: exS(d.date, 10), group: exS(d.classId || d.batchId, 40), status: exS(d.status, 20), student: maskId(d.studentId) };
    case 'academic': return school ? { ref: maskId(id), exam: exS(d.examId || d.exam, 100), group: exS(d.classId || d.className, 40), subject: exS(d.subjectId || d.subject, 40), student: maskId(d.studentId || d.roll), score: exN(d.score), max: exN(d.maxMarks || d.maximum) }
      : { ref: maskId(id), exam: exS(d.examId, 100), group: exS(d.batchId, 40), student: maskId(d.studentId), score: exN(d.marks) };
    case 'finance': return school ? { ref: maskId(id), receipt: exS(d.receiptNo, 24), date: exS(d.date, 10), amountRupees: exN(d.amount), method: exS(d.method, 12), voided: d.voided === true, student: maskId(d.studentId) }
      : { ref: maskId(id), receipt: exS(d.receiptNo, 24), date: exS(d.paidOn, 10), amountRupees: exN(d.amountPaise) / 100, method: exS(d.method, 12), voided: d.status === 'voided', student: maskId(d.studentId) };
    case 'documents': return { ref: maskId(id), file: maskFile(d.name), kind: exS(d.kind, 20), sizeKb: exN(d.sizeKb), date: exS(d.date, 10) };
    default: return null;
  }
}
// A grant is a short, school-scoped pass (standard or sensitive) that is still in date.
const grantValid = (grants, nowMs) => grants.some((g) => g && g.exists && Number(g.expiresAtMs) > nowMs);
// --- explorer rules end ---

// --- security detection rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const SEC_EMAIL_DAY = 5; const SEC_BURST_N = 5; const SEC_BURST_MIN = 10; const SEC_SPRAY_EMAILS = 8; const SEC_SPRAY_FAILS = 15; const SEC_DENIED_N = 3; const SEC_DENIED_MIN = 60; const SEC_BULK_N = 20; const SEC_BULK_MIN = 10;
const SEC_SEVERITY = ['low', 'medium', 'high'];
const SEC_OFFHOURS_ACTIONS = ['suspend-school', 'activate-school', 'institution-suspended', 'institution-reactivated', 'activate-owner', 'deactivate-owner', 'staff-revoke', 'staff-restore', 'complete-ownership-transfer'];
const secMask = (value) => { const t = String(value || '').toLowerCase(); const at = t.indexOf('@'); return at < 1 ? 'unknown' : t.slice(0, Math.min(2, at)) + '***' + t.slice(at); };
const secDay = (ms) => new Date(ms).toISOString().slice(0, 10);
// Largest number of events inside any window of windowMs; times is a list of millisecond timestamps.
function secMaxWindow(times, windowMs) {
  const t = times.slice().sort((a, b) => a - b); let best = { count: 0, startMs: 0, endMs: 0 }; let lo = 0;
  for (let hi = 0; hi < t.length; hi++) { while (t[hi] - t[lo] > windowMs) lo++; if (hi - lo + 1 > best.count) best = { count: hi - lo + 1, startMs: t[lo], endMs: t[hi] }; }
  return best;
}
const secFinding = (kind, severity, subject, label, w, text, total) => ({ key: kind + '|' + subject + '|' + secDay(w.startMs), kind, severity, subject, label, count: total === undefined ? w.count : total, firstAtMs: w.startMs, lastAtMs: w.endMs, text });
// Raw identitytoolkit log entries in, counts and findings out. Only masked emails are kept.
function loginDetect(entries) {
  const out = { attempts: 0, failed: 0, byEmail: [], suspicious: [], hours: [], findings: [], shape: '' }; const per = new Map(); const hours = new Map(); const all = [];
  for (const entry of entries) {
    const payload = entry.protoPayload || {}; const method = String(payload.methodName || '');
    if (!/VerifyPassword|SignInWithPassword|SignInWithEmail/i.test(method)) continue;
    out.attempts += 1; const code = payload.status && payload.status.code ? Number(payload.status.code) : 0; const message = String((payload.status && payload.status.message) || '');
    if (!code && !/INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_LOGIN_CREDENTIALS|TOO_MANY_ATTEMPTS|USER_DISABLED/i.test(message)) continue;
    out.failed += 1; const request = payload.request || {}; const who = secMask(request.email || request.identifier || (payload.authenticationInfo && payload.authenticationInfo.principalEmail));
    const at = Date.parse(entry.timestamp || '') || 0; if (!per.has(who)) per.set(who, []); per.get(who).push(at); all.push({ who, at });
    const hour = String(entry.timestamp || '').slice(0, 13); hours.set(hour, (hours.get(hour) || 0) + 1); if (!out.shape) out.shape = Object.keys(payload).slice(0, 12).join(',');
  }
  out.byEmail = [...per.entries()].map(([email, t]) => ({ email, count: t.length })).sort((a, b) => b.count - a.count).slice(0, 15); out.suspicious = out.byEmail.filter((r) => r.count >= SEC_EMAIL_DAY);
  out.hours = [...hours.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 24).map(([hour, count]) => ({ hour, count }));
  for (const [who, times] of per) {
    const burst = secMaxWindow(times, SEC_BURST_MIN * 60000);
    if (burst.count >= SEC_BURST_N) out.findings.push(secFinding('failed-login-burst', 'high', who, who, burst, burst.count + ' failed sign-ins for ' + who + ' within ' + SEC_BURST_MIN + ' minutes'));
    else if (times.length >= SEC_EMAIL_DAY) { const w = secMaxWindow(times, 86400000); out.findings.push(secFinding('failed-login-repeat', 'medium', who, who, w, times.length + ' failed sign-ins for ' + who + ' in the last day')); }
  }
  const hourWin = all.length ? (() => { const sorted = all.slice().sort((a, b) => a.at - b.at); let best = null; let lo = 0;
    for (let hi = 0; hi < sorted.length; hi++) { while (sorted[hi].at - sorted[lo].at > 3600000) lo++; const slice = sorted.slice(lo, hi + 1); const emails = new Set(slice.map((x) => x.who)).size; if (emails >= SEC_SPRAY_EMAILS && slice.length >= SEC_SPRAY_FAILS && (!best || slice.length > best.total)) best = { total: slice.length, emails, startMs: sorted[lo].at, endMs: sorted[hi].at }; } return best; })() : null;
  if (hourWin) out.findings.push(secFinding('failed-login-spray', 'high', 'many', 'many accounts', hourWin, hourWin.total + ' failed sign-ins across ' + hourWin.emails + ' different accounts within an hour', hourWin.total));
  return out;
}
// Rows from the admin audit trail: [{ actor, actorEmail, action, atMs }].
function auditDetect(rows) {
  const by = new Map(); for (const r of rows) { if (!r.actor || !r.atMs) continue; if (!by.has(r.actor)) by.set(r.actor, { email: r.actorEmail || r.actor, rows: [] }); by.get(r.actor).rows.push(r); }
  const findings = [];
  for (const [actor, g] of by) {
    const label = g.email;
    const denied = g.rows.filter((r) => String(r.action).startsWith('denied-')); const dw = secMaxWindow(denied.map((r) => r.atMs), SEC_DENIED_MIN * 60000);
    if (dw.count >= SEC_DENIED_N) findings.push(secFinding('repeated-denials', 'high', actor, label, dw, dw.count + ' refused attempts by ' + label + ' within ' + SEC_DENIED_MIN + ' minutes'));
    const reads = g.rows.filter((r) => String(r.action).startsWith('explorer-')); const rw = secMaxWindow(reads.map((r) => r.atMs), SEC_BULK_MIN * 60000);
    if (rw.count >= SEC_BULK_N) findings.push(secFinding('bulk-record-reading', 'medium', actor, label, rw, rw.count + ' record pages opened by ' + label + ' within ' + SEC_BULK_MIN + ' minutes'));
    const odd = g.rows.filter((r) => SEC_OFFHOURS_ACTIONS.includes(r.action) && new Date(r.atMs + 19800000).getUTCHours() < 5);
    if (odd.length) { const t = odd.map((r) => r.atMs); const w = { count: odd.length, startMs: Math.min(...t), endMs: Math.max(...t) }; findings.push(secFinding('off-hours-sensitive', 'low', actor, label, w, odd.length + ' sensitive change' + (odd.length === 1 ? '' : 's') + ' by ' + label + ' between midnight and 5 am (India time)')); }
  }
  return findings.sort((a, b) => SEC_SEVERITY.indexOf(b.severity) - SEC_SEVERITY.indexOf(a.severity) || b.lastAtMs - a.lastAtMs);
}
const SEC_ALERT_ID = /^S-[A-Z0-9]{6,24}$/;
const SEC_ALERT_FLOW = { open: ['acknowledged', 'resolved'], acknowledged: ['resolved'], resolved: [] };
// --- security detection rules end ---

// Mark 1 batch B8 (SA-097, SA-101): detections become alerts in platformSecurityAlerts, which browsers cannot read or write (no rules). One alert per kind, subject
// and day, so a repeated scan updates the same alert and never piles up copies. Alert ids count down from a fixed time so a plain ascending scan lists the newest first.
const securityNewId = () => 'S-' + (8e12 - Date.now()).toString(36).toUpperCase().padStart(9, '0') + nodeCrypto.randomBytes(2).toString('hex').toUpperCase();
async function upsertSecurityFindings(findings) {
  let created = 0; let updated = 0;
  for (const f of findings) {
    const found = await db.collection('platformSecurityAlerts').where('key', '==', f.key).limit(1).get(); const now = Timestamp.now();
    if (!found.empty) { await found.docs[0].ref.update({ count: f.count, lastAtMs: f.lastAtMs, text: f.text, seenAt: now }); updated++; continue; }
    await db.doc('platformSecurityAlerts/' + securityNewId()).set({ key: f.key, kind: f.kind, severity: f.severity, subject: f.subject, label: f.label, count: f.count, firstAtMs: f.firstAtMs, lastAtMs: f.lastAtMs, text: f.text, status: 'open', createdAt: now, seenAt: now }); created++;
  }
  return { created, updated };
}
async function scanAuditTrail() {
  const since = Timestamp.fromMillis(Date.now() - 24 * 3600000);
  const snap = await db.collection('platformAudit').where('at', '>=', since).orderBy('at').limit(3000).get();
  const findings = auditDetect(snap.docs.map((x) => { const v = x.data(); return { actor: v.actor, actorEmail: v.actorEmail, action: v.action, atMs: v.at && v.at.toMillis ? v.at.toMillis() : 0 }; }));
  return { scanned: snap.size, truncated: snap.size >= 3000, findings, ...(await upsertSecurityFindings(findings)) };
}
exports.securityScanScheduled = onSchedule({ schedule: '20,50 * * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 120 }, async () => { try { await scanAuditTrail(); } catch (error) { logger.error('Security scan failed', error); } });
exports.adminSecurityScan = onCall({ memory: '256MiB', timeoutSeconds: 120 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request);
  const audit = await scanAuditTrail(); const login = await scanFailedLogins();
  await adminAudit(uid, email, 'security-scan', '', 'Ran the security scan', { auditFindings: audit.findings.length, failedLogins: login.failed });
  return { audit: { scanned: audit.scanned, truncated: audit.truncated, found: audit.findings.length, created: audit.created, updated: audit.updated }, login };
});
exports.adminSecurityAlertList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const d = request.data || {}; const status = text(d.status, 14);
  if (status && !Object.prototype.hasOwnProperty.call(SEC_ALERT_FLOW, status)) throw new HttpsError('invalid-argument', 'Unknown status.');
  const size = Math.min(50, Math.max(1, Math.floor(Number(d.limit)) || 25)); const after = d.cursor === undefined || d.cursor === null || d.cursor === '' ? '' : String(d.cursor);
  if (after && !SEC_ALERT_ID.test(after)) throw new HttpsError('invalid-argument', 'This page link is not valid. Start again.');
  let q = db.collection('platformSecurityAlerts'); if (status) q = q.where('status', '==', status);
  q = q.orderBy(FieldPath.documentId()); if (after) q = q.startAfter(after); q = q.limit(size + 1);
  const docs = (await q.get()).docs; const page = docs.slice(0, size);
  const counts = {}; await Promise.all(Object.keys(SEC_ALERT_FLOW).map(async (s) => { counts[s] = (await db.collection('platformSecurityAlerts').where('status', '==', s).count().get()).data().count; }));
  const job = await db.doc('platformJobs/failedLogins').get(); const j = job.exists ? job.data() : null;
  return { items: page.map((x) => { const v = x.data(); return { id: x.id, kind: v.kind, severity: v.severity, label: v.label, count: v.count, text: v.text, status: v.status, firstAtMs: v.firstAtMs, lastAtMs: v.lastAtMs, note: v.note || '', handledBy: v.handledBy || '' }; }),
    nextCursor: docs.length > size ? page[page.length - 1].id : '', counts,
    loginScan: j ? { atMs: j.at && j.at.toMillis ? j.at.toMillis() : 0, ok: j.ok === true, attempts: j.attempts || 0, failed: j.failed || 0, error: j.error || '', hint: j.hint || '', note: j.note || '' } : null };
});
exports.adminSecurityAlertSet = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request);
  const d = request.data || {}; const id = text(d.alertId, 40); const to = text(d.to, 14); const note = text(d.note, 500);
  if (!SEC_ALERT_ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown alert.');
  if (to === 'resolved' && note.length < 10) throw new HttpsError('invalid-argument', 'Say what you found or did (at least 10 characters).');
  const ref = db.doc('platformSecurityAlerts/' + id);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists) throw new HttpsError('not-found', 'Unknown alert.');
    const cur = snap.data(); if (!Object.prototype.hasOwnProperty.call(SEC_ALERT_FLOW, to) || !SEC_ALERT_FLOW[cur.status].includes(to)) throw new HttpsError('failed-precondition', 'An alert cannot move from ' + cur.status + ' to ' + (to || 'that'));
    accessAudit(tx, uid, email, 'security-alert-' + to, '', note || 'Alert ' + to, { alertId: id, kind: cur.kind, from: cur.status });
    tx.update(ref, { status: to, note, handledBy: email, handledAt: Timestamp.now() });
  });
  return { ok: true };
});

// --- privacy rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const PRIVACY_KINDS = ['access', 'correction', 'deletion'];
const PRIVACY_REQUESTERS = ['guardian', 'student', 'staff', 'owner', 'other'];
const PRIVACY_OPEN = ['received', 'verified', 'in-progress'];
const PRIVACY_FLOW = { received: ['verified', 'rejected'], verified: ['in-progress', 'rejected'], 'in-progress': ['completed', 'rejected'], completed: [], rejected: [] };
const PRIVACY_DAYS = 30;
const PRIVACY_ID = /^P-[A-Z0-9]{6,24}$/;
// Moving a request one step. Rejecting needs a stated reason, finishing needs a description of what was done, and a deletion cannot be finished
// until the person confirms that records which must be kept (fees, audit trail) were checked first.
function privacyTransition(kind, from, to, { note = '', retentionChecked = false } = {}) {
  if (!PRIVACY_KINDS.includes(kind)) return { ok: false, error: 'Unknown request type.' };
  if (!Object.prototype.hasOwnProperty.call(PRIVACY_FLOW, from)) return { ok: false, error: 'This request has an unknown status.' };
  if (!PRIVACY_FLOW[from].includes(to)) return { ok: false, error: from === to ? 'The request is already ' + to + '.' : 'A request cannot move from ' + from + ' to ' + to + '.' };
  const n = String(note || '').trim();
  if (to === 'rejected' && n.length < 10) return { ok: false, error: 'Say why the request is rejected (at least 10 characters).' };
  if (to === 'completed' && n.length < 20) return { ok: false, error: 'Describe what was done (at least 20 characters).' };
  if (to === 'completed' && kind === 'deletion' && retentionChecked !== true) return { ok: false, error: 'Confirm that records which must be kept (fees, audit trail) were checked before a deletion is closed.' };
  return { ok: true };
}
const privacyDueMs = (createdMs) => createdMs + PRIVACY_DAYS * 86400000;
function privacyRow(id, d, nowMs) {
  const created = d.createdAt && d.createdAt.toMillis ? d.createdAt.toMillis() : 0; const due = d.dueAtMs || privacyDueMs(created); const open = PRIVACY_OPEN.includes(d.status);
  return { id, kind: d.kind, family: d.family, tenantId: d.tenantId, status: d.status, requesterType: d.requesterType, subjectRef: d.subjectRef, summary: d.summary, createdAtMs: created, dueAtMs: due,
    overdue: open && nowMs > due, daysLeft: open ? Math.ceil((due - nowMs) / 86400000) : null,
    events: (Array.isArray(d.events) ? d.events : []).slice(-40).map((e) => ({ status: e.status, atMs: e.atMs, by: e.by, note: String(e.note || '') })) };
}
// A school owner must accept the current terms and privacy agreement; schools registered before that rule existed are not asked.
function consentStatus({ required, terms, privacy }, current) {
  if (!required) return 'not-required'; if (!terms && !privacy) return 'pending';
  return terms === current.terms && privacy === current.privacy ? 'current' : 'outdated';
}
const PRIVACY_INVENTORY = [
  { key: 'student-identity', label: 'Student identity and contact', sensitivity: 'personal', family: ['school', 'institution'], school: ['students'], institution: ['students'], holds: 'Name, date of birth, class, admission number, address and guardian contact details.', platformView: 'Masked in the data explorer' },
  { key: 'family-links', label: 'Parent and guardian access', sensitivity: 'personal', family: ['school'], school: ['familyAccess'], institution: [], holds: 'Which signed-in guardian may see which student.', platformView: 'Not shown to the platform' },
  { key: 'staff-profiles', label: 'Staff and teacher profiles', sensitivity: 'personal', family: ['school'], school: ['members', 'staffProfiles', 'staffDirectory'], institution: [], holds: 'Role, contact details and employment details of staff.', platformView: 'Masked in the data explorer' },
  { key: 'staff-documents', label: 'Staff documents and uploaded files', sensitivity: 'sensitive', family: ['school'], school: ['staffDocuments', 'storageRecords'], institution: [], holds: 'Identity and employment documents and other uploads (the file itself is in storage).', platformView: 'File names only, masked' },
  { key: 'health', label: 'Health and medical records', sensitivity: 'sensitive', family: ['school'], school: ['healthRecords'], institution: [], holds: 'Student health notes entered by the school.', platformView: 'Never shown in the explorer; needs the private-access flow' },
  { key: 'attendance', label: 'Attendance', sensitivity: 'personal', family: ['school', 'institution'], school: ['attendance', 'staffAttendance'], institution: ['attendance'], holds: 'Daily presence of students and staff.', platformView: 'Masked in the data explorer' },
  { key: 'academic', label: 'Marks and academic records', sensitivity: 'personal', family: ['school', 'institution'], school: ['marks', 'enrollments', 'exams'], institution: ['marks'], holds: 'Exam scores, class placement and results.', platformView: 'Masked in the data explorer' },
  { key: 'fees', label: 'Fees and payments', sensitivity: 'financial', family: ['school', 'institution'], school: ['payments', 'feeStructures', 'concessions'], institution: ['payments'], holds: 'Receipts, amounts and payment methods (no card or bank numbers are kept).', platformView: 'Masked in the data explorer' },
  { key: 'payroll', label: 'Staff payroll', sensitivity: 'financial', family: ['school'], school: ['payroll'], institution: [], holds: 'Salary and payroll entries for staff.', platformView: 'Not shown to the platform' },
  { key: 'messages', label: 'Messages and notice acknowledgements', sensitivity: 'personal', family: ['school'], school: ['messages', 'noticeAcks'], institution: [], holds: 'Messages between school and families, and who read which notice.', platformView: 'Not shown to the platform' },
  { key: 'consent', label: 'Consent records', sensitivity: 'personal', family: ['school', 'institution'], school: ['consentForms', 'consentResponses', 'consents'], institution: [], holds: 'Owner acceptance of the terms and privacy agreement, and consent forms sent to families.', platformView: 'Consent console in this screen' },
  { key: 'school-audit', label: 'School audit trail', sensitivity: 'operational', family: ['school'], school: ['auditLog'], institution: [], holds: 'Who changed what inside the school.', platformView: 'Not shown to the platform' },
];
// --- privacy rules end ---

// Mark 1 batch B7 (SA-261 to SA-265): privacy workflows. Requests live in platformPrivacyRequests, which browsers cannot read or write (no rules), so only
// these functions reach them. A request is a tracked ticket with a 30 day due date and a history; this workflow does not erase or change records by itself.
// Request ids count down from a fixed point in time, so a normal ascending scan of ids lists the newest request first (Firestore cannot scan ids in descending order).
const privacyNewId = () => 'P-' + (8e12 - Date.now()).toString(36).toUpperCase().padStart(9, '0') + nodeCrypto.randomBytes(2).toString('hex').toUpperCase();

exports.adminPrivacyInventory = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const d = request.data || {}; const family = text(d.family, 10); const id = text(d.id, 60);
  const scoped = family || id ? tenantKey(family, id) : '';
  if ((family || id) && !scoped) throw new HttpsError('invalid-argument', 'Unknown account.');
  if (scoped && !(await tenantExists(family, id))) throw new HttpsError('not-found', 'Unknown account.');
  const side = family === 'school' ? 'school' : 'institution';
  const items = PRIVACY_INVENTORY.filter((x) => !scoped || x.family.includes(side)).map((x) => ({ key: x.key, label: x.label, sensitivity: x.sensitivity, holds: x.holds, platformView: x.platformView, collections: scoped ? x[side] : [...new Set([...x.school, ...x.institution])] }));
  if (scoped) {
    const base = (family === 'school' ? 'schools/' : 'institutions/') + id + '/';
    await Promise.all(items.map(async (x) => { x.counts = await Promise.all(x.collections.map(async (c) => { try { return { collection: c, count: (await db.collection(base + c).count().get()).data().count }; } catch (error) { logger.warn('privacy count failed', c); return { collection: c, count: null }; } })); }));
  }
  return { scope: scoped ? { family, id } : null, items, note: 'Counts show how many records exist, never their content. No automatic retention rule is set yet.' };
});

exports.adminConsentList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const d = request.data || {}; const family = text(d.family, 10);
  if (!['school', 'tuition', 'coaching'].includes(family)) throw new HttpsError('invalid-argument', 'Choose schools, tuition teachers or coaching centres.');
  const size = Math.min(100, Math.max(1, Math.floor(Number(d.limit)) || 50)); const after = d.cursor === undefined || d.cursor === null || d.cursor === '' ? '' : String(d.cursor);
  if (after && !EXPLORER_CURSOR.test(after)) throw new HttpsError('invalid-argument', 'This page link is not valid. Start again.');
  let q = family === 'school' ? db.collection('schools') : db.collection('institutions').where('type', '==', family);
  q = q.orderBy(FieldPath.documentId()); if (after) q = q.startAfter(after); q = q.limit(size + 1);
  const docs = (await q.get()).docs; const page = docs.slice(0, size); const rows = [];
  if (family === 'school') {
    const refs = page.flatMap((s) => [db.doc('schools/' + s.id + '/registration/main'), db.doc('schools/' + s.id + '/registration/consent')]); const got = refs.length ? await db.getAll(...refs) : [];
    page.forEach((s, i) => { const main = got[i * 2]; const c = got[i * 2 + 1]; const cd = c.exists ? c.data() : {};
      rows.push({ family, id: s.id, name: String(s.data().name || s.id), status: consentStatus({ required: main.exists && !!main.data().consent, terms: cd.termsVersion, privacy: cd.privacyVersion }, { terms: LEGAL_VERSIONS.terms, privacy: LEGAL_VERSIONS.privacy }),
        termsVersion: cd.termsVersion || '', privacyVersion: cd.privacyVersion || '', acceptedAtMs: cd.at && cd.at.toMillis ? cd.at.toMillis() : 0, acceptedBy: exMaskEmail(cd.acceptedEmail) }); });
  } else {
    page.forEach((s) => { const x = s.data(); const c = x.consent || {};
      rows.push({ family, id: s.id, name: String(x.name || s.id), status: consentStatus({ required: true, terms: c.terms, privacy: c.privacy }, { terms: LEGAL_VERSIONS.terms, privacy: LEGAL_VERSIONS.privacy }),
        termsVersion: c.terms || '', privacyVersion: c.privacy || '', acceptedAtMs: c.acceptedAt && c.acceptedAt.toMillis ? c.acceptedAt.toMillis() : 0, acceptedBy: exMaskEmail(x.ownerEmail) }); });
  }
  return { family, items: rows, nextCursor: docs.length > size ? page[page.length - 1].id : '', current: { terms: LEGAL_VERSIONS.terms, privacy: LEGAL_VERSIONS.privacy } };
});

exports.adminPrivacyRequestCreate = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request);
  const d = request.data || {}; const kind = text(d.kind, 12); const family = text(d.family, 10); const tenantId = text(d.id, 60); const requesterType = text(d.requesterType, 12);
  const subjectRef = text(d.subjectRef, 120); const summary = text(d.summary, 500);
  if (!PRIVACY_KINDS.includes(kind)) throw new HttpsError('invalid-argument', 'Choose access, correction or deletion.');
  if (!PRIVACY_REQUESTERS.includes(requesterType)) throw new HttpsError('invalid-argument', 'Say who is asking: guardian, student, staff, owner or other.');
  if (!tenantKey(family, tenantId)) throw new HttpsError('invalid-argument', 'Unknown account.');
  if (subjectRef.length < 3) throw new HttpsError('invalid-argument', 'Give a reference for the person (an admission number or staff id, not a full name).');
  if (summary.length < 10) throw new HttpsError('invalid-argument', 'Describe the request in at least 10 characters.');
  if (!(await tenantExists(family, tenantId))) throw new HttpsError('not-found', 'Unknown account.');
  const id = privacyNewId(); const now = Timestamp.now(); const dueAtMs = privacyDueMs(now.toMillis());
  const batch = db.batch();
  batch.set(db.doc('platformPrivacyRequests/' + id), { kind, family, tenantId, requesterType, subjectRef, summary, status: 'received', createdAt: now, createdBy: uid, dueAtMs, events: [{ status: 'received', atMs: now.toMillis(), by: email, note: '' }] });
  accessAudit(batch, uid, email, 'privacy-request-' + kind, family === 'school' ? tenantId : '', 'Privacy ' + kind + ' request logged', { requestId: id, family, tenantId });
  await batch.commit();
  return { ok: true, id, dueAtMs };
});

exports.adminPrivacyRequestList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const d = request.data || {}; const status = text(d.status, 12); const kind = text(d.kind, 12);
  if (status && !Object.prototype.hasOwnProperty.call(PRIVACY_FLOW, status)) throw new HttpsError('invalid-argument', 'Unknown status.');
  if (kind && !PRIVACY_KINDS.includes(kind)) throw new HttpsError('invalid-argument', 'Unknown request type.');
  const size = Math.min(50, Math.max(1, Math.floor(Number(d.limit)) || 25)); const after = d.cursor === undefined || d.cursor === null || d.cursor === '' ? '' : String(d.cursor);
  if (after && !PRIVACY_ID.test(after)) throw new HttpsError('invalid-argument', 'This page link is not valid. Start again.');
  let q = db.collection('platformPrivacyRequests'); if (status) q = q.where('status', '==', status); if (kind) q = q.where('kind', '==', kind);
  q = q.orderBy(FieldPath.documentId()); if (after) q = q.startAfter(after); q = q.limit(size + 1);
  const docs = (await q.get()).docs; const page = docs.slice(0, size); const nowMs = Date.now();
  const counts = {}; await Promise.all(Object.keys(PRIVACY_FLOW).map(async (s) => { counts[s] = (await db.collection('platformPrivacyRequests').where('status', '==', s).count().get()).data().count; }));
  return { items: page.map((x) => privacyRow(x.id, x.data(), nowMs)), nextCursor: docs.length > size ? page[page.length - 1].id : '', counts, dueDays: PRIVACY_DAYS };
});

exports.adminPrivacyRequestUpdate = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {}; const id = text(d.requestId, 40); const to = text(d.to, 12); const note = text(d.note, 500);
  if (!PRIVACY_ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown request.');
  const ref = db.doc('platformPrivacyRequests/' + id);
  const out = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists) throw new HttpsError('not-found', 'Unknown request.');
    const cur = snap.data(); const plan = privacyTransition(cur.kind, cur.status, to, { note, retentionChecked: d.retentionChecked === true }); if (!plan.ok) throw new HttpsError('failed-precondition', plan.error);
    const now = Timestamp.now(); const events = (Array.isArray(cur.events) ? cur.events : []).concat([{ status: to, atMs: now.toMillis(), by: email, note }]).slice(-40);
    accessAudit(tx, uid, email, 'privacy-' + cur.kind + '-' + to, cur.family === 'school' ? cur.tenantId : '', note || 'Privacy request moved to ' + to, { requestId: id, family: cur.family, tenantId: cur.tenantId, from: cur.status, to });
    tx.update(ref, { status: to, events, changedAt: now, ...(to === 'completed' || to === 'rejected' ? { closedAt: now } : {}) });
    return { from: cur.status, to };
  });
  return { ok: true, ...out };
});

// Mark 1 batch B6 (SA-161 to SA-168): the data explorer. One account at a time, one kind of record at a time, a page at a time, with the identifying
// parts hidden. It needs a recent second factor, a reason, and (for a school) an unexpired access grant for that school. The audit entry is written
// before any record is read, so a failed read still leaves evidence of the attempt.
exports.adminExplorerList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {};
  const family = text(d.family, 10); const id = text(d.id, 60); const kind = text(d.kind, 12); const reason = accessReason(d.reason);
  if (!tenantKey(family, id)) throw new HttpsError('invalid-argument', 'Unknown account.');
  const source = explorerSource(family, kind); if (!EXPLORER_KINDS.includes(kind) || !source) throw new HttpsError('invalid-argument', 'That kind of record is not available for this type of account.');
  const size = Math.min(50, Math.max(1, Math.floor(Number(d.limit)) || 25));
  const after = d.cursor === undefined || d.cursor === null || d.cursor === '' ? '' : String(d.cursor);
  if (after && !EXPLORER_CURSOR.test(after)) throw new HttpsError('invalid-argument', 'This page link is not valid. Start again.');
  const base = (family === 'school' ? 'schools/' : 'institutions/') + id;
  const head = await db.doc(base).get();
  if (!head.exists || (family !== 'school' && head.data().type !== family)) throw new HttpsError('not-found', 'Unknown account.');
  if (family === 'school') {
    const grants = await db.getAll(...['standard', 'sensitive'].map((tier) => db.doc('platformGrants/' + uid + '_' + id + '_' + tier)));
    if (!grantValid(grants.map((g) => ({ exists: g.exists, expiresAtMs: g.exists && g.data().expiresAt && g.data().expiresAt.toMillis ? g.data().expiresAt.toMillis() : 0 })), Date.now())) {
      try { await adminAudit(uid, email, 'denied-explorer-no-grant', id, reason, { kind }); } catch (error) { logger.error('Could not write the refusal to the audit log', error); }
      throw new HttpsError('failed-precondition', 'Start an access pass for this school first (open the school and choose Request access), then try again.');
    }
  }
  await db.doc('platformAudit/' + newEventId('A')).set({ actor: uid, actorEmail: email, action: 'explorer-' + kind, schoolId: family === 'school' ? id : '', tenantId: family === 'school' ? '' : id, reason, detail: JSON.stringify({ kind, size, paged: !!after }), at: Timestamp.now() });
  let ref = db.collection(base + '/' + source.col); if (source.where) ref = ref.where(source.where[0], '==', source.where[1]);
  ref = ref.orderBy(FieldPath.documentId()); if (after) ref = ref.startAfter(after);
  const snap = await ref.limit(size + 1).get();
  const docs = snap.docs.slice(0, size);
  return { family, id, kind, items: docs.map((x) => explorerRow(family, kind, x.id, x.data())), nextCursor: snap.size > size ? docs[docs.length - 1].id : '', masked: true, size };
});

// Mark 1 batch B2 (SA-151, SA-012, SA-013, SA-169): one directory of every school, tuition teacher and coaching centre, read a page at a time.
// Pages are cut by document id, so the cost of a page does not grow with the number of tenants. Billing is read only for the schools on the page.
exports.adminDirectoryList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const d = request.data || {};
  const family = DIR_FAMILIES.includes(d.family) ? d.family : 'all';
  const status = text(d.status, 20).toLowerCase();
  const q = text(d.q, 40);
  const size = dirPageSize(d.limit);
  const segs = dirSegments(family);
  const cursor = dirCursorDecode(d.cursor, segs.length);
  if (!cursor) throw new HttpsError('invalid-argument', 'This page link is not valid. Reload the list.');
  const enrich = async (coll, docs) => {
    if (coll !== 'schools' || !docs.length) return docs.map((x) => dirRow(coll, x.id, x.data(), null));
    const bills = await db.getAll(...docs.map((x) => db.doc('schools/' + x.id + '/billing/main')));
    return docs.map((x, i) => dirRow(coll, x.id, x.data(), bills[i].exists ? bills[i].data() : null));
  };
  const tag = text(d.tag, 24).toLowerCase();
  const out = { items: [], nextCursor: '', family, status, q, tag };
  if (tag) {
    // Segment by tag: the labelled accounts are found in the tag records, then read by id (no cursor; at most 100).
    const metas = await db.collection('platformTenantMeta').where('tags', 'array-contains', tag).limit(100).get();
    const picked = metas.docs.map((m) => tenantKeyParse(m.id)).filter((k) => k && (family === 'all' || k.family === family));
    const docs = picked.length ? await db.getAll(...picked.map((k) => db.doc((k.family === 'school' ? 'schools/' : 'institutions/') + k.id))) : [];
    const keep = (coll) => docs.filter((x, i) => x.exists && (coll === 'schools' ? picked[i].family === 'school' : picked[i].family !== 'school' && x.data().type === picked[i].family));
    const rows = [...await enrich('schools', keep('schools')), ...await enrich('institutions', keep('institutions'))].filter((r) => dirStatusOk(r, status));
    out.items = rows.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 100); out.searched = true;
    return out;
  }
  if (q) {
    // Search: every variant of the typed name, plus an exact id, per list. Results are not paged; the answer is capped at 50.
    const seen = new Map(); const variants = dirSearchVariants(q);
    for (const seg of segs) {
      const ref = db.collection(seg.coll); // no type filter in the query: type plus a name range would need an extra database index, so the type is checked below
      const snaps = await Promise.all(variants.map((v) => ref.where('name', '>=', v).where('name', '<=', v + '').limit(25).get()));
      const found = new Map();
      snaps.forEach((s) => s.docs.forEach((x) => { if (!seg.type || x.data().type === seg.type) found.set(x.id, x); }));
      if (/^[A-Za-z0-9_-]{3,40}$/.test(q) && !found.has(q)) { const byId = await db.doc(seg.coll + '/' + q).get(); if (byId.exists && (!seg.type || byId.data().type === seg.type)) found.set(q, byId); }
      for (const row of await enrich(seg.coll, [...found.values()])) if (dirStatusOk(row, status)) seen.set(seg.coll + '/' + row.id, row);
    }
    out.items = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 50);
    out.searched = true;
    return out;
  }
  let seg = cursor.seg; let after = cursor.after; let scanned = 0;
  while (seg < segs.length && out.items.length < size && scanned < 20) {
    const s = segs[seg];
    let ref = s.type ? db.collection(s.coll).where('type', '==', s.type) : db.collection(s.coll);
    ref = ref.orderBy(FieldPath.documentId());
    if (after) ref = ref.startAfter(after);
    const snap = await ref.limit(Math.max(size, 25)).get(); scanned++;
    if (snap.empty) { seg++; after = ''; continue; }
    const rows = await enrich(s.coll, snap.docs);
    let stoppedAt = -1;
    for (let i = 0; i < rows.length; i++) {
      if (!dirStatusOk(rows[i], status)) continue;
      out.items.push(rows[i]);
      if (out.items.length >= size) { stoppedAt = i; break; }
    }
    if (stoppedAt >= 0) { after = snap.docs[stoppedAt].id; if (stoppedAt === snap.size - 1 && snap.size < Math.max(size, 25)) { seg++; after = ''; } break; }
    after = snap.docs[snap.size - 1].id;
    if (snap.size < Math.max(size, 25)) { seg++; after = ''; }
  }
  if (seg < segs.length) out.nextCursor = dirCursorEncode({ seg, after });
  if (!d.cursor) {
    const n = async (coll, type) => (await (type ? db.collection(coll).where('type', '==', type) : db.collection(coll)).count().get()).data().count;
    const [schools, tuition, coaching] = await Promise.all([n('schools'), n('institutions', 'tuition'), n('institutions', 'coaching')]);
    out.totals = { schools, tuition, coaching, all: schools + tuition + coaching };
  }
  return out;
});

// Controls 01 to 06 and 12: the two directories, filters, totals, activity and conversion counts. Filtering and search run in the browser on this list.
exports.adminInstitutionList = onCall({ memory: '512MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const snap = await db.collection('institutions').limit(2000).get(); const now = Date.now();
  const rows = snap.docs.map((d) => instRow(d.id, d.data()));
  return { items: rows.map((r) => ({ ...r, activity: activityState(r.lastSeenMs, now) })), totals: summarizeInstitutions(rows, now), truncated: snap.size >= 2000, now };
});

exports.adminInstitutionDetail = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const { tenantId, ref, inst } = await adminTenant(request.data);
  let owner = { verified: null, lastSignIn: '', created: '' };
  try { const u = await getAuth().getUser(inst.ownerUid); owner = { verified: u.emailVerified === true, lastSignIn: u.metadata.lastSignInTime || '', created: u.metadata.creationTime || '' }; } catch { /* the account may have been removed */ }
  const [own, plat, ent] = await Promise.all([ref.collection('audit').orderBy('at', 'desc').limit(30).get(), db.collection('platformAudit').where('tenantId', '==', tenantId).limit(60).get(), ref.collection('config').doc('entitlements').get()]);
  const ms = (t) => (t && t.toMillis ? t.toMillis() : 0);
  const row = instRow(tenantId, inst);
  return { ...row, ownerUid: inst.ownerUid, owner, statusReason: inst.statusReason || '', features: inst.features || {}, featureKeys: ADMIN_FEATURE_KEYS[inst.type] || [], conversionNote: inst.conversionNote || '', plan: inst.plan === 'paid' ? 'paid' : 'free', paidPlan: inst.plan === 'paid' && inst.paidPlan ? { monthlyInr: Number(inst.paidPlan.monthlyInr) || 0, paymentNote: String(inst.paidPlan.paymentNote || ''), sinceMs: inst.paidPlan.since && inst.paidPlan.since.toMillis ? inst.paidPlan.since.toMillis() : 0 } : null, estimate: estimateRecords(inst.usage), entitlements: ent.exists ? { version: ent.data().version, planId: ent.data().planId } : null,
    activityState: activityState(row.lastSeenMs, Date.now()),
    history: [...own.docs.map((d) => ({ at: ms(d.data().at), who: 'Account', action: d.data().action })), ...plat.docs.map((d) => ({ at: ms(d.data().at), who: d.data().actorEmail || 'Super Admin', action: d.data().action, reason: d.data().reason || '' }))].sort((a, b) => b.at - a.at).slice(0, 60) };
});

// Control 10: suspend or reactivate with a reason. A suspended account can sign in but every action is refused (see requireMember).
exports.adminInstitutionSetStatus = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const { tenantId, ref, inst } = await adminTenant(request.data);
  const status = (request.data || {}).status; if (!['active', 'suspended'].includes(status)) throw new HttpsError('invalid-argument', 'Choose suspend or reactivate.');
  const why = checkReasonOptional((request.data || {}).reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  if ((inst.status || 'active') === status) return { ok: true, unchanged: true };
  await adminAudit(uid, email, status === 'suspended' ? 'institution-suspended' : 'institution-reactivated', tenantId, why.reason, { before: inst.status || 'active', after: status });
  await ref.update({ status, statusReason: why.reason, statusChangedAt: Timestamp.now() });
  await ref.collection('audit').doc(newEventId('A')).set({ actor: uid, action: 'admin-' + status, at: Timestamp.now() });
  return { ok: true };
});

// Controls 08 and 09: student, teacher, batch and storage quotas for one account. Each change bumps the entitlement version and keeps the old numbers in the history.
exports.adminInstitutionSetLimits = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const { tenantId, ref, inst } = await adminTenant(request.data);
  const c = checkLimits((request.data || {}).limits); if (!c.ok) throw new HttpsError('invalid-argument', Object.values(c.errors)[0], { errors: c.errors });
  const why = checkReasonOptional((request.data || {}).reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  if (inst.type === 'tuition' && c.limits.extraTeachers > 0) throw new HttpsError('invalid-argument', 'Tuition accounts have no extra teachers.', { errors: { extraTeachers: 'Tuition accounts have no extra teachers.' } });
  const version = (inst.entitlementVersion || 1) + 1; const before = inst.limits || {}; const limits = { ...before, ...c.limits };
  await adminAudit(uid, email, 'institution-limits-changed', tenantId, why.reason, { before, after: limits, version });
  await db.runTransaction(async (tx) => {
    tx.update(ref, { limits, entitlementVersion: version, limitsCustom: true });
    tx.set(ref.collection('config').doc('entitlements'), { limits, version, setAt: Timestamp.now(), setBy: uid }, { merge: true });
    tx.set(ref.collection('entitlementHistory').doc('v' + version), { version, before, after: limits, by: uid, reason: why.reason, at: Timestamp.now() });
  });
  return { ok: true, version, limits };
});

// Control 07 (one account): switch individual free-plan features on or off for one account.
exports.adminInstitutionSetFeatures = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const { tenantId, ref, inst } = await adminTenant(request.data);
  const why = checkReasonOptional((request.data || {}).reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  const features = cleanFeatures(inst.type, (request.data || {}).features); const version = (inst.entitlementVersion || 1) + 1;
  await adminAudit(uid, email, 'institution-features-changed', tenantId, why.reason, { before: inst.features || {}, after: features, version });
  await db.runTransaction(async (tx) => {
    tx.update(ref, { features, entitlementVersion: version, limitsCustom: true });
    tx.set(ref.collection('config').doc('entitlements'), { features, version, setAt: Timestamp.now(), setBy: uid }, { merge: true });
    tx.set(ref.collection('entitlementHistory').doc('v' + version), { version, features, by: uid, reason: why.reason, at: Timestamp.now() });
  });
  return { ok: true, version, features };
});

// Control 07 (the plan): the free plan every NEW account of a type starts with, versioned. The change can also be applied to existing accounts that have no custom quota.
// The free plan limits shown on the public registration page. No sign-in needed: it returns only the numbers the Super Admin set
// (or the defaults), never who changed them or anything about any account.
exports.institutionPlanSummary = onCall({ memory: '256MiB', timeoutSeconds: 15 }, async () => {
  const doc = await db.doc('platformConfig/institutionPlans').get(); const saved = doc.exists ? doc.data() : {}; const out = {};
  for (const type of INSTITUTION_TYPES) {
    const e = institutionEntitlements(type, saved[type]); const off = Object.values(e.features || {}).filter((v) => v === false).length;
    out[type] = { features: Math.max(0, e.featureIds.length - off), activeStudents: e.limits.activeStudents, batches: e.limits.batches, extraTeachers: e.limits.extraTeachers, storageMb: Math.round(e.limits.storageBytes / 1048576) };
  }
  return out;
});
exports.adminInstitutionPlanGet = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  await requirePlatformAdmin(request); const doc = await db.doc('platformConfig/institutionPlans').get(); const saved = doc.exists ? doc.data() : {}; const out = {};
  for (const type of INSTITUTION_TYPES) { const base = institutionEntitlements(type, saved[type]); out[type] = { version: base.version, limits: base.limits, features: cleanFeatures(type, base.features), featureKeys: ADMIN_FEATURE_KEYS[type] }; }
  return out;
});
exports.adminInstitutionPlanSave = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const data = request.data || {}; const type = text(data.type, 10);
  if (!INSTITUTION_TYPES.includes(type)) throw new HttpsError('invalid-argument', 'Choose Tuition or Coaching.');
  const c = checkLimits(data.limits); if (!c.ok) throw new HttpsError('invalid-argument', Object.values(c.errors)[0], { errors: c.errors });
  if (type === 'tuition' && c.limits.extraTeachers > 0) throw new HttpsError('invalid-argument', 'Tuition accounts have no extra teachers.', { errors: { extraTeachers: 'Tuition accounts have no extra teachers.' } });
  const why = checkReasonOptional(data.reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  const features = cleanFeatures(type, data.features); const ref = db.doc('platformConfig/institutionPlans');
  const prev = await ref.get(); const old = prev.exists ? prev.data()[type] || {} : {}; const version = Math.max(old.version || ENTITLEMENT_VERSION, ENTITLEMENT_VERSION) + 1;
  const limits = { ...FREE_PLANS[type].limits, ...c.limits };
  await adminAudit(uid, email, 'free-plan-changed', '', why.reason, { type, version, limits, features, appliesToExisting: true });
  await ref.set({ [type]: { version, limits, features, setAt: Timestamp.now(), setBy: uid } }, { merge: true });
  // A change to the free plan reaches every existing account of this type at once, except accounts the administrator gave a custom quota.
  let applied = 0; let last = null;
  for (;;) {
    let q = db.collection('institutions').where('type', '==', type).orderBy('__name__').limit(200); if (last) q = q.startAfter(last);
    const snap = await q.get(); if (snap.empty) break;
    let batch = db.batch(); let n = 0;
    for (const d of snap.docs) {
      if (d.data().limitsCustom === true) continue;
      batch.update(d.ref, { limits: { ...(d.data().limits || {}), ...limits }, features, entitlementVersion: version }); batch.set(d.ref.collection('config').doc('entitlements'), { limits, features, version, setAt: Timestamp.now(), setBy: uid }, { merge: true });
      applied += 1; n += 1;
    }
    if (n) await batch.commit();
    last = snap.docs[snap.docs.length - 1]; if (snap.size < 200) break;
  }
  return { ok: true, version, applied };
});

// Control 12: free-to-paid conversion tracking. Owners can say they are interested; the administrator records follow-up and a conversion.
exports.adminInstitutionSetConversion = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request); const { tenantId, ref, inst } = await adminTenant(request.data);
  const state = (request.data || {}).state; if (!CONVERSION_STATES.includes(state)) throw new HttpsError('invalid-argument', 'Choose none, interested or converted.');
  const note = text((request.data || {}).note, 200);
  await adminAudit(uid, email, 'institution-conversion', tenantId, note || 'Conversion status', { before: inst.conversion || 'none', after: state });
  await ref.update({ conversion: state, conversionNote: note, conversionAt: Timestamp.now() }); return { ok: true };
});
exports.institutionUpgradeInterest = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const ctx = await requireInstitution(request, request.data);
  if (!ctx.inst.conversion || ctx.inst.conversion === 'none') await ctx.ref.update({ conversion: 'interested', conversionAt: Timestamp.now() });
  return { ok: true };
});
// Free-to-paid upgrade (SA-180). Payment is taken by hand outside the app; this records it and gives the account its paid quotas. 'free' puts the account back on the free plan quotas.
exports.adminInstitutionUpgrade = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const { tenantId, ref, inst } = await adminTenant(request.data);
  const r = upgradeInput(request.data); if (!r.ok) throw new HttpsError('invalid-argument', r.error, r.errors ? { errors: r.errors } : undefined);
  const before = inst.limits || {}; const version = (inst.entitlementVersion || 1) + 1; let limits; let update;
  if (r.target === 'paid') {
    if (inst.type === 'tuition' && r.limits.extraTeachers > 0) throw new HttpsError('invalid-argument', 'Tuition accounts have no extra teachers.', { errors: { extraTeachers: 'Tuition accounts have no extra teachers.' } });
    limits = { ...before, ...r.limits };
    update = { limits, entitlementVersion: version, limitsCustom: true, plan: 'paid', paidPlan: { monthlyInr: r.monthlyInr, paymentNote: r.paymentNote, since: Timestamp.now(), by: uid }, conversion: 'converted', conversionNote: r.paymentNote, conversionAt: Timestamp.now() };
  } else {
    const saved = await db.doc('platformConfig/institutionPlans').get(); const base = institutionEntitlements(inst.type, saved.exists ? saved.data()[inst.type] : undefined);
    limits = { ...before, ...base.limits };
    update = { limits, entitlementVersion: version, limitsCustom: false, plan: 'free', paidPlan: FieldValue.delete(), conversion: 'none', conversionAt: Timestamp.now() };
  }
  await adminAudit(uid, email, r.target === 'paid' ? 'institution-upgraded' : 'institution-back-to-free', tenantId, r.target === 'paid' ? r.paymentNote : 'Back to free plan', { before, after: limits, version, monthlyInr: r.target === 'paid' ? r.monthlyInr : 0 });
  await db.runTransaction(async (tx) => {
    tx.update(ref, update);
    tx.set(ref.collection('config').doc('entitlements'), { limits, version, setAt: Timestamp.now(), setBy: uid }, { merge: true });
    tx.set(ref.collection('entitlementHistory').doc('v' + version), { version, before, after: limits, by: uid, reason: r.target === 'paid' ? 'Upgraded to paid' : 'Back to free plan', at: Timestamp.now() });
  });
  return { ok: true, version, plan: r.target, limits };
});

// Controls 11: record counts and rough size, labelled as an estimate. Actual billing is in Google Cloud Billing.
exports.adminInstitutionCost = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const snap = await db.collection('institutions').limit(2000).get();
  const total = { records: 0, approxBytes: 0 }; const byType = { tuition: { accounts: 0, records: 0, approxBytes: 0 }, coaching: { accounts: 0, records: 0, approxBytes: 0 } }; const top = [];
  for (const d of snap.docs) { const x = d.data(); const e = estimateRecords(x.usage); const t = byType[x.type]; if (!t) continue; t.accounts += 1; t.records += e.records; t.approxBytes += e.approxBytes; total.records += e.records; total.approxBytes += e.approxBytes; top.push({ tenantId: d.id, name: x.name || '', type: x.type, students: (x.usage && x.usage.activeStudents) || 0, records: e.records, approxBytes: e.approxBytes, ...(() => { const f = costForecast((x.usage && x.usage.activeStudents) || 0); return { monthlyInr: f.monthlyInr.total, perStudentInr: f.perStudentInr }; })() }); }
  return { estimate: true, assumptions: CF_DEFAULTS, total, byType, top: top.sort((a, b) => b.records - a.records).slice(0, 10), note: 'These numbers are estimates worked out from student, batch and teacher counts. They are not a bill. Actual Firebase charges are only in Google Cloud Billing.' };
});

// Cost forecast (SA-257): what a given number of active students would cost each month. Nothing is read from or written to any account.
exports.adminInstitutionForecast = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  await requirePlatformAdmin(request); const data = request.data || {}; const r = costForecast(data.students, data.assumptions);
  if (!r.ok) throw new HttpsError('invalid-argument', r.error);
  return { estimate: true, ...r, note: 'ESTIMATE, not a bill. The prices and the reads and writes per student are assumptions you can change. Actual charges are only in Google Cloud Billing.' };
});

// Private records: a reason is required and is written to platformAudit BEFORE anything is returned. Names and amounts only, at most 100 rows, no passwords.
exports.adminInstitutionPrivateAccess = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const { tenantId, ref } = await adminTenant(request.data);
  const kind = (request.data || {}).kind; if (!['students', 'fees'].includes(kind)) throw new HttpsError('invalid-argument', 'Choose students or fees.');
  const why = checkReason((request.data || {}).reason); if (!why.ok) throw new HttpsError('invalid-argument', why.error);
  await adminAudit(uid, email, 'private-access-' + kind, tenantId, why.reason, { kind });
  if (kind === 'students') {
    const s = await ref.collection('students').limit(100).get();
    return { kind, items: s.docs.map((d) => ({ id: d.id, name: d.data().name, className: d.data().className, guardianName: d.data().guardianName, guardianMobile: maskPhone(d.data().guardianMobile), status: d.data().status })), logged: true, masked: true };
  }
  const p = await ref.collection('payments').limit(100).get();
  return { kind, items: p.docs.map((d) => ({ id: d.id, receiptNo: d.data().receiptNo, amountPaise: d.data().amountPaise, method: d.data().method, paidOn: d.data().paidOn, status: d.data().status })).sort((a, b) => (a.paidOn < b.paidOn ? 1 : -1)), logged: true };
});

exports.getOnboardingFlag = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => { await requirePlatformAdmin(request); return { enabled: await onboardingEnabled() }; });
exports.setOnboardingFlag = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request);
  const enabled = (request.data || {}).enabled === true;
  const now = Timestamp.now();
  const batch = db.batch();
  batch.set(db.doc('platformConfig/onboarding'), { enabled, changedBy: uid, changedAt: now }, { merge: true });
  batch.set(db.doc('platformAudit/' + newEventId('A')), { actor: uid, actorEmail: email, action: enabled ? 'onboarding-on' : 'onboarding-off', schoolId: '', reason: 'Registration switch', detail: JSON.stringify({ enabled }), at: now });
  await batch.commit();
  return { enabled };
});

// Finishes anything a registration left undone: files, academic setup and the welcome email. Safe to run again.
exports.retryProvisioning = onCall({ memory: '512MiB', timeoutSeconds: 300 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request);
  const schoolId = text((request.data || {}).schoolId, 40);
  if (!NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
  const regRef = db.doc('schools/' + schoolId + '/registration/main');
  const reg = await regRef.get();
  if (!reg.exists || !reg.data().draftId) throw new HttpsError('not-found', 'This school has no registration record.');
  const r = reg.data(); const draftId = r.draftId;
  const steps = { school: 'done', files: 'pending', academic: 'pending', welcomeEmail: r.welcomeEmail ? r.welcomeEmail.status : 'not-requested' };
  try { await moveDraftFiles(draftId, schoolId); steps.files = 'done'; } catch (error) { steps.files = 'failed'; logger.error('retry files failed', schoolId, error); }
  if (r.academicProvisioned === true) steps.academic = 'done';
  else { try { await provisionAcademic(schoolId, r); steps.academic = 'done'; } catch (error) { steps.academic = 'failed'; logger.error('retry academic failed', schoolId, error); } }
  if (String(r.invitationMethod || '').startsWith('Email') && steps.welcomeEmail !== 'sent') steps.welcomeEmail = (await queueWelcome(schoolId, { draftId, manual: true })).status;
  const state = Object.values(steps).includes('failed') ? 'needs-retry' : 'provisioned';
  const prior = await db.doc('provisioningJobs/' + draftId).get();
  await recordJob(draftId, { schoolId, state, steps, attempts: (prior.exists ? Number(prior.data().attempts) || 1 : 0) + 1 });
  await db.doc('platformAudit/' + newEventId('A')).set({ actor: uid, actorEmail: email, action: 'retry-provisioning', schoolId, reason: 'Finish registration setup', detail: JSON.stringify({ steps }), correlationId: draftId, at: Timestamp.now() });
  return { state, steps };
});

// Sends the welcome email again (for example after email was set up, or if the first one failed).
exports.sendWelcomeEmail = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request);
  const schoolId = text((request.data || {}).schoolId, 40);
  if (!NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
  const result = await queueWelcome(schoolId, { manual: true });
  await db.doc('platformAudit/' + newEventId('A')).set({ actor: uid, actorEmail: email, action: 'welcome-email', schoolId, reason: 'Send welcome email', detail: JSON.stringify({ status: result.status }), at: Timestamp.now() });
  return result;
});

// Gives an invitation a new expiry. An accepted invitation cannot be reopened.
exports.resendOwnerInvitation = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request);
  const d = request.data || {};
  const schoolId = text(d.schoolId, 40); const reason = text(d.reason, 300);
  if (!NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
  if (reason.length < 10) throw new HttpsError('invalid-argument', 'Give a reason of at least 10 characters.');
  const reg = await db.doc('schools/' + schoolId + '/registration/main').get();
  const inviteId = reg.exists ? reg.data().ownerInviteId : '';
  if (!inviteId) throw new HttpsError('not-found', 'This school has no owner invitation on record.');
  const ref = db.doc('invites/' + inviteId);
  const expiresAt = Timestamp.fromMillis(Date.now() + INVITE_DAYS * 86400000);
  await db.runTransaction(async (tx) => {
    const invite = await tx.get(ref);
    if (!invite.exists || invite.data().schoolId !== schoolId || invite.data().role !== 'owner') throw new HttpsError('not-found', 'The invitation was not found.');
    if (invite.data().status === 'accepted') throw new HttpsError('failed-precondition', 'The owner has already accepted this invitation.');
    tx.update(ref, { status: 'pending', expiresAt });
  });
  await db.doc('platformAudit/' + newEventId('A')).set({ actor: uid, actorEmail: email, action: 'resend-owner-invite', schoolId, reason, detail: JSON.stringify({ inviteId, days: INVITE_DAYS }), correlationId: reg.data().draftId || '', at: Timestamp.now() });
  return { ok: true, expiresAt: expiresAt.toMillis() };
});

// Marks pending owner invitations that ran past their expiry as expired. Acceptance needs status "pending", so an expired one cannot be used.
async function expireInvitations() {
  const old = await db.collection('invites').where('expiresAt', '<', Timestamp.now()).limit(300).get();
  let expired = 0;
  for (const doc of old.docs) {
    if (doc.data().status !== 'pending') continue;
    await doc.ref.update({ status: 'expired', expiredAt: Timestamp.now() });
    expired += 1;
  }
  return expired;
}
exports.expireOwnerInvitations = onSchedule({ schedule: '10 * * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 120 }, async () => { logger.info('expired invitations', await expireInvitations()); });
exports.expireOwnerInvitationsNow = onCall({ memory: '256MiB', timeoutSeconds: 120 }, async (request) => { await requirePlatformAdmin(request); return { expired: await expireInvitations() }; });

exports.getConfirmationPdf = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request);
  const schoolId = text((request.data || {}).schoolId, 40);
  if (!NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
  const [reg, consent] = await Promise.all([db.doc('schools/' + schoolId + '/registration/main').get(), db.doc('schools/' + schoolId + '/registration/consent').get()]);
  if (!reg.exists || !reg.data().planSnapshot) throw new HttpsError('not-found', 'This school has no registration record.');
  const r = reg.data(); const snap = r.planSnapshot;
  const invite = r.ownerInviteId ? await db.doc('invites/' + r.ownerInviteId).get() : null;
  const date = (t) => (t && t.toDate ? t.toDate().toISOString().slice(0, 10) : '');
  const accepted = consent.exists && consent.data().termsVersion === LEGAL_VERSIONS.terms && consent.data().privacyVersion === LEGAL_VERSIONS.privacy;
  const pdf = buildPdf(confirmationLines({
    generatedOn: new Date().toISOString().slice(0, 10), name: r.name, schoolId, registeredOn: date(r.registeredAt), planName: snap.planName, cycle: snap.cycle, recurringMinor: snap.recurringMinor,
    discountPercent: snap.discountPercent, setupMinor: snap.setupMinor, trial: snap.trial, trialDays: snap.trialDays, verificationStatus: r.verificationStatus || 'Unverified',
    consent: accepted ? 'Accepted on ' + date(consent.data().at) : 'Pending the owner', activationStatus: r.activationStatus || 'Pending activation', ownerEmail: r.ownerEmail,
    invitation: invite && invite.exists ? invite.data().status : 'unknown', websitePublished: r.websitePublished === true,
    domain: r.domainState && r.domainState.customDomain ? r.domainState.customDomain + ' (' + r.domainState.customDomainStatus + ', not live)' : 'none' }));
  await db.doc('platformAudit/' + newEventId('A')).set({ actor: uid, actorEmail: email, action: 'confirmation-pdf', schoolId, reason: 'Downloaded confirmation', detail: '{}', correlationId: r.draftId || '', at: Timestamp.now() });
  return { fileName: 'AZIZ-registration-' + schoolId + '.pdf', data: pdf.toString('base64') };
});

// The audit trail of one school. Personal details are masked before they leave the server.
exports.listRegistrationAudit = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  await requirePlatformAdmin(request);
  const schoolId = text((request.data || {}).schoolId, 40);
  if (!NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
  const found = await db.collection('platformAudit').where('schoolId', '==', schoolId).limit(200).get();
  const rows = found.docs.map((x) => { const e = x.data(); return { id: x.id, at: e.at && e.at.toMillis ? e.at.toMillis() : 0, action: String(e.action || ''), actor: redactPersonal(e.actorEmail || e.actor || ''), reason: redactPersonal(e.reason || ''), detail: redactPersonal(e.detail || '').slice(0, 400), correlationId: String(e.correlationId || '') }; });
  return { rows: rows.sort((a, b) => b.at - a.at).slice(0, 60) };
});

// What the admin sees about a registered school's commercial and verification state. These records are never readable from the browser directly.
exports.getRegistrationStatus = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  await requirePlatformAdmin(request);
  const schoolId = text((request.data || {}).schoolId, 40);
  if (!NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
  const [reg, consent] = await Promise.all([db.doc('schools/' + schoolId + '/registration/main').get(), db.doc('schools/' + schoolId + '/registration/consent').get()]);
  if (!reg.exists || !reg.data().planSnapshot) return { found: false };
  const r = reg.data();
  const [invite, job] = await Promise.all([r.ownerInviteId ? db.doc('invites/' + r.ownerInviteId).get() : null, r.draftId ? db.doc('provisioningJobs/' + r.draftId).get() : null]);
  const accepted = consent.exists && consent.data().termsVersion === LEGAL_VERSIONS.terms && consent.data().privacyVersion === LEGAL_VERSIONS.privacy;
  const snap = r.planSnapshot;
  return { found: true, verificationStatus: r.verificationStatus || 'Unverified', activationStatus: r.activationStatus || 'Pending activation',
    consent: accepted ? { status: 'accepted', by: String(consent.data().acceptedEmail || ''), at: consent.data().at.toMillis(), termsVersion: consent.data().termsVersion, privacyVersion: consent.data().privacyVersion } : { status: 'pending' },
    plan: { name: snap.planName, version: snap.planVersion, cycle: snap.cycle, discountPercent: snap.discountPercent, recurringMinor: snap.recurringMinor, setupMinor: snap.setupMinor, trial: snap.trial, trialDays: snap.trialDays },
    files: Object.keys(r.files || {}).length, siteWebsitePublished: r.websitePublished === true, domain: r.domainState || null,
    academicProvisioned: r.academicProvisioned === true, welcomeEmail: r.welcomeEmail ? { status: r.welcomeEmail.status, note: r.welcomeEmail.note || '' } : { status: 'not-requested' },
    invitation: invite && invite.exists ? { status: invite.data().status, expiresAt: invite.data().expiresAt && invite.data().expiresAt.toMillis ? invite.data().expiresAt.toMillis() : 0 } : null,
    job: job && job.exists ? { state: job.data().state, steps: job.data().steps || {}, attempts: job.data().attempts || 1 } : null };
});

// Activation is a recorded status. It needs the owner's consent and a verified school, and it is audited. Only a platform administrator can do it.
exports.activateSchool = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
  const d = request.data || {};
  const schoolId = text(d.schoolId, 40);
  const reason = text(d.reason, 300);
  if (!NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
  if (reason.length < 10) throw new HttpsError('invalid-argument', 'Give a reason of at least 10 characters.');
  const regRef = db.doc('schools/' + schoolId + '/registration/main');
  const [reg, consent] = await Promise.all([regRef.get(), db.doc('schools/' + schoolId + '/registration/consent').get()]);
  if (!reg.exists) throw new HttpsError('not-found', 'This school has no registration record.');
  const problems = [];
  if (reg.data().verificationStatus !== 'Verified') problems.push('the school is not marked Verified');
  if (!(consent.exists && consent.data().termsVersion === LEGAL_VERSIONS.terms && consent.data().privacyVersion === LEGAL_VERSIONS.privacy)) problems.push('the owner has not accepted the current terms and privacy agreement');
  if (problems.length) throw new HttpsError('failed-precondition', 'Cannot activate yet: ' + problems.join('; ') + '.');
  const now = Timestamp.now();
  const auditId = 'A-' + Date.now().toString(36).toUpperCase() + nodeCrypto.randomBytes(3).toString('hex').toUpperCase();
  const batch = db.batch();
  batch.set(regRef, { activationStatus: 'Active', activatedAt: now, activatedBy: uid }, { merge: true });
  batch.set(db.doc('platformAudit/' + auditId), { actor: uid, actorEmail: email, action: 'activate-school', schoolId, reason, detail: JSON.stringify({ before: reg.data().activationStatus || '', after: 'Active' }), at: now });
  await batch.commit();
  return { ok: true };
});

// Records the admin-controlled status of a registered school (verification). The change is audited.
exports.setVerificationStatus = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request);
  const d = request.data || {};
  const schoolId = text(d.schoolId, 40);
  const status = text(d.status, 30);
  const reason = text(d.reason, 300);
  if (!NEW_SCHOOL_ID.test(schoolId) || !VERIFICATION_STATUSES.includes(status)) throw new HttpsError('invalid-argument', 'Unknown school or status.');
  if (reason.length < 10) throw new HttpsError('invalid-argument', 'Give a reason of at least 10 characters.');
  const regRef = db.doc('schools/' + schoolId + '/registration/main');
  const reg = await regRef.get();
  if (!reg.exists) throw new HttpsError('not-found', 'This school has no registration record.');
  const now = Timestamp.now();
  const auditId = 'A-' + Date.now().toString(36).toUpperCase() + nodeCrypto.randomBytes(3).toString('hex').toUpperCase();
  const batch = db.batch();
  const patch = { verificationStatus: status };
  if (status !== 'Verified' && reg.data().activationStatus === 'Active') { patch.activationStatus = 'Pending activation'; }
  batch.set(regRef, patch, { merge: true });
  batch.set(db.doc('platformAudit/' + auditId), { actor: uid, actorEmail: email, action: 'verification-status', schoolId, reason, detail: JSON.stringify({ before: reg.data().verificationStatus || '', after: status }), at: now });
  await batch.commit();
  return { ok: true };
});

// ----- Mark 3: files, subdomain and domain checks (all through the Admin SDK; no database or storage rules are involved) -----
const draftFolder = (draftId) => 'onboarding/' + draftId + '/';
async function deleteDraftFiles(draftId) {
  try { await getStorage().bucket().deleteFiles({ prefix: draftFolder(draftId) }); } catch (error) { logger.error('deleteDraftFiles failed', draftId, error); }
}
async function openDraftFor(draftId) {
  if (!DRAFT_ID.test(draftId)) throw new HttpsError('invalid-argument', 'Unknown draft.');
  const snap = await db.doc('onboardingDrafts/' + draftId).get();
  if (!snap.exists) throw new HttpsError('not-found', 'Save the first step before adding files.');
  if (snap.data().status !== 'draft') throw new HttpsError('failed-precondition', 'This registration is already finished.');
  return snap;
}

exports.uploadOnboardingFile = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request);
  const d = request.data || {};
  const draftId = text(d.draftId, 40);
  const slot = text(d.slot, 30);
  const rule = UPLOAD_SLOTS[slot];
  if (!rule) throw new HttpsError('invalid-argument', 'Unknown file slot.');
  if (typeof d.data !== 'string' || d.data.length > Math.ceil(rule.max * 1.4) + 100) throw new HttpsError('invalid-argument', 'That file is too large for this field.');
  const buffer = Buffer.from(d.data, 'base64');
  if (buffer.length === 0 || buffer.length > rule.max) throw new HttpsError('invalid-argument', 'That file is empty or larger than ' + Math.round(rule.max / 1024) + ' KB.');
  const sniffed = sniffFile(buffer);
  if (!slotAccepts(slot, sniffed)) throw new HttpsError('invalid-argument', rule.kind === 'document' ? 'Use a PDF, JPG, PNG or WEBP file.' : 'Use a PNG, JPG or WEBP image (SVG is not accepted).');
  const snap = await openDraftFor(draftId);
  const name = text(d.name, 100).replace(/[^A-Za-z0-9._ -]/g, '_') || slot;
  const path = draftFolder(draftId) + slot + '-' + nodeCrypto.randomBytes(4).toString('hex') + '.' + sniffed.ext;
  const bucket = getStorage().bucket();
  await bucket.file(path).save(buffer, { contentType: sniffed.type, resumable: false, metadata: { cacheControl: 'private, max-age=0' } });
  const old = (snap.data().files || {})[slot];
  await db.doc('onboardingDrafts/' + draftId).update({ ['files.' + slot]: { path, name, size: buffer.length, type: sniffed.type, at: Timestamp.now() } });
  if (old && old.path && old.path !== path) { try { await bucket.file(old.path).delete({ ignoreNotFound: true }); } catch (error) { logger.warn('old upload not removed', old.path); } }
  return { slot, name, size: buffer.length, type: sniffed.type };
});

exports.removeOnboardingFile = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const d = request.data || {};
  const draftId = text(d.draftId, 40);
  const slot = text(d.slot, 30);
  if (!UPLOAD_SLOTS[slot]) throw new HttpsError('invalid-argument', 'Unknown file slot.');
  const snap = await openDraftFor(draftId);
  const old = (snap.data().files || {})[slot];
  if (old && old.path) { try { await getStorage().bucket().file(old.path).delete({ ignoreNotFound: true }); } catch (error) { logger.warn('upload not removed', old.path); } }
  await db.doc('onboardingDrafts/' + draftId).update({ ['files.' + slot]: FieldValue.delete() });
  return { ok: true };
});

// Returns a small preview of an image the admin already uploaded (as a data URL), so the wizard can show it after a reload. Only image slots; never documents.
exports.previewOnboardingFile = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const d = request.data || {};
  const draftId = text(d.draftId, 40);
  const slot = text(d.slot, 30);
  const rule = UPLOAD_SLOTS[slot];
  if (!rule || rule.kind === 'document') throw new HttpsError('invalid-argument', 'No preview for this field.');
  const snap = await openDraftFor(draftId);
  const file = (snap.data().files || {})[slot];
  if (!file || !file.path || !file.path.startsWith(draftFolder(draftId))) return { found: false };
  const [buffer] = await getStorage().bucket().file(file.path).download();
  return { found: true, url: 'data:' + file.type + ';base64,' + buffer.toString('base64') };
});

// Holds one subdomain for one draft. The transaction makes sure two drafts can never hold the same name.
exports.reserveSubdomain = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid } = await requirePlatformAdmin(request);
  const d = request.data || {};
  const draftId = text(d.draftId, 40);
  if (!DRAFT_ID.test(draftId)) throw new HttpsError('invalid-argument', 'Unknown draft.');
  const wanted = text(d.subdomain, 40);
  const draftRef = db.doc('onboardingDrafts/' + draftId);
  if (!wanted) {
    // Clearing the field releases the held name.
    return db.runTransaction(async (tx) => {
      const draft = await tx.get(draftRef);
      if (!draft.exists || draft.data().status !== 'draft') throw new HttpsError('failed-precondition', 'This draft is not open.');
      const mine = draft.data().subdomain;
      if (mine) { tx.set(db.doc('subdomainReservations/' + mine), { status: 'released', releasedAt: Timestamp.now() }, { merge: true }); tx.update(draftRef, { subdomain: FieldValue.delete() }); }
      return { status: 'none' };
    });
  }
  const sub = normalizeSubdomain(wanted);
  if (!sub) throw new HttpsError('invalid-argument', 'Use 3 to 30 lowercase letters, numbers or single dashes, starting with a letter.');
  if (RESERVED_SUBDOMAINS.includes(sub)) throw new HttpsError('already-exists', 'That name is reserved by the platform.');
  return db.runTransaction(async (tx) => {
    const [draft, hold, school, schoolHold] = await Promise.all([tx.get(draftRef), tx.get(db.doc('subdomainReservations/' + sub)), tx.get(db.doc('schools/' + sub)), tx.get(db.doc('schoolReservations/' + sub))]);
    if (!draft.exists || draft.data().status !== 'draft') throw new HttpsError('failed-precondition', 'This draft is not open.');
    const mine = draft.data().subdomain;
    const heldByOther = hold.exists && hold.data().status !== 'released' && hold.data().draftId !== draftId;
    // A name equal to an existing school's ID is taken, unless it is this very draft's own school ID.
    const schoolTaken = school.exists || (schoolHold.exists && schoolHold.data().status !== 'released' && schoolHold.data().draftId !== draftId);
    if (heldByOther || schoolTaken) throw new HttpsError('already-exists', 'That name is already taken. Try another.');
    if (mine && mine !== sub) tx.set(db.doc('subdomainReservations/' + mine), { status: 'released', releasedAt: Timestamp.now() }, { merge: true });
    tx.set(db.doc('subdomainReservations/' + sub), { draftId, by: uid, status: 'reserved', at: Timestamp.now() });
    tx.update(draftRef, { subdomain: sub });
    return { status: 'reserved', subdomain: sub };
  });
});

// Looks for the school's proof-of-ownership TXT record. The result is only "pending" or "verified". HTTPS is not checked here, so nothing says "live".
exports.checkCustomDomain = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const draftId = text((request.data || {}).draftId, 40);
  const snap = await openDraftFor(draftId);
  const domain = String((snap.data().values || {}).customDomain || '').trim().toLowerCase();
  if (!DOMAIN_NAME.test(domain)) throw new HttpsError('failed-precondition', 'Save a valid domain name first.');
  let token = snap.data().domainToken;
  if (!token || snap.data().domainFor !== domain) { token = nodeCrypto.randomBytes(12).toString('hex'); await snap.ref.update({ domainToken: token, domainFor: domain, domainStatus: 'pending' }); }
  const record = '_aziz-verify.' + domain;
  const expected = 'aziz-verify=' + token;
  let verified = false;
  try {
    const rows = await require('dns').promises.resolveTxt(record);
    verified = rows.some((parts) => parts.join('') === expected);
  } catch (error) { /* no record yet */ }
  await snap.ref.update({ domainStatus: verified ? 'verified' : 'pending', domainCheckedAt: Timestamp.now() });
  return { domain, status: verified ? 'verified' : 'pending', ssl: 'not-checked', record, value: expected,
    message: verified ? 'Ownership is verified. HTTPS and publishing are set up later, so the site is not live on this domain yet.' : 'Not found yet. Add the TXT record at your domain provider, then check again. DNS changes can take time.' };
});

// Removes drafts nobody has touched for 30 days, with their files and held names. Run it by hand from the admin panel.
exports.cleanupAbandonedDrafts = onCall({ memory: '256MiB', timeoutSeconds: 300 }, async (request) => {
  await requirePlatformAdmin(request);
  const cutoff = Timestamp.fromMillis(Date.now() - 30 * 86400000);
  const old = await db.collection('onboardingDrafts').where('updatedAt', '<', cutoff).limit(50).get();
  let removed = 0;
  for (const doc of old.docs) {
    const data = doc.data();
    if (data.status !== 'draft') continue;
    await deleteDraftFiles(doc.id);
    for (const [col, id] of [['schoolReservations', data.schoolId], ['subdomainReservations', data.subdomain]]) if (id) await db.doc(col + '/' + id).set({ status: 'released', releasedAt: Timestamp.now() }, { merge: true });
    await doc.ref.delete();
    removed += 1;
  }
  return { removed };
});

// Moves a draft's uploaded files into the school's own folder (images and documents kept apart) and records them in registration/main.
// Safe to run again: files that were already moved are skipped.
async function moveDraftFiles(draftId, schoolId) {
  const draftRef = db.doc('onboardingDrafts/' + draftId);
  const snap = await draftRef.get();
  const files = snap.exists ? (snap.data().files || {}) : {};
  const bucket = getStorage().bucket();
  const moved = {};
  for (const [slot, file] of Object.entries(files)) {
    const rule = UPLOAD_SLOTS[slot];
    if (!rule || !file || !file.path || !file.path.startsWith(draftFolder(draftId))) continue;
    const visibility = rule.kind === 'image' ? 'public-candidate' : 'private';
    const target = 'schools/' + schoolId + '/onboarding/' + (visibility === 'private' ? 'private' : 'site') + '/' + slot + '.' + file.path.split('.').pop();
    await bucket.file(file.path).copy(bucket.file(target));
    await bucket.file(file.path).delete({ ignoreNotFound: true });
    moved[slot] = { path: target, name: file.name, size: file.size, type: file.type, visibility };
  }
  if (Object.keys(moved).length) {
    await db.doc('schools/' + schoolId + '/registration/main').set({ files: moved }, { merge: true });
    await draftRef.update({ files: FieldValue.delete() });
  }
  await deleteDraftFiles(draftId);
  return Object.keys(moved).length;
}

// Writes the academic structure in chunks (a registration can have hundreds of class-subject links). Every write is a plain set,
// so running it again after a failure is safe. When it is done, registration/main is marked so it is not repeated.
async function provisionAcademic(schoolId, v) {
  const plan = buildAcademicPlan(v);
  const base = 'schools/' + schoolId;
  const writes = [
    [base + '/academicYears/' + plan.year.id, plan.year.data],
    ...plan.classes.map((x) => [base + '/classes/' + x.id, x.data]),
    ...plan.subjects.map((x) => [base + '/subjects/' + x.id, x.data]),
    ...plan.sections.map((x) => [base + '/sections/' + x.id, x.data]),
    ...plan.mappings.map((x) => [base + '/classSubjects/' + x.id, x.data]),
    [base + '/settings/academic', { activeYearId: plan.year.id }],
  ];
  for (let i = 0; i < writes.length; i += 400) {
    const batch = db.batch();
    for (const [path, data] of writes.slice(i, i + 400)) batch.set(db.doc(path), data);
    await batch.commit();
  }
  await db.doc(base + '/registration/main').set({ academicProvisioned: true, academicCounts: { classes: plan.classes.length, sections: plan.sections.length, subjects: plan.subjects.length } }, { merge: true });
  return { classes: plan.classes.length, sections: plan.sections.length, subjects: plan.subjects.length };
}

exports.registerSchool = onCall({ memory: '256MiB', timeoutSeconds: 180 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request);
  const d = request.data || {};
  const draftId = text(d.draftId, 40);
  if (!DRAFT_ID.test(draftId)) throw new HttpsError('invalid-argument', 'Unknown draft.');
  const reason = text(d.reason, 300);
  if (reason.length < 10) throw new HttpsError('invalid-argument', 'Give a reason of at least 10 characters. It is kept in the audit log.');
  const draftRef = db.doc('onboardingDrafts/' + draftId);
  const first = await draftRef.get();
  if (!first.exists) throw new HttpsError('not-found', 'That draft was not found.');
  // Already registered: return the same school, and finish the academic setup if an earlier attempt stopped part way.
  const finishAcademic = async (schoolId) => {
    try { await moveDraftFiles(draftId, schoolId); } catch (error) { logger.error('moveDraftFiles failed', schoolId, error); }
    const reg = await db.doc('schools/' + schoolId + '/registration/main').get();
    if (!reg.exists || reg.data().academicProvisioned === true) return { provisioned: true };
    try { await provisionAcademic(schoolId, reg.data()); return { provisioned: true }; } catch (error) { logger.error('provisionAcademic failed', schoolId, error); return { provisioned: false }; }
  };
  if (first.data().status === 'registered') return { schoolId: first.data().schoolId, alreadyRegistered: true, ...(await finishAcademic(first.data().schoolId)) };
  if (!(await onboardingEnabled())) throw new HttpsError('failed-precondition', 'New registrations are switched off at the moment.');
  // The plan comes from the saved draft and the catalog on the server. Nothing about price or limits is taken from the browser.
  const planId = text((first.data().values || {}).planId, 40);
  if (!planId) throw new HttpsError('invalid-argument', 'Choose a plan first (step M).');
  const plan = await db.doc('plans/' + planId).get();
  if (!(plan.exists && plan.data().active === true)) throw new HttpsError('invalid-argument', 'Choose a plan that is switched on.');
  const auditId = 'A-' + Date.now().toString(36).toUpperCase() + require('crypto').randomBytes(3).toString('hex').toUpperCase();
  const inviteId = 'OW-' + Date.now().toString(36).toUpperCase() + require('crypto').randomBytes(3).toString('hex').toUpperCase();
  const made = await db.runTransaction(async (tx) => {
    const draft = await tx.get(draftRef);
    if (!draft.exists) throw new HttpsError('not-found', 'That draft was not found.');
    if (draft.data().status === 'registered') return { schoolId: draft.data().schoolId, alreadyRegistered: true };
    const schoolId = draft.data().schoolId;
    if (!schoolId || !NEW_SCHOOL_ID.test(schoolId)) throw new HttpsError('failed-precondition', 'Reserve the school ID first (it is done when you leave the first step).');
    const v = {};
    for (const key of DRAFT_KEYS) v[key] = String((draft.data().values || {})[key] ?? '').trim();
    const problems = checkRegistration(v);
    if (v.planId !== planId) throw new HttpsError('aborted', 'The plan was changed while registering. Try again.');
    if (problems.length) throw new HttpsError('invalid-argument', 'Fix these first: ' + problems.slice(0, 6).join('; ') + (problems.length > 6 ? '; and ' + (problems.length - 6) + ' more' : '') + '.');
    const quote = buildQuote(plan.data(), planId, v);
    const subId = v.preferredSubdomain;
    const [school, hold, subHold] = await Promise.all([tx.get(db.doc('schools/' + schoolId)), tx.get(db.doc('schoolReservations/' + schoolId)), subId ? tx.get(db.doc('subdomainReservations/' + subId)) : Promise.resolve(null)]);
    if (school.exists) throw new HttpsError('already-exists', 'A school with this ID already exists.');
    if (subId && !(subHold.exists && subHold.data().draftId === draftId && subHold.data().status === 'reserved')) throw new HttpsError('failed-precondition', 'The subdomain is no longer held for this draft. Check it again.');
    if (!hold.exists || hold.data().draftId !== draftId || hold.data().status !== 'reserved') throw new HttpsError('failed-precondition', 'The school ID is no longer held for this draft. Reserve it again.');
    const now = Timestamp.now();
    const address = [v.street, v.block, v.town, v.district, v.state, v.pin, v.country].filter(Boolean).join(', ').slice(0, 500);
    tx.set(db.doc('schools/' + schoolId), { name: v.name, contactEmail: v.schoolEmail, phone: v.schoolPhone, address, createdBy: uid, schemaVersion: 2, registeredVia: 'onboarding' });
    // The full record. Money is kept in minor units (paise) and the session dates are worked out here, so nothing is trusted from the browser twice.
    const academic = buildAcademicPlan(v);
    tx.set(db.doc('schools/' + schoolId + '/registration/main'), {
      ...v, schemaVersion: 2, draftId, registeredBy: uid, registeredAt: now, academicProvisioned: false,
      sessionStartDate: academic.year.data.startDate, sessionEndDate: academic.year.data.endDate,
      feesMinor: { admission: moneyToMinor(v.admissionFee), annual: moneyToMinor(v.annualFee), exam: moneyToMinor(v.examFee) },
      // Nothing here is live. The subdomain is only held, a custom domain stays pending until DNS and HTTPS are checked, and the website content is not published.
      domainState: { subdomain: v.preferredSubdomain || '', subdomainStatus: v.preferredSubdomain ? 'reserved' : 'none', customDomain: v.customDomain || '', customDomainStatus: v.customDomain ? (draft.data().domainStatus === 'verified' ? 'verified' : 'pending') : 'none', ssl: 'not-checked', live: false },
      websitePublished: false,
      // Commercial snapshot: the plan version and every figure used, worked out here. Consent starts pending: only the school's owner can accept it, never the admin.
      planSnapshot: { ...quote, quotedAt: now },
      consent: { status: 'pending', requiredTermsVersion: LEGAL_VERSIONS.terms, requiredPrivacyVersion: LEGAL_VERSIONS.privacy },
      activationStatus: 'Pending activation', ownerLoginEmail: v.ownerEmail, ownerInviteId: inviteId,
    });
    if (subId) tx.update(db.doc('subdomainReservations/' + subId), { status: 'used', usedAt: now, schoolId });
    // A trial is a billing state, not a plan. The record keeps the existing 'trial' plan id (the dashboards rely on it) and remembers the chosen plan as intendedPlan.
    const billing = quote.trial
      ? { plan: 'trial', status: 'trial', trialEnds: Timestamp.fromMillis(Date.now() + quote.trialDays * 86400000), studentLimit: 50, staffLimit: 10, intendedPlan: planId, billingCycle: quote.cycle }
      : { plan: planId, status: 'active', startedOn: now.toDate().toISOString().slice(0, 10), studentLimit: quote.studentLimit, staffLimit: quote.staffLimit, storageMb: quote.storageMb, monthlyPrice: quote.monthlyEquivalentMinor / 100, billingCycle: quote.cycle, discountPercent: quote.discountPercent };
    tx.set(db.doc('schools/' + schoolId + '/billing/main'), billing);
    // The invitation expires. A scheduled job marks it expired, and an expired invitation can no longer be accepted (the rules need status "pending").
    tx.set(db.doc('invites/' + inviteId), { schoolId, email: v.ownerEmail, role: 'owner', status: 'pending', createdBy: uid, createdAt: now, expiresAt: Timestamp.fromMillis(Date.now() + INVITE_DAYS * 86400000) });
    tx.set(db.doc('platformAudit/' + auditId), { actor: uid, actorEmail: email, action: 'register-school', schoolId, reason,
      detail: JSON.stringify({ name: v.name, owner: v.ownerEmail, plan: planId, state: billing.status, cycle: quote.cycle, discountPercent: quote.discountPercent, recurringMinor: quote.recurringMinor, planVersion: quote.planVersion, draftId, via: 'onboarding' }).slice(0, 1500), correlationId: draftId, at: now });
    tx.update(db.doc('schoolReservations/' + schoolId), { status: 'used', usedAt: now });
    tx.update(draftRef, { status: 'registered', registeredAt: now, registeredBy: uid });
    return { schoolId, alreadyRegistered: false, ownerEmail: v.ownerEmail, v };
  });
  // The academic structure is built after the school exists, in chunks. If it fails the school is still registered and a repeat of the call finishes it.
  let provisioned = false; let counts = null;
  if (made.alreadyRegistered) return { schoolId: made.schoolId, alreadyRegistered: true, ...(await finishAcademic(made.schoolId)) };
  // Each step is recorded in provisioningJobs/{draftId}. A failed step leaves the school in place and can be retried safely (retryProvisioning).
  const steps = { school: 'done', files: 'pending', academic: 'pending', welcomeEmail: 'not-requested' };
  await recordJob(draftId, { schoolId: made.schoolId, state: 'provisioning', steps, attempts: 1, startedAt: Timestamp.now() });
  try { await moveDraftFiles(draftId, made.schoolId); steps.files = 'done'; } catch (error) { steps.files = 'failed'; logger.error('moveDraftFiles failed', made.schoolId, error); }
  try { counts = await provisionAcademic(made.schoolId, made.v); provisioned = true; steps.academic = 'done'; } catch (error) { steps.academic = 'failed'; logger.error('provisionAcademic failed', made.schoolId, error); }
  let welcome = { status: 'not-requested' };
  if (String(made.v.invitationMethod || '').startsWith('Email')) { welcome = await queueWelcome(made.schoolId, { draftId }); steps.welcomeEmail = welcome.status; }
  await recordJob(draftId, { state: Object.values(steps).includes('failed') ? 'needs-retry' : 'provisioned', steps });
  return { schoolId: made.schoolId, alreadyRegistered: false, ownerEmail: made.ownerEmail, provisioned, counts, welcomeEmail: welcome.status, job: Object.values(steps).includes('failed') ? 'needs-retry' : 'provisioned' };
});

// ---- Speed gateway (Batch 121) ----
// Every tuition and coaching screen used to call its own function, and each one went to sleep when unused, so the first click on each took
// 3 to 5 seconds. This one function stays awake (minInstances: 1) and passes the call on to the same handler, in the same process, with the same
// sign-in and the same checks. Only tuition, coaching and registration functions can be reached; school and admin functions never can.
const GATEWAY_NAME = /^(tuition[A-Z]|coaching[A-Z]|institution(?!Api)[A-Z]|resolveMyInstitutions$|acceptTeacherInvite$|registerInstitution$|sendInstitutionVerification$|verifyInstitutionOtp$)/;
exports.institutionApi = onCall({ memory: '512MiB', timeoutSeconds: 60, minInstances: 1, concurrency: 40 }, async (request) => {
  const d = request.data || {};
  const name = typeof d.fn === 'string' ? d.fn : '';
  const target = GATEWAY_NAME.test(name) ? exports[name] : null;
  if (!target || typeof target.run !== 'function' || !target.__endpoint || !target.__endpoint.callableTrigger) throw new HttpsError('unimplemented', 'Unknown action.');
  return target.run({ ...request, data: d.args && typeof d.args === 'object' ? d.args : {} });
});

// ===================================================================================================================================
// Mark 1, batch B9 (SA-161 to SA-168, SA-159, SA-153, SA-030, SA-027): the Global Explorer. It has four parts: an overview built from nightly totals (so a
// page view costs one read, not a scan of every school), an exact-value search across all accounts (masked rows only), a single-record reveal that needs a
// reason, a recent second factor and, for a school, a sensitive access pass, and a drill-down for one account. Nothing here can export records in bulk.
// ===================================================================================================================================
// --- global rules begin (pure code first; the callables follow it) ---
const GX_MAX = 600; const GX_PAGE = 25; const GX_FOUND = 25; const GX_REVEALS_PER_HOUR = 20; const GX_MIN_GAP_MS = 300000; const GX_GROUPS_MAX = 100; const GX_GROUP_MEMBERS = 50;
const GX_KIND_LIST = ['students', 'guardians', 'teachers', 'staff', 'attendance', 'academic', 'finance', 'documents'];
const GX_SORTS = ['name', 'plan', 'status', 'createdMs', ...GX_KIND_LIST];
const GX_BY = { students: ['id', 'phone', 'email'], guardians: ['phone', 'email', 'id'], teachers: ['id', 'email'], staff: ['id', 'email'], attendance: ['studentId'], academic: ['studentId'], finance: ['studentId', 'receipt'], documents: ['file'] };
const GX_ID = /^[A-Za-z0-9_.:-]{1,60}$/; const GX_GROUP_ID = /^G-[A-Za-z0-9]{6,20}$/;
function gxYears(nowMs) { const d = actDay(nowMs); const y = Number(d.slice(0, 4)); const start = Number(d.slice(5, 7)) >= 4 ? y : y - 1; return [0, 1, 2].map((i) => { const s = start - i; return { label: s + '-' + String(s + 1).slice(2), from: s + '-04-01', to: (s + 1) + '-03-31' }; }); }
function gxTerm(by, raw) {
  const v = typeof raw === 'string' ? raw.trim() : '';
  if (by === 'phone') { const dg = v.replace(/\D/g, ''); if (dg.length < 7 || dg.length > 15) return { ok: false, error: 'Type the full phone number (7 to 15 digits).' }; const ten = dg.slice(-10); return { ok: true, values: [...new Set([v.slice(0, 20), dg, ten, '+91' + ten, '91' + ten])].slice(0, 10) }; }
  if (by === 'email') { const e = v.toLowerCase(); if (!/^[^\s@]{1,64}@[^\s@]{1,120}\.[^\s@]{2,20}$/.test(e)) return { ok: false, error: 'Type the full email address.' }; return { ok: true, values: [...new Set([e, v])] }; }
  if (by === 'file') { if (v.length < 3 || v.length > 120) return { ok: false, error: 'Type the full file name.' }; return { ok: true, values: [v] }; }
  if (!GX_ID.test(v)) return { ok: false, error: 'Type the exact ID (letters, numbers, dash, dot or underscore, up to 60 characters).' };
  return { ok: true, values: [v] };
}
const gxShown = (by, v) => (by === 'phone' ? maskPhone(v) : by === 'email' ? exMaskEmail(v) : maskId(v));
function gxOps(family, kind, by, values) {
  const src = explorerSource(family, kind); if (!src || !Array.isArray(values) || !values.length || !(GX_BY[kind] || []).includes(by)) return []; const school = family === 'school';
  if (kind === 'students' || kind === 'guardians') { if (by === 'id') return [{ t: 'doc', col: 'students' }]; if (by === 'phone') return [{ t: 'q', col: 'students', field: 'guardianPhone' }, { t: 'q', col: 'students', field: 'guardianMobile' }]; return by === 'email' ? [{ t: 'q', col: 'students', field: 'guardianEmail' }] : []; }
  if (kind === 'teachers') { if (by === 'id') return [{ t: 'doc', col: src.col, role: school ? 'teacher' : '' }]; return by === 'email' && !school ? [{ t: 'q', col: 'teachers', field: 'email' }] : []; }
  if (kind === 'staff') { if (by === 'id') return [{ t: 'doc', col: 'staff' }]; return by === 'email' ? [{ t: 'q', col: 'staff', field: 'email' }] : []; }
  if (kind === 'attendance' || kind === 'academic') return by === 'studentId' ? [{ t: 'q', col: src.col, field: 'studentId' }] : [];
  if (kind === 'finance') return by === 'studentId' ? [{ t: 'q', col: src.col, field: 'studentId' }] : by === 'receipt' ? [{ t: 'q', col: src.col, field: 'receiptNo' }] : [];
  return by === 'file' ? [{ t: 'q', col: src.col, field: 'name' }] : [];
}
// What a reveal may show: a fixed list of fields per kind. Passwords, tokens, fingerprint data, file links and storage paths are never on any list.
function gxFull(kind, family, id, d) {
  const school = family === 'school';
  switch (kind) {
    case 'students': return { id, name: exS(d.name, 80), class: exS(d.className, 40), status: exS(d.status, 20), guardian: exS(d.guardianName, 80), guardianPhone: exS(d.guardianPhone || d.guardianMobile, 20), guardianEmail: exS(d.guardianEmail, 100) };
    case 'guardians': return { studentId: id, guardian: exS(d.guardianName, 80), phone: exS(d.guardianPhone || d.guardianMobile, 20), email: exS(d.guardianEmail, 100), mother: exS(d.motherName, 80) };
    case 'teachers': return school ? { id, role: 'teacher', active: d.active === true } : { id, name: exS(d.name, 80), email: exS(d.email, 100), phone: exS(d.phone || d.mobile, 20), status: exS(d.status, 20) };
    case 'staff': return { id, name: exS(d.name, 80), position: exS(d.position, 80), email: exS(d.email, 100), phone: exS(d.phone || d.mobile, 20) };
    case 'attendance': return { id, date: exS(d.date, 10), group: exS(d.classId || d.batchId, 40), status: exS(d.status, 20), studentId: exS(d.studentId, 60) };
    case 'academic': return { id, exam: exS(d.examId || d.exam, 100), group: exS(d.classId || d.className || d.batchId, 40), subject: exS(d.subjectId || d.subject, 40), studentId: exS(d.studentId || d.roll, 60), score: exN(d.score !== undefined ? d.score : d.marks), max: exN(d.maxMarks || d.maximum) };
    case 'finance': return { id, receipt: exS(d.receiptNo, 24), date: exS(d.date || d.paidOn, 10), amountRupees: school ? exN(d.amount) : exN(d.amountPaise) / 100, method: exS(d.method, 12), voided: d.voided === true || d.status === 'voided', studentId: exS(d.studentId, 60) };
    case 'documents': return { id, file: exS(d.name, 120), kind: exS(d.kind, 20), sizeKb: exN(d.sizeKb), date: exS(d.date, 10) };
    default: return null;
  }
}
function gxList(rows, o, groupMap) {
  const q = String(o.q || '').trim().toLowerCase().slice(0, 40); const gm = groupMap || {};
  const list = (Array.isArray(rows) ? rows : []).filter((r) => r && (!o.family || r.f === o.family) && (!o.status || r.status === o.status) && (!o.plan || r.plan === o.plan) && (!o.groupId || (gm[o.groupId] || []).includes(r.f + '_' + r.id)) && (!q || [r.name, r.id, r.plan].some((v) => String(v || '').toLowerCase().includes(q))));
  const key = GX_SORTS.includes(o.sort) ? o.sort : 'name'; const dir = o.dir === 'desc' ? -1 : 1; const val = (r) => (['name', 'plan', 'status'].includes(key) ? String(r[key] || '').toLowerCase() : key === 'createdMs' ? Number(r.createdMs) || 0 : Number((r.c || {})[key]) || 0);
  list.sort((a, b) => { const x = val(a); const y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * dir || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
  const pages = Math.max(1, Math.ceil(list.length / GX_PAGE)); const page = Math.min(Math.max(0, Math.floor(Number(o.page)) || 0), pages - 1);
  return { total: list.length, pages, page, items: list.slice(page * GX_PAGE, (page + 1) * GX_PAGE) };
}
function gxSummary(rows, groups) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean); const totals = Object.fromEntries(GX_KIND_LIST.map((k) => [k, 0])); let rupees = 0; let kb = 0; const fam = {}; const sta = {}; const pla = {}; const yr = {};
  const bump = (m, k, r) => { const e = (m[k] = m[k] || { name: k, accounts: 0, students: 0, teachers: 0 }); e.accounts += 1; e.students += Number((r.c || {}).students) || 0; e.teachers += Number((r.c || {}).teachers) || 0; };
  for (const r of list) { for (const k of GX_KIND_LIST) totals[k] += Number((r.c || {})[k]) || 0; rupees += Number((r.m || {}).rupees) || 0; kb += Number((r.m || {}).kb) || 0; bump(fam, r.f, r); bump(sta, r.status || 'unknown', r); bump(pla, r.plan || 'none', r);
    for (const [label, y] of Object.entries(r.y || {})) { const e = (yr[label] = yr[label] || { label, attendance: 0, payments: 0, amountRupees: 0 }); e.attendance += Number(y.a) || 0; e.payments += Number(y.p) || 0; e.amountRupees += Number(y.r) || 0; } }
  const rank = (m) => Object.values(m).sort((a, b) => b.accounts - a.accounts || String(a.name).localeCompare(String(b.name)));
  const byGroup = (Array.isArray(groups) ? groups : []).map((g) => { const keys = new Set(g.keys || []); const mine = list.filter((r) => keys.has(r.f + '_' + r.id)); return { id: g.id, name: g.name, accounts: mine.length, students: mine.reduce((t, r) => t + (Number((r.c || {}).students) || 0), 0), teachers: mine.reduce((t, r) => t + (Number((r.c || {}).teachers) || 0), 0), attendance: mine.reduce((t, r) => t + (Number((r.c || {}).attendance) || 0), 0), finance: mine.reduce((t, r) => t + (Number((r.c || {}).finance) || 0), 0), amountRupees: mine.reduce((t, r) => t + (Number((r.m || {}).rupees) || 0), 0) }; }).sort((a, b) => b.accounts - a.accounts || a.name.localeCompare(b.name));
  return { accounts: list.length, totals, amountRupees: Math.round(rupees * 100) / 100, storageKb: Math.round(kb), byFamily: rank(fam), byStatus: rank(sta), byPlan: rank(pla), byYear: Object.values(yr).sort((a, b) => b.label.localeCompare(a.label)), byGroup };
}
const GX_ACTIONS = { 'activate-school': 'Activated', 'set-verification-status': 'Verification changed', 'school-plan-change': 'Plan changed', 'institution-features-changed': 'Features changed', 'institution-status-changed': 'Status changed', 'institution-limits-changed': 'Limits changed', 'open-school-access': 'Support access pass opened', 'send-password-reset': 'Password reset sent' };
function gxTimeline(row, audits) {
  const ev = []; if (row && Number(row.createdMs) > 0) ev.push({ atMs: Number(row.createdMs), label: 'Registered', who: '', reason: '' });
  for (const a of Array.isArray(audits) ? audits : []) { if (!a || !(Number(a.at) > 0)) continue; const act = String(a.action || ''); ev.push({ atMs: Number(a.at), label: GX_ACTIONS[act] || act.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()), who: String(a.actor || ''), reason: String(a.reason || ''), detail: String(a.detail || '') }); }
  return ev.sort((x, y) => y.atMs - x.atMs).slice(0, 100);
}
function gxOwnerRows(rows, o) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean); const keyOf = (r) => (r.u ? 'u:' + r.u : r.e ? 'e:' + String(r.e).toLowerCase() : ''); const by = new Map();
  for (const r of list) { const k = keyOf(r); if (!k) continue; by.set(k, [...(by.get(k) || []), r]); }
  const q = String((o && o.q) || '').trim().toLowerCase().slice(0, 60);
  const mine = list.filter((r) => !q || [r.e, r.n, r.id].some((v) => String(v || '').toLowerCase().includes(q))).sort((a, b) => String(a.e || a.n).toLowerCase().localeCompare(String(b.e || b.n).toLowerCase()) || String(a.id).localeCompare(String(b.id)));
  const pages = Math.max(1, Math.ceil(mine.length / GX_PAGE)); const page = Math.min(Math.max(0, Math.floor(Number(o && o.page)) || 0), pages - 1);
  return { total: mine.length, pages, page, items: mine.slice(page * GX_PAGE, (page + 1) * GX_PAGE).map((r) => ({ kind: r.k, email: r.e || '', active: r.a === true, family: r.f, id: r.id, name: r.n || '', lastSignInMs: Number(r.ls) || 0, others: (by.get(keyOf(r)) || []).filter((x) => !(x.f === r.f && x.id === r.id)).slice(0, 6).map((x) => ({ family: x.f, id: x.id, name: x.n || '' })) })) };
}
// --- global rules end ---

const gxBase = (family, id) => (family === 'school' ? 'schools/' : 'institutions/') + id;
const gxAudit = (tx, uid, email, action, family, id, reason, detail) => { const aid = newEventId('A'); tx.set(db.doc('platformAudit/' + aid), { actor: uid, actorEmail: email, action, schoolId: family === 'school' ? id : '', tenantId: family === 'school' ? '' : id, reason, detail: JSON.stringify(detail).slice(0, 1500), at: Timestamp.now() }); return aid; };
async function gxTable() { const s = await db.doc('platformGlobalStats/_table').get(); return s.exists ? s.data() : null; }
async function gxAgg(path, where, spec) { let q = db.collection(path); for (const w of where || []) q = q.where(w[0], w[1], w[2]); return (await q.aggregate(spec).get()).data(); }
async function gxAccountRow(family, id, head, nowMs) {
  const school = family === 'school'; const base = gxBase(family, id); const src = EXPLORER_SOURCES[school ? 'school' : 'institution']; let errors = 0;
  const safe = async (p, fallback) => { try { return await p; } catch (error) { errors += 1; return fallback; } };
  const cnt = (col, where) => safe(gxAgg(base + '/' + col, where, { n: AggregateField.count() }).then((r) => Number(r.n) || 0), 0);
  const paySrc = src.finance; const amountField = school ? 'amount' : 'amountPaise'; const dateField = school ? 'date' : 'paidOn'; const voidedWhere = school ? ['voided', '==', true] : ['status', '==', 'voided'];
  const sum = (where) => safe(gxAgg(base + '/' + paySrc.col, where, { n: AggregateField.count(), t: AggregateField.sum(amountField) }).then((r) => ({ n: Number(r.n) || 0, t: (Number(r.t) || 0) / (school ? 1 : 100) })), { n: 0, t: 0 });
  const years = gxYears(nowMs);
  const [students, teachers, staff, attendance, academic, docs, all, voided, ...yr] = await Promise.all([cnt(src.students.col), cnt(src.teachers.col, src.teachers.where ? [[src.teachers.where[0], '==', src.teachers.where[1]]] : []), src.staff ? cnt(src.staff.col) : 0, cnt(src.attendance.col), cnt(src.academic.col),
    src.documents ? safe(gxAgg(base + '/' + src.documents.col, [], { n: AggregateField.count(), t: AggregateField.sum('sizeKb') }).then((r) => ({ n: Number(r.n) || 0, t: Number(r.t) || 0 })), { n: 0, t: 0 }) : { n: 0, t: 0 }, sum([]), sum([voidedWhere]),
    ...years.flatMap((y) => [cnt(src.attendance.col, [['date', '>=', y.from], ['date', '<=', y.to]]), sum([[dateField, '>=', y.from], [dateField, '<=', y.to]]), sum([[dateField, '>=', y.from], [dateField, '<=', y.to], voidedWhere])])]);
  const yrs = {}; years.forEach((y, i) => { const all3 = yr[i * 3 + 1]; const void3 = yr[i * 3 + 2]; yrs[y.label] = { a: yr[i * 3], p: all3.n - void3.n, r: Math.round((all3.t - void3.t) * 100) / 100 }; });
  return { f: family, id, name: String(head.name || '').slice(0, 80), plan: String(head.plan || '').slice(0, 40), status: String(head.status || '').slice(0, 20), createdMs: Number(head.createdMs) || 0,
    c: { students, guardians: students, teachers, staff, attendance, academic, finance: all.n, documents: docs.n }, m: { rupees: Math.round((all.t - voided.t) * 100) / 100, kb: Math.round(docs.t) }, y: yrs, e: errors };
}
async function gxRefresh() {
  const nowMs = Date.now(); const ms = (t) => (t && t.toMillis ? t.toMillis() : 0);
  const [sch, ins] = await Promise.all([db.collection('schools').limit(GX_MAX + 1).get(), db.collection('institutions').limit(GX_MAX + 1).get()]);
  const heads = []; const owners = [];
  const bills = await Promise.all(sch.docs.slice(0, GX_MAX).map((d) => db.doc('schools/' + d.id + '/billing/main').get().catch(() => null)));
  sch.docs.slice(0, GX_MAX).forEach((d, i) => { const x = d.data(); if (x.archived === true) return; const b = bills[i] && bills[i].exists ? bills[i].data() : {}; heads.push({ family: 'school', id: d.id, name: x.name, plan: b.plan, status: b.status || 'no plan', createdMs: ms(x.createdAt) }); });
  ins.docs.slice(0, GX_MAX).forEach((d) => { const x = d.data(); if (!['tuition', 'coaching'].includes(x.type)) return; heads.push({ family: x.type, id: d.id, name: x.name, plan: x.planId, status: x.status || 'active', createdMs: ms(x.createdAt) }); owners.push({ k: 'institution', f: x.type, id: d.id, n: String(x.name || '').slice(0, 80), u: String(x.ownerUid || ''), e: String(x.ownerEmail || '').slice(0, 100), a: x.status !== 'suspended' }); });
  const truncated = sch.size > GX_MAX || ins.size > GX_MAX; const live = heads.slice(0, GX_MAX); const rows = [];
  for (let i = 0; i < live.length; i += 10) rows.push(...await Promise.all(live.slice(i, i + 10).map((h) => gxAccountRow(h.family, h.id, h, nowMs))));
  // owners of schools, with the sign-in email and last sign-in kept by the sign-in system
  const schoolRows = rows.filter((r) => r.f === 'school'); const memberRows = [];
  for (let i = 0; i < schoolRows.length; i += 10) await Promise.all(schoolRows.slice(i, i + 10).map(async (r) => { try { (await db.collection('schools/' + r.id + '/members').where('role', '==', 'owner').get()).docs.forEach((m) => memberRows.push({ k: 'member', f: 'school', id: r.id, n: r.name, u: m.id, e: '', a: m.data().active === true })); } catch (error) { logger.error('owner read failed', r.id); } }));
  try { (await db.collection('invites').where('role', '==', 'owner').where('status', '==', 'pending').limit(1000).get()).docs.forEach((i) => { const x = i.data(); const s = rows.find((r) => r.f === 'school' && r.id === x.schoolId); if (s) memberRows.push({ k: 'invite', f: 'school', id: s.id, n: s.name, u: '', e: String(x.email || '').slice(0, 100), a: false }); }); } catch (error) { logger.error('invite read failed'); }
  const uids = [...new Set(memberRows.map((r) => r.u).filter(Boolean))];
  for (let i = 0; i < uids.length; i += 100) { try { const got = await getAuth().getUsers(uids.slice(i, i + 100).map((uid) => ({ uid }))); for (const u of got.users) memberRows.filter((r) => r.u === u.uid).forEach((r) => { r.e = String(u.email || '').slice(0, 100); r.ls = u.metadata && u.metadata.lastSignInTime ? Date.parse(u.metadata.lastSignInTime) || 0 : 0; }); } catch (error) { logger.error('owner emails failed'); } }
  await Promise.all([db.doc('platformGlobalStats/_table').set({ rows, updatedMs: nowMs, truncated, years: gxYears(nowMs).map((y) => y.label) }), db.doc('platformGlobalStats/_owners').set({ rows: [...memberRows, ...owners].slice(0, 1500), updatedMs: nowMs })]);
  try { const old = await db.collection('platformRevealRate').where('hour', '<', Math.floor(nowMs / 3600000) - 48).limit(400).get(); const b = db.batch(); old.docs.forEach((d) => b.delete(d.ref)); if (!old.empty) await b.commit(); } catch (error) { logger.error('rate prune failed'); }
  return { accounts: rows.length, truncated, errors: rows.reduce((t, r) => t + (r.e || 0), 0) };
}
exports.globalStatsScheduled = onSchedule({ schedule: '40 3 * * *', timeZone: 'Asia/Kolkata', memory: '1GiB', timeoutSeconds: 540 }, async () => { const r = await gxRefresh(); logger.info('global stats', r.accounts, r.errors); });
exports.adminGlobalRefresh = onCall({ memory: '1GiB', timeoutSeconds: 540 }, async (request) => {
  await requirePlatformAdmin(request); const t = await gxTable(); if (t && Date.now() - (Number(t.updatedMs) || 0) < GX_MIN_GAP_MS) throw new HttpsError('resource-exhausted', 'The totals were refreshed less than 5 minutes ago. Wait a little and try again.');
  return { ok: true, ...(await gxRefresh()) };
});
const gxGroups = async () => (await db.collection('platformGroups').limit(GX_GROUPS_MAX + 1).get()).docs.slice(0, GX_GROUPS_MAX).map((d) => ({ id: d.id, name: String(d.data().name || ''), note: String(d.data().note || ''), keys: Array.isArray(d.data().memberKeys) ? d.data().memberKeys : [], members: Array.isArray(d.data().members) ? d.data().members : [], updatedMs: Number(d.data().updatedMs) || 0 }));
exports.adminGlobalOverview = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const d = request.data || {}; const t = await gxTable(); if (!t) return { empty: true };
  const groups = await gxGroups(); const gm = Object.fromEntries(groups.map((g) => [g.id, g.keys])); const rows = Array.isArray(t.rows) ? t.rows : [];
  const o = { q: text(d.q, 40), family: ['school', 'tuition', 'coaching'].includes(d.family) ? d.family : '', status: text(d.status, 20), plan: text(d.plan, 40), groupId: GX_GROUP_ID.test(String(d.groupId || '')) ? d.groupId : '', sort: text(d.sort, 12), dir: d.dir === 'desc' ? 'desc' : 'asc', page: d.page };
  const summaryRows = o.groupId ? rows.filter((r) => (gm[o.groupId] || []).includes(r.f + '_' + r.id)) : rows;
  return { empty: false, updatedMs: Number(t.updatedMs) || 0, truncated: t.truncated === true, summary: gxSummary(summaryRows, groups.map((g) => ({ id: g.id, name: g.name, keys: g.keys }))), list: gxList(rows, o, gm), filters: { plans: [...new Set(rows.map((r) => r.plan).filter(Boolean))].sort(), statuses: [...new Set(rows.map((r) => r.status).filter(Boolean))].sort() }, groups: groups.map((g) => ({ id: g.id, name: g.name })), now: Date.now() };
});
exports.adminGlobalAccount = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const d = request.data || {}; const family = text(d.family, 10); const id = text(d.id, 60); const key = tenantKey(family, id); if (!key) throw new HttpsError('invalid-argument', 'Unknown account.');
  const snap = await tenantSnapshot(family, id); if (!snap) throw new HttpsError('not-found', 'Unknown account.'); const t = await gxTable(); const row = t && Array.isArray(t.rows) ? t.rows.find((r) => r.f === family && r.id === id) || null : null;
  let enabled = []; let disabled = [];
  if (family === 'school') {
    // The same rule the school itself uses: the feature catalogue, the school's plan and any per-school switch decide what is on.
    const [b, cat, ovs] = await Promise.all([db.doc('schools/' + id + '/billing/main').get(), db.collection('featureCatalogue').limit(500).get(), db.collection('schools/' + id + '/featureOverrides').limit(200).get()]);
    const plan = b.exists ? String(b.data().plan || '') : ''; const overrides = {}; ovs.docs.forEach((o) => { overrides[o.id] = o.data().mode; });
    const features = cat.docs.map((c) => { const x = c.data(); return { key: c.id, label: String(x.label || c.id).slice(0, 60), state: x.state, rollout: x.rollout, plans: Array.isArray(x.plans) ? x.plans : [], roles: Array.isArray(x.roles) ? x.roles : [] }; });
    const ent = entitlementsOf({ schoolId: id, plan, features, overrides }); const off = new Set(ent.off); const label = (k) => (features.find((f) => f.key === k) || {}).label || k;
    enabled = features.filter((f) => !off.has(f.key)).map((f) => f.label).sort(); disabled = features.filter((f) => off.has(f.key)).map((f) => label(f.key)).sort();
  }
  else { const i = await db.doc('institutions/' + id).get(); const f = i.exists && i.data().features && typeof i.data().features === 'object' ? i.data().features : {}; const names = Object.keys(f).sort(); enabled = names.filter((n) => f[n] === true); disabled = names.filter((n) => f[n] !== true); }
  const groups = (await gxGroups()).filter((g) => g.keys.includes(key)).map((g) => ({ id: g.id, name: g.name }));
  return { family, id, name: snap.name, plan: snap.plan, status: snap.status, ownerEmail: snap.ownerEmail, createdMs: snap.createdMs, limits: { students: snap.studentLimit, storageMb: Math.round(snap.storageLimitMb) }, counts: row ? row.c : null, money: row ? row.m : null, years: row ? row.y : null, statsMs: t ? Number(t.updatedMs) || 0 : 0, features: { enabled, disabled }, groups, links: { explorer: '#/explorer/' + family + '/' + encodeURIComponent(id), profile: '#/tenant/' + family + '/' + encodeURIComponent(id) } };
});
async function gxRun(family, id, ops, values) {
  const base = gxBase(family, id); const out = new Map();
  for (const op of ops) {
    if (op.t === 'doc') { const s = await db.doc(base + '/' + op.col + '/' + values[0]).get(); if (s.exists && (!op.role || s.data().role === op.role)) out.set(s.id, s.data()); }
    else { const snap = await db.collection(base + '/' + op.col).where(op.field, 'in', values.slice(0, 10)).limit(6).get(); snap.docs.forEach((x) => out.set(x.id, x.data())); }
  }
  return [...out.entries()].slice(0, 5).map(([rid, data]) => ({ id: rid, data }));
}
function gxSearchInput(d) {
  const kind = text(d.kind, 12); const by = text(d.by, 12); const reason = accessReason(d.reason);
  if (!GX_KIND_LIST.includes(kind) || !(GX_BY[kind] || []).includes(by)) throw new HttpsError('invalid-argument', 'Choose what to search and how to match it.');
  const term = gxTerm(by, d.value); if (!term.ok) throw new HttpsError('invalid-argument', term.error); return { kind, by, reason, term };
}
exports.adminGlobalSearch = onCall({ memory: '512MiB', timeoutSeconds: 300 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const { kind, by, reason, term } = gxSearchInput(request.data || {});
  const t = await gxTable(); if (!t || !Array.isArray(t.rows) || !t.rows.length) throw new HttpsError('failed-precondition', 'The account list has not been built yet. Open the overview and choose Refresh totals first.');
  await db.runTransaction(async (tx) => { gxAudit(tx, uid, email, 'global-search-' + kind, '', '', reason, { by, value: gxShown(by, term.values[0]), accounts: t.rows.length }); });
  const items = []; let errors = 0; const rows = t.rows;
  for (let i = 0; i < rows.length && items.length < GX_FOUND; i += 15) await Promise.all(rows.slice(i, i + 15).map(async (r) => { const ops = gxOps(r.f, kind, by, term.values); if (!ops.length) return; try { const hit = await gxRun(r.f, r.id, ops, term.values); if (hit.length && items.length < GX_FOUND) items.push({ family: r.f, id: r.id, name: r.name, plan: r.plan, status: r.status, rows: hit.map((x) => explorerRow(r.f, kind, x.id, x.data)) }); } catch (error) { errors += 1; } }));
  items.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return { kind, by, scanned: rows.length, found: items.length, errors, items, masked: true, updatedMs: Number(t.updatedMs) || 0, note: 'Only accounts in the last totals refresh are searched. Details are hidden; use Reveal for one account at a time.' };
});
exports.adminGlobalReveal = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const family = text(d.family, 10); const id = text(d.id, 60);
  if (!tenantKey(family, id)) throw new HttpsError('invalid-argument', 'Unknown account.'); const { kind, by, reason, term } = gxSearchInput(d);
  const ops = gxOps(family, kind, by, term.values); if (!ops.length) throw new HttpsError('invalid-argument', 'That match is not available for this type of account.');
  const head = await db.doc(gxBase(family, id)).get(); if (!head.exists || (family !== 'school' && head.data().type !== family)) throw new HttpsError('not-found', 'Unknown account.');
  if (family === 'school') { const g = await db.doc('platformGrants/' + uid + '_' + id + '_sensitive').get(); if (!grantValid([{ exists: g.exists, expiresAtMs: g.exists && g.data().expiresAt && g.data().expiresAt.toMillis ? g.data().expiresAt.toMillis() : 0 }], Date.now())) {
    try { await db.runTransaction(async (tx) => { gxAudit(tx, uid, email, 'denied-global-reveal-no-grant', family, id, reason, { kind }); }); } catch (error) { logger.error('Could not write the refusal to the audit log', error); }
    throw new HttpsError('failed-precondition', 'Revealing a school\'s records needs a sensitive access pass for that school. Open the school and request one first.'); } }
  const hour = Math.floor(Date.now() / 3600000); const rate = db.doc('platformRevealRate/' + uid + '_' + hour);
  await db.runTransaction(async (tx) => { const s = await tx.get(rate); const n = s.exists ? Number(s.data().n) || 0 : 0; if (n >= GX_REVEALS_PER_HOUR) throw new HttpsError('resource-exhausted', 'You have revealed ' + GX_REVEALS_PER_HOUR + ' records this hour. Try again in the next hour.'); tx.set(rate, { n: n + 1, hour, uid }); gxAudit(tx, uid, email, 'global-reveal-' + kind, family, id, reason, { by, value: gxShown(by, term.values[0]) }); });
  const hit = await gxRun(family, id, ops, term.values);
  return { family, id, kind, items: hit.map((x) => gxFull(kind, family, x.id, x.data)), masked: false };
});
const gxMembers = async (raw) => {
  const list = Array.isArray(raw) ? raw.slice(0, GX_GROUP_MEMBERS) : []; const seen = new Set(); const out = [];
  for (const m of list) { const family = text(m && m.family, 10); const id = text(m && m.id, 60); const key = tenantKey(family, id); if (!key) throw new HttpsError('invalid-argument', 'One of the accounts in the group is not valid.'); if (seen.has(key)) continue; seen.add(key); if (!(await tenantExists(family, id))) throw new HttpsError('not-found', 'One of the accounts in the group does not exist.'); out.push({ family, id }); }
  return out;
};
exports.adminGroupList = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const t = await gxTable(); const names = new Map((t && Array.isArray(t.rows) ? t.rows : []).map((r) => [r.f + '_' + r.id, r.name]));
  return { items: (await gxGroups()).map((g) => ({ id: g.id, name: g.name, note: g.note, updatedMs: g.updatedMs, members: g.members.map((m) => ({ family: m.family, id: m.id, name: names.get(m.family + '_' + m.id) || '' })) })).sort((a, b) => a.name.localeCompare(b.name)) };
});
exports.adminGroupSave = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request); const d = request.data || {}; const name = text(d.name, 60); const note = text(d.note, 200); const reason = accessReason(d.reason); const id = text(d.id, 30);
  if (name.length < 3) throw new HttpsError('invalid-argument', 'Give the group a name of at least 3 characters.'); if (id && !GX_GROUP_ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown group.');
  const members = await gxMembers(d.members); if (!members.length) throw new HttpsError('invalid-argument', 'Add at least one account to the group.');
  const gid = id || 'G-' + nodeCrypto.randomBytes(5).toString('hex').toUpperCase(); const ref = db.doc('platformGroups/' + gid); const nowMs = Date.now();
  await db.runTransaction(async (tx) => {
    const cur = await tx.get(ref); if (id && !cur.exists) throw new HttpsError('not-found', 'Unknown group.');
    if (!id) { const all = await db.collection('platformGroups').limit(GX_GROUPS_MAX + 1).get(); if (all.size >= GX_GROUPS_MAX) throw new HttpsError('failed-precondition', 'You can keep up to ' + GX_GROUPS_MAX + ' groups.'); }
    const aid = gxAudit(tx, uid, email, id ? 'group-updated' : 'group-created', '', '', reason, { group: gid, name, members: members.length });
    tx.set(ref, { name, note, members, memberKeys: members.map((m) => m.family + '_' + m.id), createdMs: cur.exists ? Number(cur.data().createdMs) || nowMs : nowMs, updatedMs: nowMs, auditId: aid });
  });
  return { ok: true, id: gid };
});
exports.adminGroupDelete = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request); const d = request.data || {}; const id = text(d.id, 30); const reason = accessReason(d.reason); if (!GX_GROUP_ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown group.');
  await db.runTransaction(async (tx) => { const ref = db.doc('platformGroups/' + id); const s = await tx.get(ref); if (!s.exists) throw new HttpsError('not-found', 'Unknown group.'); gxAudit(tx, uid, email, 'group-deleted', '', '', reason, { group: id, name: String(s.data().name || '') }); tx.delete(ref); });
  return { ok: true };
});
exports.adminLifecycleTimeline = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const d = request.data || {}; const family = text(d.family, 10); const id = text(d.id, 60); if (!tenantKey(family, id)) throw new HttpsError('invalid-argument', 'Unknown account.');
  const snap = await tenantSnapshot(family, id); if (!snap) throw new HttpsError('not-found', 'Unknown account.');
  const found = await db.collection('platformAudit').where(family === 'school' ? 'schoolId' : 'tenantId', '==', id).limit(200).get();
  const audits = found.docs.map((x) => { const e = x.data(); return { at: e.at && e.at.toMillis ? e.at.toMillis() : 0, action: String(e.action || ''), actor: redactPersonal(e.actorEmail || e.actor || ''), reason: redactPersonal(e.reason || ''), detail: redactPersonal(e.detail || '').slice(0, 300) }; });
  return { family, id, name: snap.name, events: gxTimeline({ createdMs: snap.createdMs }, audits), truncated: found.size >= 200 };
});
exports.adminOwnerDirectory = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request); const d = request.data || {}; const s = await db.doc('platformGlobalStats/_owners').get(); if (!s.exists) return { empty: true };
  return { empty: false, updatedMs: Number(s.data().updatedMs) || 0, ...gxOwnerRows(s.data().rows, { q: text(d.q, 60), page: d.page }) };
});
// Password reset for a school owner: the request is checked and written to the audit log BEFORE the browser sends the reset email, and the address used is the one the server holds.
exports.adminOwnerResetPrepare = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const schoolId = text(d.schoolId, 40); const ownerUid = text(d.ownerUid, 128); const reason = accessReason(d.reason);
  if (!NEW_SCHOOL_ID.test(schoolId) || !/^[A-Za-z0-9_-]{1,128}$/.test(ownerUid)) throw new HttpsError('invalid-argument', 'Unknown owner.');
  const m = await db.doc('schools/' + schoolId + '/members/' + ownerUid).get(); if (!m.exists || m.data().role !== 'owner') throw new HttpsError('not-found', 'That person is not an owner of this school.');
  if (m.data().active !== true) throw new HttpsError('failed-precondition', 'This owner is deactivated. Reactivate them before sending a reset.');
  let ownerEmail = ''; try { ownerEmail = String((await getAuth().getUser(ownerUid)).email || ''); } catch (error) { throw new HttpsError('not-found', 'This owner has no sign-in account.'); } if (!ownerEmail) throw new HttpsError('failed-precondition', 'This owner has no email address on their sign-in.');
  let auditId = ''; await db.runTransaction(async (tx) => { auditId = gxAudit(tx, uid, email, 'owner-reset-requested', 'school', schoolId, reason, { ownerUid, email: exMaskEmail(ownerEmail) }); });
  return { ok: true, email: ownerEmail, auditId };
});

// ----- Mark 2, batch M2-B9 (SA-049): a real PDF file for an invoice, made on the server -----
// The page is built here with plain PDF code (no extra package), using the standard Helvetica fonts. Only plain letters, numbers and
// common marks are written (the rupee sign becomes "Rs"), so the file is the same on every computer.
// =====================================================================================================================
// Mark 5, batch C1 (SA-291 to SA-300): the executive view. One page for the owner: a scorecard against targets he sets, this month against last month,
// the three kinds of account side by side, a simple projection, a growth simulator, a saved layout, a weekly or monthly saved report, a few plain-rule
// recommendations and keyword answers to simple questions. Everything is worked out from records that already exist; nothing here writes to a school.
// The recommendations and the question box are fixed rules and keyword matching, not an AI model, and the screen says so.
// =====================================================================================================================
// --- executive rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const EX_KPIS = [
  { id: 'mrr', label: 'Monthly recurring revenue (Rs)', better: 'higher', max: 1000000000 },
  { id: 'payingSchools', label: 'Paying schools', better: 'higher', max: 1000000 },
  { id: 'collectedThisMonth', label: 'Collected this month (Rs)', better: 'higher', max: 1000000000 },
  { id: 'trialRatePct', label: 'Trial conversion (%)', better: 'higher', max: 100 },
  { id: 'churnRatePct', label: 'Churn (%)', better: 'lower', max: 100 },
  { id: 'receivable', label: 'Money owed to you (Rs)', better: 'lower', max: 1000000000 },
];
const EX_WIDGETS = ['scorecard', 'periods', 'products', 'projections', 'recommendations'];
const EX_FREQ = ['off', 'weekly', 'monthly'];
const xvN = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const exPct = (now, before) => (xvN(before) > 0 ? Math.round(((xvN(now) - xvN(before)) / xvN(before)) * 1000) / 10 : null);
// Targets: a number per KPI, or empty for "no target". Anything else is refused so a typing mistake is never saved.
function exTargetsClean(input) {
  const out = {}; const src = input && typeof input === 'object' ? input : {};
  for (const k of EX_KPIS) {
    const raw = src[k.id]; if (raw === undefined || raw === null || String(raw).trim() === '') continue;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > k.max) return { ok: false, error: k.label + ' must be a number from 0 to ' + k.max + ', or left empty.' };
    out[k.id] = Math.round(n * 100) / 100;
  }
  return { ok: true, targets: out };
}
// Layout: which blocks to show, in this order, and how often a report is saved.
function exLayoutClean(input) {
  const src = input && typeof input === 'object' ? input : {}; const widgets = [];
  for (const w of Array.isArray(src.widgets) ? src.widgets : []) if (EX_WIDGETS.includes(w) && !widgets.includes(w)) widgets.push(w);
  if (!widgets.length) return { ok: false, error: 'Keep at least one block on the page.' };
  const frequency = src.frequency === undefined ? 'off' : src.frequency;
  if (!EX_FREQ.includes(frequency)) return { ok: false, error: 'Report frequency must be off, weekly or monthly.' };
  return { ok: true, layout: { widgets, frequency } };
}
// Each KPI against its target. Within 10% of the target in the wrong direction is "near".
function exScorecard(values, targets) {
  return EX_KPIS.map((k) => {
    const value = xvN(values && values[k.id]); const has = targets && targets[k.id] !== undefined; const target = has ? xvN(targets[k.id]) : null;
    let status = 'no-target'; let pctOfTarget = null;
    if (has) {
      pctOfTarget = target > 0 ? Math.round((value / target) * 100) : null;
      const ok = k.better === 'higher' ? value >= target : value <= target;
      const near = k.better === 'higher' ? value >= target * 0.9 : value <= target * 1.1;
      status = ok ? 'on-track' : near ? 'near' : 'behind';
    }
    return { id: k.id, label: k.label, better: k.better, value, target, status, pctOfTarget };
  });
}
// Six months of money collected, new paying schools and business expenses, with this month against last month and the last three months against the three before.
function exPeriods(months, expensesByMonth) {
  const rows = (months || []).map((m) => { const spent = xvN(expensesByMonth && expensesByMonth[m.month]); return { month: m.month, collected: xvN(m.collected), newSubscriptions: xvN(m.newSubscriptions), expenses: spent, net: xvN(m.collected) - spent }; });
  const n = rows.length; const cur = rows[n - 1] || null; const prev = rows[n - 2] || null;
  const sum = (a, f) => a.reduce((t, r) => t + r[f], 0);
  const recent = rows.slice(-3); const before = rows.slice(-6, -3);
  return {
    months: rows,
    thisMonth: cur, lastMonth: prev,
    changes: cur && prev ? { collectedPct: exPct(cur.collected, prev.collected), expensesPct: exPct(cur.expenses, prev.expenses), newSubscriptions: cur.newSubscriptions - prev.newSubscriptions } : null,
    threeMonths: before.length === 3 ? { recent: sum(recent, 'collected'), before: sum(before, 'collected'), changePct: exPct(sum(recent, 'collected'), sum(before, 'collected')) } : null,
  };
}
// A straight line through the months we have (needs at least three), carried forward. It is a trend, not a promise.
function exProject(series, ahead) {
  const ys = (series || []).map(xvN); const n = ys.length; const steps = Math.max(1, Math.min(12, Math.floor(xvN(ahead)) || 6));
  if (n < 3 || ys.every((y) => y === 0)) return { ok: false, note: 'Needs at least 3 months with some figures before a trend can be drawn.', points: [] };
  const xs = ys.map((_, i) => i); const mx = (n - 1) / 2; const my = ys.reduce((t, y) => t + y, 0) / n;
  let num = 0; let den = 0; for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  const slope = den ? num / den : 0; const base = my - slope * mx;
  const points = []; for (let i = 1; i <= steps; i++) points.push(Math.max(0, Math.round(base + slope * (n - 1 + i))));
  return { ok: true, slope: Math.round(slope), points, note: 'A straight-line trend through the last ' + n + ' months. It does not know about price changes, seasons or one-off payments.' };
}
// What if: new paying schools each month, a churn percentage and a price change. Month by month recurring revenue.
function exSimulate(input) {
  const d = input || {}; const num = (v) => (v === undefined || v === null || String(v).trim() === '' ? NaN : Number(v));
  const mrr = num(d.mrr); const schools = num(d.payingSchools); const add = num(d.newPerMonth); const churn = num(d.churnPct); const price = num(d.priceChangePct); const months = num(d.months);
  if (![mrr, schools, add, churn, price, months].every(Number.isFinite)) return { ok: false, error: 'Fill in every box with a number.' };
  if (mrr < 0 || mrr > 1e9 || schools < 0 || schools > 1e6 || !Number.isInteger(schools)) return { ok: false, error: 'Current revenue and paying schools must be whole, positive numbers.' };
  if (add < 0 || add > 1000) return { ok: false, error: 'New paying schools per month must be from 0 to 1000.' };
  if (churn < 0 || churn > 100) return { ok: false, error: 'Churn must be from 0 to 100 percent.' };
  if (price < -90 || price > 500) return { ok: false, error: 'Price change must be from -90 to 500 percent.' };
  if (!Number.isInteger(months) || months < 1 || months > 36) return { ok: false, error: 'Months must be a whole number from 1 to 36.' };
  const arps = (schools ? mrr / schools : 0) * (1 + price / 100); let s = schools; const out = [];
  for (let m = 1; m <= months; m++) { s = s * (1 - churn / 100) + add; out.push({ month: m, schools: Math.round(s * 10) / 10, mrr: Math.round(s * arps) }); }
  const last = out[out.length - 1];
  return { ok: true, points: out, endMrr: last.mrr, endSchools: last.schools, change: last.mrr - Math.round(mrr), note: 'Average price per school stays at ' + Math.round(arps) + ' Rs. It is a what-if, not a forecast.' };
}
// The three kinds of account side by side. Tuition and coaching accounts are not billed through the school invoices yet, so no money is shown for them.
function exProducts(rev) {
  const free = (rev && rev.freeAccounts) || { tuition: 0, coaching: 0 };
  return [
    { kind: 'School', accounts: xvN(rev && rev.payingSchools) + xvN(rev && rev.trial && rev.trial.inTrial), paying: xvN(rev && rev.payingSchools), trials: xvN(rev && rev.trial && rev.trial.inTrial), mrr: xvN(rev && rev.mrr) },
    { kind: 'Tuition teacher', accounts: xvN(free.tuition), paying: 0, trials: 0, mrr: null },
    { kind: 'Coaching centre', accounts: xvN(free.coaching), paying: 0, trials: 0, mrr: null },
  ];
}
// Plain rules. Each one says what was seen and what to look at; none of it is a model's guess.
function exRecommend(kpis, scorecard, rev) {
  const out = []; const k = kpis || {};
  if (xvN(k.receivable) > 0) out.push({ level: xvN(k.mrr) > 0 && xvN(k.receivable) >= xvN(k.mrr) * 0.5 ? 'act' : 'watch', text: 'Rs ' + Math.round(xvN(k.receivable)) + ' is owed to you. Send payment reminders from Reminders and delivery.' });
  if (xvN(k.churnRatePct) > 5) out.push({ level: 'act', text: 'Churn is ' + xvN(k.churnRatePct) + '%. Look at the schools that cancelled and ask why.' });
  const trials = xvN(rev && rev.trial && rev.trial.inTrial);
  if (trials > 0) out.push({ level: 'watch', text: trials + ' school(s) are on a trial. Follow up before the trial ends.' });
  for (const s of scorecard || []) if (s.status === 'behind') out.push({ level: 'watch', text: s.label + ' is ' + s.value + ' against a target of ' + s.target + '.' });
  if (!xvN(k.payingSchools) && (xvN(rev && rev.freeAccounts && rev.freeAccounts.tuition) + xvN(rev && rev.freeAccounts && rev.freeAccounts.coaching)) > 0) out.push({ level: 'watch', text: 'No school pays yet. Tuition and coaching accounts are free accounts.' });
  if (!out.length) out.push({ level: 'ok', text: 'Nothing needs attention right now.' });
  return out;
}
// Keyword answers to a few plain questions. It matches words; it does not understand sentences.
function exAnswer(question, d) {
  const q = String(question || '').toLowerCase().trim().slice(0, 200); const k = (d && d.kpis) || {};
  if (!q) return { ok: false, text: 'Type a short question, for example "what is my MRR" or "how much is overdue".' };
  const rs = (n) => 'Rs ' + Math.round(xvN(n));
  const rules = [
    [/(^|\W)arr(\W|$)|annual/, () => 'Annual recurring revenue is ' + rs(xvN(k.mrr) * 12) + ' (monthly recurring revenue times 12).'],
    [/mrr|monthly recurring|recurring revenue/, () => 'Monthly recurring revenue is ' + rs(k.mrr) + ' from ' + xvN(k.payingSchools) + ' paying school(s).'],
    [/churn|cancel/, () => 'Churn is ' + xvN(k.churnRatePct) + '%.'],
    [/trial|conversion|convert/, () => 'Trial conversion is ' + xvN(k.trialRatePct) + '%, with ' + xvN(d && d.trialsNow) + ' school(s) on a trial now.'],
    [/overdue|owe|receivable|unpaid|pending/, () => rs(k.receivable) + ' is owed to you.'],
    [/collect|income|paid this|revenue this|this month/, () => rs(k.collectedThisMonth) + ' was collected this month.'],
    [/expense|cost|spend|spent|profit/, () => 'Business expenses this month are ' + rs(d && d.expensesThisMonth) + '; collected minus expenses is ' + rs(xvN(k.collectedThisMonth) - xvN(d && d.expensesThisMonth)) + '.'],
    [/tuition/, () => xvN(d && d.tuition) + ' tuition account(s).'],
    [/coaching/, () => xvN(d && d.coaching) + ' coaching centre account(s).'],
    [/school|paying|customer/, () => xvN(k.payingSchools) + ' paying school(s) and ' + xvN(d && d.trialsNow) + ' on a trial.'],
  ];
  for (const [re, f] of rules) if (re.test(q)) return { ok: true, text: f() };
  return { ok: false, text: 'I can only answer about MRR, ARR, churn, trials, money owed, money collected, expenses, schools, tuition and coaching accounts.' };
}
// Weekly reports are saved on Monday, monthly ones on the 1st (India time).
function exReportDue(frequency, nowMs) {
  const ist = new Date(xvN(nowMs) + 330 * 60000);
  return (frequency === 'weekly' && ist.getUTCDay() === 1) || (frequency === 'monthly' && ist.getUTCDate() === 1);
}
// --- executive rules end ---

async function execBuild(nowMs) {
  const months6 = revMonths(nowMs, 6);
  const [data, expSnap, tgt, lay] = await Promise.all([
    loadRevenueSchools(),
    db.collection('platformExpenses').where('month', '>=', months6[0]).where('month', '<=', months6[5]).limit(5001).get(),
    db.doc('platformExec/targets').get(), db.doc('platformExec/layout').get(),
  ]);
  const rev = revAggregate({ schools: data.schools, institutions: data.institutions, nowMs });
  const expenses = {}; for (const d of expSnap.docs.slice(0, 5000)) { const x = d.data(); if (x.voided === true) continue; expenses[x.month] = (expenses[x.month] || 0) + xvN(x.amount); }
  const kpis = { mrr: rev.mrr, payingSchools: rev.payingSchools, collectedThisMonth: rev.collectedThisMonth, trialRatePct: rev.trial.ratePct, churnRatePct: rev.churn.ratePct, receivable: rev.receivable };
  const targets = tgt.exists ? tgt.data().targets || {} : {};
  const layout = lay.exists ? { widgets: Array.isArray(lay.data().widgets) ? lay.data().widgets : EX_WIDGETS.slice(), frequency: EX_FREQ.includes(lay.data().frequency) ? lay.data().frequency : 'off' } : { widgets: EX_WIDGETS.slice(), frequency: 'off' };
  const periods = exPeriods(rev.months, expenses); const scorecard = exScorecard(kpis, targets);
  return {
    kpis, targets, layout, scorecard, periods, products: exProducts(rev),
    projections: { revenue: exProject(periods.months.map((m) => m.collected), 6), expenses: exProject(periods.months.map((m) => m.expenses), 6) },
    recommendations: exRecommend(kpis, scorecard, rev),
    answerBase: { kpis, trialsNow: rev.trial.inTrial, expensesThisMonth: periods.thisMonth ? periods.thisMonth.expenses : 0, tuition: rev.freeAccounts.tuition, coaching: rev.freeAccounts.coaching },
    truncated: data.truncated || expSnap.size > 5000, incompleteSchools: data.incomplete, now: nowMs,
  };
}
const execSnapshot = (b, day, kind, by) => ({ day, kind, by, kpis: b.kpis, scorecard: b.scorecard.map((s) => ({ id: s.id, value: s.value, target: s.target, status: s.status })), thisMonth: b.periods.thisMonth, recommendations: b.recommendations.slice(0, 6), createdAt: Timestamp.now() });

exports.adminExecutive = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request);
  const b = await execBuild(Date.now());
  const rep = await db.collection('platformExecReports').orderBy('day', 'desc').limit(12).get();
  const { answerBase, ...out } = b;
  return { ...out, reports: rep.docs.map((d) => { const x = d.data(); return { id: d.id, day: x.day, kind: x.kind, by: x.by, kpis: x.kpis, scorecard: x.scorecard, thisMonth: x.thisMonth, recommendations: x.recommendations }; }) };
});

// Saves the targets or the layout, or saves a report right now. Only the owner reaches it, the entries are cleaned first, and each change is written to the audit log.
exports.adminExecutiveSet = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request); const d = request.data || {};
  if (d.kind === 'targets') {
    const c = exTargetsClean(d.targets); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
    await db.doc('platformExec/targets').set({ targets: c.targets, byUid: uid, byEmail: email, at: Timestamp.now() });
    await adminAudit(uid, email, 'executive-targets', '', 'Super Admin action: set executive targets', c.targets); return { ok: true, targets: c.targets };
  }
  if (d.kind === 'layout') {
    const c = exLayoutClean(d.layout); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
    await db.doc('platformExec/layout').set({ ...c.layout, byUid: uid, byEmail: email, at: Timestamp.now() });
    await adminAudit(uid, email, 'executive-layout', '', 'Super Admin action: set executive layout', c.layout); return { ok: true, layout: c.layout };
  }
  if (d.kind === 'reportNow') {
    const nowMs = Date.now(); const b = await execBuild(nowMs); const day = actDay(nowMs);
    const id = day + '-now-' + String(nowMs).slice(-5);
    await db.doc('platformExecReports/' + id).set(execSnapshot(b, day, 'manual', email));
    await adminAudit(uid, email, 'executive-report', '', 'Super Admin action: saved an executive report', { id }); return { ok: true, id };
  }
  throw new HttpsError('invalid-argument', 'Choose targets, layout or report.');
});

exports.adminExecutiveSimulate = onCall({ memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
  await requirePlatformAdmin(request);
  const r = exSimulate(request.data); if (!r.ok) throw new HttpsError('invalid-argument', r.error); return r;
});

exports.adminExecutiveAsk = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request);
  const q = String((request.data || {}).question || ''); if (!q.trim()) return exAnswer('', null);
  return exAnswer(q, (await execBuild(Date.now())).answerBase);
});

// Saves the weekly (Monday) or monthly (1st) executive report in the morning when the owner switched it on, and keeps the newest 24.
exports.execReportRun = onSchedule({ schedule: '10 6 * * *', timeZone: 'Asia/Kolkata', memory: '512MiB', timeoutSeconds: 300 }, async () => {
  const nowMs = Date.now(); const lay = await db.doc('platformExec/layout').get(); const freq = lay.exists ? lay.data().frequency : 'off';
  if (!exReportDue(freq, nowMs)) return;
  const day = actDay(nowMs); const ref = db.doc('platformExecReports/' + day + '-auto');
  if ((await ref.get()).exists) return;
  await ref.set(execSnapshot(await execBuild(nowMs), day, freq, 'automatic'));
  const old = await db.collection('platformExecReports').orderBy('day', 'desc').offset(24).limit(50).get();
  if (!old.empty) { const batch = db.batch(); old.docs.forEach((d) => batch.delete(d.ref)); await batch.commit(); }
  logger.info('executive report saved', day);
});

// --- growth rules begin (pure code: no database access, so the unit tests can run it on its own) ---
const gwN = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const GW_LIFE_DEFAULT = 24; const GW_CHANNELS = ['phone', 'whatsapp', 'email', 'visit', 'other']; const GW_TESTI = ['draft', 'approved', 'hidden'];
const gwMonthOfMs = (ms) => new Date(gwN(ms) + 330 * 60000).toISOString().slice(0, 7);
const gwDate = (t) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(t || '')); return !!m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === t; };
const gwClip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
// How many months the owner expects a paying school to stay. A plain assumption the owner sets, not something measured.
function gwSettingsClean(v) {
  const x = (v || {}).lifetimeMonths; const n = x === '' || x === null || x === undefined ? GW_LIFE_DEFAULT : Number(x);
  if (!Number.isInteger(n) || n < 1 || n > 120) return { ok: false, error: 'Expected lifetime is a whole number of months from 1 to 120.' };
  return { ok: true, settings: { lifetimeMonths: n } };
}
// spend and newPaying are maps of month -> number. Customer acquisition cost = what was spent on marketing and sales commissions divided by the paying accounts won.
function gwCac(months, spend, newPaying) {
  const rows = months.map((m) => { const s = gwN((spend || {})[m]); const n = gwN((newPaying || {})[m]); return { month: m, spend: s, newPaying: n, cac: n > 0 ? Math.round(s / n) : null }; });
  const spendTotal = rows.reduce((t, r) => t + r.spend, 0); const newTotal = rows.reduce((t, r) => t + r.newPaying, 0);
  return { rows, total: { spend: spendTotal, newPaying: newTotal, cac: newTotal > 0 ? Math.round(spendTotal / newTotal) : null } };
}
// Lifetime value two ways: what paying schools have really paid so far, and average revenue per school times the months the owner expects a school to stay.
function gwLtv({ arps, lifetimeMonths, totalRevenue, paying, churned, cac }) {
  const ever = gwN(paying) + gwN(churned); const observed = ever > 0 ? Math.round(gwN(totalRevenue) / ever) : null;
  const projected = gwN(arps) > 0 ? Math.round(gwN(arps) * gwN(lifetimeMonths)) : null;
  const ratio = projected !== null && cac ? Math.round(projected / cac * 10) / 10 : null; const payback = gwN(arps) > 0 && cac ? Math.ceil(cac / gwN(arps)) : null;
  const verdict = ratio === null ? 'Not enough data yet' : ratio >= 3 ? 'Healthy: 3 or more' : ratio >= 1 ? 'Thin: between 1 and 3' : 'Each new school costs more than it is expected to bring in';
  return { observed, projected, lifetimeMonths: gwN(lifetimeMonths), ratio, paybackMonths: payback, verdict };
}
const gwTitle = (s) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());
// schools: [{ state, district, month }], institutions: [{ type, locality, month }], months: last six YYYY-MM (oldest first). Counts new accounts by place.
function gwGeo(schools, institutions, months) {
  const idx = new Map(months.map((m, k) => [m, k])); const norm = (s) => gwClip(s, 60).toLowerCase().replace(/\s+/g, ' ');
  const group = (items, keyOf) => {
    const map = new Map();
    for (const it of items || []) { const key = keyOf(it); const g = map.get(key) || { key, byMonth: months.map(() => 0), total: 0 }; g.total++; if (idx.has(it.month)) g.byMonth[idx.get(it.month)]++; map.set(key, g); }
    return [...map.values()].map((g) => { const last3 = g.byMonth.slice(-3).reduce((a, b) => a + b, 0); const before3 = g.byMonth.slice(0, -3).reduce((a, b) => a + b, 0);
      return { name: g.key ? gwTitle(g.key) : 'Not given', total: g.total, last3, before3, changePct: before3 > 0 ? Math.round((last3 - before3) / before3 * 1000) / 10 : null, byMonth: g.byMonth }; })
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)).slice(0, 15);
  };
  const place = (types) => (institutions || []).filter((i) => i.type === types);
  return { states: group(schools, (s) => norm(s.state)), districts: group(schools, (s) => (norm(s.district) ? norm(s.district) + (norm(s.state) ? ', ' + norm(s.state) : '') : '')),
    tuition: group(place('tuition'), (i) => norm(i.locality)), coaching: group(place('coaching'), (i) => norm(i.locality)) };
}
// Net promoter score: percent who scored 9 or 10 minus percent who scored 0 to 6. Voided answers are left out.
function gwNps(list) {
  const rows = (list || []).filter((r) => r && r.voided !== true && Number.isInteger(r.score) && r.score >= 0 && r.score <= 10);
  const promoters = rows.filter((r) => r.score >= 9).length; const detractors = rows.filter((r) => r.score <= 6).length; const passives = rows.length - promoters - detractors;
  return { responses: rows.length, promoters, passives, detractors, nps: rows.length ? Math.round((promoters - detractors) / rows.length * 100) : null,
    note: rows.length === 0 ? 'No answers recorded yet.' : rows.length < 10 ? 'Fewer than 10 answers: treat this score as a rough guide only.' : '' };
}
function gwNpsCheck(v, today) {
  const x = v || {}; const from = gwClip(x.from, 80); const comment = gwClip(x.comment, 300); const score = typeof x.score === 'string' && x.score.trim() !== '' ? Number(x.score) : x.score; const date = String(x.date || '').trim();
  if (from.length < 2) return { ok: false, error: 'Say which school or person gave the answer.' };
  if (!Number.isInteger(score) || score < 0 || score > 10) return { ok: false, error: 'The score is a whole number from 0 to 10.' };
  if (!GW_CHANNELS.includes(x.channel)) return { ok: false, error: 'Choose how you asked: phone, whatsapp, email, visit or other.' };
  if (!gwDate(date)) return { ok: false, error: 'The date must be YYYY-MM-DD.' };
  if (date > today) return { ok: false, error: 'The date cannot be in the future.' };
  return { ok: true, clean: { from, score, channel: x.channel, date, comment } };
}
// A testimonial can only be approved once the person has agreed to it being used and you have written down how they agreed.
function gwTestimonialCheck(v) {
  const x = v || {}; const quote = gwClip(x.quote, 400); const person = gwClip(x.person, 60); const role = gwClip(x.role, 60); const org = gwClip(x.org, 80); const consentNote = gwClip(x.consentNote, 200);
  const consent = x.consent === true; const status = x.status === undefined || x.status === '' ? 'draft' : x.status;
  if (quote.length < 10) return { ok: false, error: 'The quote needs at least 10 characters.' };
  if (person.length < 2) return { ok: false, error: 'Add the name of the person who said it.' };
  if (org.length < 2) return { ok: false, error: 'Add the school or centre name.' };
  if (!GW_TESTI.includes(status)) return { ok: false, error: 'Choose draft, approved or hidden.' };
  if (status === 'approved' && !(consent && consentNote.length >= 5)) return { ok: false, error: 'To approve a testimonial, tick that the person agreed and write how (for example: WhatsApp message on 5 Dec).' };
  return { ok: true, clean: { quote, person, role, org, consent, consentNote, status } };
}
// --- growth rules end ---

async function gwBuild(nowMs) {
  const months6 = revMonths(nowMs, 6);
  const [data, expSnap, instSnap, setDoc, npsSnap, testiSnap, rewSnap] = await Promise.all([
    loadRevenueSchools(),
    db.collection('platformExpenses').where('month', '>=', months6[0]).where('month', '<=', months6[5]).limit(5001).get(),
    db.collection('institutions').select('type', 'planId', 'status', 'createdAt', 'profile.locality').limit(5001).get(),
    db.doc('platformGrowth/settings').get(),
    db.collection('platformNps').orderBy('createdMs', 'desc').limit(501).get(),
    db.collection('platformTestimonials').orderBy('createdMs', 'desc').limit(201).get(),
    db.collection('platformRewards').limit(2001).get(),
  ]);
  const rev = revAggregate({ schools: data.schools, institutions: data.institutions, nowMs });
  const spend = {}; for (const d of expSnap.docs.slice(0, 5000)) { const x = d.data(); if (x.voided === true || (x.category !== 'marketing' && x.category !== 'commission')) continue; spend[x.month] = (spend[x.month] || 0) + gwN(x.amount); }
  const insts = instSnap.docs.slice(0, 5000).map((d) => ({ type: d.get('type'), planId: String(d.get('planId') || ''), status: d.get('status') || 'active', month: gwMonthOfMs(d.get('createdAt') && d.get('createdAt').toMillis ? d.get('createdAt').toMillis() : 0), locality: String(d.get('profile.locality') || '') }));
  const newPaying = {}; for (const m of rev.months) newPaying[m.month] = m.newSubscriptions;
  for (const i of insts) if (mkPaidPlan(i.planId) && i.status === 'active' && months6.includes(i.month)) newPaying[i.month] = (newPaying[i.month] || 0) + 1;
  const withBilling = data.schools.filter((s) => s.billing); const reg = new Map();
  for (let i = 0; i < withBilling.length; i += 300) {
    const part = withBilling.slice(i, i + 300);
    const docs = part.length ? await db.getAll(...part.map((s) => db.doc('schools/' + s.id + '/registration/main')), { fieldMask: ['state', 'district'] }) : [];
    part.forEach((s, k) => { if (docs[k].exists) reg.set(s.id, { state: String(docs[k].get('state') || ''), district: String(docs[k].get('district') || '') }); });
  }
  const geoSchools = withBilling.map((s) => ({ state: (reg.get(s.id) || {}).state || '', district: (reg.get(s.id) || {}).district || '', month: String(s.billing.startedOn || '').slice(0, 7) }));
  const settings = setDoc.exists ? gwSettingsClean(setDoc.data()).settings || { lifetimeMonths: GW_LIFE_DEFAULT } : { lifetimeMonths: GW_LIFE_DEFAULT };
  const cac = gwCac(months6, spend, newPaying);
  const nps = npsSnap.docs.slice(0, 500).map((d) => ({ id: d.id, ...d.data() }));
  const rewards = rewSnap.docs.slice(0, 2000).map((d) => d.data()).filter((r) => r.status === 'approved' || r.status === 'paid').reduce((t, r) => t + gwN(r.amountRupees), 0);
  return {
    settings, cac, ltv: gwLtv({ arps: rev.arps, lifetimeMonths: settings.lifetimeMonths, totalRevenue: rev.totalRevenue, paying: rev.payingSchools, churned: rev.churn.churned, cac: cac.total.cac }),
    arps: rev.arps, geo: gwGeo(geoSchools, insts, months6), months: months6, partnerRewardsRupees: rewards,
    nps: { ...gwNps(nps), items: nps.slice(0, 50) }, testimonials: testiSnap.docs.slice(0, 200).map((d) => ({ id: d.id, ...d.data() })), today: rev.today,
    truncated: data.truncated || expSnap.size > 5000 || instSnap.size > 5000 || npsSnap.size > 500 || testiSnap.size > 200, incompleteSchools: data.incomplete, now: nowMs,
  };
}

exports.adminGrowth = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request);
  return gwBuild(Date.now());
});

exports.adminGrowthSet = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request); const d = request.data || {}; const nowMs = Date.now(); const today = actDay(nowMs);
  if (d.kind === 'settings') {
    const c = gwSettingsClean(d); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
    await db.doc('platformGrowth/settings').set({ ...c.settings, byUid: uid, byEmail: email, at: Timestamp.now() });
    await adminAudit(uid, email, 'growth-settings', '', 'Super Admin action: set expected school lifetime', c.settings); return { ok: true };
  }
  if (d.kind === 'npsAdd') {
    const c = gwNpsCheck(d.item, today); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
    if ((await db.collection('platformNps').select().limit(2000).get()).size >= 2000) throw new HttpsError('resource-exhausted', 'You can keep up to 2000 answers.');
    const id = newEventId('N'); await db.doc('platformNps/' + id).set({ ...c.clean, voided: false, createdMs: nowMs, byUid: uid, byEmail: email });
    await adminAudit(uid, email, 'growth-nps-added', '', 'Super Admin action: recorded a satisfaction score', { id, score: c.clean.score }); return { ok: true, id };
  }
  if (d.kind === 'npsVoid') {
    const id = mkId(d.id, 'N'); if (!id) throw new HttpsError('invalid-argument', 'Unknown answer.');
    const ref = db.doc('platformNps/' + id); const s = await ref.get(); if (!s.exists) throw new HttpsError('not-found', 'That answer no longer exists.');
    await ref.update({ voided: true, voidedMs: nowMs }); await adminAudit(uid, email, 'growth-nps-voided', '', 'Super Admin action: voided a satisfaction score', { id }); return { ok: true };
  }
  if (d.kind === 'testimonialSave') {
    const c = gwTestimonialCheck(d.item); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
    const id = d.id ? mkId(d.id, 'T') : newEventId('T'); if (!id) throw new HttpsError('invalid-argument', 'Unknown testimonial.');
    const ref = db.doc('platformTestimonials/' + id); const s = await ref.get(); if (d.id && !s.exists) throw new HttpsError('not-found', 'That testimonial no longer exists.');
    if (!d.id && (await db.collection('platformTestimonials').select().limit(200).get()).size >= 200) throw new HttpsError('resource-exhausted', 'You can keep up to 200 testimonials.');
    await ref.set({ ...c.clean, createdMs: s.exists ? gwN(s.data().createdMs) : nowMs, updatedMs: nowMs, byUid: uid, byEmail: email });
    await adminAudit(uid, email, 'growth-testimonial-saved', '', 'Super Admin action: saved a testimonial', { id, status: c.clean.status }); return { ok: true, id };
  }
  if (d.kind === 'testimonialStatus') {
    const id = mkId(d.id, 'T'); if (!id) throw new HttpsError('invalid-argument', 'Unknown testimonial.');
    const ref = db.doc('platformTestimonials/' + id); const s = await ref.get(); if (!s.exists) throw new HttpsError('not-found', 'That testimonial no longer exists.');
    const c = gwTestimonialCheck({ ...s.data(), status: d.status }); if (!c.ok) throw new HttpsError('failed-precondition', c.error);
    await ref.update({ status: c.clean.status, updatedMs: nowMs }); await adminAudit(uid, email, 'growth-testimonial-status', '', 'Super Admin action: changed a testimonial status', { id, status: c.clean.status }); return { ok: true };
  }
  throw new HttpsError('invalid-argument', 'Choose settings, a score or a testimonial action.');
});

// --- messaging rules begin (pure code: no database access, so the unit tests can run it on its own) ---
// Mark 5, batch C3 (SA-286 to SA-290): messaging bills typed in by the owner, a retry queue for scheduled messages that failed, which optional notices a school has switched off,
// a consent log, and delivery and reading figures. Delivery is inside each school's own dashboard only: no email or text message provider is connected.
const mqN = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const mqClip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const MQ_ESSENTIAL = ['renewal', 'payment', 'maintenance', 'storage']; const MQ_OPTIONAL = ['announcement', 'targeted'];
const MQ_COST_CHANNELS = [['email', 'Email'], ['sms', 'Text message'], ['whatsapp', 'WhatsApp'], ['other', 'Other']]; const MQ_HOW = ['phone', 'whatsapp', 'email', 'visit', 'other'];
const MQ_RETRY_MAX = 3; const MQ_BACKOFF_MS = 15 * 60000; const MQ_TRANSIENT = 'Something went wrong while sending'; const MQ_STUCK = 'did not finish';
const mqDate = (t) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(t || '')); return !!m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === t; };
// A bill from an email, text message or WhatsApp provider. Whole rupees. The messages figure is how many messages the bill covers.
function mqCostCheck(v, today) {
  const x = v || {}; const provider = mqClip(x.provider, 60); const note = mqClip(x.note, 200); const date = String(x.date || '').trim();
  const amount = typeof x.amount === 'string' && x.amount.trim() !== '' ? Number(x.amount) : x.amount; const messages = typeof x.messages === 'string' && x.messages.trim() !== '' ? Number(x.messages) : x.messages;
  if (!MQ_COST_CHANNELS.some((c) => c[0] === x.channel)) return { ok: false, error: 'Choose email, text message, WhatsApp or other.' };
  if (provider.length < 2) return { ok: false, error: 'Say who sent the bill.' };
  if (!mqDate(date)) return { ok: false, error: 'The date must be YYYY-MM-DD.' }; if (date > today) return { ok: false, error: 'The date cannot be in the future.' };
  if (!Number.isInteger(amount) || amount < 1 || amount > 10000000) return { ok: false, error: 'The amount is whole rupees from 1 to 10,000,000.' };
  if (!Number.isInteger(messages) || messages < 1 || messages > 100000000) return { ok: false, error: 'Say how many messages the bill covers (1 or more).' };
  return { ok: true, clean: { channel: x.channel, provider, date, month: date.slice(0, 7), amount, messages, note } };
}
// costs: saved bills (voided ones are left out). inApp: { 'YYYY-MM': count } of messages sent inside the app, which cost nothing.
function mqCostSummary(costs, months, inApp) {
  const live = (costs || []).filter((c) => c && c.voided !== true);
  const channels = MQ_COST_CHANNELS.map(([key, label]) => { const mine = live.filter((c) => c.channel === key); const spend = mine.reduce((t, c) => t + mqN(c.amount), 0); const messages = mine.reduce((t, c) => t + mqN(c.messages), 0); return { key, label, spend, messages, perMessage: messages > 0 ? Math.round(spend / messages * 100) / 100 : null }; });
  const byMonth = months.map((m) => ({ month: m, spend: live.filter((c) => c.month === m).reduce((t, c) => t + mqN(c.amount), 0), inApp: mqN((inApp || {})[m]) }));
  return { channels, months: byMonth, total: channels.reduce((t, c) => t + c.spend, 0), bills: live.length };
}
// A school may switch off announcements and targeted notices. Renewal, payment, maintenance and storage notices are essential and always go out.
function mqPrefCheck(v) {
  const x = v || {}; const schoolId = String(x.schoolId || '').trim(); const note = mqClip(x.note, 200);
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(schoolId)) return { ok: false, error: 'Choose a school.' };
  if (MQ_ESSENTIAL.includes(x.kind)) return { ok: false, error: 'Renewal, payment, maintenance and storage notices are essential and cannot be switched off.' };
  if (!MQ_OPTIONAL.includes(x.kind)) return { ok: false, error: 'Choose announcements or targeted notices.' };
  if (typeof x.optOut !== 'boolean') return { ok: false, error: 'Choose switch off or switch on.' };
  if (!MQ_HOW.includes(x.how)) return { ok: false, error: 'Say how the school asked: phone, whatsapp, email, visit or other.' };
  return { ok: true, clean: { schoolId, kind: x.kind, optOut: x.optOut, how: x.how, note } };
}
// picked: [{ schoolId, ... }]; prefs: { schoolId: ['announcement', ...] } of notices the school switched off. Only optional kinds can be skipped.
function mqSkip(kind, prefs, picked) {
  if (!MQ_OPTIONAL.includes(kind)) return { send: picked, skipped: [] };
  const off = (r) => Array.isArray((prefs || {})[r.schoolId]) && prefs[r.schoolId].includes(kind);
  return { send: picked.filter((r) => !off(r)), skipped: picked.filter(off) };
}
// items: scheduled messages { id, title, status, error, attempts, lastTryMs }. A failure that left nothing delivered is tried again up to 3 times, waiting 15, 30 and 45 minutes. Anything else waits for the owner.
function mqRetryQueue(items, nowMs) {
  const out = [];
  for (const it of items || []) {
    if (!it || it.status !== 'failed') continue; const attempts = mqN(it.attempts); const err = String(it.error || ''); const stuck = err.includes(MQ_STUCK); const transient = err.includes(MQ_TRANSIENT);
    const nextMs = mqN(it.lastTryMs) + MQ_BACKOFF_MS * (attempts + 1);
    let state = 'manual'; if (transient && attempts < MQ_RETRY_MAX) state = nowMs >= nextMs ? 'ready' : 'waiting';
    out.push({ id: it.id, title: it.title || '', error: err, attempts, stuck, state, nextMs: state === 'waiting' ? nextMs : 0 });
  }
  return out;
}
// sent: [{ id, kind, atMs, recipients: [schoolId] }]; inbox: { 'messageId|schoolId': readAtMs or 0 when delivered and not yet read, absent when not delivered }.
function mqAnalytics(sent, inbox, nowMs) {
  const kinds = new Map(); const weeks = new Map(); const hours = []; let delivered = 0; let read = 0; let messages = 0; let checked = 0;
  for (const m of sent || []) {
    let d = 0; let r = 0; const waits = []; const rec = m.recipients || [];
    for (const s of rec) { const k = m.id + '|' + s; if (!(k in (inbox || {}))) continue; d++; const at = mqN(inbox[k]); if (at > 0) { r++; waits.push(Math.max(0, (at - mqN(m.atMs)) / 3600000)); } }
    const g = kinds.get(m.kind) || { kind: m.kind, messages: 0, delivered: 0, read: 0, checked: 0, waits: [] }; g.messages++; g.delivered += d; g.read += r; g.checked += rec.length; g.waits.push(...waits); kinds.set(m.kind, g);
    const wk = Math.floor((nowMs - mqN(m.atMs)) / (7 * 86400000)); if (wk >= 0 && wk < 8) { const w = weeks.get(wk) || { weeksAgo: wk, messages: 0, delivered: 0, read: 0 }; w.messages++; w.delivered += d; w.read += r; weeks.set(wk, w); }
    delivered += d; read += r; messages++; checked += rec.length; hours.push(...waits);
  }
  const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const mid = Math.floor(s.length / 2); return Math.round((s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2) * 10) / 10; };
  const pct = (a, b) => (b > 0 ? Math.round(a / b * 100) : null);
  return { total: { messages, checked, delivered, read, deliveredPct: pct(delivered, checked), readPct: pct(read, delivered), medianHoursToRead: median(hours) },
    byKind: [...kinds.values()].map((g) => ({ kind: g.kind, messages: g.messages, delivered: g.delivered, read: g.read, deliveredPct: pct(g.delivered, g.checked), readPct: pct(g.read, g.delivered), medianHoursToRead: median(g.waits) })).sort((a, b) => b.messages - a.messages || a.kind.localeCompare(b.kind)),
    weeks: [...weeks.values()].sort((a, b) => b.weeksAgo - a.weeksAgo) };
}
// --- messaging rules end ---

async function mqLoadPrefs(ids) {
  const out = {}; for (let i = 0; i < ids.length; i += 300) { const part = ids.slice(i, i + 300); const docs = part.length ? await db.getAll(...part.map((s) => db.doc('platformCommPrefs/' + s))) : []; docs.forEach((d, k) => { if (d.exists && Array.isArray(d.data().optOut)) out[part[k]] = d.data().optOut; }); }
  return out;
}

exports.adminMessaging = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const months = revMonths(nowMs, 6);
  const [costSnap, msgSnap, schedSnap, prefSnap, logSnap, sch] = await Promise.all([
    db.collection('platformMsgCosts').orderBy('createdMs', 'desc').limit(301).get(), db.collection('platformMessages').orderBy('at', 'desc').limit(30).get(),
    db.collection('platformScheduled').orderBy('createdMs', 'desc').limit(60).get(), db.collection('platformCommPrefs').limit(501).get(),
    db.collection('platformCommLog').orderBy('atMs', 'desc').limit(40).get(), db.collection('schools').select('name', 'archived').limit(501).get()]);
  const names = new Map(sch.docs.map((d) => [d.id, String(d.get('name') || d.id)]));
  const sent = msgSnap.docs.map((d) => ({ id: d.id, kind: String(d.data().kind || ''), title: String(d.data().title || ''), atMs: nfMs(d.data().at), recipients: (Array.isArray(d.data().recipients) ? d.data().recipients : []).slice(0, 60) }));
  const inbox = {}; for (const m of sent) { const docs = m.recipients.length ? await db.getAll(...m.recipients.map((s) => db.doc('schools/' + s + '/platformInbox/' + m.id))) : []; docs.forEach((x, i) => { if (x.exists) inbox[m.id + '|' + m.recipients[i]] = nfMs(x.data().readAt); }); }
  const inApp = {}; for (const m of sent) { const k = new Date(m.atMs + 330 * 60000).toISOString().slice(0, 7); inApp[k] = (inApp[k] || 0) + 1; }
  const costs = costSnap.docs.slice(0, 300).map((d) => ({ id: d.id, ...d.data() }));
  const queue = mqRetryQueue(schedSnap.docs.map((d) => ({ id: d.id, ...d.data() })), nowMs);
  const prefs = prefSnap.docs.slice(0, 500).map((d) => ({ schoolId: d.id, name: names.get(d.id) || d.id, optOut: Array.isArray(d.data().optOut) ? d.data().optOut : [], updatedMs: mqN(d.data().updatedMs) })).filter((p) => p.optOut.length);
  return { costs: { items: costs.slice(0, 50), ...mqCostSummary(costs, months, inApp) }, queue, prefs, log: logSnap.docs.map((d) => ({ id: d.id, ...d.data() })), analytics: mqAnalytics(sent, inbox, nowMs),
    schools: sch.docs.slice(0, 500).filter((d) => d.get('archived') !== true).map((d) => ({ id: d.id, name: names.get(d.id) })), essential: MQ_ESSENTIAL, optional: MQ_OPTIONAL, today: actDay(nowMs),
    truncated: costSnap.size > 300 || sch.size > 500 || prefSnap.size > 500, note: 'Delivery figures cover the latest 30 messages and up to 60 schools each.', now: nowMs };
});

exports.adminMessagingSet = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request); const d = request.data || {}; const nowMs = Date.now(); const today = actDay(nowMs);
  if (d.kind === 'costAdd') {
    const c = mqCostCheck(d.item, today); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
    const id = newEventId('MC'); await db.doc('platformMsgCosts/' + id).set({ ...c.clean, voided: false, createdMs: nowMs, byUid: uid, byEmail: email });
    await adminAudit(uid, email, 'messaging-cost-added', '', 'Super Admin action: recorded a messaging bill', { id, channel: c.clean.channel, amount: c.clean.amount }); return { ok: true, id };
  }
  if (d.kind === 'costVoid') {
    const id = mkId(d.id, 'MC'); if (!id) throw new HttpsError('invalid-argument', 'Unknown bill.');
    const ref = db.doc('platformMsgCosts/' + id); const s = await ref.get(); if (!s.exists) throw new HttpsError('not-found', 'That bill no longer exists.');
    await ref.update({ voided: true, voidedMs: nowMs }); await adminAudit(uid, email, 'messaging-cost-voided', '', 'Super Admin action: voided a messaging bill', { id }); return { ok: true };
  }
  if (d.kind === 'retryNow') {
    const id = text(d.id, 40); if (!/^S-[A-Za-z0-9_-]+$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown scheduled message.');
    await db.runTransaction(async (tx) => {
      const ref = db.doc('platformScheduled/' + id); const s = await tx.get(ref); if (!s.exists) throw new HttpsError('not-found', 'That scheduled message no longer exists.');
      const x = s.data(); if (x.status !== 'failed') throw new HttpsError('failed-precondition', 'It is ' + x.status + ', so there is nothing to retry.');
      if (String(x.error || '').includes(MQ_STUCK) && d.confirmStuck !== true) throw new HttpsError('failed-precondition', 'It may have been delivered to some schools before it stopped. Check the delivery report, then retry and confirm.');
      tx.update(ref, { status: 'pending', sendAtMs: nowMs, attempts: mqN(x.attempts) + 1, lastTryMs: nowMs, lastError: String(x.error || '').slice(0, 200), error: '' });
    });
    await adminAudit(uid, email, 'messaging-retry', '', 'Super Admin action: retried a failed scheduled message', { id }); return { ok: true };
  }
  if (d.kind === 'prefSet') {
    const c = mqPrefCheck(d.item); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
    const sch = await db.doc('schools/' + c.clean.schoolId).get(); if (!sch.exists) throw new HttpsError('not-found', 'That school does not exist.');
    const logId = newEventId('CL'); const ref = db.doc('platformCommPrefs/' + c.clean.schoolId);
    await db.runTransaction(async (tx) => {
      const cur = await tx.get(ref); const list = cur.exists && Array.isArray(cur.data().optOut) ? cur.data().optOut.slice() : []; const has = list.includes(c.clean.kind);
      if (c.clean.optOut === has) throw new HttpsError('failed-precondition', has ? 'That school has already switched this off.' : 'That school already receives this.');
      const next = c.clean.optOut ? [...list, c.clean.kind] : list.filter((k) => k !== c.clean.kind);
      tx.set(ref, { optOut: next, updatedMs: nowMs, byEmail: email });
      tx.set(db.doc('platformCommLog/' + logId), { schoolId: c.clean.schoolId, schoolName: String(sch.data().name || c.clean.schoolId), kind: c.clean.kind, action: c.clean.optOut ? 'opt-out' : 'opt-in', how: c.clean.how, note: c.clean.note, atMs: nowMs, byEmail: email });
    });
    await adminAudit(uid, email, c.clean.optOut ? 'messaging-opt-out' : 'messaging-opt-in', c.clean.schoolId, 'Super Admin action: recorded a school notice choice', { kind: c.clean.kind, how: c.clean.how }); return { ok: true };
  }
  throw new HttpsError('invalid-argument', 'Choose a bill, a retry or a notice choice.');
});

// Every half hour, puts failed scheduled messages that delivered nothing back in line, up to 3 tries with a longer wait each time. The 15-minute sender then delivers them.
exports.msgRetryRun = onSchedule({ schedule: '*/30 * * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 120 }, async () => {
  try {
    const nowMs = Date.now(); const snap = await db.collection('platformScheduled').where('status', '==', 'failed').limit(50).get(); let n = 0;
    for (const q of mqRetryQueue(snap.docs.map((d) => ({ id: d.id, ...d.data() })), nowMs).filter((x) => x.state === 'ready')) {
      await db.runTransaction(async (tx) => { const ref = db.doc('platformScheduled/' + q.id); const s = await tx.get(ref); if (!s.exists || s.data().status !== 'failed') return; tx.update(ref, { status: 'pending', sendAtMs: nowMs, attempts: mqN(s.data().attempts) + 1, lastTryMs: nowMs, lastError: String(s.data().error || '').slice(0, 200), error: '' }); n++; });
    }
    if (n) logger.info('messages put back in line', n);
  } catch (e) { logger.error('message retry failed', e); }
});

// --- behaviour rules begin (pure code: no database access, so the unit tests can run it on its own) ---
// Mark 5, batch C4 (SA-196 to SA-200): how people use the tuition and coaching apps over time, worked out from the small daily activity records (one per person, per account, per day)
// and the daily device counts. Nobody is named: people are counted, never listed. Time spent is an estimate from the moments people open the app or one of its sections.
const ubN = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const ubIst = (ms) => new Date(ubN(ms) + 330 * 60000).toISOString().slice(0, 10);
const ubDayNo = (t) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(t || '')); return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000) : NaN; };
const ubDayOf = (no) => new Date(no * 86400000).toISOString().slice(0, 10);
const ubWeekStart = (no) => no - ((no + 3) % 7);
const ubPct = (a, b) => (b > 0 ? Math.round(a / b * 100) : null);
const UB_GAP_DAYS = 14;
const ubValid = (rows) => (rows || []).filter((r) => r && typeof r.uid === 'string' && r.uid && Number.isFinite(ubDayNo(r.day)));
const ubMedian = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return Math.round((s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) * 10) / 10; };
// SA-198: on how many of the last 30 days each person opened the app.
function ubFrequency(rows, nowMs) {
  const today = ubDayNo(ubIst(nowMs)); const per = new Map(); const role = new Map();
  for (const r of ubValid(rows)) { const n = ubDayNo(r.day); if (n < today - 29 || n > today) continue; if (!per.has(r.uid)) per.set(r.uid, new Set()); per.get(r.uid).add(n); role.set(r.uid, String(r.role || 'unknown')); }
  const counts = [...per.values()].map((s) => s.size); const users = counts.length;
  const defs = [['1 day', 1, 1], ['2 to 3 days', 2, 3], ['4 to 9 days', 4, 9], ['10 to 19 days', 10, 19], ['20 days or more', 20, 99]];
  const byRole = [...new Set(role.values())].sort().map((name) => { const c = [...per.entries()].filter(([u]) => role.get(u) === name).map(([, s]) => s.size); return { role: name, users: c.length, avgDays: Math.round(c.reduce((a, b) => a + b, 0) / c.length * 10) / 10 }; }).sort((a, b) => b.users - a.users || a.role.localeCompare(b.role));
  return { users, avgDays: users ? Math.round(counts.reduce((a, b) => a + b, 0) / users * 10) / 10 : null, buckets: defs.map(([label, lo, hi]) => { const n = counts.filter((c) => c >= lo && c <= hi).length; return { label, users: n, pct: ubPct(n, users) }; }), byRole };
}
// SA-197: time active per person per day, counting only gaps of under 30 minutes between opens (the record's activeMs). Days recorded before that was kept, or with one open only, are left out.
function ubDuration(rows, nowMs) {
  const today = ubDayNo(ubIst(nowMs)); const days = ubValid(rows).filter((r) => { const n = ubDayNo(r.day); return n >= today - 29 && n <= today; });
  const measured = days.filter((r) => typeof r.activeMs === 'number' && ubN(r.opens) >= 2); const mins = measured.map((r) => r.activeMs / 60000);
  const defs = [['Under 5 minutes', 0, 5], ['5 to 15 minutes', 5, 15], ['15 to 30 minutes', 15, 30], ['30 to 60 minutes', 30, 60], ['An hour or more', 60, Infinity]];
  const byRole = [...new Set(measured.map((r) => String(r.role || 'unknown')))].sort().map((name) => { const m = measured.filter((r) => String(r.role || 'unknown') === name).map((r) => r.activeMs / 60000); return { role: name, days: m.length, avgMinutes: Math.round(m.reduce((a, b) => a + b, 0) / m.length * 10) / 10 }; }).sort((a, b) => b.days - a.days || a.role.localeCompare(b.role));
  return { userDays: days.length, measuredDays: measured.length, avgMinutes: mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length * 10) / 10 : null, medianMinutes: ubMedian(mins),
    buckets: defs.map(([label, lo, hi]) => { const n = mins.filter((m) => m >= lo && m < hi).length; return { label, days: n, pct: ubPct(n, mins.length) }; }), byRole,
    sessionsPerDay: days.length ? Math.round(days.reduce((t, r) => t + ubN(r.sessions), 0) / days.length * 10) / 10 : null };
}
// SA-199: people grouped by the week they first appeared in the records, and how many of them came back in each later week. Anyone first seen on the oldest day kept is "older" and cannot be dated.
function ubCohorts(rows, nowMs, keepDays) {
  const today = ubDayNo(ubIst(nowMs)); const windowStart = today - (keepDays - 1); const days = new Map();
  for (const r of ubValid(rows)) { const n = ubDayNo(r.day); if (n > today) continue; if (!days.has(r.uid)) days.set(r.uid, new Set()); days.get(r.uid).add(n); }
  let older = 0; const groups = new Map();
  for (const [uid, set] of days) { const first = Math.min(...set); if (first <= windowStart) { older++; continue; } const w = ubWeekStart(first); if (!groups.has(w)) groups.set(w, []); groups.get(w).push(set); }
  const cohorts = [...groups.entries()].sort((a, b) => a[0] - b[0]).slice(-8).map(([w, sets]) => ({ weekStart: ubDayOf(w), size: sets.length, retained: Array.from({ length: 8 }, (_, k) => { const from = w + 7 * k; if (from > today) return null; const n = sets.filter((s) => [...s].some((d) => d >= from && d < from + 7)).length; return ubPct(n, sets.length); }) }));
  return { cohorts, olderUsers: older };
}
// SA-200: who stopped for 14 days or more and then came back, and how long each account has been quiet.
function ubReactivation(rows, nowMs) {
  const today = ubDayNo(ubIst(nowMs)); const users = new Map(); const tenants = new Map();
  for (const r of ubValid(rows)) { const n = ubDayNo(r.day); if (n > today) continue; if (!users.has(r.uid)) users.set(r.uid, new Set()); users.get(r.uid).add(n);
    const t = String(r.tenantId || ''); if (!t) continue; const x = tenants.get(t) || { days: new Set(), people: new Set(), type: String(r.type || '') }; x.days.add(n); x.people.add(r.uid); tenants.set(t, x); }
  const back = (set) => { const d = [...set].sort((a, b) => a - b); for (let i = 1; i < d.length; i++) if (d[i] - d[i - 1] >= UB_GAP_DAYS && d[i] >= today - 29) return true; return false; };
  const segs = { active: 0, cooling: 0, atRisk: 0, dormant: 0 }; const quiet = [];
  for (const [id, x] of tenants) { const last = Math.max(...x.days); const since = today - last; if (since <= 7) segs.active++; else if (since < UB_GAP_DAYS) segs.cooling++; else if (since < 30) segs.atRisk++; else segs.dormant++;
    if (since >= UB_GAP_DAYS) quiet.push({ tenantId: id, type: x.type, lastDay: ubDayOf(last), daysQuiet: since, people: x.people.size }); }
  return { reactivatedUsers: [...users.values()].filter(back).length, reactivatedAccounts: [...tenants.values()].filter((x) => back(x.days)).length, accounts: tenants.size, segments: segs,
    quiet: quiet.sort((a, b) => a.daysQuiet - b.daysQuiet || a.tenantId.localeCompare(b.tenantId)).slice(0, 25) };
}
// SA-196: browsers, systems and device kinds from the daily device counts: the last 30 days against the 30 before, and the device mix week by week.
function ubDevices(docs, nowMs) {
  const today = ubDayNo(ubIst(nowMs)); const list = (docs || []).filter((d) => d && Number.isFinite(ubDayNo(d.day)));
  const win = (lo, hi) => list.filter((d) => { const n = ubDayNo(d.day); return n >= today - hi && n <= today - lo; });
  const sum = (ds, key) => { const m = {}; for (const d of ds) for (const [k, c] of Object.entries(d[key] || {})) m[k] = (m[k] || 0) + ubN(c); return m; };
  const people = (ds) => ds.reduce((t, d) => t + ubN(d.total), 0); const cur = win(0, 29); const prev = win(30, 59); const pc = people(cur); const pp = people(prev);
  const rank = (key) => { const a = sum(cur, key); const b = sum(prev, key); return Object.entries(a).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([name, n]) => { const p = ubPct(n, pc); const q = pp ? ubPct(ubN(b[name]), pp) : null; return { name, n, pct: p, changePoints: q === null ? null : p - q }; }); };
  const weeks = Array.from({ length: 8 }, (_, i) => { const lo = (7 - i) * 7; const ds = win(lo, lo + 6); const dev = sum(ds, 'device'); const p = people(ds); return { from: ubDayOf(today - lo - 6), people: p, mobilePct: ubPct(ubN(dev.mobile), p), tabletPct: ubPct(ubN(dev.tablet), p), desktopPct: ubPct(ubN(dev.desktop), p) }; });
  const old = cur.reduce((t, d) => t + ubN(d.old), 0);
  return { people: pc, previousPeople: pp, oldBrowserPct: ubPct(old, pc), browser: rank('browser'), os: rank('os'), device: rank('device'), screen: rank('screen'), weeks };
}
// --- behaviour rules end ---

exports.adminUserBehaviour = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
  await requirePlatformAdmin(request); const nowMs = Date.now(); const from = actDays(nowMs, ACT_KEEP_DAYS)[0];
  const [act, compat] = await Promise.all([
    db.collection('platformActivity').where('day', '>=', from).select('day', 'uid', 'tenantId', 'role', 'type', 'opens', 'sessions', 'activeMs').limit(40001).get(),
    db.collection('platformCompat').where('day', '>=', actDays(nowMs, 60)[0]).limit(61).get()]);
  const rows = act.docs.slice(0, 40000).map((d) => d.data());
  const re = ubReactivation(rows, nowMs); const ids = re.quiet.map((q) => q.tenantId).filter((t) => /^[A-Za-z0-9_-]{3,60}$/.test(t));
  const docs = ids.length ? await db.getAll(...ids.map((t) => db.doc('institutions/' + t)), { fieldMask: ['name', 'status'] }) : [];
  const names = new Map(docs.map((x, i) => [ids[i], x.exists ? String(x.get('name') || ids[i]) : '(removed account)']));
  re.quiet = re.quiet.map((q) => ({ ...q, name: names.get(q.tenantId) || q.tenantId }));
  return { frequency: ubFrequency(rows, nowMs), duration: ubDuration(rows, nowMs), cohorts: ubCohorts(rows, nowMs, ACT_KEEP_DAYS), reactivation: re, devices: ubDevices(compat.docs.map((d) => d.data()), nowMs),
    firstDay: rows.reduce((m, r) => (!m || (typeof r.day === 'string' && r.day < m) ? r.day : m), ''), keepDays: ACT_KEEP_DAYS, truncated: act.size > 40000, now: nowMs };
});

// --- invoice pdf begin (pure code: no database access, so the unit tests can run it on its own) ---
const pdfClean = (v, max) => String(v === null || v === undefined ? '' : v).replace(/₹/g, 'Rs ').replace(/[\r\n\t]+/g, ' ').replace(/[^\x20-\x7E]/g, '?').slice(0, max || 200);
const pdfEsc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const pdfMoney = (n) => 'Rs ' + (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const pdfWrap = (s, width) => { const words = pdfClean(s, 600).split(' ').filter(Boolean); const out = []; let line = ''; for (const w of words) { if ((line + ' ' + w).trim().length > width) { if (line) out.push(line); line = w; } else line = (line + ' ' + w).trim(); } if (line) out.push(line); return out; };
// Approximate text width in points for the standard fonts, used to right-align amounts and centre the status badge.
const pdfWidth = (text, size, bold) => { let w = 0; for (const ch of pdfClean(text, 400)) w += /[0-9]/.test(ch) ? 0.556 : /[ ,.:;]/.test(ch) ? 0.278 : ch === 'R' ? 0.722 : /[A-Z]/.test(ch) ? 0.68 : /[ilj']/.test(ch) ? 0.24 : /[mw]/.test(ch) ? 0.8 : 0.52; return w * size * (bold ? 1.06 : 1); };
const PDF_FONTS = { sans: 'F1', sansBold: 'F2', serifBold: 'F3', serif: 'F4' };
const pdfRgb = (c) => (c || [0.12, 0.14, 0.2]).map((n) => Number(n).toFixed(3)).join(' ');
// items: text { text, x, y, size, font, color, spin, rotate }, rect { rect: [x, y, w, h], fill, stroke, lw }, line { line: [x1, y1, x2, y2], color, lw }.
// One A4 page (595 x 842 points). Returns a Buffer.
function pdfBuild(items, title) {
  const ops = items.map((i) => {
    if (i.rect) return (i.fill ? pdfRgb(i.fill) + ' rg ' : '') + (i.stroke ? pdfRgb(i.stroke) + ' RG ' + (i.lw || 1) + ' w ' : '') + i.rect.join(' ') + ' re ' + (i.fill && i.stroke ? 'B' : i.fill ? 'f' : 'S');
    if (i.line) return pdfRgb(i.color) + ' RG ' + (i.lw || 0.5) + ' w ' + i.line[0] + ' ' + i.line[1] + ' m ' + i.line[2] + ' ' + i.line[3] + ' l S';
    const f = PDF_FONTS[i.font] || (i.bold ? 'F2' : 'F1'); const pos = i.rotate ? [Math.cos(i.rotate * Math.PI / 180).toFixed(4), Math.sin(i.rotate * Math.PI / 180).toFixed(4), (-Math.sin(i.rotate * Math.PI / 180)).toFixed(4), Math.cos(i.rotate * Math.PI / 180).toFixed(4), i.x || 0, i.y || 0].join(' ') + ' Tm' : (i.x || 0) + ' ' + (i.y || 0) + ' Td';
    return 'BT /' + f + ' ' + (i.size || 11) + ' Tf ' + pdfRgb(i.color) + ' rg ' + (i.spin || 0) + ' Tc ' + pos + ' (' + pdfEsc(pdfClean(i.text, 160)) + ') Tj ET';
  }).join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R /F4 7 0 R >> >> /Contents 8 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>',
    '<< /Length ' + Buffer.byteLength(ops, 'latin1') + ' >>\nstream\n' + ops + '\nendstream', '<< /Title (' + pdfEsc(pdfClean(title, 80)) + ') /Producer (AZIZ School Management System) >>'];
  let out = '%PDF-1.4\n'; const at = [];
  objs.forEach((o, i) => { at.push(Buffer.byteLength(out, 'latin1')); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const xref = Buffer.byteLength(out, 'latin1');
  out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + at.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R /Info 9 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return Buffer.from(out, 'latin1');
}
// Same figures as the Super Admin invoice list: balance = amount minus received, and nothing when the invoice is paid.
const pdfOwing = (i) => (i.status === 'paid' ? 0 : Math.max(0, (Number(i.amount) || 0) - (Number(i.amountPaid) || 0)));
// A paid invoice always shows the whole amount as received, even when an older record never stored the received figure.
const pdfReceived = (i) => (i.status === 'paid' ? Math.max(Number(i.amountPaid) || 0, (Number(i.amount) || 0) - (Number(i.refunded) || 0)) : Number(i.amountPaid) || 0);
const PDF_NAVY = [0.043, 0.122, 0.227]; const PDF_GOLD = [0.788, 0.635, 0.271]; const PDF_INK = [0.114, 0.133, 0.196]; const PDF_GREY = [0.42, 0.45, 0.5]; const PDF_RULE = [0.87, 0.88, 0.9]; const PDF_WHITE = [1, 1, 1];
function pdfInvoiceItems(school, inv, pay, nowMs) {
  const it = []; const T = (text, x, y, o) => it.push({ text, x, y, ...(o || {}) }); const R = (text, right, y, o) => T(text, right - pdfWidth(text, (o && o.size) || 11, o && /Bold/.test(o.font || '')), y, o);
  const paid = inv.status === 'paid'; const overdue = inv.status === 'overdue';
  const tone = paid ? [0.1, 0.5, 0.32] : overdue ? [0.75, 0.2, 0.18] : [0.8, 0.52, 0.08];
  if (paid) T('PAID', 120, 300, { size: 130, font: 'sansBold', color: [0.93, 0.96, 0.94], rotate: 28 });
  it.push({ rect: [0, 742, 595, 100], fill: PDF_NAVY }); it.push({ rect: [0, 738, 595, 4], fill: PDF_GOLD });
  T('AZIZ', 50, 790, { size: 32, font: 'serifBold', color: PDF_WHITE }); T('SCHOOL MANAGEMENT SYSTEM', 52, 770, { size: 8.5, font: 'sansBold', color: PDF_GOLD, spin: 1.6 });
  R('INVOICE', 545, 792, { size: 26, font: 'serifBold', color: PDF_WHITE }); R(pdfClean(inv.id, 40), 545, 771, { size: 10, font: 'sans', color: [0.78, 0.82, 0.9] });
  const label = paid ? 'PAID' : overdue ? 'OVERDUE' : pdfClean(inv.status, 12).toUpperCase() || 'DUE'; const bw = pdfWidth(label, 9, true) + 26;
  it.push({ rect: [50, 700, bw, 22], fill: tone }); T(label, 50 + (bw - pdfWidth(label, 9, true)) / 2, 707, { size: 9, font: 'sansBold', color: PDF_WHITE, spin: 0.8 });
  T('PERIOD', 330, 710, { size: 8, font: 'sansBold', color: PDF_GREY, spin: 1 }); T(pdfClean(inv.period, 40), 330, 695, { size: 12, font: 'sansBold', color: PDF_INK });
  T('DUE DATE', 450, 710, { size: 8, font: 'sansBold', color: PDF_GREY, spin: 1 }); T(pdfClean(inv.dueOn, 20), 450, 695, { size: 12, font: 'sansBold', color: PDF_INK });
  it.push({ line: [50, 676, 545, 676], color: PDF_RULE });
  T('BILLED TO', 50, 654, { size: 8, font: 'sansBold', color: PDF_GOLD, spin: 1.2 }); T(pdfClean(school.name, 60), 50, 634, { size: 16, font: 'serifBold', color: PDF_INK });
  let by = 617; for (const l of pdfWrap(school.address || '', 48).slice(0, 3)) { T(l, 50, by, { size: 10, font: 'sans', color: PDF_GREY }); by -= 14; } if (school.contactEmail) T(pdfClean(school.contactEmail, 60), 50, by, { size: 10, font: 'sans', color: PDF_GREY });
  T('ISSUED BY', 330, 654, { size: 8, font: 'sansBold', color: PDF_GOLD, spin: 1.2 }); T('AZIZ School Management System', 330, 636, { size: 11, font: 'sansBold', color: PDF_INK });
  T('azizschoolmanagementsystem.com', 330, 621, { size: 10, font: 'sans', color: PDF_GREY }); if (pay.gstNumber) T('Tax number: ' + pdfClean(pay.gstNumber, 40), 330, 607, { size: 10, font: 'sans', color: PDF_GREY });
  const top = 560; it.push({ rect: [50, top - 26, 495, 26], fill: PDF_NAVY }); T('DESCRIPTION', 62, top - 17, { size: 8.5, font: 'sansBold', color: PDF_WHITE, spin: 1 }); R('AMOUNT', 533, top - 17, { size: 8.5, font: 'sansBold', color: PDF_WHITE, spin: 1 });
  let y = top - 52; T(inv.kind === 'setup' ? 'Setup fee' : 'Subscription', 62, y, { size: 12, font: 'sansBold', color: PDF_INK }); R(pdfMoney(inv.amount), 533, y, { size: 12, font: 'sansBold', color: PDF_INK });
  T('Billing period ' + pdfClean(inv.period, 40) + (inv.note ? ' - ' + pdfClean(inv.note, 80) : ''), 62, y - 15, { size: 9, font: 'sans', color: PDF_GREY }); y -= 34; it.push({ line: [50, y + 10, 545, y + 10], color: PDF_RULE }); y -= 14;
  const sum = (name, value, strong) => { T(name, 330, y, { size: 10.5, font: strong ? 'sansBold' : 'sans', color: strong ? PDF_INK : PDF_GREY }); R(value, 533, y, { size: 10.5, font: 'sansBold', color: PDF_INK }); y -= 20; };
  sum('Subtotal', pdfMoney(inv.amount)); sum('Received', pdfMoney(pdfReceived(inv))); if (Number(inv.refunded) > 0) sum('Refunded', pdfMoney(inv.refunded)); y -= 22;
  it.push({ rect: [320, y - 14, 225, 38], fill: paid ? [0.1, 0.5, 0.32] : PDF_NAVY }); it.push({ rect: [320, y - 14, 4, 38], fill: PDF_GOLD });
  T('BALANCE DUE', 336, y + 2, { size: 8.5, font: 'sansBold', color: PDF_GOLD, spin: 1 }); R(pdfMoney(pdfOwing(inv)), 533, y - 3, { size: 17, font: 'serifBold', color: PDF_WHITE }); y -= 56;
  const lines = [pay.upiId ? 'UPI: ' + pay.upiId : '', pay.bankDetails || '', pay.instructions || ''].filter(Boolean);
  if (!paid && lines.length) { T('HOW TO PAY', 62, y, { size: 8, font: 'sansBold', color: PDF_GOLD, spin: 1.2 }); const wrapped = lines.flatMap((x) => pdfWrap(x, 84)).slice(0, 10); it.push({ rect: [50, y - 8 - wrapped.length * 14, 3, 12 + wrapped.length * 14], fill: PDF_GOLD }); y -= 18; for (const l of wrapped) { T(l, 62, y, { size: 10, font: 'sans', color: PDF_INK }); y -= 14; } }
  else if (paid) { T('Thank you. This invoice is paid in full.', 62, y, { size: 11, font: 'serif', color: PDF_INK }); }
  it.push({ line: [50, 72, 545, 72], color: PDF_GOLD, lw: 1 }); T('Thank you for choosing AZIZ School Management System.', 50, 55, { size: 9, font: 'serif', color: PDF_INK }); R('azizschoolmanagementsystem.com', 545, 55, { size: 9, font: 'sans', color: PDF_GREY });
  T('Computer-generated invoice, no signature required. Generated ' + new Date(nowMs + 330 * 60000).toISOString().slice(0, 16).replace('T', ' ') + ' IST.', 50, 41, { size: 8, font: 'sans', color: PDF_GREY });
  return it;
}
// --- invoice pdf end ---

exports.adminInvoicePdf = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const d = request.data || {}; const schoolId = billSchoolId(d); const invoiceId = billInvoiceId(d.invoiceId); if (!invoiceId) throw new HttpsError('invalid-argument', 'Unknown invoice.');
  const [school, inv, pay] = await Promise.all([db.doc('schools/' + schoolId).get(), db.doc('schools/' + schoolId + '/invoices/' + invoiceId).get(), db.doc('platformConfig/payment').get()]);
  if (!school.exists || !inv.exists) throw new HttpsError('not-found', 'Unknown invoice.');
  const s = school.data(); const i = { id: inv.id, ...inv.data() };
  const buf = pdfBuild(pdfInvoiceItems({ name: s.name, address: s.address, contactEmail: s.contactEmail }, i, pay.exists ? pay.data() : {}, Date.now()), 'Invoice ' + inv.id);
  return { ok: true, fileName: 'invoice-' + inv.id.replace(/[^A-Za-z0-9_-]/g, '') + '.pdf', bytes: buf.length, base64: buf.toString('base64') };
});
