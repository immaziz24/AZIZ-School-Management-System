'use strict';
// Gap fixes, batch 3: push quiet hours (feature 150) and per-school rate limits (feature 108).
// The rules are plain functions with no Firebase in them, so they can be tested alone. makeGate() joins them to the database.

const IST_OFFSET_MIN = 330; // The schools are in India. Quiet hours are read as India time.
const HHMM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

// ---- quiet hours -------------------------------------------------------------------------------------------------
function validQuiet(cfg) {
  return Boolean(cfg) && cfg.on === true && typeof cfg.start === 'string' && typeof cfg.end === 'string'
    && HHMM.test(cfg.start) && HHMM.test(cfg.end) && cfg.start !== cfg.end;
}
const localMinute = (nowMs, offsetMin) => (((Math.floor(nowMs / 60000) + offsetMin) % 1440) + 1440) % 1440;
// A window may cross midnight (21:00 to 07:00). The start is inside it; the end is not.
function inQuiet(nowMs, cfg, offsetMin = IST_OFFSET_MIN) {
  if (!validQuiet(cfg)) return false;
  const now = localMinute(nowMs, offsetMin); const s = toMin(cfg.start); const e = toMin(cfg.end);
  return s < e ? now >= s && now < e : now >= s || now < e;
}
// The moment the window ends, counted from now. Only meaningful while inQuiet is true.
function quietEndsAtMs(nowMs, cfg, offsetMin = IST_OFFSET_MIN) {
  const wait = (toMin(cfg.end) - localMinute(nowMs, offsetMin) + 1440) % 1440;
  return Math.floor(nowMs / 60000) * 60000 + (wait === 0 ? 1440 : wait) * 60000;
}

// ---- rate limits -------------------------------------------------------------------------------------------------
const HOUR = 3600000;
const DEFAULT_LIMITS = {
  'owner-actions': { max: 120, windowMs: HOUR },
  'restore': { max: 5, windowMs: HOUR },
  'restore-preview': { max: 20, windowMs: HOUR },
  'fee-reminders': { max: 10, windowMs: HOUR },
  'desk-actions': { max: 300, windowMs: HOUR },
  'password-reset': { max: 30, windowMs: HOUR },
  'promote': { max: 5, windowMs: HOUR },
  'push': { max: 60, windowMs: HOUR },
};
// The platform may raise or lower a limit for every school (defaults) or for one school (schools). Anything not a whole number of 1 or more is ignored.
function limitFor(overrides, schoolId, bucket) {
  const base = DEFAULT_LIMITS[bucket];
  if (!base) return null;
  const pick = [overrides && overrides.schools && overrides.schools[schoolId] && overrides.schools[schoolId][bucket], overrides && overrides.defaults && overrides.defaults[bucket]]
    .find((v) => Number.isInteger(v) && v >= 1 && v <= 1000000);
  return pick === undefined ? base : { ...base, max: pick };
}
// A fixed window per school and bucket. Counting starts at the first request and resets when the window has passed.
function decide(state, nowMs, limit) {
  const stale = !state || !(state.windowStartMs <= nowMs) || nowMs - state.windowStartMs >= limit.windowMs;
  const cur = stale ? { windowStartMs: nowMs, count: 0, blocked: (state && state.blocked) || 0 } : state;
  if (cur.count >= limit.max) {
    return { ok: false, retryAfterMs: cur.windowStartMs + limit.windowMs - nowMs, state: { ...cur, blocked: (cur.blocked || 0) + 1, lastBlockedMs: nowMs } };
  }
  return { ok: true, retryAfterMs: 0, state: { ...cur, count: cur.count + 1 } };
}

function makeGate({ db, logger, now = () => Date.now() }) {
  let cache = null;
  async function overrides() {
    const t = now();
    if (cache && t - cache.at < 60000) return cache.value;
    let value = null;
    try { const s = await db.doc('platformConfig/rateLimits').get(); value = s.exists ? s.data() : null; } catch { value = null; }
    cache = { at: t, value };
    return value;
  }
  // Takes one request from the school's allowance. Returns { ok, retryAfterMs }.
  async function takeRate(schoolId, bucket) {
    const limit = limitFor(await overrides(), schoolId, bucket);
    if (!limit) return { ok: true, retryAfterMs: 0 };
    const ref = db.doc('schools/' + schoolId + '/rateLimits/' + bucket);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const out = decide(snap.exists ? snap.data() : null, now(), limit);
      tx.set(ref, out.state);
      return { ok: out.ok, retryAfterMs: out.retryAfterMs };
    });
  }
  // For a callable function. Throws resource-exhausted when the school is over its allowance. A fault in the counter never blocks real work.
  async function enforceRate(schoolId, bucket, HttpsError) {
    let r;
    try { r = await takeRate(schoolId, bucket); } catch (error) { logger.warn('Rate counter unavailable', { schoolId, bucket }); return; }
    if (!r.ok) {
      logger.warn('Rate limit reached', { schoolId, bucket });
      const minutes = Math.max(1, Math.ceil(r.retryAfterMs / 60000));
      throw new HttpsError('resource-exhausted', 'Your school has made too many of these requests. Try again in about ' + minutes + ' minute' + (minutes === 1 ? '' : 's') + '.');
    }
  }
  // A phone notification: dropped if the school is over its hourly allowance, held until quiet hours end if it is night, otherwise sent.
  async function pushOrQueue(schoolId, audience, data, sendAudience) {
    let allowed = true;
    try { allowed = (await takeRate(schoolId, 'push')).ok; } catch { allowed = true; }
    if (!allowed) { logger.warn('Push rate limit reached', { schoolId }); return { sent: 0, queued: false, limited: true }; }
    let cfg = null;
    try { const s = await db.doc('schools/' + schoolId + '/settings/pushQuiet').get(); cfg = s.exists ? s.data() : null; } catch { cfg = null; }
    const t = now();
    if (inQuiet(t, cfg)) {
      await db.collection('schools/' + schoolId + '/pushQueue').add({ audience, data, releaseAtMs: quietEndsAtMs(t, cfg), createdAtMs: t });
      return { sent: 0, queued: true, limited: false };
    }
    return { sent: await sendAudience(schoolId, audience, data), queued: false, limited: false };
  }
  // Sends what was held, once quiet hours are over. If the owner moved the window, the message waits for the new end.
  async function releaseQueue(schoolId, sendAudience) {
    const snap = await db.collection('schools/' + schoolId + '/pushQueue').get();
    if (snap.empty) return { released: 0, held: 0 };
    let cfg = null;
    try { const s = await db.doc('schools/' + schoolId + '/settings/pushQuiet').get(); cfg = s.exists ? s.data() : null; } catch { cfg = null; }
    const t = now(); let released = 0; let held = 0;
    for (const item of snap.docs) {
      const q = item.data();
      if (inQuiet(t, cfg)) { held += 1; if (q.releaseAtMs <= t) await item.ref.update({ releaseAtMs: quietEndsAtMs(t, cfg) }); continue; }
      try { await sendAudience(schoolId, q.audience, q.data); } catch (error) { logger.error('Held push failed', { schoolId }); }
      await item.ref.delete(); released += 1;
    }
    return { released, held };
  }
  return { takeRate, enforceRate, pushOrQueue, releaseQueue };
}

module.exports = { IST_OFFSET_MIN, validQuiet, inQuiet, quietEndsAtMs, DEFAULT_LIMITS, limitFor, decide, makeGate };
