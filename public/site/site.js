// Marketing site behaviour: menu, reveal-on-scroll, 3D tilt cards, counters, pricing toggle, contact form and the WebGL scene.
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Menu. Below 1181px the links open as a full-height panel under the header: the page behind it cannot scroll,
// focus moves into the panel and stays there, and Escape, a link, or a wider window closes it.
const burger = document.querySelector('.burger');
const siteLinks = document.querySelector('.links');
const menuQuery = matchMedia('(max-width: 1180px)');
const focusables = () => $$('a[href],button:not([disabled])', siteLinks).filter((el) => el.getClientRects().length > 0);
function setMenu(open, { restoreFocus = false } = {}) {
  if (!siteLinks || !burger) return;
  open = open && menuQuery.matches;
  siteLinks.classList.toggle('open', open);
  document.body.classList.toggle('menu-open', open);
  burger.setAttribute('aria-expanded', String(open));
  burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  burger.textContent = open ? '✕' : '☰';
  if (menuQuery.matches) siteLinks.toggleAttribute('inert', !open); else siteLinks.removeAttribute('inert');
  if (open) focusables()[0]?.focus({ preventScroll: true });
  else if (restoreFocus) burger.focus({ preventScroll: true });
}
if (siteLinks && burger) {
  burger.setAttribute('aria-label', 'Open menu');
  setMenu(false);
  burger.addEventListener('click', () => setMenu(!siteLinks.classList.contains('open')));
  siteLinks.addEventListener('click', (event) => { if (event.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (event) => {
    if (!siteLinks.classList.contains('open')) return;
    if (event.key === 'Escape') { event.preventDefault(); setMenu(false, { restoreFocus: true }); return; }
    if (event.key !== 'Tab') return;
    const items = [burger, ...focusables()], first = items[0], last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  menuQuery.addEventListener('change', () => setMenu(false));
}

// Exam Hub Mark 01 (W001/W002): the More menu (Security, About, Contact). On wide screens it is a small dropdown that Escape, a click
// elsewhere or a link closes, giving focus back to the More button. Inside the phone menu panel the three links are simply listed.
const moreBtn = document.querySelector('.more-btn'); const moreList = document.getElementById('more-list');
function setMore(open, { restoreFocus = false } = {}) {
  if (!moreBtn || !moreList) return;
  moreList.hidden = !open; moreBtn.setAttribute('aria-expanded', String(open));
  if (open) moreList.querySelector('a')?.focus({ preventScroll: true }); else if (restoreFocus) moreBtn.focus({ preventScroll: true });
}
if (moreBtn && moreList) {
  moreBtn.addEventListener('click', () => setMore(moreList.hidden));
  moreList.addEventListener('click', (event) => { if (event.target.closest('a')) setMore(false); });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !moreList.hidden && !menuQuery.matches) { event.preventDefault(); setMore(false, { restoreFocus: true }); } });
  document.addEventListener('click', (event) => { if (!moreList.hidden && !event.target.closest('.more')) setMore(false); });
  moreList.addEventListener('focusout', (event) => { if (!menuQuery.matches && !event.relatedTarget?.closest?.('.more')) setMore(false); });
  menuQuery.addEventListener('change', () => setMore(false));
}

// A tall section can never be 12% on screen, so it stayed invisible: any part showing is enough. Sections already scrolled past
// (coming back with the Back button lands lower down the page) are shown straight away, so the page is never empty above the footer.
const io = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}, { threshold: 0, rootMargin: '0px 0px -6% 0px' });
const showPassed = () => { for (const el of $$('.reveal:not(.in)')) if (el.getBoundingClientRect().top < innerHeight) { el.classList.add('in'); io.unobserve(el); } };
$$('.reveal').forEach((el) => io.observe(el)); showPassed();
addEventListener('pageshow', showPassed); addEventListener('load', showPassed); setTimeout(showPassed, 600);

// Tilt: cards turn toward the pointer.
if (!reduced && matchMedia('(hover: hover)').matches) {
  for (const card of $$('.card')) {
    let frame = 0;
    card.addEventListener('pointermove', (e) => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const r = card.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        card.style.transform = `perspective(900px) rotateY(${x * 8}deg) rotateX(${-y * 8}deg) translateY(-3px)`;
      });
    });
    card.addEventListener('pointerleave', () => { card.style.transform = ''; });
  }
}

