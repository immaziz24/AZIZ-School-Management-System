'use strict';
// Phase 07: easy onboarding. Import existing students and their old dues from a file (CSV, which Excel saves), check everything first (preview),
// then import only the good rows. The same import ID can never run twice. Identical names alone are NOT duplicates: a duplicate needs the same student ID,
// or the same name with the same guardian phone. Old dues are tied to a session and a balance date, and reconciled against the file total afterwards.
const crypto = require('crypto');
const MAX_ROWS = 300;
const STUDENT_COLUMNS = ['name', 'className', 'guardianName', 'guardianMobile', 'studentMobile', 'gender', 'schoolName', 'address', 'subjects', 'joiningDate', 'monthlyFee', 'dueDay', 'batchName', 'status', 'notes', 'previousDues', 'duesSession', 'duesAsOf'];
const DUES_COLUMNS = ['studentId', 'name', 'guardianMobile', 'duesSession', 'amount', 'asOf', 'note'];
const nameKey = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const phoneKey = (s) => String(s || '').replace(/\D/g, '').slice(-10);
const hash = (s, n) => crypto.createHash('sha1').update(s).digest('hex').slice(0, n).toUpperCase();
// Dates may come as 2026-04-10, 10-04-2026 or 10/04/2026 (Excel). Anything else is an error, never a guess.
function parseDate(v, validDate) {
  const s = String(v == null ? '' : v).trim(); let m;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) { /* ok */ } else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s))) m = [0, m[3], m[2], m[1]]; else return '';
  const iso = m[1] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[3]).padStart(2, '0'); return validDate(iso) ? iso : '';
}
const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

