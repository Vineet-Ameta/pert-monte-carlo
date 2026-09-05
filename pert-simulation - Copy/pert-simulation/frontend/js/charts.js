/* charts.js — results rendering, stats, required-duration/probability editing, reference durations (Stage 2 split, verbatim) */

/* =========================
   RESULTS
========================= */
function summary(id){return simulations.filter(s=>s.nodes[id]?.critical).length/simulations.length}
function renderResults(s){
 const tb=document.getElementById("resultBody");tb.innerHTML="";
 activities.forEach(a=>{const n=s.nodes[a.id],q=summary(a.id);
  const cls=q>=.75?"sum-high":q>=.25?"sum-mid":"sum-low";
  const tr=document.createElement("tr");
  tr.innerHTML=`<td><b>${esc(a.id)}</b></td><td>${a.a}</td><td>${a.m}</td><td>${a.b}</td>
  <td>${n.alpha.toFixed(1)}</td><td>${n.beta.toFixed(1)}</td>
  <td class="duration-cell" data-activity="${esc(a.id)}" title="Click to edit duration">${n.duration}</td>
  <td>${a.predecessors.length?esc(a.predecessors.join(", ")):"—"}</td><td>${n.ES}</td><td>${n.EF}</td><td>${n.LS}</td><td>${n.LF}</td>
  <td class="${n.critical?"critical-yes":"critical-no"}">${n.critical}</td><td class="${cls}">${(q*100).toFixed(0)}%</td>`;
  const cell=tr.querySelector(".duration-cell");
  cell.addEventListener("click",()=>{
    if(cell.querySelector("input"))return;
    const oldValue=n.duration;
    const input=document.createElement("input");
    input.className="duration-edit";
    input.type="number";
    input.min="0";
    input.step="any";
    input.value=oldValue;
    cell.title="";
    cell.textContent="";
    cell.appendChild(input);
    input.focus();
    input.select();

    const restore=()=>{
      cell.textContent=n.duration;
      cell.title="Click to edit duration";
    };

    input.addEventListener("keydown",e=>{
      if(e.key==="Enter"){
        e.preventDefault();
        const v=Number(input.value);
        if(Number.isFinite(v)&&v>=0){
          n.duration=v;
          recalculateSimulation(s);
          renderCurrent();
          stats();
          graph();
        }else{
          restore();
        }
      }else if(e.key==="Escape"){
        e.preventDefault();
        restore();
      }
    });

    input.addEventListener("blur",()=>{
      if(document.activeElement!==input)restore();
    });
  });
  tb.appendChild(tr);
 });
}
function recalculateSimulation(s){
 const order=topo(activities);
 const n=s.nodes;
 order.forEach(id=>{
   const x=n[id];
   x.ES=x.predecessors.length?Math.max(...x.predecessors.map(p=>n[p].EF)):0;
   x.EF=x.ES+x.duration;
 });
 const terminals=activities.filter(x=>!n[x.id].successors.length);
 s.EOP=Math.max(...terminals.map(x=>n[x.id].EF));
 for(let i=order.length-1;i>=0;i--){
   const x=n[order[i]];
   x.LF=x.successors.length?Math.min(...x.successors.map(sid=>n[sid].LS)):s.EOP;
   x.LS=x.LF-x.duration;
   x.critical=Math.abs(x.ES-x.LS)<1e-9?1:0;
 }
 s.criticalPaths=criticalPaths(activities,n);
}
function renderCurrent(){
 if(current<0||!simulations.length)return;
 const s=simulations[current];
 renderResults(s);renderDiagram(s);nav();
 if(activeMethod===2){
   document.getElementById("builderSimulationBar").style.display="flex";
   updateBuilderSimulationBar();
   renderBuilder();
 }else{
   updateMethod1SimulationControls();
 }
}
function nav(){
 document.getElementById("prev").disabled=current<=0;
 document.getElementById("next").disabled=current>=simulations.length-1;
 document.getElementById("simDisplay").textContent=`${current+1} / ${simulations.length}`;
 document.getElementById("currentDuration").textContent=simulations[current]?.EOP??"—";
 document.getElementById("criticalPath").textContent=simulations[current]?.criticalPaths?.map(x=>x.join(" → ")).join(" | ")||"None";
}
function prevSim(){if(current>0){current--;renderCurrent()}}
function nextSim(){if(current<simulations.length-1){current++;renderCurrent()}}
function updateMethod1SimulationControls(){
  const box=document.getElementById("method1SimControls");
  if(!box)return;
  const show=activeMethod===1&&simulations.length>0;
  box.style.display=show?"flex":"none";
  if(show){
    document.getElementById("method1SimDisplay").textContent=`${current+1} / ${simulations.length}`;
    document.getElementById("method1PrevBtn").disabled=current<=0;
    document.getElementById("method1NextBtn").disabled=current>=simulations.length-1;
    syncM1RequirementInputs();
  }
}
function syncM1RequirementInputs(){
  if(activeMethod!==1)return;
  const req=document.getElementById("requiredDuration");
  const st=document.getElementById("requiredDisplay");
  if(req&&st&&!st.querySelector("input"))st.textContent=req.value;
  updateM1Probability();
}
function updateM1Probability(){
  const el=document.getElementById("probability");
  if(!el||!simulations.length)return;
  const req=Number(document.getElementById("requiredDuration").value);
  if(!Number.isFinite(req)){if(!el.querySelector("input"))el.textContent="—";return}
  const p=simulations.filter(x=>x.EOP<=req).length/simulations.length*100;
  if(!el.querySelector("input"))el.textContent=`${p.toFixed(0)}%`;
}
function commitM1RequiredDuration(value){
  const req=Number(value);
  if(!Number.isFinite(req)||req<0)return;
  document.getElementById("requiredDuration").value=req;
  method1State.requiredDuration=req;
  stats(); graph();
}
function commitM1Probability(value){
  const p=Number(value);
  if(!Number.isFinite(p)||p<0||p>100||!simulations.length)return;
  const ds=simulations.map(x=>x.EOP).sort((a,b)=>a-b);
  const idx=Math.min(ds.length-1,Math.max(0,Math.round((p/100)*(ds.length-1))));
  const req=ds[idx];
  document.getElementById("requiredDuration").value=req;
  method1State.requiredDuration=req;
  stats(); graph();
}
function makeStatEditable(id,type){
  if(activeMethod!==1||!simulations.length)return;
  const el=document.getElementById(id);
  if(!el||el.querySelector("input"))return;
  const old=el.textContent.replace("%","").trim();
  const input=document.createElement("input");
  input.className="stat-edit-input";
  input.type="number"; input.min="0"; input.step="any";
  if(type==="probability")input.max="100";
  input.value=old==="—"?"":old;
  el.textContent=""; el.appendChild(input); input.focus(); input.select();
  input.addEventListener("keydown",e=>{
    if(e.key==="Enter"){
      e.preventDefault();
      const v=Number(input.value);
      if(type==="probability"){
        if(v>=0&&v<=100)commitM1Probability(v); else {el.textContent=old+"%";return}
      }else{
        if(v>=0)commitM1RequiredDuration(v); else {el.textContent=old;return}
      }
    }else if(e.key==="Escape"){el.textContent=type==="probability"?old+"%":old}
  });
  input.addEventListener("blur",()=>{if(document.activeElement!==input){
    el.textContent=type==="probability"?old+"%":old;
  }});
}
document.getElementById("requiredDisplay").addEventListener("click",()=>makeStatEditable("requiredDisplay","required"));
document.getElementById("probability").addEventListener("click",()=>makeStatEditable("probability","probability"));

