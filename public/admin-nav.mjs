// Super Admin: a short sidebar. The 68 page links stay in admin.html (hidden), and the sidebar shows one button per area.
// Each area opens its pages as tabs at the top of the screen, and the sidebar keeps the area lit while you move between its tabs.
// Areas with their own tabs (plans, tuition and coaching, teacher IDs) keep those tabs instead of getting a second bar.

export const GROUPS = [
  { id: 'dashboard', label: 'Dashboard', tabs: [['Dashboard', '#/dashboard'], ['Executive view', '#/executive'], ['Notifications', '#/notifications']] },
  { id: 'schools', label: 'Schools', aliases: ['school', 'tenant', 'compare', 'duplicates'], tabs: [['All schools', '#/schools'], ['Directory', '#/directory'], ['School owners', '#/owners'], ['Setup projects', '#/setup'], ['Domains and website', '#/domains'], ['Themes', '#/themes'], ['Storage', '#/storage'], ['Data explorer', '#/explorer'], ['Global explorer', '#/globalx']] },
  { id: 'tuition', label: 'Tuition teachers', own: true, aliases: ['institutions'], tabs: [['Tuition teachers', '#/institutions/tuition']] },
  { id: 'coaching', label: 'Coaching centres', own: true, aliases: ['institutions'], tabs: [['Coaching centres', '#/institutions/coaching']] },
  { id: 'teachers', label: 'Teachers and IDs', own: true, tabs: [['Teachers, IDs and release', '#/identity'], ['Timetable planner', '#/timetables']] },
  { id: 'plans', label: 'Plans and pricing', own: true, aliases: ['plans', 'planregistry', 'plantools', 'addons', 'trials', 'features', 'gst', 'pricingrev', 'billing', 'analytics', 'acccatalogue'], tabs: [['Plans and pricing', '#/planhub']] },
  { id: 'money', label: 'Money', tabs: [['Billing and invoices', '#/billing'], ['Revenue analytics', '#/analytics'], ['Statements and notes', '#/statements'], ['Business expenses', '#/expenses'], ['Recurring invoices', '#/reconcile/schedule'], ['Bank reconciliation', '#/reconcile/bank'], ['Refunds and cancellations', '#/refunds'], ['Payments and delivery checks', '#/commerce'], ['Account money', '#/accountmoney'], ['Cost per account', '#/costattr'], ['Sales CRM', '#/sales'], ['Price tools', '#/pricetools'], ['Trial, custom plans, approvals', '#/setuptools']] },
  { id: 'users', label: 'Users and growth', tabs: [['People accounts', '#/people'], ['User activity', '#/activity'], ['User behaviour', '#/behaviour'], ['Feature usage', '#/featureuse'], ['Product usage', '#/usage'], ['Growth', '#/growth'], ['Marketing and referrals', '#/marketing']] },
  { id: 'messages', label: 'Messages', tabs: [['Messaging', '#/messaging'], ['Templates and scheduling', '#/comms'], ['Reminders and delivery', '#/notifytools'], ['Automation and review', '#/automation']] },
  { id: 'legal', label: 'Legal and privacy', tabs: [['Legal & Compliance', '#/legal'], ['Privacy', '#/privacy'], ['Data governance', '#/governance']] },
  { id: 'security', label: 'Security', tabs: [['Security alerts', '#/alerts'], ['Security and access', '#/security'], ['Access control', '#/access'], ['Audit log', '#/audit'], ['Support access', '#/supportaccess'], ['Internal staff', '#/staff'], ['Incidents', '#/incidents']] },
  { id: 'support', label: 'Support tickets', tabs: [['Support tickets', '#/support']] },
  { id: 'system', label: 'System health', tabs: [['Infrastructure', '#/infra'], ['Site monitoring', '#/monitor'], ['Domain health', '#/domainhealth'], ['Backups', '#/backups'], ['Backup tools', '#/backuptools'], ['Storage tools', '#/storagetools'], ['Theme tools', '#/themetools'], ['Quality and releases', '#/quality'], ['Feature checks', '#/featurechecks']] },
  { id: 'reports', label: 'Reports and settings', tabs: [['Reports and exports', '#/reports'], ['Platform settings', '#/settings'], ['Exam Hub papers', '/admin-exam-import'], ['Account origins', '/admin-origins'], ['Previous year papers', '/admin-exam-pyq']] },
];

