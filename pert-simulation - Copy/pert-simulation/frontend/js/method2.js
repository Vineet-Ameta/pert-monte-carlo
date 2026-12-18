/* method2.js — Method 2 visual network builder (Stage 2 split, verbatim) */

/* =========================
   VISUAL NETWORK BUILDER
========================= */
let activeMethod=1;
let builderActivities=[
  {id:"A",a:1,m:2,b:4},
  {id:"B",a:3,m:4,b:5},
  {id:"C",a:4,m:5,b:9},
  {id:"D",a:2,m:3,b:4}
];
let builderEdges=[
  {from:"START",to:"A"},{from:"START",to:"D"},
  {from:"A",to:"B"},{from:"D",to:"B"},
  {from:"A",to:"C"},{from:"D",to:"C"},
  {from:"B",to:"END"},{from:"C",to:"END"}
];
let builderPositions={
  START:{x:120,y:550},A:{x:500,y:380},D:{x:500,y:720},
  B:{x:1100,y:380},C:{x:1100,y:720},END:{x:2500,y:550}
};
let builderSelectedEdge=null;
let builderConnecting=null;
let builderTempPoint=null;

function openVisualBuilder(){
  setMethod(2);
  document.getElementById("visualBuilderSection").scrollIntoView({behavior:"smooth",block:"start"});
  setTimeout(()=>document.getElementById("ba")?.focus(),500);
}
function saveActiveMethodState(){
  if(activeMethod===1){
    method1State.activities=activities;
    method1State.simulations=simulations;
    method1State.current=current;
    method1State.positions=positions;
    method1State.simulationCount=+document.getElementById("simulationCount").value||method1State.simulationCount;
    method1State.requiredDuration=+document.getElementById("requiredDuration").value||method1State.requiredDuration;
  }else{
    method2State.activities=activities;
    method2State.simulations=simulations;
    method2State.current=current;
    method2State.simulationCount=+document.getElementById("builderSimulations").value||method2State.simulationCount;
    method2State.requiredDuration=+document.getElementById("builderRequired").value||method2State.requiredDuration;
  }
}
function restoreMethodState(method){
  const st=method===1?method1State:method2State;
  activities=st.activities||[];
  simulations=st.simulations||[];
  current=Number.isInteger(st.current)?st.current:-1;
  positions=method===1?(st.positions||{}):{};
  if(method===1){
    document.getElementById("simulationCount").value=st.simulationCount||1200;
    document.getElementById("requiredDuration").value=st.requiredDuration??19;
  }else{
    document.getElementById("builderSimulations").value=st.simulationCount||1200;
    document.getElementById("builderRequired").value=st.requiredDuration??19;
    document.getElementById("simulationCount").value=st.simulationCount||1200;
    document.getElementById("requiredDuration").value=st.requiredDuration??19;
  }
}
function showActiveMethodResults(){
  const has=simulations.length>0&&current>=0;
  document.getElementById("networkSection").style.display=has&&activeMethod===1?"block":"none";
  document.getElementById("resultsSection").style.display=has?"block":"none";
  document.getElementById("chartSection").style.display=has?"block":"none";
  document.getElementById("builderSimulationBar").style.display=has&&activeMethod===2?"flex":"none";
  document.getElementById("method1SimControls").style.display=has&&activeMethod===1?"flex":"none";
  document.getElementById("method2ResultSimControls").style.display=has&&activeMethod===2?"flex":"none";
  if(has){
    renderCurrent();
    stats();
    graph();
  }else{
    document.getElementById("resultBody").innerHTML="";
  }
}
function setMethod(method){
  if(method===activeMethod)return;
  saveActiveMethodState();
  activeMethod=method;
  restoreMethodState(method);

  const m1=method===1;
  document.getElementById("method1Btn").classList.toggle("active",m1);
  document.getElementById("method2Btn").classList.toggle("active",!m1);
  document.getElementById("inputSection").style.display=m1?"block":"none";
  document.getElementById("visualBuilderSection").style.display=m1?"none":"block";
  document.getElementById("inputSectionTitle").textContent="1. Activity Input";
  document.getElementById("resultsSectionTitle").textContent=m1?"3. PERT Results":"2. PERT Results";
  document.getElementById("chartSectionTitle").textContent=m1?"4. Project Duration Distribution":"3. Project Duration Distribution";

  if(!m1){
    document.getElementById("visualBuilderSection").querySelector(".cardhead h2").textContent="1. Activity Network Builder";
  }

  showActiveMethodResults();
  if(m1){
    m1EditorActivitiesSignature="";
    m1EnsureEditorState(true);
    if(simulations.length)renderDiagram(simulations[current]);
    syncM1RequirementInputs();
  }
  if(!m1)renderBuilder();
  window.scrollTo({top:0,behavior:"smooth"});
}
function resetBuilder(){
  // True reset: return Method 2 to an empty START → END network.
  builderActivities=[];
  builderEdges=[{from:"START",to:"END"}];
  builderSelectedEdge=null;
  builderConnecting=null;
  builderTempPoint=null;
  builderPositions={START:{x:110,y:340},END:{x:1390,y:340}};
  builderSimulationInvalidated();
  renderBuilder();
}

