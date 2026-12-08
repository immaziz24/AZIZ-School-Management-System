// AZIZ One: the "My AZIZ ID" card (ECO025). The server decides which ID this account holds; this file only shows and copies it.
export function mountAuidCard({ inst, call, h, body }) {
  const value = h('b', { style: 'font-family:monospace;letter-spacing:.08em;user-select:all' }, 'Loading.');
  const label = h('small', {}, 'AZIZ ID');
  const note = h('p', { class: 'hint', role: 'status' }, '');
  const copy = h('button', { type: 'button', disabled: true, onclick: async () => {
    try { await navigator.clipboard.writeText(value.textContent); note.textContent = 'Copied.'; }
    catch { window.getSelection().selectAllChildren(value); note.textContent = 'Press Ctrl+C, or long-press the ID, to copy it.'; }
  } }, 'Copy ID');
  const card = h('div', { class: 'card', style: 'margin-bottom:1rem;max-width:760px' }, label, value, h('div', { class: 'actions' }, copy), note);
  body.append(card);
  call('institutionAuidGet', { tenantId: inst.tenantId }).then((r) => {
    label.textContent = 'AZIZ ID · ' + r.label; value.textContent = r.auid; copy.disabled = false;
    note.textContent = 'You can share this ID. It is not a password and gives nobody access to your account.';
  }).catch((error) => {
    // The server part may not be published yet: then show nothing rather than an error.
    if (String(error && error.code).endsWith('unimplemented')) { card.remove(); return; }
    value.textContent = 'Not available'; note.textContent = 'Could not load your ID. Open this page again in a minute.';
  });
}
