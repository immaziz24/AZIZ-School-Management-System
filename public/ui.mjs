// App shell: turns each dashboard into a launcher of module tiles. Only the chosen module is shown, so
// every role gets a clean home screen instead of one very long page. The modules keep working as before.
const $ = (s, r = document) => r.querySelector(s);
const ICONS = [[/activity log|audit log/, '📜'], [/member/, '👥'], [/attention/, '⚠️'], [/activit|club/, '🎭'], [/hostel/, '🛏️'], [/canteen|meal/, '🍽️'], [/pickup/, '🚸'], [/reminder|notification/, '🔔'], [/question|online test/, '🧠'], [/risk|benchmark/, '📊'], [/reservation/, '📚'], [/approval rule/, '⚙️'], [/qr/, '🔳'], [/shift|hours/, '⏰'], [/check-in|check in/, '📍'], [/fee|payment|defaulter|concession|sales|scholarship|ledger/, '💳'], [/attend/, '🗓️'], [/exam|mark|assess|result/, '📝'], [/report|card|certificate/, '📄'],
  [/student|roster|profile|alumni|family/, '🎓'], [/library|book/, '📚'], [/timetable|cover|workload/, '⏱️'], [/homework|lesson|syllabus|diary|submit/, '📒'],
  [/calendar|event|ptm|meeting/, '📅'], [/notice|inbox|message|enquir|complaint|consent/, '📣'], [/payroll|expense|finance|vendor/, '💰'], [/website|public/, '🌐'],
  [/staff|teacher|training|leave|class|assign|appraisal|my pay/, '🧑‍🏫'], [/route|rider|transport|activit/, '🚌'], [/health|behaviour|visitor|lost|achieve/, '🛡️'],
  [/inventory|asset|stock/, '📦'], [/backup|audit|log|import|export/, '💾'], [/plan|billing|support|ticket/, '💎'], [/platform|school/, '🏛️'],
  [/grading|setup|academic|promotion|summary|insight|attention|checklist/, '⚙️'], [/member|people/, '👥']];
const iconFor = (text) => (ICONS.find(([re]) => re.test(text.toLowerCase())) ?? [0, '✦'])[1];

// Categories for the module home screen. Each list is in the order the modules should appear; a module that is not listed
// goes to the last group, so a new module is never lost. Keys are section ids, or a lowercase title for loose headings.
const OWNER_CATS = [
  ['Daily work', ['attention', 'approvals', 'pushlog', 'summary', 'checklist', 'attendance-review', 'student-leave', 'notices', 'inbox', 'calendar', 'timetable', 'substitutions', 'visitors', 'pickupgate', 'attendance-report']],
  ['People', ['profile360', 'people-teachers', 'people-staff', 'people-parents']],
  ['Students and admissions', ['qrcards', 'student-roster', 'roster', 'family-access', 'enquiries', 'bulk-import', 'promotion', 'cards', 'certificates', 'health', 'behaviour', 'achievements', 'alumni', 'hostelrooms', 'hostelstays', 'hostelattendance', 'hostelvisitors', 'hostelincidents', 'canteenmenu', 'canteenplans', 'canteenwallet', 'pickuppeople']],
  ['Classes and exams', ['ebooks', 'academic-setup', 'class-teachers', 'exam-setup', 'marks-review', 'report-card', 'grading', 'homework-owner', 'lessons-owner', 'syllabus', 'onlinetests', 'questionbank', 'riskboard', 'library', 'bookreservations', 'diary']],
  ['Fees and accounts', ['fees', 'defaulters', 'feereminders', 'concessions', 'scholarships', 'scholarshipapps', 'expenses', 'budgets', 'purchaseorders', 'ledger', 'finance', 'sales', 'workflowrules', 'reports']],
  ['Staff', ['people', 'staffdir', 'staffdocs', 'staff-profiles', 'teacher assignment', 'staff directory', 'staff-attendance', 'checkins', 'qr-screen', 'disputes', 'hours', 'leave-review', 'payroll', 'bulk-cards', 'payslip', 'appraisals', 'trainings', 'workload']],
  ['Transport and campus', ['routes', 'riders', 'vehicles', 'activities', 'members', 'inventory', 'assets', 'tickets', 'vendors', 'lostfound', 'storage']],
  ['Parents and website', ['website', 'siteextras', 'ptm', 'eventregs', 'consents', 'complaints', 'minutes']],
  ['Plan and support', ['plan-section', 'invite-accept']],
  /* Batch 45: no "Set up your school" category: those modules open from the ⚙️ Set up your school button above Search modules */
];
const TEACHER_CATS = [
  ['Teaching', ['attendance-mark', 'exam-marks', 'teacher-homework', 'teacher-assessments', 'teacher-submissions', 'teacher-lessons', 'teacher-materials', 'teacher-studentleave']],
  ['My work', ['checkin', 'dispute', 'my-attendance', 'leave-request', 'teacher-requests', 'my-pay']],
  ['School', ['teacher-timetable', 'teacher-cover', 'teacher-calendar', 'teacher-notices']],
];
const PORTAL_CATS = [
  ['Study', ['portal-results', 'portal-attendance', 'portal-homework', 'portal-submit', 'portal-assessments', 'portal-tests', 'portal-materials', 'portal-ebooks', 'portal-timetable']],
  ['Fees and safety', ['portal-fees', 'portal-reminders', 'portal-push', 'portal-pickup', 'portal-idcard', 'portal-life']],
  ['School and messages', ['portal-notices', 'portal-calendar', 'portal-ptm', 'portal-events', 'portal-consents', 'portal-messages', 'portal-leave', 'portal-profile']],
];
// Batch 21: "Set up your school". These owner modules move into one Settings page with a menu on the left (like the tuition and
// coaching Settings). They are the same screens, moved, not copies; the "Settings and data" group is gone from the module tabs.
// [key, menu label] for a moved module; [key, label, 'link'] opens somewhere else (the module stays where it is).
const SETUP_ITEMS = [
  ['checklist', 'Setup checklist'], ['h-school-profile', 'School profile'], ['prefs', 'School settings and logo'], ['academic-setup', 'Academic setup and years'],
  ['grading', 'Pass marks and grades'], /* Batch 40: Curriculum templates and Admission preferences now open inside Academic setup */ ['fees', 'Fees & Finance', 'borrow'] /* Batch 49: named like the coaching centre */, ['setup-receipt', 'Fee settings and receipts'],
  ['siteextras', 'Branding and website look'], ['promotion', 'Promotion to the next year'], ['bulk-import', 'Import from a spreadsheet'], ['role-perms', 'Role permissions'], /* Batch 76: Principal access is now the Principal tab inside Role permissions */
  ['backup', 'Data backup'], ['audit-log', 'Activity log'], ['account', 'Account and security'], ['plan-section', 'Plan and billing', 'borrow'],
];
// Batch 48: 'borrow' = a dashboard screen (Fees & Finance, Plan and billing) shown inside Set up your school with the menu, and put back when you leave.
const SETUP_KEYS = new Set(SETUP_ITEMS.filter((x) => !x[2]).map((x) => x[0]));
const SETUP_ALL = new Set(SETUP_ITEMS.map((x) => x[0])); /* Batch 47: every key the Set up your school menu holds */
const REST_NAME = 'More';
const FAV_NAME = '★ Favourites';
const COLLAPSE_KEY = 'aziz-collapsed-groups';
const readCollapsed = () => { try { return JSON.parse(localStorage.getItem(COLLAPSE_KEY) || '{}'); } catch { return {}; } };
const saveCollapsed = (value) => { try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify(value)); } catch { /* storage may be blocked */ } };