function loadBuilderExample(){
  // Same A–H sample used by Method 1.
  builderActivities=[
    {id:"A",a:1,m:2,b:3},
    {id:"B",a:3,m:4,b:5},
    {id:"C",a:2,m:3,b:4},
    {id:"D",a:4,m:5,b:7},
    {id:"E",a:2,m:3,b:4},
    {id:"F",a:2,m:3,b:5},
    {id:"G",a:3,m:4,b:6},
    {id:"H",a:4,m:6,b:7}
  ];

  builderEdges=[
    {from:"START",to:"A"},
    {from:"START",to:"B"},
    {from:"A",to:"C"},
    {from:"A",to:"D"},
    {from:"B",to:"D"},
    {from:"C",to:"E"},
    {from:"C",to:"F"},
    {from:"D",to:"G"},
    {from:"E",to:"G"},
    {from:"F",to:"H"},
    {from:"G",to:"H"},
    {from:"H",to:"END"}
  ];

  builderSelectedEdge=null;
  builderConnecting=null;
  builderTempPoint=null;

  builderPositions={
    START:{x:90,y:390},
    A:{x:300,y:250},
    B:{x:300,y:530},
    C:{x:540,y:180},
    D:{x:540,y:390},
    E:{x:780,y:120},
    F:{x:780,y:310},
    G:{x:780,y:530},
    H:{x:1080,y:390},
    END:{x:1370,y:390}
  };

  builderSimulationInvalidated();
  renderBuilder();
}
function nextBuilderName(){return String.fromCharCode(65+builderActivities.length)}
let builderModalMode="add";
let builderEditingId=null;

function openBuilderModal(mode="add",id=null){
  builderModalMode=mode;
  builderEditingId=id;
  const title=document.querySelector("#activityModal h3");
  const description=document.querySelector("#activityModal p");
  const button=document.querySelector("#activityModal .builder-modal-actions .primary");

  if(mode==="edit"){
    const a=builderActivities.find(x=>x.id===id);
    if(!a)return;
    document.getElementById("nextActivityName").textContent=id;
    title.firstChild.textContent="Edit Activity ";
    description.textContent="Change the duration values and press Enter after the last value, or click Update Activity.";
    document.getElementById("ba").value=a.a;
    document.getElementById("bm").value=a.m;
    document.getElementById("bb").value=a.b;
    button.textContent="Update Activity";
  }else{
    if(builderActivities.length>=26){setBuilderStatus("Maximum of 26 activities (A–Z) reached.","bad");return}
    const name=nextBuilderName();
    document.getElementById("nextActivityName").textContent=name;
    title.firstChild.textContent="Add Activity ";
    description.textContent="Activity names are assigned automatically in A–Z order.";
    ["ba","bm","bb"].forEach(id=>document.getElementById(id).value="");
    button.textContent="Add Activity";
  }

  document.getElementById("modalError").style.display="none";
  document.getElementById("activityModal").style.display="flex";
  setTimeout(()=>{document.getElementById("ba").focus();document.getElementById("ba").select()},50);
}

