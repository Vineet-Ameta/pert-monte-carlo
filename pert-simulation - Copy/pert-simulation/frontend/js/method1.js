/* method1.js — Method 1 (tabular input) + its visual editor (Stage 2 split, verbatim) */

/* =========================
   INPUT
========================= */
function addRow(id="",pred="",a="",m="",b=""){
 const tr=document.createElement("tr");
 tr.innerHTML=`<td><input class="act" value="${esc(id)}" placeholder="A"></td>
 <td><input class="pred" value="${esc(pred)}" placeholder="A,B"></td>
 <td><input class="a" type="number" value="${a}" placeholder="1"></td>
 <td><input class="m" type="number" value="${m}" placeholder="2"></td>
 <td><input class="b" type="number" value="${b}" placeholder="3"></td>
 <td><button class="danger" onclick="this.closest('tr').remove()">×</button></td>`;
 document.getElementById("inputBody").appendChild(tr);
}
function batchAddRows(items){
 const inputBody=document.getElementById("inputBody");
 if(!inputBody||!Array.isArray(items))return;
 const html=items.map(x=>{
  const id=x.id||x.activity_name||x.act||"";
  const pred=Array.isArray(x.predecessors)?x.predecessors.join(","):(x.pred||x.predecessors||"");
  return`<tr>
   <td><input class="act" value="${esc(id)}" placeholder="A"></td>
   <td><input class="pred" value="${esc(pred)}" placeholder="A,B"></td>
   <td><input class="a" type="number" value="${x.a}" placeholder="1"></td>
   <td><input class="m" type="number" value="${x.m}" placeholder="2"></td>
   <td><input class="b" type="number" value="${x.b}" placeholder="3"></td>
   <td><button class="danger" onclick="this.closest('tr').remove()">×</button></td>
  </tr>`;
 }).join("");
 inputBody.innerHTML=html;
}
function read(){
 const trs=document.querySelectorAll("#inputBody tr");
 const len=trs.length;
 const result=[];
 for(let i=0;i<len;i++){
  const r=trs[i];
  let actEl,predEl,aEl,mEl,bEl;
  if(r.getElementsByTagName){
   const inputs=r.getElementsByTagName("input");
   if(inputs.length>=5){
    actEl=inputs[0];predEl=inputs[1];aEl=inputs[2];mEl=inputs[3];bEl=inputs[4];
   }
  }
  if(!actEl&&r.querySelector){
   actEl=r.querySelector(".act");
   predEl=r.querySelector(".pred");
   aEl=r.querySelector(".a");
   mEl=r.querySelector(".m");
   bEl=r.querySelector(".b");
  }
  if(!actEl)continue;
  const id=actEl.value.trim();
  if(!id)continue;
  const p=predEl?predEl.value.trim():"";
  result.push({
   id,
   predecessors:p?p.split(",").map(x=>x.trim()).filter(Boolean):[],
   a:+(aEl?aEl.value:0),
   m:+(mEl?mEl.value:0),
   b:+(bEl?bEl.value:0)
  });
 }
 return result;
}
function validate(d){
 if(!d.length)return"Enter at least one activity.";
 const set=new Set();
 for(const x of d){
  if(set.has(x.id))return`Duplicate activity: ${x.id}`;set.add(x.id);
  if(![x.a,x.m,x.b].every(Number.isFinite))return`Invalid duration for ${x.id}.`;
  if(x.a>x.m||x.m>x.b)return`${x.id}: a ≤ m ≤ b is required.`;
  if(x.a<0||x.m<0||x.b<0)return`${x.id}: durations cannot be negative.`;
 }
 for(const x of d)for(const p of x.predecessors){
  if(!set.has(p))return`${x.id} has unknown predecessor: ${p}`;
  if(p===x.id)return`${x.id} cannot be its own predecessor.`;
 }
 return null;
}

/* =========================
   METHOD 1 — SECTION 2 VISUAL EDITOR
   Same card/handle interaction style as Method 2.
========================= */
let m1Edges=[];
let m1SelectedEdge=null;
let m1Connecting=null;
let m1TempPoint=null;
let m1EditorActivitiesSignature="";

function m1ActivitySignature(){
 return activities.map(a=>`${a.id}|${a.a}|${a.m}|${a.b}|${a.predecessors.join(",")}`).join(";");
}

