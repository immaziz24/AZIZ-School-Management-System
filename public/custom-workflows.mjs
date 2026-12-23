export const workflowTypes = Object.freeze(["Expense approval","Purchase order approval","Staff leave approval","Student leave approval","Admission approval","Fee concession approval","Fee refund approval","Attendance correction","Marks correction","Salary advance approval","Student transfer approval","Staff recruitment approval","Inventory request approval","Certificate issuance approval","Custom approval request"]);
const routes = new Map([['owner','Owner'],['principal','Principal'],['both','Principal → Owner']]);
export function nextStage(route,stage,role,approve) {
  if (!routes.has(route) || stage !== role || (route !== role && route !== 'both')
      || !['owner','principal'].includes(role)) throw Error('Invalid step');
  return !approve ? 'rejected' : role === 'principal' && route === 'both' ? 'owner' : 'approved';
}

export function resolveFlow(config,amount) {
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > 100000000) throw Error('Invalid amount');
  const route=config.threshold>0 && amount>=config.threshold?'both':config.route;
  return {route,hours:route==='principal'?config.hours:0};
}
export function overdue(t,now) {
  return t.route==='principal' && t.stage==='principal' && t.hours>0 &&
    now>=t.created.toMillis()+t.hours*3600000;
}
function describe(f) {
  return routes.get(f.route)+(f.threshold?' | INR '+f.threshold+' and above requires both approvals':'')+
    (f.hours?' | Owner may also decide principal-only requests after '+f.hours+'h':'');
}
export function reminder(rows,role,uid,now) {
  let pending=0,late=0;
  for (const t of rows) {
    if (t.author===uid || t.principalBy===uid || !['principal','owner'].includes(t.stage)) continue;
    const expired=overdue(t,now);
    if (role!==t.stage && !(role==='owner' && expired)) continue;
    pending++;
    if (expired) late++;
  }
  return pending ? pending+' awaiting your decision'+(late?' | '+late+' overdue':'') : '';
}

