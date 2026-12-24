// Super Admin › All schools › Register a school (Batch 1, 24 Dec 2026). One short page: 7 fields, no plan.
// The owner's login starts switched off; one email with a 6-digit code and a link switches it on. Server text is shown as plain text.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (data) => (await httpsCallable(getFunctions(app, 'asia-south1'), 'adminQuickRegister', { timeout: 60000 })(data || {})).data;
const fieldsOf = (e) => (e && e.details && e.details.fields) || {};
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and try again.');
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-');
const STYLE = '.qr{max-width:760px}.qr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:.9rem 1.1rem}.qr label{display:flex;flex-direction:column;gap:.35rem;font-size:.92rem}'
  + '.qr .hint{font-size:.8rem;opacity:.75}.qr .err{color:#ffb4b6;font-size:.84rem;font-weight:600}.qr .bad{outline:2px solid #e5484d !important;outline-offset:1px;animation:qr-shake .45s ease 2}'
  + '.qr-alert{margin:.9rem 0;padding:.75rem 1rem;border:1px solid #e5484d;border-radius:10px;background:rgba(229,72,77,.14);color:#ffb4b6;font-weight:600;animation:qr-shake .45s ease 2}'
  + '.qr-card{border:1px solid var(--line);border-radius:14px;padding:1rem 1.2rem;margin:1rem 0}.qr-ok{border-color:#c9a227}.qr-row{display:flex;gap:.6rem;flex-wrap:wrap;align-items:center;margin:.6rem 0}'
  + '.qr-steps li{margin:.45rem 0}.qr-pill{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:.05rem .6rem;font-size:.8rem;margin-left:.4rem}'
  + '@keyframes qr-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-6px)}50%{transform:translateX(6px)}75%{transform:translateX(-4px)}}@media (prefers-reduced-motion: reduce){.qr .bad,.qr-alert{animation:none}}';

export const FIELDS = [
  ['schoolName', 'School name', 'text', 'As the school writes it.'],
  ['schoolId', 'School ID (web name)', 'text', 'Small letters, numbers and dashes, e.g. green-valley. Used later for the subdomain.'],
  ['ownerName', 'Owner’s full name', 'text', ''],
  ['ownerEmail', 'Owner’s email', 'email', 'The owner signs in with this email.'],
  ['ownerMobile', 'Owner’s mobile', 'tel', '10-digit Indian number.'],
  ['password', 'Password', 'password', 'At least 8 characters, with letters and numbers.'],
  ['confirmPassword', 'Confirm password', 'password', ''],
];

