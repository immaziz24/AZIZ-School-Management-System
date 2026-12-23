// Firestore rules tests for feature 156 (configurable approval workflows). Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host) throw new Error('FIRESTORE_EMULATOR_HOST is not set. Run through firebase emulators:exec.');
const project = process.env.GCLOUD_PROJECT || 'demo-aziz';
if (!project.startsWith('demo-')) throw new Error('Refusing to run against non-demo project ' + project);
const base = `http://${host}/v1/projects/${project}/databases/(default)/documents`;
const docName = base.split('/v1/')[1];

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const tokenFor = (uid) => {
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({
    iss: 'https://securetoken.google.com/' + project, aud: project, sub: uid, user_id: uid,
    iat: now, auth_time: now, exp: now + 3600,
    firebase: { sign_in_provider: 'password', identities: {} },
  }) + '.';
};
const ADMIN = 'owner'; // Emulator-only token that bypasses rules, used for seeding.
const encode = (value) => {
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (Array.isArray(value)) return { arrayValue: value.length ? { values: value.map(encode) } : {} };
  if (Number.isInteger(value)) return { integerValue: String(value) };
  if (value && typeof value === 'object' && value.ts) return { timestampValue: value.ts };
  if (value && typeof value === 'object') return { mapValue: { fields: fields(value) } };
  throw new Error('Unsupported value');
};
const fields = (data) => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encode(value)]));
const headers = (who) => ({
  'Content-Type': 'application/json',
  ...(who ? { Authorization: 'Bearer ' + (who === ADMIN ? ADMIN : tokenFor(who)) } : {}),
});
const send = async (method, who, path, data) => {
  const response = await fetch(base + '/' + path, { method, headers: headers(who), ...(data ? { body: JSON.stringify({ fields: fields(data) }) } : {}) });
  await response.arrayBuffer();
  return response.status;
};
const set = (who, path, data) => send('PATCH', who, path, data);
const get = (who, path) => send('GET', who, path);
const remove = (who, path) => send('DELETE', who, path);
// One write with server-time fields, like the app's serverTimestamp(). mask defaults to the data's keys.
const write = async (who, path, data, times = [], mask = Object.keys(data)) => {
  const response = await fetch(base + ':commit', { method: 'POST', headers: headers(who), body: JSON.stringify({ writes: [{
    update: { name: docName + '/' + path, fields: fields(data) }, updateMask: { fieldPaths: mask },
    updateTransforms: times.map((fieldPath) => ({ fieldPath, setToServerValue: 'REQUEST_TIME' })),
  }] }) });
  await response.arrayBuffer();
  return response.status;
};
// A decision on step k, sent the way the app sends it: decisions.`k` plus server times.
const decide = (who, path, k, entry, rest, advance) => write(who, path,
  { decisions: { [k]: entry }, ...rest },
  ['decisions.`' + k + '`.at', ...(advance ? ['moved'] : [])],
  ['decisions.`' + k + '`', ...Object.keys(rest)]);

const school = 'schools/flow-school/';
const flow = (id) => school + 'customFlows/' + id;
const tk = (id) => school + 'flowTickets/' + id;
const config = {
  label: 'Lab equipment', enabled: true, steps: ['principal', 'accountant', 'owner'], highSteps: ['principal', 'accountant', 'owner'],
  threshold: 0, hours: 0, submitters: ['teacher', 'office'],
  fields: [{ label: 'Needed by', type: 'date', required: true }, { label: 'Lab', type: 'select', required: false, options: ['Physics', 'Chemistry'] }],
};
const start = (over = {}) => ({
  flow: 'F1', label: 'Lab equipment', role: 'teacher', details: 'Microscope', author: 't', name: 'Teacher', amount: 2500, hours: 0,
  chain: ['principal', 'accountant', 'owner'], step: 0, stage: 'principal', answers: { f1: '2026-12-30' }, labels: { f1: 'Needed by' },
  decisions: {}, deciders: [], acc: true, ...over,
});
const entry = (by, role, ok = true, esc = false, note = '') => ({ by, role, note, ok, esc });

