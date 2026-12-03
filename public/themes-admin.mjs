// Super Admin theme tools (Mark 3, batch B7): publish and update marketplace themes with readability checks, see who uses each theme, roll a theme back, give a school a theme,
// and fix schools wearing a premium theme their plan does not include. Every change is made by a server function, which checks it and keeps the version history and audit log.
// Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.tm-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.tm-row input[type=text],.tm-row select{flex:1;min-width:160px}.tm-wrap{overflow-x:auto}.tm-wrap table{width:100%;border-collapse:collapse}'
  + '.tm-wrap th,.tm-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.tm-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.tm-sw{display:inline-flex;gap:3px;vertical-align:middle}'
  + '.tm-sw i{width:18px;height:18px;border-radius:4px;border:1px solid #888;display:inline-block}.tm-bad{color:#b3261e}.tm-warn{color:#8a5a00}.tm-ok{color:#1b6b3a}.tm-pick{display:flex;flex-direction:column;gap:.2rem;font-size:.85rem}.tm-pick input[type=color]{width:64px;height:36px;padding:0}';
const TABS = [['themes', 'Marketplace themes'], ['edit', 'Publish or update'], ['history', 'Versions and rollback'], ['schools', 'Schools']];
const hex = (v) => (/^#[0-9a-fA-F]{6}$/.test(String(v)) ? String(v) : '#000000');
const dim = (c) => '#' + [1, 3, 5].map((at) => Math.round(parseInt(hex(c).slice(at, at + 2), 16) * 0.75).toString(16).padStart(2, '0')).join('');
const when = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().replace('T', ' ').slice(0, 16) + ' IST' : '');
const ask = (toast, q) => { const v = window.prompt(q + ' (at least 5 characters)', ''); return v && v.trim().length >= 5 ? v.trim() : (v === null ? '' : (toast('Give a reason of at least 5 characters.'), '')); };
const table = (h, head, rows) => h('div', { class: 'tm-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing to show.'))])));
const swatch = (h, t) => h('span', { class: 'tm-sw' }, [t.navy, t.ivory, t.gold].map((c) => h('i', { style: 'background:' + hex(c) })));
const verdict = (h, check) => (check.problems.length ? h('span', { class: 'tm-bad' }, 'Too hard to read') : check.warnings.length ? h('span', { class: 'tm-warn' }, 'Weak in places') : h('span', { class: 'tm-ok' }, 'Readable'));
const state = { draft: null };

export async function viewThemeTools({ h, show, toast, parts }) {
  let tab = parts[1] || 'themes'; if (!TABS.some(([k]) => k === tab)) tab = 'themes'; let hkey = '';
  const body = h('div', {}); const tabs = h('div', { class: 'tm-row' });
  const go = (k, key) => { tab = k; if (key !== undefined) hkey = key; draw(); };
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => go(k) }, l))); body.replaceChildren(); ({ themes, edit, history, schools })[tab]({ h, body, toast, go, hkey }); };
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Theme tools'), h('p', { class: 'muted' }, 'Every change is checked on the server, numbered as a new version and written to the audit log. A theme that is too hard to read cannot be published. Removing a theme sends the schools that use it back to the default colours.'), tabs, body));
  draw();
}

function themes({ h, body, toast, go }) {
  const out = h('div', {});
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminThemeList');
      out.replaceChildren(h('div', { class: 'tm-card' }, h('b', {}, r.items.length + ' of ' + r.limit + ' themes published'), h('div', { class: 'muted' }, r.schools + ' schools checked' + (r.truncated ? ' (only the first 500)' : '') + '. ' + (r.problems.length ? r.problems.length + ' of them wear a theme they should not.' : 'None wears a theme it should not.')),
        r.problems.length ? h('div', { class: 'tm-row' }, h('button', { class: 'btn gold', type: 'button', onclick: () => go('schools') }, 'Fix them')) : ''),
        table(h, ['Theme', 'Colours', 'Type', 'Version', 'Schools using it', 'Readability', ''], r.items.map((t) => [h('span', {}, h('b', {}, t.label), h('div', { class: 'muted' }, t.key)), swatch(h, t), t.premium ? 'Premium' : 'Free', 'v' + t.version,
          t.schools ? t.schools + (t.names.length ? ': ' + t.names.join(', ') + (t.schools > t.names.length ? ' and more' : '') : '') : 'None',
          h('span', {}, verdict(h, t.check), h('div', { class: 'muted' }, t.check.ratios.text ? 'Text contrast ' + t.check.ratios.text + ' to 1' : '')),
          h('span', { class: 'tm-row' }, h('button', { class: 'btn sm', type: 'button', onclick: () => { state.draft = { key: t.key, label: t.label, navy: t.navy, ivory: t.ivory, gold: t.gold, premium: t.premium, version: t.version }; go('edit'); } }, 'Update'),
            h('button', { class: 'btn sm', type: 'button', onclick: () => go('history', t.key) }, 'Versions'),
            h('button', { class: 'btn sm red', type: 'button', onclick: () => remove(t) }, 'Remove'))])));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  async function remove(t) {
    const reason = ask(toast, 'Why remove ' + t.label + '? ' + t.schools + ' school(s) use it today and will fall back to the default colours.'); if (!reason) return;
    try { const r = await call('adminThemeRemove', { key: t.key, reason }); toast('Removed. ' + r.affectedCount + ' school(s) now show the default colours.'); } catch (e) { toast(failText(e)); } load();
  }
  body.replaceChildren(h('div', { class: 'tm-row' }, h('button', { class: 'btn gold', type: 'button', onclick: () => { state.draft = null; go('edit'); } }, 'New theme')), out); load();
}