const owner = $('#owner-dashboard');
const teacher = $('#teacher-dashboard');
const portal = $('#portal-dashboard');
const platformSection = $('#platform-section');
if (owner && $('#plan-section')) owner.append($('#plan-section'));
if (owner && $('#people')) owner.append($('#people'));
let platform = null;
if (platformSection) {
  platform = document.createElement('section');
  platform.id = 'platform-dashboard';
  platformSection.before(platform);
  platform.append(platformSection);
}
const dashes = [owner, teacher, portal, platform].filter(Boolean);

// The open module is kept in the web address (#m=<id>), so a refresh or the Back button returns to the same screen.
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const keyOf = (section) => section.id || 'h-' + slug((section.querySelector('h1,h2,h3')?.textContent ?? '').trim());
// Batch 76: old links to Principal access open Role permissions on its Principal tab (sign-in.mjs reads window.__rpRole).
const KEY_ALIAS = { 'principal-access': ['role-perms', 'principal'] };
const hashKey = () => { const m = /(?:^|[#&])m=([^&]+)/.exec(location.hash); const k = m ? decodeURIComponent(m[1]) : ''; const a = KEY_ALIAS[k]; if (a) { window.__rpRole = a[1]; return a[0]; } return k; };
let wanted = hashKey();

function prepare(dash, label) {
  dash.classList.add('dash');
  // Loose headings with their forms become modules of their own.
  if (dash !== portal) {
    const kids = [...dash.children];
    let group = null;
    for (const node of kids) {
      if (node.tagName === 'H3') {
        group = document.createElement('section');
        group.className = 'wrapped';
        node.before(group);
        group.append(node);
      } else if (node.tagName === 'SECTION' && node !== group) {
        group = null;
      } else if (group) {
        group.append(node);
      }
    }
  }
  for (const node of dash.children) {
    if (node.tagName === 'SECTION') node.classList.add('mod');
    else node.classList.add('hd', ...(dash === portal ? ['keep'] : []));
  }
  const launcher = document.createElement('div');
  launcher.className = 'launcher';
  launcher.innerHTML = '<div class="launch-head"><h3></h3><input type="search" placeholder="Search modules" aria-label="Search modules" autocomplete="off"></div><div class="cats"></div>';
  launcher.querySelector('h3').textContent = label;
  const bar = document.createElement('div');
  bar.className = 'launcher-bar';
  bar.innerHTML = '<button type="button">← All modules</button><strong></strong>';
  // ACC031: pin the open module to Favourites (kept in the person's preferences, so it follows them to another browser).
  const pin = document.createElement('button'); pin.type = 'button'; pin.className = 'fav-pin'; pin.style.cssText = 'margin-left:auto;width:auto';
  bar.append(pin);
  const favs = () => { const f = ((window.__azizPrefs || {}).favourites || {})[dash.id]; return Array.isArray(f) ? f : []; };
  const saveFavs = (list) => { const all = { ...(((window.__azizPrefs || {}).favourites) || {}) }; all[dash.id] = list; document.dispatchEvent(new CustomEvent('aziz-prefs-save', { detail: { favourites: all } })); };
  const showPin = () => { const key = dash.querySelector(':scope > .mod-open') ? keyOf(dash.querySelector(':scope > .mod-open')) : ''; const on = key && favs().includes(key); pin.textContent = on ? '★ In favourites' : '☆ Add to favourites'; pin.setAttribute('aria-pressed', String(!!on)); pin.hidden = !key; };
  pin.addEventListener('click', () => { const sec = dash.querySelector(':scope > .mod-open'); if (!sec) return; const key = keyOf(sec); const list = favs(); saveFavs(list.includes(key) ? list.filter((x) => x !== key) : [...list, key].slice(0, 24)); setTimeout(() => { showPin(); lastSig = ''; schedule(); }, 30); });
  document.addEventListener('aziz-prefs', () => { showPin(); lastSig = ''; schedule(); });
  const first = dash.querySelector(':scope > .mod');
  (first ?? dash).before(bar, launcher);
  const hub = dash === owner ? setupHub(dash, launcher, (section, fromHash) => open(section, fromHash), keyOf, (s) => titleOf(s)) : null;
  const search = launcher.querySelector('input');
  const tiles = launcher.querySelector('.cats');
  const catList = dash === owner ? OWNER_CATS : dash === teacher ? TEACHER_CATS : dash === portal ? PORTAL_CATS : null;
  const groupOf = (section) => {
    if (!catList) return '';
    const keys = [section.id, titleOf(section).toLowerCase()];
    const found = catList.find(([, ids]) => keys.some((k) => ids.includes(k)));
    return found ? found[0] : REST_NAME;
  };
  const orderIn = (section) => {
    const keys = [section.id, titleOf(section).toLowerCase()];
    for (const [, ids] of catList) { const at = ids.findIndex((id) => keys.includes(id)); if (at >= 0) return at; }
    return 999;
  };
  const titleOf = (section) => (section.querySelector('h1,h2,h3')?.textContent ?? '').trim();
  const close = (fromHash) => { if (!fromHash && hashKey()) history.pushState(null, '', location.pathname + location.search); dash.removeAttribute('data-open'); for (const m of dash.querySelectorAll(':scope > .mod-open')) m.classList.remove('mod-open'); scrollTo({ top: 0 }); };
  bar.querySelector('button').addEventListener('click', () => close());
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && dash.dataset.open && !dash.hidden && !e.target.closest('input,select,textarea')) close(); });
  addEventListener('popstate', () => {
    const key = hashKey();
    if (!key) { if (dash.dataset.open) close(true); return; }
    const target = [...dash.querySelectorAll(':scope > .mod')].find((m) => !m.hidden && keyOf(m) === key);
    if (target) open(target, true);
    else if (hub && hub.has(key)) hub.show(key, true);
  });
  const open = (section, fromHash) => {
    if (hub && (section.closest('.su-pane') || hub.has(keyOf(section)))) { hub.show(keyOf(section), fromHash); return; } // a part of Set up your school: open it there
    if (section.hasAttribute('data-plan-lock')) { wanted = ''; lockNotice(section, dash); return; } // Batch 7: not in the school's plan
    if (section.hasAttribute('data-perm-off')) { wanted = ''; lockNotice(section, dash, 'perm'); return; } // Access Control PDF 02 (ACC033): switched off by the owner, also from a direct link
    wanted = '';
    if (!fromHash && hashKey() !== keyOf(section)) history.pushState(null, '', '#m=' + encodeURIComponent(keyOf(section)));
    for (const m of dash.querySelectorAll(':scope > .mod-open')) m.classList.remove('mod-open');
    section.classList.add('mod-open');
    dash.dataset.open = '1';
    bar.querySelector('strong').textContent = titleOf(section);
    showPin();
    section.dispatchEvent(new CustomEvent('mod-open', { bubbles: true }));
    scrollTo({ top: 0 });
  };
  let queued = false;
  let lastSig = '';
  let landingTried = false; setTimeout(() => { landingTried = true; }, 15000); // the landing page applies once, while the screen first loads
  const rebuild = () => {
    queued = false;
    const modules = [...dash.querySelectorAll(':scope > .mod, :scope > #school-setup .su-pane > .mod')].filter((m) => !m.hidden && !m.hasAttribute('data-off') && !m.hasAttribute('data-perm-off') && titleOf(m));
    const openNow = dash.querySelector(':scope > .mod-open');
    if (openNow && openNow.hidden) close();
    const words = search.value.trim().toLowerCase();
    const landing = (window.__azizPrefs || {}).landing;
    if (!landingTried && landing && !wanted && !hashKey() && !dash.dataset.open) {
      const t = modules.find((m) => keyOf(m) === landing && !m.hasAttribute('data-plan-lock'));
      if (t) { landingTried = true; open(t, false); return; }
    }
    if (wanted && !dash.dataset.open) {
      const target = modules.find((m) => keyOf(m) === wanted);
      if (target) { wanted = ''; open(target, true); return; }
      if (hub && hub.has(wanted)) { const k = wanted; wanted = ''; hub.show(k, true); return; }
    }
    const savedTab = readCollapsed()[dash.id] || 'All';
    const sig = modules.map((m) => keyOf(m) + titleOf(m) + (m.getAttribute('data-plan-lock') || '')).join('|') + '#' + words + '#' + savedTab + '#' + (tiles.children.length ? 1 : 0) + '#' + favs().join(',');
    if (sig === lastSig) { refreshShell(); return; }
    lastSig = sig;
    tiles.replaceChildren();
    const made = new Map();
    const makeTile = (section) => {
      const title = titleOf(section);
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'tile';
      const icon = document.createElement('span'); icon.className = 'ti'; icon.textContent = iconFor(section.id + ' ' + title);
      const name = document.createElement('span'); name.className = 'tt'; name.textContent = title;
      tile.append(icon, name);
      const tier = section.getAttribute('data-plan-lock');
      if (tier) { tile.classList.add('locked'); tile.setAttribute('aria-label', title + ' (locked, in the ' + (PLAN_NAME[tier] || tier) + ' plan)'); const b = document.createElement('span'); b.className = 'tl-lock'; b.textContent = '🔒 ' + (PLAN_NAME[tier] || tier); tile.append(b); }
      tile.addEventListener('click', () => open(section));
      return tile;
    };
    // Batch 7: modules in the plan first, then the locked ones (smaller plan first), each A to Z.
    const lockRank = (s) => { const t = s.getAttribute('data-plan-lock'); return t ? 1 + Math.max(0, ['light', 'starter', 'elite', 'growth'].indexOf(t)) : 0; };
    const az = (a, b) => lockRank(a) - lockRank(b) || titleOf(a).localeCompare(titleOf(b), undefined, { sensitivity: 'base' });
    const openCount = (list) => { const n = list.filter((x) => !x.hasAttribute('data-plan-lock')).length; return n === list.length ? String(n) : n + '/' + list.length; };
    // Batch 45: a part of Set up your school that belongs to no other category gets no tile (it opens from the ⚙️ button); a search still finds it.
    // Batch 47: anything that is also in ⚙️ Set up your school (moved there, or a menu item that opens it, like Fees & Finance) gets no tile
    // in the category area. It still counts (All 40/115 and each category's count), keeps its plan lock, and a search still finds it.
    const inSetup = (section) => !!(catList && (section.closest('.su-pane') || SETUP_ALL.has(keyOf(section))));
    const counted = modules.filter((section) => !section.hasAttribute('data-notile') && (!words || titleOf(section).toLowerCase().includes(words))).sort(az);
    const shown = words ? counted : counted.filter((section) => !inSetup(section));
    if (!catList || modules.length <= 8) {
      const grid = document.createElement('div'); grid.className = 'tiles';
      for (const section of shown) grid.append(makeTile(section));
      if (grid.children.length) tiles.append(grid);
    } else {
      const saved = readCollapsed();
      const names = [...catList.map(([name]) => name), REST_NAME];
      for (const section of shown) {
        const name = groupOf(section);
        if (!made.has(name)) made.set(name, []);
        made.get(name).push(section);
      }
      for (const [nm, list] of made) if (nm !== FAV_NAME) list.sort(az);
      const countIn = new Map(); for (const section of counted) { const nm = groupOf(section); countIn.set(nm, (countIn.get(nm) || 0) + 1); countIn.set(nm + '\u0000list', [...(countIn.get(nm + '\u0000list') || []), section]); }
      // ACC031: Favourites first. A pinned module that is now locked (plan or role changed) is removed from the list automatically.
      const favList = favs(); const lockedFav = favList.filter((k) => modules.some((m) => keyOf(m) === k && m.hasAttribute('data-plan-lock')));
      if (lockedFav.length) setTimeout(() => saveFavs(favs().filter((k) => !lockedFav.includes(k))), 0);
      const favMods = favList.map((k) => shown.find((m) => keyOf(m) === k && !m.hasAttribute('data-plan-lock'))).filter(Boolean);
      if (favMods.length) made.set(FAV_NAME, favMods);
      const tabNames = [...(favMods.length ? [FAV_NAME] : []), ...names.filter((name) => made.get(name)?.length)];
      // The first tab is All. While searching, All is used so every match is visible.
      const wanted = words ? 'All' : (saved[dash.id] || 'All');
      const active = wanted === 'All' || tabNames.includes(wanted) ? wanted : 'All';
      const strip = document.createElement('div'); strip.className = 'cat-tabs'; strip.setAttribute('role', 'tablist');
      for (const name of ['All', ...tabNames]) {
        const tab = document.createElement('button'); tab.type = 'button'; tab.className = 'cat-tab' + (name === active ? ' on' : '');
        tab.setAttribute('role', 'tab'); tab.setAttribute('aria-selected', String(name === active));
        const label = document.createElement('span'); label.textContent = name;
        const count = document.createElement('span'); count.className = 'cat-count'; count.textContent = openCount(name === 'All' ? counted : name === FAV_NAME ? made.get(name) : (countIn.get(name + '\u0000list') || made.get(name)));
        tab.append(label, count);
        tab.addEventListener('click', () => { if (words) search.value = ''; const next = readCollapsed(); next[dash.id] = name; saveCollapsed(next); rebuild(); });
        strip.append(tab);
      }
      tiles.append(strip);
      const grid = document.createElement('div'); grid.className = 'tiles';
      const list = active === 'All' ? shown : made.get(active);
      for (const section of list) grid.append(makeTile(section));
      if (grid.children.length) tiles.append(grid);
    }
    if (!tiles.children.length) { const none = document.createElement('p'); none.textContent = words ? 'No module matches.' : 'Loading your modules.'; none.style.color = 'var(--mut)'; tiles.append(none); }
    refreshShell();
  };
  const schedule = () => { if (!queued) { queued = true; setTimeout(rebuild, 60); } };
  let typing;
  const SEARCH_KEY = 'aziz-search-' + dash.id;
  try { search.value = sessionStorage.getItem(SEARCH_KEY) || ''; } catch { /* storage may be blocked */ }
  search.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { try { sessionStorage.setItem(SEARCH_KEY, search.value); } catch { /* ignore */ } rebuild(); }, 120); });
  new MutationObserver(schedule).observe(dash, { attributes: true, attributeFilter: ['hidden', 'data-off', 'data-perm-off', 'data-plan-lock'], subtree: true });
  schedule();
  dash.addEventListener('ui-open', (e) => { const target = dash.querySelector(':scope > #' + e.detail); if (target) open(target); else if (hub && hub.has(e.detail)) hub.show(e.detail); });
}

