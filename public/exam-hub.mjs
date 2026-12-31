// AZIZ Exam Hub public pages (/exams and /exams/wb-anm-gnm), Volume 01 Mark 01 (W005, W008).
// Shows the real number of published practice papers from the server. While nothing is published, every start, buy and rank
// control stays hidden and the page says "Practice sets coming soon" with the optional email alert. No price is shown (W095).
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const set = (sel, fn) => { for (const el of document.querySelectorAll(sel)) fn(el); };
function show(published) {
  const total = Number(published && published.total) || 0;
  set('[data-papers]', (el) => { const k = el.dataset.papers; el.textContent = String(Number(published && published[k]) || 0); });
  set('[data-when-empty]', (el) => { el.hidden = total > 0; });
  set('[data-when-published]', (el) => { el.hidden = total === 0; }); // start / buy / rank controls: only once a paper is published
  set('[data-status]', (el) => { el.textContent = total ? total + ' practice paper' + (total === 1 ? '' : 's') + ' published' : 'Practice sets coming soon'; });
}
(async () => {
  try {
    const r = (await httpsCallable(getFunctions(app, 'asia-south1'), 'examHub')({ action: 'catalogue' })).data;
    const exam = (r.exams || []).find((x) => x.id === 'wb-anm-gnm'); show(exam ? exam.published : { total: 0 });
  } catch { show({ total: 0 }); set('[data-status]', (el) => { el.textContent = 'Practice sets coming soon'; }); }
})();
