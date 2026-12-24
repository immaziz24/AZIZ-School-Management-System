// Batch 10 (24 Dec 2026): Settings › Get verified. Free. The teacher uploads one government photo ID and asks AZIZ to check it;
// the Super Admin looks at it and gives the green tick. The file stays private (only the Super Admin can open it). No ID number is asked for.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const fn = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name, { timeout: 60000 })(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Try again.');
const MAX = 2 * 1024 * 1024;

export async function mountVerify({ h, body }) {
  const box = h('div', { class: 'scard' }, h('p', { class: 'hint' }, 'Loading.'));
  body.append(h('div', { class: 'shead' }, h('h2', {}, 'Get verified'), h('p', { class: 'hint' }, 'A green tick next to your name for every school and coaching centre that looks up your AZIZ ID. It is free.')), box);
  const paint = async () => {
    let st; try { st = await fn('teacherVerifyStatus'); } catch (e) { box.replaceChildren(h('p', { class: 'msg err' }, failText(e))); return; }
    const tick = h('span', { style: 'display:inline-flex;align-items:center;gap:6px;padding:6px 14px;border-radius:999px;background:rgba(62,207,142,.15);border:1px solid #3ecf8e;color:#3ecf8e;font-weight:700' }, '✓ Verified by AZIZ');
    if (st.status === 'verified') {
      box.replaceChildren(tick, h('p', {}, 'Your AZIZ ID ' + (st.auid || '') + ' shows the green tick to schools and coaching centres.'), h('p', { class: 'hint' }, 'Your ID document stays private. Only AZIZ could open it.'));
      return;
    }
    const steps = h('ol', { style: 'margin:0 0 12px 18px;line-height:1.7' }, h('li', {}, 'Choose one government photo ID and upload a clear photo or PDF of it (under 2 MB).'), h('li', {}, 'Press Request verification.'), h('li', {}, 'AZIZ checks it, usually within 2 working days, and you get the green tick here.'));
    const pick = h('select', { 'aria-label': 'Government ID' }, h('option', { value: '' }, 'Choose your ID'), ...(st.idTypes || []).map((t) => h('option', { value: t.id }, t.name)));
    const file = h('input', { type: 'file', accept: 'application/pdf,image/jpeg,image/png', 'aria-label': 'ID document' });
    const info = h('p', { class: 'hint' }, 'PDF, JPG or PNG. For Aadhaar, use the masked copy (only the last 4 digits visible).');
    const msg = h('p', { class: 'msg', role: 'status' });
    let dataUrl = '';
    file.addEventListener('change', () => {
      dataUrl = ''; const f = file.files && file.files[0]; if (!f) return;
      if (!['application/pdf', 'image/jpeg', 'image/png'].includes(f.type)) { msg.textContent = 'Choose a PDF, JPG or PNG file.'; file.value = ''; return; }
      if (f.size > MAX) { msg.textContent = 'The file is larger than 2 MB. Take a smaller photo or scan.'; file.value = ''; return; }
      const r = new FileReader(); r.onload = () => { dataUrl = String(r.result || ''); info.textContent = f.name + ' · ' + Math.round(f.size / 1024) + ' KB ready.'; msg.textContent = ''; }; r.readAsDataURL(f);
    });
    const go = h('button', { type: 'button', class: 'gold' }, st.status === 'pending' ? 'Replace the document' : 'Request verification');
    go.addEventListener('click', async () => {
      if (!pick.value) { msg.textContent = 'Choose which ID you are uploading.'; pick.focus(); return; }
      if (!dataUrl) { msg.textContent = 'Choose the file of your ID.'; file.focus(); return; }
      go.disabled = true; msg.textContent = 'Uploading.';
      try { await fn('teacherVerifyRequest', { idType: pick.value, file: dataUrl }); await paint(); } catch (e) { msg.textContent = failText(e); go.disabled = false; }
    });
    const head = st.status === 'pending'
      ? h('div', { style: 'padding:12px 14px;border:1px solid #c9a24a;border-radius:12px;margin-bottom:12px' }, h('b', {}, '⏳ AZIZ is checking your ID'), h('p', { style: 'margin:6px 0 0' }, 'You sent: ' + (st.idTypeName || 'ID') + (st.requestedAtMs ? ' on ' + new Date(st.requestedAtMs).toLocaleDateString('en-IN') : '') + '. You can replace the file if it was unclear.'))
      : st.status === 'rejected'
        ? h('div', { style: 'padding:12px 14px;border:1px solid #e5484d;border-radius:12px;margin-bottom:12px' }, h('b', {}, 'Your ID could not be verified'), h('p', { style: 'margin:6px 0 0' }, st.note ? 'AZIZ says: ' + st.note : 'Please upload a clearer copy and ask again.'))
        : null;
    const grid = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px 16px;align-items:start' },
      h('label', { style: 'display:flex;flex-direction:column;gap:6px' }, 'Government ID *', pick), h('label', { style: 'display:flex;flex-direction:column;gap:6px' }, 'Document *', file));
    box.replaceChildren(...[head, st.status === 'none' ? steps : null, grid, info, h('div', { style: 'display:flex;gap:12px;align-items:center;flex-wrap:wrap' }, go, msg)].filter(Boolean));
  };
  paint();
}