function addBuilderActivity(){openBuilderModal("add")}
function editBuilderActivity(id){openBuilderModal("edit",id)}

function closeActivityModal(){
  document.getElementById("activityModal").style.display="none";
  builderModalMode="add";
  builderEditingId=null;
}

function confirmBuilderActivity(){
  const a=+document.getElementById("ba").value;
  const m=+document.getElementById("bm").value;
  const b=+document.getElementById("bb").value;

  if(![a,m,b].every(Number.isFinite)){return modalError("Enter all three duration values.")}
  if(a<0||m<0||b<0){return modalError("Durations cannot be negative.")}
  if(a>m||m>b){return modalError("Optimistic (a) ≤ Most Likely (m) ≤ Pessimistic (b) is required.")}

  if(builderModalMode==="edit"){
    const id=builderEditingId;

    if(activeMethod===1){
      const activity=activities.find(x=>x.id===id);
      if(!activity)return closeActivityModal();
      activity.a=a;activity.m=m;activity.b=b;
      closeActivityModal();
      m1SyncTableFromActivities();
      m1EditorActivitiesSignature="";
      m1InvalidateAfterNetworkEdit();
      m1EnsureEditorState(true);
      m1RenderVisualNetwork();
      return;
    }

    const activity=builderActivities.find(x=>x.id===id);
    if(!activity)return closeActivityModal();
    activity.a=a;activity.m=m;activity.b=b;
    closeActivityModal();
    builderSimulationInvalidated();
    renderBuilder();
    setBuilderStatus(`${id} updated: ${a} – ${m} – ${b}. Run PERT Analysis again.`,"ok");
    return;
  }

  const id=nextBuilderName();
  builderActivities.push({id,a,m,b});
  const idx=builderActivities.length-1,col=idx%6,row=Math.floor(idx/6);
  builderPositions[id]={x:300+col*215,y:130+row*125};
  closeActivityModal();
  renderBuilder();
  setBuilderStatus(`${id} added. Connect it using the handles on the boxes.`,"ok");
}
function modalError(msg){const e=document.getElementById("modalError");e.textContent=msg;e.style.display="block"}
function setBuilderStatus(msg,type=""){/* status is intentionally hidden in the clean builder UI */}
function builderNodeIds(){return ["START",...builderActivities.map(a=>a.id),"END"]}
function hasEdge(from,to){return builderEdges.some(e=>e.from===from&&e.to===to)}
function deleteSelectedEdge(){
  if(!builderSelectedEdge){setBuilderStatus("Click an arrow first to select it, then delete it.","bad");return}
  const i=builderEdges.findIndex(e=>e.from===builderSelectedEdge.from&&e.to===builderSelectedEdge.to);
  if(i>=0)builderEdges.splice(i,1);builderSelectedEdge=null;renderBuilder();setBuilderStatus("Arrow deleted.","ok");
}
function startBuilderConnection(from,ev){
  ev.preventDefault();ev.stopPropagation();builderConnecting=from;builderTempPoint=svgPoint(document.getElementById("builderSvg"),ev.clientX,ev.clientY);renderBuilder();
  const move=e=>{builderTempPoint=svgPoint(document.getElementById("builderSvg"),e.clientX,e.clientY);drawBuilderTemp()};
  const up=e=>{document.removeEventListener("pointermove",move);document.removeEventListener("pointerup",up);finishBuilderConnection(e)};
  document.addEventListener("pointermove",move);document.addEventListener("pointerup",up,{once:true});
}
function drawBuilderTemp(){
  const layer=document.getElementById("builderSvg").querySelector("#builderEdgeLayer");
  if(!layer||!builderConnecting||!builderTempPoint)return;
  let t=layer.querySelector(".builder-temp");
  if(!t){t=document.createElementNS("http://www.w3.org/2000/svg","path");t.setAttribute("class","builder-temp");layer.appendChild(t)}
  const s=builderPositions[builderConnecting];
  t.setAttribute("d",`M ${s.x+80} ${s.y} L ${builderTempPoint.x} ${builderTempPoint.y}`);
}
function finishBuilderConnection(ev){
  const target=ev.target?.closest?.(".builder-input");
  if(target){const to=target.dataset.node;if(builderConnecting!==to&&!hasEdge(builderConnecting,to)){if((builderConnecting!=="START"&&builderConnecting!=="END")||(to!=="START"&&to!=="END"))builderEdges=builderEdges.filter(e=>!(e.from==="START"&&e.to==="END"));builderEdges.push({from:builderConnecting,to});builderSelectedEdge=null;setBuilderStatus(`${builderConnecting} → ${to} connected.`,"ok");}}
  builderConnecting=null;builderTempPoint=null;renderBuilder();
}
function builderReachable(start,edges){const adj={};builderNodeIds().forEach(x=>adj[x]=[]);edges.forEach(e=>adj[e.from]?.push(e.to));const seen=new Set([start]),q=[start];while(q.length){const x=q.shift();(adj[x]||[]).forEach(y=>{if(!seen.has(y)){seen.add(y);q.push(y)}})}return seen}
function builderValidation(){
  if(!builderActivities.length)return "Add at least one activity.";
  const ids=builderNodeIds();
  const incoming=new Set(builderEdges.map(e=>e.to));const outgoing=new Set(builderEdges.map(e=>e.from));
  if(!outgoing.has("START"))return "START must connect to at least one activity.";
  if(!incoming.has("END"))return "At least one activity must connect to END.";
  const fromStart=builderReachable("START",builderEdges);
  for(const a of builderActivities)if(!fromStart.has(a.id))return `Activity ${a.id} is not reachable from START.`;
  const reverse={};ids.forEach(x=>reverse[x]=[]);builderEdges.forEach(e=>reverse[e.to]?.push(e.from));
  const seen=new Set(["END"]),q=["END"];while(q.length){const x=q.shift();(reverse[x]||[]).forEach(y=>{if(!seen.has(y)){seen.add(y);q.push(y)}})}
  for(const a of builderActivities)if(!seen.has(a.id))return `Activity ${a.id} cannot reach END.`;
  const indeg={};ids.forEach(x=>indeg[x]=0);builderEdges.forEach(e=>indeg[e.to]++);const q2=ids.filter(x=>indeg[x]===0),seenCount=[];const adj={};ids.forEach(x=>adj[x]=[]);builderEdges.forEach(e=>adj[e.from].push(e.to));
  while(q2.length){const x=q2.shift();seenCount.push(x);adj[x].forEach(y=>{if(--indeg[y]===0)q2.push(y)})}
  if(seenCount.length!==ids.length)return "The network contains a circular dependency. Remove the arrow that creates the loop.";
  return null;
}
function builderToActivities(){
  const preds={};
  builderActivities.forEach(a=>preds[a.id]=[]);
  builderEdges.forEach(e=>{
    if(e.to!=="END" && e.from!=="START" && preds[e.to]) preds[e.to].push(e.from);
  });
  return builderActivities.map(a=>({id:a.id,predecessors:preds[a.id]||[],a:a.a,m:a.m,b:a.b}));
}
function renderBuilder(){
  const svg=document.getElementById("builderSvg");svg.innerHTML="";svg.setAttribute("width",Math.max(3000,500+builderActivities.length*150));svg.setAttribute("height",1200);
  if(window.pertBuilderZoom&&typeof window.pertBuilderZoom.apply==="function") window.pertBuilderZoom.apply();
  const defs=document.createElementNS("http://www.w3.org/2000/svg","defs"),marker=document.createElementNS("http://www.w3.org/2000/svg","marker");marker.id="builderArrow";marker.setAttribute("markerWidth",10);marker.setAttribute("markerHeight",10);marker.setAttribute("refX",9);marker.setAttribute("refY",3);marker.setAttribute("orient","auto");const p=document.createElementNS("http://www.w3.org/2000/svg","path");p.setAttribute("d","M0,0 L0,6 L9,3 z");p.setAttribute("fill","#64748b");marker.appendChild(p);defs.appendChild(marker);svg.appendChild(defs);
  const edgeLayer=document.createElementNS("http://www.w3.org/2000/svg","g");edgeLayer.id="builderEdgeLayer";svg.appendChild(edgeLayer);builderEdges.forEach(e=>drawBuilderEdge(edgeLayer,e));
  if(builderConnecting&&builderTempPoint){const t=document.createElementNS("http://www.w3.org/2000/svg","path");const s=builderPositions[builderConnecting];t.setAttribute("d",`M ${s.x+80} ${s.y} L ${builderTempPoint.x} ${builderTempPoint.y}`);t.setAttribute("class","builder-temp");edgeLayer.appendChild(t)}
  const nodeLayer=document.createElementNS("http://www.w3.org/2000/svg","g");svg.appendChild(nodeLayer);drawBuilderSpecial(nodeLayer,"START",builderPositions.START,true);builderActivities.forEach(a=>drawBuilderActivity(nodeLayer,a));drawBuilderSpecial(nodeLayer,"END",builderPositions.END,false);
}