// Batch 21: the Settings page. Each menu item shows one moved module on the right; the module gets its usual "mod-open" event.
function setupHub(dash, launcher, openModule, keyOf, titleOf) {
  const section = document.createElement('section'); section.id = 'school-setup'; section.className = 'mod su-hub'; section.setAttribute('data-notile', '');
  section.innerHTML = '<h3>Set up your school</h3><p class="su-lead">Everything about how your school is set up, in one place. Choose a part from the menu.</p><div class="su-wrap"><nav class="su-nav" aria-label="Set up your school"></nav><div class="su-pane"></div></div>';
  const nav = section.querySelector('.su-nav'); const pane = section.querySelector('.su-pane');
  // New parts (filled by school-setup.mjs once the school is known; hidden until then).
  { // Batch 48: Account and security opens here too (the account page inside the pane, without its own top bar)
    const s = document.createElement('section'); s.id = 'account'; s.className = 'mod'; const h = document.createElement('h3'); h.textContent = 'Account and security'; s.append(h);
    s.addEventListener('mod-open', () => {
      if (s.querySelector('iframe')) return;
      const f = document.createElement('iframe'); f.src = '/account?in=setup'; f.title = 'Account and security'; f.className = 'su-frame';
      f.addEventListener('load', () => { try { const w = f.contentWindow; if (w.location.pathname !== '/account') top.location.href = w.location.pathname + w.location.search + w.location.hash; /* sign-out or a link out: the whole page goes */ } catch { /* another origin */ } });
      s.append(f);
    });
    pane.append(s);
  }
  for (const [id, title] of [['setup-curriculum', 'Curriculum templates'], ['setup-admission', 'Admission preferences'], ['setup-receipt', 'Fee settings and receipts']]) {
    const s = document.createElement('section'); s.id = id; s.className = 'mod'; s.hidden = true; const h = document.createElement('h3'); h.textContent = title; const box = document.createElement('div'); box.className = 'su-box'; s.append(h, box); pane.append(s);
  }
  const moved = new Map();
  const find = (key) => [...dash.querySelectorAll(':scope > section')].find((m) => keyOf(m) === key) || pane.querySelector(':scope > #' + CSS.escape(key));
  for (const [key, , kind] of SETUP_ITEMS) { if (kind) continue; const m = find(key); if (m) { m.classList.add('mod'); pane.append(m); moved.set(key, m); } }
  dash.append(section);
  // The button above "Search modules".
  const cta = document.createElement('button'); cta.type = 'button'; cta.className = 'su-cta'; cta.innerHTML = '<span class="su-ico" aria-hidden="true">⚙️</span><b>Set up your school</b>'; // just the gear and the name, no box (owner's request)
  const head = launcher.querySelector('.launch-head'); const brk = document.createElement('span'); brk.className = 'su-break'; brk.setAttribute('aria-hidden', 'true'); head.querySelector('h3').after(cta, brk);
  let current = '';
  const usable = (m) => m && !m.hasAttribute('data-off');
  // Batch 48: borrowed screens. Each one is moved into the pane while it is shown, then put back exactly where it was.
  let borrowed = null; // { key, el, mark }
  const borrowEl = (key) => (borrowed && borrowed.key === key ? borrowed.el : document.getElementById(key));
  const giveBack = () => { if (!borrowed) return; const { el, mark } = borrowed; borrowed = null; el.classList.remove('su-on'); if (mark.isConnected) mark.replaceWith(el); };
  const visible = () => SETUP_ITEMS.filter(([key, , kind]) => kind === 'borrow' ? usable(borrowEl(key)) : kind || (moved.get(key) && !moved.get(key).hidden && usable(moved.get(key))));
  const lockOf = (key) => { const m = moved.get(key) || (SETUP_ITEMS.find((x) => x[0] === key)?.[2] === 'borrow' ? borrowEl(key) : null); return m && m.getAttribute('data-plan-lock'); };
  const draw = () => {
    nav.replaceChildren(...visible().map(([key, label, kind]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label + (kind && kind !== 'borrow' ? ' ↗' : ''); b.dataset.key = key;
      const lock = lockOf(key); if (lock) b.textContent += ' 🔒';
      if (key === current) b.setAttribute('aria-current', 'page'); b.addEventListener('click', () => show(key)); return b; }));
  };
  const select = (key) => {
    const item = SETUP_ITEMS.find((x) => x[0] === key);
    if (item && item[2] === 'borrow') {
      const el = borrowEl(key); if (!el) return;
      if (el.hasAttribute('data-plan-lock')) { lockNotice(el, dash); return; }
      if (!borrowed || borrowed.key !== key) { giveBack(); const mark = document.createComment('su-' + key); el.before(mark); borrowed = { key, el, mark }; el.classList.remove('mod-open'); pane.append(el); }
      if (key === 'plan-section') el.hidden = false;
      current = key; for (const x of moved.values()) x.classList.remove('su-on'); el.classList.add('su-on');
      draw(); el.dispatchEvent(new CustomEvent('mod-open', { bubbles: true }));
      if (matchMedia('(max-width: 760px)').matches) pane.scrollIntoView({ block: 'start' });
      return;
    }
    const m = moved.get(key); if (!m) return;
    if (m.hasAttribute('data-plan-lock')) { lockNotice(m, dash); return; }
    giveBack();
    current = key; for (const x of moved.values()) x.classList.toggle('su-on', x === m);
    draw(); m.dispatchEvent(new CustomEvent('mod-open', { bubbles: true }));
    if (matchMedia('(max-width: 760px)').matches) pane.scrollIntoView({ block: 'start' });
  };
  function show(key, fromHash) {
    const item = SETUP_ITEMS.find((x) => x[0] === key); if (!item) return;
    // Batch 50: the address names the part (#m=fees, #m=academic-setup...) before the page opens, so a refresh comes back to the same part.
    if (!fromHash && hashKey() !== key) history.pushState(null, '', '#m=' + encodeURIComponent(key)); else if (fromHash && hashKey() !== key) history.replaceState(null, '', '#m=' + encodeURIComponent(key));
    if (!dash.querySelector(':scope > #school-setup.mod-open')) openModule(section, true);
    select(key);
  }
  const known = (k) => moved.has(k) || (SETUP_ITEMS.find((x) => x[0] === k)?.[2] === 'borrow' && !!borrowEl(k));
  section.addEventListener('mod-open', (e) => { if (e.target !== section) return; const first = visible().find((x) => !x[2]); const k = known(hashKey()) ? hashKey() : current && known(current) && (!moved.get(current) || !moved.get(current).hidden) ? current : first && first[0];
    if (k) { if (hashKey() !== k) history.replaceState(null, '', '#m=' + encodeURIComponent(k)); select(k); } else draw(); }); // Batch 50: the address always names the open part
  new MutationObserver(() => { if (!section.classList.contains('mod-open')) giveBack(); }).observe(section, { attributes: true, attributeFilter: ['class'] }); // leaving Set up your school puts a borrowed screen back
  cta.addEventListener('click', () => openModule(section));
  document.addEventListener('aziz-open-setup', (e) => show(e.detail || 'checklist'));
  for (const [key, , kind] of SETUP_ITEMS) if (kind === 'borrow') { const el = document.getElementById(key); if (el) new MutationObserver(draw).observe(el, { attributes: true, attributeFilter: ['data-off', 'data-plan-lock'] }); }
  new MutationObserver(() => { draw(); cta.hidden = !visible().some((x) => !x[2]); }).observe(pane, { attributes: true, attributeFilter: ['hidden', 'data-off', 'data-perm-off', 'data-plan-lock'], subtree: true });
  draw(); cta.hidden = !visible().some((x) => !x[2]);
  return {
    has: (key) => known(key),
    show,
    matches: (words) => visible().filter(([key, label]) => label.toLowerCase().includes(words) || (moved.get(key) && titleOf(moved.get(key)).toLowerCase().includes(words))),
  };
}
if (!document.getElementById('su-style')) {
  const st = document.createElement('style'); st.id = 'su-style';
  st.textContent = '.su-cta{order:2;flex:0 0 auto;margin-left:auto;display:inline-flex;align-items:center;gap:8px;width:auto;padding:6px 4px;border:0;background:none;box-shadow:none;color:var(--gold2);cursor:pointer}'
    + '.su-cta:hover b,.su-cta:focus-visible b{text-decoration:underline;text-underline-offset:4px}.su-cta b{font:600 1.25rem "Cormorant Garamond",serif;color:var(--gold2)}.su-break{order:2;flex-basis:100%;height:0}'
    + '.su-ico{font-size:1.35rem;line-height:1}'
    + '.launch-head input{order:3;margin-left:auto}.su-found{margin:18px 0 8px;color:var(--mut)}'
    + '.su-lead{color:var(--mut);margin-top:-.3em}.su-wrap{display:grid;grid-template-columns:250px minmax(0,1fr);gap:22px;align-items:start}'
    + '.su-nav{position:sticky;top:150px;display:flex;flex-direction:column;gap:6px;padding:10px;border:1px solid var(--line);border-radius:18px;background:rgba(8,13,28,.55)}'
    + '.su-nav button{width:100%;text-align:left;padding:10px 14px;border-radius:12px;border:1px solid transparent;background:transparent;color:var(--mut);font-size:.95rem}'
    + '.su-nav button:hover{color:var(--ink);border-color:var(--line)}.su-nav button[aria-current]{background:linear-gradient(135deg,rgba(216,180,95,.22),rgba(216,180,95,.08));color:var(--gold2);border-color:var(--gold)}'
    + '.su-frame{display:block;width:100%;height:min(86vh,1100px);border:1px solid var(--line);border-radius:16px;background:transparent}'
    + '.su-pane>.mod{display:none;margin:0;padding:0;border:0;background:none;box-shadow:none;animation:none}.su-pane>.mod::before{display:none}.su-pane>.mod.su-on:not([hidden]){display:block}'
    + '@media(max-width:760px){.su-wrap{grid-template-columns:1fr}.su-nav{position:static;flex-direction:row;flex-wrap:wrap}.su-nav button{width:auto;flex:1 1 calc(50% - 6px)}}';
  document.head.append(st);
}