function m1BuildEdgesFromActivities(){
 const edges=[];
 const ids=new Set(activities.map(a=>a.id));
 activities.forEach(a=>{
   if(!a.predecessors.length)edges.push({from:"START",to:a.id});
   a.predecessors.forEach(p=>{if(ids.has(p))edges.push({from:p,to:a.id})});
 });
 activities.forEach(a=>{
   if(!activities.some(x=>x.predecessors.includes(a.id)))edges.push({from:a.id,to:"END"});
 });
 return dedupeM1Edges(edges);
}

function dedupeM1Edges(edges){
 const seen=new Set(),out=[];
 edges.forEach(e=>{
   if(e.from===e.to)return;
   const k=`${e.from}>${e.to}`;
   if(!seen.has(k)){seen.add(k);out.push({from:e.from,to:e.to})}
 });
 return out;
}

function m1EnsureEditorState(force=false){
 const sig=m1ActivitySignature();
 if(force||sig!==m1EditorActivitiesSignature){
   m1Edges=m1BuildEdgesFromActivities();
   m1SelectedEdge=null;m1Connecting=null;m1TempPoint=null;
   m1EditorActivitiesSignature=sig;
   m1InitPositions();
 }
}

function m1InitPositions(){
 const L=current>=0&&simulations[current]?autoLayout(simulations[current]):null;
 if(L){
   positions={};
   Object.keys(L.p).forEach(id=>positions[id]={...L.p[id]});
 }else{
   const ids=activities.map(a=>a.id);
   positions={START:{x:120,y:550},END:{x:2600,y:550}};
   ids.forEach((id,i)=>{
     const col=Math.floor(i/2),row=i%2;
     positions[id]={x:360+col*280,y:350+row*280};
   });
 }
}

function m1RenderVisualNetwork(){
 const svg=document.getElementById("diagram");
 if(!svg)return;
 m1EnsureEditorState();
 svg.innerHTML="";
 svg.setAttribute("width",3200);svg.setAttribute("height",1300);
 if(window.pertZoom&&typeof window.pertZoom.apply==="function") window.pertZoom.apply();

 const defs=document.createElementNS("http://www.w3.org/2000/svg","defs");
 const marker=document.createElementNS("http://www.w3.org/2000/svg","marker");
 marker.id="m1Arrow";marker.setAttribute("markerWidth",10);marker.setAttribute("markerHeight",10);
 marker.setAttribute("refX",9);marker.setAttribute("refY",3);marker.setAttribute("orient","auto");
 const path=document.createElementNS("http://www.w3.org/2000/svg","path");
 path.setAttribute("d","M0,0 L0,6 L9,3 z");path.setAttribute("fill","#64748b");
 marker.appendChild(path);defs.appendChild(marker);svg.appendChild(defs);

 const edgeLayer=document.createElementNS("http://www.w3.org/2000/svg","g");
 edgeLayer.id="m1EdgeLayer";svg.appendChild(edgeLayer);
 m1Edges.forEach(e=>m1DrawEdge(edgeLayer,e));

 if(m1Connecting&&m1TempPoint){
   const t=document.createElementNS("http://www.w3.org/2000/svg","path");
   const p=positions[m1Connecting];
   if(p){
     t.setAttribute("d",`M ${p.x+80} ${p.y} L ${m1TempPoint.x} ${m1TempPoint.y}`);
     t.setAttribute("class","builder-temp");
     edgeLayer.appendChild(t);
   }
 }

 const nodeLayer=document.createElementNS("http://www.w3.org/2000/svg","g");
 svg.appendChild(nodeLayer);

 m1DrawSpecial(nodeLayer,"START",positions.START,true);
 activities.forEach(a=>m1DrawActivity(nodeLayer,a));
 m1DrawSpecial(nodeLayer,"END",positions.END,false);
}

