// Financial Intelligence Centre (schools), Batch 1: Overview, Students, Classes, Fee structures and Settings for the owner, principal and fee office,
// and the family view in the parent portal. Every number comes from the server (schoolFinance / schoolFinMine); nothing is invented here.
// When a figure has no data the page says so. Money arrives in paise and is shown in rupees.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
import { buildPdf, buildXlsx, csvText } from './intelligence-export.mjs?v=iq-2';
import { openReceipt } from './receipt.mjs?v=rx-4';

const fns = getFunctions(app, 'asia-south1');
const api = (schoolId) => async (action, data) => (await httpsCallable(fns, 'schoolFinance', { timeout: 540000 })({ schoolId, action, ...(data || {}) })).data;
const T = { midnight: '#0B101C', navy: '#131B2B', navy2: '#1B2539', line: '#2A3550', champagne: '#C6A45D', ivory: '#F4F0E6', mut: '#A9B1C3', emerald: '#39B980', ruby: '#D96A70', amber: '#E0A84F', sky: '#6FA8DC', violet: '#A28BD4' };
const SERIES = [T.champagne, T.sky, T.emerald, T.violet, T.amber, T.ruby, '#8FB3A0', '#C58FB8'];
const METHOD = { cash: 'Cash', upi: 'UPI', bank: 'Bank transfer', cheque: 'Cheque', online: 'Online (Razorpay)', card: 'Card', other: 'Other' };
const STATUS = { full: 'Fully paid', partial: 'Partly paid', unpaid: 'Unpaid', none: 'Nothing billed' };
const STATE = { paid: 'Paid', part: 'Part paid', unpaid: 'Unpaid', waived: 'Waived' };
const FREQ = [['once', 'One time'], ['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['annual', 'Annual'], ['installments', 'Installments']];
const money = (p) => (p == null ? 'N/A' : '\u20b9' + (Number(p) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
const short = (p) => { const r = Number(p || 0) / 100; return r >= 1e7 ? '\u20b9' + (r / 1e7).toFixed(2) + ' Cr' : r >= 1e5 ? '\u20b9' + (r / 1e5).toFixed(2) + ' L' : r >= 1e3 ? '\u20b9' + (r / 1e3).toFixed(1) + 'k' : '\u20b9' + r.toLocaleString('en-IN'); };
const pct = (v) => (v == null ? 'N/A' : v.toLocaleString('en-IN', { maximumFractionDigits: 1 }) + '%');
const dmy = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('-') : '');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (c) => MON[Number(String(c).slice(5, 7)) - 1] + ' ' + String(c).slice(2, 4);
const errText = (e) => (e && /^functions\/(failed-precondition|invalid-argument|permission-denied|not-found|already-exists|unauthenticated)$/.test(String(e.code)) ? e.message : 'Something went wrong. Check your connection and try again.');
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); for (const c of kids.flat(9)) if (c != null) e.append(c instanceof Node ? c : document.createTextNode(String(c))); return e; };
const saveBlob = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
const fileSafe = (t) => String(t || 'report').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
const istNow = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 16).replace('T', ' ');

const CSS = `
.fc{--mid:${T.midnight};--navy:${T.navy};--navy2:${T.navy2};--line:${T.line};--gold:${T.champagne};--ivory:${T.ivory};--mut:${T.mut};--ok:${T.emerald};--bad:${T.ruby};color:var(--ivory);font-variant-numeric:tabular-nums;margin:0 0 18px}
.fc *{box-sizing:border-box}.fc h4,.fc h5{font-family:inherit;margin:14px 0 8px;color:var(--ivory)}.fc .mut{color:var(--mut);font-size:.88em}
.fc .tabs{display:flex;gap:6px;flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:8px;margin-bottom:10px}
.fc .tab{background:transparent;border:1px solid var(--line);color:var(--ivory);border-radius:999px;padding:6px 14px;cursor:pointer;font:inherit;font-size:.92em}
.fc .tab[aria-selected=true]{background:var(--gold);color:var(--mid);border-color:var(--gold);font-weight:600}
.fc .bar{position:sticky;top:0;z-index:3;display:flex;flex-wrap:wrap;gap:8px;align-items:end;background:var(--mid);padding:8px 0;border-bottom:1px solid var(--line);margin-bottom:12px}
.fc label.f{display:flex;flex-direction:column;font-size:.78em;color:var(--mut);gap:3px}.fc select,.fc input{background:var(--navy);color:var(--ivory);border:1px solid var(--line);border-radius:8px;padding:6px 8px;font:inherit;font-size:.92em;min-height:34px}
.fc button.b{background:var(--navy2);color:var(--ivory);border:1px solid var(--gold);border-radius:8px;padding:7px 12px;cursor:pointer;font:inherit;font-size:.9em}.fc button.b.p{background:var(--gold);color:var(--mid);font-weight:600}
.fc button.b:disabled{opacity:.5;cursor:not-allowed}.fc button:focus-visible,.fc select:focus-visible,.fc input:focus-visible,.fc .kpi:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.fc .kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.fc .kpi{background:var(--navy);border:1px solid var(--line);border-radius:12px;padding:12px;cursor:pointer;text-align:left;color:inherit;font:inherit}
.fc .kpi .n{font-size:.78em;color:var(--mut)}.fc .kpi .v{font-size:1.35em;font-weight:700;margin-top:4px}.fc .kpi .s{font-size:.75em;color:var(--mut);margin-top:3px}
.fc .grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:12px}.fc .card{background:var(--navy);border:1px solid var(--line);border-radius:12px;padding:12px;min-width:0}
.fc .card h5{margin:0 0 8px;display:flex;justify-content:space-between;gap:8px;align-items:center}.fc .card h5 .acts{display:flex;gap:6px}.fc .card h5 button{font-size:.75em;padding:3px 8px}
.fc table{width:100%;border-collapse:collapse;font-size:.88em}.fc th,.fc td{padding:6px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}.fc td.r,.fc th.r{text-align:right}
.fc .scroll{overflow-x:auto}.fc .pill{display:inline-block;border-radius:999px;padding:1px 8px;font-size:.78em;border:1px solid var(--line)}
.fc .pill.ok{color:var(--ok);border-color:var(--ok)}.fc .pill.bad{color:var(--bad);border-color:var(--bad)}.fc .pill.warn{color:${T.amber};border-color:${T.amber}}
.fc .tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:6px}.fc .tile{border:1px solid var(--line);border-radius:10px;padding:6px 8px;font-size:.8em}
.fc .tile.paid{border-color:var(--ok)}.fc .tile.overdue{border-color:var(--bad)}.fc .tile.part{border-color:${T.amber}}.fc .tile b{display:block}
.fc .msg{min-height:1.2em;font-size:.9em}.fc .msg.bad{color:var(--bad)}.fc .msg.ok{color:var(--ok)}.fc details summary{cursor:pointer;color:var(--mut);font-size:.82em;margin-top:6px}
.fc .skel{height:90px;border-radius:12px;background:linear-gradient(90deg,var(--navy),var(--navy2),var(--navy));background-size:200% 100%;animation:fcs 1.2s infinite}@keyframes fcs{to{background-position:-200% 0}}
.fc .rows .row{display:grid;grid-template-columns:2fr 1fr 1fr 1fr 1fr auto;gap:8px;align-items:center;padding:8px;border-bottom:1px solid var(--line);cursor:pointer}.fc .rows .row:hover{background:var(--navy2)}
.fc .head{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center}.fc .chips{display:flex;gap:6px;flex-wrap:wrap}
.fc .hd{display:grid;grid-template-columns:2fr 1.2fr 1fr 1fr 1fr 1.4fr auto;gap:6px;align-items:end;padding:8px;border:1px solid var(--line);border-radius:10px;margin-bottom:6px}
.fc .tabs{border-bottom:0;gap:.45rem;padding:.2rem 0 .8rem}.fc .tab{white-space:nowrap;padding:.5rem 1rem;background:rgba(20,29,45,.9);border:1px solid rgba(216,180,95,.22);color:#94A3B8;font-size:.95em;transition:background .15s,color .15s,border-color .15s}
.fc .tab:hover{color:#F5F0E6;border-color:rgba(216,180,95,.5)}.fc .tab[aria-selected=true]{background:linear-gradient(135deg,rgba(216,180,95,.22),rgba(216,180,95,.08));color:#EACB80;border-color:#D8B45F;font-weight:500}
.fc .tabmore{border-radius:99px;padding:.5rem 1rem}.fc .kpis{grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:1rem}
.fc .kpi{background:linear-gradient(160deg,#18233A,#111A2B);border:1px solid rgba(216,180,95,.22);border-radius:16px;padding:1rem 1.1rem;transition:transform .15s,border-color .15s}.fc .kpi:hover{transform:translateY(-2px);border-color:rgba(216,180,95,.45)}
.fc .kpi .n{font-size:.82rem}.fc .kpi .v{font-size:1.55rem;line-height:1.25;margin:.15rem 0}.fc .kpi .s{font-size:.78rem}.fc .kpi.good .v{color:#34D399}.fc .kpi.warn .v{color:#FBBF24}.fc .kpi.bad .v{color:#F87171}.fc .kpi.info .v{color:#60A5FA}
.fc .card{background:#141D2D;border-color:rgba(216,180,95,.22);border-radius:16px;padding:1rem 1.2rem}.fc .mbar{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;margin:.2rem 0 .8rem}.fc .mbar b{font-size:1.15rem;color:#EACB80;min-width:9.5em;text-align:center}
.fc .mbar button{border-radius:99px;min-width:38px}.fc .fc-old h4{color:#EACB80}.fc .fc-old form p{margin:.5rem 0}.fc .sub{display:flex;gap:.4rem;flex-wrap:wrap;margin:.2rem 0 .8rem}
/* Batch 49: coaching layout */
.fc-veil{position:fixed;inset:0;z-index:75;background:rgba(3,6,14,.72);display:grid;place-items:center;padding:16px;margin:0}.fc .fc-pop{width:min(760px,100%);max-height:90vh;overflow:auto;background:#0F1626;border:1px solid rgba(216,180,95,.5);border-radius:20px;padding:1.2rem 1.3rem;box-shadow:0 30px 80px rgba(0,0,0,.6)}
.fc .fc-pophead{display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;margin-bottom:.6rem}.fc .fc-pophead h4{margin:0;font-size:1.35rem;color:#EACB80}.fc .fc-pophead p{margin:.2rem 0 0}.fc .fc-pop .card{background:transparent;border:0;padding:0}
.fc .sx-head{display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;flex-wrap:wrap;margin:.3rem 0 1rem}.fc .sx-head h3{margin:0;font-size:1.6rem}.fc .sx-head p{margin:.2rem 0 0}.fc .sx-btns{display:flex;gap:.5rem;flex-wrap:wrap}
.fc .sx-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1rem;margin-bottom:1rem}.fc .sx-tile{display:flex;align-items:center;gap:1rem;border-radius:18px;padding:1.1rem 1.2rem;color:#fff;border:1px solid rgba(255,255,255,.08)}
.fc .sx-tile b{display:block;font-size:1.55rem;line-height:1.2}.fc .sx-tile small{opacity:.92}.fc .sx-ti{display:grid;place-items:center;width:52px;height:52px;border-radius:50%;background:rgba(255,255,255,.18);flex:0 0 auto}.fc .sx-ti .ico{width:26px;height:26px;stroke:#fff}
.fc .sx-tile.t1{background:linear-gradient(135deg,#1D4ED8,#2563EB)}.fc .sx-tile.t2{background:linear-gradient(135deg,#047857,#10B981)}.fc .sx-tile.t3{background:linear-gradient(135deg,#6D28D9,#8B5CF6)}.fc .sx-tile.t4{background:linear-gradient(135deg,#B91C1C,#E11D48)}
.fc .ico{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.fc .sx-filters{display:flex;flex-wrap:wrap;gap:.8rem;align-items:end;background:#141D2D;border:1px solid rgba(216,180,95,.22);border-radius:16px;padding:.9rem 1rem;margin-bottom:1rem}.fc .sx-filters .grow{flex:1;min-width:220px}
.fc .sx-search{display:flex;align-items:center;gap:.4rem;background:var(--navy);border:1px solid var(--line);border-radius:8px;padding:0 .6rem}.fc .sx-search input{border:0;background:transparent;flex:1;min-height:36px;padding-left:0}.fc .sx-search .ico{color:var(--mut)}
.fc .sx-count{display:flex;align-items:center;gap:.6rem;margin-left:auto;padding-bottom:.3rem}
.fc .sx-table{overflow-x:auto;border:1px solid rgba(216,180,95,.22);border-radius:16px;background:#141D2D}.fc .sx-table table{min-width:980px}.fc .sx-table th{color:#EACB80;font-weight:600;padding:.8rem .7rem;white-space:nowrap}.fc .sx-table td{padding:.75rem .7rem;vertical-align:middle}
.fc .sx-table tbody tr:hover{background:rgba(216,180,95,.05)}.fc .sx-c{width:36px}.fc .sx-sort{background:none;border:0;color:inherit;font:inherit;cursor:pointer;padding:0}.fc .sx-sort em{font-style:normal;opacity:.7}
.fc .sx-who{display:flex;align-items:center;gap:.7rem}.fc .sx-who small{display:block;color:var(--mut)}.fc .fsx-card{border:1px solid rgba(201,162,74,.25);border-radius:16px;padding:18px;background:rgba(12,19,38,.55)}.fc .fsx-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:12px}.fc .fsx-head h3{margin:0;font-family:Georgia,'Cormorant Garamond',serif;font-size:1.9rem;font-weight:500}.fc .fsx-pill{border:1px solid rgba(201,162,74,.45);border-radius:99px;padding:4px 14px;font-size:.9rem;white-space:nowrap}.fc .fsx-tools{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}.fc .fsx-tools select{width:auto;min-width:220px}.fc .fsx-fee{border:1px solid rgba(201,162,74,.28);border-radius:14px;padding:12px 14px;margin-bottom:10px;background:rgba(20,28,50,.5)}.fc .fsx-row{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1.3fr) minmax(0,1.2fr) minmax(0,1.3fr);gap:10px;align-items:end}.fc .fsx-row2{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) minmax(0,2fr);gap:10px;align-items:end;margin-top:10px}.fc .fsx-row2.fsx-m{grid-template-columns:minmax(0,1.2fr) repeat(3,minmax(0,1fr)) minmax(0,1.8fr)}.fc .fsx-row2 input,.fc .fsx-row2 select{width:100%;min-width:0}.fc .fsx-row2 .fsx-bill{align-self:center;margin:0}.fc .fsx-row input[type=date]{width:100%;min-width:0;box-sizing:border-box}.fc .fsx-core{border-color:var(--gold,#c9a24a)}.fc .fsx-lock{display:inline-block;font-size:.8rem;color:var(--gold,#c9a24a);margin-bottom:8px}.fc .fsx-on input{border-color:var(--gold,#c9a24a)!important;box-shadow:0 0 0 1px var(--gold,#c9a24a) inset}.fc .fsx-on{color:var(--gold,#c9a24a)}.fc .fsx-bill{display:block;margin-top:6px;color:var(--mut);font-size:.85rem}.fc .fsx-row .f{min-width:0}.fc .fsx-row input,.fc .fsx-row select{width:100%;min-width:0}@media(max-width:900px){.fc .fsx-row{grid-template-columns:1fr 1fr}.fc .fsx-row2{grid-template-columns:repeat(3,minmax(0,1fr))}.fc .fsx-row2 .fsx-bill{grid-column:1/-1}}.fc .fsx-flags{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}.fc .fsx-flag{position:relative;display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border:1px solid rgba(201,162,74,.3);border-radius:10px;cursor:pointer;font-size:.88rem;color:var(--mut)}.fc .fsx-flag input{position:absolute;opacity:0;width:1px;height:1px}.fc .fsx-flag:has(input:checked){background:rgba(201,162,74,.15);border-color:var(--gold,#c9a24a);color:inherit}.fc .fsx-flag:has(input:checked) .fsx-sq::after{content:'\\2713'}.fc .fsx-flag:has(input:focus-visible){outline:2px solid var(--gold,#c9a24a)}.fc .fsx-rm{font-size:.85rem;padding:5px 12px}.fc .fsx-bar{margin-top:14px;display:grid;gap:10px}.fc .fsx-bar>input{width:100%}.fc .fsx-grid{display:grid;grid-template-columns:minmax(170px,250px) minmax(0,1fr);gap:16px;align-items:start}@media(max-width:900px){.fc .fsx-grid{grid-template-columns:1fr}}.fc .fsx-panel{min-width:0}.fc .fsx-list{display:flex;flex-direction:column;gap:6px;border:1px solid rgba(201,162,74,.25);border-radius:16px;padding:8px;background:rgba(12,19,38,.55);max-height:70vh;overflow:auto}.fc .fsx-item{display:grid;grid-template-columns:14px 1fr;column-gap:10px;text-align:left;width:100%;padding:10px 12px;border:0;border-left:3px solid transparent;border-radius:10px;background:none;color:inherit;cursor:pointer;font:inherit}.fc .fsx-item.on{background:rgba(201,162,74,.12);border-left-color:var(--gold,#c9a24a)}.fc .fsx-item small{grid-column:2;color:var(--mut);font-size:.85rem}.fc .fsx-cn{font-weight:600}.fc .fsx-dot{width:9px;height:9px;border-radius:50%;align-self:center;grid-row:1/3}.fc .fsx-dot.good{background:#3fb37f}.fc .fsx-dot.warn{background:#d9a03f}.fc .fsx-copy{margin:14px 0;padding:14px;border:1px solid rgba(201,162,74,.3);border-radius:14px}.fc .fsx-tiles{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}.fc .fsx-tile{display:inline-flex;align-items:center;gap:8px;padding:8px 12px;border:1px solid rgba(201,162,74,.3);border-radius:10px;background:none;color:inherit;cursor:pointer;font:inherit}.fc .fsx-tile.on{background:rgba(201,162,74,.15);border-color:var(--gold,#c9a24a)}.fc .fsx-sq{display:inline-grid;place-items:center;width:18px;height:18px;border:1px solid currentColor;border-radius:4px;font-size:12px}.fc .fsx-tile small{color:var(--mut)}@media(min-width:901px){.fc .fsx-list{position:sticky;top:360px;max-height:calc(100vh - 380px)}}.fc .sx-who small.sx-par{font-size:.78em;opacity:.85}.fc .sx-av{display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:linear-gradient(135deg,#C6A45D,#8A6D2F);color:#0B101C;font-weight:700;flex:0 0 auto}
.fc .sx-chip{display:inline-block;border:1px solid rgba(96,165,250,.5);background:rgba(37,99,235,.18);border-radius:99px;padding:.2rem .7rem;white-space:nowrap}.fc .sx-g{color:#34D399}.fc .sx-r{color:#F87171}.fc .sx-od{display:block;color:#F87171;font-size:.78em}
.fc .sx-prog{display:flex;align-items:center;gap:.6rem;min-width:150px}.fc .sx-prog .pb{flex:1;margin:0}.fc .sx-prog span{width:3em;text-align:right;color:var(--mut)}
.fc .sx-st{display:inline-block;border-radius:99px;padding:.25rem .8rem;font-weight:600;white-space:nowrap;background:#26324A}.fc .sx-st.ok{background:#047857;color:#fff}.fc .sx-st.warn{background:#FBBF24;color:#0B101C}.fc .sx-st.bad{background:#9F1239;color:#fff}
.fc .sx-acts{display:flex;align-items:center;gap:.35rem}.fc .ib{display:grid;place-items:center;width:34px;height:34px;border-radius:9px;border:1px solid var(--line);background:var(--navy2);color:var(--ivory);cursor:pointer}.fc .ib:hover{border-color:var(--gold)}.fc .ib.gold{background:var(--gold);color:var(--mid);border-color:var(--gold)}
.fc .sx-menu,.fc .sx-drop{position:relative}.fc summary.b{display:inline-flex;align-items:center;min-height:38px;background:var(--navy2);color:var(--ivory);border:1px solid var(--gold);border-radius:8px;padding:7px 14px;cursor:pointer;font-size:.9em}.fc .sx-menu summary{border:1px solid var(--line);background:var(--navy2);color:var(--ivory)}.fc .sx-menu summary .ico{stroke-width:3}.fc .sx-menu summary{list-style:none;display:grid;place-items:center;width:34px;height:34px;border-radius:9px;cursor:pointer}.fc .sx-menu summary::-webkit-details-marker,.fc .sx-drop summary::-webkit-details-marker{display:none}.fc .sx-drop summary{list-style:none}
.fc .sx-pop{position:absolute;right:0;top:calc(100% + 4px);z-index:5;min-width:220px;display:flex;flex-direction:column;background:#0F1626;border:1px solid rgba(216,180,95,.45);border-radius:12px;padding:.35rem;box-shadow:0 12px 30px rgba(0,0,0,.45)}
.fc .sx-pop button{background:none;border:0;color:var(--ivory);text-align:left;padding:.55rem .7rem;border-radius:8px;cursor:pointer;font:inherit}.fc .sx-pop button:hover{background:#1B2539}
.fc .sx-foot{display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;background:#141D2D;border:1px solid rgba(216,180,95,.22);border-radius:16px;padding:.8rem 1rem;margin-top:1rem}
.fc .sx-per{display:flex;align-items:center;gap:.5rem;color:var(--mut)}.fc .sx-pages{display:flex;gap:.3rem;align-items:center}.fc .sx-pg{min-width:38px;height:38px;border-radius:9px;border:1px solid var(--line);background:var(--navy2);color:var(--ivory);cursor:pointer;font:inherit}.fc .sx-pg.on{background:var(--gold);color:var(--mid);border-color:var(--gold);font-weight:700}.fc .sx-pg:disabled{opacity:.4;cursor:default}
@media (max-width:900px){.fc .sx-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}
.fc .stname{background:none;border:0;padding:0;color:inherit;font:inherit;cursor:pointer;text-align:left}.fc .stname:hover b{text-decoration:underline}.fc .rows .row .stacts{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:.45rem;align-items:center;justify-content:flex-end;margin-top:.2rem}.fc .rows .row .stacts .b{padding:.45rem .9rem;border-radius:99px}
.fc [hidden]{display:none!important}
.fc .cwbar{display:flex;align-items:center;gap:.6rem;flex-wrap:wrap;margin:.2rem 0 1rem}.fc .cwbar>button{border-radius:99px;min-width:42px;min-height:42px}.fc .cwm{display:flex;align-items:center;gap:.6rem;color:var(--mut)}.fc .cwm input{min-height:42px}
.fc .cwtools{display:flex;gap:.5rem;flex-wrap:wrap;margin-left:.4rem}.fc .pb{height:9px;border-radius:99px;background:#26324A;overflow:hidden;margin-top:.45rem}.fc .pb i{display:block;height:100%;background:${T.sky};border-radius:99px}
.fc .pb i.good{background:${T.emerald}}.fc .pb i.warn{background:#FBBF24}.fc .pb i.bad{background:#F87171}.fc .pb i.info{background:#60A5FA}.fc .gl{color:#EACB80}
.fc .cwrow{margin:.6rem 0 .9rem}.fc .cwl{display:flex;justify-content:space-between;gap:1rem}.fc .cwgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:1rem}
.fc .cwcard{background:linear-gradient(160deg,#18233A,#111A2B);border:1px solid rgba(216,180,95,.22);border-radius:18px;padding:1.2rem}.fc .cwhead{display:flex;justify-content:space-between;align-items:baseline;gap:.6rem}.fc .cwhead h4{margin:0;color:#EACB80;font-size:1.3rem}
.fc .cwstats{display:grid;grid-template-columns:1fr 1fr;gap:.8rem 1rem}.fc .cwstats small{display:block;color:var(--mut);font-size:.8rem}.fc .cwstats b{font-size:1.15rem}
.fc .cwchips{display:flex;gap:.4rem;flex-wrap:wrap;margin:.9rem 0}.fc .cwchip{border:1px solid var(--line);border-radius:99px;padding:.25rem .7rem;font-size:.85rem;color:var(--mut)}.fc .cwchip.ok{color:#34D399;border-color:rgba(52,211,153,.5)}.fc .cwchip.bad{color:#F87171;border-color:rgba(248,113,113,.5)}
.fc .cwgo{width:100%;border-radius:99px;min-height:46px}.fc .cwh{margin:1.6rem 0 .7rem;font-size:1.5rem}.fc .oigrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:.7rem}
@media (max-width:900px){.fc .kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.fc .grid2{grid-template-columns:1fr}.fc .hd{grid-template-columns:1fr 1fr}}
@media (max-width:640px){.fc .rows .row{grid-template-columns:1fr 1fr}.fc .rows .row .hide-s{display:none}.fc .kpi .v{font-size:1.1em}}
`;
function style() { if (!document.getElementById('fc-style')) document.head.append(h('style', { id: 'fc-style' }, CSS)); }

// ---------- charts (SVG with inline colours, so PNG export draws the same picture) ----------
function wrapChart(title, svg, table, fileName) {
  const png = () => svgToPng(svg, fileName || title);
  return h('div', { class: 'card' }, h('h5', {}, h('span', {}, title), h('span', { class: 'acts' }, h('button', { class: 'b', type: 'button', onclick: png, 'aria-label': 'Download ' + title + ' as PNG' }, 'PNG'))),
    svg, h('details', {}, h('summary', {}, 'Show the numbers as a table'), table));
}
function dataTable(head, rows) { return h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x, i) => h('th', { class: i ? 'r' : '' }, x)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x, i) => h('td', { class: i ? 'r' : '' }, x))))))); }
function barsChart(groups, series, { height = 230, fmt = short, onClick = null } = {}) {
  // groups: [{label, values:[paise per series]}]; series: [{name, color}]
  const W = 640; const H = height; const L = 56; const B = 46; const top = 22; const max = Math.max(1, ...groups.flatMap((g) => g.values));
  const svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, width: '100%', role: 'img', 'aria-label': series.map((x) => x.name).join(' and ') + ' by ' + groups.length + ' groups', style: 'background:' + T.navy });
  for (let i = 0; i <= 4; i++) { const y = top + ((H - B - top) * i) / 4; svg.append(s('line', { x1: L, x2: W - 8, y1: y, y2: y, stroke: T.line })); svg.append(s('text', { x: L - 6, y: y + 4, 'text-anchor': 'end', 'font-size': 10, fill: T.mut, 'font-family': 'sans-serif' }, fmt((max * (4 - i)) / 4))); }
  const gw = (W - L - 8) / Math.max(1, groups.length); const bw = Math.min(26, (gw * 0.75) / series.length);
  groups.forEach((g, gi) => { const x0 = L + gi * gw + (gw - bw * series.length) / 2;
    g.values.forEach((v, si) => { const bh = ((H - B - top) * v) / max; const r = s('rect', { x: x0 + si * bw, y: H - B - bh, width: bw - 2, height: Math.max(0, bh), fill: series[si].color, rx: 2 }); r.append(s('title', {}, g.label + ' - ' + series[si].name + ': ' + fmt(v) + (onClick ? ' (click to open)' : ''))); if (onClick) { r.style.cursor = 'pointer'; r.addEventListener('click', () => onClick(gi)); } svg.append(r); });
    if (onClick) { const hit = s('rect', { x: L + gi * gw, y: top, width: gw, height: H - B - top, fill: 'transparent' }); hit.style.cursor = 'pointer'; hit.addEventListener('click', () => onClick(gi)); svg.insertBefore(hit, svg.firstChild); }
    svg.append(s('text', { x: L + gi * gw + gw / 2, y: H - B + 14, 'text-anchor': 'middle', 'font-size': 10, fill: T.ivory, 'font-family': 'sans-serif' }, String(g.label).slice(0, 12))); });
  series.forEach((x, i) => { svg.append(s('rect', { x: L + i * 140, y: H - 16, width: 10, height: 10, fill: x.color })); svg.append(s('text', { x: L + i * 140 + 14, y: H - 7, 'font-size': 10, fill: T.ivory, 'font-family': 'sans-serif' }, x.name)); });
  return svg;
}
function lineChart(points, { height = 210, color = T.champagne, name = 'Collected' } = {}) {
  const W = 640; const H = height; const L = 56; const B = 30; const top = 16; const max = Math.max(1, ...points.map((p) => p.value));
  const svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, width: '100%', role: 'img', 'aria-label': name + ' by month', style: 'background:' + T.navy });
  for (let i = 0; i <= 4; i++) { const y = top + ((H - B - top) * i) / 4; svg.append(s('line', { x1: L, x2: W - 8, y1: y, y2: y, stroke: T.line })); svg.append(s('text', { x: L - 6, y: y + 4, 'text-anchor': 'end', 'font-size': 10, fill: T.mut, 'font-family': 'sans-serif' }, short((max * (4 - i)) / 4))); }
  const step = (W - L - 16) / Math.max(1, points.length - 1); const xy = points.map((p, i) => [L + 8 + i * step, H - B - ((H - B - top) * p.value) / max]);
  if (xy.length) svg.append(s('polyline', { points: xy.map((p) => p.join(',')).join(' '), fill: 'none', stroke: color, 'stroke-width': 2.5 }));
  xy.forEach(([x, y], i) => { const c = s('circle', { cx: x, cy: y, r: 3.5, fill: color }); c.append(s('title', {}, points[i].label + ': ' + money(points[i].value))); svg.append(c); svg.append(s('text', { x, y: H - 10, 'text-anchor': 'middle', 'font-size': 9.5, fill: T.ivory, 'font-family': 'sans-serif' }, points[i].label)); });
  return svg;
}
// Several lines on one chart (forecast with its low and high band, efficiency in %). lines: [{ name, color, values, dash }]
function linesChart(labels, lines, { height = 220, fmt = short } = {}) {
  const W = 640; const H = height; const L = 56; const B = 44; const top = 16; const all = lines.flatMap((l) => l.values.filter((v) => v != null)); const max = Math.max(1, ...all);
  const svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, width: '100%', role: 'img', 'aria-label': lines.map((l) => l.name).join(', '), style: 'background:' + T.navy });
  for (let i = 0; i <= 4; i++) { const y = top + ((H - B - top) * i) / 4; svg.append(s('line', { x1: L, x2: W - 8, y1: y, y2: y, stroke: T.line })); svg.append(s('text', { x: L - 6, y: y + 4, 'text-anchor': 'end', 'font-size': 10, fill: T.mut, 'font-family': 'sans-serif' }, fmt((max * (4 - i)) / 4))); }
  const step = (W - L - 16) / Math.max(1, labels.length - 1); const X = (i) => L + 8 + i * step; const Yv = (v) => H - B - ((H - B - top) * v) / max;
  labels.forEach((lb, i) => svg.append(s('text', { x: X(i), y: H - B + 14, 'text-anchor': 'middle', 'font-size': 9.5, fill: T.ivory, 'font-family': 'sans-serif' }, lb)));
  for (const l of lines) { const pts = l.values.map((v, i) => (v == null ? null : [X(i), Yv(v)])).filter(Boolean); if (pts.length > 1) svg.append(s('polyline', { points: pts.map((p) => p.join(',')).join(' '), fill: 'none', stroke: l.color, 'stroke-width': l.dash ? 1.5 : 2.5, ...(l.dash ? { 'stroke-dasharray': '5 4' } : {}) }));
    l.values.forEach((v, i) => { if (v == null) return; const c = s('circle', { cx: X(i), cy: Yv(v), r: l.dash ? 2 : 3.2, fill: l.color }); c.append(s('title', {}, labels[i] + ' - ' + l.name + ': ' + fmt(v))); svg.append(c); }); }
  lines.forEach((l, i) => { svg.append(s('rect', { x: L + i * 150, y: H - 16, width: 10, height: 10, fill: l.color })); svg.append(s('text', { x: L + i * 150 + 14, y: H - 7, 'font-size': 10, fill: T.ivory, 'font-family': 'sans-serif' }, l.name)); });
  return svg;
}
// A chart as a JPEG for the PDF (white background, same drawing).
async function svgJpeg(svg) {
  const vb = svg.viewBox.baseVal; const k = 2; const xml = new XMLSerializer().serializeToString(svg); const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml); await img.decode();
  const cv = document.createElement('canvas'); cv.width = vb.width * k; cv.height = vb.height * k; const g = cv.getContext('2d'); g.fillStyle = T.navy; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.9)); return { data: new Uint8Array(await blob.arrayBuffer()), w: vb.width, h: vb.height, pw: cv.width, ph: cv.height };
}
async function logoJpeg(dataUrl) {
  if (!dataUrl) return null; try { const img = new Image(); img.src = dataUrl; await img.decode(); const k = Math.min(1, 300 / Math.max(img.width, img.height)); const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    const g = cv.getContext('2d'); g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height); const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.9));
    return { data: new Uint8Array(await blob.arrayBuffer()), w: cv.width, h: cv.height }; } catch { return null; }
}
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
function donut(parts, { size = 210, center = '' } = {}) {
  const total = parts.reduce((t, p) => t + p.value, 0); const W = 420; const H = size; const R = 78; const r = 48; const cx = 105; const cy = H / 2;
  const svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, width: '100%', role: 'img', 'aria-label': parts.map((p) => p.label + ' ' + p.value).join(', '), style: 'background:' + T.navy });
  let a = -Math.PI / 2;
  if (!total) svg.append(s('circle', { cx, cy, r: (R + r) / 2, fill: 'none', stroke: T.line, 'stroke-width': R - r }));
  for (const p of parts) { if (!p.value) continue; const b = a + (Math.PI * 2 * p.value) / total; const large = b - a > Math.PI ? 1 : 0; const pt = (rad, ang) => [cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)];
    const [x1, y1] = pt(R, a); const [x2, y2] = pt(R, b - 1e-6); const [x3, y3] = pt(r, b - 1e-6); const [x4, y4] = pt(r, a);
    const path = s('path', { d: `M${x1} ${y1}A${R} ${R} 0 ${large} 1 ${x2} ${y2}L${x3} ${y3}A${r} ${r} 0 ${large} 0 ${x4} ${y4}Z`, fill: p.color }); path.append(s('title', {}, p.label + ': ' + p.text)); svg.append(path); a = b; }
  svg.append(s('text', { x: cx, y: cy + 5, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700, fill: T.ivory, 'font-family': 'sans-serif' }, center));
  parts.forEach((p, i) => { svg.append(s('rect', { x: 215, y: 30 + i * 24, width: 12, height: 12, fill: p.color, rx: 2 })); svg.append(s('text', { x: 233, y: 40 + i * 24, 'font-size': 11.5, fill: T.ivory, 'font-family': 'sans-serif' }, p.label + ' - ' + p.text)); });
  return svg;
}
async function svgToPng(svg, name) {
  const vb = svg.viewBox.baseVal; const scale = 2; const xml = new XMLSerializer().serializeToString(svg);
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml); await img.decode();
  const cv = document.createElement('canvas'); cv.width = vb.width * scale; cv.height = vb.height * scale; const g = cv.getContext('2d'); g.fillStyle = T.navy; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
  cv.toBlob((b) => b && saveBlob(b, fileSafe(name) + '.png'), 'image/png');
}