function edit({ h, body, toast, go }) {
  const d = state.draft; const out = h('div', {}); const pv = h('div', {}); let checked = false;
  const label = h('input', { type: 'text', maxlength: '40', placeholder: 'Theme name', value: d ? d.label : '' });
  const pick = (title, value) => { const i = h('input', { type: 'color', value: hex(value) }); i.addEventListener('input', () => { checked = false; paint(); }); return [h('label', { class: 'tm-pick' }, title, i), i]; };
  const [navyL, navy] = pick('Main colour', d ? d.navy : '#0b1f3a'); const [ivoryL, ivory] = pick('Background colour', d ? d.ivory : '#f6efdc'); const [goldL, gold] = pick('Accent colour', d ? d.gold : '#8a6a1f');
  const premium = h('input', { type: 'checkbox' }); premium.checked = !!(d && d.premium); label.addEventListener('input', () => { checked = false; paint(); });
  const draft = () => ({ ...(d ? { key: d.key } : {}), label: label.value.trim(), navy: navy.value, ivory: ivory.value, gold: gold.value, premium: premium.checked });
  function paint() {
    const t = draft(); pv.replaceChildren(h('div', { style: 'border-radius:10px;overflow:hidden;border:1px solid #888;margin:10px 0;max-width:520px' },
      h('div', { style: 'background:' + dim(t.navy) + ';color:' + hex(t.ivory) + ';padding:14px;font-weight:700' }, (t.label || 'Sample School') + '  ', h('span', { style: 'color:' + hex(t.gold) + ';font-weight:400' }, 'Admissions open')),
      h('div', { style: 'background:' + hex(t.ivory) + ';color:' + hex(t.navy) + ';padding:14px' }, 'Welcome to the school website. ', h('b', { style: 'color:' + hex(t.gold) }, 'Highlights look like this.'))),
      h('div', { class: 'muted' }, 'The top bar uses the main colour darkened by a quarter, exactly as the school page does.'));
  }
  async function check() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Checking...'));
    try {
      const r = await call('adminThemePreview', { draft: draft() }); checked = r.problems.length === 0;
      out.replaceChildren(h('div', { class: 'tm-card' }, h('b', {}, r.isNew ? 'New theme, version 1' : 'Update to version ' + r.version + (r.changes.length ? ' (changes: ' + r.changes.join(', ') + ')' : ' (nothing changed)')),
        h('div', { class: 'muted' }, 'Contrast: text ' + r.ratios.text + ' to 1, accent on background ' + r.ratios.accent + ' to 1, accent on main colour ' + r.ratios.accentOnMain + ' to 1.'),
        r.usedBy ? h('div', {}, r.usedBy + ' school(s) use this theme and will see the change at once.' + (r.wouldLosePremium ? ' Of these, ' + r.wouldLosePremium + ' have no Premium themes feature and would lose it.' : '')) : '',
        ...r.problems.map((p) => h('div', { class: 'tm-bad' }, p)), ...r.warnings.map((p) => h('div', { class: 'tm-warn' }, p)), r.problems.length ? '' : h('div', { class: 'tm-ok' }, 'Ready to save.')));
    } catch (e) { checked = false; out.replaceChildren(h('div', { class: 'tm-bad' }, failText(e))); }
  }
  async function save() {
    if (!checked) { toast('Press Check first.'); return; }
    const reason = ask(toast, d ? 'Why save a new version of ' + d.label + '?' : 'Why publish this theme?'); if (!reason) return;
    try { const r = await call('adminThemeSave', { draft: draft(), reason, ...(d ? { expectedVersion: d.version } : {}) }); toast('Saved as version ' + r.version + '.'); state.draft = null; go('themes'); } catch (e) { toast(failText(e)); }
  }
  body.replaceChildren(h('h3', {}, d ? 'Update ' + d.label + ' (now version ' + d.version + ')' : 'New marketplace theme'), h('div', { class: 'tm-row' }, label, navyL, ivoryL, goldL, h('label', { class: 'tm-pick' }, 'Premium', premium)), pv,
    h('div', { class: 'tm-row' }, h('button', { class: 'btn', type: 'button', onclick: check }, 'Check'), h('button', { class: 'btn gold', type: 'button', onclick: save }, 'Save'), h('button', { class: 'btn', type: 'button', onclick: () => { state.draft = null; go('themes'); } }, 'Cancel')), out);
  paint();
}