function m1DrawEdge(layer,e){
 const a=positions[e.from],b=positions[e.to];
 if(!a||!b)return;

 const sx=a.x+80,tx=b.x-80,m=(sx+tx)/2;
 const d=Math.abs(a.y-b.y)<2
   ?`M ${sx} ${a.y} L ${tx} ${b.y}`
   :`M ${sx} ${a.y} L ${m} ${a.y} L ${m} ${b.y} L ${tx} ${b.y}`;

 let critical=false;
 if(current>=0&&simulations[current]){
   const n=simulations[current].nodes;
   if(e.from==="START"&&e.to!=="END")critical=!!n[e.to]?.critical;
   else if(e.to==="END"&&e.from!=="START")critical=!!n[e.from]?.critical;
   else if(e.from!=="START"&&e.to!=="END")
     critical=!!n[e.from]?.critical&&!!n[e.to]?.critical;
 }

 const path=document.createElementNS("http://www.w3.org/2000/svg","path");
 path.setAttribute("d",d);
 path.setAttribute("class","builder-edge"+(critical?" critical":"")+
   (m1SelectedEdge&&m1SelectedEdge.from===e.from&&m1SelectedEdge.to===e.to?" selected":""));
 path.setAttribute("marker-end","url(#m1Arrow)");
 path.addEventListener("click",ev=>{
   ev.stopPropagation();
   m1SelectedEdge={...e};
   m1RenderVisualNetwork();
 });
 layer.appendChild(path);
}

function m1DrawSpecial(layer,id,p,isStart){
 const g=document.createElementNS("http://www.w3.org/2000/svg","g");
 g.setAttribute("transform",`translate(${p.x},${p.y})`);

 const r=document.createElementNS("http://www.w3.org/2000/svg","rect");
 r.setAttribute("x",-80);r.setAttribute("y",-42);r.setAttribute("width",160);r.setAttribute("height",84);
 r.setAttribute("rx",14);r.setAttribute("class",isStart?"builder-special-start":"builder-special-end");
 g.appendChild(r);
 addText(g,0,8,id,"builder-title");

 if(isStart)m1Handle(g,id,"output",80,0,"builder-handle");
 else m1Handle(g,id,"input",-80,0,"builder-input");

 m1AttachDrag(g,id,true);
 layer.appendChild(g);
}

function m1DrawActivity(layer,a){
 const p=positions[a.id];
 if(!p)return;

 const g=document.createElementNS("http://www.w3.org/2000/svg","g");
 g.setAttribute("transform",`translate(${p.x},${p.y})`);
 g.classList.add("builder-activity-group");
 g.dataset.id=a.id;

 const node=current>=0&&simulations[current]?simulations[current].nodes[a.id]:null;

 const r=document.createElementNS("http://www.w3.org/2000/svg","rect");
 r.setAttribute("x",-80);r.setAttribute("y",-60);r.setAttribute("width",160);r.setAttribute("height",120);
 r.setAttribute("rx",14);r.setAttribute("class","builder-card"+(node?.critical?" critical":""));
 g.appendChild(r);

 addText(g,0,-22,a.id,"builder-title");
 addText(g,0,2,`${a.a} – ${a.m} – ${a.b}`,"builder-info");

 if(node){
   addText(g,0,25,`Duration = ${node.duration}`,"builder-duration");
   addText(g,0,42,node.critical?"CRITICAL":"","builder-critical-label");
 }else{
   addText(g,0,25,"","builder-info");
 }

 const edit=document.createElementNS("http://www.w3.org/2000/svg","text");
 edit.setAttribute("x",48);edit.setAttribute("y",-34);
 edit.setAttribute("class","builder-edit-btn builder-card-action");
 edit.setAttribute("font-size","13");edit.textContent="✎";
 edit.addEventListener("pointerdown",e=>e.stopPropagation());
 edit.addEventListener("click",e=>{e.stopPropagation();m1EditActivity(a.id)});
 g.appendChild(edit);

 const del=document.createElementNS("http://www.w3.org/2000/svg","text");
 del.setAttribute("x",66);del.setAttribute("y",-34);
 del.setAttribute("class","builder-delete-btn builder-card-action");
 del.setAttribute("font-size","14");del.textContent="×";
 del.addEventListener("pointerdown",e=>e.stopPropagation());
 del.addEventListener("click",e=>{e.stopPropagation();m1DeleteActivity(a.id)});
 g.appendChild(del);

 m1Handle(g,a.id,"input",-80,0,"builder-input");
 m1Handle(g,a.id,"output",80,0,"builder-handle");
 m1AttachDrag(g,a.id,false);
 layer.appendChild(g);
}

