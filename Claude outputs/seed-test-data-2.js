// AZIZ test data, part 2: January to October fees for the 150 test students, payments and receipts across January to November,
// teacher salaries and payments, monthly expenses and some other income. Paste into the Console of your signed-in /coaching page. Run it ONCE.
// Safe to run after part 1. Every payment uses a fixed key, so if it stops halfway you can reload the page and run it again without double entries.
(async () => {
  if (window.__azizSeeded2) { console.log('Already ran in this tab. Reload the page first if you want to run it again.'); return; }
  window.__azizSeeded2 = true;
  const { app } = await import('/firebase-client.mjs?seed2=' + Date.now());
  const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js');
  const gateway = httpsCallable(getFunctions(app, 'asia-south1'), 'institutionApi');
  const mine = (await gateway({ fn: 'resolveMyInstitutions', args: {} })).data;
  const inst = (mine.institutions || []).find((i) => i.type === 'coaching') || (mine.institutions || [])[0];
  if (!inst) { console.log('No centre found. Open this page while signed in as the owner.'); return; }
  const tenantId = inst.tenantId; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const api = async (fn, a) => { for (let t = 0; ; t++) { try { return (await gateway({ fn, args: { tenantId, ...a } })).data; } catch (e) { const m = String(e.code || '') + String(e.message || ''); if (t < 4 && /aborted|unavailable|internal|deadline|exhausted/i.test(m) && !/resource-exhausted.*limit/i.test(m)) { await sleep(600 * (t + 1)); continue; } throw e; } } };
  console.log('Centre:', inst.name);
  const pool = async (items, n, fn) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } })); };
  const MONTHS = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'];
  const day = (cycle, d) => cycle + '-' + String(d).padStart(2, '0');
  const METHOD = ['cash', 'upi', 'cash', 'upi', 'bank', 'cash', 'cheque', 'upi'];

  // 1. monthly fees for January to October (the system creates them when a month is opened)
  for (const c of MONTHS) { try { await api('coachingFeesByBatch', { cycle: c }); } catch (e) { console.log('Fees for', c, 'failed:', e.message); } }
  try { const r = await api('coachingFeesByClass', { cycle: '2026-01' }); console.log('January fees now cover', r.totals.students, 'students.'); } catch (e) { console.log('Check failed:', e.message); }

  // 2. the test students
  let all = []; for (let p = 1; ; p++) { const r = await api('tuitionStudentList', { status: 'active', page: p }); all = all.concat(r.items); if (p >= r.pages) break; }
  const kids = all.filter((s) => s.notes === 'TEST DATA' && String(s.joiningDate).startsWith('2026-01')).sort((a, b) => (a.id < b.id ? -1 : 1));
  console.log('Test students found:', kids.length);

  // 3. fee payments: about half pay every month, the rest fall behind by different amounts
  let pOk = 0, pBad = 0;
  await pool(kids, 3, async (s, i) => {
    const net = (s.monthlyFeePaise || 0) - (s.monthlyDiscountPaise || 0); if (net <= 0) return; const g = i % 20;
    const through = g <= 9 ? 10 : g <= 12 ? 8 : g <= 15 ? 6 : g <= 17 ? 3 : g === 18 ? 0 : 7;
    const jobs = []; for (let m = 0; m < through; m += 3) { const end = Math.min(m + 3, through); jobs.push({ cycle: MONTHS[end - 1], months: end - m }); }
    let n = 0; const rec = async (amountPaise, paidOn) => { n++; try { await api('tuitionPaymentRecord', { studentId: s.id, amount: String(amountPaise / 100), method: METHOD[(i + n) % METHOD.length], paidOn, reference: (METHOD[(i + n) % METHOD.length] === 'upi' ? 'UPI' + (400000 + i * 31 + n) : ''), note: 'TEST DATA', idempotencyKey: 'seed2-' + s.id + '-' + n }); pOk++; } catch (e) { pBad++; if (pBad <= 5) console.log('Payment failed:', s.name, e.message); } };
    for (const j of jobs) await rec(net * j.months, day(j.cycle, 3 + ((i * 7) % 24)));
    if (g === 19) await rec(Math.round(net / 2), day('2026-08', 20));
    if (g <= 6) await rec(net, day('2026-11', 2 + g * 3)); else if (g <= 8) await rec(Math.round(net / 2), day('2026-11', 12 + g));
    if ((i + 1) % 25 === 0) console.log('Fee payments: students done', i + 1, 'of', kids.length, '· payments', pOk);
  });
  console.log('Fee payments recorded:', pOk, '· failed:', pBad);

  // 4. teacher salaries
  const SAL = { 'Rakesh Kumar Sharma': 18000, 'Sunita Devi': 15000, 'Arjun Prasad Singh': 16000, 'Meera Banerjee': 17000, 'Imran Hussain': 14000, 'Priyanka Das': 13000, 'Vikash Yadav': 15500, 'Anita Kumari': 12000 };
  try {
    const tl = await api('coachingTeacherList', {}); const teachers = (tl.items || tl.teachers || []).filter((t) => SAL[t.name]); let sOk = 0, sBad = 0;
    for (const t of teachers) { const id = t.id || t.teacherId; try { await api('coachingSalarySet', { teacherId: id, monthlySalary: String(SAL[t.name]), fromCycle: '2026-01' }); } catch (e) { sBad++; console.log('Salary set failed:', t.name, e.message); continue; }
      let k = 0; for (let m = 0; m < MONTHS.length - (t.name.length % 3 === 0 ? 2 : 0); m++) { k++; const nextC = m < 9 ? MONTHS[m + 1] : '2026-11';
        try { await api('coachingSalaryPay', { teacherId: id, amount: String(SAL[t.name]), method: k % 2 ? 'bank' : 'upi', paidOn: day(nextC, 3), cycle: MONTHS[m], note: 'TEST DATA', idempotencyKey: 'seed2-sal-' + id + '-' + MONTHS[m] }); sOk++; } catch (e) { sBad++; if (sBad <= 4) console.log('Salary payment failed:', t.name, MONTHS[m], e.message); } } }
    console.log('Salaries paid:', sOk, '· failed:', sBad);
  } catch (e) { console.log('Salary step skipped:', e.message, '(the new server functions may not be deployed yet)'); }

  // 5. expenses and other income
  try {
    const exp = []; const all11 = [...MONTHS, '2026-11'];
    all11.forEach((c, m) => { exp.push(['Rent', 'Centre rent', 25000, 'Mr. Landlord', 'bank', day(c, 3)]); exp.push(['Electricity', 'Electricity bill', 3200 + (m * 370) % 1900, 'CESC', 'upi', day(c, 12)]); exp.push(['Internet', 'Broadband', 1180, 'Airtel', 'upi', day(c, 8)]);
      if (m % 2 === 0) exp.push(['Stationery', 'Chalk, markers and registers', 1800 + m * 90, 'Local shop', 'cash', day(c, 15)]); if (m % 4 === 1) exp.push(['Marketing', 'Pamphlets and banner', 4500, 'Print House', 'cash', day(c, 18)]); if (m % 3 === 2) exp.push(['Maintenance', 'Fan and light repair', 1350, 'Electrician', 'cash', day(c, 20)]); });
    let eOk = 0; await pool(exp.map((e, k) => ({ e, k })), 3, async ({ e, k }) => { try { await api('coachingExpenseAdd', { category: e[0], title: e[1], amount: String(e[2]), party: e[3], method: e[4], date: e[5], note: 'TEST DATA', idempotencyKey: 'seed2-exp-' + k }); eOk++; } catch (er) { if (eOk < 2) console.log('Expense failed:', e[1], er.message); } });
    const inc = [['Study material', 'Practice books sold', 3600, 'Students', 'cash', '2026-02-14'], ['Workshop', 'Maths workshop', 6000, '12 students', 'upi', '2026-04-20'], ['Late fee', 'Late fee collected', 900, 'Parents', 'cash', '2026-05-30'], ['Donation', 'Donation from parent', 5000, 'Mr. Banerjee', 'upi', '2026-07-09'],
      ['Hall rent', 'Hall given for a seminar', 4000, 'Local club', 'bank', '2026-09-12'], ['Workshop', 'Science workshop', 7500, '15 students', 'upi', '2026-10-25'], ['Study material', 'Notes and guides', 2800, 'Students', 'cash', '2026-11-10']]; let iOk = 0;
    for (const [k, e] of inc.entries()) { try { await api('coachingIncomeAdd', { category: e[0], title: e[1], amount: String(e[2]), party: e[3], method: e[4], date: e[5], note: 'TEST DATA', idempotencyKey: 'seed2-inc-' + k }); iOk++; } catch (er) { console.log('Income failed:', e[1], er.message); } }
    console.log('Expenses added:', eOk, 'of', exp.length, '· other income:', iOk, 'of', inc.length);
  } catch (e) { console.log('Expense step skipped:', e.message); }
  console.log('FINISHED. Reload the page (Ctrl+F5) and look at Fees & Finance, Daily Register, Profit & Loss, Expenses and Audit History.');
})();
