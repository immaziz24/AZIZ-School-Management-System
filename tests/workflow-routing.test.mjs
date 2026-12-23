// Feature 156 unit tests: workflow builder logic and the dashboard controls, with a simulated page and Firestore.
import test from 'node:test';
import assert from 'node:assert/strict';
import {nextStage,resolveFlow,overdue,reminder,mount,buildConfig,chainFor,checkAnswers,newTicket,decisionPatch,canDecide,normalize,describe} from '../public/custom-workflows.mjs';

test('older route-based workflows still decide correctly',()=>{
  for(const [route,role,next] of [['owner','owner','approved'],['principal','principal','approved'],['both','principal','owner'],['both','owner','approved']]){
    assert.equal(nextStage(route,role,role,true),next);
    assert.equal(nextStage(route,role,role,false),'rejected');
    for(const other of ['principal','owner','teacher'].filter(x=>x!==role)) assert.throws(()=>nextStage(route,role,other,true));
  }
  const rule={route:'principal',hours:1,threshold:5000};
  assert.deepEqual(resolveFlow(rule,4999),{route:'principal',hours:1});
  assert.deepEqual(resolveFlow(rule,5000),{route:'both',hours:0});
  const t={...rule,stage:'principal',created:{toMillis:()=>0}};
  assert.equal(overdue(t,3599999),false);
  assert.equal(overdue(t,3600000),true);
  assert.deepEqual(normalize({label:'A',route:'both',enabled:true,threshold:0,hours:0}).steps,['principal','owner']);
});

test('buildConfig checks what the owner enters',()=>{
  const base={label:' Lab kit ',steps:['principal','','accountant','owner'],threshold:'0',hours:'0',submitters:['teacher','office'],fields:[]};
  const c=buildConfig(base);
  assert.deepEqual(c,{label:'Lab kit',enabled:true,steps:['principal','accountant','owner'],highSteps:['principal','accountant','owner'],threshold:0,hours:0,submitters:['teacher','office'],fields:[]});
  assert.throws(()=>buildConfig({...base,label:''}),/name/);
  assert.throws(()=>buildConfig({...base,steps:['','']}),/approval step/);
  assert.throws(()=>buildConfig({...base,submitters:[]}),/send requests/);
  assert.throws(()=>buildConfig({...base,threshold:'1.5'}),/whole number/);
  assert.throws(()=>buildConfig({...base,hours:'721'}),/720/);
  assert.deepEqual(buildConfig({...base,steps:['principal','principal']}).steps,['principal']);
  const high=buildConfig({...base,threshold:'5000',highSteps:['principal','owner']});
  assert.deepEqual(high.highSteps,['principal','owner']);
  assert.throws(()=>buildConfig({...base,threshold:'5000',highSteps:[]}),/large-amount/);
  const f=buildConfig({...base,fields:[{label:'Needed by',type:'date',required:true},{label:'Lab',type:'select',required:false,options:'Physics, Chemistry, Physics'},{label:'Urgent',type:'yesno'}]}).fields;
  assert.deepEqual(f,[{label:'Needed by',type:'date',required:true},{label:'Lab',type:'select',required:false,options:['Physics','Chemistry']},{label:'Urgent',type:'yesno',required:false}]);
  assert.throws(()=>buildConfig({...base,fields:[{label:'Lab',type:'select',options:'Only one'}]}),/2 to 10/);
  assert.throws(()=>buildConfig({...base,fields:Array.from({length:9},(_,i)=>({label:'F'+i,type:'text'}))}),/at most 8/);
  assert.throws(()=>buildConfig({...base,fields:[{label:'',type:'text'}]}),/Field 1/);
});

test('chain skips the sender, switches on amount, falls back to the owner',()=>{
  const c={label:'X',enabled:true,steps:['principal','owner'],highSteps:['principal','accountant','owner'],threshold:5000,hours:0,submitters:['teacher','principal','accountant'],fields:[]};
  assert.deepEqual(chainFor(c,4999,'teacher'),['principal','owner']);
  assert.deepEqual(chainFor(c,5000,'teacher'),['principal','accountant','owner']);
  assert.deepEqual(chainFor(c,0,'principal'),['owner']);
  assert.deepEqual(chainFor({...c,steps:['accountant']},0,'accountant'),['owner']);
  for(const bad of [-1,1.5,NaN,100000001]) assert.throws(()=>chainFor(c,bad,'teacher'));
});

