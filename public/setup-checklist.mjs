// Tuition setup checklist on the dashboard (tuition owners only). The server works out every step from the saved setup, so the
// percentage is always the real one. Each button opens the existing Settings screen or the existing admission form: nothing here
// keeps its own copy of the configuration.
const STEPS = {
  profile: ['Professional profile', 'Tuition name, your name, qualification, experience, locality, teaching mode and photograph.', 'Complete profile'],
  classes: ['Classes', 'The classes you teach.', 'Choose classes'],
  subjects: ['Subjects', 'Your subject list.', 'Add subjects'],
  mapping: ['Class-subject mapping', 'Default subjects for each class. Templates are optional.', 'Map subjects'],
  fees: ['Fee settings', 'Monthly fee for each class, due day and payment details.', 'Set fees'],
  branding: ['Personal branding', 'Logo, receipt branding and your profile card or poster.', 'Set up branding'],
  student: ['First student', 'Add a student with the admission form. Your classes and subjects load in it.', 'Add student'],
};
// Where each step opens. Settings sections and sub-pages are the ones academic-ui.mjs already has.
export const SETUP_TARGETS = {
  profile: { sec: 'profile' }, classes: { sec: 'academic', sub: 'classes' }, subjects: { sec: 'academic', sub: 'library' }, mapping: { sec: 'academic', sub: 'mapping' },
  fees: { sec: 'fees', fsub: 'class' }, branding: { sec: 'branding' }, student: null,
};

function css() {
  if (document.getElementById('sc-css')) return;
  const g = 'var(--ob-gold, var(--gold, #d4af37))'; const line = 'var(--ob-line, var(--line, rgba(212,175,55,.25)))';
  document.head.append(Object.assign(document.createElement('style'), { id: 'sc-css', textContent:
    '.sc{border:1px solid ' + line + ';border-radius:16px;padding:1.1rem 1.2rem;margin:0 0 1.2rem;background:linear-gradient(145deg,rgba(212,175,55,.07),rgba(212,175,55,.01))}' +
    '.sc-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.8rem}.sc-top h2{margin:0;font-size:1.15rem}.sc-top p{margin:.15rem 0 0;opacity:.75;font-size:.88rem}' +
    '.sc-pct{font:700 1.6rem/1 inherit;color:' + g + ';font-variant-numeric:tabular-nums}.sc-bar{height:8px;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden;margin:.8rem 0 1rem}' +
    '.sc-bar i{display:block;height:100%;background:linear-gradient(90deg,#b88a2e,#f3dfa2);border-radius:99px;transition:width .4s}' +
    '.sc-list{list-style:none;margin:0;padding:0;display:grid;gap:.5rem}.sc-list li{display:flex;flex-wrap:wrap;align-items:center;gap:.6rem .9rem;padding:.7rem .85rem;border:1px solid ' + line + ';border-radius:12px}' +
    '.sc-list li.done{opacity:.7;padding:.45rem .85rem;flex-wrap:nowrap}.sc-list li.done .sc-txt{flex:1 1 auto}.sc-mark{flex:0 0 26px;height:26px;border-radius:50%;display:grid;place-items:center;border:1.5px solid ' + line + ';font-weight:700;font-size:.8rem}' +
    '.sc-list li.done .sc-mark{background:' + g + ';border-color:' + g + ';color:#120d02}.sc-txt{flex:1 1 220px;min-width:0}.sc-txt b{display:block}.sc-txt small{display:block;opacity:.75;font-size:.82rem}' +
    '.sc-txt em{font-style:normal;font-size:.78rem;opacity:.85}.sc-acts{display:flex;gap:.4rem;flex-wrap:wrap}.sc-acts button{min-height:36px}.sc-link{background:none;border:0;color:inherit;opacity:.75;text-decoration:underline;cursor:pointer;padding:.3rem}' +
    '.sc-tag{font-size:.72rem;letter-spacing:.06em;text-transform:uppercase;border:1px solid ' + line + ';border-radius:99px;padding:.1rem .5rem;opacity:.85}' +
    '.sc-mini{display:flex;justify-content:flex-end;margin:0 0 .8rem}' +
    '@media(max-width:560px){.sc{padding:.9rem}.sc-acts{width:100%}.sc-acts button{flex:1}}' }));
}

// box: where the checklist goes. open(step): opens the screen for a step. The whole card is left out when setup is complete.
export async function mountSetupChecklist({ h, api, box, open }) {
  css();
  const holder = h('div', { 'data-setup': '1' }); box.prepend(holder);
  const act = async (action, step) => { try { draw(await api('tuitionSetupStatus', { action, step })); } catch { /* keep what is shown */ } };
  const draw = (r) => {
    if (!r || r.complete) { holder.replaceChildren(); return; }
    if (r.dismissed) { holder.replaceChildren(h('div', { class: 'sc-mini' }, h('button', { type: 'button', class: 'sc-link', onclick: () => act('restore') }, 'Show setup guide (' + r.percent + '% done)'))); return; }
    const left = r.steps.filter((s) => !s.done).length;
    holder.replaceChildren(h('section', { class: 'sc', 'aria-labelledby': 'sc-h' },
      h('div', { class: 'sc-top' }, h('div', {}, h('h2', { id: 'sc-h' }, 'Set up your tuition'), h('p', {}, left + ' of ' + r.steps.length + ' steps left. Skip any step and come back to it later.')),
        h('div', { style: 'display:flex;align-items:center;gap:.8rem' }, h('span', { class: 'sc-pct' }, r.percent + '%'), h('button', { type: 'button', class: 'sc-link', onclick: () => act('dismiss') }, 'Hide'))),
      h('div', { class: 'sc-bar', role: 'progressbar', 'aria-label': 'Setup complete', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(r.percent) }, h('i', { style: 'width:' + r.percent + '%' })),
      h('ol', { class: 'sc-list' }, r.steps.map((s, i) => {
        const [title, desc, btn] = STEPS[s.id] || [s.id, '', 'Open'];
        const missing = s.items.filter((x) => !x.done).map((x) => x.label);
        const note = s.done ? 'Done' : s.total > 1 ? s.doneCount + ' of ' + s.total + ' done · still needed: ' + missing.join(', ') : s.detail === '0/0' ? 'Choose your classes first' : s.detail ? s.detail + ' classes done' : '';
        return h('li', { class: s.done ? 'done' : '', 'data-step': s.id }, h('span', { class: 'sc-mark', 'aria-hidden': 'true' }, s.done ? '✓' : String(i + 1)),
          h('div', { class: 'sc-txt' }, h('b', {}, title, s.skipped ? h('span', { class: 'sc-tag', style: 'margin-left:.5rem' }, 'Skipped') : null), s.done ? null : h('small', {}, desc), note && !s.done ? h('em', {}, note) : null),
          s.done ? h('span', { class: 'sc-tag' }, 'Done') : h('div', { class: 'sc-acts' },
            h('button', { type: 'button', class: s.skipped ? '' : 'gold', onclick: () => open(s.id) }, btn),
            h('button', { type: 'button', class: 'sc-link', onclick: () => act(s.skipped ? 'unskip' : 'skip', s.id) }, s.skipped ? 'Undo skip' : 'Skip for now')));
      }))));
  };
  try { draw(await api('tuitionSetupStatus')); } catch { holder.replaceChildren(); }
}
