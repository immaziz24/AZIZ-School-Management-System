import { test } from 'node:test';
import assert from 'node:assert/strict';
import { confirmWorkspace, readWorkspace, forgetWorkspace } from '../public/session-core.mjs';
import { decideRedirect } from '../public/session-logic.mjs';
const values=new Map();
globalThis.localStorage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
globalThis.location={hash:''};
const home=uid=>decideRedirect({path:'/',signedIn:Boolean(uid),saved:readWorkspace(uid)}).to;
test('legacy coaching address is ignored even when another old tab writes it',()=>{
  values.set('aziz.lastWorkspace',JSON.stringify({p:'/coaching',at:Date.now()}));
  assert.equal(home('school'),'/app');
  confirmWorkspace('school','/app');
  values.set('aziz.lastWorkspace',JSON.stringify({p:'/coaching',at:Date.now()}));
  assert.equal(home('school'),'/app');
});
test('confirmed routes follow the current account only',()=>{
  for(const path of ['/tuition','/coaching','/admin']){
    confirmWorkspace('other',path);
    assert.equal(home('other'),path);
    assert.equal(home('school'),'/app');
    assert.equal(home(null),undefined);
  }
  confirmWorkspace('other','/app','abcd-school');
  assert.equal(home('other'),'/app?school=abcd-school');
  confirmWorkspace('other','/app','abc&redirect=bad');
  assert.equal(home('other'),'/app');
  forgetWorkspace();
  assert.equal(readWorkspace('other'),null);
});