// ---------- date presets for the filter bar ----------
function presetRange(key, today, year) {
  const d = (n) => new Date(Date.parse(today + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const wd = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7; const y = Number(today.slice(0, 4)); const m = Number(today.slice(5, 7));
  const q0 = Math.floor((m - 1) / 3) * 3 + 1; const h0 = m <= 6 ? 1 : 7; const pad = (n) => String(n).padStart(2, '0');
  switch (key) {
    case 'today': return [today, today]; case 'yesterday': return [d(-1), d(-1)]; case 'week': return [d(-wd), today]; case 'month': return [today.slice(0, 8) + '01', today];
    case 'quarter': return [y + '-' + pad(q0) + '-01', today]; case 'half': return [y + '-' + pad(h0) + '-01', today]; default: return [year.startDate, year.endDate < today ? year.endDate : today];
  }
}
const PRESETS = [['year', 'Academic year'], ['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'This week'], ['month', 'This month'], ['quarter', 'This quarter'], ['half', 'This half-year'], ['custom', 'Custom']];

// ================= owner / principal / fee office =================
// Batch 21f: helpers for the school Students list (same row as tuition and coaching: Record payment, Student 360, Edit, Receipt and the fee status).
// Fee status of every student this year from the Financial Centre, or null when it is switched off (the Students list then uses the Fees page amounts).
export async function finStatusMap(schoolId) {
  const call = api(schoolId); const st = await call('status'); if (!st.enabled) return null;
  const d = await call('students', { yearId: st.activeYearId }); const map = new Map();
  for (const r of d.rows) map.set(r.studentId, { state: r.status === 'full' ? 'paid' : r.status === 'partial' ? 'partial' : r.status === 'unpaid' ? 'unpaid' : 'none', dueP: r.balancePaise || 0, overdue: (r.overduePaise || 0) > 0 });
  return map;
}
// Opens a student's receipt (one: straight away; several: a short list first, newest on top) in the premium receipt viewer.
export async function openStudentReceipts(schoolId, studentId, name) {
  const call = api(schoolId); const st = await call('status');
  if (!st.enabled) { window.alert('Receipts with the QR code come from the Financial Centre. The school owner can switch it on in Fees & Finance → Overview.'); return; }
  const year = st.years.find((y) => y.id === st.activeYearId) || st.years[0];
  const d = await call('transactions', { studentId, from: year.startDate, to: st.today, method: '', status: '', q: '' });
  const list = (d.rows || []).filter((r) => r.receiptNo && r.status === 'posted');
  if (!list.length) { window.alert('No receipt yet for ' + name + '. Record a payment first.'); return; }
  const show = async (no) => { style(); await openReceipt({ h }, { data: await call('receipt', { receiptNo: no }), copy: 'duplicate' }); };
  if (list.length === 1) { await show(list[0].receiptNo); return; }
  const close = () => wrap.remove();
  const wrap = h('div', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Receipts of ' + name, style: 'position:fixed;inset:0;z-index:9999;background:rgba(3,6,14,.72);display:flex;align-items:center;justify-content:center;padding:16px', onclick: (e) => { if (e.target === wrap) close(); }, onkeydown: (e) => { if (e.key === 'Escape') close(); } },
    h('div', { style: 'width:min(560px,100%);max-height:80vh;overflow:auto;background:#0f1626;border:1px solid rgba(216,180,95,.45);border-radius:18px;padding:18px 20px;color:#F5F0E6' },
      h('h3', { style: 'margin:0 0 4px' }, 'Receipts of ' + name), h('p', { style: 'margin:0 0 12px;color:#94A3B8;font-size:.9rem' }, 'Choose a receipt. It opens with Download PDF, PNG or JPG, Print, WhatsApp and Email.'),
      list.map((r) => h('button', { type: 'button', style: 'display:flex;justify-content:space-between;gap:12px;width:100%;text-align:left;margin:0 0 8px;padding:10px 14px;border-radius:12px', onclick: () => { close(); show(r.receiptNo); } }, h('span', {}, h('b', {}, r.receiptNo), ' · ' + dmy(r.date)), h('b', {}, money(r.paise)))),
      h('button', { type: 'button', style: 'margin-top:6px', onclick: close }, 'Close')));
  document.body.append(wrap); wrap.querySelector('button')?.focus();
}
let payHook = null; // the open Fees & Finance screen answers "Record payment" from the Students list
export async function mountFinOwner(box, { schoolId, schoolName = 'School', onEnabledChange } = {}) {
  style(); const call = api(schoolId); const root = h('div', { class: 'fc' }); box.replaceChildren(root);
  let st; const msg = h('p', { class: 'msg', role: 'status' });
  // Batch 50: a refresh keeps the tab (and billing month) you were on.
  const KEEP = 'azFin-' + schoolId; const kept = (() => { try { return JSON.parse(sessionStorage.getItem(KEEP) || '{}') || {}; } catch { return {}; } })();
  const keep = (o) => { try { sessionStorage.setItem(KEEP, JSON.stringify({ ...kept, ...o })); Object.assign(kept, o); } catch { /* private mode */ } };
  // Batch 49 (declared before the early return of the switched-off view, which uses them too)
  let cwMonth = kept.month || ''; let cwMode = 'cards';
  const shiftM = (c, n) => { const [yy, mm] = c.split('-').map(Number); return new Date(Date.UTC(yy, mm - 1 + n, 1)).toISOString().slice(0, 7); };
  const monthName = (c) => new Date(c + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const pbar = (v, tone, label) => h('div', { class: 'pb', role: 'progressbar', 'aria-label': label || 'Collected of billed', 'aria-valuenow': String(Math.round(v || 0)), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('i', { class: tone || '', style: 'width:' + Math.max(0, Math.min(100, v || 0)) + '%' }));
  const cpct = (v) => (v == null ? '0%' : Math.round(v) + '%');
  root.append(h('p', { class: 'mut' }, 'Loading the Financial Centre.'));
  try { st = await call('status'); } catch (e) { root.replaceChildren(h('p', { class: 'msg bad' }, errText(e)), h('button', { class: 'b', type: 'button', onclick: () => mountFinOwner(box, { schoolId, schoolName, onEnabledChange }) }, 'Retry')); return; }
  if (onEnabledChange) onEnabledChange(st.enabled);
  if (!st.enabled) { basicView(); return; }
  const filters = { yearId: st.activeYearId, preset: 'year', from: '', to: '', classId: '', sectionId: '', method: '', month: '' };
  // Batch 21: the same tabs, in the same order, as Fees & Finance of a coaching centre. School-only parts sit under More.
  // Batch 49: exactly the coaching tabs and order (Other Income added); the year-wide screens stay under More.
  const tabs = [['overview', 'Overview'], ['classes', 'Class-wise Fees'], ['collections', 'Payments'], ['daybook', 'Daily Register'], ['otherincome', 'Other Income'], ['income', 'Profit & Loss'], ['reminders', 'Reminders'], ['reports', 'Reports'], ['control', 'Audit History'], ['feesettings', 'Fee Settings'], ...(st.canWrite ? [['onlinepay', 'Online Payment']] : []), // Batch 52: the school's own Razorpay set-up as a tab
    ['dashboard', 'Year dashboard'], ['classreport', 'Class report'], ['transactions', 'Transactions'], ['outstanding', 'Outstanding'], ['students', 'Students'], ['approvals', 'Approvals'], ['discounts', 'Discounts'], ['analytics', 'Analytics'], ['forecasts', 'Forecasts'], ['refunds', 'Refunds'], ['gateway', 'Payment gateway']];
  const PRIMARY = st.canWrite ? 11 : 10;
  // Batch 52: the Razorpay box (filled by fee-online.mjs) lives in the Online Payment tab, not below the screen.
  // It stays in the page (hidden) so the set-up can fill it at any time, and goes back there when another tab opens.
  const onlineBox = document.getElementById('fee-online-settings'); const hold = h('div', { hidden: true }); if (onlineBox) hold.append(onlineBox);
  const onlinepay = () => view.replaceChildren(onlineBox ? h('div', { class: 'card fc-old' }, onlineBox) : h('p', { class: 'mut' }, 'Online payment set-up is not available on this page.'));
  let current = 'overview'; const view = h('div', {});
  const tabBtn = ([k, label]) => h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': String(k === current), 'data-tab': k, onclick: () => go(k) }, label);
  const moreRow = h('div', { class: 'tabs', role: 'tablist', hidden: true, style: 'margin-top:-4px' }, tabs.slice(PRIMARY).map(tabBtn));
  const moreBtn = h('button', { class: 'tabmore b', type: 'button', role: 'tab', 'aria-selected': 'false', 'aria-expanded': 'false', onclick: () => { moreRow.hidden = !moreRow.hidden; moreBtn.setAttribute('aria-expanded', String(!moreRow.hidden)); moreBtn.textContent = moreRow.hidden ? 'More \u25be' : 'Less \u25b4'; } }, 'More \u25be');
  const tabBar = h('div', {}, h('div', { class: 'tabs', role: 'tablist' }, tabs.slice(0, PRIMARY).map(tabBtn), moreBtn), moreRow);
  root.replaceChildren(h('div', { class: 'head', style: 'justify-content:flex-end' }, h('span', { class: 'mut' }, st.canWrite ? 'Owner' : st.role === 'accountant' ? 'Fee office (view)' : 'Principal (view)')), tabBar, view, msg, hold);
  payHook = (studentId) => go('collections', { studentId });
  function go(k, extra) { if (onlineBox && onlineBox.parentNode !== hold) hold.append(onlineBox); current = k; if (tabs.some((t) => t[0] === k)) keep({ on: k }); tabBar.querySelectorAll('.tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === (k === 'structures' || k === 'settings' ? 'feesettings' : k)))); if (tabs.findIndex((t) => t[0] === k) >= PRIMARY && moreRow.hidden) moreBtn.click(); ({ overview: coachOverview, dashboard: overview, classreport: classes, classes: coachClasses, otherincome: otherIncome, onlinepay, collections, transactions, outstanding, students, income, approvals, discounts, reminders, analytics, forecasts, reports, refunds, gateway, control, structures, settings, daybook, feesettings })[k](extra); }
  const yearSel = () => h('select', { onchange: (e) => { filters.yearId = e.target.value; go(current); } }, st.years.map((y) => h('option', { value: y.id, selected: y.id === filters.yearId }, y.label + (y.status === 'active' ? ' (active)' : ''))));
  const loading = () => view.replaceChildren(h('div', { class: 'kpis' }, [1, 2, 3, 4].map(() => h('div', { class: 'skel' }))));
  const failBox = (e, again) => view.replaceChildren(h('p', { class: 'msg bad' }, errText(e)), h('button', { class: 'b', type: 'button', onclick: again }, 'Retry'));

  // ---------- Batch 49: the coaching Overview, Class-wise Fees and Other Income ----------
  function billMonthBar(d, reload, extra) {
    const first = d.months[0]; const last = d.months[d.months.length - 1];
    const inp = h('input', { type: 'month', value: d.month, min: first, max: last, 'aria-label': 'Billing month', onchange: (e) => { if (e.target.value) { cwMonth = e.target.value; reload(); } } });
    return h('div', { class: 'cwbar' }, h('button', { class: 'b', type: 'button', 'aria-label': 'Previous month', disabled: d.month <= first, onclick: () => { cwMonth = shiftM(d.month, -1); reload(); } }, '\u2039'),
      h('label', { class: 'cwm' }, h('span', {}, 'Billing month'), inp), h('button', { class: 'b', type: 'button', 'aria-label': 'Next month', disabled: d.month >= last, onclick: () => { cwMonth = shiftM(d.month, 1); reload(); } }, '\u203a'), extra || null);
  }
  async function monthData(reload) { let d; try { d = await call('monthView', { yearId: filters.yearId, month: cwMonth }); } catch (e) { failBox(e, reload); return null; } cwMonth = d.month; keep({ month: d.month }); return d; }
  async function coachOverview() {
    loading(); const d = await monthData(coachOverview); if (!d) return; const k = d.kpi;
    const tile = (n, v, tone, sub, onclick) => h('button', { class: 'kpi' + (tone ? ' ' + tone : ''), type: 'button', onclick }, h('div', { class: 'n' }, n), h('div', { class: 'v' }, v), sub ? h('div', { class: 's' }, sub) : null);
    const kpis = h('div', { class: 'kpis' },
      tile('Expected monthly fees', money(k.expectedPaise), '', 'Agreed fees of billed students', () => go('classes')), tile('Fees billed', money(k.billedPaise), '', 'After discounts, with exam and other fees', () => go('classes')),
      tile('Collected against these fees', money(k.collectedPaise), 'good', '', () => go('collections')), tile('Pending this month', money(k.pendingPaise), 'warn', '', () => go('outstanding')),
      tile('Previous outstanding', money(k.earlierPaise), 'bad', 'From earlier months', () => go('outstanding')), tile('Students with overdue fees', String(k.overdueStudents), 'bad', '', () => go('outstanding', { kind: 'overdue' })),
      tile('Advance credit held', money(k.advancePaise), 'info', '', () => go('students')), tile('Cash received in ' + monthName(d.month), money(k.cashPaise), 'good', k.receipts + ' receipt' + (k.receipts === 1 ? '' : 's'), () => go('daybook')));
    const eff = h('div', { class: 'card', style: 'margin-top:1rem' }, h('h5', {}, 'Collection efficiency', h('b', { class: 'gl' }, cpct(k.efficiency))), pbar(k.efficiency, 'good'),
      h('p', { class: 'mut', style: 'margin:.7rem 0 0' }, money(k.collectedPaise) + ' collected of ' + money(k.billedPaise) + ' billed for ' + monthName(d.month) + '. Billed fees are what students owe; cash received is what was actually collected on payment dates.'));
    const aTot = Math.max(1, ...Object.values(d.aging));
    const AGE = [['notDue', 'Not yet due', 'info'], ['d30', '1\u201330 days overdue', 'warn'], ['d60', '31\u201360 days', 'warn'], ['d90', '61\u201390 days', 'bad'], ['d90plus', 'Over 90 days', 'bad']];
    const row = (label, value, w, tone) => h('div', { class: 'cwrow' }, h('div', { class: 'cwl' }, h('span', {}, label), h('b', {}, value)), pbar(w, tone, label));
    const aging = h('div', { class: 'card' }, h('h5', {}, 'Outstanding fees by age'), AGE.map(([key, l, tone]) => row(l, money(d.aging[key]), (d.aging[key] / aTot) * 100, tone)));
    const mEnt = Object.entries(d.methods); const mTot = Math.max(1, ...mEnt.map(([, v]) => v));
    const meth = h('div', { class: 'card' }, h('h5', {}, 'Received by method in ' + monthName(d.month)), mEnt.length ? mEnt.sort((a, b) => b[1] - a[1]).map(([m, v]) => row(METHOD[m] || m, money(v), (v / mTot) * 100, 'info')) : h('p', { class: 'mut' }, 'Nothing received in this month yet.'));
    const cls = h('div', { class: 'card', style: 'margin-top:1rem' }, h('h5', {}, 'Class-wise collection'), d.classes.length ? d.classes.map((c) => row(c.name, money(c.collectedPaise) + ' of ' + money(c.billedPaise), c.billedPaise ? (c.collectedPaise / c.billedPaise) * 100 : 0, c.efficiency >= 80 ? 'good' : c.efficiency >= 40 ? 'warn' : 'bad')) : h('p', { class: 'mut' }, 'No class has fees for this month.'));
    view.replaceChildren(billMonthBar(d, coachOverview), d.classes.length || k.billedPaise ? kpis : h('p', { class: 'mut' }, 'No fees fall due in ' + monthName(d.month) + ' yet. Set the fee structure for each class in Fee Settings.'), eff, h('div', { class: 'grid2' }, aging, meth), cls,
      h('p', { class: 'mut', style: 'margin-top:1rem' }, 'Year-wide charts and the full dashboard are under More \u25be \u2192 Year dashboard.'));
  }
  async function coachClasses() {
    loading(); const d = await monthData(coachClasses); if (!d) return;
    const csv = () => saveBlob(new Blob([csvText(['Class', 'Section', 'Students', 'Monthly default fee (Rs)', 'Billed (Rs)', 'Collected (Rs)', 'Pending (Rs)', 'Earlier dues (Rs)', 'Collection %', 'Paid', 'Partial', 'Unpaid', 'Overdue'],
      d.classes.flatMap((c) => [[c.name, '', c.students, c.defaultMonthlyPaise / 100, c.billedPaise / 100, c.collectedPaise / 100, c.pendingPaise / 100, c.earlierPaise / 100, c.efficiency ?? '', c.paid, c.partial, c.unpaid, c.overdue],
        ...c.sections.map((x) => [c.name, x.name, x.students, '', x.billedPaise / 100, x.collectedPaise / 100, x.pendingPaise / 100, x.earlierPaise / 100, x.efficiency ?? '', x.paid, x.partial, x.unpaid, x.overdue])]))], { type: 'text/csv' }), 'class-wise-fees-' + d.month + '.csv');
    const mode = (m, l) => h('button', { class: 'b' + (cwMode === m ? ' p' : ''), type: 'button', 'aria-pressed': String(cwMode === m), onclick: () => { cwMode = m; coachClasses(); } }, l);
    const tools = h('span', { class: 'cwtools' }, mode('cards', 'Cards'), mode('table', 'Table'), h('button', { class: 'b', type: 'button', onclick: csv }, 'Download list (CSV)'));
    const stat = (n, v) => h('div', {}, h('small', {}, n), h('b', {}, v));
    const chip = (n, l, tone) => h('span', { class: 'cwchip ' + tone }, n + ' ' + l);
    const cardOf = (c) => h('div', { class: 'cwcard' }, h('div', { class: 'cwhead' }, h('h4', {}, c.name), h('span', { class: 'mut' }, c.students + ' student' + (c.students === 1 ? '' : 's'))),
      h('p', { class: 'mut', style: 'margin:.2rem 0 .8rem' }, c.defaultMonthlyPaise ? 'Monthly default fee: ' + money(c.defaultMonthlyPaise) : 'No monthly fee in the structure'),
      h('div', { class: 'cwstats' }, stat('Billed', money(c.billedPaise)), stat('Collected', money(c.collectedPaise)), stat('Pending', money(c.pendingPaise)), stat('Earlier dues', money(c.earlierPaise))),
      h('div', { class: 'cwl', style: 'margin-top:.9rem' }, h('span', {}, 'Collection'), h('b', {}, cpct(c.efficiency))), pbar(c.efficiency, 'bad'),
      h('div', { class: 'cwchips' }, chip(c.paid, 'paid', 'ok'), chip(c.partial, 'partial', ''), chip(c.unpaid, 'unpaid', ''), chip(c.overdue, 'overdue', 'bad')),
      h('button', { class: 'b p cwgo', type: 'button', onclick: () => go('students', { classId: c.id }) }, 'View details'));
    const tableOf = () => h('div', { class: 'card scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Class', 'Students', 'Monthly fee', 'Billed', 'Collected', 'Pending', 'Earlier dues', 'Collection', 'Paid', 'Partial', 'Unpaid', 'Overdue', 'Open'].map((x, i) => h('th', { class: i ? 'r' : '' }, x)))),
      h('tbody', {}, d.classes.map((c) => h('tr', {}, [c.name, c.students, c.defaultMonthlyPaise ? money(c.defaultMonthlyPaise) : '\u2014', money(c.billedPaise), money(c.collectedPaise), money(c.pendingPaise), money(c.earlierPaise), cpct(c.efficiency), c.paid, c.partial, c.unpaid, c.overdue].map((x, i) => h('td', { class: i ? 'r' : '', style: i ? '' : 'font-weight:600' }, x)),
        h('td', {}, h('button', { class: 'b', type: 'button', onclick: () => go('students', { classId: c.id }) }, 'View details')))))));
    const secs = d.classes.flatMap((c) => c.sections.map((x) => ({ ...x, label: c.name + (x.id === '-' ? '' : ' ' + x.name), classId: c.id })));
    const bySec = h('div', {}, h('h3', { class: 'cwh' }, 'By section'), h('div', { class: 'card scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Section', 'Students', 'Section fee', 'Billed', 'Collected', 'Pending'].map((x, i) => h('th', { class: i ? 'r' : '' }, x)))),
      h('tbody', {}, secs.map((x) => h('tr', { style: 'cursor:pointer', title: 'Open the students', onclick: () => go('students', { classId: x.classId }) }, [x.label, x.students, '\u2014', money(x.billedPaise), money(x.collectedPaise), money(x.pendingPaise)].map((v, i) => h('td', { class: i ? 'r' : '' }, v))))))));
    view.replaceChildren(billMonthBar(d, coachClasses, tools), d.classes.length ? h('div', {}, cwMode === 'cards' ? h('div', { class: 'cwgrid' }, d.classes.map(cardOf)) : tableOf(), secs.length ? bySec : null)
      : h('p', { class: 'mut' }, 'No class has students placed for this year yet.'));
  }
  async function otherIncome(target) {
    const out = target instanceof Node ? target : view; const again = () => otherIncome(target);
    out.replaceChildren(h('div', { class: 'skel' })); const today = st.today; const m = cwMonth || today.slice(0, 7); const monthEnd = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);
    let d; try { d = await call('incomeList', { from: m + '-01', to: monthEnd > today ? today : monthEnd }); } catch (e) { out.replaceChildren(h('p', { class: 'msg bad' }, errText(e)), h('button', { class: 'b', type: 'button', onclick: again }, 'Retry')); return; }
    const imsg = h('p', { class: 'msg', role: 'status' }); const live = d.items.filter((x) => x.status !== 'reversed');
    const nav = h('div', { class: 'cwbar' }, h('button', { class: 'b', type: 'button', 'aria-label': 'Previous month', onclick: () => { cwMonth = shiftM(m, -1); again(); } }, '\u2039'),
      h('label', { class: 'cwm' }, h('span', {}, 'Month'), h('input', { type: 'month', value: m, max: today.slice(0, 7), onchange: (e) => { if (e.target.value) { cwMonth = e.target.value; again(); } } })),
      h('button', { class: 'b', type: 'button', 'aria-label': 'Next month', disabled: m >= today.slice(0, 7), onclick: () => { cwMonth = shiftM(m, 1); again(); } }, '\u203a'),
      h('span', { class: 'cwtools' }, h('button', { class: 'b', type: 'button', onclick: () => saveBlob(new Blob([csvText(['Date', 'Category', 'Title', 'Received from', 'Amount (Rs)', 'Method', 'Reference', 'Status'], d.items.map((x) => [x.date, x.category, x.title, x.from, x.amountPaise / 100, METHOD[x.method] || x.method, x.reference, x.status]))], { type: 'text/csv' }), 'other-income-' + m + '.csv') }, 'Download (CSV)')));
    const tile = (n, v, tone, sub) => h('div', { class: 'kpi' + (tone ? ' ' + tone : '') }, h('div', { class: 'n' }, n), h('div', { class: 'v' }, v), sub ? h('div', { class: 's' }, sub) : null);
    const cards = h('div', { class: 'kpis' }, tile('Other income', money(d.totalPaise), 'good', live.length + ' entr' + (live.length === 1 ? 'y' : 'ies')), tile('Biggest source', d.byCategory[0] ? d.byCategory[0].category : '\u2014', '', d.byCategory[0] ? money(d.byCategory[0].paise) : ''));
    let form = null;
    if (d.canWrite) {
      const f = { amount: h('input', { inputmode: 'numeric', placeholder: 'For example 1500', 'aria-label': 'Amount' }), category: h('select', { 'aria-label': 'Category' }, d.categories.map((c) => h('option', { value: c }, c))),
        date: h('input', { type: 'date', value: today, max: today, 'aria-label': 'Date' }), title: h('input', { maxlength: '80', placeholder: 'For example: Exam form fee for Class 10', 'aria-label': 'What it was for' }),
        from: h('input', { maxlength: '80', placeholder: 'Optional', 'aria-label': 'Received from' }), method: h('select', { 'aria-label': 'Method' }, ['cash', 'upi', 'bank', 'cheque', 'card'].map((x) => h('option', { value: x }, METHOD[x]))),
        reference: h('input', { maxlength: '60', placeholder: 'Optional', 'aria-label': 'Reference' }) };
      const lab = (t, el) => h('label', { class: 'f' }, t, el);
      form = h('div', { class: 'card', style: 'margin-top:1rem' }, h('h5', {}, 'Add other income'), h('div', { class: 'oigrid' }, lab('Amount (\u20b9)', f.amount), lab('Category', f.category), lab('Date', f.date), lab('What it was for', f.title), lab('Received from', f.from), lab('Method', f.method), lab('Reference', f.reference)),
        h('button', { class: 'b p', type: 'button', style: 'margin-top:.8rem', onclick: async (ev) => { ev.target.disabled = true; imsg.className = 'msg'; imsg.textContent = 'Saving.';
          try { await call('incomeSave', { amount: Number(f.amount.value), category: f.category.value, date: f.date.value, title: f.title.value, from: f.from.value, method: f.method.value, reference: f.reference.value }); cwMonth = f.date.value.slice(0, 7); await again(); }
          catch (e) { imsg.className = 'msg bad'; imsg.textContent = errText(e); ev.target.disabled = false; } } }, 'Save income'), imsg);
    }
    const list = d.items.length ? h('div', { class: 'card scroll', style: 'margin-top:1rem' }, h('table', {}, h('thead', {}, h('tr', {}, ['Date', 'Category', 'Title', 'From', 'Amount', 'Method', 'Reference', 'Status', 'Action'].map((x) => h('th', {}, x)))),
      h('tbody', {}, d.items.map((x) => h('tr', {}, [dmy(x.date), x.category, x.title, x.from || '\u2014', money(x.amountPaise), METHOD[x.method] || x.method, x.reference || '\u2014', x.status === 'reversed' ? 'Reversed' : 'Posted'].map((v) => h('td', {}, v)),
        h('td', {}, d.canWrite && x.status !== 'reversed' ? h('button', { class: 'b', type: 'button', onclick: async () => { if (!confirm('Reverse this income entry? It stays in the list as reversed.')) return; try { await call('incomeReverse', { id: x.id }); await again(); } catch (e) { alert(errText(e)); } } }, 'Reverse') : null)))))) : h('p', { class: 'mut', style: 'margin-top:1rem' }, 'No other income in ' + monthName(m) + '.');
    out.replaceChildren(h('p', { class: 'mut' }, 'Money that is not student fees: exam form fees, study material, uniform and books, events, donations, hall or ground rent. Student fees are recorded under Payments.'), nav, cards, form, list);
  }

  // Batch 21: before the Financial Centre is switched on, Fees & Finance still uses the coaching tab layout. The existing fee screens
  // (fee amounts, record a payment, student balance, online payments) are moved into the tabs as they are; the switch-on stays the owner's choice.
  function basicView() {
    // Batch 49: the coaching tabs in the coaching order. Parts that need bills ask for the switch-on; Other Income works already.
    const needOn = (what) => () => h('div', { class: 'card' }, h('h5', {}, what), h('p', {}, what + ' works on the Financial Centre\'s bills, like the coaching centre.'),
      h('p', { class: 'mut' }, 'Switch it on once from Overview. Your fee amounts and payments are copied into bills; nothing old is changed or deleted.'), h('button', { class: 'b p', type: 'button', onclick: () => pick('overview') }, 'Go to Overview'));
    const oi = h('div', {}); let oiLoaded = false;
    const parts = [['overview', 'Overview', () => introCard()], ['amounts', 'Class-wise Fees', 'fee-old-structures'], ['payment', 'Payments', 'fee-old-payment'], ['daybook', 'Daily Register', needOn('Daily Register')],
      ['otherincome', 'Other Income', () => oi], ['pl', 'Profit & Loss', needOn('Profit & Loss')], ['reminders', 'Reminders', needOn('Reminders')], ['reports', 'Reports', needOn('Reports')], ['audit', 'Audit History', needOn('Audit History')],
      ...(st.canWrite ? [['feesettings', 'Fee Settings', null], ['online', 'Online Payment', 'fee-online-settings']] : []), ['balance', 'Student balance', 'fee-old-balance']]; // Batch 52: Online Payment next to Fee Settings
    const panes = new Map(); const bview = h('div', {});
    for (const [k, , src] of parts) {
      let pane;
      if (typeof src === 'function') pane = h('div', {}, src());
      else if (src) { const el = document.getElementById(src); pane = h('div', { class: 'card fc-old' }); if (el) pane.append(el); }
      else pane = h('div', { class: 'card' }, h('h5', {}, 'Fee Settings'), h('p', { class: 'mut' }, 'Set the amount for each class in Class-wise Fees. The logo, signature, seal and wording of receipts are set in Set up your school.'),
        h('button', { class: 'b p', type: 'button', onclick: () => document.dispatchEvent(new CustomEvent('aziz-open-setup', { detail: 'setup-receipt' })) }, 'Open the receipt design'));
      pane.hidden = true; panes.set(k, pane); bview.append(pane);
    }
    const bar = h('div', { class: 'tabs', role: 'tablist' }, parts.map(([k, l]) => h('button', { class: 'tab', type: 'button', role: 'tab', 'data-tab': k, 'aria-selected': 'false', onclick: () => pick(k) }, l)));
    function pick(k) { keep({ off: k }); bar.querySelectorAll('.tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === k))); for (const [key, p] of panes) p.hidden = key !== k; if (k === 'otherincome' && !oiLoaded) { oiLoaded = true; otherIncome(oi); } }
    const note = document.getElementById('fee-old-note'); if (note) note.hidden = true;
    root.replaceChildren(h('div', { class: 'head', style: 'justify-content:flex-end' }, h('span', { class: 'mut' }, st.canWrite ? 'Owner' : st.role === 'accountant' ? 'Fee office' : 'Principal')), bar, bview, msg);
    pick(parts.some((x) => x[0] === kept.off) ? kept.off : st.canWrite ? 'amounts' : 'payment'); // Batch 50: back to the tab you were on
    payHook = (studentId) => { pick('payment'); const sel = document.querySelector('#payment-form [name="studentId"]'); if (sel) { sel.focus(); sel.value = studentId; sel.dispatchEvent(new Event('change', { bubbles: true })); } document.querySelector('#payment-form [name="amount"]')?.focus(); };
  }

  function introCard() {
    const out = h('div', {}); const pmsg = h('p', { class: 'msg', role: 'status' });
    const card = h('div', { class: 'card' }, h('h4', {}, 'Financial Centre (new)'),
      h('p', {}, 'Switch on real bills for every student: fee structures by class with monthly, quarterly, one-time and installment fees, late fees, a full ledger per student, class finance and an overview dashboard.'),
      h('p', { class: 'mut' }, 'Your current fee amounts, payments and concessions are copied into bills once. They are never changed or deleted, so you can switch off at any time and the Fees page works as before.'),
      st.canWrite ? h('button', { class: 'b p', type: 'button', onclick: doPreview }, 'Preview the switch-on') : h('p', { class: 'mut' }, 'The school owner can switch this on.'), pmsg, out);
    async function doPreview(ev) {
      ev.target.disabled = true; pmsg.className = 'msg'; pmsg.textContent = 'Checking every student. This can take a minute.';
      try {
        const p = await call('preview'); pmsg.textContent = '';
        out.replaceChildren(h('h5', {}, 'What switching on will do'), dataTable(['Item', 'Count'], [['Academic years', p.counts.years], ['Class fee structures', p.counts.structures], ['Students placed in a class (all years)', p.counts.students], ['Bills to create', p.counts.bills], ['Payments allocated', p.counts.payments], ['Concessions applied', p.counts.concessions]]),
          dataTable(['Totals (all years)', 'Amount'], [['Billed after concessions', money(p.totals.netPaise)], ['Paid against bills', money(p.totals.paidPaise)], ['Still owed', money(p.totals.balancePaise)], ['Advance (paid more than billed)', money(p.totals.advancePaise)]]),
          p.mismatchCount ? h('div', {}, h('p', { class: 'msg bad' }, p.mismatchCount + ' student(s) would show a different balance than today. Check them before switching on:'),
            dataTable(['Student', 'Year', 'Old due', 'New due', 'Old balance', 'New balance'], p.mismatches.map((m) => [m.studentId, m.yearId, money(m.oldDuePaise), money(m.newNetPaise), money(m.oldBalancePaise), money(m.newBalancePaise)])))
            : h('p', { class: 'msg ok' }, 'Every student\'s balance matches what the Fees page shows today.'),
          p.orphanPayments ? h('p', { class: 'mut' }, p.orphanPayments + ' payment(s) are for a year in which the student has no class. They stay as receipts and show as an advance once the student is placed.') : null,
          h('button', { class: 'b p', type: 'button', onclick: doEnable }, 'Switch on the Financial Centre'));
      } catch (e) { pmsg.className = 'msg bad'; pmsg.textContent = errText(e); } finally { ev.target.disabled = false; }
    }
    async function doEnable(ev) {
      if (!confirm('Switch on the Financial Centre? Bills are created for every student. Your old records are kept and you can switch off later.')) return;
      ev.target.disabled = true; pmsg.className = 'msg'; pmsg.textContent = 'Creating bills. Please keep this page open.';
      try { const r = await call('enable'); pmsg.className = 'msg ok'; pmsg.textContent = 'Switched on. ' + (r.counts ? r.counts.bills + ' bills created.' : ''); setTimeout(() => mountFinOwner(box, { schoolId, schoolName, onEnabledChange }), 800); }
      catch (e) { pmsg.className = 'msg bad'; pmsg.textContent = errText(e); ev.target.disabled = false; }
    }
    return card;
  }

  // ---------- Daily Register and Fee Settings (Batch 21, coaching layout) ----------
  const shiftDay = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  let regDay = '';
  async function daybook() {
    regDay = regDay || st.today;
    const nav = h('div', { class: 'mbar' }, h('button', { class: 'b', type: 'button', 'aria-label': 'Previous day', onclick: () => { regDay = shiftDay(regDay, -1); daybook(); } }, '\u2039'), h('b', {}, new Date(regDay + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })),
      h('button', { class: 'b', type: 'button', 'aria-label': 'Next day', disabled: regDay >= st.today, onclick: () => { regDay = shiftDay(regDay, 1); daybook(); } }, '\u203a'), regDay !== st.today ? h('button', { class: 'b', type: 'button', onclick: () => { regDay = st.today; daybook(); } }, 'Today') : null,
      h('span', { class: 'mut' }, 'Every receipt and refund of the day, with totals by method.'));
    await transactions({ from: regDay, to: regDay }); view.prepend(nav);
  }
  async function feesettings(which) {
    const part = typeof which === 'string' ? which : 'structures';
    const sub = h('div', { class: 'sub', role: 'tablist' }, [['structures', 'Fee structures'], ['settings', 'Finance settings'], ['receipt', 'Receipt design']].map(([k, l]) => h('button', { class: 'tab', type: 'button', 'aria-selected': String(k === part), onclick: () => feesettings(k) }, l)));
    if (part === 'receipt') { view.replaceChildren(sub, h('div', { class: 'card' }, h('h5', {}, 'Receipt design'), h('p', { class: 'mut' }, 'The logo, signature, seal and wording on receipts are set in Set up your school, so they are kept in one place.'),
      h('button', { class: 'b p', type: 'button', onclick: () => document.dispatchEvent(new CustomEvent('aziz-open-setup', { detail: 'setup-receipt' })) }, 'Open the receipt design'))); return; }
    await (part === 'settings' ? settings() : structures()); view.prepend(sub);
  }

  // ---------- Overview ----------
  async function overview() {
    loading(); const year = st.years.find((y) => y.id === filters.yearId) || st.years[0];
    const [from, to] = filters.preset === 'custom' ? [filters.from, filters.to] : presetRange(filters.preset, st.today, year);
    let d; try { d = await call('overview', { yearId: filters.yearId, from, to, classId: filters.classId, sectionId: filters.sectionId, method: filters.method }); } catch (e) { failBox(e, overview); return; }
    const classOpts = [['', 'All classes'], ...d.classes.map((c) => [c.classId, c.name])];
    const custom = h('span', { style: filters.preset === 'custom' ? 'display:contents' : 'display:none' },
      h('label', { class: 'f' }, 'From', h('input', { type: 'date', value: from, onchange: (e) => { filters.from = e.target.value; } })), h('label', { class: 'f' }, 'To', h('input', { type: 'date', value: to, onchange: (e) => { filters.to = e.target.value; } })),
      h('button', { class: 'b', type: 'button', onclick: overview }, 'Apply'));
    const bar = h('div', { class: 'bar' }, h('label', { class: 'f' }, 'Academic year', yearSel()),
      h('label', { class: 'f' }, 'Payment dates', h('select', { onchange: (e) => { filters.preset = e.target.value; filters.month = ''; if (e.target.value === 'custom') { custom.style.display = 'contents'; filters.from = from; filters.to = to; } else overview(); } }, PRESETS.map(([k, l]) => h('option', { value: k, selected: k === filters.preset }, l)))),
      custom, h('label', { class: 'f' }, 'Class', h('select', { onchange: (e) => { filters.classId = e.target.value; overview(); } }, classOpts.map(([v, l]) => h('option', { value: v, selected: v === filters.classId }, l)))),
      h('label', { class: 'f' }, 'Method', h('select', { onchange: (e) => { filters.method = e.target.value; overview(); } }, [['', 'All methods'], ...Object.entries(METHOD)].map(([v, l]) => h('option', { value: v, selected: v === filters.method }, l)))),
      h('span', { class: 'mut', style: 'margin-left:auto' }, 'Updated ' + new Date(d.refreshedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })),
      h('button', { class: 'b', type: 'button', onclick: overview, 'aria-label': 'Refresh' }, 'Refresh'));
    const k = d.kpi; const drill = (status, extra) => () => go('students', { status, ...extra });
    // Coloured figures, like the coaching cards: money in is green, money owed red, overdue amber, advance blue.
    const TONE = { 'Collected against bills': 'good', 'Outstanding': 'bad', 'Overdue': 'warn', 'Advance held': 'info', 'Collection efficiency': 'good', 'Refunded': 'bad', 'Fully paid students': 'good', 'Unpaid students': 'bad', 'Partly paid students': 'warn' };
    const kp = (name, value, sub, onclick) => h('button', { class: 'kpi' + (TONE[name] ? ' ' + TONE[name] : ''), type: 'button', onclick, title: onclick ? 'Open the matching students' : '' }, h('div', { class: 'n' }, name), h('div', { class: 'v' }, value), sub ? h('div', { class: 's' }, sub) : null);
    // The month picker of the coaching Fees & Finance: ‹ Month › limits the payment dates to that month; Whole year goes back.
    const ym = (c, n) => { const [yy, mm] = c.split('-').map(Number); return new Date(Date.UTC(yy, mm - 1 + n, 1)).toISOString().slice(0, 7); };
    const monthEnd = (c) => new Date(Date.UTC(Number(c.slice(0, 4)), Number(c.slice(5, 7)), 0)).toISOString().slice(0, 10);
    const setMonth = (c) => { filters.month = c; if (c) { filters.preset = 'custom'; filters.from = c + '-01'; const e = monthEnd(c); filters.to = e > st.today ? st.today : e; } else { filters.preset = 'year'; filters.from = ''; filters.to = ''; } overview(); };
    const curM = filters.month || '';
    const mbar = h('div', { class: 'mbar' }, h('button', { class: 'b', type: 'button', 'aria-label': 'Previous month', onclick: () => setMonth(ym(curM || st.today.slice(0, 7), curM ? -1 : 0)) }, '\u2039'),
      h('b', {}, curM ? new Date(curM + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : 'Whole academic year'),
      h('button', { class: 'b', type: 'button', 'aria-label': 'Next month', disabled: !curM || curM >= st.today.slice(0, 7), onclick: () => setMonth(ym(curM, 1)) }, '\u203a'),
      curM ? h('button', { class: 'b', type: 'button', onclick: () => setMonth('') }, 'Whole year') : h('button', { class: 'b', type: 'button', onclick: () => setMonth(st.today.slice(0, 7)) }, 'This month'));
    const rangeText = dmy(d.range[0]) + ' to ' + dmy(d.range[1]);
    const kpis = h('div', { class: 'kpis' },
      kp('Total fees billed', money(k.A001), 'after ' + money(d.totals.concessionPaise) + ' concessions', drill('')), kp('Collected against bills', money(k.A002), 'this year\'s bills', drill('full')),
      kp('Outstanding', money(k.A003), k.students + ' students', drill('owing')), kp('Collection efficiency', pct(k.A011), 'collected / billed', drill('')),
      kp('Overdue', money(k.A010), k.overdueStudents + ' students past due date', () => go('outstanding', { kind: 'overdue' })), kp('Today', money(k.A004), 'yesterday ' + money(k.yesterday)),
      kp('This week', money(k.A005), 'Monday to today'), kp('This month', money(k.A006)), kp('Academic year collection', money(k.A007), 'by payment date'),
      kp('Online', money(k.A008), rangeText), kp('Offline', money(k.A009), 'cash, UPI, bank, cheque - ' + rangeText), kp('Refunded', money(k.A015), rangeText, () => go('refunds')),
      kp('Fully paid students', String(k.A012), '', drill('full')), kp('Partly paid students', String(k.A013), '', drill('partial')), kp('Unpaid students', String(k.A014), '', drill('unpaid')),
      kp('Advance held', money(d.totals.advancePaise), 'paid more than billed'));
    const cls = d.classes;
    const c1 = wrapChart('Billed vs collected by class', barsChart(cls.map((c) => ({ label: c.name, values: [c.billedPaise, c.collectedPaise] })), [{ name: 'Billed', color: T.sky }, { name: 'Collected', color: T.champagne }]),
      dataTable(['Class', 'Billed', 'Collected', 'Outstanding'], cls.map((c) => [c.name, money(c.billedPaise), money(c.collectedPaise), money(c.outstandingPaise)])), 'billed-vs-collected');
    const c2 = wrapChart('Collections by month', lineChart(d.months.map((m) => ({ label: monthLabel(m.month), value: m.paise }))), dataTable(['Month', 'Collected'], d.months.map((m) => [monthLabel(m.month), money(m.paise)])), 'collections-by-month');
    const stParts = [['full', T.emerald], ['partial', T.amber], ['unpaid', T.ruby], ['none', T.mut]].map(([key, color]) => ({ label: STATUS[key], value: d.status[key], text: String(d.status[key]), color }));
    const c3 = wrapChart('Payment status of students', donut(stParts, { center: String(k.students) }), dataTable(['Status', 'Students'], stParts.map((p) => [p.label, p.text])), 'payment-status');
    const mParts = Object.entries(d.methods).map(([m, v], i) => ({ label: METHOD[m] || m, value: v, text: short(v), color: SERIES[i % SERIES.length] }));
    const c4 = wrapChart('Payment methods (' + rangeText + ')', donut(mParts, { center: short(mParts.reduce((t, p) => t + p.value, 0)) }), dataTable(['Method', 'Amount'], mParts.map((p) => [p.label, money(p.value)])), 'payment-methods');
    const recent = h('div', { class: 'card' }, h('h5', {}, 'Recent transactions'), d.recent.length ? dataTable(['Receipt', 'Date', 'Student', 'Method', 'Amount'], d.recent.map((r) => [r.receiptNo, dmy(r.date), r.name, METHOD[r.method] || r.method, money(r.paise)])) : h('p', { class: 'mut' }, 'No payments yet.'));
    const quick = h('div', { class: 'chips', style: 'margin:10px 0' }, h('button', { class: 'b', type: 'button', onclick: () => go('collections') }, 'Record a payment'),
      h('button', { class: 'b', type: 'button', onclick: () => go('students') }, 'Find a student'), st.canWrite ? h('button', { class: 'b', type: 'button', onclick: () => go('structures') }, 'Fee structures') : null,
      h('button', { class: 'b', type: 'button', onclick: () => go('classreport') }, 'Class report'));
    view.replaceChildren(mbar, bar, quick, k.students ? kpis : h('p', { class: 'mut' }, 'No students are placed in a class for this year yet.'), h('div', { class: 'grid2' }, c1, c2, c3, c4), h('div', { style: 'margin-top:12px' }, recent));
  }

  // ---------- Students ----------
  async function students(extra) {
    // Batch 54: the Students screen in the dashboard layout: totals, filters, a sortable table with progress, row actions and pages.
    loading(); let d; try { d = await call('students', { yearId: filters.yearId }); } catch (e) { failBox(e, () => students(extra)); return; }
    const f = { q: '', classId: (extra && extra.classId) || filters.classId || '', status: (extra && extra.status) || '', who: 'active', page: 0, per: Number(kept.per) || 10, sort: kept.sort || 'name', dir: kept.dir || 1 };
    const canRec = ['owner', 'accountant'].includes(st.role); const picked = new Set();
    const SVG = { pay: 'M3 7h18v10H3zM3 10h18M7 14h3', edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', rcpt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', more: 'M12 5h.01M12 12h.01M12 19h.01', ref: 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5', users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-5-6', bill: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h4', ok: 'M4 12l5 5L20 6', due: 'M12 8v5M12 17h.01M10.3 3.9 2 18a2 2 0 0 0 1.7 3h16.6A2 2 0 0 0 22 18L13.7 3.9a2 2 0 0 0-3.4 0z' };
    const ico = (k) => { const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'ico'); const pth = document.createElementNS(NS, 'path'); pth.setAttribute('d', SVG[k]); svg.append(pth); return svg; };
    const iconBtn = (k, label, fn, cls) => h('button', { class: 'ib' + (cls ? ' ' + cls : ''), type: 'button', 'aria-label': label, title: label, onclick: (e) => { e.stopPropagation(); fn(e); } }, ico(k));
    const live = (r) => (r.studentStatus || 'active') === 'active';
    const match = (r) => (f.who === 'all' || (r.studentStatus || 'active') === f.who) && (!f.classId || r.classId === f.classId) && (!f.status || (f.status === 'owing' ? r.balancePaise > 0 : f.status === 'overdue' ? r.overduePaise > 0 : r.status === f.status))
      && (!f.q || (r.name + ' ' + r.admissionNo + ' ' + r.guardianName + ' ' + (r.guardianPhone || '') + (r.rollNo ? ' roll ' + r.rollNo : '')).toLowerCase().includes(f.q.toLowerCase()));
    const SORT = { name: (a, b) => a.name.localeCompare(b.name), cls: (a, b) => (a.className + ' ' + a.sectionName).localeCompare(b.className + ' ' + b.sectionName, 'en', { numeric: true }) || (Number(a.rollNo) || 9999) - (Number(b.rollNo) || 9999) || a.name.localeCompare(b.name), billed: (a, b) => a.netPaise - b.netPaise, paid: (a, b) => a.paidPaise - b.paidPaise, balance: (a, b) => a.balancePaise - b.balancePaise };
    const rowsNow = () => d.rows.filter(match).sort((a, b) => f.dir * SORT[f.sort](a, b));
    const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
    const ST = { full: ['Paid', 'ok'], partial: ['Partly paid', 'warn'], unpaid: ['Unpaid', 'bad'], none: ['Nothing billed', ''] };
    const tiles = h('div', { class: 'sx-tiles' }); const body = h('tbody', {}); const foot = h('div', { class: 'sx-foot' }); const count = h('b', {});
    const csvOf = (list, name) => saveBlob(new Blob([csvText(['Admission no', 'Student', 'Class', 'Section', 'Roll', 'Parent', 'Parent phone', 'Billed (Rs)', 'Paid (Rs)', 'Balance (Rs)', 'Overdue (Rs)', 'Advance (Rs)', 'Fee status', 'Student status', 'Next due'],
      list.map((r) => [r.admissionNo, r.name, r.className, r.sectionName, r.rollNo || '', r.guardianName || '', r.guardianPhone || '', r.netPaise / 100, r.paidPaise / 100, r.balancePaise / 100, r.overduePaise / 100, r.advancePaise / 100, STATUS[r.status] || r.status, r.studentStatus || 'active', r.nextDueOn]))], { type: 'text/csv' }), name);
    const save = () => keep({ per: f.per, sort: f.sort, dir: f.dir });
    const menuOf = (r) => { const det = h('details', { class: 'sx-menu', onclick: (e) => { e.stopPropagation(); if (e.target.closest('.sx-pop button')) det.open = false; } }, h('summary', { 'aria-label': 'More actions for ' + r.name, title: 'More' }, ico('more')),
      h('div', { class: 'sx-pop' }, /* Batch 57: Student 360 and Edit live in People \u2192 Student profiles, not here */
        h('button', { type: 'button', onclick: () => profile(r.studentId) }, 'Fee ledger'), canRec && r.balancePaise > 0 ? h('button', { type: 'button', onclick: () => go('outstanding') }, 'Send a reminder') : null)); return det; };
    function paint() {
      const rows = rowsNow(); const pages = Math.max(1, Math.ceil(rows.length / f.per)); if (f.page >= pages) f.page = pages - 1;
      const page = rows.slice(f.page * f.per, f.page * f.per + f.per);
      const T = (k) => rows.reduce((t, r) => t + (r[k] || 0), 0);
      const tile = (cls, icon, v, l) => h('div', { class: 'sx-tile ' + cls }, h('span', { class: 'sx-ti' }, ico(icon)), h('div', {}, h('b', {}, v), h('small', {}, l)));
      tiles.replaceChildren(tile('t1', 'users', String(rows.length), 'Total students'), tile('t2', 'bill', money(T('netPaise')), 'Total billed'), tile('t3', 'ok', money(T('paidPaise')), 'Total paid'), tile('t4', 'due', money(T('balancePaise')), 'Total balance (due)'));
      count.textContent = rows.length + ' student' + (rows.length === 1 ? '' : 's');
      body.replaceChildren(...page.map((r) => { const pc = r.netPaise > 0 ? Math.round((r.paidPaise / r.netPaise) * 100) : 0; const [sl, sk] = ST[r.status] || [STATUS[r.status] || r.status, ''];
        const box = h('input', { type: 'checkbox', 'aria-label': 'Choose ' + r.name, onchange: (e) => { if (e.target.checked) picked.add(r.studentId); else picked.delete(r.studentId); } }); box.checked = picked.has(r.studentId);
        return h('tr', {}, h('td', { class: 'sx-c' }, box),
          h('td', {}, h('div', { class: 'sx-who' }, h('span', { class: 'sx-av', 'aria-hidden': 'true' }, initials(r.name)), h('div', {}, h('button', { class: 'stname', type: 'button', title: 'Open the fee ledger', onclick: () => profile(r.studentId) }, h('b', {}, r.name)),
            h('small', {}, [r.admissionNo, r.rollNo ? 'Roll ' + r.rollNo : '', live(r) ? '' : 'inactive'].filter(Boolean).join(' \u00b7 ')),
            r.guardianName ? h('small', { class: 'sx-par' }, 'Parent: ' + r.guardianName + (r.guardianPhone ? ' \u00b7 ' + r.guardianPhone : '')) : null))),
          h('td', {}, h('span', { class: 'sx-chip' }, r.className + (r.sectionName ? ' ' + r.sectionName : ''))), h('td', { class: 'r' }, money(r.netPaise)), h('td', { class: 'r sx-g' }, money(r.paidPaise)),
          h('td', { class: 'r ' + (r.balancePaise > 0 ? 'sx-r' : '') }, money(r.balancePaise), r.overduePaise ? h('small', { class: 'sx-od' }, money(r.overduePaise) + ' overdue') : null),
          h('td', {}, h('div', { class: 'sx-prog' }, h('div', { class: 'pb', role: 'progressbar', 'aria-label': 'Paid of billed for ' + r.name, 'aria-valuenow': String(pc), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('i', { class: pc >= 100 ? 'good' : pc >= 50 ? 'good' : pc > 0 ? 'warn' : '', style: 'width:' + Math.min(100, pc) + '%' })), h('span', {}, pc + '%'))),
          h('td', {}, h('span', { class: 'sx-st ' + sk }, sk === 'ok' ? '\u2713 ' : '', sl)),
          h('td', {}, h('div', { class: 'sx-acts' }, canRec && live(r) ? iconBtn('pay', 'Record payment for ' + r.name, () => payPopup(r, d, (nd) => { d = nd; paint(); }), 'gold') : null,
            iconBtn('rcpt', 'Receipt for ' + r.name, async (e) => { const b = e.currentTarget; b.disabled = true; try { await openStudentReceipts(schoolId, r.studentId, r.name); } catch (er) { alert(errText(er)); } finally { b.disabled = false; } }), menuOf(r)))); }));
      if (!page.length) body.replaceChildren(h('tr', {}, h('td', { colspan: '9', class: 'mut', style: 'text-align:center;padding:1.5rem' }, 'No students match.')));
      const from = rows.length ? f.page * f.per + 1 : 0; const to = Math.min(rows.length, (f.page + 1) * f.per);
      const pg = (n, label, aria) => h('button', { class: 'sx-pg' + (n === f.page ? ' on' : ''), type: 'button', 'aria-label': aria || 'Page ' + (n + 1), 'aria-current': n === f.page ? 'page' : null, disabled: n < 0 || n >= pages, onclick: () => { f.page = n; paint(); } }, label);
      const nums = []; const near = [...new Set([0, f.page - 1, f.page, f.page + 1, pages - 1])].filter((n) => n >= 0 && n < pages).sort((a, b) => a - b);
      near.forEach((n, i) => { if (i && n - near[i - 1] > 1) nums.push(h('span', { class: 'mut' }, '\u2026')); nums.push(pg(n, String(n + 1))); });
      foot.replaceChildren(h('span', {}, 'Showing ', h('b', {}, from + '\u2013' + to), ' of ', h('b', {}, String(rows.length)), ' students'),
        h('label', { class: 'sx-per' }, 'Rows per page', h('select', { onchange: (e) => { f.per = Number(e.target.value); f.page = 0; save(); paint(); } }, [10, 25, 50, 100].map((n) => h('option', { value: String(n), selected: n === f.per }, String(n))))),
        h('div', { class: 'sx-pages' }, pg(f.page - 1, '\u00ab', 'Previous page'), nums, pg(f.page + 1, '\u00bb', 'Next page')));
      head.querySelectorAll('[data-sort]').forEach((th) => { const on = th.dataset.sort === f.sort; th.setAttribute('aria-sort', on ? (f.dir > 0 ? 'ascending' : 'descending') : 'none'); th.querySelector('em').textContent = on ? (f.dir > 0 ? ' \u25b2' : ' \u25bc') : ' \u21c5'; });
      all.checked = page.length > 0 && page.every((r) => picked.has(r.studentId));
    }
    const all = h('input', { type: 'checkbox', 'aria-label': 'Choose every student on this page', onchange: (e) => { for (const r of rowsNow().slice(f.page * f.per, f.page * f.per + f.per)) { if (e.target.checked) picked.add(r.studentId); else picked.delete(r.studentId); } paint(); } });
    const sortTh = (k, label, cls) => h('th', { class: cls || '', 'data-sort': k }, h('button', { class: 'sx-sort', type: 'button', onclick: () => { f.dir = f.sort === k ? -f.dir : 1; f.sort = k; save(); paint(); } }, label, h('em', { 'aria-hidden': 'true' }, '')));
    const head = h('tr', {}, h('th', { class: 'sx-c' }, all), sortTh('name', 'Student'), sortTh('cls', 'Class'), sortTh('billed', 'Billed', 'r'), sortTh('paid', 'Paid', 'r'), sortTh('balance', 'Balance', 'r'), h('th', {}, 'Payment progress'), h('th', {}, 'Status'), h('th', {}, 'Actions'));
    const drop = (label, items) => h('details', { class: 'sx-drop', onclick: (e) => { if (e.target.closest('.sx-pop button')) e.currentTarget.open = false; } }, h('summary', { class: 'b' }, label + ' \u25be'), h('div', { class: 'sx-pop' }, items));
    const bulk = drop('Bulk actions', [h('button', { type: 'button', onclick: () => { const list = d.rows.filter((r) => picked.has(r.studentId)); if (!list.length) { alert('Tick one or more students first.'); return; } csvOf(list, 'students-selected-' + d.year.label + '.csv'); } }, 'Download the ticked students (CSV)'),
      h('button', { type: 'button', onclick: () => { picked.clear(); paint(); } }, 'Clear the ticks'), canRec ? h('button', { type: 'button', onclick: () => go('outstanding') }, 'Send reminders (Outstanding)') : null]);
    const exp = drop('Export', [h('button', { type: 'button', onclick: () => csvOf(rowsNow(), 'students-fees-' + d.year.label + '.csv') }, 'This list (CSV)'), h('button', { type: 'button', onclick: () => csvOf(d.rows, 'students-fees-all-' + d.year.label + '.csv') }, 'Every student (CSV)')]);
    const lab = (t, el, extra) => h('label', { class: 'f' + (extra ? ' ' + extra : '') }, t, el);
    const searchBox = h('div', { class: 'sx-search' }, ico('search'), h('input', { type: 'search', placeholder: 'Name, admission no, roll, parent or phone', 'aria-label': 'Search student', oninput: (e) => { f.q = e.target.value; f.page = 0; paint(); } }));
    view.replaceChildren(
      h('div', { class: 'sx-head' }, h('div', {}, h('h3', {}, 'Students'), h('p', { class: 'mut' }, 'Student fees, payments and balances in one place')), h('div', { class: 'sx-btns' }, canRec ? h('button', { class: 'b p', type: 'button', onclick: () => go('collections') }, '+ Record payment') : null, bulk, exp)),
      tiles,
      h('div', { class: 'sx-filters' }, lab('Academic year', yearSel()), lab('Search student', searchBox, 'grow'),
        lab('Class', h('select', { onchange: (e) => { f.classId = e.target.value; f.page = 0; paint(); } }, [['', 'All classes'], ...d.classes.map((c) => [c.id, c.name])].map(([v, l]) => h('option', { value: v, selected: v === f.classId }, l)))),
        lab('Fee status', h('select', { onchange: (e) => { f.status = e.target.value; f.page = 0; paint(); } }, [['', 'All status'], ['owing', 'Owes something'], ['overdue', 'Overdue'], ['full', 'Paid'], ['partial', 'Partly paid'], ['unpaid', 'Unpaid']].map(([v, l]) => h('option', { value: v, selected: v === f.status }, l)))),
        lab('Students', h('select', { onchange: (e) => { f.who = e.target.value; f.page = 0; paint(); } }, [['active', 'Active'], ['inactive', 'Inactive'], ['all', 'All students']].map(([v, l]) => h('option', { value: v, selected: v === f.who }, l)))),
        h('div', { class: 'sx-count' }, count, iconBtn('ref', 'Refresh the list', () => students(extra)))),
      h('div', { class: 'sx-table' }, h('table', {}, h('thead', {}, head), body)), foot);
    paint();
  }
  const statusPill = (x) => h('span', { class: 'pill ' + (x === 'full' ? 'ok' : x === 'unpaid' ? 'bad' : x === 'partial' ? 'warn' : '') }, STATUS[x] || x);

  async function profile(studentId) {
    loading(); let p; try { p = await call('student', { studentId }); } catch (e) { failBox(e, () => profile(studentId)); return; }
    view.replaceChildren(h('div', { class: 'chips', style: 'margin-bottom:8px' }, h('button', { class: 'b', type: 'button', onclick: () => go('students') }, 'Back to students'),
      h('button', { class: 'b', type: 'button', onclick: () => go('collections', { studentId }) }, 'Record a payment'),
      h('button', { class: 'b', type: 'button', onclick: () => go('transactions', { studentId }) }, 'All transactions'),
      h('button', { class: 'b', type: 'button', onclick: () => statementPdf(p, schoolName) }, 'Download statement (PDF)')), profileView(p, { canWrite: ['owner', 'accountant', 'principal'].includes(st.role), onAdjust: (data) => call('adjust', data), reload: () => profile(studentId), categories: st.categories, names: st.categoryNames,
        openReceipt: (no) => showReceipt(() => call('receipt', { receiptNo: no })) }));
  }

  // ---------- Classes ----------
  async function classes() {
    loading(); let d; try { d = await call('classes', { yearId: filters.yearId }); } catch (e) { failBox(e, classes); return; }
    const rows = d.classes; const head = ['Class / section', 'Students', 'Billed', 'Collected', 'Outstanding', 'Efficiency', 'Paid', 'Part', 'Unpaid'];
    const line = (c) => [c.name, c.students, money(c.billedPaise), money(c.collectedPaise), money(c.outstandingPaise), pct(c.efficiency), c.full, c.partial, c.unpaid];
    const table = h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x, i) => h('th', { class: i ? 'r' : '' }, x)))), h('tbody', {}, rows.map((c) => [
      h('tr', { style: 'cursor:pointer', onclick: () => go('students', { classId: c.id }), title: 'Open this class\'s students' }, line(c).map((x, i) => h('td', { class: i ? 'r' : '', style: i ? '' : 'font-weight:600' }, x))),
      ...c.sections.filter(() => c.sections.length > 1 || c.sections[0].id !== '-').map((sec) => h('tr', {}, line({ ...sec, name: '   Section ' + sec.name }).map((x, i) => h('td', { class: i ? 'r' : 'mut' }, x))))]))));
    const months = rows.length ? rows[0].months.map((m) => m.month) : [];
    const exportCsv = () => saveBlob(new Blob([csvText(['Class', 'Section', 'Students', 'Billed (Rs)', 'Collected (Rs)', 'Outstanding (Rs)', 'Overdue (Rs)', 'Efficiency %', 'Fully paid', 'Partly paid', 'Unpaid', ...months.map(monthLabel), 'Year revenue (Rs)'],
      rows.flatMap((c) => [c, ...c.sections.map((sec) => ({ ...sec, cls: c.name }))].map((x) => [x.cls || x.name, x.cls ? x.name : '', x.students, x.billedPaise / 100, x.collectedPaise / 100, x.outstandingPaise / 100, x.overduePaise / 100, x.efficiency ?? '', x.full, x.partial, x.unpaid, ...x.months.map((m) => m.paise / 100), x.revenuePaise / 100])))], { type: 'text/csv' }), 'class-finance-' + d.year.label + '.csv');
    const exportPdf = () => saveBlob(new Blob([buildPdf({ centre: schoolName, title: 'Class finance report', period: 'Academic year ' + d.year.label, generatedAt: istNow(), kpis: [
      { name: 'Billed', value: money(rows.reduce((t, c) => t + c.billedPaise, 0)) }, { name: 'Collected', value: money(rows.reduce((t, c) => t + c.collectedPaise, 0)) }, { name: 'Outstanding', value: money(rows.reduce((t, c) => t + c.outstandingPaise, 0)) },
      { name: 'Students', value: String(rows.reduce((t, c) => t + c.students, 0)) }], sections: [{ title: 'Classes and sections', head, rows: rows.flatMap((c) => [line(c), ...c.sections.map((sec) => line({ ...sec, name: '- Section ' + sec.name }))]) },
      { title: 'Revenue by month', head: ['Class', ...months.map(monthLabel)], rows: rows.map((c) => [c.name, ...c.months.map((m) => short(m.paise))]) }] })], { type: 'application/pdf' }), 'class-finance-' + d.year.label + '.pdf');
    const cmp = wrapChart('Collection efficiency by class', barsChart(rows.map((c) => ({ label: c.name, values: [c.efficiency == null ? 0 : Math.round(c.efficiency * 100)] })), [{ name: 'Collected of billed (%)', color: T.emerald }], { fmt: (v) => Math.round(v / 100) + '%' }),
      dataTable(['Class', 'Efficiency'], rows.map((c) => [c.name, pct(c.efficiency)])), 'class-efficiency');
    const rev = wrapChart('Revenue by month (all classes)', lineChart(months.map((m, i) => ({ label: monthLabel(m), value: rows.reduce((t, c) => t + c.months[i].paise, 0) }))), dataTable(['Month', ...rows.map((c) => c.name)], months.map((m, i) => [monthLabel(m), ...rows.map((c) => money(c.months[i].paise))])), 'class-revenue');
    view.replaceChildren(h('div', { class: 'bar' }, h('label', { class: 'f' }, 'Academic year', yearSel()), h('span', { style: 'margin-left:auto' }), h('button', { class: 'b', type: 'button', onclick: exportCsv }, 'CSV'), h('button', { class: 'b', type: 'button', onclick: exportPdf }, 'PDF')),
      rows.length ? h('div', {}, h('div', { class: 'card' }, h('h5', {}, 'Classes (click a class to see its students)'), table), h('div', { class: 'grid2' }, cmp, rev)) : h('p', { class: 'mut' }, 'No students are placed in a class for this year yet.'));
  }

  // ---------- Fee structures ----------
  async function structures() {
    loading(); let d; try { d = await call('structures', { yearId: filters.yearId }); } catch (e) { failBox(e, structures); return; }
    let classId = (d.classes[0] || {}).id || ''; const smsg = h('p', { class: 'msg', role: 'status' }); const editor = h('div', { class: 'fsx-panel' });
    // Batch 60b: laid out like Class-subject mapping: every class on the left with its fee status, the chosen class's fees on the right.
    const left = h('div', { class: 'fsx-list', role: 'tablist', 'aria-label': 'Classes' }); const sumLine = h('p', { class: 'mut fsx-sum' });
    let dirty = false; editor.addEventListener('input', () => { dirty = true; }); editor.addEventListener('change', (e) => { if (!e.target.closest('.fsx-copy')) dirty = true; });
    const catName = (c) => st.categoryNames[c] || c;
    const yearly = (heads) => (heads || []).reduce((t, x) => t + (x.frequency === 'monthly' ? (x.amountPaise || 0) * (Number(x.monthsCount) || 12) : x.frequency === 'quarterly' ? (x.amountPaise || 0) * 4 : x.frequency === 'installments' ? (x.installments || []).reduce((a, i) => a + (i.amountPaise || 0), 0) : x.amountPaise || 0), 0);
    const structOf = (id) => d.structures.find((x) => x.classId === id);
    function paintLeft() {
      const done = d.classes.filter((c) => structOf(c.id)).length;
      sumLine.textContent = done + ' of ' + d.classes.length + ' classes have fees for ' + d.year.label + (done < d.classes.length ? '. Amber classes still need them.' : '.');
      left.replaceChildren(...d.classes.map((c) => { const cs = structOf(c.id); const on = c.id === classId;
        return h('button', { type: 'button', role: 'tab', class: 'fsx-item' + (on ? ' on' : ''), 'aria-selected': String(on), onclick: () => {
          if (on) return; if (dirty && typeof confirm === 'function' && !confirm('You have changes that are not saved. Leave without saving?')) return; classId = c.id; smsg.textContent = ''; paint(); } },
        h('i', { class: 'fsx-dot ' + (cs ? 'good' : 'warn'), 'aria-hidden': 'true' }), h('span', { class: 'fsx-cn' }, c.name),
        h('small', {}, cs ? money(yearly(cs.heads)) + ' a year \u00b7 ' + cs.heads.length + ' fee' + (cs.heads.length === 1 ? '' : 's') : 'No fees yet')); }));
    }
    function paint() {
      dirty = false; paintLeft();
      const cur = d.structures.find((x) => x.classId === classId); const heads = ((cur || {}).heads || []).map((x) => ({ ...x }));
      // Batch 64: a class with no fees starts with a Tuition Fee row (monthly); only the amount needs typing.
      // Batch 65: the Tuition Fee is the fixed first fee of every class: its name and category are locked, it cannot be removed,
      // and it is billed Monthly by default (a tuition fee saved as One time is shown as Monthly with the same yearly amount, to save).
      let tui = heads.find((x) => x.category === 'tuition' && /tuition/i.test(x.name || '')) || heads.find((x) => x.category === 'tuition');
      if (!tui && st.canWrite) { tui = { name: 'Tuition Fee', category: 'tuition', frequency: 'monthly', amountPaise: 0, dueDay: 10, starter: true }; heads.unshift(tui); }
      let converted = false;
      if (tui) { tui.core = true; heads.splice(heads.indexOf(tui), 1); heads.unshift(tui);
        if (st.canWrite && ['once', 'annual'].includes(tui.frequency || 'once')) { const y = Math.round((tui.amountPaise || 0) / 100); tui.frequency = 'monthly'; tui._boxes = [y ? String(y) : '', y ? String(Math.round(y / 4)) : '', y ? String(Math.round(y / 12)) : ''];
          tui.dueDay = Number(String(tui.dueOn || '').slice(8, 10)) || 10; if (tui.dueDay > 28) tui.dueDay = 28; converted = !tui.starter && y > 0; } }
      const rowsBox = h('div', {});
      const headRow = (hd) => {
        // Batch 64: three linked boxes: per year, per quarter, per month. Type any one and the other two fill in (whole rupees).
        // "How often" decides what parents are billed: the per-month box for Monthly, per-quarter for Quarterly, per-year for One time / Annual.
        const fr = hd.frequency || 'once'; const base = hd.amount != null && !Number.isNaN(Number(hd.amount)) ? Number(hd.amount) : (hd.amountPaise || 0) / 100;
        const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; const y0 = Number(String(d.year.startDate).slice(0, 4)); const m0 = Number(String(d.year.startDate).slice(5, 7)) - 1;
        const monthName = (i) => MONTH_NAMES[(m0 + i) % 12] + ' ' + (y0 + Math.floor((m0 + i) / 12));
        // Batch 66: a monthly fee can run for 12, 11, 10 ... months (from the first month of the year); per month = per year / months.
        const n0 = fr === 'monthly' ? Number(hd.monthsCount) || 12 : 12;
        const monthsSel = h('select', { 'aria-label': 'Months billed', disabled: !st.canWrite }, ...[12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => h('option', { value: String(n), selected: n === n0 }, n + ' month' + (n === 1 ? '' : 's') + ' (' + monthName(0).slice(0, 3) + (n > 1 ? '\u2013' + monthName(n - 1).slice(0, 3) : '') + ')')));
        const nNow = () => (fr === 'monthly' ? Number(monthsSel.value) || 12 : 12);
        const perYear0 = fr === 'monthly' ? base * n0 : fr === 'quarterly' ? base * 4 : base;
        const box = (lbl, v) => h('input', { type: 'number', min: 0, step: 1, value: v ? String(v) : '', placeholder: '0', 'aria-label': lbl, disabled: !st.canWrite || fr === 'installments' });
        const yr = box('Fee per year in rupees', Math.round(perYear0)); const qt = box('Fee per quarter in rupees', fr === 'quarterly' ? base : Math.round(perYear0 / 4)); const mo = box('Fee per month in rupees', fr === 'monthly' ? base : Math.round(perYear0 / n0));
        const billNote = h('small', { class: 'fsx-bill' });
        const billed = () => Number((fr === 'monthly' ? mo : fr === 'quarterly' ? qt : yr).value) || 0;
        const showBill = () => { const b = billed(); billNote.textContent = fr === 'installments' ? '' : fr === 'monthly' ? 'Parents are billed ' + money(b * 100) + ' a month for ' + nNow() + ' month' + (nNow() === 1 ? '' : 's') + ' (' + monthName(0) + (nNow() > 1 ? ' to ' + monthName(nNow() - 1) : '') + ') = ' + money(b * 100 * nNow()) + ' a year' : fr === 'quarterly' ? 'Parents are billed ' + money(b * 100) + ' a quarter (\u00d7 4 = ' + money(b * 400) + ' a year)' : 'Parents are billed ' + money(b * 100) + (fr === 'annual' ? ' once a year' : ' one time'); };
        const link = (src) => { const v = Number(src.value) || 0; const y = src === yr ? v : src === qt ? v * 4 : v * nNow();
          if (src !== yr) yr.value = y ? String(Math.round(y)) : ''; if (src !== qt) qt.value = y ? String(Math.round(y / 4)) : ''; if (src !== mo) mo.value = y ? String(Math.round(y / nNow())) : ''; showBill(); };
        monthsSel.addEventListener('change', () => link(yr)); // the yearly amount stays; the monthly amount follows the months
        if (Array.isArray(hd._boxes)) { [yr.value, qt.value, mo.value] = hd._boxes; if (fr === 'monthly' && hd._months) { monthsSel.value = String(hd._months); } } // keep what was typed when How often changes
        for (const b of [yr, qt, mo]) b.addEventListener('input', () => link(b));
        const amount = { get value() { return String(billed()); } };
        const due = h('input', { type: hd.frequency === 'monthly' || hd.frequency === 'quarterly' ? 'number' : 'date', min: 1, max: 28, value: hd.frequency === 'monthly' || hd.frequency === 'quarterly' ? hd.dueDay || 10 : hd.dueOn || d.year.startDate, 'aria-label': 'Due date or day', disabled: !st.canWrite || hd.frequency === 'installments' });
        const inst = h('input', { placeholder: 'Installments: 2026-04-10=5000, 2026-10-10=5000', value: (hd.installments || []).map((i) => i.dueOn + '=' + i.amountPaise / 100).join(', '), style: hd.frequency === 'installments' ? 'grid-column:1/-1' : 'display:none;grid-column:1/-1', disabled: !st.canWrite, 'aria-label': 'Installments' });
        const freq = h('select', { disabled: !st.canWrite, 'aria-label': 'How often', onchange: () => { hd.frequency = freq.value; read(); rowsBox.replaceChildren(...heads.map(headRow)); } }, FREQ.map(([v, l]) => h('option', { value: v, selected: v === (hd.frequency || 'once') }, l)));
        const name = h('input', { value: hd.name || '', placeholder: 'Fee name', maxLength: 60, disabled: !st.canWrite || hd.core, 'aria-label': 'Fee name' });
        const cat = h('select', { disabled: !st.canWrite || hd.core, 'aria-label': 'Category' }, st.categories.map((c) => h('option', { value: c, selected: c === hd.category }, catName(c))));
        const opt = h('input', { type: 'checkbox', checked: hd.optional === true, disabled: !st.canWrite }); const only = h('input', { type: 'checkbox', checked: hd.newOnly === true, disabled: !st.canWrite });
        const ids = h('input', { placeholder: 'Student ids for this optional fee, comma separated', value: (hd.studentIds || []).join(', '), style: hd.optional ? 'grid-column:1/-1' : 'display:none;grid-column:1/-1', disabled: !st.canWrite });
        opt.addEventListener('change', () => { ids.style.display = opt.checked ? '' : 'none'; });
        hd.read = () => { Object.assign(hd, { name: name.value.trim(), category: cat.value, frequency: freq.value, optional: opt.checked, newOnly: only.checked, studentIds: ids.value.split(/[\s,]+/).filter(Boolean),
          amount: Number((freq.value === 'monthly' ? mo : freq.value === 'quarterly' ? qt : yr).value) || 0, _boxes: [yr.value, qt.value, mo.value], _months: monthsSel.value, monthsCount: freq.value === 'monthly' && fr === 'monthly' ? Number(monthsSel.value) || 12 : 12, ...(freq.value === 'monthly' || freq.value === 'quarterly' ? { dueDay: Number(due.value) } : { dueOn: due.value }),
          installments: inst.value.split(',').map((x) => x.trim()).filter(Boolean).map((x) => { const [dt, a] = x.split('='); return { dueOn: (dt || '').trim(), amount: Number(a) }; }) }); };
        // Batch 62: one tidy card per fee, like the subject tiles: the five fields in a row, then two tick chips and a small Remove.
        const flag = (box, text) => h('label', { class: 'fsx-flag' }, box, h('span', { class: 'fsx-sq', 'aria-hidden': 'true' }), text);
        const pick = (k) => (k === (fr === 'monthly' ? 'mo' : fr === 'quarterly' ? 'qt' : 'yr') && fr !== 'installments' ? 'f fsx-on' : 'f');
        showBill();
        // Batch 65: two neat rows so nothing spills out: name, category, how often, due; then the three amount boxes and what parents pay.
        return h('div', { class: 'fsx-fee' + (hd.core ? ' fsx-core' : '') }, hd.core ? h('span', { class: 'fsx-lock' }, '\ud83d\udd12 Default fee: billed Monthly unless you choose otherwise') : null,
          h('div', { class: 'fsx-row' }, h('label', { class: 'f' }, 'Fee name', name), h('label', { class: 'f' }, 'Category', cat), h('label', { class: 'f' }, 'How often', freq),
            h('label', { class: 'f' }, hd.frequency === 'monthly' || hd.frequency === 'quarterly' ? 'Due day of month' : 'Due date', due)),
          fr === 'installments' ? null : h('div', { class: 'fsx-row2' + (fr === 'monthly' ? ' fsx-m' : '') }, fr === 'monthly' ? h('label', { class: 'f' }, 'Months billed', monthsSel) : null, h('label', { class: pick('yr') }, 'Per year (Rs)', yr), h('label', { class: pick('qt') }, 'Per quarter (Rs)', qt), h('label', { class: pick('mo') }, 'Per month (Rs)', mo), billNote),
          h('div', { class: 'fsx-flags' }, flag(opt, 'Optional (chosen students only)'), flag(only, 'New admissions only'), h('span', { style: 'flex:1' }),
            st.canWrite && !hd.core ? h('button', { class: 'b fsx-rm', type: 'button', 'aria-label': 'Remove ' + (hd.name || 'this fee'), onclick: () => { read(); heads.splice(heads.indexOf(hd), 1); dirty = true; redraw(); } }, '\u2715 Remove') : null), inst, ids);
      };
      const read = () => heads.forEach((x) => x.read && x.read());
      rowsBox.replaceChildren(...heads.map(headRow));
      const save = async (ev) => {
        read(); ev.target.disabled = true; smsg.className = 'msg'; smsg.textContent = 'Saving.';
        try {
          if (!heads.length) throw Object.assign(new Error('Add at least one fee first.'), { code: 'functions/invalid-argument' });
          const noAmt = heads.find((x) => x.frequency !== 'installments' && !(Number(x.amount) > 0)); if (noAmt) throw Object.assign(new Error('Type the amount for ' + (noAmt.name || 'the new fee') + '.'), { code: 'functions/invalid-argument' });
          const r = await call('structureSave', { yearId: d.year.id, classId, heads: heads.map(({ read: _r, amountPaise: _a, _boxes: _b, _months: _m, starter: _s, core: _c, ...x }) => x), note: note.value });
          const i = r.impact; smsg.className = 'msg ok';
          smsg.replaceChildren('Saved as version ' + r.version + '. ' + i.students + ' student(s) in this class: ' + i.newBills + ' new bill(s), ' + i.changedUnpaid + ' unpaid bill(s) would change, ' + i.removedUnpaid + ' unpaid bill(s) would be cancelled, ' + i.lockedPaid + ' paid bill(s) stay as they are. ',
            h('div', { class: 'fsx-flags' }, h('label', { class: 'fsx-flag' }, upd, h('span', { class: 'fsx-sq', 'aria-hidden': 'true' }), 'Also update unpaid bills'), h('button', { class: 'b p', type: 'button', onclick: issue }, 'Issue bills now')));
          d = await call('structures', { yearId: d.year.id }); dirty = false; paintLeft();
        } catch (e) { smsg.className = 'msg bad'; smsg.textContent = errText(e); } finally { ev.target.disabled = false; }
      };
      const upd = h('input', { type: 'checkbox' }); const note = h('input', { placeholder: 'Note for the history (optional)', maxLength: 200, 'aria-label': 'Note for the history' });
      const issue = async (ev) => { ev.target.disabled = true; smsg.className = 'msg'; smsg.textContent = 'Issuing bills.';
        try { const r = await call('structureApply', { yearId: d.year.id, classId, updateUnpaid: upd.checked }); smsg.className = 'msg ok'; smsg.textContent = 'Done for ' + r.students + ' student(s): ' + r.created + ' new, ' + r.updated + ' updated, ' + r.cancelled + ' cancelled. Paid bills were not changed.'; }
        catch (e) { smsg.className = 'msg bad'; smsg.textContent = errText(e); ev.target.disabled = false; } };
      const history = h('div', {});
      const showHistory = async () => { history.replaceChildren(h('p', { class: 'mut' }, 'Loading history.')); try { const r = await call('structureLog', { yearId: d.year.id, classId });
        history.replaceChildren(r.versions.length ? dataTable(['Version', 'When', 'By', 'Fees', 'Note'], r.versions.map((v) => ['v' + v.version, new Date(v.at).toLocaleString('en-IN'), v.byEmail || '-', v.heads.map((x) => x.name + ' ' + money(x.amountPaise) + (x.frequency !== 'once' ? ' (' + x.frequency + ')' : '')).join('; '), v.note || ''])) : h('p', { class: 'mut' }, 'No saved versions yet.')); }
        catch (e) { history.replaceChildren(h('p', { class: 'msg bad' }, errText(e))); } };
      const total = yearly(heads);
      // Copy to classes: the saved fees of this class become the fees of the ticked classes (each gets its own new version; bills are issued separately).
      const className = (d.classes.find((c) => c.id === classId) || {}).name || '';
      const copyBox = h('div', { class: 'fsx-copy', hidden: true }); const chosen = new Set();
      const paintCopy = () => { const targets = d.classes.filter((c) => c.id !== classId); const picked = targets.filter((c) => chosen.has(c.id));
        const apply = h('button', { class: 'b p', type: 'button', disabled: !picked.length, onclick: async (ev) => {
          const over = picked.filter((c) => structOf(c.id)); if (over.length && typeof confirm === 'function' && !confirm('Replace the fees of ' + over.map((c) => c.name).join(', ') + '? Bills already issued stay as they are.')) return;
          ev.target.disabled = true; smsg.className = 'msg'; smsg.textContent = 'Copying.'; const okNames = []; let err = '';
          const copyHeads = cur.heads.map(({ amountPaise, installments, ...x }) => ({ ...x, studentIds: [], amount: (amountPaise || 0) / 100, installments: (installments || []).map((i) => ({ dueOn: i.dueOn, amount: (i.amountPaise || 0) / 100 })) }));
          for (const c of picked) { try { await call('structureSave', { yearId: d.year.id, classId: c.id, heads: copyHeads, note: 'Copied from ' + className }); okNames.push(c.name); } catch (e) { err = c.name + ': ' + errText(e); break; } }
          try { d = await call('structures', { yearId: d.year.id }); } catch (e) { /* keep the old list */ } chosen.clear(); copyBox.hidden = true; paintLeft();
          smsg.className = 'msg ' + (err ? 'bad' : 'ok'); smsg.textContent = (okNames.length ? 'Copied to ' + okNames.join(', ') + '. Use "Issue bills for all classes" when ready. ' : '') + (err ? 'Stopped at ' + err : ''); } }, 'Copy to ' + picked.length + ' class' + (picked.length === 1 ? '' : 'es'));
        copyBox.replaceChildren(h('h5', {}, 'Copy these fees to other classes'), h('p', { class: 'mut' }, 'Fees: ' + cur.heads.map((x) => x.name + ' ' + money(x.amountPaise || 0)).join(', ')),
          h('div', { class: 'chips' }, h('button', { class: 'b', type: 'button', onclick: () => { targets.forEach((c) => chosen.add(c.id)); paintCopy(); } }, 'Select all'), h('button', { class: 'b', type: 'button', onclick: () => { chosen.clear(); paintCopy(); } }, 'Clear')),
          h('div', { class: 'fsx-tiles' }, ...targets.map((c) => { const on = chosen.has(c.id); const has = structOf(c.id);
            return h('button', { type: 'button', role: 'checkbox', class: 'fsx-tile' + (on ? ' on' : ''), 'aria-checked': String(on), onclick: () => { if (on) chosen.delete(c.id); else chosen.add(c.id); paintCopy(); } },
              h('span', { class: 'fsx-sq', 'aria-hidden': 'true' }, on ? '\u2713' : ''), c.name, has ? h('small', {}, ' (has fees, will be replaced)') : null); })),
          h('div', { class: 'chips' }, h('button', { class: 'b', type: 'button', onclick: () => { chosen.clear(); copyBox.hidden = true; } }, 'Cancel'), apply)); };
      // Batch 62: "Copy fees from" fills this class from another class (like Apply template); nothing is saved until Save changes.
      const others = d.classes.filter((c) => c.id !== classId && structOf(c.id));
      const fromSel = h('select', { 'aria-label': 'Copy fees from another class', onchange: (e) => { const src = structOf(e.target.value); e.target.value = ''; if (!src) return;
        if (heads.length && typeof confirm === 'function' && !confirm('Replace the fees shown here with the fees of ' + (d.classes.find((c) => c.id === src.classId) || {}).name + '? You can still change them before saving.')) return;
        heads.splice(0, heads.length, ...src.heads.map((x) => ({ ...x, studentIds: [] }))); dirty = true; redraw(); } },
        h('option', { value: '' }, others.length ? 'Copy fees from…' : 'No other class has fees yet'), ...others.map((c) => h('option', { value: c.id }, c.name)));
      // The pill and the empty note follow the fees as they are typed, added, removed or copied in.
      const pill = h('span', { class: 'fsx-pill' }); const emptyMsg = h('p', { class: 'mut' }, 'No fees for ' + className + ' yet. Click "+ Add a fee", or pick a class in "Copy fees from".');
      const amountsNow = () => heads.map((x) => (x.read ? (x.read(), { ...x, amountPaise: x.frequency === 'installments' ? (x.installments || []).reduce((a, i) => a + Math.round((Number(i.amount) || 0) * 100), 0) : Math.round((Number(x.amount) || 0) * 100) }) : x));
      const refresh = () => { const n = heads.length; pill.textContent = n + ' fee' + (n === 1 ? '' : 's') + ' \u00b7 ' + money(yearly(amountsNow())) + ' a year'; emptyMsg.hidden = n > 0; };
      const redraw = () => { rowsBox.replaceChildren(...heads.map(headRow)); refresh(); };
      rowsBox.addEventListener('input', refresh); rowsBox.addEventListener('change', refresh);
      const addFee = () => { read(); heads.push({ name: heads.some((x) => x.category === 'tuition') ? '' : 'Tuition Fee', category: 'tuition', frequency: 'monthly', amountPaise: 0, dueDay: 10, dueOn: d.year.startDate }); dirty = true; redraw(); };
      editor.replaceChildren(h('div', { class: 'fsx-card' }, h('div', { class: 'fsx-head' }, h('div', {}, h('h3', {}, className), h('small', { class: 'mut' }, d.year.label + (cur ? ' \u00b7 version ' + cur.version : ' \u00b7 no fees yet'))),
          pill),
        st.canWrite ? h('div', { class: 'fsx-tools' }, h('button', { class: 'b', type: 'button', onclick: addFee }, '+ Add a fee'), fromSel) : null,
        emptyMsg,
        rowsBox, st.canWrite ? h('div', { class: 'fsx-bar' }, note, h('div', { class: 'chips' },
          h('button', { class: 'b p', type: 'button', onclick: save }, 'Save changes'), h('button', { class: 'b', type: 'button', onclick: issue }, 'Issue bills for this class'),
          cur ? h('button', { class: 'b', type: 'button', title: 'Give other classes these same fees', onclick: () => { if (dirty) { smsg.className = 'msg bad'; smsg.textContent = 'Save this class first, then copy.'; return; } copyBox.hidden = !copyBox.hidden; if (!copyBox.hidden) paintCopy(); } }, 'Copy to classes') : null)) : h('p', { class: 'mut' }, 'Only the owner can change fee structures.'),
        copyBox, smsg, h('details', { ontoggle: (e) => { if (e.target.open) showHistory(); } }, h('summary', {}, 'Revision history'), history))); refresh();
      if (converted) { smsg.className = 'msg'; smsg.textContent = 'Tuition Fee is now Monthly by default (same yearly amount). Check the amounts and click Save changes to bill it monthly.'; }
    }
    const copyFrom = h('select', {}, st.years.filter((y) => y.id !== d.year.id).map((y) => h('option', { value: y.id }, y.label)));
    const copy = async (ev) => { if (!copyFrom.value) return; ev.target.disabled = true; smsg.className = 'msg'; smsg.textContent = 'Copying.';
      try { const r = await call('structureCopy', { fromYearId: copyFrom.value, toYearId: d.year.id }); smsg.className = 'msg ok'; smsg.textContent = r.copied + ' class structure(s) copied, ' + r.skipped + ' skipped because this year already has them. Due dates moved to this year. Issue bills when ready.'; d = await call('structures', { yearId: d.year.id }); paint(); }
      catch (e) { smsg.className = 'msg bad'; smsg.textContent = errText(e); } finally { ev.target.disabled = false; } };
    view.replaceChildren(h('div', { class: 'bar' }, h('label', { class: 'f' }, 'Academic year', yearSel()), 
      st.canWrite && copyFrom.options.length ? h('span', { style: 'display:contents' }, h('label', { class: 'f' }, 'Copy all classes from', copyFrom), h('button', { class: 'b', type: 'button', onclick: copy }, 'Copy year')) : null,
      st.canWrite ? h('button', { class: 'b', type: 'button', style: 'margin-left:auto', onclick: async (ev) => { ev.target.disabled = true; smsg.className = 'msg'; smsg.textContent = 'Issuing bills for every class.'; try { const r = await call('structureApply', { yearId: d.year.id, classId: '' }); smsg.className = 'msg ok'; smsg.textContent = 'Done for ' + r.students + ' student(s): ' + r.created + ' new bill(s).'; } catch (e) { smsg.className = 'msg bad'; smsg.textContent = errText(e); } finally { ev.target.disabled = false; } } }, 'Issue bills for all classes') : null),
      h('p', { class: 'mut' }, 'Saving a structure never changes bills already issued. Issue bills to create the new ones; tick "Also update unpaid bills" to change bills nobody has paid yet. Paid bills always stay as they were.'), sumLine, h('div', { class: 'fsx-grid' }, left, editor));
    paint();
  }

  // ---------- Analytics (E001 to E015) ----------
  async function analytics() {
    const year = st.years.find((y) => y.id === filters.yearId) || st.years[0];
    const f = { preset: filters.aPreset || 'month', from: '', to: '', classId: filters.classId || '', method: '', category: '' };
    const out = h('div', {}); let last = null; let classes = [];
    const custom = h('span', { style: 'display:none' }, h('label', { class: 'f' }, 'From', h('input', { type: 'date', onchange: (e) => { f.from = e.target.value; } })), h('label', { class: 'f' }, 'To', h('input', { type: 'date', onchange: (e) => { f.to = e.target.value; } })), h('button', { class: 'b', type: 'button', onclick: () => load() }, 'Apply'));
    const classSel = h('select', { onchange: (e) => { f.classId = e.target.value; load(); } }, h('option', { value: '' }, 'All classes'));
    async function load() {
      out.replaceChildren(h('div', { class: 'skel' })); const [a, b] = f.preset === 'custom' ? [f.from, f.to] : presetRange(f.preset, st.today, year);
      let d; try { d = await call('analytics', { yearId: filters.yearId, from: a, to: b, classId: f.classId, method: f.method, category: f.category }); } catch (e) { out.replaceChildren(h('p', { class: 'msg bad' }, errText(e))); return; } last = d;
      if (!classes.length) { try { classes = (await call('students', { yearId: filters.yearId })).classes; classSel.append(...classes.map((c) => h('option', { value: c.id, selected: c.id === f.classId }, c.name))); } catch { /* list stays short */ } }
      const lab = (x) => (d.granularity === 'day' ? dmy(x.key).slice(0, 5) : monthLabel(x.key));
      const kp = (n, v, sub) => h('div', { class: 'kpi' }, h('div', { class: 'n' }, n), h('div', { class: 'v' }, v), sub ? h('div', { class: 's' }, sub) : null);
      const arrow = (p) => (p == null ? 'no earlier data' : (p >= 0 ? '+' : '') + pct(p));
      const cards = h('div', { class: 'kpis' }, kp('Net collected', money(d.now.netPaise), dmy(d.from) + ' to ' + dmy(d.to)), kp('Against the previous ' + (dayNumC(d.to) - dayNumC(d.from) + 1) + ' days', arrow(d.vsPrevPct), money(d.prev.netPaise) + ' then'),
        kp('Against the same dates last year', arrow(d.vsLastYearPct), money(d.lastYear.netPaise) + ' then'), kp('Payments', String(d.now.count), 'gross ' + money(d.now.grossPaise) + ', refunds ' + money(d.now.refundsPaise)));
      const drill = (i) => { const x = d.series[i]; go('transactions', { from: x.from, to: x.to }); };
      const charts = [];
      charts.push(['Collections ' + (d.granularity === 'day' ? 'by day' : 'by month') + ' (click a bar to see the payments)', barsChart(d.series.map((x) => ({ label: lab(x), values: [x.netPaise] })), [{ name: 'Net collected', color: T.champagne }], { onClick: drill }),
        ['Period', 'Gross', 'Refunds', 'Net', 'Payments'], d.series.map((x) => [lab(x), money(x.grossPaise), money(x.refundsPaise), money(x.netPaise), x.count])]);
      charts.push(['Month over month (' + d.year.label + ')', linesChart(d.months.map((m) => monthLabel(m.month)), [{ name: 'Net collected', color: T.champagne, values: d.months.map((m) => m.netPaise) }]),
        ['Month', 'Net collected', 'Change'], d.months.map((m) => [monthLabel(m.month), money(m.netPaise), m.momPct == null ? '-' : (m.momPct >= 0 ? '+' : '') + pct(m.momPct)])]);
      const cParts = d.categories.map((c, i) => ({ label: c.name, value: c.paise, text: short(c.paise), color: SERIES[i % SERIES.length] }));
      charts.push(['Fee categories paid', donut(cParts, { center: short(cParts.reduce((t, p) => t + p.value, 0)) }), ['Category', 'Amount'], d.categories.map((c) => [c.name, money(c.paise)])]);
      const mParts = Object.entries(d.methods).map(([k, v], i) => ({ label: METHOD[k] || k, value: v, text: short(v), color: SERIES[i % SERIES.length] }));
      charts.push(['Payment methods', donut(mParts, { center: short(mParts.reduce((t, p) => t + p.value, 0)) }), ['Method', 'Amount'], mParts.map((p) => [p.label, money(p.value)])]);
      charts.push(['Collection efficiency trend (paid of what had fallen due)', linesChart(d.months.map((m) => monthLabel(m.month)), [{ name: 'Efficiency %', color: T.emerald, values: d.months.map((m) => (m.efficiency == null ? null : m.efficiency * 100)) }], { fmt: (v) => Math.round(v / 100) + '%' }),
        ['Month', 'Efficiency'], d.months.map((m) => [monthLabel(m.month), pct(m.efficiency)])]);
      charts.push(['Busiest days of the week', barsChart(d.peak.weekdays.map((w) => ({ label: w.day, values: [w.paise] })), [{ name: 'Collected', color: T.sky }]), ['Day', 'Amount', 'Payments'], d.peak.weekdays.map((w) => [w.day, money(w.paise), w.count])]);
      charts.push(['Target vs actual', barsChart(d.months.map((m) => ({ label: monthLabel(m.month), values: [m.targetPaise != null ? m.targetPaise : m.scheduledPaise, m.netPaise] })), [{ name: 'Target (or dues)', color: T.sky }, { name: 'Collected', color: T.champagne }]),
        ['Month', 'Target', 'Dues on calendar', 'Collected', 'Achieved'], d.months.map((m) => [monthLabel(m.month), m.targetPaise != null ? money(m.targetPaise) : '-', money(m.scheduledPaise), money(m.netPaise), pct(m.vsTargetPct)])]);
      const grid = h('div', { class: 'grid2' }, charts.map(([t, svg, head, rows]) => wrapChart(t, svg, dataTable(head, rows), t)));
      const top = h('div', { class: 'card', style: 'margin-top:12px' }, h('h5', {}, 'Peak collection dates'), d.peak.topDates.length ? dataTable(['Date', 'Collected'], d.peak.topDates.map((x) => [dmy(x.date), money(x.paise)])) : h('p', { class: 'mut' }, 'No payments in these dates.'));
      const targets = st.canWrite ? targetEditor(d) : null;
      const exportPdf = async () => { const sections = []; for (const [t, svg, head, rows] of charts) sections.push({ title: t, image: await svgJpeg(svg), head, rows }); const logo = await logoJpeg((await brandLogo()).logo);
        saveBlob(new Blob([buildPdf({ centre: schoolName, title: 'Collection analytics', period: dmy(d.from) + ' to ' + dmy(d.to), filters: filterText(), generatedAt: istNow(), kpis: [{ name: 'Net collected', value: money(d.now.netPaise) }, { name: 'vs previous', value: arrow(d.vsPrevPct) }, { name: 'vs last year', value: arrow(d.vsLastYearPct) }, { name: 'Payments', value: String(d.now.count) }],
          sections: [...(logo ? [{ title: schoolName, image: logo }] : []), ...sections, { title: 'Peak collection dates', head: ['Date', 'Collected'], rows: d.peak.topDates.map((x) => [dmy(x.date), money(x.paise)]) }] })], { type: 'application/pdf' }), 'collection-analytics-' + d.from + '-to-' + d.to + '.pdf'); };
      const exportXlsx = () => saveBlob(new Blob([buildXlsx(charts.map(([t, , head, rows]) => ({ name: t.slice(0, 28), title: [schoolName + ' - ' + t, dmy(d.from) + ' to ' + dmy(d.to) + (filterText() ? ' - ' + filterText() : '')], head, rows })))], { type: XLSX_MIME }), 'collection-analytics-' + d.from + '-to-' + d.to + '.xlsx');
      out.replaceChildren(h('div', { class: 'chips', style: 'margin:6px 0' }, h('button', { class: 'b', type: 'button', onclick: exportPdf }, 'PDF'), h('button', { class: 'b', type: 'button', onclick: exportXlsx }, 'Excel')), cards, grid, top, targets);
    }
    const filterText = () => [f.classId ? 'Class: ' + ((classes.find((c) => c.id === f.classId) || {}).name || f.classId) : '', f.method ? 'Method: ' + (METHOD[f.method] || f.method) : '', f.category ? 'Category: ' + (st.categoryNames[f.category] || f.category) : ''].filter(Boolean).join(', ');
    function targetEditor(d) { const inputs = d.months.map((m) => [m.month, h('input', { type: 'number', min: 0, step: 1, value: m.targetPaise != null ? m.targetPaise / 100 : '', placeholder: String(m.scheduledPaise / 100), style: 'width:110px' })]);
      const tm = h('p', { class: 'msg', role: 'status' });
      return h('details', { class: 'card', style: 'margin-top:12px' }, h('summary', {}, 'Set monthly collection targets (empty = the dues on the calendar)'), h('div', { class: 'chips', style: 'margin-top:8px' }, inputs.map(([m, i]) => h('label', { class: 'f' }, monthLabel(m), i))),
        h('button', { class: 'b p', type: 'button', style: 'margin-top:8px', onclick: async () => { tm.className = 'msg'; tm.textContent = 'Saving.'; try { await call('targetsSave', { targets: Object.fromEntries(inputs.map(([m, i]) => [m, i.value === '' ? '' : Number(i.value)])) }); tm.className = 'msg ok'; tm.textContent = 'Targets saved.'; load(); } catch (e) { tm.className = 'msg bad'; tm.textContent = errText(e); } } }, 'Save targets'), tm); }
    view.replaceChildren(h('div', { class: 'bar' }, h('label', { class: 'f' }, 'Academic year', yearSel()),
      h('label', { class: 'f' }, 'Period', h('select', { onchange: (e) => { f.preset = e.target.value; filters.aPreset = f.preset; custom.style.display = f.preset === 'custom' ? 'contents' : 'none'; if (f.preset !== 'custom') load(); } }, [['today', 'Daily (today)'], ['week', 'Weekly'], ['month', 'Monthly'], ['quarter', 'Quarterly'], ['half', 'Half-yearly'], ['year', 'Annual (academic year)'], ['custom', 'Custom dates']].map(([k, l]) => h('option', { value: k, selected: k === f.preset }, l)))),
      custom, h('label', { class: 'f' }, 'Class', classSel),
      h('label', { class: 'f' }, 'Method', h('select', { onchange: (e) => { f.method = e.target.value; load(); } }, [['', 'All methods'], ...Object.entries(METHOD)].map(([v, l]) => h('option', { value: v }, l)))),
      h('label', { class: 'f' }, 'Fee category', h('select', { onchange: (e) => { f.category = e.target.value; load(); } }, [['', 'All categories'], ...st.categories.map((c) => [c, st.categoryNames[c] || c])].map(([v, l]) => h('option', { value: v }, l))))), out);
    load();
  }
  const dayNumC = (d) => Math.floor(Date.parse(d + 'T00:00:00Z') / 86400000);
  let logoCache = null; const brandLogo = async () => { if (!logoCache) { try { const r = await call('report', { kind: 'daily', date: st.today }); logoCache = { logo: r.logo || '' }; } catch { logoCache = { logo: '' }; } } return logoCache; };

  // ---------- Forecasts (L001 to L008) ----------
  async function forecasts(simIn) {
    const sim = simIn && typeof simIn === 'object' && 'increasePct' in simIn ? simIn : { increasePct: 0, enrolmentPct: 0 };
    loading(); let d; try { d = await call('forecast', { yearId: filters.yearId, sim }); } catch (e) { failBox(e, () => forecasts(sim)); return; }
    const a = d.assumptions; const kp = (n, v, sub) => h('div', { class: 'kpi' }, h('div', { class: 'n' }, n), h('div', { class: 'v' }, v), sub ? h('div', { class: 's' }, sub) : null);
    const range = (lo, hi) => (lo == null ? 'not enough history' : money(lo) + ' to ' + money(hi));
    const nm = d.nextMonth; const q = d.quarter; const y = d.year;
    const cards = h('div', { class: 'kpis' }, kp('Next month' + (nm ? ' (' + monthLabel(nm.month) + ')' : ''), nm ? money(nm.expectedPaise) : 'N/A', nm ? range(nm.lowPaise, nm.highPaise) + '; dues ' + money(nm.duePaise) : ''),
      kp('Next 3 months', q.expectedPaise == null ? 'N/A' : money(q.expectedPaise), 'dues on the calendar ' + money(q.duePaise)), kp('Year projection (' + d.year.label + ')', y.projectedPaise == null ? 'N/A' : money(y.projectedPaise), range(y.lowPaise, y.highPaise)),
      kp('Left unpaid at year end', y.endOutstandingPaise == null ? 'N/A' : money(y.endOutstandingPaise), 'collected so far ' + money(y.collectedSoFarPaise)));
    const labels = d.months.map((m) => monthLabel(m.month));
    const fc = wrapChart('Forecast with low and high range', linesChart(labels, [{ name: 'Dues on calendar', color: T.sky, values: d.months.map((m) => m.duePaise) }, { name: 'Expected', color: T.champagne, values: d.months.map((m) => m.expectedPaise) },
      { name: 'Low', color: T.ruby, dash: true, values: d.months.map((m) => m.lowPaise) }, { name: 'High', color: T.emerald, dash: true, values: d.months.map((m) => m.highPaise) }]),
      dataTable(['Month', 'Dues', 'Expected', 'Low', 'High'], d.months.map((m) => [monthLabel(m.month), money(m.duePaise), money(m.expectedPaise), money(m.lowPaise), money(m.highPaise)])), 'fee-forecast');
    const of = a.outflow;
    const cash = h('div', { class: 'card' }, h('h5', {}, 'Cash flow (expected money in and out)'), of.totalPaise == null ? h('p', { class: 'mut' }, 'No salary or expense records yet, so money going out is unknown. Add them in Payroll and Expenses.') :
      h('p', { class: 'mut' }, 'Out each month: about ' + money(of.totalPaise) + ' (salaries ' + money(of.salariesPaise) + ' from ' + (of.salaryMonths.join(', ') || 'no months') + '; expenses ' + money(of.expensesPaise) + ' from ' + (of.expenseMonths.join(', ') || 'no months') + ').'),
      dataTable(['Month', 'Expected in', 'Expected out', 'Net', 'Running total'], d.months.map((m) => [monthLabel(m.month), money(m.expectedPaise), money(m.outflowPaise), money(m.netPaise), money(m.cumulativePaise)])));
    const shortCard = h('div', { class: 'card' }, h('h5', {}, 'Shortfall against target'), dataTable(['Month', 'Target (or dues)', 'Expected', 'Shortfall'], d.months.map((m) => [monthLabel(m.month), money(m.targetPaise), money(m.expectedPaise), money(m.shortfallPaise)])));
    const lv = { ok: ['ok', 'OK'], watch: ['warn', 'Watch'], high: ['bad', 'High'] };
    const risks = h('div', { class: 'card' }, h('h5', {}, 'Risk indicators'), h('div', { class: 'kpis' }, d.risks.map((r) => h('div', { class: 'kpi' }, h('div', { class: 'n' }, r.label), h('div', { class: 'v' }, h('span', { class: 'pill ' + lv[r.level][0] }, lv[r.level][1])), h('div', { class: 's' }, r.note)))));
    const inc = h('input', { type: 'number', min: -50, max: 100, step: 1, value: sim.increasePct, style: 'width:90px' }); const enr = h('input', { type: 'number', min: -50, max: 100, step: 1, value: sim.enrolmentPct, style: 'width:90px' });
    const ny = d.nextYear;
    const nextYear = h('div', { class: 'card' }, h('h5', {}, 'Next year: enrolment and fee increase simulator'),
      h('div', { class: 'chips' }, h('label', { class: 'f' }, 'Fee increase %', inc), h('label', { class: 'f' }, 'Enrolment change %', enr), h('button', { class: 'b p', type: 'button', onclick: () => forecasts({ increasePct: Number(inc.value), enrolmentPct: Number(enr.value) }) }, 'Recalculate')),
      h('p', {}, 'With ' + ny.students + ' students and ' + (ny.increasePct >= 0 ? '+' : '') + ny.increasePct + '% fees: billed about ' + money(ny.billedPaise) + ' (this year ' + money(ny.thisYearBilledPaise) + '; the increase adds ' + money(ny.extraFromIncreasePaise) + ').'
        + (ny.collectedPaise == null ? '' : ' At this year\'s collection efficiency (' + pct(ny.efficiencyPct) + ') about ' + money(ny.collectedPaise) + ' would be collected.')),
      dataTable(['Class', 'Students now', 'Billed per student', 'Students next year', 'Billed next year', 'Likely collected'], ny.classes.map((c) => [c.name, c.students, money(c.perStudentPaise), c.nextStudents, money(c.nextBilledPaise), money(c.nextCollectedPaise)])));
    const assumptions = h('div', { class: 'card' }, h('h5', {}, 'How this is worked out'), h('p', {}, a.note),
      a.enough ? h('p', { class: 'mut' }, 'On-time rate ' + pct(a.onTimeRate * 100) + ' (from ' + a.onTimeMonths + ' finished months; range ' + pct(a.bands.onTime[0] * 100) + ' to ' + pct(a.bands.onTime[1] * 100) + '). Monthly late recovery ' + pct(a.lateRecoveryRate * 100) + ' (from ' + a.lateMonths + ' months; range ' + pct(a.bands.late[0] * 100) + ' to ' + pct(a.bands.late[1] * 100) + ').') : null,
      h('p', { class: 'mut' }, 'Forecasts are projections from your own records, not promises. Actual collections are always shown separately in Analytics.'));
    const exportPdf = async () => { const logo = await logoJpeg((await brandLogo()).logo); saveBlob(new Blob([buildPdf({ centre: schoolName, title: 'Fee forecast (projection, not a promise)', period: 'Academic year ' + d.year.label, generatedAt: istNow(),
      kpis: [{ name: 'Next month', value: nm ? money(nm.expectedPaise) : 'N/A' }, { name: 'Next 3 months', value: money(q.expectedPaise) }, { name: 'Year projection', value: money(y.projectedPaise) }, { name: 'Unpaid at year end', value: money(y.endOutstandingPaise) }],
      sections: [...(logo ? [{ title: schoolName, image: logo }] : []), { title: 'Forecast', note: a.note, image: await svgJpeg(fc.querySelector('svg')), head: ['Month', 'Dues', 'Expected', 'Low', 'High'], rows: d.months.map((m) => [monthLabel(m.month), money(m.duePaise), money(m.expectedPaise), money(m.lowPaise), money(m.highPaise)]) },
        { title: 'Cash flow', head: ['Month', 'In', 'Out', 'Net', 'Running total'], rows: d.months.map((m) => [monthLabel(m.month), money(m.expectedPaise), money(m.outflowPaise), money(m.netPaise), money(m.cumulativePaise)]) },
        { title: 'Risk indicators', head: ['Sign', 'Level', 'Detail'], rows: d.risks.map((r) => [r.label, lv[r.level][1], r.note]) },
        { title: 'Next year', head: ['Class', 'Students', 'Billed next year'], rows: ny.classes.map((c) => [c.name, String(c.nextStudents), money(c.nextBilledPaise)]) }] })], { type: 'application/pdf' }), 'fee-forecast-' + d.year.label + '.pdf'); };
    view.replaceChildren(h('div', { class: 'bar' }, h('label', { class: 'f' }, 'Academic year', yearSel()), h('span', { class: 'pill warn' }, 'Projection - not a promise'), h('span', { style: 'margin-left:auto' }), h('button', { class: 'b', type: 'button', onclick: exportPdf }, 'PDF')),
      cards, h('div', { class: 'grid2' }, fc, risks), h('div', { class: 'grid2' }, cash, shortCard), nextYear, assumptions);
  }

  // ---------- Reports (M001 to M008) ----------
  async function reports() {
    const rmsg = h('p', { class: 'msg', role: 'status' }); const out = h('div', {});
    const kind = h('select', { onchange: () => opts() }, [['daily', 'Daily collection report'], ['monthly', 'Monthly report'], ['annual', 'Annual report'], ['methods', 'Payment methods and gateway report'], ['students', 'Student fee report'], ['classes', 'Class and section report']].map(([v, l]) => h('option', { value: v }, l)));
    const date = h('input', { type: 'date', value: st.today, max: st.today }); const month = h('input', { type: 'month', value: st.today.slice(0, 7) }); const from = h('input', { type: 'date', value: st.today.slice(0, 8) + '01' }); const to = h('input', { type: 'date', value: st.today });
    const optBox = h('span', { style: 'display:contents' });
    function opts() { optBox.replaceChildren(...(kind.value === 'daily' ? [h('label', { class: 'f' }, 'Date', date)] : kind.value === 'monthly' ? [h('label', { class: 'f' }, 'Month', month)] : kind.value === 'methods' ? [h('label', { class: 'f' }, 'From', from), h('label', { class: 'f' }, 'To', to)] : [h('label', { class: 'f' }, 'Academic year', yearSel())])); }
    async function make() {
      rmsg.className = 'msg'; rmsg.textContent = 'Making the report.'; out.replaceChildren();
      try {
        const k = kind.value; let rep;
        if (k === 'students') { const d = await call('students', { yearId: filters.yearId }); rep = { title: 'Student fee report', period: 'Academic year ' + d.year.label, sheets: [{ name: 'Students', head: ['Admission no', 'Student', 'Class', 'Section', 'Billed (₹)', 'Paid (₹)', 'Balance (₹)', 'Overdue (₹)', 'Advance (₹)', 'Status', 'Next due'],
          rows: d.rows.map((r) => [r.admissionNo, r.name, r.className, r.sectionName, r.netPaise / 100, r.paidPaise / 100, r.balancePaise / 100, r.overduePaise / 100, r.advancePaise / 100, STATUS[r.status] || r.status, r.nextDueOn ? dmy(r.nextDueOn) : '']) }],
          kpis: [['Students', String(d.rows.length)], ['Billed', money(d.rows.reduce((t, r) => t + r.netPaise, 0))], ['Paid', money(d.rows.reduce((t, r) => t + r.paidPaise, 0))], ['Balance', money(d.rows.reduce((t, r) => t + r.balancePaise, 0))]] }; }
        else if (k === 'classes') { const d = await call('classes', { yearId: filters.yearId }); const rows = d.classes.flatMap((c) => [c, ...c.sections.map((x) => ({ ...x, name: c.name + ' - ' + x.name }))]);
          rep = { title: 'Class and section report', period: 'Academic year ' + d.year.label, sheets: [{ name: 'Classes', head: ['Class / section', 'Students', 'Billed (₹)', 'Collected (₹)', 'Outstanding (₹)', 'Overdue (₹)', 'Efficiency %', 'Fully paid', 'Partly paid', 'Unpaid'],
            rows: rows.map((c) => [c.name, c.students, c.billedPaise / 100, c.collectedPaise / 100, c.outstandingPaise / 100, c.overduePaise / 100, c.efficiency ?? '', c.full, c.partial, c.unpaid]) }],
            kpis: [['Classes', String(d.classes.length)], ['Billed', money(d.classes.reduce((t, c) => t + c.billedPaise, 0))], ['Collected', money(d.classes.reduce((t, c) => t + c.collectedPaise, 0))], ['Outstanding', money(d.classes.reduce((t, c) => t + c.outstandingPaise, 0))]] }; }
        else {
          const d = await call('report', { kind: k, date: date.value, month: month.value, yearId: filters.yearId, from: from.value, to: to.value }); logoCache = { logo: d.logo || '' }; const t = d.totals;
          const title = { daily: 'Daily collection report', monthly: 'Monthly collection report', annual: 'Annual fee report', methods: 'Payment methods and gateway report' }[k];
          const sheets = [{ name: 'Summary', head: ['Item', 'Amount (₹)'], rows: [['Collected (gross)', t.grossPaise / 100], ['Refunds', t.refundsPaise / 100], ['Net collected', t.netPaise / 100], ['Cheques waiting to clear', t.pendingPaise / 100], ['Reversed', t.reversedPaise / 100], ['Razorpay fees', t.gatewayFeePaise / 100], ['GST on Razorpay fees', t.gatewayTaxPaise / 100]] },
            { name: 'By method', head: ['Method', 'Payments', 'Amount (₹)'], rows: d.byMethod.map((x) => [METHOD[x.key] || x.key, x.count, x.paise / 100]) }];
          if (k !== 'methods') sheets.push({ name: 'By person', head: ['Received by', 'Payments', 'Amount (₹)'], rows: d.byPerson.map((x) => [x.key, x.count, x.paise / 100]) }, { name: 'By class', head: ['Class', 'Payments', 'Amount (₹)'], rows: d.byClass.map((x) => [x.key, x.count, x.paise / 100]) },
            { name: 'By category', head: ['Fee category', 'Amount (₹)'], rows: d.byCategory.map((x) => [x.key, x.paise / 100]) });
          if (k === 'annual') sheets.push({ name: 'By month', head: ['Month', 'Collected (₹)'], rows: d.byMonth.map((x) => [monthLabel(x.key), x.paise / 100]) });
          if (k === 'monthly') sheets.push({ name: 'By day', head: ['Date', 'Payments', 'Amount (₹)'], rows: d.byDay.map((x) => [dmy(x.key), x.count, x.paise / 100]) });
          sheets.push({ name: 'Receipts', head: ['Date', 'Receipt', 'Student', 'Class', 'Method', 'Amount (₹)', 'Status', 'Reference', 'Received by'], rows: d.rows.map((r) => [dmy(r.date), r.receiptNo, r.student, r.className, METHOD[r.method] || r.method, r.paise / 100, r.status, r.ref, r.by]) });
          if (d.refunds.length) sheets.push({ name: 'Refunds', head: ['Date', 'Credit note', 'Against receipt', 'Student', 'Amount (₹)', 'Reason'], rows: d.refunds.map((r) => [dmy(r.date), r.creditNoteNo, r.receiptNo, r.student, r.paise / 100, r.reason]) });
          rep = { title, period: k === 'daily' ? dmy(d.from) : k === 'monthly' ? monthLabel(d.from.slice(0, 7)) : k === 'annual' ? 'Academic year ' + d.yearLabel : dmy(d.from) + ' to ' + dmy(d.to), sheets,
            kpis: [['Net collected', money(t.netPaise)], ['Payments', String(t.count)], ['Refunds', money(t.refundsPaise)], ['Razorpay fees + GST', money(t.gatewayFeePaise + t.gatewayTaxPaise)]], extraKpis: d.year ? [['Billed this year', money(d.year.billedPaise)], ['Outstanding', money(d.year.outstandingPaise)]] : [],
            chart: d.byMethod.length ? donut(d.byMethod.map((x, i) => ({ label: METHOD[x.key] || x.key, value: x.paise, text: short(x.paise), color: SERIES[i % SERIES.length] })), { center: short(t.grossPaise) }) : null };
        }
        showReport(rep); rmsg.textContent = '';
      } catch (e) { rmsg.className = 'msg bad'; rmsg.textContent = errText(e); }
    }
    function showReport(rep) {
      const money2 = (h0, v) => (/\(₹\)/.test(h0) && typeof v === 'number' ? money(Math.round(v * 100)) : v);
      const pdf = async () => { const logo = await logoJpeg((await brandLogo()).logo); const sections = [...(logo ? [{ title: schoolName, image: logo }] : [])];
        if (rep.chart) sections.push({ title: 'Payment methods', image: await svgJpeg(rep.chart) });
        for (const sh of rep.sheets) sections.push({ title: sh.name, head: sh.head.map((x) => x.replace(' (₹)', '')), rows: sh.rows.map((r) => r.map((v, i) => String(money2(sh.head[i], v) ?? ''))) });
        saveBlob(new Blob([buildPdf({ centre: schoolName, title: rep.title, period: rep.period, generatedAt: istNow(), kpis: [...rep.kpis, ...(rep.extraKpis || [])].map(([n, v]) => ({ name: n, value: v })), sections })], { type: 'application/pdf' }), fileSafe(rep.title + ' ' + rep.period) + '.pdf'); };
      const xlsx = () => saveBlob(new Blob([buildXlsx(rep.sheets.map((sh) => ({ ...sh, title: [schoolName + ' - ' + rep.title, rep.period + ' - generated ' + istNow()] })))], { type: XLSX_MIME }), fileSafe(rep.title + ' ' + rep.period) + '.xlsx');
      const csv = () => { const sh = rep.sheets[rep.sheets.length - 1].name === 'Refunds' ? rep.sheets[rep.sheets.length - 2] : rep.sheets[rep.sheets.length - 1]; saveBlob(new Blob([csvText(sh.head, sh.rows)], { type: 'text/csv' }), fileSafe(rep.title + ' ' + rep.period) + '.csv'); };
      out.replaceChildren(h('div', { class: 'card' }, h('h5', {}, h('span', {}, rep.title + ' - ' + rep.period), h('span', { class: 'acts' }, h('button', { class: 'b', type: 'button', onclick: pdf }, 'PDF'), h('button', { class: 'b', type: 'button', onclick: xlsx }, 'Excel'), h('button', { class: 'b', type: 'button', onclick: csv }, 'CSV'),
        rep.chart ? h('button', { class: 'b', type: 'button', onclick: () => svgToPng(rep.chart, rep.title + ' ' + rep.period) }, 'PNG') : null)),
        h('div', { class: 'kpis' }, [...rep.kpis, ...(rep.extraKpis || [])].map(([n, v]) => h('div', { class: 'kpi' }, h('div', { class: 'n' }, n), h('div', { class: 'v' }, v)))),
        rep.chart ? h('div', { style: 'max-width:520px;margin-top:10px' }, rep.chart) : null,
        rep.sheets.map((sh) => h('details', { open: sh === rep.sheets[0] }, h('summary', {}, sh.name + ' (' + sh.rows.length + ')'), dataTable(sh.head.map((x) => x.replace(' (₹)', '')), sh.rows.slice(0, 300).map((r) => r.map((v, i) => money2(sh.head[i], v))))))));
    }
    view.replaceChildren(h('div', { class: 'bar' }, h('label', { class: 'f' }, 'Report', kind), optBox, h('button', { class: 'b p', type: 'button', onclick: make }, 'Make report')), rmsg, out,
      h('p', { class: 'mut' }, 'Every report carries the school name and logo, the dates, when it was made and its totals. Excel and CSV files are protected against formula tricks. Charts on every tab also download as PNG.'));
    opts();
  }

  // ---------- Income and expenses (N001 to N008) ----------
  async function income() {
    const year = st.years.find((y) => y.id === filters.yearId) || st.years[0]; const f = { preset: 'year', from: '', to: '' }; const out = h('div', {}); const imsg = h('p', { class: 'msg', role: 'status' });
    const custom = h('span', { style: 'display:none' }, h('label', { class: 'f' }, 'From', h('input', { type: 'date', onchange: (e) => { f.from = e.target.value; } })), h('label', { class: 'f' }, 'To', h('input', { type: 'date', onchange: (e) => { f.to = e.target.value; } })), h('button', { class: 'b', type: 'button', onclick: () => load() }, 'Apply'));
    async function load() {
      out.replaceChildren(h('div', { class: 'skel' })); const [a, b] = f.preset === 'custom' ? [f.from, f.to] : presetRange(f.preset, st.today, year);
      let d; try { d = await call('profit', { yearId: filters.yearId, from: a, to: b }); } catch (e) { out.replaceChildren(h('p', { class: 'msg bad' }, errText(e))); return; } const t = d.totals;
      const kp = (n, v, sub, bad) => h('div', { class: 'kpi' }, h('div', { class: 'n' }, n), h('div', { class: 'v', style: bad ? 'color:' + T.ruby : '' }, v), sub ? h('div', { class: 's' }, sub) : null);
      const cards = h('div', { class: 'kpis' }, kp('Fees received', money(t.feesReceivedPaise), 'cash, by payment date'), kp('Refunds and Razorpay charges', money(t.refundsPaise + t.gatewayChargesPaise), 'refunds ' + money(t.refundsPaise) + ', Razorpay ' + money(t.gatewayChargesPaise)),
        kp('Other income', money(t.otherIncomePaise || 0), 'not student fees'), kp('Money in (net)', money(t.cashInPaise), 'fees and other income, after refunds'), kp('Fees billed for these months', money(t.recognisedPaise), 'what fell due (not cash)'),
        kp('Teaching salaries', money(t.teachingSalaryPaise)), kp('Non-teaching salaries', money(t.otherSalaryPaise)), kp('Other expenses', money(t.expensesPaise), t.pendingExpensesPaise ? money(t.pendingExpensesPaise) + ' waiting for approval, not counted' : ''),
        kp(t.surplusPaise >= 0 ? 'Cash surplus' : 'Cash deficit', money(Math.abs(t.surplusPaise)), 'money in minus salaries and expenses', t.surplusPaise < 0));
      const labels = d.months.map((m) => monthLabel(m.month));
      const c1 = wrapChart('Money in vs money out by month', barsChart(d.months.map((m) => ({ label: monthLabel(m.month), values: [m.cashInPaise, m.outPaise] })), [{ name: 'Money in', color: T.emerald }, { name: 'Money out', color: T.ruby }]),
        dataTable(['Month', 'Fees received', 'Refunds', 'Razorpay', 'Money in', 'Teaching pay', 'Other pay', 'Expenses', 'Surplus', 'Running total'], d.months.map((m) => [monthLabel(m.month), money(m.feesReceivedPaise), money(m.refundsPaise), money(m.gatewayChargesPaise), money(m.cashInPaise), money(m.teachingSalaryPaise), money(m.otherSalaryPaise), money(m.expensesPaise), money(m.surplusPaise), money(m.cumulativePaise)])), 'income-vs-expenses');
      const c2 = wrapChart('Running cash surplus', linesChart(labels, [{ name: 'Running total', color: T.champagne, values: d.months.map((m) => m.cumulativePaise) }]), dataTable(['Month', 'Running total'], d.months.map((m) => [monthLabel(m.month), money(m.cumulativePaise)])), 'cash-surplus');
      const cParts = d.categories.map((c, i) => ({ label: c.category, value: c.paise, text: short(c.paise), color: SERIES[i % SERIES.length] }));
      const c3 = wrapChart('Expenses by category', donut(cParts.slice(0, 8), { center: short(t.expensesPaise) }), dataTable(['Category', 'Amount'], d.categories.map((c) => [c.category, money(c.paise)])), 'expense-categories');
      const bud = h('div', { class: 'card' }, h('h5', {}, 'Budget vs actual'), d.budget.length ? dataTable(['Month', 'Category', 'Budget', 'Spent', 'Left', 'Used'], d.budget.map((x) => [monthLabel(x.month), x.category, money(x.budgetPaise), money(x.actualPaise), money(x.variancePaise), pct(x.usedPct)])) : h('p', { class: 'mut' }, 'No budgets for these months. Add them on the Budgets page.'));
      const notes = h('p', { class: 'mut' }, 'Money in is fees actually received, minus refunds and Razorpay charges; "fees billed" is what fell due and is not cash. Salaries count by pay month from the Payroll records.' + (t.excludedSalaryLikePaise ? ' ' + money(t.excludedSalaryLikePaise) + ' of expenses named like salaries were left out because payroll already covers those months, so nothing is counted twice.' : ''));
      const pdf = async () => { const logo = await logoJpeg((await brandLogo()).logo); saveBlob(new Blob([buildPdf({ centre: schoolName, title: 'Income and expenses', period: dmy(d.from) + ' to ' + dmy(d.to), generatedAt: istNow(),
        kpis: [{ name: 'Money in', value: money(t.cashInPaise) }, { name: 'Salaries', value: money(t.teachingSalaryPaise + t.otherSalaryPaise) }, { name: 'Expenses', value: money(t.expensesPaise) }, { name: t.surplusPaise >= 0 ? 'Surplus' : 'Deficit', value: money(Math.abs(t.surplusPaise)) }],
        sections: [...(logo ? [{ title: schoolName, image: logo }] : []), { title: 'By month', note: notes.textContent, image: await svgJpeg(c1.querySelector('svg')), head: ['Month', 'In', 'Teaching', 'Other pay', 'Expenses', 'Surplus'], rows: d.months.map((m) => [monthLabel(m.month), money(m.cashInPaise), money(m.teachingSalaryPaise), money(m.otherSalaryPaise), money(m.expensesPaise), money(m.surplusPaise)]) },
          { title: 'Expenses by category', head: ['Category', 'Amount'], rows: d.categories.map((c) => [c.category, money(c.paise)]) }, { title: 'Budget vs actual', head: ['Month', 'Category', 'Budget', 'Spent', 'Left'], rows: d.budget.map((x) => [monthLabel(x.month), x.category, money(x.budgetPaise), money(x.actualPaise), money(x.variancePaise)]) }] })], { type: 'application/pdf' }), 'income-and-expenses-' + d.from + '-to-' + d.to + '.pdf'); };
      const xlsx = () => saveBlob(new Blob([buildXlsx([{ name: 'By month', title: [schoolName + ' - Income and expenses', dmy(d.from) + ' to ' + dmy(d.to)], head: ['Month', 'Fees received (₹)', 'Refunds (₹)', 'Razorpay (₹)', 'Money in (₹)', 'Billed due (₹)', 'Teaching pay (₹)', 'Other pay (₹)', 'Expenses (₹)', 'Surplus (₹)', 'Running total (₹)'],
        rows: d.months.map((m) => [monthLabel(m.month), m.feesReceivedPaise / 100, m.refundsPaise / 100, m.gatewayChargesPaise / 100, m.cashInPaise / 100, m.recognisedPaise / 100, m.teachingSalaryPaise / 100, m.otherSalaryPaise / 100, m.expensesPaise / 100, m.surplusPaise / 100, m.cumulativePaise / 100]) },
        { name: 'Expense categories', head: ['Category', 'Amount (₹)'], rows: d.categories.map((c) => [c.category, c.paise / 100]) }, { name: 'Budget vs actual', head: ['Month', 'Category', 'Budget (₹)', 'Spent (₹)', 'Left (₹)'], rows: d.budget.map((x) => [x.month, x.category, x.budgetPaise / 100, x.actualPaise / 100, x.variancePaise / 100]) }])], { type: XLSX_MIME }), 'income-and-expenses-' + d.from + '-to-' + d.to + '.xlsx');
      out.replaceChildren(h('div', { class: 'chips', style: 'margin:6px 0' }, h('button', { class: 'b', type: 'button', onclick: pdf }, 'PDF'), h('button', { class: 'b', type: 'button', onclick: xlsx }, 'Excel')), cards, h('div', { class: 'grid2' }, c1, c2, c3, bud), notes, st.canWrite ? await payForm() : null);
    }
    async function payForm() {
      let list = []; try { list = (await call('staffList')).staff.filter((x) => !x.teaching); } catch { list = []; }
      const who = h('select', {}, h('option', { value: '' }, 'Choose a staff member'), list.map((x) => h('option', { value: x.id }, x.name + ' (' + x.role + ')'))); const mon = h('input', { type: 'month', value: st.today.slice(0, 7) });
      const n = () => h('input', { type: 'number', min: 0, step: 1, value: 0, style: 'width:110px' }); const basic = n(); const allow = n(); const ded = n(); const paid = h('input', { type: 'date' });
      return h('details', { class: 'card', style: 'margin-top:10px' }, h('summary', {}, 'Record a non-teaching staff salary (clerk, peon, driver, office)'), list.length ? h('div', { class: 'chips', style: 'margin-top:6px' }, h('label', { class: 'f' }, 'Staff', who), h('label', { class: 'f' }, 'Month', mon), h('label', { class: 'f' }, 'Basic (Rs)', basic), h('label', { class: 'f' }, 'Allowances (Rs)', allow), h('label', { class: 'f' }, 'Deductions (Rs)', ded), h('label', { class: 'f' }, 'Paid on', paid),
        h('button', { class: 'b p', type: 'button', onclick: async () => { try { await call('payrollSave', { staffId: who.value, month: mon.value, basic: Number(basic.value), allowances: Number(allow.value), deductions: Number(ded.value), paidOn: paid.value }); imsg.className = 'msg ok'; imsg.textContent = 'Salary saved. Saving the same person and month again replaces it.'; load(); } catch (e) { imsg.className = 'msg bad'; imsg.textContent = errText(e); } } }, 'Save salary'))
        : h('p', { class: 'mut' }, 'No non-teaching staff yet. Add them on the Staff directory page or give them a staff login.'), imsg);
    }
    view.replaceChildren(h('div', { class: 'bar' }, h('label', { class: 'f' }, 'Academic year', yearSel()), h('label', { class: 'f' }, 'Period', h('select', { onchange: (e) => { f.preset = e.target.value; custom.style.display = f.preset === 'custom' ? 'contents' : 'none'; if (f.preset !== 'custom') load(); } },
      [['year', 'Academic year'], ['month', 'This month'], ['quarter', 'This quarter'], ['half', 'This half-year'], ['custom', 'Custom dates']].map(([k, l]) => h('option', { value: k }, l)))), custom), imsg, out);
    load();
  }

  // ---------- Approvals (O004, O005) ----------
  async function approvals() {
    loading(); let d; let pm; try { [d, pm] = await Promise.all([call('pendingApprovals'), call('permissions')]); } catch (e) { failBox(e, approvals); return; } const amsg = h('p', { class: 'msg', role: 'status' });
    const canApprove = st.canWrite || (pm.twoPerson && st.role === 'principal');
    const decide = async (r, approve) => { try { const note = approve ? '' : prompt('Why is it rejected?') || '';
      if (r.kind === 'adjustment') await call('adjustDecide', { id: r.id, approve, note });
      else if (r.kind === 'writeoff') await call('writeoffDecide', { id: r.id, approve, note });
      else if (r.kind === 'discount') await call('discountDecide', { id: r.id, approve, note });
      else { const data = { refundId: r.id, approve, note }; if (approve) { const how = prompt('If this is not a Razorpay refund: how is the money paid back? (cash, bank, upi or cheque)', 'cash'); if (how === null) return; data.paidBy = how.trim().toLowerCase(); if (data.paidBy !== 'cash') { const ref = prompt('Reference of the money paid back:'); if (!ref) return; data.reference = ref; } } await call('refundDecide', data); }
      amsg.className = 'msg ok'; amsg.textContent = approve ? 'Approved.' : 'Rejected.'; approvals(); } catch (e) { amsg.className = 'msg bad'; amsg.textContent = errText(e); } };
    const K = { adjustment: 'Bill change', refund: 'Refund', writeoff: 'Write-off', discount: 'Discount' };
    view.replaceChildren(h('p', { class: 'mut' }, pm.twoPerson ? 'Two-person approval is ON: nobody approves their own request. The owner\'s requests are approved by the principal; everyone else\'s by the owner.' : 'The fee office and principal ask; the owner approves. Turn on two-person approval in Audit & control for stricter separation.'), amsg,
      d.rows.length ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Asked', 'Kind', 'Student', 'Amount', 'What and why', 'Asked by', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, d.rows.map((r) => h('tr', {}, h('td', {}, r.at ? new Date(r.at).toLocaleString('en-IN') : '-'), h('td', {}, K[r.kind]), h('td', {}, r.name), h('td', { class: 'r' }, r.paise == null ? '-' : money(r.paise)), h('td', {}, r.what), h('td', { class: 'mut' }, r.by),
          h('td', {}, r.mine && pm.twoPerson ? h('span', { class: 'mut' }, 'Your request - someone else approves') : canApprove ? h('span', { class: 'chips' }, h('button', { class: 'b p', type: 'button', onclick: () => decide(r, true) }, 'Approve'), h('button', { class: 'b', type: 'button', onclick: () => decide(r, false) }, 'Reject')) : h('span', { class: 'mut' }, 'Waiting'))))))) : h('p', { class: 'msg ok' }, 'Nothing waiting for approval.'));
  }

  // ---------- Audit and control (O001, O002, O003, O006, O007) ----------
  async function control() {
    loading(); let pm; try { pm = await call('permissions'); } catch (e) { failBox(e, control); return; } const cmsg = h('p', { class: 'msg', role: 'status' });
    const recBox = h('div', {}); const audBox = h('div', {});
    const runRec = async () => { recBox.replaceChildren(h('p', { class: 'mut' }, 'Checking every bill, payment, receipt and refund.')); try { const r = await call('reconcile', { yearId: filters.yearId });
      recBox.replaceChildren(h('p', { class: 'msg ' + (r.ok ? 'ok' : 'bad') }, r.ok ? 'Everything matches for ' + r.year.label + '.' : 'Some figures do not match. Details below; "Rebuild all ledgers" in Settings fixes stored totals.'),
        h('ul', {}, r.checks.map((c) => h('li', { style: 'margin:4px 0' }, (c.ok ? '\u2713 ' : '\u2715 ') + c.label + (c.ok ? '' : ' (' + c.count + ')'), !c.ok && c.details.length ? h('div', { class: 'mut' }, c.details.join(', ')) : null)))); }
      catch (e) { recBox.replaceChildren(h('p', { class: 'msg bad' }, errText(e))); } };
    const from = h('input', { type: 'date', value: presetRange('month', st.today, st.years[0])[0] }); const to = h('input', { type: 'date', value: st.today }); const q = h('input', { type: 'search', placeholder: 'Search: student, receipt, action' });
    let last = null;
    const runAud = async () => { audBox.replaceChildren(h('p', { class: 'mut' }, 'Loading.')); try { last = await call('audit', { from: from.value, to: to.value, q: q.value });
      audBox.replaceChildren(last.rows.length ? dataTable(['When', 'Action', 'By', 'Role', 'Detail'], last.rows.slice(0, 500).map((x) => [new Date(x.at).toLocaleString('en-IN'), x.what, x.email || '-', x.role || '-', x.detail])) : h('p', { class: 'mut' }, 'No finance actions in these dates.'), last.more ? h('p', { class: 'mut' }, 'Showing the first 3000. Narrow the dates.') : null); }
      catch (e) { audBox.replaceChildren(h('p', { class: 'msg bad' }, errText(e))); } };
    const exportAud = () => { if (!last) return; saveBlob(new Blob([csvText(['When (UTC)', 'Action', 'By', 'Role', 'Detail'], last.rows.map((x) => [x.at, x.what, x.email, x.role, x.detail]))], { type: 'text/csv' }), 'finance-audit-' + last.from + '-to-' + last.to + '.csv'); };
    const two = h('input', { type: 'checkbox', checked: pm.twoPerson, disabled: !st.canWrite, onchange: async (e) => { const el = e.target; const on = el.checked; try { await call('approvalsSave', { twoPerson: on }); pm.twoPerson = on; cmsg.className = 'msg ok'; cmsg.textContent = on ? 'Two-person approval is on.' : 'Two-person approval is off.'; } catch (er) { cmsg.className = 'msg bad'; cmsg.textContent = errText(er); el.checked = !on; } } });
    const RN = { owner: 'Owner', principal: 'Principal', accountant: 'Fee office', parent: 'Parent' };
    view.replaceChildren(cmsg,
      h('div', { class: 'card' }, h('h5', {}, 'Reconciliation'), h('p', { class: 'mut' }, 'Checks that stored balances match the payments, that every payment has a receipt, every refund a credit note and every paid online order its payment.'), h('button', { class: 'b p', type: 'button', onclick: runRec }, 'Run the checks'), recBox),
      h('div', { class: 'card', style: 'margin-top:10px' }, h('h5', {}, 'Audit trail'), h('div', { class: 'chips' }, h('label', { class: 'f' }, 'From', from), h('label', { class: 'f' }, 'To', to), h('label', { class: 'f', style: 'flex:1' }, 'Search', q), h('button', { class: 'b', type: 'button', onclick: runAud }, 'Show'), h('button', { class: 'b', type: 'button', onclick: exportAud }, 'CSV')),
        h('p', { class: 'mut' }, 'Every finance action is recorded by the server with who, when and what. Nobody can change or delete these entries; a correction is a new entry (a reversal, refund, write-off or adjustment), never an edit.'), audBox),
      h('div', { class: 'grid2' }, h('div', { class: 'card' }, h('h5', {}, 'Who can do what'), dataTable(['Action', 'Allowed'], pm.matrix.map((m) => [m.what, m.who.map((w) => RN[w] || w).join(', ')])),
          h('p', { class: 'mut' }, 'Principal access to fees: ' + (pm.principalFees ? 'on' : 'off') + ' (set in the principal access settings).')),
        h('div', { class: 'card' }, h('h5', {}, 'Approval rules'), h('label', {}, two, ' Two-person approval: nobody approves their own refund, write-off, discount or bill change'),
          h('h5', {}, 'People with finance access'), dataTable(['Name', 'Role'], pm.people.map((p) => [p.name, RN[p.role] || p.role])),
          h('p', { class: 'mut' }, 'School data stays separate: every request is checked on the server against this school\'s own member list, and the finance records cannot be read or written from a browser at all.'))));
    runAud();
  }

  // ---------- Outstanding (F001 to F010) ----------
  async function outstanding(extra) {
    const f = { kind: (extra && extra.kind) || 'all', classId: '', bucket: '', sort: 'score' }; const out = h('div', {}); const omsg = h('p', { class: 'msg', role: 'status' }); const picked = new Set();
    const canRec = ['owner', 'accountant'].includes(st.role);
    const BK = [['b1', '1-15 days'], ['b2', '16-30 days'], ['b3', '31-60 days'], ['b4', '61+ days']];
    const say = (ok, t) => { omsg.className = 'msg ' + (ok ? 'ok' : 'bad'); omsg.textContent = t; };
    async function load() {
      out.replaceChildren(h('div', { class: 'skel' })); let d; try { d = await call('outstanding', { yearId: filters.yearId, ...f }); } catch (e) { out.replaceChildren(h('p', { class: 'msg bad' }, errText(e))); return; }
      picked.clear(); const t = d.totals;
      const aging = h('div', { class: 'kpis' }, BK.map(([k, l]) => h('button', { class: 'kpi', type: 'button', onclick: () => { f.bucket = f.bucket === k ? '' : k; load(); }, style: f.bucket === k ? 'border-color:' + T.champagne : '' }, h('div', { class: 'n' }, 'Overdue ' + l), h('div', { class: 'v' }, money(t[k])), h('div', { class: 's' }, f.bucket === k ? 'filtered - click to clear' : 'click to filter'))));
      const fu = d.followUps.length ? h('div', { class: 'card', style: 'margin-top:10px' }, h('h5', {}, 'Follow-ups due (' + d.followUps.length + ')'), dataTable(['Student', 'Promised', 'By', 'Follow up', 'Note'], d.followUps.map((p) => [p.name, money(p.amountPaise), dmy(p.promisedOn), dmy(p.followUpOn), p.note]))) : null;
      const box = (r) => { const c = h('input', { type: 'checkbox', 'aria-label': 'Choose ' + r.name, onchange: (e) => { if (e.target.checked) picked.add(r.studentId); else picked.delete(r.studentId); } }); return c; };
      const all = h('input', { type: 'checkbox', 'aria-label': 'Choose all', onchange: (e) => { out.querySelectorAll('tbody input[type=checkbox]').forEach((c, i) => { c.checked = e.target.checked; if (e.target.checked) picked.add(d.rows[i].studentId); else picked.delete(d.rows[i].studentId); }); } });
      const act = (label, fn) => h('button', { class: 'b', type: 'button', style: 'font-size:.75em;padding:3px 7px', onclick: fn }, label);
      const promise = async (r) => { const a = prompt('Promised amount (Rs) for ' + r.name + ':', String(r.overduePaise / 100 || r.balancePaise / 100)); if (!a) return; const on = prompt('Promised date (YYYY-MM-DD):', st.today); if (!on) return; const note = prompt('Note (who promised, how):', '') || '';
        try { await call('promiseSave', { studentId: r.studentId, amount: Number(a), promisedOn: on.trim(), note }); say(true, 'Promise saved.'); load(); } catch (e) { say(false, errText(e)); } };
      const writeoff = async (r) => { let p; try { p = await call('student', { studentId: r.studentId }); } catch (e) { say(false, errText(e)); return; } const y = p.years.find((x) => x.yearId === d.year.id) || p.years[0]; const open = (y ? y.bills : []).filter((b) => b.balancePaise > 0);
        if (!open.length) { say(false, 'Nothing open to write off.'); return; } const pick = prompt('Which bill? Type its number:\n' + open.map((b, i) => (i + 1) + '. ' + b.name + ' - ' + money(b.balancePaise)).join('\n'), '1'); const b = open[Number(pick) - 1]; if (!b) return;
        const amt = prompt('Write off how much (Rs) of ' + money(b.balancePaise) + '?', String(b.balancePaise / 100)); if (!amt) return; const why = prompt('Why will this not be collected?'); if (!why) return;
        try { const x = await call('writeoffRequest', { studentId: r.studentId, billId: b.id, amount: Number(amt), reason: why, approveNow: st.canWrite }); say(true, x.status === 'approved' ? 'Written off.' : 'Write-off sent to the owner for approval.'); load(); } catch (e) { say(false, errText(e)); } };
      const table = d.rows.length ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, all), ['Student', 'Balance', 'Overdue', ...BK.map((x) => x[1]), 'Days late', 'Earlier years', 'Promise', 'Last reminder', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, d.rows.map((r) => h('tr', {}, h('td', {}, box(r)), h('td', {}, h('b', {}, r.name), h('div', { class: 'mut' }, r.className + (r.sectionName ? ' ' + r.sectionName : '') + (r.status === 'unpaid' ? ' - nothing paid' : r.status === 'partial' ? ' - part paid' : ''))), h('td', { class: 'r' }, money(r.balancePaise)), h('td', { class: 'r' }, money(r.overduePaise)),
          ...BK.map(([k]) => h('td', { class: 'r mut' }, r[k] ? short(r[k]) : '-')), h('td', { class: 'r' }, r.daysLate || '-'), h('td', { class: 'r' }, r.priorPaise ? money(r.priorPaise) : '-'),
          h('td', {}, r.promise ? money(r.promise.amountPaise) + ' by ' + dmy(r.promise.promisedOn) : '-'), h('td', { class: 'mut' }, r.lastReminder ? dmy(r.lastReminder.date) + ' ' + r.lastReminder.kind + ' (' + r.lastReminder.status + ')' : '-'),
          h('td', {}, h('span', { class: 'chips' }, act('Profile', () => profile(r.studentId)), act('Promise', () => promise(r)), canRec ? act('Write off', () => writeoff(r)) : null,
            act('WhatsApp', async () => { try { const x = await call('whatsappLinks', { yearId: filters.yearId, studentIds: [r.studentId] }); const l = x.links[0]; if (l.url) window.open(l.url, '_blank', 'noopener'); else say(false, l.reason); } catch (e) { say(false, errText(e)); } })))))))) : h('p', { class: 'mut' }, 'Nobody matches. Everyone in this view has paid.');
      const msgBox = h('input', { placeholder: 'Extra message (optional)', maxLength: 300, style: 'min-width:260px;flex:1' });
      const bulk = h('div', { class: 'card', style: 'margin-top:10px' }, h('h5', {}, 'Remind the chosen families'), h('div', { class: 'chips' }, msgBox,
        canRec ? h('button', { class: 'b p', type: 'button', onclick: async () => { if (!picked.size) { say(false, 'Tick the students first.'); return; } if (!confirm('Send a fee reminder by email and app notification to ' + picked.size + ' famil' + (picked.size === 1 ? 'y' : 'ies') + ' now?')) return;
          try { const x = await call('remind', { yearId: filters.yearId, studentIds: [...picked], message: msgBox.value }); const c = (k) => x.results.filter((y) => y.status === k).length; say(true, c('sent') + ' sent, ' + c('failed') + ' failed, ' + c('no-contact') + ' with no email or app, ' + x.results.filter((y) => y.skipped).length + ' already reminded today.'); load(); } catch (e) { say(false, errText(e)); } } }, 'Send reminders now') : null,
        h('button', { class: 'b', type: 'button', onclick: async () => { if (!picked.size) { say(false, 'Tick the students first.'); return; } try { const x = await call('whatsappLinks', { yearId: filters.yearId, studentIds: [...picked], message: msgBox.value });
          waBox.replaceChildren(h('p', { class: 'mut' }, 'WhatsApp opens with the message ready; you press send. (Automatic WhatsApp needs Meta approval.)'), h('ul', {}, x.links.map((l) => h('li', {}, l.url ? h('a', { href: l.url, target: '_blank', rel: 'noopener' }, 'Send to ' + l.name) : l.name + ' - ' + l.reason)))); } catch (e) { say(false, errText(e)); } } }, 'WhatsApp links'),
        canRec ? h('button', { class: 'b', type: 'button', onclick: async () => { const id = [...picked][0] || (d.rows[0] || {}).studentId; if (!id) return; try { const x = await call('remind', { yearId: filters.yearId, studentIds: [id], test: true, message: msgBox.value }); const r = x.results[0]; say(r.ok, r.ok ? 'Test sent to ' + r.to + ' only.' : 'Test not sent: ' + r.error); } catch (e) { say(false, errText(e)); } } }, 'Send a test to me') : null), waBox = h('div', {}));
      const csv = () => saveBlob(new Blob([csvText(['Student', 'Admission no', 'Class', 'Section', 'Balance (Rs)', 'Overdue (Rs)', '1-15 (Rs)', '16-30 (Rs)', '31-60 (Rs)', '61+ (Rs)', 'Days late', 'Earlier years (Rs)', 'Promise', 'Guardian'],
        d.rows.map((r) => [r.name, r.admissionNo, r.className, r.sectionName, r.balancePaise / 100, r.overduePaise / 100, r.b1 / 100, r.b2 / 100, r.b3 / 100, r.b4 / 100, r.daysLate, r.priorPaise / 100, r.promise ? r.promise.amountPaise / 100 + ' by ' + r.promise.promisedOn : '', r.guardianName]))], { type: 'text/csv' }), 'outstanding-' + d.year.label + '.csv');
      out.replaceChildren(aging, h('div', { class: 'head', style: 'margin:8px 0' }, h('span', { class: 'mut' }, t.students + ' students owe ' + money(t.balancePaise) + ' (' + money(t.overduePaise) + ' overdue' + (t.priorPaise ? ', ' + money(t.priorPaise) + ' from earlier years' : '') + '). ' + t.unpaid + ' have paid nothing, ' + t.partial + ' part.'), h('button', { class: 'b', type: 'button', onclick: csv }, 'CSV')),
        fu, table, bulk, h('div', { class: 'grid2' }, h('div', {}, recBox), h('div', {}, woBox)));
      loadRecovery(); loadWriteoffs();
    }
    let waBox; const recBox = h('div', { class: 'card' }); const woBox = h('div', { class: 'card' });
    async function loadRecovery() { recBox.replaceChildren(h('h5', {}, 'Recovery of late money'), h('p', { class: 'mut' }, 'Loading.')); try { const r = await call('recovery', { yearId: filters.yearId });
      recBox.replaceChildren(h('h5', {}, 'Recovery of late money'), h('p', { class: 'mut' }, 'Recovered ' + money(r.totals.recoveredPaise) + ' this year; written off ' + money(r.totals.writtenOffPaise) + '. Promises kept: ' + r.promises.kept + ', broken: ' + r.promises.broken + ', open: ' + r.promises.open + (r.promises.keptRatePct == null ? '' : ' (' + pct(r.promises.keptRatePct) + ' kept)') + '.'),
        dataTable(['Month', 'Late at start', 'Recovered', 'Rate', 'Written off'], r.months.map((m) => [monthLabel(m.month), money(m.lateAtStartPaise), money(m.recoveredPaise), pct(m.ratePct), money(m.writtenOffPaise)]))); } catch (e) { recBox.replaceChildren(h('p', { class: 'msg bad' }, errText(e))); } }
    async function loadWriteoffs() { try { const r = await call('writeoffs'); const S2 = { requested: 'Waiting for owner', approved: 'Written off', rejected: 'Rejected', reversed: 'Reversed' };
      const dec = async (w, body) => { try { await call('writeoffDecide', { id: w.id, ...body }); say(true, 'Saved.'); load(); } catch (e) { say(false, errText(e)); } };
      woBox.replaceChildren(h('h5', {}, 'Write-offs'), r.rows.length ? dataTable(['Student', 'Bill', 'Amount', 'Reason', 'Status', ''], r.rows.map((w) => [w.name, w.billName, money(w.paise), w.reason + (w.reverseReason ? ' (reversed: ' + w.reverseReason + ')' : ''), S2[w.status] || w.status,
        h('span', { class: 'chips' }, st.canWrite && w.status === 'requested' ? [h('button', { class: 'b p', type: 'button', onclick: () => dec(w, { approve: true }) }, 'Approve'), h('button', { class: 'b', type: 'button', onclick: () => dec(w, { approve: false, note: prompt('Why rejected?') || '' }) }, 'Reject')] : null,
          st.canWrite && w.status === 'approved' ? h('button', { class: 'b', type: 'button', onclick: () => { const n = prompt('Why reverse this write-off?'); if (n) dec(w, { reverse: true, note: n }); } }, 'Reverse') : null)])) : h('p', { class: 'mut' }, 'No write-offs. Use "Write off" on a student when money will not be collected; the owner approves it.')); }
      catch (e) { woBox.replaceChildren(h('p', { class: 'msg bad' }, errText(e))); } }
    let classes = []; try { classes = (await call('students', { yearId: filters.yearId })).classes; } catch { classes = []; }
    view.replaceChildren(h('div', { class: 'bar' }, h('label', { class: 'f' }, 'Academic year', yearSel()),
      h('label', { class: 'f' }, 'Show', h('select', { onchange: (e) => { f.kind = e.target.value; load(); } }, [['all', 'Everyone who owes'], ['overdue', 'Overdue'], ['unpaid', 'Paid nothing'], ['partial', 'Part paid'], ['prior', 'Earlier-year dues'], ['promised', 'With a promise']].map(([v, l]) => h('option', { value: v, selected: v === f.kind }, l)))),
      h('label', { class: 'f' }, 'Class', h('select', { onchange: (e) => { f.classId = e.target.value; load(); } }, [['', 'All classes'], ...classes.map((c) => [c.id, c.name])].map(([v, l]) => h('option', { value: v }, l)))),
      h('label', { class: 'f' }, 'Sort', h('select', { onchange: (e) => { f.sort = e.target.value; load(); } }, [['score', 'Priority (oldest money first)'], ['amount', 'Largest balance'], ['overdue', 'Largest overdue'], ['oldest', 'Longest late'], ['name', 'Name']].map(([v, l]) => h('option', { value: v }, l))))), omsg, out,
      h('p', { class: 'mut' }, 'This list is for the fee office only. Reminders are private to each family; never share the list or shame anyone.'));
    load();
  }

  // ---------- Discounts and scholarships (J001 to J008) ----------
  async function discounts() {
    loading(); let d; let list; try { [d, list] = await Promise.all([call('students', { yearId: filters.yearId }), call('discounts', { yearId: filters.yearId })]); } catch (e) { failBox(e, discounts); return; }
    const dmsg = h('p', { class: 'msg', role: 'status' }); const say = (ok, t) => { dmsg.className = 'msg ' + (ok ? 'ok' : 'bad'); dmsg.textContent = t; };
    const TYPES = [['sibling', 'Sibling discount'], ['merit', 'Merit scholarship'], ['assistance', 'Financial assistance'], ['staff', 'Staff child'], ['early', 'Early payment'], ['other', 'Other']];
    const typeName = (t) => (TYPES.find((x) => x[0] === t) || [t, t])[1]; const canRec = ['owner', 'accountant'].includes(st.role);
    const stu = h('select', {}, h('option', { value: '' }, 'Choose a student'), d.rows.map((r) => h('option', { value: r.studentId }, r.name + ' (' + (r.admissionNo || r.studentId) + ') - ' + r.className)));
    const kind = h('select', {}, h('option', { value: 'percent' }, 'Percentage (%)'), h('option', { value: 'fixed' }, 'Fixed amount (Rs)')); const value = h('input', { type: 'number', min: 0, step: 'any', style: 'width:110px' });
    const type = h('select', {}, TYPES.map(([v, l]) => h('option', { value: v }, l))); const from = h('input', { type: 'date' }); const to = h('input', { type: 'date' }); const reason = h('input', { placeholder: 'Reason (required)', maxLength: 200, style: 'min-width:220px;flex:1' });
    const cats = st.categories.map((c) => [c, h('input', { type: 'checkbox' })]);
    const save = async () => { try { const r = await call('discountSave', { studentId: stu.value, yearId: filters.yearId, kind: kind.value, value: Number(value.value), type: type.value, from: from.value, to: to.value, reason: reason.value, categories: cats.filter(([, c]) => c.checked).map(([k]) => k) });
      say(true, r.status === 'approved' ? 'Discount saved and in force.' : 'Discount sent to the owner for approval.'); discounts(); } catch (e) { say(false, errText(e)); } };
    const form = canRec ? h('div', { class: 'card' }, h('h5', {}, 'Give a discount or scholarship'), h('div', { class: 'chips' }, h('label', { class: 'f', style: 'min-width:240px' }, 'Student', stu), h('label', { class: 'f' }, 'Kind', kind), h('label', { class: 'f' }, 'Value', value), h('label', { class: 'f' }, 'Type', type),
      h('label', { class: 'f' }, 'From (due date)', from), h('label', { class: 'f' }, 'To (due date)', to), reason), h('details', {}, h('summary', {}, 'Only for these fee categories (none ticked = all fees except late fees)'), h('div', { class: 'chips' }, cats.map(([k, c]) => h('label', {}, c, ' ' + (st.categoryNames[k] || k))))),
      h('button', { class: 'b p', type: 'button', style: 'margin-top:8px', onclick: save }, st.canWrite ? 'Save discount' : 'Ask the owner'), h('p', { class: 'mut' }, 'The original fee, the discount and the reason are kept. A discount never makes a bill negative.')) : null;
    const dec = async (x, body, ok) => { try { await call('discountDecide', { id: x.id, ...body }); say(true, ok); discounts(); } catch (e) { say(false, errText(e)); } };
    const STS = { requested: 'Waiting for owner', approved: 'In force', rejected: 'Rejected' };
    const rows = list.rows.sort((a, b) => (a.status === 'requested' ? -1 : b.status === 'requested' ? 1 : 0));
    const table = h('div', { class: 'card', style: 'margin-top:10px' }, h('h5', {}, 'Discounts (' + rows.length + ')'), rows.length ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Student', 'Type', 'Value', 'Applies to', 'Dates', 'Reason', 'Status', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, rows.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, typeName(x.type)), h('td', {}, x.kind === 'percent' ? x.value + '%' : money(x.value * 100)), h('td', { class: 'mut' }, x.categories.length ? x.categories.map((c) => st.categoryNames[c] || c).join(', ') : 'All fees'),
        h('td', { class: 'mut' }, (x.from ? dmy(x.from) : 'start') + ' to ' + (x.to ? dmy(x.to) : 'end') + (x.endedOn ? ' (ended)' : '')), h('td', {}, x.reason, h('details', {}, h('summary', {}, 'History'), h('ul', {}, x.history.map((hh) => h('li', { class: 'mut' }, new Date(hh.at).toLocaleString('en-IN') + ' - ' + hh.by + ': ' + hh.action + (hh.note ? ' (' + hh.note + ')' : '')))))),
        h('td', {}, STS[x.status] || x.status), h('td', {}, h('span', { class: 'chips' }, st.canWrite && x.status === 'requested' ? [h('button', { class: 'b p', type: 'button', onclick: () => dec(x, { approve: true }, 'Approved.') }, 'Approve'), h('button', { class: 'b', type: 'button', onclick: () => dec(x, { approve: false, note: prompt('Why rejected?') || '' }, 'Rejected.') }, 'Reject')] : null,
          st.canWrite && x.status === 'approved' && !x.endedOn ? h('button', { class: 'b', type: 'button', onclick: () => { const on = prompt('End this discount from which due date? (YYYY-MM-DD). Bills due before it keep the discount.', st.today); if (on) dec(x, { end: true, endOn: on.trim(), note: 'ended' }, 'Discount ended.'); } }, 'End') : null))))))) : h('p', { class: 'mut' }, 'No discounts yet.'));
    // Rules and early payment
    const rl = st.discountRules || {}; const ep = st.earlyPay || {};
    const stack = h('select', { disabled: !st.canWrite }, h('option', { value: 'all', selected: rl.stack !== 'best' }, 'Add up all discounts on a bill'), h('option', { value: 'best', selected: rl.stack === 'best' }, 'Only the biggest discount on a bill'));
    const cap = h('input', { type: 'number', min: 0, max: 100, value: rl.capPct ?? 100, disabled: !st.canWrite, style: 'width:90px' });
    const eon = h('input', { type: 'checkbox', checked: ep.on === true, disabled: !st.canWrite }); const epct = h('input', { type: 'number', min: 0, max: 50, step: 'any', value: ep.pct || 0, disabled: !st.canWrite, style: 'width:90px' }); const edays = h('input', { type: 'number', min: 0, max: 60, value: ep.daysBefore || 0, disabled: !st.canWrite, style: 'width:90px' });
    const ecats = st.categories.map((c) => [c, h('input', { type: 'checkbox', checked: (ep.categories || []).includes(c), disabled: !st.canWrite })]);
    const rules = h('div', { class: 'card', style: 'margin-top:10px' }, h('h5', {}, 'Rules'), h('div', { class: 'chips' }, h('label', { class: 'f' }, 'More than one discount', stack), h('label', { class: 'f' }, 'Cap: at most % of a fee', cap)),
      h('h5', {}, 'Early payment discount'), h('div', { class: 'chips' }, h('label', {}, eon, ' On'), h('label', { class: 'f' }, 'Discount %', epct), h('label', { class: 'f' }, 'Paid in full this many days before the due date', edays)),
      h('details', {}, h('summary', {}, 'Only for these categories (none = all)'), h('div', { class: 'chips' }, ecats.map(([k, c]) => h('label', {}, c, ' ' + (st.categoryNames[k] || k))))),
      st.canWrite ? h('button', { class: 'b p', type: 'button', style: 'margin-top:8px', onclick: async () => { say(true, 'Saving and recalculating every student. Please wait.'); try { const r = await call('discountRulesSave', { rules: { stack: stack.value, capPct: Number(cap.value) }, early: { on: eon.checked, pct: Number(epct.value), daysBefore: Number(edays.value), categories: ecats.filter(([, c]) => c.checked).map(([k]) => k) } });
        st = await call('status'); say(true, 'Rules saved. ' + r.recalculated + ' students recalculated.'); } catch (e) { say(false, errText(e)); } } }, 'Save rules') : null,
      h('p', { class: 'mut' }, 'Parents see "Pay by (date) to save (amount)" on bills that can still get the early discount.'));
    const sibBox = h('div', { class: 'card', style: 'margin-top:10px' }, h('h5', {}, 'Brothers and sisters'), h('button', { class: 'b', type: 'button', onclick: async () => {
      try { const g = await call('siblings', { yearId: filters.yearId }); const pctIn = h('input', { type: 'number', min: 1, max: 100, value: 10, style: 'width:80px' });
        sibBox.replaceChildren(h('h5', {}, 'Brothers and sisters (same guardian mobile)'), g.groups.length ? h('div', {}, h('p', { class: 'mut' }, 'Tick the children who should get the sibling discount (usually not the eldest).'),
          g.groups.map((grp) => h('div', { class: 'chips', style: 'margin:6px 0' }, h('span', { class: 'mut' }, 'Mobile ending ' + grp.phoneEnd + ':'), grp.members.map((m, i) => h('label', {}, h('input', { type: 'checkbox', 'data-id': m.studentId, checked: i > 0 && !m.hasDiscount, disabled: m.hasDiscount || !canRec }), ' ' + m.name + ' (' + m.className + ')' + (m.hasDiscount ? ' - has one' : ''))))),
          canRec ? h('div', { class: 'chips' }, h('label', { class: 'f' }, 'Sibling discount %', pctIn), h('button', { class: 'b p', type: 'button', onclick: async () => { const ids = [...sibBox.querySelectorAll('input[data-id]:checked:not(:disabled)')].map((c) => c.dataset.id); if (!ids.length) return;
            let n = 0; for (const id of ids) { try { await call('discountSave', { studentId: id, yearId: filters.yearId, kind: 'percent', value: Number(pctIn.value), type: 'sibling', categories: ['tuition'], reason: 'Sibling discount' }); n += 1; } catch (e) { say(false, errText(e)); } } say(true, n + ' sibling discount(s) saved' + (st.canWrite ? '.' : ' and sent for approval.')); discounts(); } }, 'Give sibling discount on tuition')) : null) : h('p', { class: 'mut' }, 'No brothers or sisters found by guardian mobile.')); }
      catch (e) { say(false, errText(e)); } } }, 'Find brothers and sisters'));
    view.replaceChildren(h('div', { class: 'bar' }, h('label', { class: 'f' }, 'Academic year', yearSel())), dmsg, form, table, h('div', { class: 'grid2' }, rules, sibBox),
      h('p', { class: 'mut' }, 'Concessions and scholarships recorded on the old Concessions page still count as before. New ones are best given here, with approval and history.'));
  }

  // ---------- Reminders (K001 to K008) ----------
  async function reminders() {
    loading(); let d; try { d = await call('reminderLog'); } catch (e) { failBox(e, reminders); return; } const r = d.settings; const rmsg = h('p', { class: 'msg', role: 'status' });
    const on = h('input', { type: 'checkbox', checked: r.on === true, disabled: !st.canWrite }); const before = h('input', { value: (r.before || []).join(', '), disabled: !st.canWrite, style: 'width:120px' }); const onDue = h('input', { type: 'checkbox', checked: r.onDue !== false, disabled: !st.canWrite });
    const after = h('input', { value: (r.after || []).join(', '), disabled: !st.canWrite, style: 'width:140px' }); const pn = h('input', { type: 'checkbox', checked: r.paymentNotice !== false, disabled: !st.canWrite }); const fn = h('input', { type: 'checkbox', checked: r.failedNotice !== false, disabled: !st.canWrite });
    const em = h('input', { type: 'checkbox', checked: (r.channels || {}).email !== false, disabled: !st.canWrite }); const pu = h('input', { type: 'checkbox', checked: (r.channels || {}).push !== false, disabled: !st.canWrite }); const msgIn = h('input', { value: r.message || '', maxLength: 300, disabled: !st.canWrite, placeholder: 'Added to every reminder (optional)', style: 'min-width:280px;flex:1' });
    const nums = (t) => t.split(/[\s,]+/).filter(Boolean).map(Number);
    const save = async () => { try { await call('remindSettingsSave', { reminders: { on: on.checked, before: nums(before.value), onDue: onDue.checked, after: nums(after.value), paymentNotice: pn.checked, failedNotice: fn.checked, channels: { email: em.checked, push: pu.checked }, message: msgIn.value } }); rmsg.className = 'msg ok'; rmsg.textContent = on.checked ? 'Saved. Reminders go out every morning at 9:15.' : 'Saved. Automatic reminders are off.'; }
      catch (e) { rmsg.className = 'msg bad'; rmsg.textContent = errText(e); } };
    const STK = { sent: 'Sent', failed: 'Failed (tried again in the afternoon)', 'no-contact': 'No email or app on file' };
    view.replaceChildren(h('div', { class: 'card' }, h('h5', {}, 'Automatic reminders'),
      h('div', { class: 'chips' }, h('label', {}, on, ' Send reminders automatically'), h('label', { class: 'f' }, 'Days before the due date', before), h('label', {}, onDue, ' On the due date'), h('label', { class: 'f' }, 'Days after the due date', after)),
      h('div', { class: 'chips', style: 'margin-top:6px' }, h('label', {}, pn, ' "Payment received" notice'), h('label', {}, fn, ' "Online payment failed" notice'), h('label', {}, em, ' Email'), h('label', {}, pu, ' App notification'), msgIn),
      st.canWrite ? h('button', { class: 'b p', type: 'button', style: 'margin-top:8px', onclick: save }, 'Save') : h('p', { class: 'mut' }, 'Only the owner changes these settings.'), rmsg,
      h('p', { class: 'mut' }, 'Each family gets at most one reminder a day. Parents can turn email or app notices off in their portal. App notifications respect the school\'s quiet hours. Emails use the platform mail service; if it is not set up, the log shows the reason. WhatsApp: use the "WhatsApp links" button in Outstanding (you press send); automatic WhatsApp needs Meta approval first. Use "Send a test to me" in Outstanding before switching on, so no parent gets a test.')),
      h('div', { class: 'card', style: 'margin-top:10px' }, h('h5', {}, 'Delivery log (last 14 days)'), d.lastRun ? h('p', { class: 'mut' }, 'Last automatic run ' + dmy(d.lastRun.date) + ': ' + d.lastRun.sent + ' sent, ' + d.lastRun.failed + ' failed, ' + d.lastRun.noContact + ' with no contact.') : null,
        d.rows.length ? dataTable(['Date', 'Student', 'Kind', 'Amount', 'Status', 'App', 'Emails', 'Tries', 'Turned off'], d.rows.map((x) => [dmy(x.date), x.name, x.kind, money(x.amountPaise), STK[x.status] || x.status, x.pushHeld ? 'held (quiet hours)' : String(x.push), x.emails.join(', ') || '-', String(x.attempts), x.optedOut.join(', ') || '-'])) : h('p', { class: 'mut' }, 'No reminders sent yet.')));
  }

  // ---------- Collections: record a payment (G002 to G006, G010) ----------
  // Batch 55: Record payment as a small popup over the Students list (the same form and checks as the Payments tab).
  function payPopup(row, dAll, onDone) {
    const close = () => { wrap.remove(); document.removeEventListener('keydown', esc); if (opener) opener.focus(); };
    const esc = (e) => { if (e.key === 'Escape') close(); }; const opener = document.activeElement;
    const form = payFormCard(dAll, { studentId: row.studentId }, { fixed: true, onSaved: (d) => { if (onDone) onDone(d); close(); } });
    const box = h('div', { class: 'fc-pop', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Record payment for ' + row.name },
      h('div', { class: 'fc-pophead' }, h('div', {}, h('h4', {}, 'Record payment'), h('p', { class: 'mut' }, row.name + ' \u00b7 ' + (row.admissionNo || '') + ' \u00b7 ' + row.className + (row.sectionName ? ' ' + row.sectionName : ''))),
        h('button', { class: 'b', type: 'button', 'aria-label': 'Close', onclick: close }, '\u2715')), form);
    const wrap = h('div', { class: 'fc fc-veil', onclick: (e) => { if (e.target === wrap) close(); } }, box);
    document.body.append(wrap); document.addEventListener('keydown', esc); setTimeout(() => { const a = box.querySelector('input[aria-label="Amount in rupees"]'); if (a) a.focus(); }, 30);
  }
  async function collections(extra) {
    if (!['owner', 'accountant'].includes(st.role)) { view.replaceChildren(h('p', { class: 'mut' }, 'Only the owner or the fee office records payments.')); return; }
    loading(); let d; try { d = await call('students', { yearId: filters.yearId }); } catch (e) { failBox(e, () => collections(extra)); return; }
    payFormCard(d, extra);
  }
  // Batch 55: the payment form, for the Payments tab and for the Record payment popup (one student, fixed).
  function payFormCard(dIn, extra, { fixed = false, onSaved } = {}) {
    let d = dIn;
    const cmsg = h('p', { class: 'msg', role: 'status' }); const info = h('p', { class: 'mut' });
    const stu = h('select', { 'aria-label': 'Student', onchange: () => showStudent() }, h('option', { value: '' }, 'Choose a student'), d.rows.map((r) => h('option', { value: r.studentId, selected: extra && extra.studentId === r.studentId }, r.name + ' (' + (r.admissionNo || r.studentId) + ') - ' + r.className + ' - owes ' + money(r.balancePaise))));
    const find = h('input', { type: 'search', placeholder: 'Type to find a student', oninput: () => { const q = find.value.toLowerCase(); [...stu.options].forEach((o, i) => { if (i) o.hidden = q && !o.textContent.toLowerCase().includes(q); }); } });
    const amount = h('input', { type: 'number', min: 1, step: 1, required: true, 'aria-label': 'Amount in rupees' }); const date = h('input', { type: 'date', value: st.today, max: st.today });
    const method = h('select', { onchange: () => fields() }, [['cash', 'Cash'], ['upi', 'UPI'], ['bank', 'Bank transfer'], ['cheque', 'Cheque'], ['card', 'Card (POS machine)'], ['other', 'Other']].map(([v, l]) => h('option', { value: v }, l)));
    const note = h('input', { placeholder: 'Note (optional)', maxLength: 120 }); const dup = h('input', { type: 'checkbox' }); const dupBox = h('label', { hidden: true }, dup, ' Record anyway (it is really a second payment)');
    const det = {}; const detBox = h('div', { class: 'chips' });
    const inp = (k, label, attrs) => { det[k] = h('input', attrs || {}); return h('label', { class: 'f' }, label, det[k]); };
    const sel = (k, label, opts) => { det[k] = h('select', {}, opts.map(([v, l]) => h('option', { value: v }, l))); return h('label', { class: 'f' }, label, det[k]); };
    function fields() { for (const k of Object.keys(det)) delete det[k]; const m = method.value;
      detBox.replaceChildren(...(m === 'upi' ? [inp('utr', 'UPI UTR / reference', { maxLength: 30, placeholder: '12-digit UTR' }), sel('app', 'App', [['', '-'], ['gpay', 'Google Pay'], ['phonepe', 'PhonePe'], ['paytm', 'Paytm'], ['bhim', 'BHIM'], ['bank_app', 'Bank app']]), inp('account', 'Received in (optional)', { maxLength: 40 })]
        : m === 'bank' ? [inp('utr', 'Transfer reference (UTR)', { maxLength: 30 }), sel('mode', 'Type', [['neft', 'NEFT'], ['rtgs', 'RTGS'], ['imps', 'IMPS'], ['other', 'Other']]), inp('senderBank', 'Sender bank (optional)', { maxLength: 40 })]
        : m === 'cheque' ? [inp('chequeNo', 'Cheque number', { maxLength: 6, inputMode: 'numeric' }), inp('chequeDate', 'Cheque date', { type: 'date' }), inp('bankName', 'Bank', { maxLength: 40 })]
        : m === 'card' ? [sel('cardType', 'Card', [['debit', 'Debit card'], ['credit', 'Credit card']]), inp('last4', 'Last 4 digits (optional)', { maxLength: 4, inputMode: 'numeric' }), sel('network', 'Network', [['', '-'], ['visa', 'Visa'], ['mastercard', 'Mastercard'], ['rupay', 'RuPay'], ['amex', 'Amex']]), inp('posRef', 'Machine reference (optional)', { maxLength: 30 })]
        : m === 'other' ? [inp('description', 'How it was paid', { maxLength: 60 }), inp('reference', 'Reference (optional)', { maxLength: 30 })] : [h('span', { class: 'mut' }, 'Cash: no reference needed.')]));
      if (m === 'cheque') detBox.append(h('p', { class: 'mut', style: 'width:100%' }, 'A cheque counts only after you mark it cleared in Transactions. The parent gets an acknowledgement now and the receipt when it clears.'));
    }
    async function showStudent() { const r = d.rows.find((x) => x.studentId === stu.value); info.textContent = r ? 'Billed ' + money(r.netPaise) + ', paid ' + money(r.paidPaise) + ', balance ' + money(r.balancePaise) + (r.overduePaise ? ' (' + money(r.overduePaise) + ' overdue)' : '') + (r.nextDueOn ? '. Next due ' + dmy(r.nextDueOn) : '') : ''; if (r && !amount.value && r.balancePaise > 0) amount.value = r.balancePaise / 100; }
    const save = async (ev) => { ev.preventDefault(); const b = ev.submitter || ev.target.querySelector('button'); b.disabled = true; cmsg.className = 'msg'; cmsg.textContent = 'Saving.';
      try {
        const r = await call('recordPayment', { studentId: stu.value, yearId: filters.yearId, amount: Number(amount.value), method: method.value, date: date.value, note: note.value, confirmDuplicate: dup.checked, details: Object.fromEntries(Object.entries(det).map(([k, e]) => [k, e.value])) });
        cmsg.className = 'msg ok'; cmsg.textContent = (r.pending ? 'Cheque saved, waiting to clear. Acknowledgement ' : 'Payment saved. Receipt ') + r.receiptNo + '.'; dup.checked = false; dupBox.hidden = true; amount.value = ''; note.value = '';
        showReceipt(async () => r.receipt, 'original'); d = await call('students', { yearId: filters.yearId }); showStudent(); if (onSaved) onSaved(d);
      } catch (e) { cmsg.className = 'msg bad'; cmsg.textContent = errText(e); if (String(e.code) === 'functions/already-exists') dupBox.hidden = false; } finally { b.disabled = false; } };
    const card = h('div', { class: 'card' }, fixed ? null : h('h5', {}, 'Record a payment'), h('form', { onsubmit: save },
      fixed ? null : h('div', { class: 'chips' }, h('label', { class: 'f', style: 'flex:1;min-width:200px' }, 'Find', find), h('label', { class: 'f', style: 'flex:2;min-width:260px' }, 'Student', stu)), info,
      h('div', { class: 'chips' }, h('label', { class: 'f' }, 'Amount (Rs)', amount), h('label', { class: 'f' }, 'Paid on', date), h('label', { class: 'f' }, 'Method', method), h('label', { class: 'f', style: 'flex:1' }, 'Note', note)), detBox, dupBox,
      h('div', { class: 'chips', style: 'margin-top:8px' }, h('button', { class: 'b p', type: 'submit' }, 'Save payment and make receipt'))), cmsg,
      h('p', { class: 'mut' }, 'Every payment gets the next receipt number for this year. The same student, amount, method and date, or a reference number already used, is stopped as a possible duplicate.'));
    if (!fixed) view.replaceChildren(card);
    fields(); if (extra && extra.studentId) showStudent();
    return card;
  }

  // ---------- Transactions (G001, G007, G008, G009) ----------
  async function transactions(extra) {
    const f = { from: '', to: '', method: '', status: '', q: '', studentId: (extra && extra.studentId) || '' };
    const yearRow = st.years.find((y) => y.id === filters.yearId) || st.years[0]; const [df, dt] = presetRange('month', st.today, yearRow); f.from = extra && extra.from ? extra.from : extra && extra.studentId ? yearRow.startDate : df; f.to = extra && extra.to ? extra.to : dt;
    const out = h('div', {}); const tmsg = h('p', { class: 'msg', role: 'status' });
    const STATUS_T = { posted: 'Paid', pending: 'Cheque waiting', bounced: 'Cheque bounced', reversed: 'Reversed', 'refund-done': 'Refunded', 'refund-requested': 'Refund asked', 'refund-processing': 'Refund in progress', 'refund-rejected': 'Refund rejected', 'pending-online': 'Online, not finished', abandoned: 'Online, abandoned', failed: 'Online, failed' };
    const pill = (x) => h('span', { class: 'pill ' + (x === 'posted' || x === 'refund-done' ? 'ok' : ['bounced', 'reversed', 'failed', 'abandoned', 'refund-rejected'].includes(x) ? 'bad' : 'warn') }, STATUS_T[x] || x);
    async function load() {
      out.replaceChildren(h('div', { class: 'skel' })); let d; try { d = await call('transactions', f); } catch (e) { out.replaceChildren(h('p', { class: 'msg bad' }, errText(e))); return; }
      const t = d.totals; const act = (label, fn) => h('button', { class: 'b', type: 'button', style: 'font-size:.78em;padding:3px 8px', onclick: fn }, label);
      const doIt = async (fn, done) => { tmsg.className = 'msg'; tmsg.textContent = 'Working.'; try { await fn(); tmsg.className = 'msg ok'; tmsg.textContent = done; load(); } catch (e) { tmsg.className = 'msg bad'; tmsg.textContent = errText(e); } };
      const canRec = ['owner', 'accountant'].includes(st.role);
      const actions = (r) => { const a = [];
        if (r.kind === 'payment' && r.status !== 'reversed') a.push(act('Receipt', () => showReceipt(() => call('receipt', { receiptNo: r.id }))));
        if (r.kind === 'refund' && r.status === 'refund-done' && r.receiptNo && r.receiptNo.startsWith('CN')) a.push(act('Credit note', () => creditNotePdf(call, r.id, schoolName)));
        if (canRec && r.kind === 'payment' && r.status === 'pending') { a.push(act('Cleared', () => doIt(() => call('chequeStatus', { paymentId: r.id, status: 'cleared' }), 'Cheque cleared. Receipt made.'))); a.push(act('Bounced', () => { const why = prompt('Why did the cheque bounce?', 'Insufficient funds'); if (why !== null) doIt(() => call('chequeStatus', { paymentId: r.id, status: 'bounced', reason: why }), 'Marked bounced. It does not count.'); })); }
        if (canRec && r.kind === 'payment' && r.status === 'posted') a.push(act('Refund', () => refundDialog(r)));
        if (st.canWrite && r.kind === 'payment' && r.status === 'posted' && r.method !== 'online') a.push(act('Reverse', () => { const why = prompt('Reverse receipt ' + r.receiptNo + ' for ' + money(r.paise) + '? Write the reason:'); if (why) doIt(() => call('reversePayment', { paymentId: r.id, reason: why }), 'Payment reversed.'); }));
        return h('span', { class: 'chips' }, a); };
      function refundDialog(r) {
        const amt = prompt('Refund how much (whole rupees) of ' + money(r.paise) + '?', String(r.paise / 100)); if (amt === null) return;
        const why = prompt('Reason for the refund:'); if (!why) return;
        const data = { paymentId: r.id, amount: Number(amt), reason: why };
        if (st.canWrite) { if (r.method === 'online') { if (!confirm('Refund ' + money(Number(amt) * 100) + ' to the parent through Razorpay now?')) { doIt(() => call('refundRequest', data), 'Refund request saved.'); return; } data.approveNow = true; }
          else { const how = prompt('How is the money paid back? Type cash, bank, upi or cheque', 'cash'); if (!how) return; data.approveNow = true; data.paidBy = how.trim().toLowerCase(); if (data.paidBy !== 'cash') { const ref = prompt('Reference of the money paid back (UTR or cheque number):'); if (!ref) return; data.reference = ref; } } }
        doIt(() => call('refundRequest', data), st.canWrite ? 'Refund done. Credit note made.' : 'Refund request sent to the owner.');
      }
      const csv = () => saveBlob(new Blob([csvText(['Date', 'Type', 'Receipt / note', 'Student', 'Method', 'Amount (Rs)', 'Status', 'Reference', 'Gateway fee (Rs)', 'GST on fee (Rs)', 'By', 'Reason'], d.rows.map((r) => [r.date, r.kind, r.receiptNo, r.name, METHOD[r.method] || r.method, r.paise / 100, STATUS_T[r.status] || r.status, r.ref, (r.feePaise || 0) / 100, (r.taxPaise || 0) / 100, r.by, r.reason]))], { type: 'text/csv' }), 'transactions-' + d.from + '-to-' + d.to + '.csv');
      out.replaceChildren(h('div', { class: 'kpis' }, [['Collected', money(t.collectedPaise)], ['Refunded', money(t.refundedPaise)], ['Cheques waiting', money(t.pendingPaise)], ['Razorpay fees + GST', money(t.gatewayFeePaise + t.gatewayTaxPaise)]].map(([n, v]) => h('div', { class: 'kpi' }, h('div', { class: 'n' }, n), h('div', { class: 'v' }, v)))),
        h('div', { class: 'head', style: 'margin:8px 0' }, h('span', { class: 'mut' }, t.count + ' entries' + (t.failed ? ', ' + t.failed + ' failed, unfinished or bounced' : '') + (d.more ? ' (first 2000 shown; narrow the dates)' : '')), h('button', { class: 'b', type: 'button', onclick: csv }, 'CSV')),
        d.rows.length ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Date', 'Receipt', 'Student', 'Method', 'Amount', 'Status', 'Reference', ''].map((x, i) => h('th', { class: i === 4 ? 'r' : '' }, x)))),
          h('tbody', {}, d.rows.map((r) => h('tr', {}, h('td', {}, dmy(r.date)), h('td', {}, r.receiptNo || '-'), h('td', {}, r.name), h('td', {}, METHOD[r.method] || r.method), h('td', { class: 'r', style: r.paise < 0 ? 'color:' + T.ruby : '' }, money(r.paise)),
            h('td', {}, pill(r.status), r.reason ? h('div', { class: 'mut' }, r.reason) : null), h('td', { class: 'mut' }, r.ref || ''), h('td', {}, actions(r))))))) : h('p', { class: 'mut' }, 'Nothing in these dates.'));
    }
    const fromI = h('input', { type: 'date', value: f.from, onchange: (e) => { f.from = e.target.value; load(); } }); const toI = h('input', { type: 'date', value: f.to, onchange: (e) => { f.to = e.target.value; load(); } });
    let qTimer = null;
    view.replaceChildren(h('div', { class: 'bar' }, h('label', { class: 'f' }, 'From', fromI), h('label', { class: 'f' }, 'To', toI),
      h('label', { class: 'f' }, 'Method', h('select', { onchange: (e) => { f.method = e.target.value; load(); } }, [['', 'All methods'], ...Object.entries(METHOD)].map(([v, l]) => h('option', { value: v }, l)))),
      h('label', { class: 'f' }, 'Status', h('select', { onchange: (e) => { f.status = e.target.value; load(); } }, [['', 'All'], ['posted', 'Paid'], ['pending', 'Cheques waiting'], ['bounced', 'Bounced'], ['reversed', 'Reversed'], ['refund', 'Refunds'], ['pending-online', 'Online, not finished'], ['abandoned', 'Online, abandoned'], ['failed', 'Online, failed']].map(([v, l]) => h('option', { value: v }, l)))),
      h('label', { class: 'f', style: 'flex:1;min-width:160px' }, 'Search', h('input', { type: 'search', placeholder: 'Name, receipt, UTR, cheque no', oninput: (e) => { clearTimeout(qTimer); qTimer = setTimeout(() => { f.q = e.target.value; load(); }, 350); } })),
      f.studentId ? h('button', { class: 'b', type: 'button', onclick: () => { f.studentId = ''; load(); } }, 'Show all students') : null), tmsg, out);
    load();
  }

  // ---------- Refunds (G008, H009, I008) ----------
  async function refunds() {
    loading(); let d; try { d = await call('refunds'); } catch (e) { failBox(e, refunds); return; } const rmsg = h('p', { class: 'msg', role: 'status' });
    const decide = async (r, approve) => { const data = { refundId: r.id, approve };
      if (approve && r.route !== 'razorpay') { const how = prompt('How is the money paid back? Type cash, bank, upi or cheque', 'cash'); if (!how) return; data.paidBy = how.trim().toLowerCase(); if (data.paidBy !== 'cash') { const ref = prompt('Reference of the money paid back:'); if (!ref) return; data.reference = ref; } }
      if (approve && r.route === 'razorpay' && !confirm('Refund ' + money(r.paise) + ' to the parent through Razorpay now?')) return;
      if (!approve) { data.note = prompt('Why is it rejected?') || ''; }
      rmsg.className = 'msg'; rmsg.textContent = 'Working.'; try { await call('refundDecide', data); rmsg.className = 'msg ok'; rmsg.textContent = approve ? 'Refund done. Credit note made.' : 'Refund rejected.'; refunds(); } catch (e) { rmsg.className = 'msg bad'; rmsg.textContent = errText(e); } };
    const S2 = { requested: 'Waiting for owner', processing: 'Razorpay working', done: 'Done', rejected: 'Rejected' };
    view.replaceChildren(h('p', { class: 'mut' }, 'Ask for a refund from Transactions (Refund button). The owner approves it here. Razorpay payments go back to the parent through Razorpay; others are paid back by you and recorded with a reference. Each refund gets a credit note.'), rmsg,
      d.rows.length ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Asked', 'Student', 'Against receipt', 'Amount', 'Reason', 'Route', 'Status', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, d.rows.map((r) => h('tr', {}, h('td', {}, r.requestedAt ? new Date(r.requestedAt).toLocaleDateString('en-IN') : dmy(r.date)), h('td', {}, r.name), h('td', {}, r.receiptNo), h('td', { class: 'r' }, money(r.paise)), h('td', {}, r.reason, r.lastError ? h('div', { class: 'msg bad' }, r.lastError) : null),
          h('td', {}, r.route === 'razorpay' ? 'Razorpay' + (r.source ? ' (dashboard)' : '') : 'Paid back by school'), h('td', {}, S2[r.status] || r.status),
          h('td', {}, h('span', { class: 'chips' }, r.status === 'requested' && st.canWrite ? [h('button', { class: 'b p', type: 'button', onclick: () => decide(r, true) }, 'Approve'), h('button', { class: 'b', type: 'button', onclick: () => decide(r, false) }, 'Reject')] : null,
            r.creditNoteNo ? h('button', { class: 'b', type: 'button', onclick: () => creditNotePdf(call, r.id, schoolName, r) }, 'Credit note ' + r.creditNoteNo) : null))))))) : h('p', { class: 'mut' }, 'No refunds yet.'));
  }

  // ---------- Payment gateway (H006, H007, H008, H010) ----------
  async function gateway() {
    loading(); let hd; try { hd = await call('gatewayHealth'); } catch (e) { failBox(e, gateway); return; }
    if (!hd.connected) { view.replaceChildren(h('p', { class: 'mut' }, 'Razorpay is not connected. Connect it in the "Online fee payment (your own Razorpay)" box on this Fees page.')); return; }
    const gmsg = h('p', { class: 'msg', role: 'status' }); const rep = h('div', {});
    const canRec = ['owner', 'accountant'].includes(st.role);
    const health = () => h('div', { class: 'kpis' },
      [['Mode', hd.mode === 'live' ? 'LIVE (real money)' : 'TEST (no real money)', hd.keyId], ['Online payment', hd.enabled ? 'On' : 'Off', 'connected ' + (hd.connectedOn ? dmy(hd.connectedOn) : '')],
        ['Last sync', hd.lastSyncAt ? new Date(hd.lastSyncAt).toLocaleString('en-IN') : 'Not yet', hd.lastSyncAt ? (hd.lastSyncOk ? 'OK - ' + hd.lastResult.checked + ' checked, ' + hd.lastResult.recovered + ' recovered' : 'Failed: ' + hd.lastError) : 'runs every 6 hours'],
        ['Success rate (7 days)', pct(hd.week.successRate), hd.week.paid + ' paid of ' + hd.week.started + ' started, ' + hd.week.abandoned + ' abandoned, ' + hd.week.failed + ' failed'],
        ...(hd.keyCheck ? [['Key check', hd.keyCheck.ok ? 'Working' : 'Problem', hd.keyCheck.ok ? hd.keyCheck.ms + ' ms' : hd.keyCheck.error]] : [])]
        .map(([n, v, sub]) => h('div', { class: 'kpi' }, h('div', { class: 'n' }, n), h('div', { class: 'v', style: n === 'Key check' && !hd.keyCheck.ok ? 'color:' + T.ruby : '' }, v), h('div', { class: 's' }, sub))));
    const hBox = h('div', {}, health());
    const run = async (label, fn) => { gmsg.className = 'msg'; gmsg.textContent = label; try { await fn(); gmsg.textContent = ''; } catch (e) { gmsg.className = 'msg bad'; gmsg.textContent = errText(e); } };
    const yr = st.years.find((y) => y.id === filters.yearId) || st.years[0]; const [mf, mt] = presetRange('month', st.today, yr);
    const fromI = h('input', { type: 'date', value: mf }); const toI = h('input', { type: 'date', value: mt });
    const report = () => run('Asking Razorpay for settlements.', async () => { const r = await call('settlements', { from: fromI.value, to: toI.value }); const t = r.totals;
      rep.replaceChildren(r.note ? h('p', { class: 'mut' }, r.note) : null,
        dataTable(['Online money (' + dmy(r.from) + ' to ' + dmy(r.to) + ')', 'Amount'], [['Gross received online', money(t.grossPaise)], ['Refunded through Razorpay', '-' + money(t.refundsPaise)], ['Razorpay fees', '-' + money(t.feesPaise)], ['GST on Razorpay fees', money(t.taxPaise) + ' (inside the fees)'], ['Expected in your bank', money(t.netExpectedPaise)], ['Settled to your bank (in these dates)', money(t.settledPaise)], ['Payments not settled yet', t.unsettledCount + ' (' + money(t.unsettledPaise) + ')']]),
        r.settlements.length ? h('div', {}, h('h5', {}, 'Settlements'), dataTable(['Date', 'UTR', 'Amount', 'Fees', 'GST', 'Payments', 'Ours', 'Status'], r.settlements.map((x) => [new Date(x.at).toLocaleDateString('en-IN'), x.utr || '-', money(x.amountPaise), money(x.feesPaise), money(x.taxPaise), x.items, x.ourPayments + ' (' + money(x.ourAmountPaise) + ')', x.status]))) : null,
        r.unsettled.length ? h('details', {}, h('summary', {}, 'Payments not yet settled (' + r.unsettled.length + ')'), dataTable(['Receipt', 'Date', 'Amount', 'Razorpay id'], r.unsettled.map((u) => [u.receiptNo, dmy(u.date), money(u.paise), u.paymentId]))) : null); });
    view.replaceChildren(hBox, h('div', { class: 'chips', style: 'margin:10px 0' },
      canRec ? h('button', { class: 'b p', type: 'button', onclick: () => run('Checking Razorpay.', async () => { const r = await call('gatewaySync'); hd = await call('gatewayHealth'); hBox.replaceChildren(health()); gmsg.className = 'msg ok'; gmsg.textContent = 'Synced: ' + r.checked + ' payment(s) checked, ' + r.recovered + ' recorded that the browser missed, ' + r.feesFilled + ' fee(s) filled in, ' + r.failures + ' failure(s) noted, ' + r.dashboardRefunds + ' dashboard refund(s) booked.'; }) }, 'Sync with Razorpay now') : null,
      h('button', { class: 'b', type: 'button', onclick: () => run('Checking the keys.', async () => { hd = await call('gatewayHealth', { check: true }); hBox.replaceChildren(health()); }) }, 'Check the keys')), gmsg,
      h('div', { class: 'card' }, h('h5', {}, 'Settlements and charges'), h('div', { class: 'chips' }, h('label', { class: 'f' }, 'From', fromI), h('label', { class: 'f' }, 'To', toI), h('button', { class: 'b', type: 'button', onclick: report }, 'Show')), rep),
      h('p', { class: 'mut' }, 'Payments are confirmed by Razorpay\'s own records, never by the browser alone. Every 6 hours AZIZ also checks Razorpay for payments the browser missed, Razorpay fees and refunds made in your Razorpay dashboard. Test payments are never mixed into live totals: test and live keys are separate accounts.'));
  }

  // ---------- Settings ----------
  async function settings() {
    const lf = st.lateFee || {}; const m = h('p', { class: 'msg', role: 'status' });
    const on = h('input', { type: 'checkbox', checked: lf.on === true, disabled: !st.canWrite }); const grace = h('input', { type: 'number', min: 0, max: 90, value: lf.graceDays || 0, disabled: !st.canWrite });
    const flat = h('input', { type: 'number', min: 0, step: 1, value: (lf.flatPaise || 0) / 100, disabled: !st.canWrite }); const per = h('input', { type: 'number', min: 0, step: 1, value: (lf.perDayPaise || 0) / 100, disabled: !st.canWrite }); const cap = h('input', { type: 'number', min: 0, step: 1, value: (lf.capPaise || 0) / 100, disabled: !st.canWrite });
    const cats = h('input', { value: st.categories.filter((c) => !['tuition', 'admission', 'exam', 'transport', 'library', 'lab', 'computer', 'sports', 'hostel', 'uniform', 'books', 'development', 'excursion', 'events', 'canteen', 'other'].includes(c)).join(', '), placeholder: 'e.g. robotics, swimming', disabled: !st.canWrite, style: 'min-width:280px' });
    const save = async () => { m.className = 'msg'; m.textContent = 'Saving.'; try { await call('settingsSave', { lateFee: { on: on.checked, graceDays: Number(grace.value), flat: Number(flat.value), perDay: Number(per.value), cap: Number(cap.value) }, categories: cats.value.split(',').map((x) => x.trim()).filter(Boolean) }); st = await call('status'); m.className = 'msg ok'; m.textContent = 'Saved. Late fees are added once a day, early morning.'; } catch (e) { m.className = 'msg bad'; m.textContent = errText(e); } };
    const action = (label, what, confirmText) => h('button', { class: 'b', type: 'button', disabled: !st.canWrite, onclick: async (ev) => { if (confirmText && !confirm(confirmText)) return; ev.target.disabled = true; m.className = 'msg'; m.textContent = 'Working.'; try { const r = await call(what); m.className = 'msg ok'; m.textContent = what === 'rebuild' ? 'Rebuilt ' + r.students + ' student ledgers.' : 'Switched off.'; if (what === 'disable') setTimeout(() => mountFinOwner(box, { schoolId, schoolName, onEnabledChange }), 600); } catch (e) { m.className = 'msg bad'; m.textContent = errText(e); } finally { ev.target.disabled = false; } } }, label);
    view.replaceChildren(h('div', { class: 'card' }, h('h5', {}, 'Late fee'), h('p', { class: 'mut' }, 'Added as its own bill when a fee is still unpaid after the grace days. A flat amount, an amount per day, or both, up to the cap (0 = no cap). It stops growing once the fee is paid.'),
      h('div', { class: 'chips' }, h('label', {}, on, ' Charge late fees'), h('label', { class: 'f' }, 'Grace days', grace), h('label', { class: 'f' }, 'Flat (Rs)', flat), h('label', { class: 'f' }, 'Per day (Rs)', per), h('label', { class: 'f' }, 'Cap (Rs)', cap))),
      h('div', { class: 'card', style: 'margin-top:10px' }, h('h5', {}, 'Your own fee categories'), h('p', { class: 'mut' }, 'Built in: ' + ['tuition', 'admission', 'exam', 'transport', 'library', 'lab', 'computer', 'sports', 'hostel', 'uniform', 'books', 'development', 'excursion', 'events', 'canteen', 'other'].map(catNameOf).join(', ') + '.'), cats),
      st.canWrite ? h('div', { class: 'chips', style: 'margin-top:10px' }, h('button', { class: 'b p', type: 'button', onclick: save }, 'Save settings')) : null,
      h('div', { class: 'card', style: 'margin-top:10px' }, h('h5', {}, 'Ledger'), h('p', { class: 'mut' }, 'Switched on ' + (st.enabledAt ? new Date(st.enabledAt).toLocaleString('en-IN') : '') + '. Rebuild recalculates every student from the stored records (the totals stay the same unless something was missed). Switching off returns the Fees page and parent portal to the old screens; the bills are kept.'),
        h('div', { class: 'chips' }, action('Rebuild all ledgers', 'rebuild'), action('Switch off', 'disable', 'Switch off the Financial Centre? The old Fees screens come back. Bills are kept and switching on again reuses them.'))), m);
    function catNameOf(c) { return st.categoryNames[c] || c; }
  }

  go(tabs.some((t) => t[0] === kept.on) ? kept.on : 'overview'); // Batch 50: back to the tab you were on
}

