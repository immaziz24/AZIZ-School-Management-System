// Super Admin › Legal & Compliance › Policies and Acceptance records (Legal & Compliance Mark 02 Phases 05 and 06, LC-014 to LC-020).
// Drafts are edited here and published as numbered versions that never change again; going back publishes the old wording as a new
// version. Nothing is ticked for the owner: publishing needs his approval tick, a choice between "small correction" and "important
// change", and a date. A draft with an [OPEN: ...] item cannot be published. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (data) => (await httpsCallable(getFunctions(app, 'asia-south1'), 'adminPolicy')(data || {})).data;
const failText = (e) => (e && e.message && !/^(internal|nan)$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');
const day = (ms) => (ms ? new Date(ms).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-');
const AUD = [['all', 'Everyone'], ['institution', 'Every owner'], ['school-owner', 'School owner'], ['coaching-owner', 'Coaching owner'], ['tuition-teacher', 'Tuition teacher'], ['staff', 'Staff'], ['parent', 'Parent'], ['student', 'Student']];
const AUD_NAME = Object.fromEntries(AUD);
const STYLE = '.pl-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.pl-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.45rem 0}'
  + '.pl-sec{border:1px solid var(--line);border-radius:10px;padding:.7rem .8rem;margin:.6rem 0}.pl-sec textarea{width:100%;min-height:130px;font:inherit}.pl-sec input[type=text]{min-width:220px}'
  + '.pl-aud{display:flex;gap:.6rem;flex-wrap:wrap;font-size:.88rem}.pl-aud label{display:flex;gap:.25rem;align-items:center}.pl-open{border-left:4px solid var(--red,#b3261e);padding:.5rem .8rem;margin:.6rem 0;background:rgba(179,38,30,.06)}'
  + '.pl-ok{color:var(--green,#1b6b3a)}.pl-bad{color:var(--red,#b3261e)}.pl-warn{color:var(--gold,#8a5a00)}.pl-wrap{overflow-x:auto}.pl-wrap table{width:100%;border-collapse:collapse}.pl-wrap th,.pl-wrap td{text-align:left;padding:7px 9px;border-bottom:1px solid var(--line);vertical-align:top}'
  + '.pl-doc h4{margin:1rem 0 .3rem}.pl-doc p{margin:.35rem 0}.pl-chip{display:inline-block;font-size:.75rem;border:1px solid var(--line);border-radius:999px;padding:0 .45rem;margin-left:.3rem}.pl-mono{font-family:ui-monospace,monospace;font-size:.82rem}';
const table = (h, head, rows) => h('div', { class: 'pl-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing to show.'))])));
// Same rule as the server: a section for "Every owner" also shows to school owners, coaching owners and tuition teachers.
export const sectionsFor = (sections, audience) => (sections || []).filter((x) => x.audiences.includes('all') || x.audiences.includes(audience) || (x.audiences.includes('institution') && ['school-owner', 'coaching-owner', 'tuition-teacher'].includes(audience)));
// Plain text in, elements out: blank lines make paragraphs, "- " lines make a list. Never HTML.
export function bodyNodes(h, text) {
  const out = []; for (const block of String(text || '').split(/\n\s*\n/)) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean); if (!lines.length) continue; let list = null; let para = [];
    const flush = () => { if (para.length) { out.push(h('p', {}, para.join(' '))); para = []; } };
    for (const l of lines) { if (/^- /.test(l)) { flush(); if (!list) { list = h('ul', {}); out.push(list); } list.append(h('li', {}, l.slice(2))); } else { list = null; para.push(l); } }
    flush();
  }
  return out;
}