// Batch 7: a module outside the school's plan. The owner gets a button to the plan board; everyone else is told who can upgrade.
const PLAN_NAME = { light: 'AZIZ Light', starter: 'Starter', elite: 'Elite', growth: 'Growth' };
function lockNotice(section, dash, why) {
  document.getElementById('plan-lock-dialog')?.remove();
  if (why === 'perm') { // the owner switched this screen off for this person
    const wrap = document.createElement('div'); wrap.id = 'plan-lock-dialog'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', 'plan-lock-title');
    const box = document.createElement('div'); box.className = 'pl-box'; const big = document.createElement('div'); big.className = 'pl-ico'; big.textContent = '\u26d4';
    const h = document.createElement('h3'); h.id = 'plan-lock-title'; h.textContent = (section.querySelector('h1,h2,h3')?.textContent ?? '').trim();
    const p = document.createElement('p'); p.textContent = 'Your school owner has switched this off for you.'; const p2 = document.createElement('p'); p2.className = 'pl-mut'; p2.textContent = 'Ask the owner if you need it.';
    const row = document.createElement('div'); row.className = 'pl-row'; const x = document.createElement('button'); x.type = 'button'; x.textContent = 'Close'; const close = () => wrap.remove(); x.addEventListener('click', close); row.append(x);
    box.append(big, h, p, p2, row); wrap.append(box); wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); }); wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    document.body.append(wrap); x.focus(); return;
  }
  const tier = section.getAttribute('data-plan-lock'); const plan = PLAN_NAME[tier] || tier;
  const title = (section.querySelector('h1,h2,h3')?.textContent ?? '').trim();
  const wrap = document.createElement('div'); wrap.id = 'plan-lock-dialog'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', 'plan-lock-title');
  const box = document.createElement('div'); box.className = 'pl-box';
  const big = document.createElement('div'); big.className = 'pl-ico'; big.textContent = '🔒';
  const h = document.createElement('h3'); h.id = 'plan-lock-title'; h.textContent = title;
  const p = document.createElement('p'); p.textContent = 'This module opens with the ' + plan + ' plan' + (tier === 'growth' ? '' : ' and above') + '.';
  const p2 = document.createElement('p'); p2.className = 'pl-mut'; p2.textContent = dash === owner ? 'Upgrade your plan to unlock it. You pay only the difference for the rest of this billing period.' : 'Ask your school owner to upgrade the plan to unlock it.';
  const row = document.createElement('div'); row.className = 'pl-row';
  const close = () => { wrap.remove(); };
  if (dash === owner) { const go = document.createElement('button'); go.type = 'button'; go.className = 'pl-go'; go.textContent = 'See plans and upgrade'; go.addEventListener('click', () => { close(); document.dispatchEvent(new CustomEvent('aziz-open-plan')); }); row.append(go); }
  const x = document.createElement('button'); x.type = 'button'; x.textContent = 'Close'; x.addEventListener('click', close); row.append(x);
  box.append(big, h, p, p2, row); wrap.append(box); wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  document.body.append(wrap); (row.querySelector('button') || x).focus();
}
if (!document.getElementById('plan-lock-style')) {
  const st = document.createElement('style'); st.id = 'plan-lock-style';
  st.textContent = '.tile.locked{position:relative;opacity:.62;filter:saturate(.55);border-style:dashed}.tile.locked:hover{opacity:.9}'
    + '.tile .tl-lock{position:absolute;top:10px;right:10px;font-size:.72rem;font-weight:700;padding:3px 9px;border-radius:999px;background:rgba(201,162,39,.18);border:1px solid rgba(201,162,39,.55);color:#e8c766;letter-spacing:.02em}'
    + '#plan-lock-dialog{position:fixed;inset:0;z-index:10000;background:rgba(3,6,14,.72);display:flex;align-items:center;justify-content:center;padding:16px}'
    + '#plan-lock-dialog .pl-box{max-width:420px;width:100%;background:#0d1426;border:1px solid #c9a227;border-radius:18px;padding:24px;text-align:center;color:#e9e4d6;box-shadow:0 20px 60px rgba(0,0,0,.5)}'
    + '#plan-lock-dialog .pl-ico{font-size:2.4rem}#plan-lock-dialog h3{margin:8px 0}#plan-lock-dialog .pl-mut{opacity:.75;font-size:.9rem}'
    + '#plan-lock-dialog .pl-row{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:14px}#plan-lock-dialog .pl-row button{width:auto}'
    + '#plan-lock-dialog .pl-go{background:linear-gradient(135deg,#c9a227,#e8c766);color:#111;font-weight:700}';
  document.head.append(st);
}

