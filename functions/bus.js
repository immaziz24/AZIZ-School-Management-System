'use strict';
// Bus location (feature 082). Pure rules only. The driver has no login, so the driver's phone proves itself with a private key in its link.
// Only a hash of the key is stored, so even someone who can read the database cannot rebuild a driver link.
const crypto = require('crypto');

const ID = /^[A-Za-z0-9_-]{1,60}$/;
const THROTTLE_MS = 4000;

const newKey = () => crypto.randomBytes(24).toString('base64url');
const hashKey = (key) => crypto.createHash('sha256').update(String(key)).digest('hex');
function keyMatches(key, hash) {
  if (typeof key !== 'string' || key.length < 20 || key.length > 80 || typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) return false;
  const a = Buffer.from(hashKey(key), 'hex'); const b = Buffer.from(hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// A position from a phone. Coordinates are kept to 5 decimals (about a metre).
function validPing(p) {
  const x = p || {};
  const lat = Number(x.lat); const lng = Number(x.lng);
  if (typeof x.lat === 'boolean' || typeof x.lng === 'boolean' || x.lat === null || x.lng === null || x.lat === '' || x.lng === '') return { ok: false, error: 'No position.' };
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return { ok: false, error: 'That position is not valid.' };
  if (lat === 0 && lng === 0) return { ok: false, error: 'That position is not valid.' };
  const clean = { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5 };
  const acc = Number(x.accuracy); if (x.accuracy !== undefined && x.accuracy !== null && Number.isFinite(acc) && acc >= 0 && acc <= 100000) clean.accuracy = Math.round(acc);
  const spd = Number(x.speed); if (x.speed !== undefined && x.speed !== null && Number.isFinite(spd) && spd >= 0 && spd <= 100) clean.speed = Math.round(spd * 10) / 10;
  return { ok: true, clean };
}
const idOk = (v) => typeof v === 'string' && ID.test(v);
// Skip a ping that comes too soon after the last one, so a busy phone cannot flood the database.
const tooSoon = (lastMs, nowMs) => Number.isFinite(lastMs) && nowMs - lastMs >= 0 && nowMs - lastMs < THROTTLE_MS;

module.exports = { newKey, hashKey, keyMatches, validPing, idOk, tooSoon, THROTTLE_MS };
