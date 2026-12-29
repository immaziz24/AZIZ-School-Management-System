// Teacher profiles list (People hub): every teacher is shown by a name, never a blank card. Real function code on the Firestore emulator;
// synthetic records only. Order of names: AZIZ profile full name, sign-in name, member record name, invitation, then a readable ID
// ('demo-anita-das' -> 'Anita Das'), the same as the Role permissions screen.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-people'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore();
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  const A = 'schools/abcd-school';
  await db.doc(A).set({ name: 'ABCD School' }); await db.doc(A + '/billing/main').set({ plan: 'starter', status: 'active' });
  await db.doc(A + '/members/own').set({ role: 'owner', active: true });
  await db.doc(A + '/members/demo-anita-das').set({ role: 'teacher', active: true });
  await db.doc(A + '/members/demo-rahul-verma').set({ role: 'teacher', active: true });
  await db.doc(A + '/members/inv-teacher').set({ role: 'teacher', active: true, inviteId: 'INV1' }); await db.doc(A + '/invitations/INV1').set({ email: 'new.teacher@example.com', role: 'teacher' });
  await db.doc(A + '/members/prof-teacher').set({ role: 'teacher', active: true }); await db.doc('teacherProfiles/prof-teacher').set({ fullName: 'Fatima Begum' });
  await db.doc(A + '/members/I4Mmba5fzQYgHOLjxShpwnCPDSH3').set({ role: 'teacher', active: true });
});
const req = (uid, data) => ({ auth: { uid, token: { email: uid + '@example.com', email_verified: true } }, data });

test('Teacher profiles: no blank cards; demo IDs read as names; invitation email; a real profile name wins', { skip }, async () => {
  const r = await fn.schoolPeople.run(req('own', { schoolId: 'abcd-school', action: 'list', tab: 'staff' }));
  const by = Object.fromEntries(r.items.map((x) => [x.uid, x]));
  assert.equal(by['demo-anita-das'].name, 'Anita Das'); assert.equal(by['demo-rahul-verma'].name, 'Rahul Verma');
  assert.equal(by['inv-teacher'].email, 'new.teacher@example.com'); assert.equal(by['prof-teacher'].name, 'Fatima Begum');
  assert.equal(by.I4Mmba5fzQYgHOLjxShpwnCPDSH3.name, 'Staff DSH3', 'an ID that is not words still gets a label');
  assert.ok(r.items.every((x) => x.name || x.email), 'every card has a name or an email');
  const one = await fn.schoolPeople.run(req('own', { schoolId: 'abcd-school', action: 'staff', uid: 'demo-anita-das' }));
  assert.equal(one.profile.overview.name, 'Anita Das', 'the opened profile shows the same name');
});