const LABELS = new Map([[owner, 'Your school'], [teacher, 'Your classroom'], [portal, 'Your family portal'], [platform, 'Super Admin Panel']]);
for (const dash of dashes) prepare(dash, LABELS.get(dash));

// A shortcut for a platform administrator: the Platform panel sits below the school's own modules.
if (platform && owner) {
  const jump = document.createElement('button');
  jump.type = 'button';
  jump.textContent = 'Platform administration ↓';
  jump.hidden = true;
  (owner.querySelector('.launch-head') ?? owner).append(jump);
  const sync = () => { jump.hidden = platform.hidden; };
  new MutationObserver(sync).observe(platform, { attributes: true, attributeFilter: ['hidden'] });
  sync();
  jump.addEventListener('click', () => platform.scrollIntoView({ behavior: 'smooth' }));
}

function refreshShell() {
  const active = dashes.some((d) => !d.hidden);
  document.body.classList.toggle('signed-in', active || !$('#sign-out').hidden);
  if (active) window.__bootDone?.();
}
const shell = new MutationObserver(refreshShell);
for (const el of [...dashes, $('#sign-out'), platformSection].filter(Boolean)) shell.observe(el, { attributes: true, attributeFilter: ['hidden'] });
if (platformSection) new MutationObserver(() => { platform.hidden = platformSection.hidden; }).observe(platformSection, { attributes: true, attributeFilter: ['hidden'] });
if (platform) platform.hidden = platformSection.hidden;
refreshShell();