function drawBuilderEdge(layer,e){
  const a=builderPositions[e.from],b=builderPositions[e.to];if(!a||!b)return;
  const sx=a.x+80,tx=b.x-80,m=(sx+tx)/2;
  const d=Math.abs(a.y-b.y)<2?`M ${sx} ${a.y} L ${tx} ${b.y}`:`M ${sx} ${a.y} L ${m} ${a.y} L ${m} ${b.y} L ${tx} ${b.y}`;
  let critical=false;
  if(activeMethod===2&&simulations.length&&current>=0){
    const n=simulations[current].nodes;
    if(e.from==="START"&&e.to!=="END") critical=!!n[e.to]?.critical;
    else if(e.to==="END"&&e.from!=="START") critical=!!n[e.from]?.critical;
    else if(e.from!=="START"&&e.to!=="END") critical=!!n[e.from]?.critical&&!!n[e.to]?.critical;
  }
  const path=document.createElementNS("http://www.w3.org/2000/svg","path");
  path.setAttribute("d",d);
  path.setAttribute("class","builder-edge"+(critical?" critical":"")+(builderSelectedEdge&&builderSelectedEdge.from===e.from&&builderSelectedEdge.to===e.to?" selected":""));
  path.setAttribute("marker-end","url(#builderArrow)");
  path.addEventListener("click",ev=>{ev.stopPropagation();builderSelectedEdge={...e};renderBuilder();setBuilderStatus(`${e.from} → ${e.to} selected. Press Delete or Backspace to remove it.`,"")});
  layer.appendChild(path);
}
function drawBuilderSpecial(layer,id,p,isStart){const g=document.createElementNS("http://www.w3.org/2000/svg","g");g.setAttribute("transform",`translate(${p.x},${p.y})`);const r=document.createElementNS("http://www.w3.org/2000/svg","rect");r.setAttribute("x",-80);r.setAttribute("y",-42);r.setAttribute("width",160);r.setAttribute("height",84);r.setAttribute("rx",14);r.setAttribute("class",isStart?"builder-special-start":"builder-special-end");g.appendChild(r);addText(g,0,8,id,"builder-title");if(isStart)handle(g,id,"output",80,0,"builder-handle");else handle(g,id,"input",-80,0,"builder-input");attachBuilderDrag(g,id,true);layer.appendChild(g)}
function drawBuilderActivity(layer,a){
  const p=builderPositions[a.id],g=document.createElementNS("http://www.w3.org/2000/svg","g");
  g.setAttribute("transform",`translate(${p.x},${p.y})`);g.classList.add("builder-activity-group");g.dataset.id=a.id;
  const r=document.createElementNS("http://www.w3.org/2000/svg","rect");
  const currentNode=(activeMethod===2&&simulations.length&&current>=0)?simulations[current].nodes[a.id]:null;
  r.setAttribute("x",-80);r.setAttribute("y",-60);r.setAttribute("width",160);r.setAttribute("height",120);r.setAttribute("rx",14);
  r.setAttribute("class","builder-card"+(currentNode?.critical?" critical":""));g.appendChild(r);
  addText(g,0,-22,a.id,"builder-title");
  addText(g,0,2,`${a.a} – ${a.m} – ${a.b}`,"builder-info");
  if(currentNode){
    addText(g,0,25,`Duration = ${currentNode.duration}`,"builder-duration");
    addText(g,0,42,currentNode.critical?"CRITICAL":"","builder-critical-label");
  }else{
    addText(g,0,25,"Drag to move • connect handles","builder-info");
  }

  const edit=document.createElementNS("http://www.w3.org/2000/svg","text");
  edit.setAttribute("x",48);edit.setAttribute("y",-34);edit.setAttribute("class","builder-edit-btn builder-card-action");edit.setAttribute("font-size","13");edit.textContent="✎";
  edit.addEventListener("pointerdown",e=>e.stopPropagation());edit.addEventListener("click",e=>{e.stopPropagation();editBuilderActivity(a.id)});g.appendChild(edit);

  const del=document.createElementNS("http://www.w3.org/2000/svg","text");
  del.setAttribute("x",66);del.setAttribute("y",-34);del.setAttribute("class","builder-delete-btn builder-card-action");del.setAttribute("font-size","14");del.textContent="×";
  del.addEventListener("pointerdown",e=>e.stopPropagation());del.addEventListener("click",e=>{e.stopPropagation();deleteBuilderActivity(a.id)});g.appendChild(del);

  handle(g,a.id,"input",-80,0,"builder-input");handle(g,a.id,"output",80,0,"builder-handle");
  attachBuilderDrag(g,a.id,false);layer.appendChild(g);
}

