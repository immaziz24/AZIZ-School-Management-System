// Promotion Centre for tuition and coaching owners: promote, repeat, graduate, transfer, and correct with a history.
// Nothing is applied until the owner has seen the preview and pressed Confirm. Confirmations are drawn on the page.
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const rupees = (p) => '₹' + ((p || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const say = (e) => String((e && (e.message || (e.details && e.details.message))) || 'Something went wrong. Please try again.').replace(/^functions\//, '');
const KIND = { promote: 'Promote to next class', repeat: 'Repeat the same class', graduate: 'Graduate (course completed)', 'not-continuing': 'Not continuing' };
const WORD = { promote: 'Promoted', repeat: 'Repeating', graduate: 'Graduated', 'not-continuing': 'Not continuing', transfer: 'Transferred' };
// Class 5 -> Class 6, Class 10 -> Class 11. Anything without a number is left for the owner to type.
const nextClass = (n) => (/\d+(?!.*\d)/.test(n) ? n.replace(/(\d+)(?!.*\d)/, (m) => String(Number(m) + 1)) : '');
const cell = 'padding:.35rem .5rem;border-bottom:1px solid #8883;text-align:left;vertical-align:top';

export function mountPromotion({ body, inst, call }) {
  const tenantId = inst.tenantId; const api = (n, d) => call(n, { tenantId, ...(d || {}) });
  const root = el('div', { class: 'promotion' }); body.append(root);
  const S = { tab: 'centre', sessions: [], current: '', from: '', to: '', centre: null, batches: [], students: [], cls: '', picked: new Set(), kind: 'promote', toClass: '', toBatch: '__keep', subjects: '', feeMode: 'auto', fee: '', preview: null, msg: '', bad: false, hist: null, ask: '', busy: false,
    tCls: '', tFromBatch: '', tToClass: '', tToBatch: '__keep', tSubjects: '', tIds: new Set(), tStudents: [] };
  const note = (t, bad) => el('p', { role: 'status', 'aria-live': 'polite', style: 'min-height:1.2em;margin:.4rem 0;color:' + (bad ? '#b00020' : '#2e7d32') }, t);
  const flash = (t, bad) => { S.msg = t; S.bad = !!bad; draw(); };
  const guard = async (fn) => { S.busy = true; draw(); try { await fn(); } catch (e) { S.msg = say(e); S.bad = true; } S.busy = false; draw(); };

  async function boot() {
    try {
      const l = await api('tuitionSessionList'); S.sessions = l.items; S.current = l.currentSessionId || '';
      if (!l.items.length) { draw(); return; }
      const cur = l.items.find((s) => s.id === S.current) || l.items[0]; S.from = cur.id;
      const next = [...l.items].filter((s) => s.status === 'open' && s.startDate > cur.startDate).sort((a, b) => (a.startDate < b.startDate ? -1 : 1))[0]; S.to = next ? next.id : '';
      S.batches = (await api('tuitionBatchList')).items || []; await loadCentre();
    } catch (e) { S.msg = say(e); S.bad = true; draw(); }
  }
  const loadHist = () => guard(async () => { S.hist = (await api('tuitionPromotionHistory', {})).items; });
  async function loadCentre() { S.centre = await api('tuitionPromotionCentre', { fromSessionId: S.from }); draw(); }
  async function loadStudents(className, key) {
    const out = []; for (let p = 1; p <= 20; p++) { const r = await api('tuitionStudentList', { status: 'all', className, page: p }); out.push(...r.items.filter((s) => s.status === 'active' || s.status === 'inactive')); if (p >= r.pages) break; }
    return out;
  }
  async function chooseClass(name) { S.cls = name; S.preview = null; S.ask = ''; S.students = name ? await loadStudents(name) : []; S.picked = new Set(S.students.map((s) => s.id)); S.toClass = nextClass(name); draw(); }

  const sel = (opts, value, onchange, id) => { const s = el('select', { ...(id ? { id } : {}) }, opts.map(([v, t]) => el('option', { value: v, ...(v === value ? { selected: 'selected' } : {}) }, t))); s.addEventListener('change', () => onchange(s.value)); return s; };
  const field = (label, input) => el('label', { style: 'display:block;margin:.4rem 0' }, el('span', { style: 'display:block;font-size:.9em;opacity:.85' }, label), input);
  const batchOpts = (keepLabel) => [['__keep', keepLabel], ['', 'No batch'], ...S.batches.map((b) => [b.id, b.name])];
  const sessOpts = (blank) => [...(blank ? [['', blank]] : []), ...S.sessions.map((s) => [s.id, s.name + (s.status === 'closed' ? ' (closed)' : '')])];
  const subjectsOf = (str) => (str.trim() ? str.split(',').map((x) => x.trim()).filter(Boolean) : undefined);
  const batchVal = (v) => (v === '__keep' ? undefined : v);
  const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

  function table(rows) {
    const head = ['Student', 'Class', 'Batch', 'Monthly fee', 'Dues kept', 'Result'].map((t) => el('th', { style: cell }, t));
    const bn = (id) => (S.batches.find((b) => b.id === id) || {}).name || (id ? id : '—');
    return el('div', { style: 'overflow:auto;max-height:340px;margin:.5rem 0' }, el('table', { style: 'border-collapse:collapse;width:100%;min-width:560px' }, el('thead', {}, el('tr', {}, head)), el('tbody', {}, rows.map((r) => el('tr', {},
      el('td', { style: cell }, r.name, el('div', { style: 'font-size:.8em;opacity:.7' }, r.studentId)), el('td', { style: cell }, r.fromClass === r.toClass ? r.fromClass : r.fromClass + ' → ' + r.toClass), el('td', { style: cell }, r.fromBatchId === r.toBatchId ? bn(r.fromBatchId) : bn(r.fromBatchId) + ' → ' + bn(r.toBatchId)),
      el('td', { style: cell }, r.feeFrom ? rupees(r.fromFeePaise) + ' → ' + rupees(r.toFeePaise) + ' from ' + r.feeFrom : rupees(r.fromFeePaise)), el('td', { style: cell }, rupees(r.outstandingPaise)),
      el('td', { style: cell + ';color:' + (r.skip ? '#b00020' : 'inherit') }, r.skip || 'Will change'))))));
  }
  function previewBox(pv, onApply, label) {
    if (!pv) return null;
    return el('div', { style: 'border:1px solid #b8892b;border-radius:10px;padding:.7rem 1rem;margin:.8rem 0' }, el('b', {}, 'Preview. Nothing is saved yet.'),
      el('p', { style: 'margin:.3rem 0' }, pv.willChange + ' will change, ' + pv.skipped + ' skipped. Outstanding dues of ' + rupees(pv.outstandingPaise) + ' stay exactly as they are.'), table(pv.rows),
      pv.willChange ? el('div', { style: 'display:flex;gap:.5rem' }, el('button', { type: 'button', class: 'gold', disabled: S.busy, onclick: onApply }, label), el('button', { type: 'button', onclick: () => { S.preview = null; draw(); } }, 'Cancel')) : null);
  }
  const countCards = (c) => el('div', { style: 'display:flex;gap:.7rem;flex-wrap:wrap;margin:.6rem 0' }, [['Eligible', c.eligible], ['Promoted', c.promoted], ['Repeating', c.repeated], ['Graduated', c.graduated], ['Not continuing', c.notContinuing], ['Pending', c.pending]].map(([k, v]) =>
    el('div', { style: 'border:1px solid #8884;border-radius:10px;padding:.6rem .8rem;min-width:110px' }, el('div', { style: 'font-size:.85em;opacity:.8' }, k), el('div', { style: 'font-size:1.3em;font-weight:600' }, String(v)))));

  function centreTab() {
    const c = S.centre; const kids = [];
    kids.push(el('div', { style: 'display:flex;gap:1rem;flex-wrap:wrap' }, field('From session', sel(sessOpts(), S.from, async (v) => { S.from = v; S.preview = null; S.cls = ''; S.students = []; guard(loadCentre); })), field('Into session', sel(sessOpts('Choose…'), S.to, (v) => { S.to = v; S.preview = null; draw(); }))));
    if (!c) return kids;
    kids.push(countCards(c));
    kids.push(el('div', { style: 'overflow:auto' }, el('table', { style: 'border-collapse:collapse;min-width:480px' }, el('thead', {}, el('tr', {}, ['Class', 'Students', 'Promoted', 'Repeating', 'Graduated', 'Not continuing', 'Pending', ''].map((t) => el('th', { style: cell }, t)))),
      el('tbody', {}, c.classes.map((r) => el('tr', {}, [r.className, r.students, r.promoted, r.repeated, r.graduated, r.notContinuing, r.pending].map((v) => el('td', { style: cell }, String(v))), el('td', { style: cell }, el('button', { type: 'button', onclick: () => guard(() => chooseClass(r.className)) }, 'Decide'))))))));
    if (S.cls) kids.push(decideForm());
    return kids;
  }
  function decideForm() {
    const classes = S.centre.classes.map((r) => r.className); const need = S.kind === 'promote' || S.kind === 'repeat';
    const list = el('div', { style: 'max-height:200px;overflow:auto;border:1px solid #8883;border-radius:8px;padding:.4rem .6rem' }, S.students.map((s) => { const cb = el('input', { type: 'checkbox', ...(S.picked.has(s.id) ? { checked: 'checked' } : {}) }); cb.addEventListener('change', () => { cb.checked ? S.picked.add(s.id) : S.picked.delete(s.id); S.preview = null; S.ask = ''; draw(); }); return el('label', { style: 'display:block' }, cb, ' ', s.name + ' · ' + (s.guardianName || '') + ' ' + (s.guardianMobile || '')); }));
    const doPreview = () => guard(async () => { S.preview = await api('tuitionPromotionPreview', compact({ fromSessionId: S.from, toSessionId: need ? S.to : undefined, kind: S.kind, studentIds: [...S.picked], toClass: S.kind === 'promote' ? S.toClass : undefined, toBatchId: need ? batchVal(S.toBatch) : undefined, subjects: need ? subjectsOf(S.subjects) : undefined, feeMode: need ? S.feeMode : undefined, fee: S.feeMode === 'custom' ? S.fee : undefined })); S.msg = ''; });
    const doApply = () => guard(async () => { const r = await api('tuitionPromotionApply', compact({ fromSessionId: S.from, toSessionId: need ? S.to : undefined, kind: S.kind, studentIds: [...S.picked], toClass: S.kind === 'promote' ? S.toClass : undefined, toBatchId: need ? batchVal(S.toBatch) : undefined, subjects: need ? subjectsOf(S.subjects) : undefined, feeMode: need ? S.feeMode : undefined, fee: S.feeMode === 'custom' ? S.fee : undefined }));
      S.preview = null; S.cls = ''; S.msg = r.done + ' students saved. ' + (r.skipped.length + r.duplicates) + ' skipped.' + (r.failed.length ? ' Could not save ' + r.failed.length + ': ' + r.failed[0].reason : ''); S.bad = r.failed.length > 0; await loadCentre(); });
    const toClassIn = el('input', { value: S.toClass, list: 'pm-classes', maxlength: '40' }); toClassIn.addEventListener('input', () => { S.toClass = toClassIn.value; S.preview = null; });
    const subjIn = el('input', { value: S.subjects, placeholder: 'Leave empty to keep the same subjects' }); subjIn.addEventListener('input', () => { S.subjects = subjIn.value; S.preview = null; });
    const feeIn = el('input', { value: S.fee, inputmode: 'decimal', placeholder: 'Monthly fee in rupees' }); feeIn.addEventListener('input', () => { S.fee = feeIn.value; S.preview = null; });
    return el('div', { style: 'border:1px solid #8884;border-radius:10px;padding:.8rem 1rem;margin:.8rem 0;max-width:640px' }, el('b', {}, 'Decide for ' + S.cls + ' (' + S.picked.size + ' of ' + S.students.length + ' selected)'), list,
      field('What should happen?', sel(Object.entries(KIND), S.kind, (v) => { S.kind = v; S.preview = null; draw(); })),
      need && !S.to ? note('Choose the new session above first.', true) : null,
      S.kind === 'promote' ? field('New class', el('span', {}, toClassIn, el('datalist', { id: 'pm-classes' }, classes.map((x) => el('option', { value: x }))))) : null,
      need ? field('Batch', sel(batchOpts('Keep the current batch'), S.toBatch, (v) => { S.toBatch = v; S.preview = null; })) : null, need ? field('Subjects', subjIn) : null,
      need ? field('Fee from the new session', sel([['auto', 'Use the class fee set in Settings (or batch fee)'], ['keep', 'Keep the same fee'], ['custom', 'Type a new fee']], S.feeMode, (v) => { S.feeMode = v; S.preview = null; draw(); })) : null, need && S.feeMode === 'custom' ? field('New monthly fee', feeIn) : null,
      el('button', { type: 'button', class: 'gold', disabled: S.busy || !S.picked.size, onclick: doPreview }, 'Preview'), previewBox(S.preview, doApply, 'Confirm and apply'));
  }

  function transferTab() {
    const classes = (S.centre ? S.centre.classes : []).map((r) => r.className);
    const subjIn = el('input', { value: S.tSubjects, placeholder: 'Leave empty to keep the same subjects' }); subjIn.addEventListener('input', () => { S.tSubjects = subjIn.value; S.preview = null; });
    const toClassIn = el('input', { value: S.tToClass, list: 'pm-classes2', placeholder: 'Leave empty to keep the class', maxlength: '40' }); toClassIn.addEventListener('input', () => { S.tToClass = toClassIn.value; S.preview = null; });
    const args = () => compact({ studentIds: S.tIds.size ? [...S.tIds] : undefined, className: !S.tIds.size && S.tCls ? S.tCls : undefined, fromBatchId: !S.tIds.size && !S.tCls && S.tFromBatch ? S.tFromBatch : undefined, toClass: S.tToClass.trim() || undefined, toBatchId: batchVal(S.tToBatch), subjects: subjectsOf(S.tSubjects) });
    const list = el('div', { style: 'max-height:200px;overflow:auto;border:1px solid #8883;border-radius:8px;padding:.4rem .6rem' }, S.tStudents.map((s) => { const cb = el('input', { type: 'checkbox', ...(S.tIds.has(s.id) ? { checked: 'checked' } : {}) }); cb.addEventListener('change', () => { cb.checked ? S.tIds.add(s.id) : S.tIds.delete(s.id); S.preview = null; draw(); }); return el('label', { style: 'display:block' }, cb, ' ', s.name); }));
    return [el('p', { style: 'max-width:60ch;opacity:.85' }, 'Move students to another class, section or batch inside the current session. Fees and dues are not touched. You can move a whole class, a whole batch, or pick students.'),
      el('div', { style: 'max-width:640px' }, field('Students from class', sel([['', 'Choose a class…'], ...classes.map((x) => [x, x])], S.tCls, (v) => guard(async () => { S.tCls = v; S.tFromBatch = ''; S.preview = null; S.tStudents = v ? await loadStudents(v) : []; S.tIds = new Set(); }))),
        S.tStudents.length ? el('div', {}, el('small', {}, 'Tick students, or leave all unticked to move the whole class.'), list) : null,
        field('…or a whole batch', sel([['', 'No batch chosen'], ...S.batches.map((b) => [b.id, b.name])], S.tFromBatch, (v) => { S.tFromBatch = v; if (v) { S.tCls = ''; S.tStudents = []; S.tIds = new Set(); } S.preview = null; draw(); })),
        field('New class', el('span', {}, toClassIn, el('datalist', { id: 'pm-classes2' }, classes.map((x) => el('option', { value: x }))))), field('New batch', sel(batchOpts('Keep the current batch'), S.tToBatch, (v) => { S.tToBatch = v; S.preview = null; })), field('Subjects', subjIn),
        el('button', { type: 'button', class: 'gold', disabled: S.busy, onclick: () => guard(async () => { S.preview = await api('tuitionTransferPreview', args()); S.msg = ''; }) }, 'Preview'),
        previewBox(S.preview, () => guard(async () => { const r = await api('tuitionTransferApply', args()); S.preview = null; S.msg = r.done + ' students moved. ' + r.skipped.length + ' skipped.' + (r.failed.length ? ' Could not move ' + r.failed.length + ': ' + r.failed[0].reason : ''); S.bad = r.failed.length > 0; await loadCentre(); }), 'Confirm and move'))];
  }

  function historyTab() {
    if (!S.hist) return [el('p', {}, 'Loading…')];
    if (!S.hist.length) return [el('p', { class: 'empty' }, 'Nothing yet. Every promotion, repeat, graduation and transfer will be listed here, and can be corrected.')];
    const bn = (id) => (S.batches.find((b) => b.id === id) || {}).name || id || '—'; const sn = (id) => (S.sessions.find((s) => s.id === id) || {}).name || '';
    return [el('div', { style: 'overflow:auto' }, el('table', { style: 'border-collapse:collapse;min-width:640px;width:100%' }, el('thead', {}, el('tr', {}, ['Date', 'Student', 'What', 'From → To', 'Status', ''].map((t) => el('th', { style: cell }, t)))), el('tbody', {}, S.hist.map((h) => {
      const rev = h.status === 'applied' ? (S.ask === h.id ? reverseForm(h) : el('button', { type: 'button', onclick: () => { S.ask = h.id; draw(); } }, 'Correct / reverse')) : el('span', { style: 'opacity:.7' }, h.reversalReason);
      return el('tr', {}, el('td', { style: cell }, h.on || ''), el('td', { style: cell }, h.name), el('td', { style: cell }, WORD[h.kind] || h.kind, h.toSessionId ? ' into ' + sn(h.toSessionId) : ''), el('td', { style: cell }, (h.fromClass || '') + (h.toClass && h.toClass !== h.fromClass ? ' → ' + h.toClass : '') + (h.toBatchId !== h.fromBatchId ? ' · ' + bn(h.fromBatchId) + ' → ' + bn(h.toBatchId) : '')), el('td', { style: cell }, h.status === 'applied' ? 'Applied' : 'Reversed'), el('td', { style: cell }, rev)); }))))];
  }
  function reverseForm(h) {
    const why = el('input', { maxlength: '200', placeholder: 'Reason (needed)' }); const err = note('', true);
    return el('div', {}, why, err, el('button', { type: 'button', class: 'gold', onclick: () => guard(async () => { const r = await api('tuitionPromotionReverse', { promotionId: h.id, reason: why.value }); S.ask = ''; S.msg = 'Reversed. ' + (r.chargesToReview ? r.chargesToReview + ' fee charges in the new session should be checked in Fees.' : ''); S.bad = false; await loadCentre(); await loadHist(); }) }, 'Reverse'), ' ', el('button', { type: 'button', onclick: () => { S.ask = ''; draw(); } }, 'Cancel'));
  }

  function draw() {
    const kids = [el('p', { style: 'opacity:.85;margin:.2rem 0 .8rem;max-width:62ch' }, 'The Promotion Centre moves students to the next class and session. Old enrollments, fees and dues are kept. You always see a preview first, and any step can be reversed with a reason.')];
    if (!S.sessions.length) { kids.push(el('p', { class: 'empty' }, 'Create your academic sessions first (menu: Sessions). Promotion moves students from one session into the next.')); root.replaceChildren(...kids.filter(Boolean)); return; }
    kids.push(el('div', { style: 'display:flex;gap:.4rem;margin:.4rem 0 .8rem' }, [['centre', 'Promotion Centre'], ['transfer', 'Transfer'], ['history', 'History']].map(([k, t]) => el('button', { type: 'button', class: S.tab === k ? 'gold' : '', onclick: () => { S.tab = k; S.preview = null; S.msg = ''; S.hist = null; draw(); if (k === 'history') loadHist(); } }, t))));
    kids.push(...(S.tab === 'centre' ? centreTab() : S.tab === 'transfer' ? transferTab() : historyTab()), note(S.msg, S.bad));
    root.replaceChildren(...kids.filter(Boolean));
  }
  boot();
}