// Counters
const counter = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    const el = e.target, end = Number(el.dataset.count), t0 = performance.now();
    const tick = (t) => { const p = Math.min(1, (t - t0) / 1600); el.textContent = Math.round(end * (1 - Math.pow(1 - p, 3))).toLocaleString('en-IN') + (el.dataset.suffix ?? ''); if (p < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    counter.unobserve(el);
  }
}, { threshold: .5 });
$$('[data-count]').forEach((el) => counter.observe(el));

// Pricing toggle (monthly / yearly)
const toggle = document.querySelector('.toggle');
if (toggle) {
  toggle.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    $$('button', toggle).forEach((x) => x.classList.toggle('on', x === b));
    const yearly = b.dataset.mode === 'yearly';
    $$('[data-monthly]').forEach((el) => { el.textContent = yearly ? el.dataset.yearly : el.dataset.monthly; });
    $$('[data-per]').forEach((el) => { el.textContent = yearly ? '/ year' : '/ month'; });
  });
}

// Contact form (Legal & Compliance LC-004/005): sent to the server, which checks it, gives a support reference and emails a receipt.
// The reference is shown only after the server has saved the message. A retry with the same key returns the same reference.
const enquiry = document.querySelector('form#enquiry');
if (enquiry) {
  const status = document.querySelector('#contact-status'); const send = enquiry.querySelector('button[type=submit]');
  const started = Date.now(); const key = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9-]/g, '');
  const field = (n) => enquiry.elements.namedItem(n);
  const topic = new URLSearchParams(location.search).get('topic'); if (topic && field('category').querySelector('option[value="' + CSS.escape(topic) + '"]')) field('category').value = topic;
  const mark = (name, msg) => { const el = field(name); if (!el || !el.closest) return; const lab = el.closest('label'); lab.querySelector('.err')?.remove();
    if (msg) { el.setAttribute('aria-invalid', 'true'); const e = document.createElement('span'); e.className = 'err'; e.textContent = msg; lab.append(e); } else el.removeAttribute('aria-invalid'); };
  const readFile = (file) => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => bad(r.error); r.readAsDataURL(file); });
  enquiry.addEventListener('submit', async (e) => {
    e.preventDefault(); if (send.disabled) return;
    ['name', 'email', 'mobile', 'role', 'category', 'subject', 'message', 'attachment', 'privacyAck'].forEach((n) => mark(n, ''));
    const v = (n) => field(n).value; const file = field('attachment').files && field('attachment').files[0];
    if (file && file.size > 2 * 1024 * 1024) { mark('attachment', 'The file is larger than 2 MB.'); return; }
    send.disabled = true; status.textContent = 'Sending…';
    try {
      const body = { key, startedMs: started, website: v('website'), name: v('name'), email: v('email'), mobile: v('mobile'), institution: v('institution'),
        role: v('role'), category: v('category'), subject: v('subject'), message: v('message'), privacyAck: field('privacyAck').checked,
        attachment: file ? { name: file.name, type: file.type === 'image/jpg' ? 'image/jpeg' : file.type, data: await readFile(file) } : null };
      const res = await fetch('https://asia-south1-aziz-school-management-system.cloudfunctions.net/publicEnquiry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'omit' });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.ok && /^AZ-[0-9]{6}-[A-Z0-9]{5}$/.test(out.ref)) {
        const box = document.createElement('div'); box.className = 'okref'; box.setAttribute('role', 'status'); box.tabIndex = -1;
        const b = document.createElement('b'); b.textContent = out.ref;
        box.append('Thank you. Your message is saved. Your support reference is ', b, '. We have emailed it to you; please quote it if you write or call.');
        enquiry.replaceChildren(box); box.focus(); return;
      }
      Object.entries(out.fields || {}).forEach(([k, m]) => mark(k, String(m)));
      status.textContent = out.error || 'We could not send your message. Please email support@azizschoolmanagementsystem.com or call +91 9242298694.'; send.disabled = false;
    } catch { status.textContent = 'No connection. Your message was not sent. Please try again, or email support@azizschoolmanagementsystem.com or call +91 9242298694.'; send.disabled = false; }
  });
}

// The older contact page (until the new pages are published) has a form without id="enquiry": it keeps opening the email app.
document.querySelector('form.contact:not(#enquiry)')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const body = `Name: ${f.get('name')}\nSchool: ${f.get('school')}\nPhone: ${f.get('phone')}\nStudents: ${f.get('size')}\n\n${f.get('message')}`;
  location.href = 'mailto:support@azizschoolmanagementsystem.com?subject=' + encodeURIComponent('Demo request from ' + f.get('school')) + '&body=' + encodeURIComponent(body);
  document.querySelector('#contact-status').textContent = 'Opening your email app. If nothing opens, write to support@azizschoolmanagementsystem.com.';
});

