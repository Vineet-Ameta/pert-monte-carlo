/* network.js — distribution graph, draggable network diagram, load/clear (Stage 2 split, verbatim) */

/* =========================
   GRAPH
========================= */
function graph(){
 const c=document.getElementById("chart");
 if(!activities.length){c.innerHTML=`<div class="empty"><strong>No project data</strong>Add activities and run simulations.</div>`;return}
 const r=refs();document.getElementById("refA").textContent=r.a;document.getElementById("refM").textContent=r.m;document.getElementById("refB").textContent=r.b;
 const ds=simulations.map(x=>x.EOP);document.getElementById("chartCount").textContent=ds.length;
 if(!ds.length){c.innerHTML=`<div class="empty"><strong>No simulations yet</strong>Click <b>RUN ONE SIMULATION</b> to generate results.</div>`;return}
 let min=Math.floor(Math.min(r.a,r.m,r.b,...ds)),max=Math.ceil(Math.max(r.a,r.m,r.b,...ds));if(min===max){min--;max++}
 const bins=Array.from({length:8},(_,i)=>{const w=(max-min)/8;return{start:min+i*w,end:i===7?max:min+(i+1)*w,count:0}});
 ds.forEach(v=>{let i=Math.floor((v-min)/(max-min)*8);i=Math.max(0,Math.min(7,i));bins[i].count++});
 const mx=Math.max(1,...bins.map(x=>x.count));c.innerHTML="";
 bins.forEach(b=>{const w=document.createElement("div");w.className="barwrap";const h=document.createElement("div");
  h.className="bar "+(b.end<=r.m?"green":b.start<=r.m&&b.end>=r.m?"blue":"red");h.style.height=`${b.count/mx*82}%`;
  h.innerHTML=`<div class="count">${b.count}</div><div class="range">${fmt(b.start)} – ${fmt(b.end)}</div>`;w.appendChild(h);c.appendChild(w);
 });
}