// Live clock beside the Sign out button: day, date and time with seconds, on every panel.
const clock = $('#clock');
if (clock) {
  // ACC016, ACC018: the clock follows the person's time zone and 12/24-hour choice (display only).
  const fmt = () => { const p = window.__azizPrefs || {}; const tz = p.timeZone || 'Asia/Kolkata'; const loc = p.region || 'en-IN'; let f;
    try { f = { long: new Intl.DateTimeFormat(loc, { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), short: new Intl.DateTimeFormat(loc, { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }),
      time: new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: p.clock !== '24' }) }; } catch { f = null; }
    return f || { long: new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), short: new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }), time: new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }) }; };
  let F = fmt(); document.addEventListener('aziz-prefs', () => { F = fmt(); });
  const longDate = { format: (d) => F.long.format(d) }; const shortDate = { format: (d) => F.short.format(d) }; const timeText = { format: (d) => F.time.format(d) };
  const parts = { long: $('.d-long', clock), short: $('.d-short', clock), time: $('.clock-time', clock) };
  const tick = () => {
    if (document.hidden || !document.body.classList.contains('signed-in')) return;
    const now = new Date();
    parts.long.textContent = longDate.format(now);
    parts.short.textContent = shortDate.format(now);
    parts.time.textContent = timeText.format(now).toUpperCase();
  };
  tick();
  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', tick);
}

// Shortcut buttons inside a module (data-find="module name"): go back to the launcher and search for that module.
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-find]');
  if (!button || !owner) return;
  owner.querySelector('.launcher-bar button')?.click();
  const box = owner.querySelector('.launcher input');
  if (box) { box.value = button.dataset.find; box.dispatchEvent(new Event('input', { bubbles: true })); box.focus(); }
});
