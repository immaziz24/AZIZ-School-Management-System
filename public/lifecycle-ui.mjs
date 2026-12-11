// Student lifecycle dialog for tuition and coaching: pause, temporary leave, resume, permanent discontinuation, with dates.
// Opened from the Students list. Uses the same api() as the page, so the institution is added for us.
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const say = (e) => { const m = e && (e.message || (e.details && e.details.message)); return String(m || 'Something went wrong. Please try again.').replace(/^functions\//, ''); };
const WHAT = { pause: 'Pause', leave: 'Temporary leave', resume: 'Resume', discontinue: 'Discontinue permanently', archive: 'Archive', restore: 'Restore (rejoin)' };
const KIND = { paused: 'Paused', leave: 'On leave', discontinued: 'Discontinued' };

export function openLifecycle({ student, api, reload, preset }) {
  const old = document.getElementById('lc-dialog'); if (old) old.remove();
  const key = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).slice(0, 40);
  const st = student.status; const kind = KIND[student.lifecycleKind] || (st === 'inactive' ? 'Paused' : st === 'archived' ? 'Archived' : 'Active');
  const options = st === 'active' ? ['pause', 'leave', 'archive', 'discontinue'] : st === 'inactive' ? ['resume', 'leave', 'archive', 'discontinue'] : st === 'archived' ? ['restore'] : [];
  const msg = el('p', { role: 'status', 'aria-live': 'polite', style: 'min-height:1.2em;color:#b00020;margin:.4rem 0' });
  const list = el('div', { style: 'margin-top:.8rem' });
  const what = el('select', { id: 'lc-what', 'aria-label': 'What do you want to do' }, options.map((o) => el('option', { value: o }, WHAT[o])));
  const from = el('input', { type: 'date', id: 'lc-from', value: today() }); const to = el('input', { type: 'date', id: 'lc-to' });
  const reason = el('input', { id: 'lc-reason', maxlength: '200', placeholder: 'Reason (optional)', style: 'width:100%' });
  const note = el('textarea', { id: 'lc-note', maxlength: '500', rows: '2', placeholder: 'Private note (optional, only you can see it)', style: 'width:100%' });
  const fromBox = el('label', {}, el('span', { id: 'lc-from-l' }, 'Starts on '), from); const toBox = el('label', {}, 'Ends on ', to); const reasonBox = el('label', { style: 'display:block;margin-top:.4rem' }, reason);
  const sync = () => { const t = what.value; document.getElementById('lc-from-l').textContent = t === 'resume' ? 'Resumes on ' : t === 'restore' ? 'Rejoins on ' : 'Starts on '; toBox.style.display = t === 'leave' || t === 'pause' ? '' : 'none'; toBox.firstChild.textContent = t === 'leave' ? 'Leave ends on (needed) ' : 'Ends on (optional) '; reasonBox.style.display = t === 'resume' ? 'none' : 'block';  };
  const close = () => box.remove();
  // Confirmation lives inside the dialog. Browser pop-up boxes (confirm, prompt) can be blocked and then a click does nothing at all.
  const sure = el('div', { style: 'display:none;margin:.5rem 0;padding:.5rem;border:1px solid #b8892b;border-radius:8px' });
  const ask = (question, yes) => { const go = el('button', { type: 'button', class: 'gold', onclick: () => { sure.style.display = 'none'; yes(); } }, 'Yes, do it'); const no = el('button', { type: 'button', onclick: () => { sure.style.display = 'none'; save.disabled = false; } }, 'Go back'); sure.replaceChildren(el('div', { style: 'margin-bottom:.4rem' }, question), el('div', { style: 'display:flex;gap:.5rem' }, go, no)); sure.style.display = 'block'; };
  const run = async () => {
    save.disabled = true;
    try { await api('tuitionStudentLifecycleChange', { studentId: student.id, type: what.value, effectiveDate: from.value, endDate: to.value || '', reason: reason.value, note: note.value, clientKey: key }); close(); if (reload) reload(); }
    catch (e) { msg.textContent = say(e); save.disabled = false; }
  };
  const save = el('button', { type: 'button', class: 'gold', id: 'lc-save', onclick: () => {
    msg.textContent = ''; const t = what.value; if (t === 'leave' && !to.value) { msg.textContent = 'Choose the date the leave ends.'; to.focus(); return; }
    save.disabled = true;
    ask(t === 'discontinue' ? 'Discontinue ' + student.name + ' permanently? Earlier dues stay on record.' : WHAT[t] + ' ' + student.name + ' from ' + from.value + (to.value ? ' to ' + to.value : '') + '?', run);
  } }, 'Save');
  async function loadHistory() {
    list.replaceChildren(el('small', {}, 'Loading history.'));
    try {
      const r = await api('tuitionStudentLifecycleHistory', { studentId: student.id }); const items = (r && r.items) || [];
      if (!items.length) { list.replaceChildren(el('small', {}, 'No lifecycle changes yet.')); return; }
      list.replaceChildren(el('b', {}, 'History'), ...items.map((x) => el('div', { style: 'border-top:1px solid #8884;padding:.35rem 0;font-size:.9em' },
        el('b', {}, (WHAT[x.type] || x.type) + (x.auto ? ' (automatic)' : '')), ' · ' + x.effectiveDate + ' · ', el('i', {}, x.status), x.reason ? ' · ' + x.reason : '', x.note ? el('div', { style: 'opacity:.8' }, 'Note: ' + x.note) : null, x.result ? el('div', { style: 'opacity:.8' }, x.result) : null,
        x.status === 'scheduled' ? el('button', { type: 'button', style: 'margin-left:.5rem', onclick: (ev) => { const b = ev.currentTarget; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Click again to cancel'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'Cancel'; }, 5000); return; } api('tuitionStudentLifecycleCancel', { studentId: student.id, eventId: x.id }).then(() => { loadHistory(); if (reload) reload(); }).catch((e) => { msg.textContent = say(e); }); } }, 'Cancel') : null)));
    } catch (e) { list.replaceChildren(el('small', {}, 'Could not load the history. ' + say(e))); }
  }
  const form = options.length ? [el('label', {}, 'Action ', what), el('div', { style: 'display:flex;gap:1rem;flex-wrap:wrap;margin:.4rem 0' }, fromBox, toBox), reasonBox, el('label', { style: 'display:block;margin-top:.4rem' }, note)]
    : [el('p', {}, 'Nothing can be changed for this student.')];
  const box = el('div', { id: 'lc-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Student lifecycle', style: 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99990;display:flex;align-items:center;justify-content:center;padding:1rem' },
    el('div', { style: 'background:var(--card,#fff);color:var(--ink,#111);max-width:520px;width:100%;max-height:90vh;overflow:auto;border-radius:12px;padding:1rem 1.2rem' },
      el('h3', { style: 'margin:.1rem 0' }, student.name), el('p', { style: 'margin:.1rem 0;opacity:.85;font-size:.9em' }, [student.className, student.guardianName ? 'Guardian ' + student.guardianName : '', student.guardianMobile, student.id ? 'ID ' + student.id : ''].filter(Boolean).join(' · ')), el('p', { style: 'margin:.2rem 0 .6rem' }, 'Now: ' + kind), ...form, msg,
      sure, el('div', { class: 'actions', style: 'display:flex;gap:.5rem;justify-content:flex-end' }, el('button', { type: 'button', onclick: close }, 'Close'), options.length ? save : null), list));
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); }); box.addEventListener('click', (e) => { if (e.target === box) close(); });
  document.body.append(box); if (preset && options.includes(preset)) what.value = preset; what.addEventListener('change', sync); if (options.length) sync(); (options.length ? what : box).focus(); loadHistory();
}