/* =========================
   DRAGGABLE DIAGRAM
========================= */
function autoLayout(s){
 const order=topo(activities),level={};
 order.forEach(id=>{const n=s.nodes[id];level[id]=n.predecessors.length?Math.max(...n.predecessors.map(p=>level[p]))+1:1});
 const groups={};activities.forEach(a=>(groups[level[a.id]]??=[]).push(a.id));
 const maxLevel=Math.max(...Object.values(level)),rows=Math.max(...Object.values(groups).map(x=>x.length),1);
 const xStep=Math.max(XG,320);
 const height=Math.max(1200,rows*(NH+YG)+300),width=Math.max(3200,SIDE*2+(maxLevel+1)*xStep),p={};
 p.START={x:120,y:height/2};
 for(let l=1;l<=maxLevel;l++){const ids=groups[l]||[],total=ids.length*NH+Math.max(0,ids.length-1)*YG,first=(height-total)/2;
  ids.forEach((id,i)=>p[id]={x:SIDE+l*xStep,y:first+i*(NH+YG)+NH/2});
 }
 p.END={x:Math.max(2600,SIDE+(maxLevel+1)*xStep),y:height/2};
 Object.keys(p).forEach(id=>{if(!positions[id])positions[id]={...p[id]};else p[id]={...positions[id]}});
 return{p,width,height};
}
function renderDiagram(s){
  m1RenderVisualNetwork();
}
function right(id,p){return p.x+80}
function left(id,p){return p.x-80}
function addText(g,x,y,t,cls){const e=document.createElementNS("http://www.w3.org/2000/svg","text");e.setAttribute("x",x);e.setAttribute("y",y);e.setAttribute("text-anchor","middle");e.setAttribute("class",cls);e.textContent=t;g.appendChild(e)}
function activityNode(layer,p,a,n){
 const g=document.createElementNS("http://www.w3.org/2000/svg","g");g.classList.add("activity-group");g.dataset.id=a.id;g.setAttribute("transform",`translate(${p.x},${p.y})`);
 const r=document.createElementNS("http://www.w3.org/2000/svg","rect");r.setAttribute("x",-85);r.setAttribute("y",-50);r.setAttribute("width",170);r.setAttribute("height",100);r.setAttribute("rx",12);r.setAttribute("class",n.critical?"critical-node":"activity-node");g.appendChild(r);
 addText(g,0,-27,a.id,"node-title");addText(g,0,-5,`${a.a} – ${a.m} – ${a.b}`,"node-info");addText(g,0,17,`Duration = ${n.duration}`,"node-info");if(n.critical)addText(g,0,38,"CRITICAL","node-critical");
 drag(g,a.id);layer.appendChild(g);
}
function special(layer,p,label,cls){
 const g=document.createElementNS("http://www.w3.org/2000/svg","g");g.classList.add("special-group");g.dataset.id=label;g.setAttribute("transform",`translate(${p.x},${p.y})`);
 const r=document.createElementNS("http://www.w3.org/2000/svg","rect");r.setAttribute("x",-50);r.setAttribute("y",-35);r.setAttribute("width",100);r.setAttribute("height",70);r.setAttribute("rx",12);r.setAttribute("class",cls);g.appendChild(r);addText(g,0,7,label,"node-title");drag(g,label);layer.appendChild(g);
}
function drag(g,id){
 g.addEventListener("pointerdown",e=>{
  e.preventDefault();const svg=document.getElementById("diagram"),start=point(svg,e.clientX,e.clientY),p=positions[id],ox=start.x-p.x,oy=start.y-p.y;
  function move(ev){
   const q=point(svg,ev.clientX,ev.clientY),special=id==="START"||id==="END",hw=special?50:NW/2,hh=special?35:NH/2,w=+svg.getAttribute("width"),h=+svg.getAttribute("height");
   const x=Math.max(hw+10,Math.min(w-hw-10,q.x-ox)),y=Math.max(hh+10,Math.min(h-hh-10,q.y-oy));
   positions[id]={x,y};g.setAttribute("transform",`translate(${x},${y})`);redrawEdges();
  }
  function up(){document.removeEventListener("pointermove",move);document.removeEventListener("pointerup",up)}
  document.addEventListener("pointermove",move);document.addEventListener("pointerup",up,{once:true});
 });
}
function point(svg,x,y){const p=svg.createSVGPoint();p.x=x;p.y=y;return p.matrixTransform(svg.getScreenCTM().inverse())}
function redrawEdges(){
 if(activeMethod===1){m1RedrawEdges();return}
 if(current<0)return;const layer=document.getElementById("edges");if(!layer)return;layer.innerHTML="";drawEdges(layer,positions,simulations[current]);
}
function resetLayout(){
 if(current<0)return;const L=autoLayout(simulations[current]);positions={};Object.keys(L.p).forEach(id=>positions[id]={...L.p[id]});renderDiagram(simulations[current]);
}