export async function policiesTab({ h, box, toast, parts = [] }) {
  const sub = h('div', {}); let data;
  box.replaceChildren(h('style', {}, STYLE), h('div', { class: 'muted' }, 'Loading...'));
  try { data = await call({ action: 'list' }); } catch (e) { box.replaceChildren(h('style', {}, STYLE), h('div', { class: 'pl-bad' }, failText(e))); return; }
  const type = data.types.some((t) => t.type === parts[2]) ? parts[2] : '';
  const status = (t) => {
    const out = [];
    if (t.current) out.push(h('span', { class: 'pl-ok' }, 'Version ' + t.current.n + ' in force since ' + day(t.current.effectiveAtMs) + ' · acceptance key ' + t.current.acceptanceKey));
    else out.push(h('span', { class: 'muted' }, t.type === 'dps' ? 'Not published yet, so owners are not asked to accept it.' : 'Nothing published here yet, so the website still shows the fixed page' + (t.legacyKey ? ' (version ' + t.legacyKey + ')' : '') + '.'));
    if (t.upcoming) out.push(h('div', { class: 'pl-warn' }, 'Version ' + t.upcoming.n + ' takes effect on ' + day(t.upcoming.effectiveAtMs) + (t.upcoming.material ? ' and asks people to accept again' : '') + '.'));
    out.push(h('div', { class: 'muted' }, 'Draft: ' + t.draftSections + ' sections · ' + (t.draftBuiltIn ? 'first draft from AZIZ, not saved yet' : 'revision ' + t.draftRev) + (t.draftOpen ? ' · ' : '')), t.draftOpen ? h('span', { class: 'pl-bad' }, t.draftOpen + ' open item' + (t.draftOpen === 1 ? '' : 's') + ' to decide') : '');
    return out;
  };
  const approvals = h('details', { class: 'pl-card' }, h('summary', {}, h('b', {}, 'Owner decisions the terms use: ' + data.approvals.length + ', of which ' + data.approvals.filter((a) => a.status !== 'approved').length + ' still open')),
    h('p', { class: 'muted' }, 'Only decisions marked approved are written into the terms. An open one stays as [OPEN: ...] in the draft, and the draft cannot be published until it is decided.'),
    table(h, ['Decision', 'Status', 'What was decided'], data.approvals.map((a) => [a.what, h('span', { class: a.status === 'approved' ? 'pl-ok' : 'pl-bad' }, a.status === 'approved' ? 'Approved ' + a.decided : 'Open'), a.value])));
  const cards = h('div', {}, ...data.types.map((t) => h('div', { class: 'pl-card' }, h('div', { class: 'pl-row', style: 'justify-content:space-between' }, h('b', {}, t.name),
    h('a', { class: 'btn' + (t.type === type ? ' gold' : ''), href: '#/legal/policies/' + t.type }, t.type === type ? 'Open now' : 'Open')), ...status(t))));
  // LC-035: how people hear about an important change (shown in the Account Centre until it takes effect).
  const nf = h('div', { class: 'pl-card' }, h('div', { class: 'muted' }, 'Loading notice settings...'));
  call({ action: 'notifyGet' }).then((s) => { const inApp = h('input', { type: 'checkbox' }); inApp.checked = s.inApp; const nm = h('div', { role: 'status' });
    nf.replaceChildren(h('b', {}, 'Change notices'), h('label', { style: 'display:flex;gap:.4rem;align-items:center' }, inApp, 'Show an important change in the Account Centre until it takes effect'),
      h('p', { class: 'muted' }, 'Emailing owners about a change is not set up yet; the notice in the Account Centre is what people see.'),
      h('button', { class: 'btn', type: 'button', onclick: async () => { try { await call({ action: 'notifySet', inApp: inApp.checked }); nm.className = 'pl-ok'; nm.textContent = 'Saved.'; } catch (e) { nm.className = 'pl-bad'; nm.textContent = failText(e); } } }, 'Save notice settings'), nm); }).catch((e) => nf.replaceChildren(h('div', { class: 'pl-bad' }, failText(e))));
  box.replaceChildren(h('style', {}, STYLE), h('p', { class: 'muted' }, 'Each policy is published as a numbered version with a fingerprint (SHA-256) of its exact wording. A published version is never edited or removed. Going back publishes the old wording again as a new version.'), approvals, nf, cards, sub);
  if (type) await openType({ h, sub, toast, t: data.types.find((x) => x.type === type), mode: parts[3] || 'edit' });
}