export function mount(root,db,school,user,role,current,rulesRoot=null) {
  const {collection,doc,getDocsFromServer,query,where,setDoc,updateDoc,serverTimestamp}=db;
  const flows=collection(school,'customFlows'), tickets=collection(school,'flowTickets');
  const add=(parent,tag,label='')=>{
    const el=document.createElement(tag);
    el.textContent=label;
    parent.append(el);
    return el;
  };
  const button=(parent,label,fn)=>{
    const b=add(parent,'button',label);
    b.type='button';
    b.onclick=async()=>{
      if(!current() || busy) return;
      busy=true;
      b.disabled=true;
      try { if(await fn()!==false) await refresh(); }
      catch { status.textContent='Could not save. Refresh to check the current approval stage.'; if(rulesBox) rulesStatus.textContent=status.textContent; }
      finally { busy=false; b.disabled=false; }
    };
  };
  let busy=false;
  const box=add(root,'details');
  box.dataset.customFlow='true';
  const summary=add(box,'summary','Workflow Automation — custom approval workflows');
  const alert=add(summary,'span');
  alert.setAttribute('role','status');
  if (role!=='teacher' && db.onSnapshot) {
    let timer, stopped=false;
    const show=message=>{
      const value=message?' | '+message:'';
      if(alert.textContent!==value) alert.textContent=value;
    };
    const unsubscribe=db.onSnapshot(query(tickets,where('stage','in',['principal','owner'])),snapshot=>{
      clearTimeout(timer);
      if(stopped || !current()) return;
      const rows=snapshot.docs.map(d=>d.data());
      const tick=()=>{
        if(stopped || !current()) return;
        const now=Date.now();
        show(reminder(rows,role,user.uid,now));
        const waits=rows.filter(t=>t.stage==='principal' && t.hours>0 && t.created)
          .map(t=>t.created.toMillis()+t.hours*3600000-now).filter(ms=>ms>0);
        if(waits.length) timer=setTimeout(tick,waits.reduce((a,b)=>Math.min(a,b),2147483647));
      };
      tick();
    },()=>{clearTimeout(timer);if(current() && !stopped) show('Live reminders unavailable - refresh to check requests');});
    box.stopReminders=()=>{stopped=true;clearTimeout(timer);unsubscribe();};
  }
  const status=add(box,'p'), body=add(box,'div');
  const rulesBox=role==='owner' && rulesRoot ? add(rulesRoot,'section') : null;
  if(rulesBox) { add(rulesBox,'h3','Configure approval workflows'); }
  const rulesStatus=rulesBox?add(rulesBox,'p'):status;
  rulesStatus.setAttribute('role','status');
  const rulesBody=rulesBox?add(rulesBox,'div'):body;
  if(rulesBox) button(rulesBox,'Refresh rules',()=>true);
  status.setAttribute('role','status');
  button(box,'Refresh',()=>true);
  function input(parent,label,max) {
    const field=add(add(parent,'label',label),'input');
    field.maxLength=max;
    return field;
  }
  function number(label,max,parent=body) {
    const el=input(parent,label,10);
    Object.assign(el,{type:'number',min:'0',max:String(max),step:'1',value:'0',required:true});
    return el;
  }
  async function refresh(){
    status.textContent='Loading approvals…';
    body.replaceChildren();
    if(rulesBox) { rulesBody.replaceChildren(); rulesStatus.textContent='Loading rules…'; }
    try {
      const [configs,rows]=await Promise.all([getDocsFromServer(flows),
        getDocsFromServer(role==='teacher'?query(tickets,where('author','==',user.uid)):tickets)]);
      if(!current()) return;
      if(role==='owner'){
        const type=add(add(rulesBody,'label','Workflow type'),'select');
        for(const label of workflowTypes) add(type,'option',label).value=label;
        type.value='Custom approval request';
        const title=input(rulesBody,'Workflow name',60);
        type.onchange=()=>{title.value=type.value==='Custom approval request'?'':type.value;};
        add(rulesBody,'p','These workflows route staff-submitted requests for review. Approval does not automatically change fees, marks, attendance or other source records. Use financial Approval Rules for automatic expense and purchase-order holds.');
        const route=add(add(rulesBody,'label','Approval order'),'select');
        for(const [key,name] of routes) add(route,'option',name).value=key;
        const limit=number('Require both from INR (0 disables)',100000000,rulesBody);
        const delay=number('Allow owner review after hours (0 disables)',720,rulesBody);
        route.onchange=()=>{for(const field of [limit,delay]) field.parentElement.hidden=route.value!=='principal';};
        route.onchange();
        button(rulesBody,'Create workflow',()=>{
          if(!title.value.trim()){rulesStatus.textContent='Enter a workflow name.';return false;}
          const conditional=route.value==='principal';
          if(conditional && (!limit.reportValidity() || !delay.reportValidity())) return false;
          return setDoc(doc(flows),{label:title.value.trim(),route:route.value,enabled:true,
            threshold:conditional?limit.valueAsNumber:0,hours:conditional?delay.valueAsNumber:0});
        });
      }
      const enabled=configs.docs.filter(d=>d.data().enabled);
      if(role==='owner') for(const d of configs.docs){
        const f=d.data(), line=add(rulesBody,'p',f.label+' · '+describe(f)+' ');
        button(line,f.enabled?'Pause':'Resume',()=>updateDoc(d.ref,{enabled:!f.enabled}));
      }
      if(role==='teacher' && enabled.length){
        const select=add(add(body,'label','Choose workflow'),'select');
        for(const d of enabled) add(select,'option',d.data().label+' · '+describe(d.data())).value=d.id;
        const cost=number('Requested amount in whole INR (0 for non-financial)',100000000);
        const detail=input(body,'Request details',300);
        button(body,'Submit request',()=>{
          if(!detail.value.trim()){status.textContent='Enter request details.';return false;}
          if(!cost.reportValidity()) return false;
          const config=enabled.find(d=>d.id===select.value).data();
          const amount=cost.valueAsNumber, label=config.label;
          const {route,hours}=resolveFlow(config,amount);
          return setDoc(doc(tickets),{flow:select.value,label,route,hours,amount,author:user.uid,
            name:(user.displayName||'Teacher').slice(0,60),details:detail.value.trim(),
            created:serverTimestamp(),stage:route==='owner'?'owner':'principal'});
        });
      }
      add(body,'h4','Request history');
      for(const d of [...rows.docs].sort((a,b)=>b.data().created.toMillis()-a.data().created.toMillis())){
        const t=d.data(), line=add(body,'article');
        add(line,'strong',t.label+' · '+(routes.has(t.stage)?'Awaiting '+routes.get(t.stage):t.stage));
        add(line,'p',t.name+' ('+t.author+') · '+t.created.toDate().toLocaleString()+' · '+t.details);
        for(const step of ['principal','owner']) if(t[step+'By'])
          add(line,'p',routes.get(step)+' · '+t[step+'At'].toDate().toLocaleString()+' · '+t[step+'Note']);
        if(t.amount) add(line,'p','INR '+t.amount.toLocaleString('en-IN'));
        const late=overdue(t,Date.now());
        if(t.hours && t.stage==='principal') add(line,'p',late?'Overdue - owner can also decide':
          'Owner review opens '+new Date(t.created.toMillis()+t.hours*3600000).toLocaleString());
        const escalation=late && role==='owner';
        if((t.stage!==role && !escalation) || t.author===user.uid || t.principalBy===user.uid) continue;
        const note=input(line,'Decision reason',200);
        for(const approve of [true,false]) button(line,approve?'Approve':'Reject',()=>{
          if(!note.value.trim()){status.textContent='Enter a decision reason.';return false;}
          return updateDoc(d.ref,{stage:escalation?nextStage("owner","owner",role,approve):nextStage(t.route,t.stage,role,approve),
            [role+'By']:user.uid,[role+'At']:serverTimestamp(),[role+'Note']:note.value.trim()});
        });
      }
      status.textContent=enabled.length+' active workflows · '+rows.size+' requests';
      if(rulesBox) rulesStatus.textContent=workflowTypes.length+' available types · '+enabled.length+' active rules · '+(configs.size-enabled.length)+' paused rules';
    } catch {status.textContent='Could not load approvals. Try Refresh.'; if(rulesBox) rulesStatus.textContent=status.textContent;}
  }
  if(rulesBox) { busy=true; refresh().finally(()=>{busy=false;}); }
  box.ontoggle=()=>{if(box.open && !busy){busy=true;refresh().finally(()=>{busy=false;});}};
}