function m1Handle(g,id,type,x,y,cls){
 const h=document.createElementNS("http://www.w3.org/2000/svg","circle");
 h.setAttribute("cx",x);h.setAttribute("cy",y);h.setAttribute("r",8);
 h.setAttribute("class",cls);h.dataset.node=id;h.dataset.type=type;
 if(type==="output")h.addEventListener("pointerdown",e=>m1StartConnection(id,e));
 g.appendChild(h);
}

function m1AttachDrag(g,id,special){
 g.addEventListener("pointerdown",e=>{
   if(e.target.classList.contains("builder-handle")||e.target.classList.contains("builder-input")||
      e.target.classList.contains("builder-card-action"))return;
   e.preventDefault();
   const svg=document.getElementById("diagram");
   const st=svgPoint(svg,e.clientX,e.clientY),p=positions[id];
   if(!p)return;
   const ox=st.x-p.x,oy=st.y-p.y;
   function move(ev){
     const q=svgPoint(svg,ev.clientX,ev.clientY);
     const hw=special?80:80,hh=special?42:60;
     const x=Math.max(hw+10,Math.min(1490-hw,q.x-ox));
     const y=Math.max(hh+10,Math.min(690-hh,q.y-oy));
     positions[id]={x,y};
     g.setAttribute("transform",`translate(${x},${y})`);
     m1RedrawEdges();
   }
   function up(){
     document.removeEventListener("pointermove",move);
     document.removeEventListener("pointerup",up);
   }
   document.addEventListener("pointermove",move);
   document.addEventListener("pointerup",up,{once:true});
 });
}

function m1RedrawEdges(){
 const layer=document.getElementById("m1EdgeLayer");
 if(!layer)return;
 layer.innerHTML="";
 m1Edges.forEach(e=>m1DrawEdge(layer,e));
 if(m1Connecting&&m1TempPoint){
   const p=positions[m1Connecting];
   if(p){
     const t=document.createElementNS("http://www.w3.org/2000/svg","path");
     t.setAttribute("d",`M ${p.x+80} ${p.y} L ${m1TempPoint.x} ${m1TempPoint.y}`);
     t.setAttribute("class","builder-temp");
     layer.appendChild(t);
   }
 }
}

function m1StartConnection(from,ev){
 ev.preventDefault();ev.stopPropagation();
 m1Connecting=from;
 m1TempPoint=svgPoint(document.getElementById("diagram"),ev.clientX,ev.clientY);
 m1RenderVisualNetwork();

 const move=e=>{
   m1TempPoint=svgPoint(document.getElementById("diagram"),e.clientX,e.clientY);
   m1RedrawEdges();
 };
 const up=e=>{
   document.removeEventListener("pointermove",move);
   document.removeEventListener("pointerup",up);
   m1FinishConnection(e);
 };
 document.addEventListener("pointermove",move);
 document.addEventListener("pointerup",up,{once:true});
}

function m1FinishConnection(ev){
 const target=ev.target?.closest?.(".builder-input");
 if(target){
   const to=target.dataset.node;
   const from=m1Connecting;

   if(from&&to&&from!==to&&!m1HasEdge(from,to)){
     // A START connection means the activity has no predecessors.
     if(from==="START"&&to!=="END"){
       const a=activities.find(x=>x.id===to);
       if(a)a.predecessors=[];
       m1Edges=m1Edges.filter(e=>e.to!==to);
       m1Edges.push({from:"START",to});
     }
     // An END connection means this activity is terminal.
     else if(to==="END"&&from!=="START"){
       m1Edges=m1Edges.filter(e=>!(e.from===from&&e.to==="END"));
       m1Edges.push({from,to:"END"});
     }
     // Normal activity → activity connection becomes a predecessor.
     else if(from!=="END"&&to!=="START"){
       const a=activities.find(x=>x.id===to);
       if(a&&!a.predecessors.includes(from))a.predecessors.push(from);
       m1Edges.push({from,to});
       m1Edges=m1Edges.filter(e=>!(e.from==="START"&&e.to===to));
     }

     m1Edges=dedupeM1Edges(m1Edges);
     m1SyncTableFromActivities();
     m1InvalidateAfterNetworkEdit();
   }
 }
 m1Connecting=null;m1TempPoint=null;
 m1RenderVisualNetwork();
}

