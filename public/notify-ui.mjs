// Notifications for tuition and coaching owners: a worklist of fee reminders, pause/resume/promotion messages, renewal and follow-up tasks.
// Messages are sent by you through your own WhatsApp or SMS app (free links); nothing is sent for you and no paid service is used. Every send is logged.
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const say = (e) => String((e && (e.message || (e.details && e.details.message))) || 'Something went wrong. Please try again.').replace(/^functions\//, '');
const dmy = (s) => (s ? String(s).split('-').reverse().join('-') : '');
const cell = 'padding:.35rem .5rem;border-bottom:1px solid #8883;text-align:left;vertical-align:top';
const CHAN = { whatsapp: 'WhatsApp', sms: 'SMS', call: 'Call', copy: 'Copy', inapp: 'App' };
export const phoneFor = (m) => { const d = String(m || '').replace(/\D/g, ''); if (d.length === 10) return '91' + d; if (d.length === 11 && d[0] === '0') return '91' + d.slice(1); return d.length >= 11 && d.length <= 15 ? d : ''; };
export const linkFor = (channel, mobile, message) => { const p = phoneFor(mobile); if (!p) return ''; return channel === 'sms' ? 'sms:+' + p + '?body=' + encodeURIComponent(message) : 'https://wa.me/' + p + '?text=' + encodeURIComponent(message); };

export function mountNotify({ body, inst, call }) {
  const tenantId = inst.tenantId; const api = (n, d) => call(n, { tenantId, ...(d || {}) });
  const root = el('div', { class: 'notify' }); body.append(root);
  const S = { tab: 'pending', data: null, kind: '', msg: '', bad: false, busy: false, asked: {}, prefs: null, optedOut: null, found: null, q: '' };
  const note = (t, bad) => el('p', { role: 'status', 'aria-live': 'polite', style: 'min-height:1.2em;margin:.4rem 0;color:' + (bad ? '#b00020' : '#2e7d32') }, t);
  const guard = async (fn, ok) => { S.busy = true; draw(); try { const r = await fn(); S.msg = typeof r === 'string' ? r : ok || ''; S.bad = false; } catch (e) { S.msg = say(e); S.bad = true; } S.busy = false; draw(); };
  const field = (label, input) => el('label', { style: 'display:block;margin:.4rem 0' }, el('span', { style: 'display:block;font-size:.9em;opacity:.85' }, label), input);
  const table = (heads, rows) => el('div', { style: 'overflow:auto' }, el('table', { style: 'border-collapse:collapse;width:100%;min-width:480px' }, el('thead', {}, el('tr', {}, heads.map((t) => el('th', { style: cell }, t)))), el('tbody', {}, rows.map((r) => el('tr', {}, r.map((c) => el('td', { style: cell }, c)))))));
  const load = async (status) => { S.data = await api('tuitionNotifyList', { status }); };
  const open = (href) => { const a = el('a', { href, target: '_blank', rel: 'noopener' }); document.body.append(a); a.click(); a.remove(); };

  function item(i) {
    const asked = S.asked[i.id]; const guardian = i.audience === 'guardian';
    const act = (label, fn, cls) => el('button', { type: 'button', class: cls || '', disabled: S.busy, onclick: fn }, label);
    const sendBtns = guardian ? [
      ...['whatsapp', 'sms'].map((ch) => act(CHAN[ch], () => { const href = linkFor(ch, i.mobile, i.message); if (!href) { S.msg = 'This student has no valid guardian phone number. Edit the student first.'; S.bad = true; draw(); return; } open(href); S.asked[i.id] = ch; draw(); })),
      act('Copy message', async () => { try { await navigator.clipboard.writeText(i.message); S.asked[i.id] = 'copy'; S.msg = 'Message copied. Paste it wherever you like, then confirm below.'; S.bad = false; } catch (e) { S.msg = 'Could not copy. Select the message and copy it by hand.'; S.bad = true; } draw(); }),
    ] : [act('Mark done', () => guard(async () => { await api('tuitionNotifyMark', { id: i.id, action: 'sent', channel: 'inapp' }); await load(S.tab); return 'Done.'; }), 'gold')];
    return el('div', { style: 'border:1px solid #8884;border-radius:10px;padding:.7rem .9rem;margin:.6rem 0' },
      el('div', { style: 'font-size:.85em;opacity:.8' }, i.kindName + ' · ' + dmy(i.createdOn) + (i.deliveries.length ? ' · sent by ' + i.deliveries.map((d) => (CHAN[d.channel] || d.channel) + ' on ' + dmy(d.on)).join(', ') : '')), el('div', { style: 'font-weight:600;margin:.2rem 0' }, i.title), el('div', { style: 'opacity:.85' }, i.body),
      guardian ? el('div', { style: 'white-space:pre-wrap;margin:.4rem 0;padding:.5rem;background:#8881;border-radius:8px' }, i.message) : null, guardian && i.mobile ? el('div', { style: 'font-size:.85em;opacity:.8' }, 'Guardian phone: ' + i.mobile) : null,
      S.tab === 'pending' ? (asked ? el('div', { style: 'margin:.4rem 0;padding:.5rem;border:1px solid #b8892b;border-radius:8px' }, el('b', {}, 'Did you send it by ' + (CHAN[asked] || asked) + '?'), ' ', act('Yes, mark as sent', () => guard(async () => { await api('tuitionNotifyMark', { id: i.id, action: 'sent', channel: asked }); delete S.asked[i.id]; await load(S.tab); return 'Marked as sent.'; }), 'gold'), ' ', act('Not yet', () => { delete S.asked[i.id]; draw(); }))
        : el('div', { style: 'display:flex;gap:.4rem;flex-wrap:wrap;margin-top:.4rem' }, ...sendBtns, act('Dismiss', () => guard(async () => { await api('tuitionNotifyMark', { id: i.id, action: 'dismiss' }); await load(S.tab); return 'Dismissed.'; })))) : null,
      S.tab === 'dismissed' ? act('Put back', () => guard(async () => { await api('tuitionNotifyMark', { id: i.id, action: 'restore' }); await load(S.tab); return 'Put back on the list.'; })) : null);
  }
  function list() {
    const d = S.data; if (!d) return el('p', {}, 'Loading…'); const kinds = Object.entries(d.kinds); const shown = d.items.filter((i) => !S.kind || i.kind === S.kind);
    return el('div', {}, S.tab === 'pending' ? el('div', { style: 'display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.4rem 0' }, el('button', { type: 'button', class: 'gold', disabled: S.busy, onclick: () => guard(async () => { const r = await api('tuitionNotifyRefresh'); await load('pending'); return r.made ? r.made + ' new item(s) added.' : 'Nothing new. You are up to date.'; }) }, 'Check for new reminders'), el('span', { style: 'opacity:.8' }, 'This also runs by itself every morning.')) : null,
      el('div', { style: 'display:flex;gap:.3rem;flex-wrap:wrap;margin:.5rem 0' }, el('button', { type: 'button', class: S.kind ? '' : 'gold', onclick: () => { S.kind = ''; draw(); } }, 'All (' + d.items.length + ')'), kinds.filter(([k]) => d.counts[k]).map(([k, n]) => el('button', { type: 'button', class: S.kind === k ? 'gold' : '', onclick: () => { S.kind = k; draw(); } }, n + ' (' + (d.counts[k] || 0) + ')'))),
      shown.length ? shown.map(item) : el('p', { style: 'opacity:.75' }, S.tab === 'pending' ? 'Nothing waiting. Fee reminders appear here before and after the due date.' : 'Nothing here.'));
  }
  function settings() {
    if (!S.prefs) { Promise.all([api('tuitionNotifyPrefsGet'), api('tuitionNotifyOptedOut')]).then(([p, o]) => { S.prefs = p; S.optedOut = o.items; draw(); }).catch((e) => { S.msg = say(e); S.bad = true; S.prefs = { prefs: { kinds: {}, channels: {} }, kinds: {}, paid: {} }; S.optedOut = []; draw(); }); return el('p', {}, 'Loading…'); }
    const p = JSON.parse(JSON.stringify(S.prefs.prefs)); const num = (k, label, min, max) => { const i = el('input', { type: 'number', min, max, value: p[k], style: 'width:5rem' }); i.addEventListener('input', () => { p[k] = Number(i.value); }); return field(label, i); };
    const box = (group, k, label, disabled) => { const i = el('input', { type: 'checkbox', ...(p[group][k] ? { checked: 'checked' } : {}), ...(disabled ? { disabled: 'disabled' } : {}) }); i.addEventListener('change', () => { p[group][k] = i.checked; }); return el('label', { style: 'display:block;margin:.2rem 0' }, i, ' ', label); };
    const q = el('input', { value: S.q, placeholder: 'Find a student to stop reminders', maxlength: '60' });
    return el('div', { style: 'max-width:640px' }, el('h3', {}, 'When to remind'), num('dueSoonDays', 'Remind this many days before the due date', 1, 15), num('overdueEvery', 'Remind again about overdue fees every (days)', 1, 30), num('longPauseDays', 'Follow up on a pause after (days)', 7, 365), num('renewalDays', 'Warn this many days before a session ends', 7, 120),
      el('h3', {}, 'What to remind about'), ...Object.entries(S.prefs.kinds).map(([k, n]) => box('kinds', k, n)),
      el('h3', {}, 'How you send'), box('channels', 'whatsapp', 'WhatsApp (opens your own WhatsApp)'), box('channels', 'sms', 'SMS (opens your phone\'s SMS app)'), box('channels', 'email', 'Email to guardians: not connected yet', true), el('p', { style: 'opacity:.8' }, 'No paid message service is switched on. Nothing is sent for you and nothing is charged.'),
      el('button', { type: 'button', class: 'gold', onclick: () => guard(async () => { S.prefs = null; await api('tuitionNotifyPrefsSave', { prefs: p }); return 'Saved.'; }) }, 'Save'),
      el('h3', {}, 'Guardians who do not want messages'), S.optedOut.length ? table(['Student', 'Class', ''], S.optedOut.map((s) => [s.name, s.className, el('button', { type: 'button', onclick: () => guard(async () => { await api('tuitionNotifyConsent', { studentId: s.id, allow: true }); S.prefs = null; return s.name + ' will get reminders again.'; }) }, 'Allow again')])) : el('p', { style: 'opacity:.75' }, 'Nobody has opted out.'),
      el('div', { style: 'display:flex;gap:.5rem;flex-wrap:wrap;margin:.6rem 0' }, q, el('button', { type: 'button', onclick: () => guard(async () => { S.q = q.value; S.found = (await api('tuitionStudentList', { status: 'all', q: S.q, page: 1 })).items.slice(0, 8); }) }, 'Find')),
      S.found ? table(['Student', 'Class', ''], S.found.map((s) => [s.name, s.className, el('button', { type: 'button', onclick: () => guard(async () => { await api('tuitionNotifyConsent', { studentId: s.id, allow: false }); S.prefs = null; S.found = null; return 'No more reminders for ' + s.name + '.'; }) }, 'Stop reminders')])) : null);
  }
  const TABS = [['pending', 'To send'], ['sent', 'Sent'], ['dismissed', 'Dismissed'], ['settings', 'Settings']];
  function draw() {
    const kids = [el('h2', {}, 'Notifications'), S.busy ? el('p', {}, 'Please wait…') : null, note(S.msg, S.bad),
      el('div', { role: 'tablist', style: 'display:flex;gap:.3rem;flex-wrap:wrap;margin:.6rem 0' }, TABS.map(([k, t]) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(S.tab === k), class: S.tab === k ? 'gold' : '', onclick: () => { if (S.tab === k) return; S.tab = k; S.kind = ''; S.msg = ''; S.data = null; if (k === 'settings') S.prefs = null; else guard(() => load(k)); draw(); } }, t))),
      S.tab === 'settings' ? settings() : list()];
    root.replaceChildren(...kids.filter(Boolean));
  }
  draw(); guard(async () => { await api('tuitionNotifyRefresh'); await load('pending'); });
}