export async function mountQuickReg({ h, show, toast, goSchool }) {
  const box = h('div', { class: 'qr' });
  show(h('div', {}, h('style', {}, STYLE), h('div', { class: 'row' }, h('h2', { style: 'flex:1' }, 'Register a school'), h('a', { class: 'btn', href: '#/schools' }, 'Back to all schools')), box));
  drawForm();

  function drawForm(keep) {
    const inputs = {}; const errs = {};
    const form = h('form', { novalidate: '' });
    const grid = h('div', { class: 'qr-grid' });
    for (const [k, label, type, hint] of FIELDS) {
      const input = h('input', { name: k, type, maxlength: k === 'password' || k === 'confirmPassword' ? '128' : '120', autocomplete: type === 'password' ? 'new-password' : 'off', ...(k === 'ownerMobile' ? { inputmode: 'tel' } : {}) });
      if (keep && keep[k] && type !== 'password') input.value = keep[k];
      if (k === 'schoolId') input.addEventListener('input', () => { const v = input.value.toLowerCase().replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-{2,}/g, '-').slice(0, 30); if (v !== input.value) input.value = v; });
      if (k === 'schoolName') input.addEventListener('blur', () => { const id = inputs.schoolId; if (!id.value && input.value) id.value = input.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/^[^a-z]+/, '').slice(0, 30); });
      errs[k] = h('span', { class: 'err', role: 'alert' }); inputs[k] = input;
      grid.append(h('label', {}, label, input, ...(hint ? [h('span', { class: 'hint' }, hint)] : []), errs[k]));
    }
    const show2 = h('label', { class: 'qr-row' }, h('input', { type: 'checkbox', onchange: (e) => { for (const k of ['password', 'confirmPassword']) inputs[k].type = e.target.checked ? 'text' : 'password'; } }), 'Show passwords');
    const alert = h('div', { hidden: '' }); const btn = h('button', { class: 'btn gold', type: 'submit' }, 'Register school');
    form.append(grid, show2, alert, h('p', { class: 'muted' }, 'No plan is chosen here. The owner chooses a plan and pays after signing in. Their login starts switched off until the email is confirmed.'), h('div', { class: 'qr-row' }, btn));
    const mark = (fields) => {
      for (const k of Object.keys(inputs)) { errs[k].textContent = ''; inputs[k].classList.remove('bad'); }
      let first = null; for (const [k, m] of Object.entries(fields || {})) { if (!inputs[k]) continue; errs[k].textContent = m; void inputs[k].offsetWidth; inputs[k].classList.add('bad'); first = first || inputs[k]; }
      if (first) first.focus();
    };
    const say = (m) => { alert.className = ''; void alert.offsetWidth; alert.className = 'qr-alert'; alert.hidden = false; alert.textContent = m; };
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); if (btn.disabled) return;
      const values = Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value]));
      const local = {}; if (values.password && values.confirmPassword !== values.password) local.confirmPassword = 'The two passwords are not the same.';
      if (Object.keys(local).length) { mark(local); say('Please fix the fields in red.'); return; }
      btn.disabled = true; btn.textContent = 'Registering…'; alert.hidden = true; mark({});
      try { const r = await call({ action: 'create', ...values }); toast('School registered.'); drawDone(r); }
      catch (err) { mark(fieldsOf(err)); say(failText(err)); btn.disabled = false; btn.textContent = 'Register school'; }
    });
    box.replaceChildren(h('div', { class: 'qr-card' }, form), pendingCard());
  }

  function codeBox(schoolId, after) {
    const input = h('input', { type: 'text', inputmode: 'numeric', maxlength: '6', placeholder: '6-digit code', 'aria-label': 'Code from the owner', style: 'max-width:150px' });
    const err = h('span', { class: 'err', role: 'alert' });
    const go = h('button', { class: 'btn gold', type: 'button', onclick: async () => {
      err.textContent = ''; input.classList.remove('bad');
      try { const r = await call({ action: 'confirmCode', schoolId, code: input.value.trim() }); toast('Email confirmed. The owner can sign in now.'); after(r); }
      catch (e) { err.textContent = fieldsOf(e).code || failText(e); void input.offsetWidth; input.classList.add('bad'); } } }, 'Confirm with code');
    const again = h('button', { class: 'btn', type: 'button', onclick: async () => {
      try { const r = await call({ action: 'resend', schoolId }); toast(r.emailStatus === 'sent' ? 'A new email was sent. The old code and link no longer work.' : 'The email could not be sent. Try again in a minute.'); after(r); } catch (e) { toast(failText(e)); } } }, 'Resend email');
    return h('div', {}, h('div', { class: 'qr-row' }, input, go, again), err);
  }

  function drawDone(r) {
    let status = { confirmed: false, sentAtMs: Date.now(), lastSend: r.emailStatus };
    const card = h('div', { class: 'qr-card qr-ok' });
    const paint = () => card.replaceChildren(
      h('h3', {}, '✓ ' + r.schoolName + ' is registered'),
      h('p', {}, 'School ID: ', h('b', {}, r.schoolId), h('br'), 'Owner login: ', h('b', {}, r.ownerEmail), h('br'), 'Sign-in address: ', h('code', {}, r.loginUrl)),
      status.confirmed
        ? h('p', { class: 'lc-ok', style: 'color:#5ec27a;font-weight:600' }, 'Email confirmed. The owner can sign in now.')
        : h('div', {}, h('p', {}, (status.lastSend === 'failed' ? 'The email could not be sent yet. Click Resend email. ' : 'An email with a 6-digit code and a confirmation link was sent to ' + r.ownerEmail + '. ') + 'The owner cannot sign in until it is confirmed.'),
          h('p', { class: 'muted' }, 'If the owner tells you the code, type it here. Or the owner clicks the link in the email.'), codeBox(r.schoolId, (s) => { status = s; paint(); })),
      h('h4', {}, 'Next steps'),
      h('ol', { class: 'qr-steps' },
        h('li', {}, 'The owner confirms the email (link, or the code typed above).'),
        h('li', {}, 'Add the subdomain or custom domain for ' + r.schoolId + ' in Hostinger, then attach it on the school’s page (Domains).'),
        h('li', {}, 'The owner signs in, fills the school profile and chooses a plan.')),
      h('div', { class: 'qr-row' }, h('button', { class: 'btn', type: 'button', onclick: () => navigator.clipboard?.writeText(r.loginUrl).then(() => toast('Sign-in address copied.'), () => toast(r.loginUrl)) }, 'Copy sign-in address'),
        h('button', { class: 'btn', type: 'button', onclick: () => goSchool(r.schoolId) }, 'Open school page'),
        h('button', { class: 'btn gold', type: 'button', onclick: () => drawForm() }, 'Register another school')));
    paint(); box.replaceChildren(card, pendingCard());
  }

  function pendingCard() {
    const list = h('div', { class: 'muted' }, 'Loading…');
    const card = h('div', { class: 'qr-card' }, h('h3', {}, 'Waiting for email confirmation'), list);
    (async () => {
      try {
        const r = await call({ action: 'pending' });
        if (!r.items.length) { list.replaceChildren('No school is waiting.'); return; }
        list.className = '';
        list.replaceChildren(...r.items.map((it) => h('div', { class: 'qr-card' }, h('b', {}, it.schoolName), h('span', { class: 'qr-pill' }, it.schoolId), h('div', { class: 'muted' }, it.email + ' · email ' + (it.lastSend || 'sent') + ' ' + when(it.sentAtMs)),
          codeBox(it.schoolId, (s) => { if (s.confirmed) card.replaceWith(pendingCard()); }))));
      } catch (e) { list.replaceChildren(failText(e)); }
    })();
    return card;
  }
}