/* =========================
   LOAD / CLEAR
========================= */
function loadExample(){
 document.getElementById("inputBody").innerHTML="";
 addRow("A","",1,2,3);addRow("B","",3,4,5);addRow("C","A",2,3,4);addRow("D","A,B",4,5,7);addRow("E","C",2,3,4);addRow("F","C",2,3,5);addRow("G","D,E",3,4,6);addRow("H","F,G",4,6,7);
 activities=read();simulations=[];current=-1;positions={};m1EditorActivitiesSignature="";m1Edges=[];m1SelectedEdge=null;method1State.activities=activities;method1State.simulations=[];method1State.current=-1;method1State.positions={};clearDisplay();graph();nav();
}
function clearAll(){
 document.getElementById("inputBody").innerHTML="";document.getElementById("resultBody").innerHTML="";document.getElementById("diagram").innerHTML="";
 activities=[];simulations=[];current=-1;positions={};method1State.activities=[];method1State.simulations=[];method1State.current=-1;method1State.positions={};clearDisplay();
 document.getElementById("networkSection").style.display="none";
 document.getElementById("resultsSection").style.display="none";
 document.getElementById("chartSection").style.display="none";
 document.getElementById("chart").innerHTML=`<div class="empty"><strong>No simulations yet</strong>Add activities and run a simulation.</div>`;nav();
}
function clearDisplay(){
 ["simDisplay","currentDuration","average","maximum","minimum","probability","criticalPath","refA","refM","refB"].forEach(id=>document.getElementById(id).textContent="—");
 document.getElementById("completed").textContent="0";document.getElementById("chartCount").textContent="0";
 document.getElementById("requiredDisplay").textContent=document.getElementById("requiredDuration").value||"0";
}
function showErr(x){const e=document.getElementById("error");e.textContent=x;e.style.display="block"}function hideErr(){document.getElementById("error").style.display="none"}
function esc(x){return String(x).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#039;")}
function fmt(x){return Number.isInteger(x)?String(x):x.toFixed(1)}

document.addEventListener("keydown",e=>{
  const modal=document.getElementById("activityModal");
  const open=modal&&getComputedStyle(modal).display!=="none";
  if(open&&e.key==="Enter"){
    const id=e.target.id;
    if(id==="ba"){e.preventDefault();document.getElementById("bm").focus();document.getElementById("bm").select();return}
    if(id==="bm"){e.preventDefault();document.getElementById("bb").focus();document.getElementById("bb").select();return}
    if(id==="bb"){e.preventDefault();confirmBuilderActivity();return}
  }
  if((e.key==="Delete"||e.key==="Backspace")&&builderSelectedEdge&&!open){
    e.preventDefault();deleteSelectedEdge();
  }
});

/* =========================================================
   DIAGRAM ZOOM CONTROLLER (User Improvement 2)
   Provides Zoom In, Zoom Out, 100% Reset, Fit to View,
   and Ctrl + Wheel smooth zooming on the SVG canvas.
   ========================================================= */
(function() {
  function makeZoom(svgId, badgeId, defaultW, defaultH) {
    let scale = 1.0;
    const minScale = 0.2;
    const maxScale = 3.0;

    function apply() {
      const svg = document.getElementById(svgId);
      if (!svg) return;
      const badge = document.getElementById(badgeId);
      if (badge) badge.textContent = `${Math.round(scale * 100)}%`;

      const w = Math.round(defaultW / scale);
      const h = Math.round(defaultH / scale);
      svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    }

    function zoomIn() {
      scale = Math.min(maxScale, Math.round((scale + 0.15) * 100) / 100);
      apply();
    }

    function zoomOut() {
      scale = Math.max(minScale, Math.round((scale - 0.15) * 100) / 100);
      apply();
    }

    function resetZoom() {
      scale = 1.0;
      apply();
    }

    function fitToView() {
      const svg = document.getElementById(svgId);
      if (!svg || !svg.parentElement) return;
      const containerW = svg.parentElement.clientWidth || 1000;
      const target = Math.max(minScale, Math.min(1.5, containerW / defaultW));
      scale = Math.round(target * 100) / 100;
      apply();
    }

    function initEvents() {
      const svg = document.getElementById(svgId);
      if (!svg || !svg.parentElement) return;
      apply();

      svg.parentElement.addEventListener("wheel", (e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          if (e.deltaY < 0) zoomIn();
          else zoomOut();
        }
      }, { passive: false });
    }

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initEvents);
    } else {
      setTimeout(initEvents, 50);
    }

    return { zoomIn, zoomOut, resetZoom, fitToView, apply, getScale: () => scale };
  }

  window.pertZoom = makeZoom("diagram", "diagramZoomBadge", 3200, 1300);
  window.pertBuilderZoom = makeZoom("builderSvg", "builderZoomBadge", 3200, 1300);
})();


