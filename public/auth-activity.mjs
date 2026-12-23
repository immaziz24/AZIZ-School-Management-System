// Authentication Phase 04 (WA015, WA017): "Sign-in activity". Everyone sees their own recent sign-ins. The Super Admin also sees all accounts and
// whether each administrator has a second factor. A school or institution owner also sees the people of that account only. The server decides who sees what.
const KIND = { 'session-start': 'Signed in', 'passkey-login': 'Signed in with a passkey', 'email-code-login': 'Signed in with an email code', 'login-failed': 'Wrong password or code', 'passkey-added': 'Passkey added', 'passkey-removed': 'Passkey removed', 'device-revoked': 'Device signed out', 'signed-out-everywhere': 'Signed out everywhere' };
const when = (n) => (n ? new Date(n).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const el = (t, s, x) => { const n = document.createElement(t); if (s) n.style.cssText = s; if (x != null) n.textContent = x; return n; };
async function call(app, name, data) { const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js'); return (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data || {}; }
const rowOf = (e, withWho) => { const r = el('div', 'display:flex;justify-content:space-between;gap:8px;padding:5px 0;border-bottom:1px solid #8883;font-size:13px'); r.append(el('div', '', (KIND[e.kind] || e.kind) + (withWho && e.who ? ' - ' + e.who : '') + (e.device ? ' (' + e.device + ')' : '')), el('div', 'opacity:.7;white-space:nowrap', when(e.at) + (e.ip ? ' - ' + e.ip : ''))); return r; };
function retentionBox(app, st) {
  const w = el('div', 'margin:10px 0'); w.append(el('div', 'font-weight:700;margin:6px 0', 'How long records are kept'));
  const mk = (label, v, lo, hi) => { const l = el('label', 'display:block;font-size:13px;margin:4px 0', label + ' '); const i = document.createElement('input'); i.type = 'number'; i.min = String(lo); i.max = String(hi); i.value = String(v); i.style.width = '80px'; l.append(i, document.createTextNode(' days (' + lo + ' to ' + hi + ')')); return [l, i]; };
  const [l1, a] = mk('Routine sign-ins:', st.routineDays, 7, 365); const [l2, b] = mk('Security events (wrong tries, passkey changes, devices signed out):', st.securityDays, 30, 1825);
  const msg = el('div', 'font-size:12px;opacity:.8;margin-top:4px', 'Old records are deleted automatically once a day.'); const go = el('button', '', 'Save'); go.type = 'button';
  go.addEventListener('click', async () => { go.disabled = true; try { const r = await call(app, 'authAuditReport', { scope: 'settings', set: true, routineDays: Number(a.value), securityDays: Number(b.value) }); a.value = r.routineDays; b.value = r.securityDays; msg.textContent = 'Saved. New records follow this; older ones keep the date they were made with.'; } catch (e) { msg.textContent = (e && e.message) || 'Could not save.'; } go.disabled = false; });
  w.append(l1, l2, go, msg); return w;
}
export async function openActivity(app, { isAdmin = false, schoolId = '', tenantId = '', isOwner = false } = {}) {
  const box = document.createElement('dialog'); box.style.cssText = 'max-width:620px;width:94vw;border-radius:10px;max-height:85vh;overflow:auto';
  const close = el('button', '', 'Close'); close.type = 'button'; close.addEventListener('click', () => { box.close(); box.remove(); });
  const body = el('div'); body.append(el('p', 'font-size:13px', 'Loading.')); box.append(el('h3', '', 'Sign-in activity'), body, el('div', 'margin-top:12px', ''), close); document.body.append(box); box.showModal();
  const section = (title, rows, note) => { const w = el('div', 'margin-bottom:14px'); w.append(el('div', 'font-weight:700;margin:6px 0', title)); if (note) w.append(el('div', 'font-size:12px;opacity:.75;margin-bottom:4px', note)); if (!rows.length) w.append(el('div', 'font-size:13px;opacity:.7', 'Nothing recorded yet.')); for (const r of rows) w.append(r); return w; };
  const parts = [];
  try { const me = await call(app, 'authHistoryMine'); parts.push(section('Your account', (me.events || []).map((e) => rowOf(e, false)), 'Your last sign-ins. If one is not you, change your password and use Sign out everywhere.')); } catch { parts.push(el('p', 'font-size:13px', 'Could not load your sign-in activity. Try again.')); }
  if (isAdmin) {
    try {
      const r = await call(app, 'authAuditReport', { scope: 'platform', days: 7 });
      const admins = (r.admins || []).map((a) => { const row = el('div', 'display:flex;justify-content:space-between;gap:8px;padding:5px 0;border-bottom:1px solid #8883;font-size:13px'); row.append(el('div', '', a.email || 'Administrator'), el('div', a.factors ? '' : 'font-weight:700', a.factors ? 'Second factor: yes' : 'Second factor: NO')); return row; });
      parts.push(section('Administrator accounts', admins, r.mfaRequired ? 'The second-factor rule is ON for sensitive actions.' : 'The second-factor rule is OFF. Turn it on in Security and access once every administrator shows "yes".'));
      try { parts.push(retentionBox(app, await call(app, 'authAuditReport', { scope: 'settings' }))); } catch { /* the settings box is optional */ }
      const c = r.counts || {}; parts.push(section('All accounts, last 7 days', [el('div', 'font-size:13px', Object.keys(c).length ? Object.keys(c).map((k) => (KIND[k] || k) + ': ' + c[k]).join('  |  ') : 'Nothing recorded yet.'), ...(r.events || []).map((e) => rowOf(e, true))]));
    } catch { /* not a platform administrator, or the call failed: the page just shows less */ }
  } else if (isOwner && (schoolId || tenantId)) {
    try { const r = await call(app, 'authAuditReport', schoolId ? { scope: 'school', schoolId, days: 7 } : { scope: 'institution', tenantId, days: 7 }); parts.push(section('Your team, last 7 days (' + (r.people || 0) + ' people)', (r.events || []).map((e) => rowOf(e, true)))); } catch { /* only owners can see this */ }
  }
  body.replaceChildren(...parts);
}
