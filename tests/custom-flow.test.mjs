// Firestore rules tests for principal exam approval. Synthetic records only.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host) throw new Error('FIRESTORE_EMULATOR_HOST is not set. Run through firebase emulators:exec.');
const project = process.env.GCLOUD_PROJECT || 'demo-aziz';
if (!project.startsWith('demo-')) throw new Error('Refusing to run against non-demo project ' + project);
const base = `http://${host}/v1/projects/${project}/databases/(default)/documents`;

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
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  if (Number.isInteger(value)) return { integerValue: String(value) };
  if (typeof value === 'number') return { doubleValue: value };
  throw new Error('Unsupported value');
};
const fields = (data) => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encode(value)]));
const headers = (who) => ({
  'Content-Type': 'application/json',
  ...(who ? { Authorization: 'Bearer ' + (who === ADMIN ? ADMIN : tokenFor(who)) } : {}),
});
const call = async (method, who, path, data) => {
  const response = await fetch(base + '/' + path, {
    method, headers: headers(who), ...(data ? { body: JSON.stringify({ fields: fields(data) }) } : {}),
  });
  await response.arrayBuffer();
  return response.status;
};
const set = (who, path, data) => call('PATCH', who, path, data);
const get = (who, path) => call('GET', who, path);
const remove = (who, path) => call('DELETE', who, path);
const allowed = async (promise, label) => assert.equal(await promise, 200, label);
const denied = async (promise, label) => assert.equal(await promise, 403, label);

test('owner config, teacher submission, sequential decisions and isolation', async () => {
  const school='schools/abcd-school/', flow=school+'customFlows/F1', path=school+'flowTickets/T1';
  let id=path; const write=async (user,data,time)=>{
    const response=await fetch(base+':commit',{method:'POST',headers:headers(user),body:JSON.stringify({writes:[{
      update:{name:base.split('/v1/')[1]+'/'+id,fields:fields(data)},updateMask:{fieldPaths:Object.keys(data)},
      updateTransforms:[{fieldPath:time,setToServerValue:'REQUEST_TIME'}]
    }]})});
    return response.status;
  };
  for(const [uid,role] of Object.entries({o:'owner',p:'principal',t:'teacher',u:'teacher'}))
    assert.equal(await set(ADMIN,school+'members/'+uid,{role,active:true}),200);
  const config={label:'Academic review',route:'both',enabled:true,hours:0,threshold:0};
  assert.equal(await set('t',flow,config),403);
  assert.equal(await set('o',flow,config),200);
  const ticket={flow:'F1',amount:0,hours:0,label:config.label,route:'both',author:'t',name:'Teacher',details:'Review',stage:'principal'};
  assert.equal(await write('t',{...ticket,stage:'owner'},'created'),403);
  assert.equal(await write('t',ticket,'created'),200);
  assert.equal(await get('u',path),403);
  assert.equal(await get('t',path),200);
  const final={stage:'approved',ownerBy:'o',ownerNote:'OK'};
  assert.equal(await write('o',final,'ownerAt'),403);
  assert.equal(await write('p',{stage:'owner',principalBy:'p',principalNote:'Reviewed'},'principalAt'),200);
  assert.equal(await write('o',final,'ownerAt'),200);
  assert.equal(await write('o',{...final,stage:'rejected'},'ownerAt'),403);

  const conditional={...config,route:'principal',threshold:5000,hours:1};
  assert.equal(await set('o',flow,conditional),200);
  id=school+'flowTickets/T2';
  const low={...ticket,route:'principal',hours:1,amount:4999};
  assert.equal(await write('t',{...low,amount:5000},'created'),403);
  assert.equal(await write('t',{...low,hours:0},'created'),403);
  assert.equal(await write('t',low,'created'),200);
  assert.equal(await write('o',final,'ownerAt'),403);
  const aged=await fetch(base+'/'+id+'?updateMask.fieldPaths=created',{method:'PATCH',headers:headers(ADMIN),
    body:JSON.stringify({fields:{created:{timestampValue:new Date(Date.now()-7200000).toISOString()}}})});
  assert.equal(aged.status,200);
  assert.equal(await write('o',final,'ownerAt'),200);
  id=school+'flowTickets/T3';
  assert.equal(await write('t',{...ticket,amount:5000},'created'),200);
  assert.equal(await write('o',final,'ownerAt'),403);
  assert.equal(await set('o',flow,{...conditional,enabled:false}),200);
  id=school+'flowTickets/T4';
  assert.equal(await write('t',low,'created'),403);
});