// Roles: tabs on the features page.
const tabs = document.querySelector('.tabs');
if (tabs) {
  const panels = $$('.role-panel');
  const show = (id) => {
    $$('button', tabs).forEach((b) => { b.classList.toggle('on', b.dataset.role === id); b.setAttribute('aria-pressed', String(b.dataset.role === id)); });
    panels.forEach((p) => { p.hidden = p.id !== 'role-' + id; });
  };
  tabs.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { show(b.dataset.role); history.replaceState(null, '', '#role-' + b.dataset.role); } });
  const wanted = location.hash.startsWith('#role-') ? location.hash.slice(6) : tabs.querySelector('button').dataset.role;
  show($$('button', tabs).some((b) => b.dataset.role === wanted) ? wanted : tabs.querySelector('button').dataset.role);
}

// Pause looping animations that are off screen so scrolling stays smooth.
const pauser = new IntersectionObserver((entries) => {
  for (const e of entries) e.target.classList.toggle('paused', !e.isIntersecting);
}, { rootMargin: '80px' });
$$('.deck,.deckwrap,.orb').forEach((el) => pauser.observe(el));

// ---------- WebGL scene (kept light: no glass pass, capped pixel ratio, pauses when hidden) ----------
(async function scene() {
  const canvas = document.getElementById('bg3d');
  // Phones and touch tablets get no WebGL at all: the hero stays readable, battery is spared and nothing sits behind the text.
  const small = innerWidth < 820 || matchMedia('(pointer: coarse)').matches;
  if (canvas && small) { document.body.classList.add('no3d', 'mobile3d'); canvas.remove(); }
  if (!canvas || reduced || small) return;
  const weak = small || (navigator.hardwareConcurrency ?? 8) <= 4 || (navigator.deviceMemory ?? 8) <= 4;
  try {
    const THREE = await import('three');
    const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: !weak, alpha: true, powerPreference: 'default' });
    const ratio = weak ? 1 : Math.min(devicePixelRatio, 1.5);
    renderer.setPixelRatio(ratio);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
    pmrem.dispose();
    const camera = new THREE.PerspectiveCamera(42, 1, .1, 100);
    camera.position.set(0, 0, 9);
    scene.add(new THREE.AmbientLight(0x8fa4ff, .4));
    const warm = new THREE.PointLight(0xffd88a, 60, 30); warm.position.set(4, 3, 6); scene.add(warm);

    const hero = document.body.dataset.scene === 'hero';
    const group = new THREE.Group(); scene.add(group);
    const gold = new THREE.MeshStandardMaterial({ color: 0xd8b25a, metalness: 1, roughness: .22 });
    const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(1, .3, weak ? 90 : 140, weak ? 12 : 20, 2, 3), gold);
    group.add(knot);
    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(2.1, 1), new THREE.MeshBasicMaterial({ color: 0xc9a24a, wireframe: true, transparent: true, opacity: .22 }));
    group.add(shell);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.9, .018, 8, 120), new THREE.MeshBasicMaterial({ color: 0xecd592, transparent: true, opacity: .55 }));
    ring.rotation.x = 1.1; group.add(ring);
    let gems = [];
    if (!weak) {
      const gemMat = new THREE.MeshStandardMaterial({ color: 0x1d2f66, metalness: .6, roughness: .2 });
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(.45), gemMat); gem.position.set(-2.2, 1.4, 1);
      const gem2 = new THREE.Mesh(new THREE.OctahedronGeometry(.32), gemMat); gem2.position.set(2.4, -1.5, .5);
      group.add(gem, gem2); gems = [gem, gem2];
    }

    const N = weak ? 350 : 700, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const r = 6 + Math.random() * 14, a = Math.random() * 6.283; pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = (Math.random() - .5) * 18; pos[i * 3 + 2] = Math.sin(a) * r - 6; }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xecd592, size: .05, transparent: true, opacity: .75 }));
    scene.add(stars);

    let mx = 0, my = 0, sy = 0;
    if (!small) addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; }, { passive: true });
    addEventListener('scroll', () => { sy = scrollY / Math.max(1, document.body.scrollHeight - innerHeight); }, { passive: true });
    let timer = 0;
    function size() {
      const w = innerWidth, h = innerHeight, wide = w > 960;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      group.scale.setScalar(hero ? (wide ? 1 : w > 600 ? .8 : .62) : (wide ? .62 : .4));
      group.userData.baseX = wide ? (hero ? 3.1 : 4.6) : 0;
      group.userData.baseY = wide ? 0 : (hero ? 2.4 : 3.4);
    }
    addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(size, 150); }); size();

    // Draw at most 45 frames a second (30 on weak devices) and stop completely while the tab is hidden.
    const gap = 1000 / (weak ? 30 : 45);
    let last = 0;
    const clock = new THREE.Clock();
    renderer.setAnimationLoop((now) => {
      if (document.hidden || now - last < gap) return;
      last = now;
      const t = clock.getElapsedTime();
      knot.rotation.set(t * .22, t * .3, 0);
      shell.rotation.set(-t * .08, t * .1, 0);
      ring.rotation.z = t * .15;
      if (gems.length) { gems[0].rotation.set(t * .6, t * .4, 0); gems[1].rotation.set(-t * .5, t * .7, 0); gems[0].position.y = 1.4 + Math.sin(t * .9) * .25; }
      group.position.x += ((group.userData.baseX - mx * .8) - group.position.x) * .08;
      group.position.y += ((group.userData.baseY - my * .6 + sy * 2.4) - group.position.y) * .08;
      group.rotation.y += ((mx * .9 + sy * 3) - group.rotation.y) * .06;
      group.rotation.x += ((my * .5) - group.rotation.x) * .06;
      stars.rotation.y = t * .015 + sy * 1.2;
      camera.position.z = 9 - sy * 1.6;
      renderer.render(scene, camera);
    });
  } catch (error) {
    document.body.classList.add('no3d');
    console.warn('3D scene is not available on this device.', error);
  }
})();

