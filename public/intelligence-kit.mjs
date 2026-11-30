// AZIZ Intelligence design kit: colours, icons, small charts, pop-up menus, dialogs and the style sheet shared by every analytics page.
export const COLORS = { bg: '#080D17', side: '#0D1424', card: '#131C2C', raised: '#182335', line: '#263448', gold: '#D8B45F', gold2: '#EACB80', text: '#F5F7FA', mut: '#94A3B8', pos: '#35C98D', warn: '#F2AD55', neg: '#EF6464', info: '#60A5FA', violet: '#A78BFA' };

// Simple line icons (24 x 24, stroke only).
const P = {
  overview: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 17l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
  wallet: '<path d="M3 7a2 2 0 012-2h13a1 1 0 011 1v2"/><path d="M3 7v11a2 2 0 002 2h14a1 1 0 001-1v-9a1 1 0 00-1-1H5a2 2 0 01-2-2z"/><circle cx="16.5" cy="14" r="1.2"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  pie: '<path d="M12 3v9h9"/><path d="M20.5 15A9 9 0 1112 3"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5a3 3 0 010 6M18 14c2 .6 3.5 2.6 3.5 5"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  teacher: '<path d="M3 8l9-4 9 4-9 4z"/><path d="M7 10.5V15c0 1.5 2.2 3 5 3s5-1.5 5-3v-4.5"/><path d="M21 8v6"/>',
  check: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
  book: '<path d="M5 4h10a3 3 0 013 3v13H8a3 3 0 01-3-3z"/><path d="M5 17a3 3 0 013-3h10"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  download: '<path d="M12 4v11"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/>',
  refresh: '<path d="M20 11A8 8 0 006 6.3L4 8"/><path d="M4 3v5h5"/><path d="M4 13a8 8 0 0014 4.7L20 16"/><path d="M20 21v-5h-5"/>',
  more: '<circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/>',
  left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', down: '<path d="M6 9l6 6 6-6"/>', up: '<path d="M6 15l6-6 6 6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/>',
  bell: '<path d="M6 17V11a6 6 0 0112 0v6l1.5 2h-15z"/><path d="M10 21h4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="M4 18l5-5 4 4 3-3 4 4"/>', csv: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 13h6M9 17h6"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.3"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', filter: '<path d="M4 5h16l-6 8v6l-4-2v-4z"/>', calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  pdf: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 14h2a1.5 1.5 0 000-3H9v6"/>', xls: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9.5 12l5 6M14.5 12l-5 6"/>',
};
export const icon = (name, size = 18) => '<svg class="iq-i" viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (P[name] || P.overview) + '</svg>';
export const hasIcon = (name) => Object.prototype.hasOwnProperty.call(P, name);
// A small line for a trend, drawn only from real earlier values.
export function sparkline(values, color = COLORS.gold, w = 96, h = 30) {
  const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x)); if (v.length < 2) return '';
  const lo = Math.min(...v); const hi = Math.max(...v); const span = hi - lo || 1; const pts = v.map((x, i) => [(i / (v.length - 1)) * (w - 4) + 2, h - 3 - ((x - lo) / span) * (h - 8)]); const line = pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
  const id = 'sg' + Math.random().toString(36).slice(2, 8);
  return '<svg class="iq-spark" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="' + color + '" stop-opacity=".28"/><stop offset="1" stop-color="' + color + '" stop-opacity="0"/></linearGradient></defs><polygon points="2,' + h + ' ' + line + ' ' + (w - 2) + ',' + h + '" fill="url(#' + id + ')"/><polyline points="' + line + '" fill="none" stroke="' + color + '" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><circle cx="' + pts[pts.length - 1][0].toFixed(1) + '" cy="' + pts[pts.length - 1][1].toFixed(1) + '" r="2.2" fill="' + color + '"/></svg>';
}
export const svgNode = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };

// A pop-up menu under a button. Closes on a click elsewhere or the Escape key.
export function popMenu(anchor, items) {
  document.querySelectorAll('.iq-menu').forEach((m) => m.remove()); const m = document.createElement('div'); m.className = 'iq-menu'; m.setAttribute('role', 'menu');
  for (const it of items) { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.innerHTML = icon(it.icon || 'info', 16) + '<span></span>'; b.lastChild.textContent = it.label; b.onclick = () => { m.remove(); it.onClick(); }; m.append(b); }
  const r = anchor.getBoundingClientRect(); document.body.append(m); const mw = m.offsetWidth; m.style.top = Math.min(window.innerHeight - m.offsetHeight - 8, r.bottom + 6) + 'px'; m.style.left = Math.max(8, Math.min(window.innerWidth - mw - 8, r.right - mw)) + 'px';
  const off = (e) => { if (!m.contains(e.target) && e.target !== anchor) close(); }; const key = (e) => { if (e.key === 'Escape') { close(); anchor.focus(); } }; const close = () => { m.remove(); document.removeEventListener('mousedown', off, true); document.removeEventListener('keydown', key, true); };
  setTimeout(() => { document.addEventListener('mousedown', off, true); document.addEventListener('keydown', key, true); }, 0); const first = m.querySelector('button'); if (first) first.focus(); return close;
}
// A centred dialog. Returns { box, body, close }. Focus is kept inside it and Escape closes it.
export function openDialog({ title, wide, onClose }) {
  const back = document.createElement('div'); back.className = 'iq-modal-back'; const box = document.createElement('div'); box.className = 'iq-modal' + (wide ? ' wide' : ''); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', title);
  const head = document.createElement('div'); head.className = 'iq-modal-h'; const h = document.createElement('h3'); h.textContent = title; const x = document.createElement('button'); x.type = 'button'; x.className = 'iq-ib'; x.setAttribute('aria-label', 'Close'); x.innerHTML = icon('x'); head.append(h, x);
  const body = document.createElement('div'); body.className = 'iq-modal-b'; box.append(head, body); back.append(box); document.body.append(back); document.body.classList.add('iq-noscroll');
  const prev = document.activeElement; const close = () => { back.remove(); document.body.classList.remove('iq-noscroll'); document.removeEventListener('keydown', key, true); if (prev && prev.focus) prev.focus(); if (onClose) onClose(); };
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } else if (e.key === 'Tab') { const f = [...box.querySelectorAll('button,select,input,[tabindex]')].filter((n) => !n.disabled && n.offsetParent !== null); if (!f.length) return; const a = f[0]; const z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } };
  document.addEventListener('keydown', key, true); x.onclick = close; back.addEventListener('mousedown', (e) => { if (e.target === back) close(); }); setTimeout(() => (box.querySelector('button.iq-pick,select,input') || x).focus(), 0);
  return { box, body, close };
}
export function toast(text, tone) {
  const t = document.createElement('div'); t.className = 'iq-toast ' + (tone || ''); t.setAttribute('role', 'status'); t.textContent = text; document.body.append(t); setTimeout(() => t.classList.add('show'), 10); setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 3200);
}

