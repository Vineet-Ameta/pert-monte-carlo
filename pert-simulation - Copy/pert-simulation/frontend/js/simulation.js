/* simulation.js — shared PERT engine (topo/simulate/criticalPaths) + run handlers (Stage 2 split, verbatim) */

/* =========================
   NETWORK (OPTIMIZED FOR 2000+ ACTIVITIES)
   ========================= */
function topo(d){
 const indeg={},next={};
 d.forEach(x=>{indeg[x.id]=x.predecessors.length;next[x.id]=[]});
 d.forEach(x=>x.predecessors.forEach(p=>{if(next[p])next[p].push(x.id)}));
 const q=d.filter(x=>indeg[x.id]===0).map(x=>x.id),o=[];
 let head=0;
 while(head<q.length){
  const id=q[head++];
  o.push(id);
  const nxt=next[id];
  if(nxt){
   for(let i=0;i<nxt.length;i++){
    if(--indeg[nxt[i]]===0)q.push(nxt[i]);
   }
  }
 }
 if(o.length!==d.length)throw Error("Circular dependency detected.");
 return o;
}
function simulate(d,cachedOrder,cachedMeta){
 const order=cachedOrder||topo(d);
 const n={};
 d.forEach(x=>{
  const meta=(cachedMeta&&cachedMeta[x.id])||null;
  const aVal=meta?meta.alpha:alpha(x.a,x.m,x.b);
  const bVal=meta?meta.beta:beta(x.a,x.m,x.b);
  n[x.id]={
   id:x.id,
   predecessors:[...x.predecessors],
   successors:meta?meta.successors:[],
   a:x.a,m:x.m,b:x.b,
   alpha:aVal,beta:bVal,
   duration:randomDurationFast(x.a,x.m,x.b,aVal,bVal),
   ES:0,EF:0,LS:0,LF:0,critical:0
  };
 });
 if(!cachedMeta){
  d.forEach(x=>x.predecessors.forEach(p=>{if(n[p])n[p].successors.push(x.id)}));
 }
 for(let i=0;i<order.length;i++){
  const id=order[i],x=n[id];
  let maxEf=0;
  for(let j=0;j<x.predecessors.length;j++){
   const pNode=n[x.predecessors[j]];
   if(pNode&&pNode.EF>maxEf)maxEf=pNode.EF;
  }
  x.ES=maxEf;
  x.EF=maxEf+x.duration;
 }
 const terminals=d.filter(x=>!n[x.id].successors.length);
 let eop=0;
 for(let i=0;i<terminals.length;i++){
  const ef=n[terminals[i].id].EF;
  if(ef>eop)eop=ef;
 }
 for(let i=order.length-1;i>=0;i--){
  const x=n[order[i]];
  let minLs=eop;
  if(x.successors.length){
   for(let j=0;j<x.successors.length;j++){
    const sNode=n[x.successors[j]];
    if(sNode&&sNode.LS<minLs)minLs=sNode.LS;
   }
  }
  x.LF=minLs;
  x.LS=minLs-x.duration;
  x.critical=Math.abs(x.ES-x.LS)<1e-6?1:0;
 }
 return{nodes:n,EOP:eop,criticalPaths:criticalPaths(d,n)};
}
function criticalPaths(d,n){
 const starts=d.filter(x=>!x.predecessors.length&&n[x.id].critical),paths=[];
 function walk(id,path){
  if(paths.length>=10)return; // Cap parallel paths to avoid call stack blowup on 2000 activities
  const x=n[id],p=[...path,id];
  if(!x.successors.length){paths.push(p);return}
  const critSuccs=x.successors.filter(s=>n[s]&&n[s].critical);
  for(let i=0;i<critSuccs.length;i++){
   if(paths.length>=10)break;
   walk(critSuccs[i],p);
  }
 }
 for(let i=0;i<starts.length;i++){
  if(paths.length>=10)break;
  walk(starts[i].id,[]);
 }
 return paths;
}

/* =========================
   RUNNING
   ========================= */
function runAll(){
 try{
  hideErr();const d=read(),v=validate(d);if(v)return showErr(v);
  const count=+document.getElementById("simulationCount").value;
  if(!Number.isInteger(count)||count<1)return showErr("Number of simulations must be at least 1.");
  activities=d;simulations=[];method1State.requiredDuration=+document.getElementById("requiredDuration").value||19;
  
  // Precompute topological order and activity distribution parameters once for all runs
  const order=topo(d);
  const meta={};
  d.forEach(x=>{
   meta[x.id]={
    alpha:alpha(x.a,x.m,x.b),
    beta:beta(x.a,x.m,x.b),
    successors:[]
   };
  });
  d.forEach(x=>x.predecessors.forEach(p=>{if(meta[p])meta[p].successors.push(x.id)}));

  for(let i=0;i<count;i++){
   simulations.push(simulate(d,order,meta));
  }
  current=0;
  document.getElementById("networkSection").style.display="block";
  document.getElementById("resultsSection").style.display="block";
  document.getElementById("chartSection").style.display="block";
  document.getElementById("method1SimControls").style.display="flex";
  document.getElementById("resultsSectionTitle").textContent="3. PERT Results";
  document.getElementById("chartSectionTitle").textContent="4. Project Duration Distribution";
  renderCurrent();stats();graph();
  method1State.activities=activities;method1State.simulations=simulations;method1State.current=current;method1State.positions=positions;
 }catch(e){showErr(e.message)}
}
function runOne(){
 try{
  hideErr();const d=read(),v=validate(d);if(v)return showErr(v);
  if(JSON.stringify(d)!==JSON.stringify(activities)){activities=d;simulations=[];current=-1;positions={}}
  simulations.push(simulate(activities));current=simulations.length-1;method1State.requiredDuration=+document.getElementById("requiredDuration").value||19;
  document.getElementById("networkSection").style.display="block";
  document.getElementById("resultsSection").style.display="block";
  document.getElementById("chartSection").style.display="block";
  document.getElementById("resultsSectionTitle").textContent="3. PERT Results";
  document.getElementById("chartSectionTitle").textContent="4. Project Duration Distribution";
  renderCurrent();stats();graph();
  method1State.activities=activities;method1State.simulations=simulations;method1State.current=current;method1State.positions=positions;
 }catch(e){showErr(e.message)}
}