// LC-040: which language is being worked on. English first; Bengali and Hindi only as checked translations.
let LOC = 'en'; const LOC_NAME = { en: 'English', bn: 'Bengali (বাংলা)', hi: 'Hindi (हिन्दी)' };
const withLoc = (data) => ({ ...data, locale: LOC });
async function openType({ h, sub, toast, t, mode }) {
  const MODES = [['edit', 'Edit draft'], ['preview', 'Preview by role'], ['changes', 'Changes'], ['publish', 'Publish'], ['versions', 'Versions']];
  if (!MODES.some(([k]) => k === mode)) mode = 'edit';
  const body = h('div', {});
  const locSel = h('select', { 'aria-label': 'Language', onchange: () => { LOC = locSel.value; openType({ h, sub, toast, t, mode }); } }, ...Object.entries(LOC_NAME).map(([k, l]) => h('option', { value: k }, l))); locSel.value = LOC;
  sub.replaceChildren(h('div', { class: 'pl-card' }, h('h3', {}, t.name), h('div', { class: 'pl-row' }, h('label', {}, 'Language ', locSel), LOC === 'en' ? '' : h('span', { class: 'pl-warn' }, 'A translation is published only after you tick that a qualified person checked it. It never asks anyone to accept again by itself.')), h('div', { class: 'pl-row' }, ...MODES.map(([k, l]) => h('a', { class: 'btn' + (k === mode ? ' gold' : ''), href: '#/legal/policies/' + t.type + '/' + k, 'aria-current': k === mode ? 'page' : null }, l))), body));
  body.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
  try { await ({ edit: editMode, preview: previewMode, changes: changesMode, publish: publishMode, versions: versionsMode })[mode]({ h, body, toast, t }); }
  catch (e) { body.replaceChildren(h('div', { class: 'pl-bad' }, failText(e))); }
}

const openBox = (h, open) => (open.length ? h('div', { class: 'pl-open' }, h('b', {}, open.length + ' open item' + (open.length === 1 ? '' : 's') + ' for the owner: '), h('ul', {}, ...open.map((o) => h('li', {}, o.title + ': ' + o.text)))) : h('div', { class: 'pl-ok' }, 'No open items.'));

async function editMode({ h, body, toast, t }) {
  const g = await call(withLoc({ action: 'get', type: t.type })); let rev = g.draft.rev || 0; const secs = g.draft.sections.map((x) => ({ ...x, audiences: [...x.audiences] }));
  const list = h('div', {}); const msg = h('div', { role: 'status' }); const openArea = h('div', {}, openBox(h, g.open));
  const draw = () => list.replaceChildren(...secs.map((x, i) => {
    const id = h('input', { type: 'text', value: x.id, 'aria-label': 'Section id', oninput: (e) => { x.id = e.target.value; } });
    const title = h('input', { type: 'text', value: x.title, 'aria-label': 'Section title', style: 'flex:1', oninput: (e) => { x.title = e.target.value; } });
    const text = h('textarea', { 'aria-label': 'Wording of ' + x.title, oninput: (e) => { x.body = e.target.value; } }); text.value = x.body;
    const aud = h('div', { class: 'pl-aud', role: 'group', 'aria-label': 'Who it is for' }, ...AUD.map(([k, l]) => { const c = h('input', { type: 'checkbox', onchange: (e) => { x.audiences = e.target.checked ? [...new Set([...x.audiences, k])] : x.audiences.filter((a) => a !== k); } }); c.checked = x.audiences.includes(k); return h('label', {}, c, l); }));
    const mv = (d) => { const j = i + d; if (j < 0 || j >= secs.length) return; [secs[i], secs[j]] = [secs[j], secs[i]]; draw(); };
    return h('div', { class: 'pl-sec' }, h('div', { class: 'pl-row' }, h('b', {}, String(i + 1) + '.'), title, id), aud, text,
      h('div', { class: 'pl-row' }, h('button', { class: 'btn', type: 'button', onclick: () => mv(-1) }, 'Move up'), h('button', { class: 'btn', type: 'button', onclick: () => mv(1) }, 'Move down'),
        h('button', { class: 'btn', type: 'button', onclick: () => { secs.splice(i, 1); draw(); } }, 'Remove section')));
  }));
  draw();
  const save = h('button', { class: 'btn gold', type: 'button', onclick: async () => {
    save.disabled = true; msg.textContent = 'Saving...';
    try { const r = await call(withLoc({ action: 'saveDraft', type: t.type, sections: secs, baseRev: rev })); rev = r.rev; msg.className = 'pl-ok'; msg.textContent = 'Saved as revision ' + r.rev + '. Fingerprint ' + r.hash.slice(0, 12) + '. Nothing is published.'; openArea.replaceChildren(openBox(h, r.open)); if (toast) toast('Draft saved'); }
    catch (e) { msg.className = 'pl-bad'; msg.textContent = failText(e); } finally { save.disabled = false; } } }, 'Save draft');
  if (LOC !== 'en' && !secs.length) { const cm = h('div', { role: 'status' });
    body.replaceChildren(h('p', {}, 'No ' + LOC_NAME[LOC] + ' translation yet. Start from the English version in force, then translate each section and save.'),
      h('button', { class: 'btn gold', type: 'button', onclick: async () => { cm.className = 'muted'; cm.textContent = 'Copying...'; try { await call(withLoc({ action: 'copyEnglish', type: t.type, baseRev: rev })); openType({ h, sub: body.closest('.pl-card').parentElement, toast, t, mode: 'edit' }); } catch (e) { cm.className = 'pl-bad'; cm.textContent = failText(e); } } }, 'Start from the English version'), cm);
    return; }
  body.replaceChildren(h('p', { class: 'muted' }, (g.draft.builtIn ? 'This is AZIZ\'s first draft. It is saved only when you press Save draft. ' : 'Revision ' + rev + ', saved ' + when(g.draft.savedAtMs) + ' by ' + (g.draft.savedBy || '-') + '. ')
    + 'Write plain text: a blank line starts a new paragraph and a line starting with "- " is a list item. {{proprietor}}, {{addressText}}, {{supportEmail}}, {{phoneDisplay}}, {{displayName}} and {{website}} are filled in from the business identity.'),
  openArea, list, h('div', { class: 'pl-row' }, h('button', { class: 'btn', type: 'button', onclick: () => { secs.push({ id: 'section-' + (secs.length + 1), title: 'New section', audiences: ['all'], body: 'Write here.' }); draw(); } }, 'Add section'), save), msg);
}