function history({ h, body, toast, go, hkey }) {
  const out = h('div', {}); const key = h('input', { type: 'text', maxlength: '20', placeholder: 'Theme key, for example mk-a1b2c3', value: hkey || '' });
  async function load() {
    const k = key.value.trim(); if (!k) { out.replaceChildren(h('div', { class: 'muted' }, 'Choose a theme on the first tab (Versions), or type its key.')); return; }
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminThemeHistory', { key: k });
      out.replaceChildren(h('div', { class: 'muted' }, r.live ? r.live.label + ' is live at version ' + r.live.version + '.' : 'This theme is not in the marketplace now.'),
        table(h, ['Version', 'Colours', 'Premium', 'Changes', 'By', 'When', ''], r.versions.map((v) => ['v' + v.version + (v.removed ? ' (removed)' : '') + (r.live && r.live.version === v.version ? ' (live)' : ''), swatch(h, v), v.premium ? 'Yes' : 'No', v.changes.join(', '), v.by, when(v.atMs),
          r.live && !v.removed && r.live.version !== v.version ? h('button', { class: 'btn sm', type: 'button', onclick: async () => { const reason = ask(toast, 'Why go back to version ' + v.version + '? Schools see it at once.'); if (!reason) return; try { const x = await call('adminThemeRollback', { key: k, version: v.version, reason }); toast('Saved as version ' + x.version + '.'); } catch (e) { toast(failText(e)); } load(); } }, 'Roll back to this') : ''])));
    } catch (e) { out.replaceChildren(h('div', { class: 'tm-bad' }, failText(e))); }
  }
  key.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') load(); });
  body.replaceChildren(h('div', { class: 'tm-row' }, key, h('button', { class: 'btn gold', type: 'button', onclick: load }, 'Show')), out); load();
}

function schools({ h, body, toast }) {
  const out = h('div', {}); const id = h('input', { type: 'text', maxlength: '40', placeholder: 'School id (for example north-star)' }); const theme = h('input', { type: 'text', maxlength: '40', placeholder: 'Theme key (classic, royal, or mk-...)' });
  async function assign(schoolId, key, why) {
    const reason = ask(toast, why); if (!reason) return;
    try { const r = await call('adminThemeAssign', { schoolId, theme: key, reason }); toast('Theme changed from ' + (r.before || '(none)') + ' to ' + r.after + '.'); } catch (e) { toast(failText(e)); } load();
  }
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminThemeList');
      out.replaceChildren(h('h3', {}, 'Schools wearing a theme they should not'), table(h, ['School', 'Theme', 'Problem', ''], r.problems.map((p) => [p.name || p.schoolId, p.label || p.theme, p.kind === 'removed' ? 'The theme was removed, so the page shows the default colours' : 'Premium theme, but the plan does not include Premium themes',
        h('button', { class: 'btn sm', type: 'button', onclick: () => assign(p.schoolId, 'classic', 'Why reset ' + (p.name || p.schoolId) + ' to the Classic theme?') }, 'Reset to Classic')])),
        h('div', { class: 'muted' }, 'A school owner can still pick a premium theme from the browser; this list shows when that has happened.'));
    } catch (e) { out.replaceChildren(h('div', { class: 'tm-bad' }, failText(e))); }
  }
  body.replaceChildren(h('h3', {}, 'Give one school a theme'), h('div', { class: 'tm-row' }, id, theme, h('button', { class: 'btn gold', type: 'button', onclick: () => { const s = id.value.trim(); const k = theme.value.trim(); if (!s || !k) { toast('Type the school id and the theme key.'); return; } assign(s, k, 'Why change the theme of ' + s + '?'); } }, 'Set theme')), out); load();
}