test('answers follow the workflow fields',()=>{
  const fields=[{label:'Needed by',type:'date',required:true},{label:'Qty',type:'number',required:false},{label:'Lab',type:'select',required:true,options:['Physics','Chemistry']},{label:'Urgent',type:'yesno',required:false},{label:'Why',type:'text',required:false}];
  assert.deepEqual(checkAnswers(fields,{f1:'2026-12-30',f2:'',f3:'Physics',f4:true,f5:'  '}),
    {answers:{f1:'2026-12-30',f3:'Physics',f4:true},labels:{f1:'Needed by',f3:'Lab',f4:'Urgent'}});
  assert.throws(()=>checkAnswers(fields,{f3:'Physics'}),/Needed by/);
  assert.throws(()=>checkAnswers(fields,{f1:'2026-12-30',f3:'Maths'}),/Lab/);
  assert.throws(()=>checkAnswers(fields,{f1:'2026-12-30',f2:2.5,f3:'Physics'}),/Qty/);
  assert.throws(()=>checkAnswers(fields,{f1:'30-12-2026',f3:'Physics'}),/date/);
  assert.equal(checkAnswers(fields,{f1:'2026-12-30',f3:'Physics'}).answers.f4,false);
});

test('a request moves step by step; owner shortcut, rejection and self-approval rules',()=>{
  const c={label:'Kit',enabled:true,steps:['principal','accountant','owner'],highSteps:['principal','accountant','owner'],threshold:0,hours:2,submitters:['teacher'],fields:[]};
  const now={toMillis:()=>0};
  let t=newTicket(c,'F1',{amount:100,details:'Microscope',answers:{}},{uid:'t',displayName:'Asha'},'teacher',now);
  assert.equal(t.stage,'principal'); assert.equal(t.acc,true); assert.equal(t.hours,2);
  assert.throws(()=>newTicket(c,'F1',{amount:100,details:'x'},{uid:'o'},'office',now),/role/);
  assert.throws(()=>newTicket({...c,enabled:false},'F1',{amount:100,details:'x'},{uid:'t'},'teacher',now),/paused/);
  assert.throws(()=>newTicket(c,'F1',{amount:100,details:' '},{uid:'t'},'teacher',now),/details/);
  assert.equal(canDecide(t,'teacher','t',0),'');
  assert.equal(canDecide(t,'accountant','a',0),'');
  assert.equal(canDecide(t,'owner','o',0),'');
  assert.equal(canDecide(t,'owner','o',7200000),'escalate');
  const apply=(t,p)=>{const n={...t,decisions:{...t.decisions}};for(const [k,v] of Object.entries(p)){if(k.startsWith('decisions.'))n.decisions[k.slice(10)]=v;else n[k]=v;}return n;};
  const at={toMillis:()=>1000};
  t=apply(t,decisionPatch(t,'principal','p',true,'',at,'step'));
  assert.deepEqual([t.stage,t.step,t.deciders],['accountant',1,['p']]);
  assert.equal(canDecide(t,'accountant','p',0),'', 'one person decides once');
  t=apply(t,decisionPatch(t,'accountant','a',true,'Budget ok',at,'step'));
  assert.equal(t.stage,'owner');
  assert.equal(reminder([t],'owner','o',0),'1 awaiting your decision');
  t=apply(t,decisionPatch(t,'owner','o',true,'',at,'step'));
  assert.equal(t.stage,'approved'); assert.equal(canDecide(t,'owner','o',0),'');
  assert.deepEqual(Object.keys(t.decisions),['0','1','2']);
  let r=newTicket(c,'F1',{amount:1,details:'x'},{uid:'t'},'teacher',now);
  r=apply(r,decisionPatch(r,'principal','p',false,'No',at,'step'));
  assert.equal(r.stage,'rejected');
  let e=newTicket(c,'F1',{amount:1,details:'x'},{uid:'t'},'teacher',now);
  assert.equal(reminder([e],'owner','o',7200000),'1 awaiting your decision | 1 overdue');
  e=apply(e,decisionPatch(e,'owner','o',true,'',at,'escalate'));
  assert.equal(e.stage,'approved'); assert.equal(e.decisions['0'].esc,true);
  assert.match(describe(c),/Principal → Accountant \(fee office\) → Owner/);
});

