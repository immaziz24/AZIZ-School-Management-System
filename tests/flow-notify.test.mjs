// Feature 156: who gets an email when a workflow request moves. Pure planning plus a simulated send.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { plan, makeFlowNotifier } = createRequire(import.meta.url)('../functions/flow-notify.js');

const t = { label: 'Lab kit', details: 'Microscope', name: 'Asha', author: 't', amount: 2500, chain: ['principal', 'accountant', 'owner'], step: 0, stage: 'principal', deciders: [], decisions: {} };
test('plan: new step emails that role; final emails the sender; nothing else', () => {
  assert.equal(plan(null, { ...t, chain: undefined, route: 'both' }), null, 'older requests are left alone');
  const first = plan(null, t);
  assert.equal(first.kind, 'step'); assert.equal(first.role, 'principal'); assert.match(first.text, /step 1 of 3/); assert.match(first.text, /INR 2,500/);
  assert.equal(plan(t, { ...t }), null, 'no change of step, no email');
  const next = plan(t, { ...t, stage: 'accountant', step: 1, deciders: ['p'] });
  assert.deepEqual(next.skip, ['t', 'p']);
  const done = plan(t, { ...t, stage: 'rejected', decisions: { 0: { role: 'principal', note: 'Not now', ok: false } } });
  assert.equal(done.kind, 'final'); assert.equal(done.uid, 't'); assert.match(done.subject, /rejected/); assert.match(done.text, /Principal\. Note: Not now/);
});
test('notifier emails active members of the step role, skipping the sender and login-ID accounts', async () => {
  const sent = [];
  const members = [{ id: 'p1' }, { id: 'p2' }, { id: 't' }];
  const db = {
    doc: () => ({ get: async () => ({ data: () => ({ name: 'ABCD School' }) }) }),
    collection: () => ({ where: () => ({ where: () => ({ get: async () => ({ docs: members }) }) }) }),
  };
  const emails = { p1: 'p1@example.com', p2: 'p2@login.aziz.school', t: 't@example.com' };
  const notify = makeFlowNotifier({ db, getAuth: () => ({ getUser: async (uid) => ({ email: emails[uid] }) }),
    sendEmail: async (m) => { sent.push(m); return { ok: true }; }, logger: { warn() {} } });
  assert.deepEqual(await notify('s1', null, t), { sent: 1 });
  assert.equal(sent[0].to, 'p1@example.com'); assert.match(sent[0].subject, /^ABCD School: Approval needed/);
  sent.length = 0;
  assert.deepEqual(await notify('s1', t, { ...t, stage: 'approved' }), { sent: 1 });
  assert.equal(sent[0].to, 't@example.com');
});