async function previewMode({ h, body, t }) {
  const g = await call(withLoc({ action: 'get', type: t.type })); const out = h('div', { class: 'pl-doc' });
  const sel = h('select', { 'aria-label': 'Show as', onchange: () => draw() }, ...AUD.filter(([k]) => k !== 'all' && k !== 'institution').map(([k, l]) => h('option', { value: k }, l)));
  const draw = () => { const list = sectionsFor(g.draft.sections, sel.value);
    out.replaceChildren(h('p', { class: 'muted' }, list.length + ' of ' + g.draft.sections.length + ' sections show when read as: ' + AUD_NAME[sel.value] + '. This is the draft, not the published page.'),
      ...list.flatMap((x, i) => [h('h4', {}, (i + 1) + '. ' + x.title, ...x.audiences.map((a) => h('span', { class: 'pl-chip' }, AUD_NAME[a] || a))), ...bodyNodes(h, x.body)])); };
  body.replaceChildren(h('div', { class: 'pl-row' }, h('label', {}, 'Show as ', sel)), out); draw();
}

async function changesMode({ h, body, t }) {
  const d = await call(withLoc({ action: 'diff', type: t.type }));
  body.replaceChildren(h('p', {}, d.against ? 'Draft compared with published version ' + d.against + '.' : 'Nothing is published yet, so every section is new.'),
    table(h, ['Change', 'Sections'], [['Added', d.added.join(', ') || '-'], ['Changed', d.changed.join(', ') || '-'], ['Removed', d.removed.join(', ') || '-'], ['Unchanged', String(d.unchanged)]]), openBox(h, d.open));
}