// ---- Simulated page and Firestore ----
class Element {
  children=[]; dataset={}; hidden=false; value=''; checked=false; textContent='';
  append(...items){for(const el of items){if(typeof el==='string'){this.children.push({text:el,find:()=>null,all:()=>[]});continue;}el.parentElement=this;this.children.push(el);}}
  remove(){const p=this.parentElement; if(p) p.children=p.children.filter(c=>c!==this);}
  replaceChildren(){this.children=[];}
  setAttribute(){}
  find(text){return (this.textContent||'').trim()===text?this:this.children.map(c=>c.find(text)).find(Boolean);}
  all(pred){return [...(pred(this)?[this]:[]),...this.children.flatMap(c=>c.all(pred))];}
}
function fakeDb(){
  const data={customFlows:new Map(),flowTickets:new Map()}; let n=0;
  const ts=()=>({toDate:()=>new Date(),toMillis:()=>Date.now()});
  const snap=(coll,id)=>({id,ref:{coll,id},data:()=>data[coll].get(id)});
  return {data,
    collection:(_,id)=>id,doc:(coll,id)=>({coll,id:id||'D'+(++n)}),
    where:(f,op,v)=>({f,op,v}),query:(coll,...w)=>({coll,w}),
    getDocsFromServer:async q=>{const coll=typeof q==='string'?q:q.coll, w=typeof q==='string'?[]:q.w;
      const docs=[...data[coll].keys()].map(id=>snap(coll,id)).filter(d=>w.every(c=>d.data()[c.f]===c.v));
      return {docs,size:docs.length};},
    serverTimestamp:ts,
    setDoc:async (ref,value)=>{data[ref.coll].set(ref.id,{...value});},
    updateDoc:async (ref,patch)=>{const v=data[ref.coll].get(ref.id);for(const [k,val] of Object.entries(patch)){if(k.includes('.')){const [a,b]=k.split('.');v[a]={...v[a],[b]:val};}else v[k]=val;}},
    deleteDoc:async ref=>{data[ref.coll].delete(ref.id);}};
}
async function panel(db,role,uid=role){
  globalThis.document={createElement:()=>new Element()};
  globalThis.confirm=()=>true;
  const root=new Element(), rules=new Element();
  mount(root,db,{},{uid,displayName:uid},role,()=>true,rules);
  const box=root.children[0]; box.open=true; box.ontoggle();
  await new Promise(r=>setTimeout(r,5));
  const find=label=>box.find(label)||rules.find(label);
  const field=label=>{const l=find(label); assert.ok(l,'missing '+label); return l.children.find(c=>c instanceof Element);};
  const click=async(label,scope)=>{const b=(scope||box).find(label)||rules.find(label); assert.ok(b,'missing button '+label); await b.onclick(); await new Promise(r=>setTimeout(r,5));};
  return {box,rules,field,click,find,status:()=>box.children[1].textContent};
}

test('owner builds, edits, pauses and deletes; staff send; approvers decide in order',async()=>{
  const db=fakeDb();
  const owner=await panel(db,'owner');
  owner.field('Workflow name').value='Lab equipment';
  const senders=owner.rules.all(e=>e.type==='checkbox' && e.value);
  for(const c of senders) c.checked=['teacher','office'].includes(c.value);
  const pickers=owner.rules.all(e=>e.children?.length===4 && e.children[1]?.value==='principal');
  pickers[0].value='principal'; pickers[1].value='accountant'; pickers[2].value='owner'; pickers[3].value='';
  await owner.click('Add a field');
  const row=owner.rules.all(e=>e.dataset.flowField==='1')[0];
  row.find('Field name').children[0].value='Needed by';
  row.find('Type').children[0].value='date';
  row.all(e=>e.type==='checkbox')[0].checked=true;
  await owner.click('Create workflow');
  const [[fid,config]]=[...db.data.customFlows];
  assert.deepEqual(config.steps,['principal','accountant','owner']);
  assert.deepEqual(config.submitters,['teacher','office']);
  assert.deepEqual(config.fields,[{label:'Needed by',type:'date',required:true}]);

  const office=await panel(db,'office','off1');
  office.field('Request details').value='Printer toner';
  office.field('Requested amount in whole INR (0 for non-financial)').value='2500';
  await office.click('Submit request');
  assert.equal(db.data.flowTickets.size,0,'required field missing blocks the request');
  assert.match(office.status(),/Needed by/);
  office.field('Needed by *').value='2026-12-30';
  await office.click('Submit request');
  const [[tid,ticket]]=[...db.data.flowTickets];
  assert.deepEqual([ticket.stage,ticket.role,ticket.answers.f1,ticket.labels.f1,ticket.acc],['principal','office','2026-12-30','Needed by',true]);

  const accountantEarly=await panel(db,'accountant','acc1');
  assert.equal(accountantEarly.box.find('Approve'),undefined,'accountant waits for the principal');
  for(const [role,uid] of [['principal','p1'],['accountant','acc1'],['owner','owner']]){
    const view=await panel(db,role,uid);
    await view.click('Approve');
  }
  assert.equal(db.data.flowTickets.get(tid).stage,'approved');
  assert.deepEqual(db.data.flowTickets.get(tid).deciders,['p1','acc1','owner']);

  const teacher=await panel(db,'teacher','t1');
  assert.ok(teacher.find('Submit request'));
  const staff=await panel(db,'staff','s1');
  assert.equal(staff.find('Submit request'),undefined,'non-teaching staff not chosen as senders');

  const again=await panel(db,'owner');
  await again.click('Edit');
  again.field('Workflow name').value='Lab equipment v2';
  await again.click('Save changes');
  assert.equal(db.data.customFlows.size,1);
  assert.equal(db.data.customFlows.get(fid).label,'Lab equipment v2');
  await again.click('Pause');
  assert.equal(db.data.customFlows.get(fid).enabled,false);
  await again.click('Delete');
  assert.equal(db.data.customFlows.size,0);
  assert.equal(db.data.flowTickets.size,1,'history stays after delete');
});