function deleteBuilderActivity(id){
  if(!confirm(`Delete activity ${id} and all arrows connected to it?`))return;
  builderActivities=builderActivities.filter(a=>a.id!==id);
  builderEdges=builderEdges.filter(e=>e.from!==id&&e.to!==id);
  delete builderPositions[id];builderSelectedEdge=null;builderConnecting=null;builderTempPoint=null;
  if(!builderActivities.length)builderEdges=[{from:"START",to:"END"}];
  builderSimulationInvalidated();renderBuilder();
  setBuilderStatus(`${id} deleted. Run PERT Analysis again when the network is ready.`,"ok");
}
function builderSimulationInvalidated(){
  simulations=[];current=-1;
  method2State.activities=[];
  method2State.simulations=[];
  method2State.current=-1;
  document.getElementById("builderSimulationBar").style.display="none";
  document.getElementById("resultsSection").style.display="none";
  document.getElementById("chartSection").style.display="none";
  const r=document.getElementById("method2ResultSimControls");if(r)r.style.display="none";
}
function handle(g,id,type,x,y,cls){const h=document.createElementNS("http://www.w3.org/2000/svg","circle");h.setAttribute("cx",x);h.setAttribute("cy",y);h.setAttribute("r",8);h.setAttribute("class",cls);h.dataset.node=id;h.dataset.type=type;if(type==="output")h.addEventListener("pointerdown",e=>startBuilderConnection(id,e));g.appendChild(h)}
function attachBuilderDrag(g,id,special){
 g.addEventListener("pointerdown",e=>{
  if(e.target.classList.contains("builder-handle")||e.target.classList.contains("builder-input"))return;
  e.preventDefault();
  const svg=document.getElementById("builderSvg"),st=svgPoint(svg,e.clientX,e.clientY),p=builderPositions[id],ox=st.x-p.x,oy=st.y-p.y;
  function move(ev){
   const q=svgPoint(svg,ev.clientX,ev.clientY),x=Math.max(90,Math.min(+svg.getAttribute("width")-90,q.x-ox)),y=Math.max(60,Math.min(620,q.y-oy));
   builderPositions[id]={x,y};g.setAttribute("transform",`translate(${x},${y})`);redrawBuilderEdges();
  }
  function up(){document.removeEventListener("pointermove",move);document.removeEventListener("pointerup",up)}
  document.addEventListener("pointermove",move);document.addEventListener("pointerup",up,{once:true});
 })
}
function redrawBuilderEdges(){
 const svg=document.getElementById("builderSvg"),layer=document.getElementById("builderEdgeLayer");
 if(!layer)return;layer.innerHTML="";builderEdges.forEach(e=>drawBuilderEdge(layer,e));
 if(builderConnecting&&builderTempPoint){const t=document.createElementNS("http://www.w3.org/2000/svg","path");const s=builderPositions[builderConnecting];t.setAttribute("d",`M ${s.x+80} ${s.y} L ${builderTempPoint.x} ${builderTempPoint.y}`);t.setAttribute("class","builder-temp");layer.appendChild(t)}
}
function svgPoint(svg,x,y){const p=svg.createSVGPoint();p.x=x;p.y=y;return p.matrixTransform(svg.getScreenCTM().inverse())}
document.addEventListener("keydown",e=>{
  if(activeMethod!==2)return;
  if((e.key==="Delete"||e.key==="Backspace")&&builderSelectedEdge){
    e.preventDefault();const edge=builderSelectedEdge;
    builderEdges=builderEdges.filter(x=>!(x.from===edge.from&&x.to===edge.to));
    builderSelectedEdge=null;builderSimulationInvalidated();renderBuilder();
    setBuilderStatus(`${edge.from} → ${edge.to} deleted.`,"ok");
  }
});
function updateBuilderSimulationBar(){
  if(activeMethod!==2||!simulations.length)return;
  const sim=simulations[current];
  const label=`${current+1} / ${simulations.length}`;
  const critical=sim.criticalPaths?.length?sim.criticalPaths.map(x=>x.join(" → ")).join(" | "):"None";

  document.getElementById("builderSimulationDisplay").textContent=label;
  document.getElementById("builderCriticalPath").textContent=critical;
  document.getElementById("builderPrev").disabled=current<=0;
  document.getElementById("builderNext").disabled=current>=simulations.length-1;

  const controls=document.getElementById("method2ResultSimControls");
  if(controls){
    controls.style.display="flex";
    document.getElementById("method2ResultSimDisplay").textContent=label;
    document.getElementById("method2ResultPrev").disabled=current<=0;
    document.getElementById("method2ResultNext").disabled=current>=simulations.length-1;
  }
}
function builderPrevSimulation(){if(current>0){current--;renderCurrent();updateBuilderSimulationBar()}}
function builderNextSimulation(){if(current<simulations.length-1){current++;renderCurrent();updateBuilderSimulationBar()}}
function runBuilderAll(){
  try{
    hideErr();
    const v=builderValidation();
    if(v){setBuilderStatus(v,"bad");return;}
    const d=builderToActivities();
    const count=+document.getElementById("builderSimulations").value;
    const req=+document.getElementById("builderRequired").value;
    if(!Number.isInteger(count)||count<1){setBuilderStatus("Simulation count must be at least 1.","bad");return;}
    if(!Number.isFinite(req)||req<0){setBuilderStatus("Enter a valid required duration.","bad");return;}
    activities=d;
    document.getElementById("simulationCount").value=count;
    document.getElementById("requiredDuration").value=req;
    simulations=[];
    for(let i=0;i<count;i++) simulations.push(simulate(d));
    current=0;
    renderCurrent();
    stats();
    graph();
    document.getElementById("visualBuilderSection").style.display="block";
    document.getElementById("resultsSection").style.display="block";
    document.getElementById("chartSection").style.display="block";
    document.getElementById("resultsSectionTitle").textContent="2. PERT Results";
    document.getElementById("chartSectionTitle").textContent="3. Project Duration Distribution";
    setBuilderStatus(`${count} simulations completed. Results generated from the visual network.` ,"ok");
    document.getElementById("builderSimulationBar").style.display="flex";
    updateBuilderSimulationBar();
    method2State.activities=activities;method2State.simulations=simulations;method2State.current=current;
    method2State.simulationCount=count;method2State.requiredDuration=req;
    document.getElementById("resultsSection").scrollIntoView({behavior:"smooth",block:"start"});
  }catch(e){setBuilderStatus(e.message,"bad");}
}