// Legal & Compliance LC-002: the business name, proprietor, address, phone and email printed on the pages come from one published record.
// The text in the HTML is the fallback; when the Super Admin has published a version, the same fields are refreshed from it.
(async () => {
  const marks = $$('[data-biz],[data-biz-tel],[data-biz-mail],[data-biz-app]'); if (!marks.length) return;
  try {
    const res = await fetch('https://asia-south1-aziz-school-management-system.cloudfunctions.net/publicBusiness', { credentials: 'omit' });
    if (!res.ok) return; const b = await res.json(); if (!b || b.status !== 'published') return;
    const okText = (v) => typeof v === 'string' && v.length > 1 && v.length < 200;
    $$('[data-biz]').forEach((el) => { const v = b[el.dataset.biz]; if (okText(v)) el.textContent = v; });
    if (/^\+91[0-9]{10}$/.test(b.phone) && okText(b.phoneDisplay)) $$('[data-biz-tel]').forEach((a) => { a.href = 'tel:' + b.phone; a.textContent = b.phoneDisplay; });
    // LC-008: AZIZ One's release status comes from the same record; the store link shows only once it is available.
    const APP = { 'coming-soon': 'Coming soon', beta: 'Beta testing', available: 'Available on Google Play' };
    if (APP[b.appStatus]) $$('[data-biz-app]').forEach((el) => { el.textContent = APP[b.appStatus]; });
    $$('[data-biz-app-link]').forEach((a) => { const ok = b.appStatus === 'available' && /^https:\/\/play\.google\.com\/[^\s]{5,180}$/.test(b.appUrl || ''); a.hidden = !ok; if (ok) { a.href = b.appUrl; a.rel = 'noopener'; } });
    if (/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(b.supportEmail)) $$('[data-biz-mail]').forEach((a) => { a.href = 'mailto:' + b.supportEmail; a.textContent = b.supportEmail; });
  } catch { /* keep the printed details */ }
})();