// The publish form, used for a new version and for going back. Nothing is preselected.
function publishForm(h, t, { label, extra, onGo }) {
  const name = 'pl-chg-' + Math.random().toString(36).slice(2, 7);
  const minor = h('input', { type: 'radio', name, value: 'minor' }); const material = h('input', { type: 'radio', name, value: 'material' });
  const date = h('input', { type: 'date', 'aria-label': 'Takes effect on' }); const ok = h('input', { type: 'checkbox' }); const tr = h('input', { type: 'checkbox' }); const msg = h('div', { role: 'status' });
  const go = h('button', { class: 'btn gold', type: 'button', onclick: async () => {
    const change = minor.checked ? 'minor' : material.checked ? 'material' : '';
    const effectiveAtMs = date.value ? new Date(date.value + 'T00:00:00+05:30').getTime() : 0;
    // Said here first, in the same order as the server checks; the server checks again anyway. Never sends an empty date as a number.
    const missing = !ok.checked ? 'Tick the owner approval box first.' : LOC !== 'en' && !tr.checked ? 'Tick that a qualified person checked the translation.' : LOC !== 'en' ? (!effectiveAtMs ? 'Choose the date it takes effect.' : '') : !change ? 'Choose whether this is a small correction or an important change.' : !effectiveAtMs ? 'Choose the date it takes effect.' : '';
    if (missing) { msg.className = 'pl-bad'; msg.textContent = missing; return; }
    go.disabled = true; msg.className = 'muted'; msg.textContent = 'Publishing...';
    try { const r = await onGo({ change: LOC === 'en' ? change : 'minor', effectiveAtMs: Math.max(effectiveAtMs, Date.now()), approve: ok.checked, translationApproved: tr.checked });
      msg.className = 'pl-ok'; msg.textContent = 'Published version ' + r.version + ', taking effect ' + day(r.effectiveAtMs) + '. Fingerprint ' + r.contentHash.slice(0, 12) + '. ' + (r.asksAgain ? 'People will be asked to accept it (key ' + r.acceptanceKey + ').' : 'Nobody is asked to accept again.'); }
    catch (e) { msg.className = 'pl-bad'; msg.textContent = failText(e); } finally { go.disabled = false; } } }, label);
  return h('div', { class: 'pl-card' }, extra || '', h('fieldset', { style: 'border:0;padding:0;margin:.4rem 0' }, h('legend', {}, 'What kind of change is it?'),
    h('label', { style: 'display:flex;gap:.4rem;align-items:center' }, minor, 'Small correction (spelling, wording, contact details). Nobody is asked to accept again.'),
    h('label', { style: 'display:flex;gap:.4rem;align-items:center' }, material, 'Important change to rights or duties. People are asked to accept again' + (t.kind === 'contract' && t.type !== 'privacy' ? ' and it needs at least 30 days\' notice.' : '.'))),
  h('div', { class: 'pl-row' }, h('label', {}, 'Takes effect on ', date)),
  h('label', { style: 'display:flex;gap:.4rem;align-items:center;margin:.4rem 0' }, ok, 'I, the owner, have read this version and approve publishing it.'),
  LOC === 'en' ? '' : h('label', { style: 'display:flex;gap:.4rem;align-items:center;margin:.4rem 0' }, tr, 'A qualified person checked this ' + LOC_NAME[LOC] + ' translation against the English version. It is not a machine translation published as it is.'),
  h('div', { class: 'pl-row' }, go), msg);
}

async function publishMode({ h, body, t }) {
  const [g, d, list] = await Promise.all([call(withLoc({ action: 'get', type: t.type })), call(withLoc({ action: 'diff', type: t.type })), call({ action: 'list' })]);
  const latest = LOC === 'en' ? (list.types.find((x) => x.type === t.type) || {}).latest || 0 : ((list.translations || {})[t.type + '__' + LOC] || {}).latest || 0;
  body.replaceChildren(h('p', {}, 'You are publishing draft revision ' + (g.draft.rev || 0) + ' (fingerprint ' + (g.hash || '').slice(0, 12) + ') as version ' + (latest + 1) + '. Added ' + d.added.length + ', changed ' + d.changed.length + ', removed ' + d.removed.length + ' sections.'),
    openBox(h, g.open), g.draft.builtIn ? h('p', { class: 'pl-warn' }, 'Save the draft first (Edit draft › Save draft).') : '',
    h('p', { class: 'muted' }, 'A lawyer should review a policy before it is published. Publishing changes the website page for ' + t.name + ' on the date you choose. A version published later replaces any version that is still waiting for its date.'),
    publishForm(h, t, { label: 'Publish version ' + (latest + 1), onGo: (x) => call(withLoc({ action: 'publish', type: t.type, draftRev: g.draft.rev || 0, hash: g.hash, expectedLatest: latest, ...x })) }));
}

async function versionsMode({ h, body, t }) {
  const r = await call(withLoc({ action: 'versions', type: t.type })); const latest = r.versions.length ? r.versions[0].n : 0; const back = h('div', {});
  body.replaceChildren(table(h, ['Version', 'Takes effect', 'Published', 'By', 'Change', 'Acceptance key', 'Fingerprint', ''], r.versions.map((v) => [String(v.n) + (v.rollbackOf ? ' (wording of ' + v.rollbackOf + ')' : ''), day(v.effectiveAtMs), when(v.publishedAtMs), v.publishedBy,
    v.material ? 'Important' : 'Small correction', v.acceptanceKey, h('span', {}, h('span', { class: 'pl-mono' }, v.contentHash.slice(0, 16)), ' ', h('span', { class: v.hashOk ? 'pl-ok' : 'pl-bad' }, v.hashOk ? 'matches' : 'does not match')),
    v.n === latest ? '' : h('button', { class: 'btn', type: 'button', onclick: () => back.replaceChildren(publishForm(h, t, { label: 'Publish the wording of version ' + v.n + ' as version ' + (latest + 1), extra: h('p', {}, 'Going back to version ' + v.n + '. Its wording is published again as a new version; version ' + latest + ' stays in the history.'),
      onGo: (x) => call(withLoc({ action: 'rollback', type: t.type, to: v.n, expectedLatest: latest, ...x })) })) }, 'Go back to this wording')])), back);
}

