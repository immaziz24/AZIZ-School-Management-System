// "Set up your school" (Batch 21): curriculum templates, admission preferences and the receipt design of the Financial Centre.
// Everything is stored under schools/{schoolId}/settings/... and written only here (Admin SDK), so the rules do not change.
// The owner saves; the principal, admission desk and fee office only read what their screens need.
'use strict';

const SLUG = /^[a-z0-9][a-z0-9-]{0,29}$/;
const CLASS_ID = /^[a-z0-9][a-z0-9-]{0,19}$/;
const OPTIONAL_FIELDS = ['dob', 'address', 'gender', 'motherName', 'previousSchool', 'emergencyPhone', 'guardianEmail', 'tcNo', 'docs', 'photo'];
const REQUIRABLE = ['guardianPhone', 'dob', 'address', 'gender', 'motherName', 'guardianEmail'];
const READ_ROLES = ['owner', 'principal', 'office', 'accountant'];
const clean = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');

// Pure checks (tested without a database).
function checkTemplates(list) {
  if (!Array.isArray(list)) return { error: 'Send the list of templates.' };
  if (list.length > 30) return { error: 'Keep up to 30 templates.' };
  const out = []; const seen = new Set();
  for (const t of list) {
    const name = clean(t && t.name, 60); if (!name) return { error: 'Give every template a name.' };
    const key = name.toLowerCase(); if (seen.has(key)) return { error: 'Two templates are called "' + name + '". Use different names.' }; seen.add(key);
    const subjects = [...new Set((Array.isArray(t.subjects) ? t.subjects : []).map(String))];
    if (!subjects.length) return { error: 'Template "' + name + '" has no subjects.' };
    if (subjects.length > 40) return { error: 'Template "' + name + '" has more than 40 subjects.' };
    if (subjects.some((s) => !SLUG.test(s))) return { error: 'Template "' + name + '" has an unknown subject.' };
    out.push({ id: String(t.id && SLUG.test(String(t.id)) ? t.id : key.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'template'), name, subjects });
  }
  const ids = new Set(); for (const t of out) { let id = t.id; let n = 2; while (ids.has(id)) id = t.id.slice(0, 27) + '-' + n++; t.id = id; ids.add(id); }
  return { templates: out };
}
function checkAdmission(v) {
  const x = v || {}; const errors = {};
  const show = {}; for (const f of OPTIONAL_FIELDS) show[f] = x.show ? x.show[f] !== false : true;
  const required = {}; for (const f of REQUIRABLE) required[f] = !!(x.required && x.required[f] === true);
  for (const f of REQUIRABLE) if (required[f] && show[f] === false) errors[f] = 'A hidden field cannot be required. Show it first.';
  const prefix = clean(x.admissionPrefix, 12).toUpperCase();
  if (prefix && !/^[A-Z0-9][A-Z0-9-]{0,11}$/.test(prefix)) errors.admissionPrefix = 'Use letters, numbers and dashes only, for example ADM-2026-.';
  const digits = Number.isInteger(x.numberDigits) && x.numberDigits >= 1 && x.numberDigits <= 6 ? x.numberDigits : 4;
  const defaultClassId = clean(x.defaultClassId, 20); if (defaultClassId && !CLASS_ID.test(defaultClassId)) errors.defaultClassId = 'Choose a class from the list.';
  const note = clean(x.note, 200);
  return { ok: !Object.keys(errors).length, errors, clean: { show, required, admissionPrefix: prefix, numberDigits: digits, autoNumber: x.autoNumber === true && !!prefix, defaultClassId, note } };
}
// The next admission number after the highest one that uses the prefix ("ADM-0007" -> "ADM-0008").
function nextAdmissionNo(prefix, existing, digits = 4) {
  if (!prefix) return '';
  let max = 0; for (const no of existing) { const s = String(no || ''); if (!s.startsWith(prefix)) continue; const tail = s.slice(prefix.length); if (/^\d{1,9}$/.test(tail)) max = Math.max(max, Number(tail)); }
  return (prefix + String(max + 1).padStart(digits, '0')).slice(0, 20);
}