test('feature 156 rules: builder, senders, ordered steps, shortcut, legacy and isolation', async () => {
  for (const [uid, role] of Object.entries({ o: 'owner', p: 'principal', a: 'accountant', t: 'teacher', u: 'teacher', f: 'office', s: 'staff' }))
    assert.equal(await set(ADMIN, school + 'members/' + uid, { role, active: true }), 200);

  // The builder: only the owner, only valid shapes.
  assert.equal(await set('t', flow('F1'), config), 403, 'teacher cannot build');
  assert.equal(await set('p', flow('F1'), config), 403, 'principal cannot build');
  for (const [why, bad] of [
    ['unknown approver', { ...config, steps: ['principal', 'teacher'] }],
    ['repeated step', { ...config, steps: ['owner', 'owner'] }],
    ['no steps', { ...config, steps: [] }],
    ['unknown sender', { ...config, submitters: ['parent'] }],
    ['fields not a list', { ...config, fields: 'none' }],
    ['nine fields', { ...config, fields: Array.from({ length: 9 }, (_, i) => ({ label: 'F' + i, type: 'text', required: false })) }],
    ['hours too high', { ...config, hours: 721 }],
    ['extra key', { ...config, colour: 'red' }],
  ]) assert.equal(await set('o', flow('BAD'), bad), 403, why);
  assert.equal(await set('o', flow('F1'), config), 200, 'owner builds');
  assert.equal(await set('o', flow('F1'), { ...config, label: 'Lab equipment', enabled: true }), 200, 'owner edits');
  assert.equal(await get('f', flow('F1')), 200, 'office reads workflows');
  assert.equal(await get('s', flow('F1')), 200, 'staff reads workflows');

  // Sending a request.
  const t1 = tk('T1');
  for (const [why, who, data] of [
    ['wrong first stage', 't', start({ stage: 'owner' })],
    ['wrong chain', 't', start({ chain: ['owner'], stage: 'owner', acc: false })],
    ['required field missing', 't', start({ answers: {}, labels: {} })],
    ['label for an unanswered field', 't', start({ labels: { f1: 'Needed by', f2: 'Lab' } })],
    ['answer after the last field', 't', start({ answers: { f1: '2026-12-30', f3: 'x' }, labels: { f1: 'Needed by', f3: 'x' } })],
    ['dropdown answer not a choice', 't', start({ answers: { f1: '2026-12-30', f2: 'Maths' }, labels: { f1: 'Needed by', f2: 'Lab' } })],
    ['bad date', 't', start({ answers: { f1: '30-12-2026' } })],
    ['acc flag wrong', 't', start({ acc: false })],
    ['role claim wrong', 't', start({ role: 'office' })],
    ['someone else as author', 'u', start()],
    ['staff not a chosen sender', 's', start({ author: 's', role: 'staff' })],
    ['already decided', 't', start({ deciders: ['p'] })],
  ]) assert.equal(await write(who, t1, data, ['created', 'moved']), 403, why);
  assert.equal(await write('t', t1, start(), ['created', 'moved']), 200, 'teacher sends');
  assert.equal(await write('f', tk('T0'), start({ author: 'f', role: 'office', answers: { f1: '2026-12-31', f2: 'Chemistry' }, labels: { f1: 'Needed by', f2: 'Lab' } }), ['created', 'moved']), 200, 'office sends');

  // Who can see it.
  assert.equal(await get('t', t1), 200);
  assert.equal(await get('u', t1), 403, 'another teacher cannot');
  assert.equal(await get('f', t1), 403, 'office cannot see others');
  assert.equal(await get('a', t1), 200, 'accountant sees requests with an accountant step');
  assert.equal(await get('p', t1), 200);

  // Ordered steps.
  assert.equal(await decide('a', t1, '0', entry('a', 'accountant'), { stage: 'owner', step: 1, deciders: ['a'] }, true), 403, 'accountant must wait');
  assert.equal(await decide('o', t1, '0', entry('o', 'owner', true, true), { stage: 'approved', deciders: ['o'] }, false), 403, 'no owner shortcut without hours');
  assert.equal(await decide('t', t1, '0', entry('t', 'teacher'), { stage: 'accountant', step: 1, deciders: ['t'] }, true), 403, 'sender cannot approve');
  assert.equal(await decide('p', t1, '0', entry('p', 'principal'), { stage: 'owner', step: 1, deciders: ['p'] }, true), 403, 'cannot skip the accountant');
  assert.equal(await decide('p', t1, '0', entry('p', 'principal'), { stage: 'accountant', step: 1, deciders: ['p'] }, true), 200, 'principal approves step 1');
  assert.equal(await decide('p', t1, '1', entry('p', 'principal'), { stage: 'owner', step: 2, deciders: ['p', 'p'] }, true), 403, 'principal cannot decide twice');
  assert.equal(await decide('a', t1, '1', entry('a', 'accountant', true, false, 'Budget ok'), { stage: 'owner', step: 2, deciders: ['p', 'a'] }, true), 200, 'accountant approves step 2');
  assert.equal(await decide('o', t1, '2', entry('o', 'owner'), { stage: 'approved', deciders: ['p', 'a', 'o'] }, false), 200, 'owner gives final approval');
  assert.equal(await decide('o', t1, '3', entry('o', 'owner', false), { stage: 'rejected', deciders: ['p', 'a', 'o', 'o'] }, false), 403, 'finished requests stay finished');

  // Rejection at any step ends the request.
  assert.equal(await decide('p', tk('T0'), '0', entry('p', 'principal', false, false, 'Not now'), { stage: 'rejected', deciders: ['p'] }, false), 200);

  // A principal's own request skips the principal step.
  assert.equal(await set('o', flow('F2'), { ...config, label: 'Principal ask', steps: ['principal', 'owner'], highSteps: ['principal', 'owner'], submitters: ['principal'], fields: [] }), 200);
  const own = { flow: 'F2', label: 'Principal ask', role: 'principal', author: 'p', answers: {}, labels: {}, acc: false };
  assert.equal(await write('p', tk('T2'), start({ ...own, chain: ['principal', 'owner'], stage: 'principal' }), ['created', 'moved']), 403);
  assert.equal(await write('p', tk('T2'), start({ ...own, chain: ['owner'], stage: 'owner' }), ['created', 'moved']), 200);

  // Large amounts follow the other steps.
  assert.equal(await set('o', flow('F4'), { ...config, label: 'Big', steps: ['principal'], highSteps: ['principal', 'owner'], threshold: 5000, fields: [] }), 200);
  const big = { flow: 'F4', label: 'Big', answers: {}, labels: {}, acc: false };
  assert.equal(await write('t', tk('T4'), start({ ...big, amount: 5000, chain: ['principal'] }), ['created', 'moved']), 403);
  assert.equal(await write('t', tk('T4'), start({ ...big, amount: 5000, chain: ['principal', 'owner'] }), ['created', 'moved']), 200);
  assert.equal(await write('t', tk('T5'), start({ ...big, amount: 4999, chain: ['principal'] }), ['created', 'moved']), 200);

  // Owner shortcut after the waiting hours.
  assert.equal(await set('o', flow('F3'), { ...config, label: 'Waits', steps: ['principal', 'owner'], highSteps: ['principal', 'owner'], hours: 1, fields: [] }), 200);
  const wait = { flow: 'F3', label: 'Waits', hours: 1, chain: ['principal', 'owner'], answers: {}, labels: {}, acc: false };
  assert.equal(await write('t', tk('T3'), start(wait), ['created', 'moved']), 200);
  assert.equal(await decide('o', tk('T3'), '0', entry('o', 'owner', true, true), { stage: 'approved', deciders: ['o'] }, false), 403, 'too early');
  assert.equal(await set(ADMIN, tk('T3') + '?updateMask.fieldPaths=moved', { moved: { ts: new Date(Date.now() - 7200000).toISOString() } }), 200);
  assert.equal(await decide('o', tk('T3'), '0', entry('o', 'owner', true, false), { stage: 'approved', deciders: ['o'] }, false), 403, 'must be marked as a shortcut');
  assert.equal(await decide('o', tk('T3'), '0', entry('o', 'owner', true, true), { stage: 'approved', deciders: ['o'] }, false), 200, 'owner shortcut');

  // Paused workflows take no new requests.
  assert.equal(await set('o', flow('F3'), { ...config, label: 'Waits', steps: ['principal', 'owner'], highSteps: ['principal', 'owner'], hours: 1, fields: [], enabled: false }), 200);
  assert.equal(await write('t', tk('T6'), start(wait), ['created', 'moved']), 403);

  // Requests made with the older route model can still be decided.
  assert.equal(await set(ADMIN, flow('OLD'), { label: 'Old', route: 'both', enabled: true, threshold: 0, hours: 0 }), 200);
  assert.equal(await set('o', flow('OLD'), { label: 'Old', route: 'both', enabled: false, threshold: 0, hours: 0 }), 200, 'owner pauses an old workflow');
  assert.equal(await set(ADMIN, tk('L1'), { flow: 'OLD', label: 'Old', route: 'both', details: 'Old ask', author: 't', name: 'Teacher', stage: 'principal', amount: 0, hours: 0, created: { ts: new Date().toISOString() } }), 200);
  assert.equal(await write('p', tk('L1'), { stage: 'owner', principalBy: 'p', principalNote: 'Reviewed' }, ['principalAt']), 200);
  assert.equal(await write('o', tk('L1'), { stage: 'approved', ownerBy: 'o', ownerNote: 'OK' }, ['ownerAt']), 200);

  // The heaviest valid case: 4 steps, 5 senders, 8 fields (dropdowns with 10 choices), every field answered.
  const choices = ['A','B','C','D','E','F','G','H','I','J'];
  const eight = [
    { label: 'Needed by', type: 'date', required: true }, { label: 'Qty', type: 'number', required: true },
    { label: 'Lab', type: 'select', required: true, options: choices }, { label: 'Room', type: 'select', required: true, options: choices },
    { label: 'Urgent', type: 'yesno', required: true }, { label: 'Why', type: 'text', required: true },
    { label: 'Vendor', type: 'text', required: true }, { label: 'Kind', type: 'select', required: true, options: choices },
  ];
  assert.equal(await set('o', flow('F8'), { ...config, label: 'Full', steps: ['principal', 'accountant', 'owner'], highSteps: ['accountant', 'principal', 'owner'], threshold: 10, hours: 720,
    submitters: ['teacher', 'principal', 'accountant', 'office', 'staff'], fields: eight }), 200, 'largest workflow saves');
  const answers = { f1: '2026-12-30', f2: 3, f3: 'J', f4: 'J', f5: true, f6: 'Needed for the exam', f7: 'Local shop', f8: 'J' };
  const labels = Object.fromEntries(eight.map((f, i) => ['f' + (i + 1), f.label]));
  const full = start({ flow: 'F8', label: 'Full', amount: 20, hours: 720, chain: ['accountant', 'principal', 'owner'], stage: 'accountant', answers, labels, acc: true });
  assert.equal(await write('t', tk('T8'), { ...full, answers: { ...answers, f8: 'K' } }, ['created', 'moved']), 403, 'answer 8 checked');
  assert.equal(await write('t', tk('T8'), full, ['created', 'moved']), 200, 'largest request saves');
  assert.equal(await decide('a', tk('T8'), '0', entry('a', 'accountant'), { stage: 'principal', step: 1, deciders: ['a'] }, true), 200);
  assert.equal(await decide('p', tk('T8'), '1', entry('p', 'principal'), { stage: 'owner', step: 2, deciders: ['a', 'p'] }, true), 200);
  assert.equal(await decide('o', tk('T8'), '2', entry('o', 'owner', true, false, 'x'.repeat(200)), { stage: 'approved', deciders: ['a', 'p', 'o'] }, false), 200);

  // Deleting a workflow: owner only; history stays.
  assert.equal(await remove('p', flow('F1')), 403);
  assert.equal(await remove('o', flow('F1')), 200);
  assert.equal(await get('t', t1), 200);

  // Another school's people see nothing.
  assert.equal(await set(ADMIN, 'schools/other-school/members/x', { role: 'owner', active: true }), 200);
  assert.equal(await get('x', t1), 403);
});