// Opens a receipt in the receipt designer (A4, A5, A6, thermal, PDF, print, share). load() returns the server's receipt; reprints are counted as duplicate copies.
async function showReceipt(load, copy = 'duplicate') {
  try { const r = await load(); if (!r) return; await openReceipt({ h }, { data: r, copy: r.kind === 'ack' ? 'original' : copy }); }
  catch (e) { alert(errText(e)); }
}
async function creditNotePdf(call, refundId, schoolName, row) {
  try {
    const d = row || (await call('refunds')).rows.find((x) => x.id === refundId); if (!d) return;
    const pdf = buildPdf({ centre: schoolName, title: 'Credit note ' + d.creditNoteNo, period: 'Refund against receipt ' + d.receiptNo, generatedAt: istNow(),
      kpis: [{ name: 'Refunded', value: money(d.paise) }, { name: 'Student', value: d.name }, { name: 'Date', value: dmy(d.date) }, { name: 'Paid back', value: d.route === 'razorpay' ? 'Through Razorpay' : 'By the school' }],
      sections: [{ title: 'Details', head: ['Item', 'Value'], rows: [['Credit note', d.creditNoteNo], ['Against receipt', d.receiptNo], ['Reason', d.reason], ['Amount', money(d.paise)]] }] });
    saveBlob(new Blob([pdf], { type: 'application/pdf' }), 'credit-note-' + d.creditNoteNo + '.pdf');
  } catch (e) { alert(errText(e)); }
}
// A student's profile (owner view and family view share it).
function profileView(p, { canWrite = false, onAdjust, reload, categories = [], names = {}, family = false, openReceipt: openR = null } = {}) {
  const out = h('div', {});
  out.append(h('div', { class: 'head' }, h('h4', {}, p.student.name + (p.student.admissionNo ? ' (' + p.student.admissionNo + ')' : '')), p.student.guardianName ? h('span', { class: 'mut' }, 'Parent: ' + p.student.guardianName) : null));
  if (!p.years.length) { out.append(h('p', { class: 'mut' }, 'No fee records yet.')); return out; }
  out.append(h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('div', { class: 'n' }, 'Billed (all years)'), h('div', { class: 'v' }, money(p.lifetime.netPaise))), h('div', { class: 'kpi' }, h('div', { class: 'n' }, 'Paid'), h('div', { class: 'v' }, money(p.lifetime.paidPaise))),
    h('div', { class: 'kpi' }, h('div', { class: 'n' }, 'Outstanding'), h('div', { class: 'v' }, money(p.lifetime.balancePaise)), p.priorDuePaise ? h('div', { class: 's' }, money(p.priorDuePaise) + ' from earlier years') : null),
    h('div', { class: 'kpi' }, h('div', { class: 'n' }, 'Advance'), h('div', { class: 'v' }, money(p.lifetime.advancePaise)))));
  for (const y of p.years) {
    const t = y.totals; const msg = h('p', { class: 'msg', role: 'status' });
    const tiles = h('div', { class: 'tiles' }, y.months.map((m) => h('div', { class: 'tile ' + m.state, title: monthLabel(m.month) + ': ' + money(m.balancePaise) + ' to pay' }, h('b', {}, monthLabel(m.month)), money(m.netPaise), h('div', { class: 'mut' }, m.state === 'paid' ? 'Paid' : m.state === 'overdue' ? 'Overdue ' + money(m.overduePaise) : m.state === 'part' ? 'Part paid' : m.state === 'due' ? 'Due' : 'Upcoming'))));
    const bills = dataTable(['Fee', 'Due', 'Amount', 'Discount', 'Concession', 'Adjust', 'Net', 'Paid', 'Balance', 'Status'], y.bills.map((b) => [b.name, dmy(b.dueOn), money(b.grossPaise), (b.discountPaise || b.earlyPaise) ? '-' + money((b.discountPaise || 0) + (b.earlyPaise || 0)) + (b.earlyPaise ? ' (early)' : '') : '', b.concessionPaise ? '-' + money(b.concessionPaise) : '', b.adjustPaise ? money(b.adjustPaise) : '', money(b.netPaise), money(b.paidPaise), money(b.balancePaise),
      (b.overduePaise ? 'Overdue' : STATE[b.state] || b.state)]));
    const timeline = h('ul', { style: 'margin:0;padding-left:18px' }, y.timeline.map((e) => h('li', { style: 'margin:3px 0' }, dmy(e.date) + ' - ' + e.text + ' ' + money(e.paise))));
    const box = h('div', { class: 'card', style: 'margin-top:12px' }, h('h5', {}, h('span', {}, y.label + (y.className ? ' - ' + y.className + (y.sectionName ? ' ' + y.sectionName : '') : '')), statusPillPlain(t.status)),
      h('p', {}, 'Billed ' + money(t.grossPaise) + (t.concessionPaise ? ', concession -' + money(t.concessionPaise) : '') + (t.adjustPaise ? ', adjustments ' + money(t.adjustPaise) : '') + ' = ' + money(t.netPaise) + '. Paid ' + money(t.paidPaise) + '. Balance ' + money(t.balancePaise)
        + (t.overduePaise ? ' (' + money(t.overduePaise) + ' overdue)' : '') + (t.advancePaise ? '. Advance ' + money(t.advancePaise) : '') + (t.writtenOffPaise ? '. Written off ' + money(t.writtenOffPaise) : '') + '.'),
      y.months.length ? h('div', {}, h('h5', {}, 'Months'), tiles) : null,
      y.deadlines.length ? h('p', {}, h('b', {}, 'Next to pay: '), y.deadlines.slice(0, 4).map((x) => x.name + ' ' + money(x.balancePaise) + ' by ' + dmy(x.dueOn) + (x.overdue ? ' (overdue)' : '')).join('; ')) : h('p', { class: 'msg ok' }, 'Nothing left to pay for this year.'),
      y.deadlines.some((x) => x.earlyOffer) ? h('p', { class: 'msg ok' }, y.deadlines.filter((x) => x.earlyOffer).slice(0, 3).map((x) => 'Pay ' + x.name + ' in full by ' + dmy(x.earlyOffer.byDate) + ' to save ' + money(x.earlyOffer.savePaise) + '.').join(' ')) : null,
      (y.discounts || []).length ? h('details', {}, h('summary', {}, 'Discounts and scholarships'), dataTable(['Type', 'Value', 'Applies to', 'Status'].concat(family ? [] : ['Reason']), y.discounts.map((x) => [({ sibling: 'Sibling', merit: 'Merit scholarship', assistance: 'Financial assistance', staff: 'Staff child', early: 'Early payment', other: 'Other' })[x.type] || x.type, x.kind === 'percent' ? x.value + '%' : money(x.value * 100), x.categories.length ? x.categories.join(', ') : 'All fees', x.status === 'approved' ? 'In force' : x.status].concat(family ? [] : [x.reason])))) : null,
      h('details', { open: !family }, h('summary', {}, 'Bills'), bills), h('details', {}, h('summary', {}, 'Payment timeline'), timeline),
      y.payments.length ? h('details', { open: family }, h('summary', {}, 'Receipts'), h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Receipt', 'Date', 'Method', 'Amount', 'Status', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, y.payments.map((x) => h('tr', {}, h('td', {}, x.receiptNo), h('td', {}, dmy(x.date)), h('td', {}, METHOD[x.method] || x.method), h('td', { class: 'r' }, money(x.paise)),
          h('td', {}, x.voided ? 'Reversed' : x.status === 'pending' ? 'Cheque waiting' : x.status === 'bounced' ? 'Cheque bounced' : 'Paid'),
          h('td', {}, openR && !x.voided && x.status !== 'bounced' && (!family || x.hasReceipt) ? h('button', { class: 'b', type: 'button', style: 'font-size:.78em;padding:3px 8px', onclick: () => openR(x.id) }, x.status === 'pending' ? 'Acknowledgement' : 'Receipt') : null))))))) : null,
      y.concessions.length ? h('details', {}, h('summary', {}, 'Concessions'), dataTable(['Date', 'Kind', 'Amount'], y.concessions.map((c) => [dmy(c.givenOn), c.kind || '-', money(c.paise)]))) : null,
      !family && y.adjustments.length ? h('details', {}, h('summary', {}, 'Adjustments'), dataTable(['Date', 'Amount', 'Reason', 'By'], y.adjustments.map((a) => [dmy(a.date), money(a.paise), a.reason, a.byEmail]))) : null);
    if (canWrite && onAdjust) {
      const bill = h('select', {}, h('option', { value: '' }, 'New extra charge'), y.bills.map((b) => h('option', { value: b.id }, b.name + ' (' + money(b.netPaise) + ')')));
      const amt = h('input', { type: 'number', step: 1, placeholder: 'Rs (minus to reduce)', style: 'width:150px' }); const why = h('input', { placeholder: 'Reason (required)', maxLength: 200, style: 'min-width:200px' });
      const nm = h('input', { placeholder: 'Charge name', maxLength: 60 }); const cat = h('select', {}, categories.map((c) => h('option', { value: c }, names[c] || c)));
      const due = h('input', { type: 'date', value: p.today });
      const extraBox = h('span', { style: 'display:contents' }, nm, cat, due); bill.addEventListener('change', () => { extraBox.style.display = bill.value ? 'none' : 'contents'; });
      box.append(h('details', {}, h('summary', {}, 'Adjust a bill or add an extra charge'), h('div', { class: 'chips', style: 'margin-top:6px' }, bill, extraBox, amt, why,
        h('button', { class: 'b', type: 'button', onclick: async (ev) => { ev.target.disabled = true; msg.className = 'msg'; msg.textContent = 'Saving.';
          try { const r = await onAdjust({ studentId: p.student.studentId, yearId: y.yearId, billId: bill.value || undefined, amount: Number(amt.value), reason: why.value, name: nm.value, category: cat.value, dueOn: due.value }); msg.className = 'msg ok'; msg.textContent = r && r.requested ? 'Sent for approval (see Approvals).' : 'Saved.'; if (!(r && r.requested)) reload && reload(); }
          catch (e) { msg.className = 'msg bad'; msg.textContent = errText(e); ev.target.disabled = false; } } }, 'Save'))), msg);
    }
    out.append(box);
  }
  if (p.years.length > 1) out.append(h('div', { class: 'card', style: 'margin-top:12px' }, h('h5', {}, 'Year by year'), dataTable(['Year', 'Class', 'Billed', 'Paid', 'Balance'], p.years.map((y) => [y.label, y.className, money(y.totals.netPaise), money(y.totals.paidPaise), money(y.totals.balancePaise)]))));
  return out;
}
const statusPillPlain = (x) => h('span', { class: 'pill ' + (x === 'full' ? 'ok' : x === 'unpaid' ? 'bad' : x === 'partial' ? 'warn' : '') }, STATUS[x] || x);

