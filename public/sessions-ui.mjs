// Academic sessions screen for tuition and coaching owners: create, switch, enroll, roll over, close and reopen.
// Confirmations are drawn on the page (browser pop-up boxes can be blocked and then a click does nothing).
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const rupees = (p) => '₹' + ((p || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const say = (e) => String((e && (e.message || (e.details && e.details.message))) || 'Something went wrong. Please try again.').replace(/^functions\//, '');
const dmy = (s) => (s ? s.split('-').reverse().join('-') : '');
const LABEL = { current: 'Current', future: 'Upcoming', past: 'Past', closed: 'Closed' };
const labelOf = (s) => (s.status === 'closed' ? 'closed' : s.isCurrent ? 'current' : s.when === 'future' ? 'future' : s.when === 'past' ? 'past' : 'future');
const nextDates = (s) => { // same number of whole months, starting the day after
  const d = (x) => Date.parse(x + 'T00:00:00Z'); const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const months = Math.max(1, Math.round(((d(s.endDate) - d(s.startDate)) / 86400000 + 1) / 30.4375)); const start = iso(d(s.endDate) + 86400000);
  const [y, m, day] = start.split('-').map(Number); const t = y * 12 + (m - 1) + months; const ny = Math.floor(t / 12); const nm = t % 12; const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return { startDate: start, endDate: iso(Date.UTC(ny, nm, Math.min(day, last)) - 86400000) };
};

export function mountSessions({ body, inst, call }) {
  const tenantId = inst.tenantId; const api = (n, d) => call(n, { tenantId, ...(d || {}) });
  const root = el('div', { class: 'sessions' }); body.append(root);
  let list = null; let chosen = ''; let detail = null; let panel = null; let msg = '';
  const note = (t, ok) => el('p', { role: 'status', 'aria-live': 'polite', style: 'min-height:1.2em;margin:.4rem 0;color:' + (ok ? '#2e7d32' : '#b00020') }, t);

  async function load(keep) {
    try { list = await api('tuitionSessionList'); } catch (e) { root.replaceChildren(note(say(e))); return; }
    if (!list.items.length) { chosen = ''; detail = null; draw(); return; }
    if (!keep || !list.items.some((s) => s.id === chosen)) chosen = list.currentSessionId || list.items[0].id;
    try { detail = await api('tuitionSessionGet', { sessionId: chosen }); } catch (e) { detail = null; msg = '!' + say(e); }
    draw();
  }
  const run = async (fn) => { msg = ''; try { const r = await fn(); msg = typeof r === 'string' ? r : ''; panel = null; await load(true); } catch (e) { msg = '!' + say(e); draw(); } };

  function field(label, input) { return el('label', { style: 'display:block;margin:.4rem 0' }, el('span', { style: 'display:block;font-size:.9em;opacity:.85' }, label), input); }
  function form(title, fields, submitText, onSubmit, extra) {
    const err = note(''); const go = el('button', { type: 'button', class: 'gold', onclick: async () => { go.disabled = true; try { await onSubmit(); } catch (e) { err.textContent = say(e); go.disabled = false; } } }, submitText);
    return el('div', { class: 'formcard', style: 'border:1px solid #b8892b;border-radius:10px;padding:.8rem 1rem;margin:.8rem 0;max-width:520px' }, el('b', {}, title), ...fields, extra || null, err,
      el('div', { style: 'display:flex;gap:.5rem' }, go, el('button', { type: 'button', onclick: () => { panel = null; draw(); } }, 'Cancel')));
  }
  const sessionForm = (s) => {
    const name = el('input', { value: s ? s.name : '', maxlength: '40', placeholder: 'For example 2027-28' }); const a = el('input', { type: 'date', value: s ? s.startDate : '' }); const b = el('input', { type: 'date', value: s ? s.endDate : '' });
    const cur = el('input', { type: 'checkbox' });
    return form(s ? 'Edit session' : 'New session', [field('Name', name), field('Starts on', a), field('Ends on', b), s ? null : el('label', { style: 'display:block;margin:.4rem 0' }, cur, ' Make it the current session')], 'Save',
      () => api('tuitionSessionSave', { sessionId: s ? s.id : '', name: name.value, startDate: a.value, endDate: b.value, makeCurrent: cur.checked }).then(async (r) => { panel = null; chosen = r.sessionId; msg = 'Saved.'; await load(true); }));
  };
  const rolloverForm = (s) => {
    const n = nextDates(s); const name = el('input', { maxlength: '40', placeholder: 'For example 2027-28' }); const a = el('input', { type: 'date', value: n.startDate }); const b = el('input', { type: 'date', value: n.endDate }); const cur = el('input', { type: 'checkbox' });
    return form('Roll over "' + s.name + '" to the next session', [el('p', { style: 'margin:.3rem 0;opacity:.85;font-size:.9em' }, 'This creates the next session and enrolls the same students in it. Fees, dues and records stay as they are. Pick the dates your institution follows.'), field('Name of the next session', name), field('Starts on', a), field('Ends on', b), el('label', { style: 'display:block;margin:.4rem 0' }, cur, ' Make it the current session')], 'Roll over',
      () => api('tuitionSessionRollover', { fromSessionId: s.id, name: name.value, startDate: a.value, endDate: b.value, makeCurrent: cur.checked }).then(async (r) => { panel = null; chosen = r.sessionId; msg = 'Done. ' + r.added + ' students enrolled in the new session.'; await load(true); }));
  };
  const sureBox = (title, text, yes, label) => form(title, [el('p', { style: 'margin:.4rem 0' }, text)], label || 'Yes, do it', yes);
  const closeForm = (s) => { const nt = el('input', { maxlength: '200', placeholder: 'Note (optional)' }); return form('Close "' + s.name + '"?', [el('p', { style: 'margin:.4rem 0' }, 'Closing locks attendance and fee-charge changes for the dates of this session. Payments on dues can still be recorded. You can reopen it later with a reason.'), field('Note', nt)], 'Close the session', () => api('tuitionSessionClose', { sessionId: s.id, note: nt.value }).then(async () => { panel = null; msg = 'Session closed.'; await load(true); })); };
  const reopenForm = (s) => { const why = el('input', { maxlength: '200', placeholder: 'Why is it being reopened? (needed)' }); return form('Reopen "' + s.name + '"?', [el('p', { style: 'margin:.4rem 0' }, 'Only the owner can do this. The reason is saved in the history.'), field('Reason', why)], 'Reopen the session', () => api('tuitionSessionReopen', { sessionId: s.id, reason: why.value }).then(async () => { panel = null; msg = 'Session reopened.'; await load(true); })); };

  function draw() {
    const kids = [el('p', { style: 'opacity:.85;margin:.2rem 0 .8rem;max-width:60ch' }, 'A session is the span of dates your institution works in, for example April to March. Students stay one permanent record; each session has its own list of enrolled students, fees and balances.')];
    if (!list || !list.items.length) {
      kids.push(el('p', { class: 'empty' }, 'No session yet. Create your first one to start tracking students, fees and balances by session.'), panel || el('button', { type: 'button', class: 'gold', onclick: () => { panel = sessionForm(null); draw(); } }, 'Create the first session'));
      root.replaceChildren(...kids.filter(Boolean), note(msg.replace(/^!/, ''), !msg.startsWith('!'))); return;
    }
    const pick = el('select', { id: 'ss-pick', 'aria-label': 'Session' }, list.items.map((s) => el('option', { value: s.id, ...(s.id === chosen ? { selected: 'selected' } : {}) }, s.name + ' (' + LABEL[labelOf(s)] + ')')));
    pick.addEventListener('change', () => { chosen = pick.value; panel = null; msg = ''; load(true); });
    kids.push(el('div', { style: 'display:flex;gap:.6rem;align-items:center;flex-wrap:wrap;margin:.4rem 0' }, el('label', {}, 'Viewing ', pick), el('button', { type: 'button', onclick: () => { panel = sessionForm(null); draw(); } }, 'New session')));
    const s = list.items.find((x) => x.id === chosen); const lab = labelOf(s);
    const stat = (k, v) => el('div', { style: 'border:1px solid #8884;border-radius:10px;padding:.6rem .8rem;min-width:140px' }, el('div', { style: 'font-size:.85em;opacity:.8' }, k), el('div', { style: 'font-size:1.25em;font-weight:600' }, v));
    kids.push(el('div', { style: 'margin:.6rem 0' }, el('h2', { style: 'margin:.2rem 0' }, s.name, ' ', el('small', { style: 'font-size:.55em;border:1px solid #b8892b;border-radius:999px;padding:.1rem .6rem;vertical-align:middle' }, LABEL[lab])), el('div', { style: 'opacity:.85' }, dmy(s.startDate) + ' to ' + dmy(s.endDate) + (s.closedAt ? ' · closed on ' + dmy(s.closedAt) : ''))));
    if (detail) kids.push(el('div', { style: 'display:flex;gap:.7rem;flex-wrap:wrap;margin:.6rem 0' }, stat('Enrolled students', String(detail.enrolled)), stat('Active students now', String(detail.activeNow)), stat('Not enrolled yet', String(detail.notEnrolled)), stat('Fees charged', rupees(detail.charged)), stat('Collected', rupees(detail.collected)), stat('Outstanding', rupees(detail.outstanding))));
    if (detail && detail.truncated) kids.push(el('p', { style: 'opacity:.8' }, 'Very many fee entries: the money totals show the first 6000.'));
    const b = (t, fn, cls) => el('button', { type: 'button', ...(cls ? { class: cls } : {}), onclick: fn }, t); const acts = [];
    if (s.status === 'open') {
      if (!s.isCurrent) acts.push(b('Make current', () => { panel = sureBox('Make "' + s.name + '" the current session?', 'New work will be shown for this session. Nothing is deleted or changed in the other sessions.', () => api('tuitionSessionSetCurrent', { sessionId: s.id }).then(async () => { panel = null; msg = 'Current session changed.'; await load(true); })); draw(); }, 'gold'));
      acts.push(b('Enroll active students', () => run(() => api('tuitionSessionEnroll', { sessionId: s.id }).then((r) => r.added + ' students enrolled, ' + r.already + ' were already in.'))));
      acts.push(b('Roll over to next session', () => { panel = rolloverForm(s); draw(); })); acts.push(b('Edit dates', () => { panel = sessionForm(s); draw(); }));
      if (!s.isCurrent) acts.push(b('Close session', () => { panel = closeForm(s); draw(); }, 'danger'));
    } else acts.push(b('Reopen session', () => { panel = reopenForm(s); draw(); }));
    kids.push(el('div', { style: 'display:flex;gap:.5rem;flex-wrap:wrap;margin:.6rem 0' }, acts), panel, note(msg.replace(/^!/, ''), !msg.startsWith('!')));
    root.replaceChildren(...kids.filter(Boolean));
  }
  load(false);
}
