// Feature 156: configurable approval workflows (no-code workflow builder).
// The owner builds workflows on the Approval Rules page: who may send requests, the ordered approval steps,
// different steps for large amounts, an owner shortcut after a wait, and up to 8 form fields of his own.
// Staff send and decide requests on their Approvals / Requests screens. Firestore rules check every step again.
export const workflowTypes = Object.freeze(["Expense approval","Purchase order approval","Staff leave approval","Student leave approval","Admission approval","Fee concession approval","Fee refund approval","Attendance correction","Marks correction","Salary advance approval","Student transfer approval","Staff recruitment approval","Inventory request approval","Certificate issuance approval","Custom approval request"]);
export const ROLE_NAMES = Object.freeze({teacher:'Teacher',principal:'Principal',accountant:'Accountant (fee office)',office:'Office staff',staff:'Non-teaching staff',owner:'Owner'});
export const APPROVERS = Object.freeze(['principal','accountant','owner']);
export const SENDERS = Object.freeze(['teacher','principal','accountant','office','staff']);
export const FIELD_TYPES = Object.freeze({text:'Short text',number:'Number',date:'Date',select:'Dropdown',yesno:'Yes / No'});
export const FIELD_KEYS = Object.freeze(['f1','f2','f3','f4','f5','f6','f7','f8']);
const MAX_AMOUNT = 100000000;

// ---- Older workflows (route based). Kept so requests made before this change can still be decided. ----
const routes = new Map([['owner','Owner'],['principal','Principal'],['both','Principal → Owner']]);
export function nextStage(route,stage,role,approve) {
  if (!routes.has(route) || stage !== role || (route !== role && route !== 'both')
      || !['owner','principal'].includes(role)) throw Error('Invalid step');
  return !approve ? 'rejected' : role === 'principal' && route === 'both' ? 'owner' : 'approved';
}
export function resolveFlow(config,amount) {
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > MAX_AMOUNT) throw Error('Invalid amount');
  const route=config.threshold>0 && amount>=config.threshold?'both':config.route;
  return {route,hours:route==='principal'?config.hours:0};
}

