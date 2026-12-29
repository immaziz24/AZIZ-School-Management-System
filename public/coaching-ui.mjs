// Coaching centre screens (Phase 3): teachers, subjects, timetable, examinations, announcements, teacher home, batch fee and attendance reports, logo.
// Records are read and written through server functions only; a teacher is limited by the server to the batches assigned to them.
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const money = (p) => '₹' + (Number(p || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: Number(p || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 });
const dmy = (s) => (s ? s.split('-').reverse().join('-') : '');
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_NAME = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };
const ALL_SUBJECTS = ['English', 'Bengali', 'Hindi', 'Sanskrit', 'Mathematics', 'Science', 'Physical Science', 'Life Science', 'Environmental Studies', 'Social Science', 'History', 'Geography', 'Civics', 'Physics', 'Chemistry', 'Biology', 'Computer Science', 'Accountancy', 'Commerce', 'Economics', 'Reasoning', 'General Knowledge', 'Spoken English', 'Handwriting', 'Drawing', 'Art', 'Music', 'Dance'];

import { paintTeacherCard, paintTeacherPdfPages } from './teacher-card.mjs?v=tcd-7';

// A PDF that holds one JPEG picture per page (made in the browser, nothing is sent anywhere). pages: [{ jpeg, w, h }]
export function pdfFromJpegs(pages, pageW = 595.28, pageH = 841.89) {
  const enc = new TextEncoder(); const parts = []; const offs = []; let len = 0; const n = pages.length;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (id, body) => { offs[id] = len; put(id + ' 0 obj\n'); put(body); put('\nendobj\n'); };
  put('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, '<< /Type /Pages /Kids [' + pages.map((_, i) => (3 + i * 3) + ' 0 R').join(' ') + '] /Count ' + n + ' >>');
  pages.forEach((p, i) => { const pg = 3 + i * 3; const im = pg + 1; const ct = pg + 2;
    obj(pg, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pageW + ' ' + pageH + '] /Resources << /XObject << /Im0 ' + im + ' 0 R >> >> /Contents ' + ct + ' 0 R >>');
    offs[im] = len; put(im + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpeg.length + ' >>\nstream\n'); put(p.jpeg); put('\nendstream\nendobj\n');
    const cs = 'q ' + pageW + ' 0 0 ' + pageH + ' 0 0 cm /Im0 Do Q'; obj(ct, '<< /Length ' + cs.length + ' >>\nstream\n' + cs + '\nendstream'); });
  const total = 3 + n * 3; const xref = len; let x = 'xref\n0 ' + total + '\n0000000000 65535 f \n'; for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  put(x + 'trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
  const out = new Uint8Array(len); let p = 0; for (const bb of parts) { out.set(bb, p); p += bb.length; } return out;
}
// One picture on one page.
export function pdfFromJpeg(jpeg, w, h, pageW = 595.28, pageH = 841.89) { return pdfFromJpegs([{ jpeg, w, h }], pageW, pageH); }

export function mountCoaching({ section, inst, call, h, body, go }) {
  const tenantId = inst.tenantId; const isTeacher = inst.role === 'teacher';
  const api = (name, data) => call(name, { tenantId, ...(data || {}) });
  const say = (el, text, ok) => { el.textContent = text; el.style.color = ok ? '#8fe0a5' : ''; };
  const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and try again.');
  const fieldErrors = (e) => (e && e.details && e.details.errors) || {};
  const loading = () => h('p', { class: 'empty' }, 'Loading.');
  const field = (label, input, key) => h('label', { 'data-field': key }, label, input, h('span', { class: 'ferr', 'data-err': key }));
  const inp = (name, type = 'text', value = '', extra = {}) => h('input', { name, type, value: value ?? '', ...extra });
  const sel = (name, options, value = '', blank = '') => h('select', { name }, blank ? h('option', { value: '' }, blank) : null, options.map((o) => h('option', { value: o.value, selected: o.value === value ? true : undefined }, o.label)));
  const showErrors = (form, errs) => { form.querySelectorAll('[data-err]').forEach((n) => { n.textContent = errs[n.dataset.err] || ''; }); };
  const table = (head, rows, empty) => (rows.length ? h('div', { class: 'tbl' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))), h('tbody', {}, rows))) : h('p', { class: 'empty' }, empty));
  const card = (label, value) => h('div', { class: 'card' }, h('small', {}, label), h('b', {}, value));
  const notices = (items) => (items.length ? items.map((n) => h('div', { class: 'card', style: 'margin:.5rem 0;text-align:left' }, h('b', {}, (n.pinned ? '📌 ' : '') + n.title), h('p', { style: 'white-space:pre-wrap;margin:.3rem 0' }, n.body), h('small', {}, new Date(n.createdAt + 330 * 60000).toISOString().slice(0, 10).split('-').reverse().join('-')))) : [h('p', { class: 'empty' }, 'No announcements yet.')]);
  const batchOptions = async () => (await api('tuitionBatchList')).items.filter((b) => b.status === 'active').map((b) => ({ value: b.id, label: b.name }));

  // ---------- Teacher home ----------
  async function teacherHome() {
    const box = h('div', {}, loading()); body.append(box);
    try {
      const d = await api('coachingTeacherHome');
      box.replaceChildren(h('p', { style: 'color:var(--mut)' }, 'Today, ' + dmy(d.today)),
        h('div', { class: 'grid' }, card('My batches', String(d.batches.length)), card('My students', String(d.batches.reduce((t, b) => t + b.students, 0))), card('Classes today', String(d.classesToday.length))),
        h('h2', {}, 'Today\'s classes'), table(['Time', 'Batch', 'Subject', 'Room'], d.classesToday.map((c) => h('tr', {}, h('td', {}, c.startTime + ' – ' + c.endTime), h('td', {}, c.batchName), h('td', {}, c.subject || ''), h('td', {}, c.room || ''))), 'No classes today.'),
        h('h2', {}, 'My batches'), table(['Batch', 'Class', 'Students'], d.batches.map((b) => h('tr', {}, h('td', {}, b.name), h('td', {}, b.className), h('td', {}, String(b.students)))), 'No batch is assigned to you yet. Ask the centre owner.'),
        h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: () => go('Attendance') }, 'Mark attendance')),
        h('h2', {}, 'Announcements'), ...notices(d.notices));
    } catch (e) { box.replaceChildren(h('p', { class: 'err' }, failText(e))); }
  }

  // ---------- Teachers ----------
  async function teachers() {
    const box = h('div', {}, loading()); body.append(box);
    // Batch 22c: the open tab is kept in the address (#Teachers/classes), so a refresh comes back to the same tab.
    const TABS = ['list', 'classes', 'assign', 'find', 'invites', 'team']; const seg = (() => { try { return decodeURIComponent(location.hash.slice(1).split('/')[1] || ''); } catch { return ''; } })();
    const st = { tab: TABS.includes(seg) ? seg : 'list' };
    const keepTab = (k) => { try { const top = decodeURIComponent(location.hash.slice(1).split('/')[0] || 'Teachers'); history.replaceState(null, '', '#' + encodeURIComponent(top) + (k === 'list' ? '' : '/' + k)); } catch { /* the address stays */ } };
    const draw = async () => {
      box.replaceChildren(h('div', { class: 'tabs' }, [['list', 'Teachers'], ['classes', 'Assign to classes'], ['assign', 'Assign to batches'], ['find', 'Find a teacher'], ['invites', 'Invitations'], ['team', 'Team & resignations']].map(([k, l]) => h('button', { type: 'button', ...(st.tab === k ? { 'aria-current': 'true' } : {}), onclick: () => { st.tab = k; keepTab(k); draw(); } }, l))), loading());
      try { const [t, b] = await Promise.all([api('coachingTeacherList'), batchesFull()]); const out = st.tab === 'find' ? findTeacher() : st.tab === 'invites' ? invitations() : st.tab === 'team' ? team() : st.tab === 'list' ? list(t.items) : st.tab === 'classes' ? planner(t.items) : assign(t.items, b); box.replaceChildren(box.firstChild, out); } catch (e) { box.replaceChildren(h('p', { class: 'err' }, failText(e))); }
    };
    // Phase 05 + 25 Dec 2026: find a teacher by AZIZ ID, name, mobile or email. Shows only what the teacher chose to share.
    const findTeacher = (rec) => {
      const msg = h('p', { class: 'err', role: 'status' }); const result = h('div', {});
      const input = h('input', { name: 'query', maxlength: 80, placeholder: 'AZIZ ID, name, mobile or email', autocomplete: 'off' });
      const LABELS = { photo: 'Photo', gender: 'Gender', location: 'Location', highestQualification: 'Highest qualification', university: 'University', teachingQualifications: 'Teaching qualifications', subjects: 'Subjects', classes: 'Classes', experienceYears: 'Experience (years)', languages: 'Languages', specialization: 'Specialization', biography: 'Biography', affiliations: 'Affiliations', achievements: 'Achievements', training: 'Training', availability: 'Availability', modePreference: 'Online or offline', privateTuition: 'Private tuition' };
      const show = (v) => (Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' ? (x.day ? x.day + ' ' + x.from + '-' + x.to : '') : x)).join(', ') : v && typeof v === 'object' ? [v.locality, v.district, v.state].filter(Boolean).join(', ') : v === true ? 'Yes' : v === false ? 'No' : String(v));
      // 25 Dec 2026: search by AZIZ ID, name, full mobile number or full email; several matches show as small cards with a photo.
      const showOne = (p, back) => { result.replaceChildren(); if (back) result.append(back); const pic = typeof p.photoUrl === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(p.photoUrl) ? (() => { const im = document.createElement('img'); im.alt = 'Photo of ' + p.fullName; im.src = p.photoUrl; im.style.cssText = 'width:72px;height:72px;object-fit:cover;border-radius:50%;border:2px solid #c9a24a;float:left;margin:0 14px 6px 0'; return im; })() : ''; // Batch 9d
          result.append(h('div', { class: 'card', style: 'overflow:hidden' }, pic, h('b', {}, p.fullName), h('div', { style: 'font-family:monospace' }, p.auid), (p.verificationStatus === 'verified' ? h('small', { style: 'color:#3ecf8e;font-weight:700' }, '✓ Verified by AZIZ') : h('small', {}, 'Verification: ' + (p.verificationStatus === 'pending' ? 'being checked by AZIZ' : 'not verified yet'))),
            Object.keys(p).filter((k) => LABELS[k]).map((k) => h('div', {}, h('small', {}, LABELS[k] + ': '), show(p[k]))), h('p', { class: 'hint' }, 'This is all the teacher has chosen to share.'), inviteForm(p, rec)));
        };
      const form = h('form', { onsubmit: async (e) => { e.preventDefault(); msg.textContent = 'Searching.'; result.replaceChildren();
        try { const r = await api('institutionTeacherLookup', { query: input.value }); msg.textContent = '';
          const list = Array.isArray(r.results) ? r.results : r.found && r.preview ? [r.preview] : [];
          if (!list.length) { result.append(h('p', {}, 'No teacher found. Check the ID, the spelling of the name, or the full mobile number or email.')); return; }
          if (list.length === 1) { showOne(list[0]); return; }
          const { teacherCards } = await import('./auid-card.mjs?v=auid-12');
          result.append(teacherCards(h, list, (p) => showOne(p, h('button', { type: 'button', onclick: () => form.requestSubmit() }, '← Back to the ' + list.length + ' results'))));
        } catch (er) { msg.textContent = failText(er); } } },
        h('label', {}, 'Teacher AZIZ ID, name, mobile or email', input), h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Find teacher')), msg, result);
      return h('div', {}, h('p', { class: 'hint' }, 'Search by the teacher\'s AZIZ ID (it starts with TCH), their name, or their full mobile number or email. You see only what they share.'), form);
    };
    // Phase 06: invite the teacher you found. Nothing is added to your centre until the teacher accepts.
    // Batch 21g: the same invite form as schools (job, pay and time, conditions), with Batches for a coaching centre. Nothing is added until the teacher accepts.
    const inviteForm = (p, rec) => {
      const box = h('div', {}, h('p', { class: 'hint' }, 'Loading the invitation form.'));
      import('./auid-card.mjs?v=auid-12').then((m) => box.replaceChildren(m.inviteForm(h, { auid: p.auid, fullName: p.fullName, profilePending: p.profilePending },
        (data) => api('institutionTeacherInvite', { ...data, ...(rec ? { teacherRecordId: rec.id } : {}) }), null, { batches: true, listInvites: () => api('institutionInviteList'), cancelInvite: (inviteId) => api('institutionInviteCancel', { inviteId }) })))
        .catch((e) => box.replaceChildren(h('p', { class: 'err' }, failText(e))));
      return box;
    };
    const invitations = () => {
      const box = h('div', {}, loading()); const m = h('p', { class: 'err', role: 'status' });
      const load = async () => { try { const r = await api('institutionInviteList'); box.replaceChildren(m, r.items.length ? table(['Teacher ID', 'Role', 'Employment', 'Status', 'Reply by', ''], r.items.map((i) => h('tr', {}, h('td', {}, i.teacherAuid), h('td', {}, i.role), h('td', {}, i.employmentType), h('td', {}, i.status), h('td', {}, new Date(i.expiresAtMs).toLocaleDateString()),
        h('td', {}, i.status === 'pending' ? h('button', { type: 'button', onclick: async () => { try { await api('institutionInviteCancel', { inviteId: i.id }); load(); } catch (e) { m.textContent = failText(e); } } }, 'Cancel') : '')))) : h('p', { class: 'hint' }, 'No invitations yet. Use Find by AZIZ ID, then invite.')); } catch (e) { box.replaceChildren(h('p', { class: 'err' }, failText(e))); } };
      load(); return box;
    };
    // Phase 08: the people who work here, their state, and the moves the owner can make. A reason is needed for notice, suspension, ending and declining.
    // Mark 4 Phase 13 (ECO190 to ECO195): the hours a teacher works HERE, and, only if the teacher agreed, when they are free. Other employers never appear.
    const calendarPeek = () => {
      const out = h('div', {}); const m = h('p', { class: 'err', role: 'status' }); const id = h('input', { placeholder: 'TCH7K2M9QXA', maxlength: 12, style: 'text-transform:uppercase;font-family:monospace' });
      const hours = (x) => Math.floor(x / 60) + ' h ' + (x % 60) + ' min';
      const run = async (call2) => { out.replaceChildren(); m.textContent = 'Checking.';
        try { const r = await api(call2, { auid: id.value }); m.textContent = '';
          if (call2 === 'institutionTeacherWorkload') out.append(h('p', {}, 'Weekly teaching time here: ' + hours(r.totalMinutes)), r.perScope.map((p) => h('p', {}, p.sessions + ' classes')));
          else if (!r.shared) out.append(h('p', { class: 'hint' }, 'This teacher has not shared their free time.'));
          else out.append(h('p', { class: 'hint' }, 'Busy times (India time). Everything else is free.'), r.days.map((d) => h('p', {}, d.dayName + ': ' + (d.busy.length ? d.busy.map((b) => b.start + '-' + b.end).join(', ') : 'free all day'))));
        } catch (e) { m.textContent = failText(e); } };
      return h('div', { class: 'card' }, h('b', {}, 'Hours and free time'), h('label', {}, 'Teacher AZIZ ID', id), h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => run('institutionTeacherWorkload') }, 'Hours here'), h('button', { type: 'button', onclick: () => run('institutionTeacherAvailability') }, 'Free time')), m, out);
    };
    const team = () => {
      const box = h('div', {}, loading()); const m = h('p', { class: 'err', role: 'status' }); const reason = h('input', { maxlength: 500, placeholder: 'Reason (needed for notice, suspend, end and decline)', style: 'width:100%' }); const archived = h('input', { type: 'checkbox' });
      const when = (ms) => (ms ? new Date(ms - 1).toLocaleDateString() : '');
      const act = async (call, extra) => { try { await api(call, extra); m.textContent = ''; load(); } catch (e) { m.textContent = failText(e); } };
      const set = (auid, action, label) => h('button', { type: 'button', onclick: () => act('institutionEmploymentSet', { auid, action, reason: reason.value }) }, label);
      const moves = { active: [['notice', 'Give notice'], ['suspend', 'Suspend'], ['end', 'End']], notice: [['withdraw-notice', 'Withdraw notice'], ['suspend', 'Suspend'], ['end', 'End']], suspended: [['reactivate', 'Reactivate'], ['end', 'End']], ended: [['archive', 'Archive']], archived: [] };
      const load = async () => { try { const r = await api('institutionEmploymentList', { includeArchived: archived.checked });
        box.replaceChildren(m, calendarPeek(), h('label', {}, reason), h('label', { class: 'chk' }, archived, 'Show archived', h('button', { type: 'button', onclick: load }, 'Refresh')),
          r.members.length ? table(['Teacher', 'AZIZ ID', 'Role', 'Employment', 'State', ''], r.members.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, x.auid), h('td', {}, x.roles.join(', ')), h('td', {}, x.employmentType || '-'), h('td', {}, x.state + (x.state === 'notice' ? ' until ' + when(x.noticeEndsMs) : '') + (x.endReason ? ' (' + x.endReason + ')' : '')), h('td', { class: 'row-actions' }, moves[x.state].map(([a, l]) => set(x.auid, a, l)))))) : h('p', { class: 'hint' }, 'Nobody has joined yet. Invite a teacher with their AZIZ ID.'),
          // Batch 21j: resignations always have their own heading, so the owner knows where they will appear.
          h('h3', { style: 'margin-top:1.2rem' }, 'Teacher resignations'), r.requests.filter((q) => q.status === 'requested').length ? h('div', {}, r.requests.filter((q) => q.status === 'requested').map((q) => h('p', {}, (q.teacherAuid || 'A teacher') + ' wants to leave on ' + q.lastDay.split('-').reverse().join('-') + (q.note ? ': ' + q.note : '') + ' ',
            h('button', { type: 'button', onclick: () => act('institutionSeparationRespond', { id: q.id, decision: 'accept' }) }, 'Accept'), h('button', { type: 'button', onclick: () => act('institutionSeparationRespond', { id: q.id, decision: 'decline', reason: reason.value }) }, 'Decline')))) : h('p', { class: 'hint' }, 'No resignations waiting. When a teacher presses Resign on their AZIZ teacher page, it appears here to accept or decline.'));
      } catch (e) { box.replaceChildren(h('p', { class: 'err' }, failText(e))); } };
      load(); return box;
    };
    const batchesFull = async () => (await api('tuitionBatchList')).items.filter((b) => b.status === 'active');
    const hideBox = h('input', { type: 'checkbox' });
    const list = (items) => h('div', {}, h('div', { class: 'actions' }, h('span', { class: 'hint', style: 'align-self:center' }, items.filter((x) => x.status !== 'inactive').length + ' / 10 teachers'), h('button', { class: 'gold', type: 'button', onclick: () => { if (items.filter((x) => x.status !== 'inactive').length >= 10) { window.alert('A coaching centre can have up to 10 teachers. Switch one off first.'); return; } addById(); } }, 'Add teacher')),
      h('label', { class: 'chk' }, hideBox, 'Hide mobile and email in downloaded cards and PDFs (for public sharing)'),
      h('p', { class: 'hint' }, 'Not linked means the teacher was added by hand and has no AZIZ ID yet. Ask them to register on AZIZ, then press Link AZIZ ID on their row and enter the ID they get. The ID appears here once they accept.'),
      table(['Name', 'AZIZ ID', 'Email', 'Mobile', 'Qualification', 'Subjects', 'Classes', 'Batches', 'Status', ''], items.map((t) => h('tr', {}, h('td', {}, h('button', { type: 'button', class: 'link-button', style: 'background:none;border:0;padding:0;color:inherit;text-align:left;text-decoration:underline;text-underline-offset:3px;cursor:pointer;font:inherit', title: 'Open the full profile', onclick: () => openProfile(t) }, t.name)), h('td', { style: 'font-family:monospace' }, t.auid || 'Not linked'), h('td', {}, t.email || '-'), h('td', {}, t.mobile || '-'), h('td', {}, [t.highestQualification ? t.highestQualification + (t.qualificationSubject ? ' in ' + t.qualificationSubject : '') : '', t.bed ? 'B.Ed' : '', t.deled ? 'D.El.Ed' : ''].filter(Boolean).join(', ') || '-'), h('td', {}, t.subjects.length > 4 ? t.subjects.length + ' subjects' : t.subjects.join(', ')), h('td', {}, (t.classes || []).join(', ') || '-'), h('td', {}, t.batches.map((x) => x.name).join(', ') || '-'),
        h('td', {}, t.status === 'inactive' ? 'Switched off' : 'Active'),
        h('td', { class: 'row-actions' }, h('button', { type: 'button', class: 'gold', onclick: () => openProfile(t) }, 'Profile'), h('button', { type: 'button', onclick: () => form(t) }, t.linked ? 'View / add details' : 'Edit'), t.auid ? null : h('button', { type: 'button', onclick: () => addById(t) }, 'Link AZIZ ID'), h('button', { type: 'button', onclick: (e) => download(t, 'pdf', e.currentTarget, hideBox.checked) }, 'Download PDF'), h('button', { type: 'button', onclick: (e) => download(t, 'card', e.currentTarget, hideBox.checked) }, 'Download Card'), h('button', { type: 'button', onclick: async () => { try { await api('coachingTeacherStatus', { teacherId: t.id, status: t.status === 'inactive' ? 'active' : 'inactive' }); draw(); } catch (e) { window.alert(failText(e)); } } }, t.status === 'inactive' ? 'Switch on' : 'Switch off')))), 'No teachers yet. Add your first teacher.'));
    // Batch 100: the full teacher profile (Overview, Classes and batches, Timetable, Payroll with payslips, Added by this centre), like a school's.
    const openProfile = (t) => import('./coaching-teacher-profile.mjs?v=ctp1').then((m) => m.openCoachingTeacherProfile({ t, api, centre: inst.name || (inst.profile && inst.profile.name) || '', photo: () => photoOf(t), onEdit: (x) => form(x) }))
      .catch(() => window.alert('The profile could not open. Please try again.'));
    // Add teacher now starts with the teacher's AZIZ ID. The old by-hand form stays as a fallback for a teacher who has no AZIZ ID yet.
    const addById = (rec) => {
      box.replaceChildren(h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => draw() }, 'Back to Teachers')), h('h2', {}, rec ? 'Link an AZIZ ID to ' + rec.name : 'Add teacher'), findTeacher(rec),
        h('p', { class: 'hint' }, 'The teacher must accept your invitation before they join your centre.'),
        h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => form(null) }, 'This teacher has no AZIZ ID yet? Add details by hand')));
    };
    // Prepares a chosen picture: a full-size master (long edge at most 1600 px, never enlarged, one compression pass from the original, camera rotation honoured)
    // for the card and PDF, and a small thumbnail for lists and previews. Nothing is blurred or stretched.
    const readPicture = async (file) => {
      if (typeof createImageBitmap === 'function') { try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* fall back to an image element */ } }
      return new Promise((res, rej) => { const url = URL.createObjectURL(file); const im = new Image(); im.onload = () => { res(im); setTimeout(() => URL.revokeObjectURL(url), 4000); }; im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That file is not a picture.')); }; im.src = url; });
    };
    const encodeJpeg = (im, longEdge, quality) => { const k = Math.min(1, longEdge / Math.max(im.width, im.height)); const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(im.width * k)); cv.height = Math.max(1, Math.round(im.height * k));
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, cv.width, cv.height);
      const dataUrl = cv.toDataURL('image/jpeg', quality); return { dataUrl, width: cv.width, height: cv.height, bytes: Math.round((dataUrl.length - 23) * 0.75) }; };
    const prepPhoto = async (file) => {
      let im; try { im = await readPicture(file); } catch (e) { throw new Error('That file is not a picture.'); }
      let edge = 1600; let q = 0.92; let master = encodeJpeg(im, edge, q);
      while (master.bytes > 500 * 1024 && q > 0.62) { q = Math.round((q - 0.05) * 100) / 100; master = encodeJpeg(im, edge, q); }
      while (master.bytes > 500 * 1024 && edge > 600) { edge = Math.round(edge * 0.85); master = encodeJpeg(im, edge, 0.85); }
      let thumb = encodeJpeg(im, 160, 0.8); if (thumb.bytes > 38 * 1024) thumb = encodeJpeg(im, 120, 0.7);
      if (im.close) im.close();
      return { dataUrl: master.dataUrl, thumbUrl: thumb.dataUrl, width: master.width, height: master.height };
    };
    const saveBlob = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
    const fileBase = (t) => (t.name || 'teacher').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) + '-profile';
    // Downloads start straight away: nothing opens, the button just says "Preparing" while the file is drawn in the browser.
    let logoCache;
    const getLogo = async () => { if (logoCache === undefined) { try { logoCache = (await api('institutionLogoGet')).dataUrl || ''; } catch (e) { logoCache = ''; } } return logoCache; };
    const jpegBytes = (cv, q) => { const bin = atob(cv.toDataURL('image/jpeg', q).split(',')[1]); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return bytes; };
    const tick = () => new Promise((res) => setTimeout(res, 30));
    const photoMemo = {};
    const photoOf = (t) => { if (!t.hasPhoto) return Promise.resolve(''); const k = t.id + ':' + (t.photoW || 0) + 'x' + (t.photoH || 0) + ':' + (t.updatedAt || ''); if (!photoMemo[k]) photoMemo[k] = api('coachingTeacherPhotoGet', { teacherId: t.id }).then((r) => r.dataUrl || '').catch(() => { delete photoMemo[k]; return ''; }); return photoMemo[k]; };
    const download = async (t, kind, btn, hideContact) => {
      if (btn.disabled) return; const label = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…'; await tick();
      try {
        const [photo, logo] = await Promise.all([photoOf(t), getLogo()]); await tick();
        const base = { teacher: t, centreName: inst.name || (inst.profile && inst.profile.name) || '', photo, logo, hideContact: !!hideContact };
        const stem = fileBase(t).replace(/-profile$/, '');
        if (kind === 'pdf') { const pages = await paintTeacherPdfPages({ ...base, scale: 2 }); const parts = [];
          for (const cv of pages) { await tick(); parts.push({ jpeg: jpegBytes(cv, 0.93), w: cv.width, h: cv.height }); cv.width = 1; }
          saveBlob(new Blob([pdfFromJpegs(parts, 595.28, 841.89)], { type: 'application/pdf' }), stem + '-profile.pdf'); }
        else { const cv = await paintTeacherCard({ ...base, scale: 1 }); await tick();
          await new Promise((res, rej) => cv.toBlob((b) => { if (!b) { rej(new Error('empty')); return; } saveBlob(b, stem + '-profile-card.png'); res(); }, 'image/png')); cv.width = 1; }
      } catch (e) { window.alert('Could not make the file (' + ((e && e.message) || 'unknown problem') + '). Please try again.'); }
      btn.disabled = false; btn.textContent = label;
    };
    // Highest qualification is a real drop-down. A value saved earlier that is not in the list stays selectable.
    const QUALS = ['Madhyamik / Class 10', 'Higher Secondary / Class 12', 'Graduate (B.A.)', 'Graduate (B.Sc.)', 'Graduate (B.Com.)', 'B.Tech', 'Post Graduate (M.A.)', 'Post Graduate (M.Sc.)', 'Post Graduate (M.Com.)', 'M.Tech', 'M.Phil', 'Ph.D.', 'Other'];
    const qualBox = (value) => h('select', { name: 'highestQualification', 'aria-label': 'Highest qualification' }, h('option', { value: '' }, 'Choose highest qualification'),
      [...new Set([...QUALS, ...(value ? [value] : [])])].map((x) => h('option', { value: x, selected: x === value ? true : undefined }, x)));
    // Batch 21r: the extra details a place adds (label and value pairs it can add, change and delete). Shared by the coaching screen.
    const extraBox = (list) => { const rows = h('div', {}); const add = (it) => { const row = h('div', { class: 'actions', style: 'align-items:center;gap:.5rem;margin:.3rem 0' },
        h('input', { type: 'text', 'data-k': 'label', value: (it && it.label) || '', maxlength: 40, placeholder: 'Detail, for example Room', 'aria-label': 'Detail name', style: 'flex:1;min-width:140px' }),
        h('input', { type: 'text', 'data-k': 'value', value: (it && it.value) || '', maxlength: 300, placeholder: 'What it says', 'aria-label': 'Detail value', style: 'flex:2;min-width:180px' }),
        h('button', { type: 'button', 'aria-label': 'Delete this detail', onclick: () => row.remove() }, 'Delete')); row.dataset.id = (it && it.id) || ''; rows.append(row); };
      (list || []).forEach(add); const node = h('div', {}, rows, h('button', { type: 'button', onclick: () => add(null) }, '＋ Add a detail'));
      node.read = () => [...rows.children].map((r) => ({ id: r.dataset.id || undefined, label: r.querySelector('[data-k=label]').value, value: r.querySelector('[data-k=value]').value })); return node; };
    // Batch 21r: a teacher who joined with an AZIZ ID owns their details. The centre sees them read only and keeps its own things in a separate box.
    const linkedForm = (t) => {
      const m = t.main || {}; const photo = h('div', {}, h('p', { class: 'hint' }, t.hasPhoto ? 'Loading photo.' : 'No photo yet.'));
      if (t.hasPhoto) api('coachingTeacherPhotoGet', { teacherId: t.id, size: 'thumb' }).then((r) => photo.replaceChildren(r.dataUrl ? h('img', { src: r.dataUrl, alt: 'Teacher photo', style: 'width:96px;height:120px;object-fit:cover;object-position:center top;border-radius:.5rem;border:1px solid #293346' }) : h('p', { class: 'hint' }, 'No photo yet.'))).catch(() => {});
      const ro = (k, v) => h('div', { style: 'display:flex;gap:.6rem;padding:.35rem 0;border-bottom:1px solid #1d2638' }, h('span', { class: 'hint', style: 'min-width:170px;margin:0' }, k), h('b', { style: 'font-weight:500' }, v || '-'));
      const ex = extraBox(t.extra); const msg = h('p', { class: 'msg err', role: 'alert' });
      const subj = h('fieldset', {}, h('legend', {}, 'Subjects at your centre'), h('div', { class: 'checks' }, [...new Set([...ALL_SUBJECTS, ...(t.subjects || [])])].map((o) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', name: 'subjects[]', value: o, checked: (t.subjects || []).includes(o) ? true : undefined }), o))));
      const join = inp('joiningDate', 'date', t.joiningDate || '', { max: '9999-12-31' }); const notes = inp('notes', 'text', t.notes, { maxlength: 200 });
      const save = async () => { say(msg, 'Saving.'); try { await api('coachingTeacherSave', { teacherId: t.id, values: { subjects: [...subj.querySelectorAll('input:checked')].map((x) => x.value), joiningDate: join.value, notes: notes.value, extra: ex.read() } }); draw(); } catch (er) { say(msg, failText(er)); } };
      box.replaceChildren(h('div', { class: 'formcard' }, h('h2', {}, t.name),
        h('h3', {}, "Teacher's own profile"), h('p', { class: 'hint' }, 'This teacher joined with an AZIZ ID, so only they can change these details, from their own account.'),
        h('div', { style: 'display:flex;gap:1rem;flex-wrap:wrap;align-items:flex-start' }, photo, h('div', { style: 'flex:1;min-width:260px' }, ro('Name', t.name), ro('AZIZ ID', t.auid), ro('Email', t.email), ro('Mobile', t.mobile), ro('Highest qualification', t.highestQualification), ro('Experience', m.experienceYears != null && m.experienceYears !== '' ? m.experienceYears + ' years' : ''), ro('Verified by AZIZ', m.verified ? 'Yes' : 'Not yet'))),
        h('h3', { style: 'margin-top:1.4rem' }, 'Added by ' + (inst.name || 'your centre')), h('p', { class: 'hint' }, 'Only your centre and this teacher (when they open your centre) can see these. They never go to the teacher\'s main profile or to any other school or centre.'),
        subj, field('Joining date at your centre (optional)', join, 'joiningDate'), field('Notes (optional)', notes, 'notes'), h('h4', {}, 'More details'), ex,
        msg, h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: save }, 'Save'), h('button', { type: 'button', onclick: (e) => download(t, 'pdf', e.currentTarget, false) }, 'Download PDF'), h('button', { type: 'button', onclick: (e) => download(t, 'card', e.currentTarget, false) }, 'Download Card'), h('button', { type: 'button', onclick: () => draw() }, 'Cancel'))));
    };
    const form = (t) => {
      if (t && t.linked) return linkedForm(t);
      const photoFile = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', 'aria-label': 'Teacher photo' }); const photoPrev = h('div', {});
      const showPhoto = (u) => photoPrev.replaceChildren(u ? h('img', { src: u, alt: 'Teacher photo', style: 'width:96px;height:120px;object-fit:cover;object-position:center top;border-radius:.5rem;border:1px solid #293346' }) : h('p', { class: 'hint' }, 'No photo yet.'));
      const photoNote = h('p', { class: 'hint', role: 'status' }); let prepared = null;
      const sizeNote = (w, ht) => { const m = Math.max(Number(w) || 0, Number(ht) || 0); photoNote.textContent = m ? 'Saved photo size: ' + w + ' × ' + ht + ' px.' + (m < 800 ? ' This photo is small, so the card and PDF cannot be sharp. Upload the original photo again to fix it.' : ' Sharp enough for the card and the PDF.') : 'This photo was saved in an old small size. Upload the original photo again for a sharp card and PDF.'; };
      showPhoto(''); if (t && t.hasPhoto) { sizeNote(t.photoW, t.photoH); api('coachingTeacherPhotoGet', { teacherId: t.id, size: 'thumb' }).then((r) => { showPhoto(r.dataUrl); if (r.width) sizeNote(r.width, r.height); }).catch(() => {}); }
      photoFile.addEventListener('change', async () => { const p = photoFile.files && photoFile.files[0]; if (p) { try { prepared = await prepPhoto(p); showPhoto(prepared.thumbUrl); photoNote.textContent = 'New photo ready: ' + prepared.width + ' × ' + prepared.height + ' px (kept at full quality, not enlarged).'; } catch (e) { prepared = null; showPhoto(''); window.alert(failText(e)); } } });
      const chk = (name, label, on) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', name, value: 'yes', checked: on ? true : undefined }), label);
      const f = h('form', { class: 'formcard', novalidate: true, onsubmit: async (e) => {
        e.preventDefault(); const fd = new FormData(f); const msg = f.querySelector('.msg'); say(msg, 'Saving.');
        const values = { name: fd.get('name'), email: fd.get('email'), mobile: fd.get('mobile'), notes: fd.get('notes'), highestQualification: fd.get('highestQualification'), qualificationSubject: fd.get('qualificationSubject'), otherQualifications: fd.get('otherQualifications'), address: fd.get('address'), experienceYears: fd.get('experienceYears'), joiningDate: fd.get('joiningDate'),
          deled: fd.get('deled') === 'yes', bed: fd.get('bed') === 'yes', med: fd.get('med') === 'yes', tet: fd.get('tet') === 'yes', subjects: [...fd.getAll('subjects[]'), ...String(fd.get('subjectsOther') || '').split(',')].map((x) => x.trim()).filter(Boolean) };
        try { const saved = await api('coachingTeacherSave', { teacherId: t ? t.id : '', values }); const pick = photoFile.files && photoFile.files[0];
          if (pick) { try { await api('coachingTeacherPhotoSave', { teacherId: saved.teacherId, dataUrl: (prepared || (prepared = await prepPhoto(pick))).dataUrl, thumbUrl: prepared.thumbUrl, width: prepared.width, height: prepared.height }); } catch (pe) { window.alert('The teacher was saved, but the photo was not: ' + failText(pe)); } }
          draw(); } catch (er) { showErrors(f, fieldErrors(er)); say(msg, failText(er)); } } },
        h('h2', {}, t ? 'Edit teacher' : 'Add teacher'),
        field('Teacher name', inp('name', 'text', t?.name, { maxlength: 80 }), 'name'),
        field('Email (optional, for the teacher profile)', inp('email', 'email', t?.email, { maxlength: 120 }), 'email'),
        field('Mobile number (optional)', inp('mobile', 'tel', t?.mobile), 'mobile'),
        h('h3', {}, 'Profile photo'), photoPrev, photoNote, photoFile, h('p', { class: 'hint' }, 'PNG, JPEG or WebP. Upload the original photo. It is kept sharp (up to 1600 px) and a small copy is made for lists.'),
        t && t.hasPhoto ? h('div', { class: 'actions' }, h('button', { type: 'button', onclick: async () => { try { await api('coachingTeacherPhotoSave', { teacherId: t.id, remove: true }); t.hasPhoto = false; showPhoto(''); } catch (er) { window.alert(failText(er)); } } }, 'Remove photo')) : null,
        h('h3', {}, 'Qualifications'),
        field('Highest qualification', qualBox(t?.highestQualification || ''), 'highestQualification'),
        field('Subject of higher education (optional)', inp('qualificationSubject', 'text', t?.qualificationSubject, { maxlength: 80, placeholder: 'The subject studied, for example Physics, Bengali, Mathematics' }), 'qualificationSubject'),
        h('fieldset', {}, h('legend', {}, 'Teaching training'), h('div', { class: 'checks' }, chk('deled', 'D.El.Ed', t?.deled), chk('bed', 'B.Ed', t?.bed), chk('med', 'M.Ed', t?.med), chk('tet', 'TET / CTET passed', t?.tet))),
        field('Other qualifications or courses (optional)', inp('otherQualifications', 'text', t?.otherQualifications, { maxlength: 150 }), 'otherQualifications'),
        field('Teaching experience in years (optional)', inp('experienceYears', 'number', t?.experienceYears ?? '', { min: '0', max: '60', step: '1' }), 'experienceYears'),
        field('Joining date at your centre (optional)', inp('joiningDate', 'date', t?.joiningDate || '', { max: '9999-12-31' }), 'joiningDate'),
        field('Address (optional)', inp('address', 'text', t?.address, { maxlength: 200 }), 'address'),
        h('fieldset', { 'data-field': 'subjects' }, h('legend', {}, 'Subjects this teacher teaches'), h('div', { class: 'checks' }, [...new Set([...ALL_SUBJECTS, ...(t?.subjects || [])])].map((o) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', name: 'subjects[]', value: o, checked: (t?.subjects || []).includes(o) ? true : undefined }), o))),
          h('input', { type: 'text', name: 'subjectsOther', maxlength: 120, placeholder: 'Other subjects, separated by commas', 'aria-label': 'Other subjects' }), h('span', { class: 'ferr', 'data-err': 'subjects' })),
        field('Notes (optional)', inp('notes', 'text', t?.notes, { maxlength: 200 }), 'notes'),
        h('p', { class: 'msg err', role: 'alert' }), h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Save teacher'), t ? h('button', { type: 'button', onclick: (e) => download(t, 'pdf', e.currentTarget, false) }, 'Download PDF') : null, t ? h('button', { type: 'button', onclick: (e) => download(t, 'card', e.currentTarget, false) }, 'Download Card') : null, h('button', { type: 'button', onclick: draw }, 'Cancel')));
      box.replaceChildren(f);
    };
    // Academic Scheduling Mark 01: Assign to classes is now the timetable planner (period setup, class-first planner, teacher subjects).
    // The old tick boxes stay under "Quick access": they decide which students a teacher can see; the timetable never changes that.
    const planner = (teachersList) => { const holder = h('div', {});
      import('./schedule-ui.mjs?v=sp-12').then((m) => m.mountSchedulePlanner({ box: holder, title: 'Assign to classes', api: (action, data) => api('tuitionSchedule', { action, ...(data || {}) }), quick: (hb) => hb.append(h('p', { class: 'hint' }, 'Quick access: tick which teachers may see each class (its batches, students and attendance). This is separate from the timetable.'), assignClasses(teachersList)) }))
        .catch((e) => holder.append(h('p', { class: 'err' }, 'The planner could not open: ' + failText(e))));
      return holder; };
    const assignClasses = (teachersList) => {
      const classes = (inst.profile && inst.profile.classes) || []; const usable = teachersList.filter((t) => t.status !== 'inactive');
      const how = h('details', { class: 'formcard', open: 'open' }, h('summary', {}, h('b', {}, 'How to assign teachers to classes')),
        h('ol', {}, h('li', {}, 'Add your teachers first in the Teachers tab. A teacher who is switched off cannot be chosen.'),
          h('li', {}, 'Find the class below, for example Class 7, and tick every teacher who teaches that class.'),
          h('li', {}, 'Press Save on that class. Each class is saved on its own.'),
          h('li', {}, 'The teacher now sees every batch of that class, its students and its attendance, and the class shows against their name in the Teachers list.'),
          h('li', {}, 'To remove a teacher from a class, untick the name and press Save again.')),
        h('p', { class: 'hint' }, 'You can also assign a teacher to one batch only, using the Assign to batches tab. A teacher sees a batch if either way includes it. Your classes come from Settings → Academic Setup → Classes offered.'));
      if (!classes.length) return h('div', {}, how, h('p', { class: 'empty' }, 'Choose your classes first in Settings → Academic Setup.'));
      if (!usable.length) return h('div', {}, how, h('p', { class: 'empty' }, 'Add a teacher first.'));
      return h('div', {}, how, ...classes.map((cls) => {
        const f = h('form', { class: 'formcard', onsubmit: async (e) => { e.preventDefault(); const msg = f.querySelector('.msg'); say(msg, 'Saving.'); try { await api('coachingAssignClasses', { className: cls, teacherIds: new FormData(f).getAll('t') }); say(msg, 'Saved.', true); } catch (er) { say(msg, failText(er)); } } },
          h('h3', {}, cls), h('div', { class: 'checks' }, usable.map((t) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', name: 't', value: t.id, checked: (t.classes || []).includes(cls) ? true : undefined }), t.name))),
          h('p', { class: 'msg err', role: 'status' }), h('div', { class: 'actions' }, h('button', { type: 'submit' }, 'Save')));
        return f; }));
    };
    const assign = (teachersList, batchList) => {
      const usable = teachersList.filter((t) => t.status !== 'inactive');
      if (!batchList.length) return h('p', { class: 'empty' }, 'Create a batch first (Batches).');
      if (!usable.length) return h('p', { class: 'empty' }, 'Add a teacher first.');
      return h('div', {}, h('p', { class: 'hint' }, 'Tick the teachers for each batch. A teacher sees only the batches ticked here.'), ...batchList.map((b) => {
        const f = h('form', { class: 'formcard', onsubmit: async (e) => { e.preventDefault(); const msg = f.querySelector('.msg'); say(msg, 'Saving.'); try { await api('coachingAssign', { batchId: b.id, teacherIds: new FormData(f).getAll('t') }); say(msg, 'Saved.', true); } catch (er) { say(msg, failText(er)); } } },
          h('h3', {}, b.name + ' · ' + b.className), h('div', { class: 'checks' }, usable.map((t) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', name: 't', value: t.id, checked: (b.teacherIds || []).includes(t.id) ? true : undefined }), t.name))),
          h('p', { class: 'msg err', role: 'status' }), h('div', { class: 'actions' }, h('button', { type: 'submit' }, 'Save')));
        return f; }));
    };
    draw();
  }

  // ---------- Subjects ----------
  async function subjects() {
    const box = h('div', {}, loading()); body.append(box);
    const draw = async () => {
      let items; try { items = (await api('coachingSubjectList')).items; } catch (e) { box.replaceChildren(h('p', { class: 'err' }, failText(e))); return; }
      box.replaceChildren(h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: () => form(null) }, 'Add subject')),
        h('p', { class: 'hint' }, 'Your centre\'s own subject list, used in the timetable and examinations.'),
        table(['Subject', 'Code', 'Status', ''], items.map((s) => h('tr', {}, h('td', {}, s.name), h('td', {}, s.code), h('td', {}, s.status === 'active' ? 'Active' : 'Archived'),
          h('td', { class: 'row-actions' }, h('button', { type: 'button', onclick: () => form(s) }, 'Rename'), h('button', { type: 'button', onclick: async () => { try { await api('coachingSubjectArchive', { subjectId: s.id, restore: s.status !== 'active' }); draw(); } catch (e) { window.alert(failText(e)); } } }, s.status === 'active' ? 'Archive' : 'Restore')))), 'No subjects yet. Add your first subject.'));
    };
    const form = (s) => {
      const f = h('form', { class: 'formcard', novalidate: true, onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(f); const msg = f.querySelector('.msg'); say(msg, 'Saving.');
        try { await api('coachingSubjectSave', { subjectId: s ? s.id : '', values: { name: fd.get('name'), code: fd.get('code') } }); draw(); } catch (er) { showErrors(f, fieldErrors(er)); say(msg, failText(er)); } } },
        h('h2', {}, s ? 'Rename subject' : 'Add subject'), field('Subject name', inp('name', 'text', s?.name, { maxlength: 40 }), 'name'), field('Short code (optional)', inp('code', 'text', s?.code, { maxlength: 10 }), 'code'),
        h('p', { class: 'msg err', role: 'alert' }), h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Save'), h('button', { type: 'button', onclick: draw }, 'Cancel')));
      box.replaceChildren(f);
    };
    draw();
  }

  // ---------- Timetable ----------
  async function timetable() {
    const box = h('div', {}, loading()); body.append(box);
    const draw = async () => {
      let items; try { items = (await api('coachingSessionList')).items; } catch (e) { box.replaceChildren(h('p', { class: 'err' }, failText(e))); return; }
      const byDay = DAYS.map((d) => [d, items.filter((x) => x.weekday === d)]).filter(([, l]) => l.length);
      box.replaceChildren(isTeacher ? h('p', { class: 'hint' }, 'Your weekly classes.') : h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: () => form(null) }, 'Add class')),
        ...(byDay.length ? byDay.map(([d, l]) => h('div', {}, h('h2', {}, DAY_NAME[d]), table(['Time', 'Batch', 'Teacher', 'Subject', 'Room', ...(isTeacher ? [] : [''])], l.map((x) => h('tr', {}, h('td', {}, x.startTime + ' – ' + x.endTime), h('td', {}, x.batchName), h('td', {}, x.teacherName), h('td', {}, x.subject || ''), h('td', {}, x.room || ''),
          isTeacher ? null : h('td', { class: 'row-actions' }, h('button', { type: 'button', onclick: () => form(x) }, 'Edit'), h('button', { type: 'button', onclick: async () => { if (!window.confirm('Delete this class from the timetable?')) return; try { await api('coachingSessionDelete', { sessionId: x.id }); draw(); } catch (e) { window.alert(failText(e)); } } }, 'Delete')))), ''))) : [h('p', { class: 'empty' }, isTeacher ? 'No classes are scheduled for you yet.' : 'No classes yet. Add the first class.')]));
    };
    const form = async (x) => {
      let bo, to; try { [bo, to] = await Promise.all([batchOptions(), api('coachingTeacherList')]); } catch (e) { window.alert(failText(e)); return; }
      const tOpts = to.items.filter((t) => t.status !== 'inactive').map((t) => ({ value: t.id, label: t.name }));
      if (!bo.length || !tOpts.length) { window.alert('Add at least one batch and one teacher first.'); return; }
      const f = h('form', { class: 'formcard', novalidate: true });
      const save = async (force) => { const fd = new FormData(f); const msg = f.querySelector('.msg'); const warn = f.querySelector('.warn'); warn.replaceChildren(); say(msg, 'Saving.');
        try { const r = await api('coachingSessionSave', { sessionId: x ? x.id : '', force, values: Object.fromEntries(fd.entries()) });
          if (r.saved) { draw(); return; }
          say(msg, '');
          warn.replaceChildren(h('p', { class: 'err' }, 'Clash: ' + r.conflicts.map((c) => (c.type === 'teacher' ? 'this teacher already has a class' : 'this room is already in use') + ' from ' + c.startTime + ' to ' + c.endTime).join('; ') + '.'), h('button', { type: 'button', onclick: () => save(true) }, 'Save anyway'));
        } catch (er) { showErrors(f, fieldErrors(er)); say(msg, failText(er)); } };
      f.addEventListener('submit', (e) => { e.preventDefault(); save(false); });
      f.append(h('h2', {}, x ? 'Edit class' : 'Add class'),
        field('Batch', sel('batchId', bo, x?.batchId, 'Choose a batch'), 'batchId'), field('Teacher', sel('teacherId', tOpts, x?.teacherId, 'Choose a teacher'), 'teacherId'),
        field('Day', sel('weekday', DAYS.map((d) => ({ value: d, label: DAY_NAME[d] })), x?.weekday, 'Choose a day'), 'weekday'),
        h('div', { class: 'two' }, field('Starts', inp('startTime', 'time', x?.startTime), 'startTime'), field('Ends', inp('endTime', 'time', x?.endTime), 'endTime')),
        field('Subject (optional)', inp('subject', 'text', x?.subject, { maxlength: 40 }), 'subject'), field('Room (optional)', inp('room', 'text', x?.room, { maxlength: 30 }), 'room'),
        h('div', { class: 'warn' }), h('p', { class: 'msg err', role: 'alert' }), h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Save class'), h('button', { type: 'button', onclick: draw }, 'Cancel')));
      box.replaceChildren(f);
    };
    draw();
  }

  // ---------- Examinations ----------
  async function exams() {
    const box = h('div', {}, loading()); body.append(box);
    const draw = async () => {
      let items; try { items = (await api('coachingExamList')).items; } catch (e) { box.replaceChildren(h('p', { class: 'err' }, failText(e))); return; }
      box.replaceChildren(h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: () => form(null) }, 'Add exam')),
        table(['Exam', 'Batch', 'Subject', 'Date', 'Max marks', 'Marks', ''], items.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, x.batchName), h('td', {}, x.subject || ''), h('td', {}, dmy(x.date)), h('td', {}, String(x.maxMarks)), h('td', {}, x.marksEntered ? 'Entered' : 'Not yet'),
          h('td', { class: 'row-actions' }, h('button', { class: 'gold', type: 'button', onclick: () => marks(x) }, 'Marks'), h('button', { type: 'button', onclick: () => form(x) }, 'Edit')))), 'No exams yet. Add your first exam.'));
    };
    const form = async (x) => {
      let bo; try { bo = await batchOptions(); } catch (e) { window.alert(failText(e)); return; }
      if (!bo.length) { window.alert(isTeacher ? 'No batch is assigned to you yet.' : 'Create a batch first.'); return; }
      const f = h('form', { class: 'formcard', novalidate: true, onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(f); const msg = f.querySelector('.msg'); say(msg, 'Saving.');
        try { await api('coachingExamSave', { examId: x ? x.id : '', values: Object.fromEntries(fd.entries()) }); draw(); } catch (er) { showErrors(f, fieldErrors(er)); say(msg, failText(er)); } } },
        h('h2', {}, x ? 'Edit exam' : 'Add exam'), field('Exam name', inp('name', 'text', x?.name, { maxlength: 80, placeholder: 'Unit test 1' }), 'name'),
        field('Batch', x ? h('select', { name: 'batchId' }, h('option', { value: x.batchId }, x.batchName)) : sel('batchId', bo, '', 'Choose a batch'), 'batchId'),
        field('Subject (optional)', inp('subject', 'text', x?.subject, { maxlength: 40 }), 'subject'), field('Exam date', inp('date', 'date', x?.date || today()), 'date'),
        field('Maximum marks', inp('maxMarks', 'number', x?.maxMarks ?? 100, { min: 1, max: 1000 }), 'maxMarks'),
        field('Pass mark (optional)', inp('passMarks', 'number', x?.passMarks || '', { min: 0, max: 1000, step: 'any', placeholder: 'For example 35' }), 'passMarks'),
        h('p', { class: 'hint' }, 'Pass and fail figures in analytics use this mark. Leave it empty if you do not want pass and fail counted for this exam.'),
        h('p', { class: 'msg err', role: 'alert' }), h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Save exam'), h('button', { type: 'button', onclick: draw }, 'Cancel')));
      box.replaceChildren(f);
    };
    const marks = async (x) => {
      box.replaceChildren(loading());
      let d; try { d = await api('coachingMarksGet', { examId: x.id }); } catch (e) { box.replaceChildren(h('p', { class: 'err' }, failText(e)), h('button', { type: 'button', onclick: draw }, 'Back')); return; }
      const f = h('form', { class: 'formcard', onsubmit: async (e) => { e.preventDefault(); const msg = f.querySelector('.msg'); say(msg, 'Saving.');
        const entries = d.items.map((s) => ({ studentId: s.studentId, marks: f.querySelector('[data-s="' + s.studentId + '"]').value }));
        try { const r = await api('coachingMarksSave', { examId: x.id, entries }); say(msg, 'Saved marks for ' + r.saved + ' students.', true); } catch (er) { say(msg, failText(er)); } } },
        h('h2', {}, d.exam.name + ' · ' + (d.exam.subject || 'Marks')), h('p', { class: 'hint' }, 'Maximum ' + d.exam.maxMarks + ' · ' + dmy(d.exam.date) + '. Leave a box empty for an absent student.'),
        d.summary.average !== null ? h('p', { class: 'hint' }, 'Highest ' + d.summary.highest + ' · Average ' + d.summary.average + ' · Absent ' + d.summary.absent) : null,
        d.items.length ? table(['Student', 'Marks'], d.items.map((s) => h('tr', {}, h('td', {}, s.name), h('td', {}, h('input', { type: 'text', inputmode: 'decimal', 'data-s': s.studentId, value: s.marks === null ? '' : String(s.marks), 'aria-label': 'Marks for ' + s.name, style: 'max-width:7rem' })))), '') : h('p', { class: 'empty' }, 'No active students are in this batch yet.'),
        h('p', { class: 'msg err', role: 'status' }), h('div', { class: 'actions' }, d.items.length ? h('button', { class: 'gold', type: 'submit' }, 'Save marks') : null, h('button', { type: 'button', onclick: draw }, 'Back')));
      box.replaceChildren(f);
    };
    draw();
  }

  // ---------- Announcements ----------
  async function announcements() {
    const box = h('div', {}, loading()); body.append(box);
    const draw = async () => {
      let items; try { items = (await api('coachingNoticeList')).items; } catch (e) { box.replaceChildren(h('p', { class: 'err' }, failText(e))); return; }
      box.replaceChildren(...(isTeacher ? [] : [h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'button', onclick: () => form(null) }, 'New announcement'))]),
        ...items.map((n) => h('div', { class: 'card', style: 'margin:.5rem 0;text-align:left' }, h('b', {}, (n.pinned ? '📌 ' : '') + n.title), h('p', { style: 'white-space:pre-wrap;margin:.3rem 0' }, n.body), h('small', {}, dmy(new Date(n.createdAt + 330 * 60000).toISOString().slice(0, 10))),
          isTeacher ? null : h('div', { class: 'row-actions' }, h('button', { type: 'button', onclick: () => form(n) }, 'Edit'), h('button', { type: 'button', onclick: async () => { if (!window.confirm('Delete this announcement?')) return; try { await api('coachingNoticeDelete', { noticeId: n.id }); draw(); } catch (e) { window.alert(failText(e)); } } }, 'Delete')))),
        ...(items.length ? [] : [h('p', { class: 'empty' }, 'No announcements yet.')]));
    };
    const form = (n) => {
      const f = h('form', { class: 'formcard', novalidate: true, onsubmit: async (e) => { e.preventDefault(); const fd = new FormData(f); const msg = f.querySelector('.msg'); say(msg, 'Saving.');
        try { await api('coachingNoticeSave', { noticeId: n ? n.id : '', values: { title: fd.get('title'), body: fd.get('body'), pinned: fd.get('pinned') === 'on' } }); draw(); } catch (er) { showErrors(f, fieldErrors(er)); say(msg, failText(er)); } } },
        h('h2', {}, n ? 'Edit announcement' : 'New announcement'), field('Title', inp('title', 'text', n?.title, { maxlength: 100 }), 'title'),
        field('Message', h('textarea', { name: 'body', rows: 5, maxlength: 1000 }, n?.body || ''), 'body'),
        h('label', { class: 'chk' }, h('input', { type: 'checkbox', name: 'pinned', checked: n?.pinned ? true : undefined }), 'Pin to the top'),
        h('p', { class: 'hint' }, 'Teachers of your centre can read announcements here.'),
        h('p', { class: 'msg err', role: 'alert' }), h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Publish'), h('button', { type: 'button', onclick: draw }, 'Cancel')));
      box.replaceChildren(f);
    };
    draw();
  }

  const screens = isTeacher ? { Dashboard: teacherHome, Timetable: timetable, Examinations: exams, Announcements: announcements }
    : { Teachers: teachers, Subjects: subjects, Timetable: timetable, Examinations: exams, Announcements: announcements };
  if (!screens[section]) return false;
  screens[section](); return true;
}

