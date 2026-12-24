// Super Admin Legal & Compliance Centre (Legal & Compliance roadmap V2). Phase 01: the business identity that every public page shows.
// Publishing makes a new numbered version; old versions are kept. The owner's checks (Razorpay KYC match, mailbox code, test call)
// are recorded on the server. Server text is always shown as plain text. The Super Admin is not asked to explain his own changes.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (data) => (await httpsCallable(getFunctions(app, 'asia-south1'), 'adminBusinessIdentity')(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');
const STYLE = '.lc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:.8rem}.lc-grid label{display:flex;flex-direction:column;gap:.3rem;font-size:.9rem}'
  + '.lc-card{border:1px solid var(--line);border-radius:12px;padding:.9rem 1rem;margin:.7rem 0}.lc-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}'
  + '.lc-ok{color:#5ec27a}.lc-bad{color:#e0a040}.lc-check{display:flex;gap:.6rem;align-items:flex-start;padding:.45rem 0;border-bottom:1px solid var(--line)}.lc-check:last-child{border-bottom:0}';

export const FORM = [
  ['displayName', 'Business name shown on the website'], ['legalName', 'Legal name exactly as in your Razorpay KYC'], ['proprietor', 'Proprietor'],
  ['businessType', 'Type of business'], ['addressLine', 'Address (village, area, street)'], ['district', 'District or city'], ['state', 'State'], ['pin', 'PIN code'], ['country', 'Country'],
  ['phone', 'Customer support phone'], ['supportEmail', 'Support email (one address for every page)'], ['website', 'Website address'],
  ['businessModel', 'What the business sells'], ['gateway', 'Payment gateway'], ['currency', 'Currency'],
  ['appName', 'Android app name'], ['appStatus', 'Android app status'], ['appUrl', 'Play Store link (only when available)'],
];
const APP = [['coming-soon', 'Coming soon'], ['beta', 'Beta testing'], ['available', 'Available on Play Store']];

export async function viewLegal({ h, show, toast }) {
  const box = h('div', {});
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Legal & Compliance'),
    h('p', { class: 'muted' }, 'One place for the business details and policies the public website shows. Changes go live as a new version; older versions are kept.'), box));
  let s;
  try { box.replaceChildren(h('div', { class: 'muted' }, 'Loading...')); s = await call({ action: 'get' }); } catch (e) { box.replaceChildren(h('div', { class: 'lc-bad' }, failText(e))); return; }
  draw();

  function draw() {
    const inputs = {};
    const fields = FORM.map(([k, label]) => {
      const el = k === 'appStatus' ? h('select', {}, ...APP.map(([v, t]) => h('option', { value: v }, t))) : h('input', { type: k === 'supportEmail' ? 'email' : 'text', maxlength: '200', autocomplete: 'off' });
      el.value = s.draft[k] ?? ''; if (k === 'currency' || k === 'country') el.readOnly = true; inputs[k] = el;
      return h('label', {}, label, el);
    });
    const pub = s.published;
    const publishBtn = h('button', { class: 'btn gold', type: 'button', onclick: async () => {
      publishBtn.disabled = true;
      try { const r = await call({ action: 'publish', values: Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value])) });
        toast(r.unchanged ? 'Nothing changed, so no new version was made.' : 'Published as version ' + r.version + '.'); s = r; draw(); }
      catch (e) { toast(failText(e)); publishBtn.disabled = false; } } }, pub ? 'Publish a new version' : 'Publish version 1');

    const checks = h('div', { class: 'lc-card' }, h('h3', {}, 'Before these details go on policy pages'),
      ...s.readiness.items.map((it) => h('div', { class: 'lc-check' }, h('b', { class: it.ok ? 'lc-ok' : 'lc-bad' }, it.ok ? '✓' : '•'), h('div', {}, h('div', {}, it.label), checkTools(it.key)))),
      h('p', { class: s.readiness.ready ? 'lc-ok' : 'muted' }, s.readiness.ready ? 'All checks passed.' : 'Some checks are still open. The public pages keep working; these checks are the release gate for the legal pages.'));

    function checkTools(key) {
      if (!pub) return h('div', { class: 'muted' }, 'Publish the details first.');
      if (key === 'kyc') {
        const tick = h('input', { type: 'checkbox' });
        return h('div', {}, h('div', { class: 'muted' }, 'Open Razorpay > Account & Settings > Business details. Compare the legal name, proprietor, business type and address with version ' + pub.version + '.'),
          h('label', { class: 'lc-row' }, tick, 'They match my Razorpay KYC'), h('button', { class: 'btn', type: 'button', onclick: async () => {
            try { s = await call({ action: 'kycConfirm', version: pub.version, confirmed: tick.checked }); toast('KYC match recorded.'); draw(); } catch (e) { toast(failText(e)); } } }, 'Save'));
      }
      if (key === 'mailbox') {
        const code = h('input', { type: 'text', inputmode: 'numeric', maxlength: '6', placeholder: '6-digit code', style: 'max-width:140px' });
        return h('div', {}, h('div', { class: 'muted' }, 'We email a code to ' + pub.supportEmail + '. Open that mailbox and type the code here.' + (s.mailbox && s.mailbox.sentAtMs ? ' Last code sent ' + when(s.mailbox.sentAtMs) + '.' : '')),
          h('div', { class: 'lc-row' }, h('button', { class: 'btn', type: 'button', onclick: async () => { try { const r = await call({ action: 'mailboxSend' }); toast('Code sent to ' + r.to + '.'); } catch (e) { toast(failText(e)); } } }, 'Send code'),
            code, h('button', { class: 'btn', type: 'button', onclick: async () => { try { s = await call({ action: 'mailboxVerify', code: code.value.trim() }); toast('Mailbox confirmed.'); draw(); } catch (e) { toast(failText(e)); } } }, 'Check code')));
      }
      if (key === 'phone') {
        const tick = h('input', { type: 'checkbox' });
        return h('div', {}, h('div', { class: 'muted' }, 'Call ' + pub.phoneDisplay + ' from another phone and make sure it rings and is answered.'),
          h('label', { class: 'lc-row' }, tick, 'A test call reached the support phone'), h('button', { class: 'btn', type: 'button', onclick: async () => {
            try { s = await call({ action: 'phoneConfirm', confirmed: tick.checked }); toast('Phone check recorded.'); draw(); } catch (e) { toast(failText(e)); } } }, 'Save'));
      }
      return h('div', { class: 'muted' }, pub ? 'Version ' + pub.version + ', live since ' + when(pub.publishedAt) + '.' : '');
    }

    const history = h('div', { class: 'lc-card' }, h('h3', {}, 'Version history'), s.history.length
      ? h('div', {}, ...s.history.map((v) => h('div', { class: 'lc-check' }, h('b', {}, 'v' + v.version), h('div', {}, when(v.publishedAtMs) + (v.by ? ' by ' + v.by : ''), h('div', { class: 'muted' }, v.changed.length ? 'Changed: ' + v.changed.join(', ') : 'First version')))))
      : h('div', { class: 'muted' }, 'Nothing published yet. Until then the pages show the details printed in them.'));

    box.replaceChildren(h('div', { class: 'lc-card' }, h('h3', {}, 'Business identity'),
      h('p', { class: 'muted' }, pub ? 'Live: version ' + pub.version + ' since ' + when(pub.publishedAt) + '.' : 'Not published yet.'),
      h('div', { class: 'lc-grid' }, ...fields), h('div', { class: 'lc-row' }, publishBtn)), checks, history);
  }
}
