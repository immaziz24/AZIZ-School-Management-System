// The driver's page (feature 082). It reads the school, the route and the private key from the link, then sends the phone's position every few seconds.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
import { readDriverLink } from './gapfix8.mjs?v=gf8-1';

const link = readDriverLink(location.search, location.hash);
const $ = (id) => document.getElementById(id);
const call = (name) => httpsCallable(getFunctions(app, 'asia-south1'), name);
const SEND_EVERY_MS = 10000;
let watchId = null; let lastSent = 0; let wake = null; let sending = false;

if (!link) {
  $('state').textContent = 'This link is not complete. Ask the school for the driver link again.';
  $('start').disabled = true;
} else {
  $('where').textContent = 'Route: ' + link.route;
}
const show = (text) => { $('state').textContent = text; };
async function send(pos) {
  const now = Date.now();
  if (sending || now - lastSent < SEND_EVERY_MS) return;
  sending = true; lastSent = now;
  try {
    await call('busPing')({ schoolId: link.school, routeId: link.route, key: link.key, lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, speed: pos.coords.speed ?? undefined });
    show('Sharing. Last sent at ' + new Date().toLocaleTimeString() + '.');
  } catch (error) {
    if (error?.code === 'functions/permission-denied') { stop(false); show('This link is no longer valid. Ask the school for a new one.'); }
    else show('Could not send just now. Still trying.');
  } finally { sending = false; }
}
async function start() {
  if (!navigator.geolocation) { show('This phone cannot share its location in the browser.'); return; }
  $('start').disabled = true; $('stop').disabled = false; show('Finding your position.');
  try { wake = await navigator.wakeLock?.request('screen'); } catch { wake = null; }
  watchId = navigator.geolocation.watchPosition(send, (err) => {
    show(err.code === 1 ? 'Location is blocked. Allow location for this page, then press Start again.' : 'Could not get a position. Move to open sky and wait.');
    if (err.code === 1) stop(false);
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
}
async function stop(tell = true) {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null; try { await wake?.release(); } catch { /* the screen lock is already gone */ }
  wake = null; $('start').disabled = false; $('stop').disabled = true;
  if (tell && link) { try { await call('busStop')({ schoolId: link.school, routeId: link.route, key: link.key }); show('Stopped. Parents no longer see the bus.'); } catch { show('Stopped on this phone.'); } }
}
$('start').addEventListener('click', start);
$('stop').addEventListener('click', () => stop(true));
document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible' && watchId !== null && !wake) { try { wake = await navigator.wakeLock?.request('screen'); } catch { wake = null; } } });