function m1HasEdge(from,to){return m1Edges.some(e=>e.from===from&&e.to===to)}

function m1DeleteSelectedEdge(){
 if(!m1SelectedEdge)return;
 const {from,to}=m1SelectedEdge;

 if(from==="START"&&to!=="END"){
   // A start edge means no predecessors. Removing it leaves the activity
   // disconnected until the user reconnects it.
   const a=activities.find(x=>x.id===to);
   if(a&&a.predecessors.length===0){
     // keep data valid for display, but remove visual edge; running will
     // correctly reject the disconnected network through validation.
   }
 }else if(to==="END"&&from!=="START"){
   // No END edge is represented in the table; remove only the visual terminal edge.
 }else{
   const a=activities.find(x=>x.id===to);
   if(a)a.predecessors=a.predecessors.filter(p=>p!==from);
 }

 m1Edges=m1Edges.filter(e=>!(e.from===from&&e.to===to));
 m1SelectedEdge=null;
 m1SyncTableFromActivities();
 m1InvalidateAfterNetworkEdit(false);
 m1RenderVisualNetwork();
}

function m1DeleteActivity(id){
 if(!confirm(`Delete activity ${id} and all arrows connected to it?`))return;

 const rows=[...document.querySelectorAll("#inputBody tr")];
 const row=rows.find(r=>r.querySelector(".act")?.value.trim()===id);
 if(row)row.remove();

 [...document.querySelectorAll("#inputBody tr")].forEach(r=>{
   const pred=r.querySelector(".pred");
   if(!pred)return;
   pred.value=pred.value.split(",").map(x=>x.trim()).filter(x=>x&&x!==id).join(",");
 });

 activities=read();
 m1Edges=m1Edges.filter(e=>e.from!==id&&e.to!==id);
 m1SelectedEdge=null;
 m1SyncTableFromActivities();
 m1InvalidateAfterNetworkEdit(false);
 if(activities.length)m1EnsureEditorState(true);
 m1RenderVisualNetwork();
}

function m1EditActivity(id){
 const a=activities.find(x=>x.id===id);if(!a)return;
 const modal=document.getElementById("activityModal");
 if(!modal)return;

 builderModalMode="edit";
 builderEditingId=id;
 document.querySelector("#activityModal h3").firstChild.textContent="Edit Activity ";
 document.getElementById("nextActivityName").textContent=id;
 document.querySelector("#activityModal p").textContent="Change the duration values and press Enter after the last value, or click Update Activity.";
 document.getElementById("ba").value=a.a;
 document.getElementById("bm").value=a.m;
 document.getElementById("bb").value=a.b;
 document.querySelector("#activityModal .builder-modal-actions .primary").textContent="Update Activity";
 document.getElementById("modalError").style.display="none";
 modal.style.display="flex";
 setTimeout(()=>{document.getElementById("ba").focus();document.getElementById("ba").select()},50);
}

function m1SyncTableFromActivities(){
 const map=new Map(activities.map(a=>[a.id,a]));
 document.querySelectorAll("#inputBody tr").forEach(r=>{
   const id=r.querySelector(".act")?.value.trim(),a=map.get(id);
   if(!a)return;
   r.querySelector(".pred").value=a.predecessors.join(",");
   r.querySelector(".a").value=a.a;
   r.querySelector(".m").value=a.m;
   r.querySelector(".b").value=a.b;
 });
 method1State.activities=activities.map(a=>({...a,predecessors:[...a.predecessors]}));
}

function m1InvalidateAfterNetworkEdit(){
 simulations=[];current=-1;
 method1State.simulations=[];method1State.current=-1;method1State.positions={...positions};
 document.getElementById("resultsSection").style.display="none";
 document.getElementById("chartSection").style.display="none";
 document.getElementById("networkSection").style.display=activities.length?"block":"none";
 clearDisplay();nav();
}

document.addEventListener("keydown",e=>{
 const modal=document.getElementById("activityModal");
 const open=modal&&getComputedStyle(modal).display!=="none";
 if(open)return;
 if(activeMethod===1&&(e.key==="Delete"||e.key==="Backspace")&&m1SelectedEdge){
   e.preventDefault();m1DeleteSelectedEdge();
 }
});