// Legal & Compliance LC-017: once the owner publishes a version of a policy in Super Admin, that version replaces the fixed text on
// its page, with its number, date and fingerprint. With nothing published the page stays exactly as written. Plain text only.
async function renderPolicy(lang) {
  const box = document.querySelector('[data-policy]'); if (!box) return null; const type = box.dataset.policy; if (!/^(terms|privacy|refund|delivery)$/.test(type)) return null;
  const get = async (t) => { try { const r = await fetch('https://asia-south1-aziz-school-management-system.cloudfunctions.net/publicPolicy?type=' + t + (lang ? '&lang=' + lang : ''), { credentials: 'omit' }); return r.ok ? await r.json() : null; } catch { return null; } };
  const p = await get(type); if (!p || (!p.current && !p.upcoming)) return p;
  const now = Date.now(); let cur = p.current; const up = p.upcoming && p.upcoming.effectiveAtMs <= now ? null : p.upcoming; if (p.upcoming && p.upcoming.effectiveAtMs <= now) cur = p.upcoming;
  const wantNext = new URLSearchParams(location.search).get('version') === 'next' && up; const show = wantNext ? up : cur;
  const mk = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); for (const c of kids) if (c) e.append(c.nodeType ? c : document.createTextNode(String(c))); return e; };
  const day = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  const FOR = { institution: 'every owner', 'school-owner': 'school owners', 'coaching-owner': 'coaching centre owners', 'tuition-teacher': 'tuition teachers', staff: 'staff', parent: 'parents and guardians', student: 'students' };
  const bodyOf = (text) => { const out = []; for (const block of String(text || '').split(/\n\s*\n/)) { const lines = block.split('\n').map((l) => l.trim()).filter(Boolean); let list = null; let para = [];
    const flush = () => { if (para.length) { out.push(mk('p', {}, para.join(' '))); para = []; } };
    for (const l of lines) { if (/^- /.test(l)) { flush(); if (!list) { list = mk('ul', {}); out.push(list); } list.append(mk('li', {}, l.slice(2))); } else { list = null; para.push(l); } } flush(); } return out; };
  const doc = (v, prefix) => { const nodes = []; const toc = mk('ol', { class: 'toc' });
    v.sections.forEach((x, i) => { const id = prefix + x.id; toc.append(mk('li', {}, mk('a', { href: '#' + id }, x.title)));
      const who = x.audiences.includes('all') ? '' : 'For ' + x.audiences.map((a) => FOR[a] || a).join(', ') + '.';
      nodes.push(mk('h2', { id }, (i + 1) + '. ' + x.title)); if (who) nodes.push(mk('p', { class: 'note' }, who)); nodes.push(...bodyOf(x.body)); });
    return { toc, nodes }; };
  if (!show) { if (up) box.insertBefore(mk('p', { class: 'note' }, 'A new version takes effect on ' + day(up.effectiveAtMs) + '. ', mk('a', { href: '?version=next' }, 'Read it now')), box.querySelector('h1').nextSibling); return p; }
  const keep = [box.querySelector('.eyebrow'), box.querySelector('h1')].filter(Boolean); const d = doc(show, '');
  const head = mk('p', { class: 'note' }, (wantNext ? 'Next version ' + show.version + ', in force from ' : 'Version ' + show.version + ', in force from ') + day(show.effectiveAtMs) + '. Fingerprint ' + show.contentHash.slice(0, 12) + '.');
  const extra = [];
  if (up && !wantNext) extra.push(mk('p', { class: 'note' }, 'Version ' + up.version + ' takes effect on ' + day(up.effectiveAtMs) + '. ', mk('a', { href: '?version=next' }, 'Read it now')));
  if (wantNext) extra.push(mk('p', { class: 'note' }, mk('a', { href: location.pathname }, 'Back to the version in force')));
  const dpsNodes = [];
  if (type === 'terms') { const s = await get('dps'); const dv = s && s.current; if (dv) { const x = doc(dv, 'dps-'); dpsNodes.push(mk('h2', { id: 'dps' }, 'Institution data-processing schedule'), mk('p', { class: 'note' }, 'Version ' + dv.version + ', in force from ' + day(dv.effectiveAtMs) + '. Fingerprint ' + dv.contentHash.slice(0, 12) + '. For schools, coaching centres and tuition teachers.'), ...x.nodes.map((n) => { if (n.tagName === 'H2') { const h3 = mk('h3', { id: n.id }, n.textContent); return h3; } return n; })); } }
  box.replaceChildren(...keep, head, ...extra, mk('nav', { 'aria-label': 'Contents' }, mk('h2', {}, 'Contents'), d.toc), ...d.nodes, ...dpsNodes);
  if (location.hash) { const t = document.getElementById(decodeURIComponent(location.hash.slice(1))); if (t) t.scrollIntoView(); }
  return p;
}