export const KIT_CSS = `
.iq{--iq-bg:#080D17;--iq-side:#0D1424;--iq-card:#131C2C;--iq-raised:#182335;--iq-line:#263448;--iq-gold:#D8B45F;--iq-gold2:#EACB80;--iq-ink:#F5F7FA;--iq-mut:#94A3B8;--iq-pos:#35C98D;--iq-warn:#F2AD55;--iq-neg:#EF6464;--iq-info:#60A5FA;--iq-violet:#A78BFA;
 font-family:Inter,Manrope,'Segoe UI',system-ui,sans-serif;color:var(--iq-ink);font-size:14px;line-height:1.45;width:100%;max-width:none}
.iq *{box-sizing:border-box}.iq-i{flex:none;display:inline-block;vertical-align:middle}
.iq button{cursor:pointer;font:inherit;color:var(--iq-ink);background:var(--iq-raised);border:1px solid var(--iq-line);border-radius:9px;padding:.45rem .8rem;display:inline-flex;align-items:center;gap:.4rem;transition:border-color .15s,background .15s}
.iq button:hover{border-color:var(--iq-gold)}.iq button:disabled{opacity:.55;cursor:default}.iq button.gold{background:linear-gradient(135deg,#D8B45F,#EACB80);color:#1a1405;border-color:transparent;font-weight:600}.iq button.gold:hover{filter:brightness(1.05)}
.iq button:focus-visible,.iq select:focus-visible,.iq input:focus-visible,.iq summary:focus-visible,.iq-modal button:focus-visible,.iq-modal select:focus-visible,.iq-modal input:focus-visible,.iq-menu button:focus-visible{outline:2px solid #EACB80;outline-offset:2px}
.iq .iq-ib,.iq-modal .iq-ib{padding:.4rem;width:34px;height:34px;justify-content:center}
.iq select,.iq input,.iq-modal select,.iq-modal input{font:inherit;color:var(--iq-ink);background:var(--iq-side);border:1px solid var(--iq-line);border-radius:9px;padding:.45rem .6rem;min-width:0}
/* header and grouped navigation */
.iq-head{display:flex;flex-wrap:wrap;gap:.75rem 1.5rem;align-items:flex-end;justify-content:space-between;margin:.2rem 0 1rem}
.iq-title small{display:block;color:var(--iq-gold);font-size:.74rem;letter-spacing:.14em;text-transform:uppercase;font-weight:600}.iq-title h2{margin:.1rem 0 .1rem;font-family:Inter,Manrope,sans-serif;font-weight:650;font-size:30px;line-height:1.15;letter-spacing:-.01em}.iq-title p{margin:0;color:var(--iq-mut);font-size:14px}
.iq-nav{display:flex;flex-wrap:wrap;gap:.6rem 1.4rem;padding:.7rem .9rem;margin:0 0 1rem;background:var(--iq-side);border:1px solid var(--iq-line);border-radius:14px}
.iq-ng{display:grid;gap:.3rem}.iq-ng>span{font-size:.68rem;letter-spacing:.12em;text-transform:uppercase;color:var(--iq-mut);font-weight:600;padding-left:.15rem}.iq-ngt{display:flex;flex-wrap:wrap;gap:.3rem}
.iq .iq-tab{background:transparent;border-color:transparent;color:var(--iq-mut);padding:.42rem .7rem;border-radius:9px;font-weight:500}.iq .iq-tab:hover{color:var(--iq-ink);background:var(--iq-raised);border-color:transparent}.iq .iq-tab[aria-current=page]{color:var(--iq-gold2);background:rgba(216,180,95,.12);border-color:rgba(216,180,95,.45)}
/* toolbar */
.iq-bar{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;padding:.6rem .75rem;margin:0 0 1.1rem;background:var(--iq-card);border:1px solid var(--iq-line);border-radius:14px}
.iq-seg{display:inline-flex;align-items:center;gap:.25rem}.iq-bar select{height:36px}.iq-bar input[type=month],.iq-bar input[type=date]{height:36px}.iq-bar .sp{flex:1}.iq-plabel{color:var(--iq-gold2);font-weight:600;padding:0 .5rem;white-space:nowrap}
.iq-switch{display:inline-flex;align-items:center;gap:.5rem;color:var(--iq-mut);font-size:.84rem;cursor:pointer;user-select:none}.iq-switch input{position:absolute;opacity:0;width:0;height:0}.iq-switch i{width:34px;height:20px;border-radius:99px;background:var(--iq-line);position:relative;transition:background .15s}.iq-switch i:after{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .15s}.iq-switch input:checked+i{background:var(--iq-gold)}.iq-switch input:checked+i:after{transform:translateX(14px)}.iq-switch input:focus-visible+i{outline:2px solid #EACB80;outline-offset:2px}
/* KPI cards */
.iq-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(236px,1fr));gap:16px;margin:0 0 20px}
.iq-kpi{position:relative;display:grid;grid-template-columns:1fr auto;gap:.15rem .6rem;align-items:start;text-align:left;width:100%;min-height:128px;padding:16px 18px;background:var(--iq-card);border:1px solid var(--iq-line);border-radius:14px;box-shadow:0 1px 0 rgba(255,255,255,.03) inset,0 6px 18px rgba(0,0,0,.18)}
.iq-kpi.iq-click{cursor:pointer}.iq-kpi.iq-click:hover{border-color:var(--iq-gold)}
.iq-kpi .ik{grid-column:1/2;display:flex;align-items:center;gap:.5rem;color:var(--iq-mut);font-size:13px;font-weight:500}.iq-kpi .ik .ic{display:grid;place-items:center;width:28px;height:28px;border-radius:8px;background:rgba(216,180,95,.12);color:var(--iq-gold2)}
.iq-kpi b{grid-column:1/-1;font-size:30px;line-height:1.1;font-weight:650;letter-spacing:-.01em;margin-top:.35rem;overflow-wrap:anywhere}.iq-kpi .sp2{grid-column:2/3;grid-row:1/2;justify-self:end}
.iq-kpi .ie{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:.2rem .6rem;align-items:center;font-size:12.5px;color:var(--iq-mut);margin-top:.15rem}
.iq-chg{display:inline-flex;align-items:center;gap:.2rem;font-weight:600;padding:.05rem .4rem;border-radius:99px;font-size:12px}.iq-chg.up{color:var(--iq-pos);background:rgba(53,201,141,.12)}.iq-chg.down{color:var(--iq-neg);background:rgba(239,100,100,.12)}.iq-chg.flat{color:var(--iq-mut);background:rgba(148,163,184,.12)}
.iq-kpi.pos b{color:var(--iq-pos)}.iq-kpi.neg b{color:var(--iq-neg)}.iq-kpi.warn b{color:var(--iq-warn)}
.iq-kpi .nodata{font-size:12px;color:#6b7a90}
/* sections and chart cards */
.iq-sec{display:flex;align-items:center;gap:.6rem;margin:28px 0 12px;font-size:20px;font-weight:650;color:var(--iq-ink);letter-spacing:-.005em}.iq-sec:before{content:'';width:4px;height:20px;border-radius:2px;background:var(--iq-gold)}
.iq-secnote{margin:-6px 0 12px;color:var(--iq-mut);font-size:13.5px}
.iq-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,520px),1fr));gap:20px;margin:0 0 20px}.iq-grid.three{grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))}.iq-grid.wide2{grid-template-columns:minmax(0,2fr) minmax(0,1fr)}
.iq-card{display:flex;flex-direction:column;min-width:0;padding:18px 20px;background:var(--iq-card);border:1px solid var(--iq-line);border-radius:14px;box-shadow:0 6px 18px rgba(0,0,0,.18)}
.iq-card:fullscreen{padding:24px;overflow:auto;background:var(--iq-bg)}.iq-card>.ch{display:flex;align-items:flex-start;gap:.6rem;justify-content:space-between}.iq-card h3{margin:0;font-size:16px;font-weight:650}.iq-card p.note{margin:.2rem 0 0;color:var(--iq-mut);font-size:13px}
.iq-card .big{display:flex;align-items:baseline;gap:.5rem;margin:.55rem 0 .2rem;font-size:26px;font-weight:650}.iq-card .big small{font-size:12.5px;color:var(--iq-mut);font-weight:500}
.iq-card .cv{flex:1;min-width:0;margin-top:.5rem}.iq-card svg{width:100%;height:auto;display:block;border-radius:10px}.iq-card .iq-table{margin-top:.4rem}
.iq-table{overflow:auto;max-height:420px;border:1px solid var(--iq-line);border-radius:10px}.iq-table table{border-collapse:collapse;width:100%;font-size:13px}.iq-table th,.iq-table td{padding:.55rem .75rem;border-bottom:1px solid var(--iq-line);text-align:left;white-space:nowrap}.iq-table tr:last-child td{border-bottom:0}.iq-table th{color:var(--iq-mut);font-weight:600;font-size:12px;position:sticky;top:0;background:var(--iq-raised)}.iq-table td.n,.iq-table th.n{text-align:right}.iq-table tbody tr:hover td{background:rgba(255,255,255,.02)}
.iq-menu{position:fixed;z-index:3000;min-width:210px;padding:.35rem;background:#182335;border:1px solid #263448;border-radius:12px;box-shadow:0 14px 40px rgba(0,0,0,.5);font-family:Inter,Manrope,sans-serif}.iq-menu button{display:flex;align-items:center;gap:.6rem;width:100%;text-align:left;background:transparent;border:0;color:#F5F7FA;padding:.55rem .7rem;border-radius:8px;font:inherit;cursor:pointer}.iq-menu button:hover,.iq-menu button:focus-visible{background:rgba(216,180,95,.12);outline:0}
/* notices */
.iq-err{background:#2a1418;border:1px solid #5b2229;border-radius:12px;padding:.8rem 1rem;margin:.5rem 0}.iq-warn{background:#2a2112;border:1px solid #5b4722;border-radius:12px;padding:.65rem .9rem;margin:.5rem 0 1rem;font-size:13.5px}.iq-note{color:var(--iq-mut);font-size:13px;margin:.3rem 0 .8rem}
.iq-skel{height:128px;border-radius:14px;background:linear-gradient(90deg,#131C2C,#1b2740,#131C2C);background-size:200% 100%;animation:iqs 1.2s infinite}@keyframes iqs{to{background-position:-200% 0}}
.iq-drill{background:var(--iq-raised);border:1px solid var(--iq-gold);border-radius:14px;padding:16px 18px;margin-bottom:20px}.iq-drill h3{margin:0 0 .5rem;font-size:16px;color:var(--iq-gold2)}
.iq-pill{display:inline-flex;align-items:center;gap:.25rem;font-size:12px;font-weight:600;border:1px solid currentColor;border-radius:99px;padding:.05rem .55rem}
.iq-foot{margin:28px 0 8px;padding:14px 16px;border:1px dashed var(--iq-line);border-radius:12px;color:var(--iq-mut);font-size:13px}.iq-foot b{color:var(--iq-ink)}
/* modal, toast */
.iq-modal-back{position:fixed;inset:0;z-index:2000;background:rgba(3,6,12,.72);display:grid;place-items:center;padding:16px;overflow:auto;font-family:Inter,Manrope,sans-serif}
.iq-modal{width:min(560px,100%);max-height:calc(100vh - 32px);display:flex;flex-direction:column;background:#131C2C;color:#F5F7FA;border:1px solid #263448;border-radius:16px;box-shadow:0 24px 70px rgba(0,0,0,.6)}.iq-modal.wide{width:min(980px,100%)}
.iq-modal-h{display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid #263448}.iq-modal-h h3{margin:0;font-size:18px;font-weight:650}.iq-modal-b{padding:18px 20px;overflow:auto}
.iq-modal button{cursor:pointer;font:inherit;color:#F5F7FA;background:#182335;border:1px solid #263448;border-radius:9px;padding:.5rem .9rem;display:inline-flex;align-items:center;gap:.4rem}.iq-modal button:hover{border-color:#D8B45F}.iq-modal button.gold{background:linear-gradient(135deg,#D8B45F,#EACB80);color:#1a1405;border-color:transparent;font-weight:600}.iq-modal button:disabled{opacity:.55}
.iq-modal select,.iq-modal input{font:inherit;color:#F5F7FA;background:#0D1424;border:1px solid #263448;border-radius:9px;padding:.5rem .6rem;min-width:0}.iq-modal label{display:grid;gap:.25rem;font-size:12.5px;color:#94A3B8}
.iq-noscroll{overflow:hidden}.iq-toast{position:fixed;left:50%;bottom:24px;transform:translate(-50%,20px);opacity:0;z-index:4000;background:#182335;color:#F5F7FA;border:1px solid #263448;border-radius:12px;padding:.7rem 1.1rem;font:14px Inter,sans-serif;box-shadow:0 14px 40px rgba(0,0,0,.5);transition:all .25s}.iq-toast.show{opacity:1;transform:translate(-50%,0)}.iq-toast.ok{border-color:#35C98D}.iq-toast.bad{border-color:#EF6464}
.iq-seggrp{display:inline-flex;border:1px solid #263448;border-radius:10px;overflow:hidden}.iq-seggrp button{border:0!important;border-radius:0!important;background:#0D1424!important}.iq-seggrp button[aria-pressed=true]{background:rgba(216,180,95,.16)!important;color:#EACB80!important}
@media (max-width:1100px){.iq-grid.wide2{grid-template-columns:minmax(0,1fr)}}
@media (max-width:900px){.iq-title h2{font-size:26px}.iq-kpis{grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}.iq-kpi b{font-size:26px}.iq-sec{font-size:18px}}
@media (max-width:640px){.iq-nav{flex-wrap:nowrap;overflow-x:auto;gap:1rem}.iq-ng{flex:none}.iq-ngt{flex-wrap:nowrap}.iq-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.iq-kpi{padding:12px 13px;min-height:116px}.iq-kpi b{font-size:22px}.iq-kpi .ik{font-size:12px}.iq-kpi .sp2{display:none}.iq-grid,.iq-grid.three{grid-template-columns:minmax(0,1fr);gap:14px}.iq-bar{padding:.5rem}.iq-bar select,.iq-bar input{flex:1 1 40%}.iq-card{padding:14px}.iq-modal-b{padding:14px}}

.iq button.iq-kpi{display:grid;padding:16px 18px;border-radius:14px;text-align:left;align-items:start;gap:.15rem .6rem;color:var(--iq-ink)}.iq button.iq-kpi:hover{border-color:var(--iq-gold)}
.iq-tools{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin-top:.7rem}
.iq-ac-filters{display:flex;flex-wrap:wrap;gap:.6rem;align-items:center;margin-bottom:.8rem}.iq-ac-filters input[type=search]{min-width:240px;flex:1;max-width:380px}
.iq .iq-chipb{border:0;border-radius:0;background:transparent}.iq .iq-chipb[aria-pressed=true]{background:rgba(216,180,95,.16);color:var(--iq-gold2)}
.iq-grp{border:1px solid var(--iq-line);border-radius:12px;margin:0 0 12px;background:var(--iq-side)}.iq-grp>summary{display:flex;align-items:center;gap:.6rem;padding:.7rem .9rem;cursor:pointer;font-size:15px;list-style:none}.iq-grp>summary::-webkit-details-marker{display:none}.iq-grp>summary:before{content:'▸';color:var(--iq-gold);transition:transform .15s}.iq-grp[open]>summary:before{transform:rotate(90deg)}
.iq-alert{margin:0 .7rem .7rem;padding:.8rem .95rem;background:var(--iq-card);border:1px solid var(--iq-line);border-left:4px solid var(--iq-info);border-radius:10px}.iq-alert p{margin:.3rem 0;font-size:13.5px}.iq-alert-h{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}.iq-alert-h small{color:var(--iq-mut);margin-left:auto}.iq-rec{color:var(--iq-ink)}.iq-alert-items{margin:.4rem 0;padding:.5rem .8rem;background:var(--iq-raised);border-radius:8px}.iq-alert-items ul{margin:0;padding-left:1.1rem;font-size:13px}.iq-alert-items li{margin:.15rem 0}
.iq .iq-ac-t{background:transparent;border-color:transparent;color:var(--iq-mut);padding:.35rem .5rem}
.iq-ftable table{min-width:1100px}.iq-ftable td.wrap{white-space:normal;min-width:200px}.iq-ftable tr.iq-sub td{background:var(--iq-raised)}.iq-ftable tr.iq-sub .iq-table{margin:.2rem 0;max-height:none}
.iq .iq-th{background:transparent;border:0;padding:0;color:inherit;font:inherit;font-weight:600;cursor:pointer}.iq .iq-th:hover{color:var(--iq-gold2)}
.iq-health .iq-kpis{margin-bottom:8px}.iq-fs{border:1px solid #263448;border-radius:10px;margin:0 0 .7rem;padding:.6rem .8rem;display:grid;gap:.6rem}.iq-fs legend{color:#EACB80;font-size:13px;font-weight:600;padding:0 .3rem}
.iq-exrow{display:grid;grid-template-columns:110px 1fr;gap:.5rem;align-items:center;margin:.55rem 0;font-size:13px;color:#94A3B8}.iq-hint{color:#94A3B8;font-size:13px;margin:.2rem 0}.iq-check{display:flex!important;grid-template-columns:none!important;align-items:flex-start;gap:.6rem;margin:.7rem 0;color:#F5F7FA!important}.iq-check input{margin-top:.15rem;accent-color:#D8B45F}.iq-expreview{min-height:44px}
@media (max-width:640px){.iq-exrow{grid-template-columns:1fr}.iq-ac-filters input[type=search]{min-width:0;max-width:none}.iq-alert-h small{margin-left:0}}

.iq select,.iq-bar select{width:auto;max-width:100%}.iq-ac-filters select{width:auto}.iq h2,.iq h3{font-family:Inter,Manrope,'Segoe UI',system-ui,sans-serif}.iq-bar input{width:auto}

.iq-card svg.iq-i,.iq-modal svg.iq-i{width:16px;height:16px;display:inline-block;border-radius:0}

.iq-modal .iq-check input{width:auto;flex:none}.iq-modal .iq-check span{flex:1}
`;