function statementPdf(p, schoolName) {
  const sections = [];
  for (const y of p.years) {
    sections.push({ title: y.label + (y.className ? ' - ' + y.className : ''), note: 'Billed ' + money(y.totals.grossPaise) + ', concession ' + money(y.totals.concessionPaise) + ', net ' + money(y.totals.netPaise) + ', paid ' + money(y.totals.paidPaise) + ', balance ' + money(y.totals.balancePaise) + (y.totals.advancePaise ? ', advance ' + money(y.totals.advancePaise) : '') + '.',
      head: ['Fee', 'Due', 'Net', 'Paid', 'Balance'], rows: y.bills.map((b) => [b.name, dmy(b.dueOn), money(b.netPaise), money(b.paidPaise), money(b.balancePaise)]) });
    if (y.payments.length) sections.push({ title: 'Receipts ' + y.label, head: ['Receipt', 'Date', 'Method', 'Amount', 'Status'], rows: y.payments.map((x) => [x.receiptNo, dmy(x.date), METHOD[x.method] || x.method, money(x.paise), x.voided ? 'Voided' : 'Paid']) });
  }
  const pdf = buildPdf({ centre: schoolName, title: 'Fee statement', period: p.student.name + (p.student.admissionNo ? ' (' + p.student.admissionNo + ')' : ''), generatedAt: istNow(),
    kpis: [{ name: 'Billed', value: money(p.lifetime.netPaise) }, { name: 'Paid', value: money(p.lifetime.paidPaise) }, { name: 'Outstanding', value: money(p.lifetime.balancePaise) }, { name: 'Advance', value: money(p.lifetime.advancePaise) }], sections });
  saveBlob(new Blob([pdf], { type: 'application/pdf' }), 'fee-statement-' + fileSafe(p.student.name) + '.pdf');
}

