import test from 'node:test';
import assert from 'node:assert/strict';
import {nextStage} from '../public/custom-workflows.mjs';
for(const [route,role,next] of [['owner','owner','approved'],['principal','principal','approved'],['both','principal','owner'],['both','owner','approved']]){
  test(route+' at '+role,()=>{
    assert.equal(nextStage(route,role,role,true),next);
    assert.equal(nextStage(route,role,role,false),'rejected');
    for(const other of ['principal','owner','teacher'].filter(x=>x!==role))
      assert.throws(()=>nextStage(route,role,other,true));
    for(const end of ['approved','rejected']) assert.throws(()=>nextStage(route,end,role,true));
  });
}
import {resolveFlow,overdue} from '../public/custom-workflows.mjs';
test('threshold and timeout boundaries',()=>{
  const rule={route:'principal',hours:1,threshold:5000};
  assert.deepEqual(resolveFlow(rule,4999),{route:'principal',hours:1});
  assert.deepEqual(resolveFlow(rule,5000),{route:'both',hours:0});
  for(const invalid of [-1,1.2,NaN,100000001]) assert.throws(()=>resolveFlow(rule,invalid));
  const t={...rule,stage:'principal',created:{toMillis:()=>0}};
  assert.equal(overdue(t,3599999),false);
  assert.equal(overdue(t,3600000),true);
  assert.equal(overdue({...t,route:'both'},3600000),false);
});
import {mount} from '../public/custom-workflows.mjs';
test('dashboard controls create, submit and approve using simulated Firestore',async()=>{
  class Element {
    children=[]; dataset={};
    append(el){el.parentElement=this;this.children.push(el)}
    replaceChildren(){this.children=[]}
    setAttribute(){}
    reportValidity(){return true}
    get valueAsNumber(){return Number(this.value)}
    find(text){return this.textContent===text?this:this.children.map(c=>c.find(text)).find(Boolean)}
  }
  globalThis.document={createElement:()=>new Element()};
  const data={customFlows:[],flowTickets:[]};
  const db={
    collection:(_,id)=>id,doc:id=>id,query:id=>id,where:()=>null,
    getDocsFromServer:async id=>({docs:data[id],size:data[id].length}),
    serverTimestamp:()=>({toDate:()=>new Date(),toMillis:()=>Date.now()}),
    setDoc:async (id,value)=>data[id].push({id:'test',ref:value,data:()=>value}),
    updateDoc:async (ref,value)=>Object.assign(ref,value)
  };
  async function panel(role){
    const root=new Element();
    mount(root,db,{}, {uid:role},role,()=>true);
    const box=root.children[0]; box.open=true;box.ontoggle();
    await new Promise(resolve=>setImmediate(resolve));
    return {field:label=>box.find(label).children[0],click:label=>box.find(label).onclick()};
  }
  const owner=await panel('owner');
  owner.field('Workflow name').value='Equipment';
  owner.field('Approval order').value='principal';
  owner.field('Require both from INR (0 disables)').value='5000';
  await owner.click('Create workflow');
  const teacher=await panel('teacher');
  teacher.field('Choose workflow').value='test';
  teacher.field('Requested amount in whole INR (0 for non-financial)').value='5000';
  teacher.field('Request details').value='Microscope';
  await teacher.click('Submit request');
  assert.equal(data.flowTickets[0].data().route,'both');
  for(const role of ['principal','owner']){
    const view=await panel(role);
    view.field('Decision reason').value='Reviewed';
    await view.click('Approve');
  }
  assert.equal(data.flowTickets[0].data().stage,'approved');
});
import {reminder} from '../public/custom-workflows.mjs';
test('reminders observe deadlines, roles, self reviews and decisions',()=>{
  const t={stage:'principal',route:'principal',hours:1,created:{toMillis:()=>0},author:'t'};
  assert.equal(reminder([t],'owner','o',3599999),'');
  assert.equal(reminder([t],'owner','o',3600000),'1 awaiting your decision | 1 overdue');
  assert.equal(reminder([t],'principal','p',0),'1 awaiting your decision');
  for(const stage of ['approved','rejected']) assert.equal(reminder([{...t,stage}],'owner','o',3600000),'');
  assert.equal(reminder([t],'principal','t',0),'');
  assert.equal(reminder([{...t,stage:'owner',principalBy:'o'}],'owner','o',0),'');
});
