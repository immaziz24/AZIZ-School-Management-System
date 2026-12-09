// Gap fixes, batch 8: fingerprint machine import (feature 126) and bus location (feature 082). Pure functions, so they can be tested on their own.

// ---------- 126: staff attendance from a fingerprint machine's exported file ----------
// AZIZ cannot talk to a machine directly. Most machines export their punches (CSV, TXT or DAT) to a USB stick. This reads that file.
const pad = (n) => String(n).padStart(2, '0');
const realDate = (y, m, d) => {
  if (!(y >= 2020 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? y + '-' + pad(m) + '-' + pad(d) : '';
};
const ISO_DATE = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/;
const DMY_DATE = /(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/;
const CLOCK = /(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?/;

// One line is: the person's number on the machine, a date and a time, in any order, split by commas, tabs, semicolons or spaces.
// Dates written with slashes are read as day/month/year, the Indian way.
export function parseLine(line) {
  let rest = String(line ?? '').trim();
  if (!rest) return null;
  let date = '';
  const iso = rest.match(ISO_DATE);
  if (iso) { date = realDate(Number(iso[1]), Number(iso[2]), Number(iso[3])); rest = rest.replace(iso[0], ' '); }
  else { const dmy = rest.match(DMY_DATE); if (dmy) { date = realDate(Number(dmy[3]), Number(dmy[2]), Number(dmy[1])); rest = rest.replace(dmy[0], ' '); } }
  const clock = rest.match(CLOCK);
  if (!date || !clock) return null;
  let h = Number(clock[1]); const m = Number(clock[2]); const ap = (clock[3] || '').toLowerCase();
  if (ap) { if (h < 1 || h > 12) return null; h = (h % 12) + (ap === 'pm' ? 12 : 0); }
  if (h > 23 || m > 59) return null;
  rest = rest.replace(clock[0], ' ');
  const id = rest.split(/[\s,;|]+/).find((t) => /^[A-Za-z0-9_-]{1,20}$/.test(t));
  if (!id) return null;
  return { id, date, time: pad(h) + ':' + pad(m) };
}
// Lines that cannot be read (a header row, a blank line, a damaged line) are counted, not guessed at.
export function parsePunches(text) {
  const rows = []; let skipped = 0;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const row = parseLine(line);
    if (row) rows.push(row); else skipped += 1;
  }
  return { rows, skipped };
}
// The first punch of each person on each day.
export function firstPunches(rows) {
  const out = new Map();
  for (const r of rows) { const key = r.id + '|' + r.date; const old = out.get(key); if (!old || r.time < old.time) out.set(key, r); }
  return [...out.values()];
}
export const validClock = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v ?? ''));
// map: { machineNumber: staffUid }. existing: a Set of "date_uid" that already have a record. today: YYYY-MM-DD.
// A punch marks the teacher present, or late after the late time. Nobody is marked absent: no punch may just mean leave or a broken machine.
export function planImport({ punches, map, lateAfter, existing, today }) {
  const late = validClock(lateAfter) ? lateAfter : '09:15';
  const records = []; const unknown = new Set(); let skipped = 0; let future = 0;
  const tomorrow = new Date(Date.parse(today + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
  for (const p of firstPunches(punches)) {
    const uid = map && Object.prototype.hasOwnProperty.call(map, p.id) ? map[p.id] : '';
    if (!uid) { unknown.add(p.id); continue; }
    if (p.date > tomorrow) { future += 1; continue; }
    if (existing && existing.has(p.date + '_' + uid)) { skipped += 1; continue; }
    records.push({ uid, date: p.date, time: p.time, status: p.time > late ? 'late' : 'present' });
  }
  records.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.uid < b.uid ? -1 : 1));
  return { records, unknown: [...unknown].sort(), skipped, future, late };
}
// The numbers typed on the screen, as { machineNumber: uid }. Returns an error text when two teachers share a number or a number is odd.
export function buildMap(entries) {
  const map = {}; const seen = new Set();
  for (const { uid, number } of entries) {
    const n = String(number ?? '').trim();
    if (!n) continue;
    if (!/^[A-Za-z0-9_-]{1,20}$/.test(n)) return { error: 'A machine number can use letters, digits, - and _ only (up to 20).' };
    if (seen.has(n)) return { error: 'Number ' + n + ' is used twice. Each teacher needs their own.' };
    seen.add(n); map[n] = uid;
  }
  return { map };
}
export const invertMap = (map) => Object.fromEntries(Object.entries(map || {}).map(([number, uid]) => [uid, number]));

// ---------- 082: where the bus is ----------
export const BUS_LIVE_MS = 2 * 60000;
export const BUS_RECENT_MS = 15 * 60000;
// live: a position in the last 2 minutes while the driver is sharing. recent: up to 15 minutes old. off: stopped or older.
export function busState(loc, nowMs) {
  if (!loc || !Number.isFinite(loc.atMs) || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lng)) return 'off';
  const age = nowMs - loc.atMs;
  if (loc.sharing === true && age <= BUS_LIVE_MS) return 'live';
  if (loc.sharing === true && age <= BUS_RECENT_MS) return 'recent';
  return 'off';
}
export function busAgeText(loc, nowMs) {
  if (!loc || !Number.isFinite(loc.atMs)) return 'No position yet.';
  const secs = Math.max(0, Math.round((nowMs - loc.atMs) / 1000));
  if (secs < 60) return 'Updated ' + secs + ' seconds ago.';
  const mins = Math.round(secs / 60);
  if (mins < 120) return 'Updated ' + mins + ' minute' + (mins === 1 ? '' : 's') + ' ago.';
  return 'Last seen ' + Math.round(mins / 60) + ' hours ago.';
}
export const busStateText = (state) => (state === 'live' ? 'On the way (live)' : state === 'recent' ? 'Position is a few minutes old' : 'Not sharing right now');
const clampNum = (n) => (Number.isFinite(n) ? Math.round(n * 1e5) / 1e5 : 0);
export function mapEmbedUrl(lat, lng) {
  const la = clampNum(lat); const lo = clampNum(lng);
  return 'https://www.openstreetmap.org/export/embed.html?bbox=' + [lo - 0.006, la - 0.004, lo + 0.006, la + 0.004].map((n) => n.toFixed(5)).join(',') + '&layer=mapnik&marker=' + la + ',' + lo;
}
export const mapLink = (lat, lng) => 'https://www.openstreetmap.org/?mlat=' + clampNum(lat) + '&mlon=' + clampNum(lng) + '#map=16/' + clampNum(lat) + '/' + clampNum(lng);
// The key goes after the # so it is never sent to the web server or kept in its logs.
export const driverLink = (origin, schoolId, routeId, key) => origin + '/track.html?school=' + encodeURIComponent(schoolId) + '&route=' + encodeURIComponent(routeId) + '#key=' + encodeURIComponent(key);
export function readDriverLink(search, hash) {
  const q = new URLSearchParams(search || ''); const h = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  const out = { school: q.get('school') || '', route: q.get('route') || '', key: h.get('key') || '' };
  return /^[A-Za-z0-9_-]{1,60}$/.test(out.school) && /^[A-Za-z0-9_-]{1,60}$/.test(out.route) && out.key.length >= 20 ? out : null;
}