function makeMigration({ db, HttpsError, Timestamp, FieldValue, text, validDate, todayIST, newId, checkStudent, studentFields, cycleOf, rupeesToPaise, openingAdd, studentIdRe }) {
  const bad = (m) => new HttpsError('invalid-argument', m);
  const loadRefs = async (ctx) => {
    const [st, ss, bt] = await Promise.all([ctx.col('students').limit(3000).get(), ctx.col('sessions').limit(80).get(), ctx.col('batches').limit(300).get()]);
    return { students: st.docs.map((d) => ({ id: d.id, ...d.data() })), sessions: ss.docs.map((d) => ({ id: d.id, ...d.data() })), batches: bt.docs.map((d) => ({ id: d.id, ...d.data() })) };
  };
  const duesFor = (r, refs, errors, today, prefix) => { // previous dues given on a row
    const raw = String(r[prefix.amount] == null ? '' : r[prefix.amount]).trim(); if (!raw) return null; const paise = rupeesToPaise(raw);
    if (paise === null || paise <= 0) { errors.push('Old dues must be an amount in rupees, more than 0.'); return null; }
    const sname = clip(r[prefix.session], 40); let session = null;
    if (sname) { session = refs.sessions.find((x) => nameKey(x.name) === nameKey(sname)); if (!session) { errors.push('Session "' + sname + '" is not one of your sessions. Create it in Sessions first.'); return null; } }
    let asOf = today; if (String(r[prefix.asOf] || '').trim()) { asOf = parseDate(r[prefix.asOf], validDate); if (!asOf) { errors.push('The balance date must look like 31-03-2026.'); return null; } if (asOf > today) { errors.push('The balance date cannot be in the future.'); return null; } }
    return { paise, sessionId: session ? session.id : '', sessionName: session ? session.name : '', asOf };
  };

  // Check every row. Writes nothing.
  async function check(ctx, data) {
    const kind = data.kind === 'dues' ? 'dues' : 'students'; const mode = data.mode === 'new' ? 'new' : 'existing'; const raw = Array.isArray(data.rows) ? data.rows : [];
    if (!raw.length) throw bad('The file has no rows.'); if (raw.length > MAX_ROWS) throw bad('Import up to ' + MAX_ROWS + ' rows at a time. Split the file and import the parts one by one.');
    const today = todayIST(); const refs = await loadRefs(ctx); const seen = new Map(); const out = []; const byPhoneName = new Map(); const byId = new Map(refs.students.map((s) => [s.id, s]));
    for (const s of refs.students) { const k = nameKey(s.name) + '|' + phoneKey(s.guardianMobile); if (!byPhoneName.has(k)) byPhoneName.set(k, []); byPhoneName.get(k).push(s); }
    raw.forEach((r0, i) => {
      const n = i + 1; const r = r0 && typeof r0 === 'object' ? r0 : {}; const errors = []; const row = { n, status: 'ok', errors, dup: null };
      if (kind === 'students') {
        const v = { name: clip(r.name, 80), className: clip(r.className, 40), schoolName: clip(r.schoolName, 100), guardianName: clip(r.guardianName, 80), guardianMobile: clip(r.guardianMobile, 20), studentMobile: clip(r.studentMobile, 20), address: clip(r.address, 200), notes: clip(r.notes, 300),
          subjects: clip(r.subjects, 300).split(/[,;|]/).map((x) => x.trim()).filter(Boolean), gender: nameKey(r.gender), monthlyFee: clip(r.monthlyFee, 12), dueDay: clip(r.dueDay, 3) || '1', status: nameKey(r.status) === 'inactive' ? 'inactive' : 'active', joiningDate: mode === 'new' ? today : parseDate(r.joiningDate, validDate) };
        if (mode === 'existing' && !v.joiningDate) errors.push('Enter the original joining date like 15-06-2024.'); else if (v.joiningDate > today) errors.push('The joining date cannot be in the future.');
        const bn = clip(r.batchName, 60); if (bn) { const b = refs.batches.find((x) => nameKey(x.name) === nameKey(bn) && x.status === 'active'); if (!b) errors.push('Batch "' + bn + '" is not one of your active batches.'); else v.batchId = b.id; }
        const ck = checkStudent(v, today); if (!ck.ok) for (const m of Object.values(ck.errors)) errors.push(m);
        const dues = mode === 'existing' || String(r.previousDues || '').trim() ? duesFor(r, refs, errors, today, { amount: 'previousDues', session: 'duesSession', asOf: 'duesAsOf' }) : null;
        if (!errors.length) { row.clean = ck.clean; row.clean.openingBalancePaise = 0; row.clean.admissionFeePaise = 0; if (mode === 'existing') row.clean.feeStartCycle = cycleOf(today); row.dues = dues; row.name = ck.clean.name; row.className = ck.clean.className; }
        else { row.name = clip(r.name, 80); row.className = clip(r.className, 40); }
        const given = clip(r.studentId, 30); let dup = null;
        if (given) { if (!studentIdRe.test(given)) errors.push('The student ID is not valid.'); else if (byId.has(given)) dup = byId.get(given); }
        if (!dup && !errors.length) { const k = nameKey(row.name) + '|' + phoneKey(row.clean.guardianMobile); const found = byPhoneName.get(k); if (found && found.length) dup = found[0];
          if (!dup && seen.has(k)) dup = { id: 'row ' + seen.get(k), name: row.name, inFile: true }; if (!seen.has(k)) seen.set(k, n); }
        if (dup && !errors.length) { row.status = 'duplicate'; row.dup = { id: dup.id, name: dup.name, className: dup.className || '', inFile: !!dup.inFile }; }
      } else {
        const prefix = { amount: 'amount', session: 'duesSession', asOf: 'asOf' }; const dues = duesFor({ ...r, amount: r.amount }, refs, errors, today, prefix); if (!errors.length && !dues) errors.push('Enter the amount owed.');
        let st = null; const given = clip(r.studentId, 30);
        if (given) { if (!studentIdRe.test(given) || !byId.has(given)) errors.push('No student has the ID ' + given + '.'); else st = byId.get(given); }
        else if (clip(r.name, 80) && phoneKey(r.guardianMobile)) { const f = byPhoneName.get(nameKey(r.name) + '|' + phoneKey(r.guardianMobile)) || []; if (f.length === 1) st = f[0]; else errors.push(f.length ? 'More than one student matches. Use the student ID.' : 'No student with this name and guardian phone. Import the student first.'); }
        else errors.push('Give the student ID, or the name and guardian phone.');
        if (st) { row.studentId = st.id; row.name = st.name; row.className = st.className || ''; if (st.status === 'archived') errors.push('This student is archived.'); }
        row.dues = dues; if (!errors.length) { const k = row.studentId + '|' + dues.sessionId; if (seen.has(k)) { row.status = 'duplicate'; row.dup = { id: row.studentId, name: row.name, inFile: true }; } seen.set(k, n); }
      }
      if (errors.length) row.status = 'error'; out.push(row);
    });
    const sum = (f) => out.filter(f).reduce((a, x) => a + ((x.dues && x.dues.paise) || 0), 0);
    const duesOf = (r0) => { const v = (kind === 'students' ? r0.previousDues : r0.amount); const p = String(v == null ? '' : v).trim() ? rupeesToPaise(String(v).trim()) : 0; return p && p > 0 ? p : 0; };
    const summary = { kind, mode, total: out.length, ok: out.filter((x) => x.status === 'ok').length, duplicate: out.filter((x) => x.status === 'duplicate').length, error: out.filter((x) => x.status === 'error').length,
      fileDuesPaise: raw.reduce((a, r0) => a + duesOf(r0 || {}), 0), acceptedDuesPaise: sum((x) => x.status === 'ok') };
    summary.notImportedDuesPaise = summary.fileDuesPaise - summary.acceptedDuesPaise; return { out, summary, refs, today };
  }
  const brief = (row) => ({ n: row.n, status: row.status, name: row.name || '', className: row.className || '', errors: row.errors, dup: row.dup, duesPaise: (row.dues && row.dues.paise) || 0, duesSession: (row.dues && row.dues.sessionName) || '' });

  return {
    // 074: dry run. Nothing is saved.
    async preview(ctx, data) { const r = await check(ctx, data); return { summary: r.summary, rows: r.out.map(brief) }; },
    // 070/072: import the good rows. The same importId is never run twice.
    async commit(ctx, data) {
      const key = text(data.importId, 64); if (!/^[A-Za-z0-9-]{8,64}$/.test(key)) throw bad('Missing import ID. Reload the page and try again.');
      const importId = 'IM-' + hash(ctx.tenantId + '|' + key, 16); const iref = ctx.doc('imports/' + importId); const prior = await iref.get();
      if (prior.exists) return { ok: true, duplicate: true, importId, summary: prior.data().summary, rows: prior.data().rows };
      const r = await check(ctx, data); const today = r.today; const now = Timestamp.now(); const results = [];
      const wanted = r.out.filter((x) => x.status === 'ok'); const kind = r.summary.kind;
      if (kind === 'students') { const inst = (await ctx.ref.get()).data() || {}; const u = inst.usage || {}; const limit = (inst.limits || {}).activeStudents || 0; const adding = wanted.filter((x) => x.clean.status === 'active').length;
        if ((u.activeStudents || 0) + adding > limit) throw new HttpsError('resource-exhausted', 'This file would add ' + adding + ' active students, but your plan allows ' + limit + ' (you have ' + (u.activeStudents || 0) + '). Remove some rows or import them as inactive.'); }
      for (const row of r.out) {
        if (row.status !== 'ok') { results.push({ n: row.n, status: row.status, name: row.name || '', reason: row.errors.join(' ') || (row.dup ? 'Already exists: ' + row.dup.name + ' (' + row.dup.id + ')' : '') }); continue; }
        try {
          let studentId = row.studentId; let created = false;
          if (kind === 'students') {
            studentId = 'ST-' + hash(ctx.tenantId + '|' + importId + '|' + row.n, 12); const c = row.clean; const sRef = ctx.doc('students/' + studentId);
            await db.runTransaction(async (tx) => { const [inst, found] = await Promise.all([tx.get(ctx.ref), tx.get(sRef)]); if (found.exists) return;
              tx.create(sRef, { ...studentFields(c, now), feePlan: [{ from: c.feeStartCycle || cycleOf(c.joiningDate), monthlyFeePaise: c.monthlyFeePaise, dueDay: c.dueDay }], status: c.status, createdAt: now, createdBy: ctx.uid, importId, source: 'import' });
              if (c.status === 'active') tx.update(ctx.ref, { 'usage.activeStudents': FieldValue.increment(1) }); created = true; });
          }
          let chargeId = ''; let booked = 0;
          if (row.dues) { const res = await openingAdd(ctx, { studentId, sessionId: row.dues.sessionId, amount: String(row.dues.paise / 100), asOf: row.dues.asOf, note: 'Imported ' + importId });
            chargeId = res.chargeId; if (!res.duplicate) { await ctx.doc('feeCharges/' + chargeId).update({ importId }); booked = row.dues.paise; } else { const c0 = await ctx.doc('feeCharges/' + chargeId).get(); booked = c0.exists ? c0.data().originalAmountPaise ?? c0.data().amountPaise : 0; } }
          results.push({ n: row.n, status: 'imported', name: row.name, studentId, created, chargeId, expectedPaise: row.dues ? row.dues.paise : 0, bookedPaise: booked, reason: row.dues && booked !== row.dues.paise ? 'This student already had an opening balance for that session, so the file amount was not added.' : '' });
        } catch (e) { results.push({ n: row.n, status: 'error', name: row.name, reason: 'Could not save this row: ' + String((e && e.message) || e).slice(0, 120) }); }
      }
      const imported = results.filter((x) => x.status === 'imported'); const summary = { ...r.summary, imported: imported.length, createdStudents: imported.filter((x) => x.created).length, failed: results.filter((x) => x.status === 'error').length + 0, importedDuesPaise: imported.reduce((a, x) => a + x.bookedPaise, 0), date: today };
      await iref.create({ summary, rows: results, kind, mode: r.summary.mode, by: ctx.uid, createdAt: now });
      await ctx.doc('audit/' + newId('A')).create({ actor: ctx.uid, action: 'import-committed', importId, imported: imported.length, rejected: results.length - imported.length, at: now });
      return { ok: true, duplicate: false, importId, summary, rows: results };
    },
    // 076: compare the file's dues with what is actually booked now.
    async reconcile(ctx, data) {
      const importId = text(data.importId, 30); if (!/^IM-[A-F0-9]{16}$/.test(importId)) throw bad('Choose an import.'); const d = await ctx.doc('imports/' + importId).get(); if (!d.exists) throw new HttpsError('not-found', 'Unknown import.');
      const im = d.data(); const lines = []; let booked = 0; let expected = 0;
      for (const r of im.rows.filter((x) => x.status === 'imported' && x.chargeId)) { const c = await ctx.doc('feeCharges/' + r.chargeId).get(); const amt = c.exists ? (c.data().originalAmountPaise ?? c.data().amountPaise) : 0; const bal = c.exists ? c.data().balancePaise : 0;
        booked += amt; expected += r.expectedPaise; lines.push({ n: r.n, name: r.name, expectedPaise: r.expectedPaise, bookedPaise: amt, balancePaise: bal, match: amt === r.expectedPaise }); }
      const s = im.summary; const rejected = s.notImportedDuesPaise;
      return { importId, date: s.date, fileDuesPaise: s.fileDuesPaise, acceptedDuesPaise: s.acceptedDuesPaise, rejectedDuesPaise: rejected, bookedPaise: booked, differencePaise: expected - booked, balanced: expected === booked && s.acceptedDuesPaise === expected, lines, mismatches: lines.filter((x) => !x.match).length, summary: s };
    },
    async list(ctx) { const q = await ctx.col('imports').limit(100).get(); return { items: q.docs.map((d) => ({ id: d.id, ...d.data().summary, kind: d.data().kind, at: d.data().createdAt && d.data().createdAt.toMillis ? d.data().createdAt.toMillis() : 0 })).sort((a, b) => b.at - a.at) }; },
  };
}
module.exports = { makeMigration, parseDate, STUDENT_COLUMNS, DUES_COLUMNS, MAX_ROWS };