// ---- Current model ----
// Any stored workflow, old or new, as the new shape.
export function normalize(c) {
  if (Array.isArray(c.steps)) return {label:c.label,enabled:c.enabled===true,steps:c.steps,highSteps:c.highSteps||c.steps,
    threshold:c.threshold||0,hours:c.hours||0,submitters:c.submitters||['teacher'],fields:c.fields||[]};
  const steps=c.route==='both'?['principal','owner']:[c.route];
  return {label:c.label,enabled:c.enabled===true,steps,highSteps:['principal','owner'],threshold:c.threshold||0,
    hours:c.route==='principal'?(c.hours||0):0,submitters:['teacher'],fields:[],legacy:true};
}
// Checks what the owner entered and returns the record to save. Throws an Error with a plain message.
export function buildConfig(input) {
  const label=String(input.label||'').trim();
  if (!label || label.length>60) throw Error('Enter a workflow name (up to 60 letters).');
  const list=(v,allowed,most,what)=>{
    const out=[...new Set((v||[]).filter(Boolean))];
    if (!out.length) throw Error('Choose at least one '+what+'.');
    if (out.length>most || out.some(r=>!allowed.includes(r))) throw Error('Check the '+what+' list.');
    return out;
  };
  const steps=list(input.steps,APPROVERS,4,'approval step');
  const whole=(v,max,what)=>{const n=Number(v||0); if(!Number.isSafeInteger(n)||n<0||n>max) throw Error(what+' must be a whole number from 0 to '+max+'.'); return n;};
  const threshold=whole(input.threshold,MAX_AMOUNT,'The amount');
  const highSteps=threshold>0?list(input.highSteps,APPROVERS,4,'large-amount approval step'):steps;
  const hours=whole(input.hours,720,'The waiting hours');
  const submitters=list(input.submitters,SENDERS,5,'person who can send requests');
  const fields=(input.fields||[]).map((f,i)=>{
    const fl=String(f.label||'').trim(), type=f.type;
    if (!fl || fl.length>40) throw Error('Field '+(i+1)+': enter a name (up to 40 letters).');
    if (!FIELD_TYPES[type]) throw Error('Field '+(i+1)+': choose a type.');
    const out={label:fl,type,required:f.required===true};
    if (type==='select') {
      const options=[...new Set(String(f.options||'').split(',').map(o=>o.trim()).filter(Boolean))];
      if (options.length<2 || options.length>10 || options.some(o=>o.length>40)) throw Error('Field '+(i+1)+': give 2 to 10 choices, separated by commas.');
      out.options=options;
    }
    return out;
  });
  if (fields.length>8) throw Error('A workflow can have at most 8 fields.');
  return {label,enabled:input.enabled!==false,steps,highSteps,threshold,hours,submitters,fields};
}
// The approval steps a request follows. The sender's own role is skipped (nobody approves their own request);
// if nothing is left, the owner decides.
export function chainFor(config,amount,senderRole) {
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > MAX_AMOUNT) throw Error('Enter a whole amount from 0 to '+MAX_AMOUNT+'.');
  const c=normalize(config);
  const base=(c.threshold>0 && amount>=c.threshold ? c.highSteps : c.steps).filter(r=>r!==senderRole);
  return base.length?base:['owner'];
}
// Checks a request's answers against the workflow's fields. Returns {answers, labels}. Throws an Error with a plain message.
export function checkAnswers(fields,raw) {
  const answers={}, labels={};
  fields.forEach((f,i)=>{
    const key=FIELD_KEYS[i]; let v=raw[key];
    if (typeof v==='string') v=v.trim();
    const empty=v===undefined || v===null || v==='' || (f.type==='number' && Number.isNaN(v));
    if (f.type==='yesno') v=v===true;
    else if (empty) { if (f.required) throw Error('Fill in "'+f.label+'".'); return; }
    if (f.type==='text' && v.length>200) throw Error('"'+f.label+'" is too long (200 letters at most).');
    if (f.type==='number' && (!Number.isSafeInteger(v) || v<0 || v>MAX_AMOUNT)) throw Error('"'+f.label+'" must be a whole number from 0 to '+MAX_AMOUNT+'.');
    if (f.type==='date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw Error('"'+f.label+'" needs a date.');
    if (f.type==='select' && !f.options.includes(v)) throw Error('Choose an option for "'+f.label+'".');
    answers[key]=v; labels[key]=f.label;
  });
  return {answers,labels};
}
export function newTicket(config,flowId,{amount,details,answers},user,role,now) {
  const c=normalize(config);
  if (!c.enabled) throw Error('This workflow is paused.');
  if (!c.submitters.includes(role)) throw Error('Your role cannot send this request.');
  const text=String(details||'').trim();
  if (!text || text.length>300) throw Error('Enter request details (up to 300 letters).');
  const chain=chainFor(config,amount,role);
  const checked=checkAnswers(c.fields,answers||{});
  const base=c.threshold>0 && amount>=c.threshold ? c.highSteps : c.steps;
  const hours=c.legacy ? (base.length===1 && base[0]==='principal' ? c.hours : 0) : c.hours;
  return {flow:flowId,label:c.label,role,details:text,author:user.uid,name:(user.displayName||ROLE_NAMES[role]||'Staff').slice(0,60),
    created:now,amount,hours,chain,step:0,stage:chain[0],moved:now,answers:checked.answers,labels:checked.labels,
    decisions:{},deciders:[],acc:chain.includes('accountant')};
}
const isNew=t=>Array.isArray(t.chain);
const millis=v=>v && typeof v.toMillis==='function' ? v.toMillis() : Number(v)||0;
// True when the owner may decide a request that has waited too long at another step.
export function overdue(t,now) {
  if (isNew(t)) return t.chain.includes(t.stage) && t.stage!=='owner' && t.hours>0 && now>=millis(t.moved)+t.hours*3600000;
  return t.route==='principal' && t.stage==='principal' && t.hours>0 && now>=millis(t.created)+t.hours*3600000;
}
// Whether this person may decide this request now, and how ('step' or 'escalate').
export function canDecide(t,role,uid,now) {
  if (t.author===uid) return '';
  if (isNew(t)) {
    if (!t.chain.includes(t.stage) || (t.deciders||[]).includes(uid)) return '';
    if (t.stage===role) return 'step';
    return role==='owner' && overdue(t,now) ? 'escalate' : '';
  }
  if (t.principalBy===uid || !['principal','owner'].includes(t.stage)) return '';
  if (t.stage===role) return 'step';
  return role==='owner' && overdue(t,now) ? 'escalate' : '';
}
// The changes to save for a decision. 'at' is the server time placeholder.
export function decisionPatch(t,role,uid,ok,note,at,mode) {
  const text=String(note||'').trim().slice(0,200);
  if (!isNew(t)) {
    if (!text) throw Error('Enter a decision reason.');
    return {stage:mode==='escalate'?nextStage('owner','owner',role,ok):nextStage(t.route,t.stage,role,ok),
      [role+'By']:uid,[role+'At']:at,[role+'Note']:text};
  }
  const esc=mode==='escalate', last=t.step+1>=t.chain.length, advance=ok && !esc && !last;
  const patch={['decisions.'+t.step]:{by:uid,role,at,note:text,ok,esc},deciders:[...(t.deciders||[]),uid],
    stage:!ok?'rejected':(esc||last)?'approved':t.chain[t.step+1]};
  if (advance) Object.assign(patch,{step:t.step+1,moved:at});
  return patch;
}
export function reminder(rows,role,uid,now) {
  let pending=0,late=0;
  for (const t of rows) {
    if (!canDecide(t,role,uid,now)) continue;
    pending++;
    if (role==='owner' && overdue(t,now)) late++;
  }
  return pending ? pending+' awaiting your decision'+(late?' | '+late+' overdue':'') : '';
}
export function describe(raw) {
  const c=normalize(raw), names=s=>s.map(r=>ROLE_NAMES[r]).join(' → ');
  return names(c.steps)+(c.threshold?' | INR '+c.threshold.toLocaleString('en-IN')+' and above: '+names(c.highSteps):'')+
    (c.hours?' | Owner may decide after '+c.hours+'h':'')+' | Sent by: '+c.submitters.map(r=>ROLE_NAMES[r]).join(', ')+
    (c.fields.length?' | '+c.fields.length+' form field'+(c.fields.length>1?'s':''):'');
}
function stageText(t) {
  if (!isNew(t)) return routes.has(t.stage)?'Awaiting '+routes.get(t.stage):t.stage;
  if (!t.chain.includes(t.stage)) return t.stage==='approved'?'Approved':'Rejected';
  return 'Awaiting '+ROLE_NAMES[t.stage]+' (step '+(t.step+1)+' of '+t.chain.length+')';
}
const showValue=v=>v===true?'Yes':v===false?'No':typeof v==='number'?v.toLocaleString('en-IN'):
  /^\d{4}-\d{2}-\d{2}$/.test(v)?v.split('-').reverse().join('-'):String(v);

export function mount(root,db,school,user,role,current,rulesRoot=null) {
  const {collection,doc,getDocsFromServer,query,where,setDoc,updateDoc,deleteDoc,serverTimestamp}=db;
  const flows=collection(school,'customFlows'), tickets=collection(school,'flowTickets');
  const owner=role==='owner';
  const add=(parent,tag,label='')=>{
    const el=document.createElement(tag);
    el.textContent=label;
    parent.append(el);
    return el;
  };
  let busy=false;
  const say=m=>{status.textContent=m; if(rulesBox) rulesStatus.textContent=m;};
  const button=(parent,label,fn)=>{
    const b=add(parent,'button',label);
    b.type='button';
    b.onclick=async()=>{
      if(!current() || busy) return;
      busy=true;
      b.disabled=true;
      try { if(await fn()!==false) await refresh(); }
      catch (e) { say(e && e.plain ? e.message : 'Could not save. Refresh to check the latest state.'); }
      finally { busy=false; b.disabled=false; }
    };
    return b;
  };
  const plain=m=>Object.assign(Error(m),{plain:true});
  const box=add(root,'details');
  box.dataset.customFlow='true';
  const summary=add(box,'summary','Workflow Automation — custom approval workflows');
  const alert=add(summary,'span');
  alert.setAttribute('role','status');
  const approver=APPROVERS.includes(role);
  if (approver && db.onSnapshot) {
    let timer, stopped=false;
    const show=message=>{
      const value=message?' | '+message:'';
      if(alert.textContent!==value) alert.textContent=value;
    };
    const live=role==='accountant'?query(tickets,where('acc','==',true))
      :query(tickets,where('stage','in',['principal','accountant','owner']));
    const unsubscribe=db.onSnapshot(live,snapshot=>{
      clearTimeout(timer);
      if(stopped || !current()) return;
      const rows=snapshot.docs.map(d=>d.data());
      const tick=()=>{
        if(stopped || !current()) return;
        const now=Date.now();
        show(reminder(rows,role,user.uid,now));
        const waits=rows.filter(t=>t.hours>0 && !overdue(t,now) && (isNew(t)?t.moved:t.created))
          .map(t=>millis(isNew(t)?t.moved:t.created)+t.hours*3600000-now).filter(ms=>ms>0);
        if(waits.length) timer=setTimeout(tick,waits.reduce((a,b)=>Math.min(a,b),2147483647));
      };
      tick();
    },()=>{clearTimeout(timer);if(current() && !stopped) show('Live reminders unavailable - refresh to check requests');});
    box.stopReminders=()=>{stopped=true;clearTimeout(timer);unsubscribe();};
  }
  const status=add(box,'p'), body=add(box,'div');
  status.setAttribute('role','status');
  const rulesBox=owner && rulesRoot ? add(rulesRoot,'section') : null;
  if(rulesBox) { rulesBox.dataset.customFlow='rules'; add(rulesBox,'h3','Configure approval workflows'); }
  const rulesStatus=rulesBox?add(rulesBox,'p'):status;
  rulesStatus.setAttribute('role','status');
  const rulesBody=rulesBox?add(rulesBox,'div'):body;
  if(rulesBox) button(rulesBox,'Refresh rules',()=>true);
  button(box,'Refresh',()=>true);
  function input(parent,label,max,type='text') {
    const field=add(add(parent,'label',label+' '),'input');
    field.type=type;
    if(type==='text') field.maxLength=max;
    if(type==='number') Object.assign(field,{min:'0',max:String(max),step:'1',value:'0'});
    return field;
  }
  function select(parent,label,options,value='') {
    const el=add(add(parent,'label',label+' '),'select');
    for(const [v,name] of options) add(el,'option',name).value=v;
    el.value=value;
    return el;
  }
  const checks=(parent,label,keys,chosen)=>{
    const set=add(parent,'fieldset'); add(set,'legend',label);
    return keys.map(k=>{const l=add(set,'label'); const c=document.createElement('input'); c.type='checkbox'; c.value=k; c.checked=chosen.includes(k); l.append(c,' '+ROLE_NAMES[k]+' '); return c;});
  };
  const stepPickers=(parent,label,chosen)=>{
    const set=add(parent,'fieldset'); add(set,'legend',label);
    const opts=[['','—'],...APPROVERS.map(r=>[r,ROLE_NAMES[r]])];
    return [0,1,2,3].map(i=>select(set,'Step '+(i+1),opts,chosen[i]||''));
  };
  let editing=null; // {id, data} while the owner edits a workflow
  function editor(parent) {
    const c=editing?normalize(editing.data):{label:'',steps:['principal','owner'],highSteps:['principal','owner'],threshold:0,hours:0,submitters:['teacher'],fields:[]};
    const form=add(parent,'div'); form.dataset.flowEditor='true';
    add(form,'h4',editing?'Edit workflow: '+c.label:'New workflow');
    const type=select(form,'Workflow type',workflowTypes.map(t=>[t,t]),'Custom approval request');
    const title=input(form,'Workflow name',60); title.value=c.label;
    type.onchange=()=>{title.value=type.value==='Custom approval request'?'':type.value;};
    if(editing) type.parentElement.hidden=true;
    add(form,'p','These workflows route staff-submitted requests for review. Approval does not automatically change fees, marks, attendance or other source records. Use financial Approval Rules for automatic expense and purchase-order holds.');
    const senders=checks(form,'Who can send this request',SENDERS,c.submitters);
    const steps=stepPickers(form,'Approval steps, in order',c.steps);
    const limit=input(form,'Different steps from INR (0 = same steps for every amount)',MAX_AMOUNT,'number'); limit.value=String(c.threshold);
    const highWrap=add(form,'div');
    const high=stepPickers(highWrap,'Approval steps at or above that amount',c.highSteps);
    limit.oninput=()=>{highWrap.hidden=!(Number(limit.value)>0);}; limit.oninput();
    const delay=input(form,'Owner may decide a request waiting longer than hours (0 = never)',720,'number'); delay.value=String(c.hours);
    const fieldSet=add(form,'fieldset'); add(fieldSet,'legend','Form fields the sender fills in (up to 8)');
    const rows=[];
    const addRow=(f={label:'',type:'text',required:false})=>{
      if(rows.length>=8) { say('A workflow can have at most 8 fields.'); return; }
      const row=add(fieldSet,'p'); row.dataset.flowField=String(rows.length+1);
      const r={row,label:input(row,'Field name',40),type:select(row,'Type',Object.entries(FIELD_TYPES),f.type)};
      r.label.value=f.label;
      const reqLabel=add(row,'label'); r.required=document.createElement('input'); r.required.type='checkbox'; r.required.checked=f.required; reqLabel.append(r.required,' Must be filled ');
      r.options=input(row,'Choices, separated by commas',420); r.options.value=(f.options||[]).join(', ');
      r.type.onchange=()=>{r.options.parentElement.hidden=r.type.value!=='select';}; r.type.onchange();
      const remove=add(row,'button','Remove field'); remove.type='button';
      remove.onclick=()=>{row.remove(); rows.splice(rows.indexOf(r),1);};
      rows.push(r);
    };
    for(const f of c.fields) addRow(f);
    const more=add(fieldSet,'button','Add a field'); more.type='button'; more.onclick=()=>addRow();
    const save=()=>{
      let config;
      try {
        config=buildConfig({label:title.value,enabled:editing?normalize(editing.data).enabled:true,
          submitters:senders.filter(x=>x.checked).map(x=>x.value),steps:steps.map(s=>s.value),
          threshold:limit.value,highSteps:high.map(s=>s.value),hours:delay.value,
          fields:rows.map(r=>({label:r.label.value,type:r.type.value,required:r.required.checked,options:r.options.value}))});
      } catch(e) { throw plain(e.message); }
      const ref=editing?doc(flows,editing.id):doc(flows);
      editing=null;
      return setDoc(ref,config).then(()=>{say('Workflow saved.');});
    };
    button(form,editing?'Save changes':'Create workflow',save);
    if(editing) button(form,'Cancel edit',()=>{editing=null;});
  }
  function requestForm(enabled) {
    const form=add(body,'div'); form.dataset.flowRequest='true';
    add(form,'h4','Send a request');
    const pick=select(form,'Choose workflow',enabled.map(d=>[d.id,d.data().label]),enabled[0].id);
    const info=add(form,'p');
    const cost=input(form,'Requested amount in whole INR (0 for non-financial)',MAX_AMOUNT,'number');
    const detail=input(form,'Request details',300);
    const extra=add(form,'div');
    let inputs=[];
    const draw=()=>{
      const c=normalize(enabled.find(d=>d.id===pick.value).data());
      info.textContent='Approval: '+describe(c);
      extra.replaceChildren(); inputs=[];
      c.fields.forEach((f,i)=>{
        const name=f.label+(f.required?' *':'');
        let el;
        if(f.type==='select') el=select(extra,name,[['','Choose…'],...f.options.map(o=>[o,o])]);
        else if(f.type==='yesno') { const l=add(extra,'label'); el=document.createElement('input'); el.type='checkbox'; l.append(el,' '+f.label); }
        else el=input(extra,name,200,f.type==='number'?'number':f.type==='date'?'date':'text');
        if(f.type==='number') el.value='';
        inputs.push({key:FIELD_KEYS[i],f,el});
      });
    };
    pick.onchange=draw; draw();
    button(form,'Submit request',()=>{
      const chosen=enabled.find(d=>d.id===pick.value);
      const raw={};
      for(const {key,f,el} of inputs) raw[key]=f.type==='yesno'?el.checked:f.type==='number'?(el.value===''?'':Number(el.value)):el.value;
      let ticket;
      try { ticket=newTicket(chosen.data(),chosen.id,{amount:Number(cost.value||0),details:detail.value,answers:raw},user,role,serverTimestamp()); }
      catch(e) { throw plain(e.message); }
      return setDoc(doc(tickets),ticket).then(()=>{say('Request sent.');});
    });
  }
  async function loadTickets() {
    if (['owner','principal'].includes(role)) return (await getDocsFromServer(tickets)).docs;
    const mine=(await getDocsFromServer(query(tickets,where('author','==',user.uid)))).docs;
    if (role!=='accountant') return mine;
    const acc=(await getDocsFromServer(query(tickets,where('acc','==',true)))).docs;
    const seen=new Set(mine.map(d=>d.id));
    return [...mine,...acc.filter(d=>!seen.has(d.id))];
  }
  async function refresh(){
    status.textContent='Loading approvals…';
    body.replaceChildren();
    if(rulesBox) { rulesBody.replaceChildren(); rulesStatus.textContent='Loading rules…'; }
    try {
      const [configs,rows]=await Promise.all([getDocsFromServer(flows),loadTickets()]);
      if(!current()) return;
      const enabled=configs.docs.filter(d=>d.data().enabled===true);
      if(owner){
        editor(rulesBody);
        add(rulesBody,'h4','Your workflows');
        if(!configs.size) add(rulesBody,'p','No workflows yet.');
        for(const d of configs.docs){
          const f=d.data(), line=add(rulesBody,'p',f.label+(f.enabled?'':' (paused)')+' · '+describe(f)+' ');
          line.dataset.flowId=d.id;
          button(line,'Edit',()=>{editing={id:d.id,data:f};});
          button(line,f.enabled?'Pause':'Resume',()=>updateDoc(d.ref,{enabled:!f.enabled}));
          button(line,'Delete',()=>{
            if(typeof confirm==='function' && !confirm('Delete the workflow "'+f.label+'"? Requests already sent keep their history.')) return false;
            if(editing && editing.id===d.id) editing=null;
            return deleteDoc(d.ref);
          });
        }
      }
      const mineToSend=enabled.filter(d=>normalize(d.data()).submitters.includes(role));
      if(mineToSend.length) requestForm(mineToSend);
      add(body,'h4','Request history');
      const now=Date.now();
      for(const d of [...rows].sort((a,b)=>millis(b.data().created)-millis(a.data().created))){
        const t=d.data(), line=add(body,'article');
        line.dataset.ticket=d.id;
        add(line,'strong',t.label+' · '+stageText(t));
        add(line,'p',t.name+(t.role?' ('+ROLE_NAMES[t.role]+')':'')+' · '+(t.created?.toDate?t.created.toDate().toLocaleString():'')+' · '+t.details);
        if(t.amount) add(line,'p','INR '+t.amount.toLocaleString('en-IN'));
        if(t.answers) for(const k of FIELD_KEYS) if(k in t.answers) add(line,'p',(t.labels?.[k]||k)+': '+showValue(t.answers[k]));
        if(isNew(t)) {
          add(line,'p','Steps: '+t.chain.map(r=>ROLE_NAMES[r]).join(' → '));
          for(const k of Object.keys(t.decisions||{}).sort()){
            const e=t.decisions[k];
            add(line,'p',ROLE_NAMES[e.role]+(e.esc?' (owner shortcut)':'')+' · '+(e.ok?'approved':'rejected')+' · '+(e.at?.toDate?e.at.toDate().toLocaleString():'')+(e.note?' · '+e.note:''));
          }
        } else {
          for(const step of ['principal','owner']) if(t[step+'By'])
            add(line,'p',routes.get(step)+' · '+t[step+'At'].toDate().toLocaleString()+' · '+t[step+'Note']);
        }
        const waitFrom=isNew(t)?t.moved:t.created;
        if(t.hours && waitFrom && (isNew(t)?t.chain.includes(t.stage) && t.stage!=='owner':t.stage==='principal'))
          add(line,'p',overdue(t,now)?'Overdue - owner can also decide':'Owner shortcut opens '+new Date(millis(waitFrom)+t.hours*3600000).toLocaleString());
        const mode=canDecide(t,role,user.uid,now);
        if(!mode) continue;
        const note=input(line,isNew(t)?'Note (optional)':'Decision reason',200);
        for(const ok of [true,false]) button(line,ok?'Approve':'Reject',()=>{
          let patch;
          try { patch=decisionPatch(t,role,user.uid,ok,note.value,serverTimestamp(),mode); } catch(e) { throw plain(e.message); }
          return updateDoc(d.ref,patch);
        });
      }
      status.textContent=enabled.length+' active workflows · '+rows.length+' requests';
      if(rulesBox) rulesStatus.textContent=configs.size+' workflows · '+enabled.length+' active · '+(configs.size-enabled.length)+' paused';
    } catch {status.textContent='Could not load approvals. Try Refresh.'; if(rulesBox) rulesStatus.textContent=status.textContent;}
  }
  if(rulesBox) { busy=true; refresh().finally(()=>{busy=false;}); }
  box.ontoggle=()=>{if(box.open && !busy){busy=true;refresh().finally(()=>{busy=false;});}};
}