const path = (hash) => String(hash || '').replace(/^#\/?/, '').replace(/\/+$/, '');
const KEEP = 'azizAdminNavGroup';

// Which tab of a group this address belongs to: the longest tab address that matches. 2 = a tab, 1 = only an alias, 0 = none.
export function matchOf(group, hash) {
  const p = path(hash); const first = p.split('/')[0] || 'dashboard';
  let best = null;
  for (const t of group.tabs) { const k = path(t[1]); if ((p === k || p.startsWith(k + '/')) && (!best || k.length > path(best[1]).length)) best = t; }
  if (best) return { level: 2, tab: best };
  if (!group.tabs.some((t) => path(t[1]).split('/')[0] === first) && !(group.aliases || []).includes(first)) return { level: 0 };
  return { level: (group.aliases || []).includes(first) ? 1 : 2, tab: group.tabs.find((t) => path(t[1]).split('/')[0] === first) || null };
}

// The area to light: the one you were in, if this page belongs to it; otherwise the area whose own tab this page is.
export function groupFor(hash, current) {
  const cur = GROUPS.find((g) => g.id === current);
  const lv = cur ? matchOf(cur, hash).level : 0;
  if (lv === 2) return cur;
  const own = GROUPS.find((g) => matchOf(g, hash).tab && matchOf(g, hash).level === 2 && path(matchOf(g, hash).tab[1]) === path(hash).slice(0, path(matchOf(g, hash).tab[1]).length));
  if (own && (!lv || path(own.tabs[0][1]).includes('/'))) return own;
  if (lv) return cur;
  return GROUPS.find((g) => matchOf(g, hash).level === 2) || GROUPS.find((g) => matchOf(g, hash).level === 1) || GROUPS[0];
}

const STYLE = '.ag-bar{display:flex;gap:.35rem;flex-wrap:wrap;margin:0 0 1rem;padding:.5rem;border:1px solid var(--line);border-radius:10px}'
  + '.ag-bar a{padding:.4rem .75rem;border-radius:8px;text-decoration:none;color:inherit;font-size:.92rem}.ag-bar a:hover{background:#16264f}'
  + '.ag-bar a.on{background:#1b2c58;box-shadow:inset 0 -2px 0 var(--gold);font-weight:600}nav.side a.item.grp{font-weight:500}';

export function installAdminNav() {
  const nav = document.querySelector('nav.side'); const box = document.getElementById('view');
  if (!nav || !box || nav.dataset.agDone) return; nav.dataset.agDone = '1';
  let current = ''; try { current = sessionStorage.getItem(KEEP) || ''; } catch { /* private window */ }
  const remember = (id) => { current = id; try { sessionStorage.setItem(KEEP, id); } catch { /* ignore */ } };

  // Keep every old link (staff permissions still switch them on and off), but out of sight.
  const all = document.createElement('div'); all.id = 'allpages'; all.hidden = true;
  for (const el of [...nav.querySelectorAll(':scope > a.item[data-r], :scope > .sep')]) all.append(el);
  const brand = nav.querySelector('.brand');
  const style = document.createElement('style'); style.textContent = STYLE; document.head.append(style);
  const allowed = (hash) => { const a = [...all.querySelectorAll('a.item')].find((x) => x.getAttribute('href') === hash); return !a || !a.hidden; };
  const btns = GROUPS.map((g) => {
    const a = document.createElement('a'); a.className = 'item grp'; a.dataset.grp = g.id; a.textContent = g.label; a.href = g.tabs[0][1];
    a.addEventListener('click', () => remember(g.id)); return a;
  });
  (brand ? brand.after.bind(brand) : nav.prepend.bind(nav))(...btns);
  nav.append(all);

  const bar = (g) => {
    const n = document.createElement('nav'); n.className = 'ag-bar'; n.id = 'ag-bar'; n.setAttribute('aria-label', g.label + ' pages');
    const m = matchOf(g, location.hash);
    for (const [label, hash] of g.tabs) {
      if (!allowed(hash)) continue;
      const a = document.createElement('a'); a.href = hash; a.textContent = label; if (m.tab && m.tab[1] === hash) { a.className = 'on'; a.setAttribute('aria-current', 'page'); }
      a.addEventListener('click', () => remember(g.id)); n.append(a);
    }
    return n;
  };
  const put = () => {
    const g = groupFor(location.hash, current); if (g.id !== current) remember(g.id);
    document.body.dataset.navGroup = g.id;
    for (const b of btns) {
      const grp = GROUPS.find((x) => x.id === b.dataset.grp);
      b.hidden = !grp.tabs.some((t) => allowed(t[1]));
      b.classList.toggle('on', b.dataset.grp === g.id);
    }
    const old = document.getElementById('ag-bar');
    if (g.own || g.tabs.length < 2) { if (old) old.remove(); return; }
    if (box.querySelector(':scope > .spin')) return;
    const fresh = bar(g);
    if (old && old.parentNode === box && box.firstChild === old && old.innerHTML === fresh.innerHTML) return;
    if (old) old.remove();
    box.insertBefore(fresh, box.firstChild);
  };
  new MutationObserver(put).observe(box, { childList: true });
  new MutationObserver(put).observe(all, { attributes: true, subtree: true, attributeFilter: ['hidden'] });
  addEventListener('hashchange', () => setTimeout(put, 30));
  put();
}