// Legal & Compliance LC-039 and LC-040 (Batch 116): every policy page gets a contents list, a search inside the policy, print or save as PDF,
// the language versions that were checked and published, related policies, a support box and a back-to-top button. Plain text only.
(async () => {
  $$('[data-year]').forEach((el) => { el.textContent = String(new Date().getFullYear()); });
  const box = document.querySelector('[data-policy]'); if (!box) return;
  const lang = new URLSearchParams(location.search).get('lang'); const p = await renderPolicy(/^(bn|hi)$/.test(lang || '') ? lang : '').catch(() => null);
  const mk = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); } for (const c of kids) if (c) e.append(c.nodeType ? c : document.createTextNode(String(c))); return e; };
  if (p && p.fallback) box.insertBefore(mk('p', { class: 'note', lang: 'en' }, 'This policy is not yet available in the language you chose. The English version below is the one in force.'), box.querySelector('h1').nextSibling);
  const heads = [...box.querySelectorAll('h2')].filter((h) => !h.closest('nav'));
  heads.forEach((h, i) => { if (!h.id) h.id = 'section-' + (i + 1); });
  if (!box.querySelector('nav[aria-label="Contents"]') && heads.length > 3) { const ol = mk('ol'); heads.forEach((h) => ol.append(mk('li', {}, mk('a', { href: '#' + h.id }, h.textContent)))); heads[0].before(mk('nav', { class: 'pol-toc', 'aria-label': 'Contents' }, mk('b', {}, 'Contents'), ol)); }
  // Search: highlights the words in the text (never changes the text itself), shows how many, and jumps to the next.
  const q = mk('input', { type: 'search', placeholder: 'Search this policy', 'aria-label': 'Search this policy' }); const found = mk('span', { role: 'status', class: 'note' }); let hits = []; let at = -1;
  const clear = () => { box.querySelectorAll('mark.pol-hit').forEach((m) => m.replaceWith(document.createTextNode(m.textContent))); box.normalize(); hits = []; at = -1; };
  const run = () => { clear(); const w = q.value.trim(); if (w.length < 2) { found.textContent = ''; return; } const low = w.toLowerCase();
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement.closest('.pol-tools,nav.pol-toc,script,style') || !n.nodeValue.toLowerCase().includes(low) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    const nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
    for (const n of nodes) { let s = n.nodeValue; const frag = document.createDocumentFragment(); let k;
      while ((k = s.toLowerCase().indexOf(low)) >= 0) { frag.append(document.createTextNode(s.slice(0, k))); const m = mk('mark', { class: 'pol-hit' }, s.slice(k, k + w.length)); hits.push(m); frag.append(m); s = s.slice(k + w.length); }
      frag.append(document.createTextNode(s)); n.replaceWith(frag); }
    found.textContent = hits.length ? hits.length + ' found' : 'Not found'; if (hits.length) { at = 0; hits[0].scrollIntoView({ block: 'center' }); } };
  let tm = 0; q.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(run, 300); });
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && hits.length) { e.preventDefault(); at = (at + 1) % hits.length; hits[at].scrollIntoView({ block: 'center' }); } });
  const tools = mk('div', { class: 'pol-tools' }, q, found, mk('button', { type: 'button', onclick: () => window.print() }, 'Print or save as PDF'));
  const NAMES = { en: 'English', bn: 'বাংলা', hi: 'हिन्दी' };
  if (p && Array.isArray(p.available) && p.available.length > 1) for (const l of p.available) if (l !== (p.locale || 'en')) tools.append(mk('a', { class: 'pt', href: location.pathname + (l === 'en' ? '' : '?lang=' + l), hreflang: l, lang: l }, NAMES[l] || l));
  (box.querySelector('nav.pol-toc') || heads[0] || box.lastChild).before(tools);
  const type = box.dataset.policy; const REL = [['/privacy', 'Privacy policy', 'privacy'], ['/terms', 'Terms & conditions', 'terms'], ['/refund-policy', 'Refund & cancellation', 'refund'], ['/delivery-policy', 'Service delivery policy', 'delivery']];
  const rel = mk('div', { class: 'pol-related' }, mk('b', {}, 'Related policies: '), ...REL.filter((r) => r[2] !== type).map((r) => mk('a', { href: r[0] }, r[1])));
  const help = mk('p', { class: 'note' }, 'Questions about this policy? ', mk('a', { href: '/contact?topic=existing-customer' }, 'Contact support'), ' · complaints are acknowledged within 48 hours.');
  box.append(rel, help);
  const top = mk('button', { type: 'button', class: 'pol-top', 'aria-label': 'Back to top', onclick: () => { window.scrollTo({ top: 0 }); (box.querySelector('h1') || box).focus?.(); } }, '↑ Top'); document.body.append(top);
  addEventListener('scroll', () => { top.classList.toggle('show', scrollY > 900); }, { passive: true });
})();