// ================= parent portal =================
// Shows the family's bills when the school switched the Financial Centre on. onData(enabled, balancePaise) lets the old screen hide its summary.
export async function mountFinParent(box, { schoolId, studentId, schoolName = 'School', onData } = {}) {
  style(); box.replaceChildren();
  let p; try { p = (await httpsCallable(fns, 'schoolFinMine')({ schoolId, studentId })).data; } catch { if (onData) onData(false); return; }
  if (!p || !p.enabled) { if (onData) onData(false); return; }
  if (onData) onData(true, p.lifetime.balancePaise);
  const openR = (no) => showReceipt(async () => (await httpsCallable(fns, 'schoolFinMine')({ schoolId, studentId, receiptNo: no })).data.receipt);
  const pr = p.prefs || { email: true, push: true }; const pm = h('span', { class: 'mut', role: 'status' });
  const setPref = async () => { pm.textContent = 'Saving.'; try { await httpsCallable(fns, 'schoolFinMine')({ schoolId, studentId, prefs: { email: em.checked, push: pu.checked } }); pm.textContent = 'Saved.'; } catch { pm.textContent = 'Could not save. Try again.'; } };
  const em = h('input', { type: 'checkbox', checked: pr.email !== false, onchange: setPref }); const pu = h('input', { type: 'checkbox', checked: pr.push !== false, onchange: setPref });
  const root = h('div', { class: 'fc' }, h('div', { class: 'chips', style: 'margin-bottom:6px' }, h('button', { class: 'b', type: 'button', onclick: () => statementPdf(p, schoolName) }, 'Download fee statement (PDF)')), profileView(p, { family: true, openReceipt: openR }),
    h('details', { class: 'card', style: 'margin-top:10px' }, h('summary', {}, 'Fee reminders from the school'), h('div', { class: 'chips', style: 'margin-top:6px' }, h('label', {}, em, ' By email'), h('label', {}, pu, ' By app notification'), pm)));
  box.append(root);
}

export const _test = { presetRange, money, short, pct };

// Batch 21f: Students list → Record payment. Opens Fees & Finance with this student in the payment form.
document.addEventListener('aziz-fin-pay', (e) => { const id = e.detail && e.detail.studentId; if (!id) return; const go = () => (payHook ? payHook(id) : null); document.querySelector('#owner-dashboard')?.dispatchEvent(new CustomEvent('ui-open', { detail: 'fees' })); setTimeout(go, 250); });
