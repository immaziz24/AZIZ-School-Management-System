// AZIZ test data: 8 teachers + 150 students (25 in each of Class 5 to 10) + 6 batches, all joined in January 2026.
// Paste into the Console (F12) of your signed-in /coaching page, press Enter. Run it ONCE. Everything is tagged "TEST DATA" in notes.
(async () => {
  if (window.__azizSeeded) { console.log('Already ran in this tab. Reload the page first if you really want to run it again.'); return; }
  window.__azizSeeded = true;
  const { app } = await import('/firebase-client.mjs?seed=' + Date.now());
  const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js');
  const gateway = httpsCallable(getFunctions(app, 'asia-south1'), 'institutionApi');
  const raw = async (fn, args) => (await gateway({ fn, args })).data;
  const mine = await raw('resolveMyInstitutions', {});
  const inst = (mine.institutions || []).find((i) => i.type === 'coaching') || (mine.institutions || [])[0];
  if (!inst) { console.log('No centre found. Open this page while signed in as the owner.'); return; }
  const tenantId = inst.tenantId; const api = (fn, a) => raw(fn, { tenantId, ...a });
  console.log('Centre:', inst.name, tenantId);

  const CLASSES = ['Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10'];
  const FEE = { 'Class 5': 600, 'Class 6': 700, 'Class 7': 800, 'Class 8': 900, 'Class 9': 1000, 'Class 10': 1200 };
  // 1. classes and class fees (existing settings are kept, only Class 8, 9, 10 and missing fees are added)
  try {
    const p = inst.profile || {}; const classes = [...new Set([...(p.classes || []), ...CLASSES])];
    const classFees = { ...(p.classFees || {}) }; for (const c of CLASSES) if (!classFees[c]) classFees[c] = FEE[c] * 100;
    await api('institutionProfileSave', { values: { classes, classFees } }); console.log('Classes and class fees saved.');
  } catch (e) { console.log('Classes step failed:', e.message); }

  // 2. teachers
  const T = [['Rakesh Kumar Sharma', 'Mathematics', 'M.Sc Mathematics', 12], ['Sunita Devi', 'English', 'M.A English', 9], ['Arjun Prasad Singh', 'Physics', 'M.Sc Physics', 8], ['Meera Banerjee', 'Chemistry', 'M.Sc Chemistry', 10],
    ['Imran Hussain', 'Biology', 'M.Sc Zoology', 6], ['Priyanka Das', 'Bengali', 'M.A Bengali', 7], ['Vikash Yadav', 'Social Science', 'M.A History', 11], ['Anita Kumari', 'Hindi', 'M.A Hindi', 5]];
  let tOk = 0;
  for (let i = 0; i < T.length; i++) {
    const [name, sub, deg, exp] = T[i]; const day = String(3 + i * 3).padStart(2, '0');
    try { await api('coachingTeacherSave', { values: { name, subjects: [sub], mobile: '98300' + String(10100 + i * 37).slice(-5), email: '', highestQualification: deg, experienceYears: String(exp), joiningDate: '2026-01-' + day, notes: 'TEST DATA', bed: i % 2 === 0 } }); tOk++; }
    catch (e) { console.log('Teacher failed:', name, e.message); }
  }
  console.log('Teachers added:', tOk, 'of', T.length);

  // 3. one batch for each class
  const batchOf = {};
  for (const c of CLASSES) {
    try { const r = await api('tuitionBatchSave', { values: { name: c + ' Morning', className: c, subjects: ['Mathematics', 'English', 'Science'], days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], startTime: '07:00', endTime: '09:00', fee: '' } }); batchOf[c] = r.batchId; }
    catch (e) { console.log('Batch failed:', c, e.message); }
  }
  console.log('Batches:', Object.keys(batchOf).length);

  // 4. students: 25 per class, joined between 1 and 31 January 2026
  const FIRST = ['Aarav', 'Ayaan', 'Rohan', 'Arnab', 'Sourav', 'Rahul', 'Imran', 'Sayan', 'Aditya', 'Kabir', 'Ankit', 'Debjit', 'Nikhil', 'Faisal', 'Rishi', 'Subham', 'Tanmay', 'Vivek', 'Zaid', 'Pritam',
    'Anika', 'Diya', 'Riya', 'Sneha', 'Ananya', 'Priya', 'Ishita', 'Sana', 'Moumita', 'Pooja', 'Tanisha', 'Nandini', 'Rupali', 'Ayesha', 'Kritika', 'Sweta', 'Mitali', 'Naina', 'Shreya', 'Zoya'];
  const LAST = ['Sen', 'Das', 'Roy', 'Sharma', 'Khan', 'Ghosh', 'Singh', 'Mondal', 'Paul', 'Yadav', 'Banerjee', 'Ansari', 'Gupta', 'Mukherjee', 'Kumar', 'Chowdhury', 'Saha', 'Mishra', 'Pal', 'Hossain'];
  const DAD = ['Ramesh', 'Suresh', 'Biswajit', 'Anwar', 'Dilip', 'Manoj', 'Pradip', 'Salim', 'Ajay', 'Gopal', 'Tapan', 'Rafiq', 'Sanjay', 'Kartik', 'Mahesh'];
  const jobs = []; let n = 0;
  for (const c of CLASSES) for (let k = 0; k < 25; k++, n++) {
    const first = FIRST[(n * 7 + k) % FIRST.length]; const last = LAST[(n * 3 + k * 5) % LAST.length]; const dad = DAD[(n + k) % DAD.length];
    jobs.push({ values: { name: first + ' ' + last, className: c, schoolName: 'Test Public School', guardianName: dad + ' ' + last, guardianMobile: '9' + String(830000000 + n * 7919).slice(0, 9), studentMobile: '',
      subjects: ['Mathematics', 'English', 'Science'], batchId: batchOf[c] || '', joiningDate: '2026-01-' + String(1 + (n * 5) % 31).padStart(2, '0'), joiningTime: '10:00', monthlyFee: String(FEE[c]), monthlyDiscount: k % 10 === 0 ? '100' : '0',
      admissionFee: '', openingBalance: '', dueDay: 10, address: 'Test address, Kolkata', notes: 'TEST DATA' } });
  }
  let ok = 0, bad = 0, i = 0;
  const worker = async () => { while (i < jobs.length) { const j = jobs[i++]; try { await api('tuitionStudentSave', j); ok++; } catch (e) { bad++; if (bad <= 5) console.log('Student failed:', j.values.name, e.message); } if ((ok + bad) % 25 === 0) console.log('Students done:', ok + bad, 'of', jobs.length); } };
  await Promise.all([worker(), worker(), worker(), worker()]);
  console.log('FINISHED. Teachers:', tOk, '· Students added:', ok, '· failed:', bad, '. Reload the page (Ctrl+F5).');
})();