// Extra blocks added under the shared Fees, Reports and Settings screens of a coaching centre (owner only).
export function coachingExtras({ section, inst, call, h, body }) {
  if (inst.role === 'teacher') return;
  const tenantId = inst.tenantId; const api = (name, data) => call(name, { tenantId, ...(data || {}) });
  const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and try again.');
  const table = (head, rows, empty) => (rows.length ? h('div', { class: 'tbl' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))), h('tbody', {}, rows))) : h('p', { class: 'empty' }, empty));
  const box = h('div', {}); body.append(box);
  if (section === 'Fees') {
    const draw = async (cycle) => {
      box.replaceChildren(h('h2', {}, 'Fees by batch'), h('p', { class: 'empty' }, 'Loading.'));
      try {
        const r = await api('coachingFeesByBatch', cycle ? { cycle } : {});
        const m = h('input', { type: 'month', value: r.cycle, 'aria-label': 'Month' }); m.addEventListener('change', () => m.value && draw(m.value)); m.addEventListener('click', () => { try { m.showPicker(); } catch { /* ok */ } });
        box.replaceChildren(h('h2', {}, 'Fees by batch'), h('div', { class: 'actions' }, m),
          table(['Batch', 'Monthly fee', 'Students', 'Billed', 'Collected', 'Pending'], r.items.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, x.feePaise ? money(x.feePaise) : '-'), h('td', {}, String(x.students)), h('td', {}, money(x.billedPaise)), h('td', {}, money(x.collectedPaise)), h('td', {}, money(x.pendingPaise)))), 'No fee data for this month yet.'),
          h('p', { class: 'hint' }, 'Set a batch fee in Batches. New students in that batch start with it, and you can still change any student\'s fee.'));
      } catch (e) { box.replaceChildren(h('h2', {}, 'Fees by batch'), h('p', { class: 'err' }, failText(e))); }
    };
    draw();
  } else if (section === 'Reports') {
    const t = today(); const state = { from: t.slice(0, 8) + '01', to: t };
    const draw = async () => {
      const from = h('input', { type: 'date', value: state.from, max: t, 'aria-label': 'From' }); const to = h('input', { type: 'date', value: state.to, max: t, 'aria-label': 'To' });
      const out = h('div', {}, h('p', { class: 'empty' }, 'Loading.'));
      const go2 = () => { if (from.value && to.value) { state.from = from.value; state.to = to.value; draw(); } };
      [from, to].forEach((i) => { i.addEventListener('change', go2); i.addEventListener('click', () => { try { i.showPicker(); } catch { /* ok */ } }); });
      box.replaceChildren(h('h2', {}, 'Attendance by batch'), h('div', { class: 'actions' }, h('label', {}, 'From ', from), h('label', {}, 'To ', to)), out);
      try {
        const r = await api('coachingAttendanceReport', { from: state.from, to: state.to });
        out.replaceChildren(table(['Batch', 'Days', 'Present', 'Absent', 'Late', 'Excused', 'Attendance'], r.items.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, String(x.days)), h('td', {}, String(x.present)), h('td', {}, String(x.absent)), h('td', {}, String(x.late)), h('td', {}, String(x.excused)), h('td', {}, x.percent === null ? '-' : x.percent + '%'))), 'No attendance was marked in this period.'),
          ...(r.truncated ? [h('p', { class: 'err' }, 'This range has a lot of records. Choose a shorter range for exact numbers.')] : []), h('p', { class: 'hint' }, 'Attendance % counts present and late as attended.'));
      } catch (e) { out.replaceChildren(h('p', { class: 'err' }, failText(e))); }
    };
    draw();
  } else if (section === 'Settings') {
    const msg = h('p', { class: 'msg err', role: 'status' }); const prev = h('div', {});
    const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', 'aria-label': 'Logo file' });
    const show = (u) => prev.replaceChildren(u ? h('img', { src: u, alt: 'Centre logo', style: 'max-height:80px;max-width:200px;background:#fff;padding:.3rem;border-radius:.4rem' }) : h('p', { class: 'hint' }, 'No logo yet.'));
    api('institutionLogoGet').then((r) => show(r.dataUrl)).catch(() => show(''));
    const f = h('form', { class: 'formcard', onsubmit: async (e) => { e.preventDefault(); const pick = file.files && file.files[0];
      if (!pick) { msg.textContent = 'Choose a picture first.'; return; } if (pick.size > 100 * 1024) { msg.textContent = 'The picture must be under 100 KB. Try a smaller one.'; return; }
      const url = await new Promise((res, rej) => { const rd = new FileReader(); rd.onload = () => res(String(rd.result)); rd.onerror = rej; rd.readAsDataURL(pick); });
      msg.textContent = 'Saving.'; try { await api('institutionLogoSave', { dataUrl: url }); show(url); msg.textContent = 'Logo saved. It now appears on your receipts.'; msg.style.color = '#8fe0a5'; } catch (er) { msg.style.color = ''; msg.textContent = failText(er); } } },
      h('h2', {}, 'Centre logo'), h('p', { class: 'hint' }, 'PNG, JPEG or WebP, under 100 KB. It is printed at the top of your fee receipts.'), prev, file, msg,
      h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Save logo'), h('button', { type: 'button', onclick: async () => { try { await api('institutionLogoSave', { remove: true }); show(''); file.value = ''; msg.textContent = 'Logo removed.'; } catch (er) { msg.textContent = failText(er); } } }, 'Remove logo')));
    box.append(f);
  }
}