// Batch 43: the natural order of the usual school classes (as in Classes offered); other classes follow by their own order.
const STANDARD_CLASSES = ['nursery', 'lkg', 'ukg', 'class 1', 'class 2', 'class 3', 'class 4', 'class 5', 'class 6', 'class 7', 'class 8', 'class 9', 'class 10', 'class 11', 'class 12'];
// Batch 60: other common names for the early years sit in the same place: KG 1 / Jr KG = LKG, KG 2 / Sr KG = UKG, Pre-Nursery / Play group before Nursery.
const CLASS_ALIAS = { 'kg 1': 'lkg', 'kg1': 'lkg', 'kg-1': 'lkg', 'kg i': 'lkg', 'jr kg': 'lkg', 'junior kg': 'lkg', 'lower kg': 'lkg', 'kg 2': 'ukg', 'kg2': 'ukg', 'kg-2': 'ukg', 'kg ii': 'ukg', 'sr kg': 'ukg', 'senior kg': 'ukg', 'upper kg': 'ukg' };
const EARLY = ['pre-nursery', 'pre nursery', 'play group', 'playgroup'];
const classKey = (name) => { const k = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/^(std|standard|grade)\.? ?(\d+)$/, 'class $2'); return CLASS_ALIAS[k] || (/^\d{1,2}$/.test(k) ? 'class ' + k : k); };
const naturalOrder = (name) => { const i = STANDARD_CLASSES.indexOf(classKey(name)); return i >= 0 ? i + 1 : 0; };
// Display rank for any list: early years first, then Nursery … Class 12, then any other class by its own saved order.
const classRank = (name, order) => (EARLY.includes(classKey(name)) ? 0.5 : naturalOrder(name) || 100 + (Number(order) || 99));
const byNatural = (a, b) => { const ia = naturalOrder(a.name); const ib = naturalOrder(b.name); const ka = ia || 100 + a.order; const kb = ib || 100 + b.order; return ka - kb || a.name.localeCompare(b.name); };