function stats(){
 if(!simulations.length)return;
 const ds=simulations.map(x=>x.EOP);
 const req=+document.getElementById("requiredDuration").value;
 document.getElementById("completed").textContent=ds.length;
 document.getElementById("currentDuration").textContent=simulations[current]?.EOP??"—";
 document.getElementById("average").textContent=(ds.reduce((a,b)=>a+b,0)/ds.length).toFixed(1);
 document.getElementById("maximum").textContent=Math.max(...ds);
 document.getElementById("minimum").textContent=Math.min(...ds);
 document.getElementById("requiredDisplay").textContent=req;
 document.getElementById("probability").textContent=`${(ds.filter(x=>x<=req).length/ds.length*100).toFixed(0)}%`;
}
function commitTopRequiredOnEnter(e){
 if(e.key!=="Enter")return;
 e.preventDefault();
 const v=Number(e.target.value);
 if(Number.isFinite(v)&&v>=0){
   document.getElementById("requiredDuration").value=v;
   method1State.requiredDuration=v;
   if(activeMethod===1){stats();updateM1Probability();graph();}
 }
}
document.getElementById("requiredDuration").addEventListener("keydown",commitTopRequiredOnEnter);

/* =========================
   REFERENCE DURATIONS
========================= */
function ref(type){
 const o=topo(activities),ef={};
 o.forEach(id=>{const a=activities.find(x=>x.id===id),es=a.predecessors.length?Math.max(...a.predecessors.map(p=>ef[p])):0;ef[id]=es+a[type]});
 return Math.max(...activities.filter(a=>!activities.some(b=>b.predecessors.includes(a.id))).map(a=>ef[a.id]));
}
function refs(){return{a:ref("a"),m:ref("m"),b:ref("b")}}