export async function acceptanceTab({ h, box }) {
  box.replaceChildren(h('style', {}, STYLE), h('div', { class: 'muted' }, 'Loading...'));
  let r; try { r = await call({ action: 'acceptance' }); } catch (e) { box.replaceChildren(h('style', {}, STYLE), h('div', { class: 'pl-bad' }, failText(e))); return; }
  const POL = { terms: 'Terms', privacy: 'Privacy Policy', dps: 'Data-processing schedule', refund: 'Refund policy', delivery: 'Delivery policy', guardian: 'Guardian authorisation', marketing: 'AZIZ news (optional)', 'early-access': 'Early access (optional)' };
  const CAP = { institution: 'For the institution', personal: 'Own account', guardian: 'Parent or guardian', staff: 'Staff' };
  const HOW = { checkbox: 'Ticked box', migrated: 'Copied from older record' };
  const ACT = { accept: 'Accepted (contract)', acknowledge: 'Read (notice)', consent: 'Said yes (optional)', withdraw: 'Withdrew (optional)', authorise: 'Authorised (guardian)' };
  const mig = h('div', {}); const mmsg = h('div', { role: 'status' });
  const dry = h('button', { class: 'btn', type: 'button', onclick: async () => { mmsg.className = 'muted'; mmsg.textContent = 'Counting...';
    try { const x = await call({ action: 'migrate', run: false }); mmsg.className = 'pl-ok'; mmsg.textContent = 'Found ' + x.found + ' older acceptance records; ' + x.already + ' already copied; ' + x.toCopy + ' to copy. Nothing was changed.'; copy.disabled = !x.toCopy; }
    catch (e) { mmsg.className = 'pl-bad'; mmsg.textContent = failText(e); } } }, 'Count older records (dry run)');
  const copy = h('button', { class: 'btn gold', type: 'button', disabled: true, onclick: async () => { copy.disabled = true; mmsg.className = 'muted'; mmsg.textContent = 'Copying...';
    try { const x = await call({ action: 'migrate', run: true }); mmsg.className = 'pl-ok'; mmsg.textContent = 'Copied ' + x.copied + ' records into the ledger. The original records were not changed. Updating the counts...'; setTimeout(() => acceptanceTab({ h, box }), 1500); }
    catch (e) { mmsg.className = 'pl-bad'; mmsg.textContent = failText(e); copy.disabled = false; } } }, 'Copy them into the ledger');
  mig.append(h('div', { class: 'pl-card' }, h('h3', {}, 'Older acceptances (LC-020)'), h('p', { class: 'muted' }, 'Acceptances recorded before the ledger existed (school owners, tuition and coaching registration, own accounts) are kept where they are. This copies them into the ledger too, marked "migrated". Running it again copies nothing twice.'), h('div', { class: 'pl-row' }, dry, copy), mmsg));
  box.replaceChildren(h('style', {}, STYLE),
    h('p', { class: 'muted' }, 'Every acceptance is one record that is never changed: who, which place, which policy and version, what they did, and the server time. Contracts accepted, notices read and optional choices are kept apart. Versions in force: terms ' + r.keys.terms + ', privacy ' + r.keys.privacy + '.'),
    h('div', { class: 'pl-card' }, h('h3', {}, 'Counts'), table(h, ['Policy', 'Version key', 'What they did', 'As', 'How', 'People'], r.rows.map((x) => [POL[x.policyType] || x.policyType, x.acceptanceKey, ACT[x.action] || x.action, CAP[x.capacity] || x.capacity, HOW[x.method] || x.method, String(x.count)])),
      r.truncated ? h('p', { class: 'pl-warn' }, 'Counted from the latest 3000 records only.') : ''),
    h('div', { class: 'pl-card' }, h('h3', {}, 'Latest records'), table(h, ['When', 'Policy', 'What', 'Version key', 'As', 'Place', 'Who', 'How'], r.recent.map((x) => [when(x.atMs), POL[x.policyType] || x.policyType, ACT[x.action] || x.action, x.acceptanceKey, CAP[x.capacity] || x.capacity, x.workspace, x.who, (HOW[x.method] || x.method) + ' · ' + (x.source === 'android' ? 'Android app' : x.source === 'migration' ? 'older record' : 'website')]))), mig);
}
