/* simulation.js — shared PERT engine (topo/simulate/criticalPaths) + run handlers (Stage 2 split, verbatim) */

/* =========================
   NETWORK
========================= */
function topo(d){
 const indeg={},next={};d.forEach(x=>{indeg[x.id]=x.predecessors.length;next[x.id]=[]});
 d.forEach(x=>x.predecessors.forEach(p=>next[p].push(x.id)));
 const q=d.filter(x=>indeg[x.id]===0).map(x=>x.id),o=[];
 while(q.length){const id=q.shift();o.push(id);next[id].forEach(n=>{if(--indeg[n]===0)q.push(n)})}
 if(o.length!==d.length)throw Error("Circular dependency detected.");
 return o;
}
function simulate(d){
 const order=topo(d),n={};
 d.forEach(x=>n[x.id]={id:x.id,predecessors:[...x.predecessors],successors:[],
  a:x.a,m:x.m,b:x.b,alpha:alpha(x.a,x.m,x.b),beta:beta(x.a,x.m,x.b),
  duration:randomDuration(x.a,x.m,x.b),ES:0,EF:0,LS:0,LF:0,critical:0});
 d.forEach(x=>x.predecessors.forEach(p=>n[p].successors.push(x.id)));
 order.forEach(id=>{const x=n[id];x.ES=x.predecessors.length?Math.max(...x.predecessors.map(p=>n[p].EF)):0;x.EF=x.ES+x.duration});
 const terminals=d.filter(x=>!n[x.id].successors.length),eop=Math.max(...terminals.map(x=>n[x.id].EF));
 for(let i=order.length-1;i>=0;i--){const x=n[order[i]];x.LF=x.successors.length?Math.min(...x.successors.map(s=>n[s].LS)):eop;x.LS=x.LF-x.duration;x.critical=x.ES===x.LS?1:0}
 return{nodes:n,EOP:eop,criticalPaths:criticalPaths(d,n)};
}
function criticalPaths(d,n){
 const starts=d.filter(x=>!x.predecessors.length&&n[x.id].critical),paths=[];
 function walk(id,path){const x=n[id],p=[...path,id];if(!x.successors.length){paths.push(p);return}x.successors.filter(s=>n[s].critical).forEach(s=>walk(s,p))}
 starts.forEach(x=>walk(x.id,[]));return paths;
}


/* =========================
   RUNNING
========================= */
function runAll(){
 try{
  hideErr();const d=read(),v=validate(d);if(v)return showErr(v);
  const count=+document.getElementById("simulationCount").value;
  if(!Number.isInteger(count)||count<1)return showErr("Number of simulations must be at least 1.");
  activities=d;simulations=[];method1State.requiredDuration=+document.getElementById("requiredDuration").value||19;for(let i=0;i<count;i++)simulations.push(simulate(d));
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