function makeSchoolSetup({ db, HttpsError, Timestamp, requireOwner, schoolIdPattern, checkReceiptSettings, checkLogo, crypto }) {
  const S = (schoolId, path) => db.doc('schools/' + schoolId + '/' + path);
  const fail = (code, message, details) => new HttpsError(code, message, details);
  async function reader(request) {
    const schoolId = request.data && request.data.schoolId;
    if (!request.auth) throw fail('unauthenticated', 'Sign in first.');
    if (typeof schoolId !== 'string' || !schoolIdPattern.test(schoolId)) throw fail('invalid-argument', 'Unknown school.');
    const m = await S(schoolId, 'members/' + request.auth.uid).get();
    if (!m.exists || m.data().active !== true || !READ_ROLES.includes(m.data().role)) throw fail('permission-denied', 'Only the school team can open this.');
    return { schoolId, role: m.data().role, uid: request.auth.uid };
  }
  const audit = (schoolId, uid, target, detail) => db.collection('schools/' + schoolId + '/auditLog').add({ actor: uid, action: 'save', target, docId: target, at: new Date().toISOString(), detail: String(detail).slice(0, 200) });

  async function subjectsAndClasses(schoolId) {
    const [subs, cls] = await Promise.all([db.collection('schools/' + schoolId + '/subjects').limit(300).get(), db.collection('schools/' + schoolId + '/classes').limit(200).get()]);
    return { subjects: subs.docs.map((d) => ({ id: d.id, name: String(d.data().name || d.id) })).sort((a, b) => a.name.localeCompare(b.name)),
      classes: cls.docs.map((d) => ({ id: d.id, name: String(d.data().name || d.id), order: Number(d.data().order) || 99 })).sort(byNatural) };
  }

  async function get(request) {
    const ctx = await reader(request);
    const [tpl, adm, base, cs] = await Promise.all([S(ctx.schoolId, 'settings/curriculumTemplates').get(), S(ctx.schoolId, 'settings/admissionPrefs').get(), subjectsAndClasses(ctx.schoolId),
      ctx.role === 'owner' ? db.collection('schools/' + ctx.schoolId + '/classSubjects').limit(3000).get() : null]);
    const classSubjects = {}; if (cs) cs.docs.forEach((d) => { const v = d.data(); if (!v.classId || !v.subjectId) return; (classSubjects[v.classId] = classSubjects[v.classId] || []).push(v.subjectId); });
    const admission = checkAdmission(adm.exists ? adm.data() : {}).clean;
    let nextNo = '';
    if (admission.admissionPrefix) {
      const q = await db.collection('schools/' + ctx.schoolId + '/students').where('admissionNo', '>=', admission.admissionPrefix).where('admissionNo', '<', admission.admissionPrefix + '\uf8ff').limit(500).get();
      nextNo = nextAdmissionNo(admission.admissionPrefix, q.docs.map((d) => d.data().admissionNo), admission.numberDigits);
    }
    return { role: ctx.role, canWrite: ctx.role === 'owner', templates: tpl.exists ? (tpl.data().templates || []) : [], admission, nextAdmissionNo: nextNo, ...base, classSubjects };
  }
  async function templatesSave(request) {
    const schoolId = await requireOwner(request); const c = checkTemplates((request.data || {}).templates);
    if (c.error) throw fail('invalid-argument', c.error);
    const { subjects } = await subjectsAndClasses(schoolId); const known = new Set(subjects.map((s) => s.id));
    const bad = c.templates.find((t) => t.subjects.some((s) => !known.has(s))); if (bad) throw fail('invalid-argument', 'Template "' + bad.name + '" uses a subject that no longer exists.');
    await S(schoolId, 'settings/curriculumTemplates').set({ templates: c.templates, updatedAt: Timestamp.now(), by: request.auth.uid });
    await audit(schoolId, request.auth.uid, 'curriculumTemplates', c.templates.length + ' template(s) saved');
    return { ok: true, templates: c.templates };
  }
  // Adds the template's subjects to each chosen class. A subject the class already has is left as it is; nothing is removed.
  async function templateApply(request) {
    const schoolId = await requireOwner(request); const d = request.data || {};
    const tpl = await S(schoolId, 'settings/curriculumTemplates').get(); const t = ((tpl.exists && tpl.data().templates) || []).find((x) => x.id === d.templateId);
    if (!t) throw fail('not-found', 'Save the template first, then apply it.');
    const classIds = [...new Set((Array.isArray(d.classIds) ? d.classIds : []).map(String))].filter((x) => CLASS_ID.test(x));
    if (!classIds.length) throw fail('invalid-argument', 'Choose at least one class.'); if (classIds.length > 60) throw fail('invalid-argument', 'Choose up to 60 classes at a time.');
    const base = await subjectsAndClasses(schoolId); const cls = new Set(base.classes.map((c) => c.id)); const subs = new Set(base.subjects.map((s) => s.id));
    if (classIds.some((c) => !cls.has(c))) throw fail('invalid-argument', 'One of the classes no longer exists.');
    const want = []; for (const c of classIds) for (const s of t.subjects) if (subs.has(s)) want.push([c, s]);
    const refs = want.map(([c, s]) => S(schoolId, 'classSubjects/' + c + '_' + s)); const have = refs.length ? await db.getAll(...refs) : [];
    const batch = db.batch(); let added = 0;
    have.forEach((snap, i) => { if (!snap.exists) { batch.set(refs[i], { classId: want[i][0], subjectId: want[i][1] }); added += 1; } });
    if (added) await batch.commit();
    await audit(schoolId, request.auth.uid, 'classSubjects', 'Template "' + t.name + '" applied to ' + classIds.length + ' class(es): ' + added + ' subject(s) added');
    return { ok: true, added, already: want.length - added };
  }
  async function admissionSave(request) {
    const schoolId = await requireOwner(request); const c = checkAdmission((request.data || {}).values);
    if (!c.ok) throw fail('invalid-argument', Object.values(c.errors)[0], { errors: c.errors });
    if (c.clean.defaultClassId) { const k = await S(schoolId, 'classes/' + c.clean.defaultClassId).get(); if (!k.exists) throw fail('invalid-argument', 'That class no longer exists.', { errors: { defaultClassId: 'Choose a class from the list.' } }); }
    await S(schoolId, 'settings/admissionPrefs').set({ ...c.clean, updatedAt: Timestamp.now(), by: request.auth.uid });
    await audit(schoolId, request.auth.uid, 'admissionPrefs', 'Admission preferences saved');
    return { ok: true, admission: c.clean };
  }

  // Receipt design: the same settings and checks as the tuition receipt studio. Pictures are kept as separate records.
  async function assetsOf(schoolId, ids) {
    const want = ids.filter(Boolean); if (!want.length) return {};
    const snaps = await db.getAll(...want.map((id) => S(schoolId, 'receiptAssets/' + id))); const out = {};
    snaps.forEach((s) => { if (s.exists) out[s.id] = String(s.data().dataUrl || ''); }); return out;
  }
  async function receiptLook(schoolId) {
    const r = await S(schoolId, 'settings/receiptLook').get(); if (!r.exists) return null;
    const v = r.data(); const a = await assetsOf(schoolId, [v.logoId, v.signId, v.sealId]);
    return { settings: checkReceiptSettings(v).clean, logo: a[v.logoId] || '', sign: a[v.signId] || '', seal: a[v.sealId] || '' };
  }
  async function receiptGet(request) {
    const ctx = await reader(request);
    const [sc, br, look] = await Promise.all([db.doc('schools/' + ctx.schoolId).get(), S(ctx.schoolId, 'settings/branding').get().catch(() => null), receiptLook(ctx.schoolId)]);
    const v = sc.exists ? sc.data() : {};
    const { prefix, verify, ...settings } = (look && look.settings) || checkReceiptSettings({}).clean; // numbering and the QR code are fixed for schools
    return { settings, saved: !!look, canWrite: ctx.role === 'owner', logo: (look && look.logo) || '', liveLogo: look && look.logo ? '' : (br && br.exists ? String(br.data().logo || '') : ''), sign: (look && look.sign) || '', seal: (look && look.seal) || '', nextNo: 1,
      defaults: { displayName: String(v.name || 'School'), tagline: '', address: String(v.address || ''), phone: String(v.phone || ''), email: String(v.contactEmail || v.email || ''), website: String(v.website || ''), signName: '' } };
  }
  async function receiptSave(request) {
    const schoolId = await requireOwner(request); const data = request.data || {};
    const checked = checkReceiptSettings({ ...(data.values || {}), prefix: '', verify: true }); if (!checked.ok) throw fail('invalid-argument', Object.values(checked.errors)[0], { errors: checked.errors });
    const ref = S(schoolId, 'settings/receiptLook'); const old = (await ref.get()).data() || {}; const ids = { logoId: old.logoId || '', signId: old.signId || '', sealId: old.sealId || '' }; const writes = [];
    for (const [key, field] of [['logo', 'logoId'], ['sign', 'signId'], ['seal', 'sealId']]) {
      const img = (data.images || {})[key];
      if (img === null || img === 'remove') ids[field] = '';
      else if (typeof img === 'string' && img) { const c = checkLogo(img); if (c.error) throw fail('invalid-argument', c.error.replace('logo', key === 'logo' ? 'logo' : key === 'sign' ? 'signature' : 'seal'), { errors: { [key]: c.error } });
        const id = 'RA-' + crypto.createHash('sha256').update(c.dataUrl).digest('hex').slice(0, 20).toUpperCase(); ids[field] = id; writes.push([id, c]); }
    }
    const now = Timestamp.now(); const batch = db.batch();
    for (const [id, c] of writes) batch.set(S(schoolId, 'receiptAssets/' + id), { dataUrl: c.dataUrl, mime: c.mime, bytes: c.bytes, createdAt: now, by: request.auth.uid });
    batch.set(ref, { ...checked.clean, ...ids, updatedAt: now, by: request.auth.uid });
    await batch.commit(); await audit(schoolId, request.auth.uid, 'receiptLook', 'Receipt design saved');
    return { ok: true };
  }

  // Batch 40: untick a class or subject in Academic Setup (the rules let the browser add these, never delete them).
  // Refused while real records use it; otherwise the class or subject goes with its own set-up links only.
  async function academicRemove(request) {
    const schoolId = await requireOwner(request); const d = request.data || {}; const kind = String(d.kind || ''); const id = String(d.id || '');
    const col = (name) => db.collection('schools/' + schoolId + '/' + name);
    const used = async (name, field, value) => !(await col(name).where(field, '==', value).limit(1).get()).empty;
    if (kind === 'class') {
      if (!CLASS_ID.test(id)) throw fail('invalid-argument', 'Unknown class.');
      const ref = S(schoolId, 'classes/' + id); const snap = await ref.get(); if (!snap.exists) return { ok: true, removed: 0 };
      const name = String(snap.data().name || id); const why = [];
      if (await used('enrollments', 'classId', id)) why.push('students are placed in it');
      if (await used('feeStructures', 'classId', id)) why.push('it has fee amounts');
      if (await used('exams', 'classId', id)) why.push('it has exams');
      if (await used('timetable', 'classId', id)) why.push('it is in the timetable');
      if (why.length) throw fail('failed-precondition', name + ' cannot be removed because ' + why.join(', ') + '. Nothing was changed.');
      const [secs, maps] = await Promise.all([col('sections').where('classId', '==', id).get(), col('classSubjects').where('classId', '==', id).get()]);
      const batch = db.batch(); batch.delete(ref); batch.delete(S(schoolId, 'classTeachers/' + id));
      for (const x of [...secs.docs, ...maps.docs]) batch.delete(x.ref);
      await batch.commit(); await audit(schoolId, request.auth.uid, 'classes', 'Class "' + name + '" removed with ' + secs.size + ' section(s) and ' + maps.size + ' subject link(s)');
      return { ok: true, removed: 1, sections: secs.size, subjects: maps.size, name };
    }
    if (kind === 'subject') {
      if (!SLUG.test(id)) throw fail('invalid-argument', 'Unknown subject.');
      const ref = S(schoolId, 'subjects/' + id); const snap = await ref.get(); if (!snap.exists) return { ok: true, removed: 0 };
      const name = String(snap.data().name || id);
      const maps = await col('classSubjects').where('subjectId', '==', id).limit(200).get();
      if (!maps.empty) throw fail('failed-precondition', name + ' is used in ' + maps.size + ' class' + (maps.size === 1 ? '' : 'es') + '. Remove it from those classes in Class-subject mapping first. Nothing was changed.');
      if (await used('exams', 'subjectId', id)) throw fail('failed-precondition', name + ' has exams, so it cannot be removed. Nothing was changed.');
      await ref.delete(); await audit(schoolId, request.auth.uid, 'subjects', 'Subject "' + name + '" removed');
      return { ok: true, removed: 1, name };
    }
    if (kind === 'mapping') {
      const m = /^([a-z0-9][a-z0-9-]{0,19})_([a-z0-9][a-z0-9-]{0,29})$/.exec(id); if (!m) throw fail('invalid-argument', 'Unknown class subject.');
      const ref = S(schoolId, 'classSubjects/' + id); if (!(await ref.get()).exists) return { ok: true, removed: 0 };
      const ex = await col('exams').where('classId', '==', m[1]).where('subjectId', '==', m[2]).limit(1).get();
      if (!ex.empty) throw fail('failed-precondition', 'This class already has exams in this subject, so it cannot be removed. Nothing was changed.');
      await ref.delete(); await audit(schoolId, request.auth.uid, 'classSubjects', 'Subject ' + m[2] + ' removed from class ' + m[1]);
      return { ok: true, removed: 1 };
    }
    throw fail('invalid-argument', 'Choose a class, subject or class subject.');
  }
  // Batch 41: the Save button of Classes offered / Subject library (like the coaching centre: tick boxes, then one Save).
  // Adds the newly ticked ones and removes the unticked ones that nothing uses; reports the ones that could not be removed.
  const idOf = (text, max) => String(text || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '');
  async function academicApply(request) {
    const schoolId = await requireOwner(request); const d = request.data || {}; const kind = d.kind === 'subject' ? 'subject' : d.kind === 'class' ? 'class' : '';
    if (!kind) throw fail('invalid-argument', 'Choose classes or subjects.');
    const add = (Array.isArray(d.add) ? d.add : []).slice(0, 60); const drop = [...new Set((Array.isArray(d.remove) ? d.remove : []).map(String))].slice(0, 60);
    const coll = kind === 'class' ? 'classes' : 'subjects'; const max = kind === 'class' ? 20 : 30; const batch = db.batch(); const added = [];
    for (const x of add) {
      const name = clean(x && x.name, kind === 'class' ? 40 : 80); const id = idOf(name, max); if (!name || !id) continue;
      if (kind === 'class') { const order = naturalOrder(name) || Number(x.order); if (!Number.isInteger(order) || order < 1 || order > 100) throw fail('invalid-argument', 'The order of ' + name + ' must be a whole number from 1 to 100.'); batch.set(S(schoolId, 'classes/' + id), { name, order }); }
      else batch.set(S(schoolId, 'subjects/' + id), { name, code: clean(x.code, 12) });
      added.push(name);
    }
    if (kind === 'class') { // Batch 43: the usual classes get their natural display order (Nursery 1 … Class 12 = 15), so every list shows them the same way
      const now = await db.collection('schools/' + schoolId + '/classes').limit(200).get(); const addedIds = new Set(added.map((n) => idOf(n, 20)));
      for (const d2 of now.docs) { if (addedIds.has(d2.id)) continue; const o = naturalOrder(d2.data().name); if (o && Number(d2.data().order) !== o) batch.set(d2.ref, { name: String(d2.data().name), order: o }); } }
    if (added.length || kind === 'class') await batch.commit();
    if (added.length) await audit(schoolId, request.auth.uid, coll, added.length + ' ' + coll + ' added: ' + added.join(', ').slice(0, 150));
    const removed = []; const kept = [];
    for (const id of drop) {
      try { const r = await academicRemove({ ...request, data: { schoolId, kind, id } }); if (r.removed) removed.push(r.name || id); }
      catch (e) { kept.push(String(e.message || id).replace(' Nothing was changed.', '')); }
    }
    return { ok: true, added: added.length, removed: removed.length, kept };
  }

  // Batch 42: Class-subject mapping like the coaching centre. Sets the subjects of one or more classes:
  // mode 'replace' makes each class have exactly these subjects; 'merge' adds them and keeps the rest.
  // A subject that already has exams in a class is kept (reported back), so no exam loses its subject.
  async function mappingSet(request) {
    const schoolId = await requireOwner(request); const d = request.data || {}; const mode = d.mode === 'merge' ? 'merge' : 'replace';
    const classIds = [...new Set((Array.isArray(d.classIds) ? d.classIds : []).map(String))].filter((x) => CLASS_ID.test(x));
    const subjectIds = [...new Set((Array.isArray(d.subjectIds) ? d.subjectIds : []).map(String))].filter((x) => SLUG.test(x));
    if (!classIds.length) throw fail('invalid-argument', 'Choose at least one class.'); if (classIds.length > 60) throw fail('invalid-argument', 'Choose up to 60 classes at a time.');
    if (subjectIds.length > 25) throw fail('invalid-argument', 'A class can have up to 25 subjects.');
    const base = await subjectsAndClasses(schoolId); const cls = new Map(base.classes.map((c) => [c.id, c.name])); const subs = new Map(base.subjects.map((x) => [x.id, x.name]));
    if (classIds.some((c) => !cls.has(c))) throw fail('invalid-argument', 'One of the classes no longer exists. Reload and try again.');
    if (subjectIds.some((x) => !subs.has(x))) throw fail('invalid-argument', 'One of the subjects is not in the subject library any more. Reload and try again.');
    const batch = db.batch(); let added = 0; let removed = 0; const kept = [];
    for (const c of classIds) {
      const have = (await db.collection('schools/' + schoolId + '/classSubjects').where('classId', '==', c).get()).docs.map((x) => String(x.data().subjectId));
      const want = mode === 'merge' ? [...new Set([...have, ...subjectIds])] : subjectIds;
      if (want.length > 25) throw fail('invalid-argument', cls.get(c) + ' would have ' + want.length + ' subjects. A class can have up to 25.');
      for (const x of want) if (!have.includes(x)) { batch.set(S(schoolId, 'classSubjects/' + c + '_' + x), { classId: c, subjectId: x }); added += 1; }
      for (const x of have) if (!want.includes(x)) {
        const ex = await db.collection('schools/' + schoolId + '/exams').where('classId', '==', c).where('subjectId', '==', x).limit(1).get();
        if (!ex.empty) { kept.push((subs.get(x) || x) + ' in ' + cls.get(c) + ' (it has exams)'); continue; }
        batch.delete(S(schoolId, 'classSubjects/' + c + '_' + x)); removed += 1;
      }
    }
    if (added || removed) await batch.commit();
    await audit(schoolId, request.auth.uid, 'classSubjects', 'Subjects set for ' + classIds.map((c) => cls.get(c)).join(', ').slice(0, 120) + ' (' + mode + '): ' + added + ' added, ' + removed + ' removed');
    return { ok: true, added, removed, kept };
  }

  const ACTIONS = { get, templatesSave, templateApply, admissionSave, receiptGet, receiptSave, academicRemove, academicApply, mappingSet };
  async function handle(request) {
    const fn = ACTIONS[String((request.data || {}).action || '')]; if (!fn) throw fail('invalid-argument', 'Unknown action.');
    return fn(request);
  }
  return { handle, receiptLook };
}

module.exports = { naturalOrder, classRank, makeSchoolSetup, checkTemplates, checkAdmission, nextAdmissionNo, OPTIONAL_FIELDS, REQUIRABLE };
