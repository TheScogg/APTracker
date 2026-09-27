import {confirmAction} from './ui.mjs';
import {clone,uid,snap,distance,nodeFor,blankPlan,normalizePlan,addAisle,splitAtNodes,snapPoint,routePath,validatePlan,overlaps,segmentHitsRow,removeItems,timeline,simulationPoint,getPressPorts,findNearestAislePoint,connectPressToAisle} from './model.mjs';
import {PlanStore,loadContext,pageLink} from './store.mjs';
import {FloorMap,esc} from './map.mjs';
const $=id=>document.getElementById(id);
let context,store,plan,map,routeId,selected=[],panel='routes',tool='select',rotation=false,anchor=null,hover=null,gestureBefore=null,clipboard=null;
let past=[],future=[],stopId=null,simulation={playing:false,elapsed:0,last:0,frame:0},saveFailed=false;
const toast=message=>{$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,4500);};
const route=()=>plan.routes.find(r=>r.id===routeId) || plan.routes[0];
const selectedObject=()=>plan.nodes.find(n=>n.id===selected[0]) || plan.pressRows.find(n=>n.id===selected[0]) || plan.segments.find(n=>n.id===selected[0]);
const field=(label,name,value,type='text',extra='')=>`<label>${label}<input data-field="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
function saveLocal(){try{store.changed(plan);saveFailed=false;}catch(e){saveFailed=true;toast('Could not save this device draft. Export a backup before leaving.');$('save-status').textContent=e.message;}}
function commit(before,label){past.push({plan:before,label});if(past.length>60)past.shift();future=[];resetSimulation();saveLocal();render();}
function change(label,fn){const before=clone(plan);try{fn();commit(before,label);}catch(e){plan=before;toast(e.message);render();}}
function resetSimulation(){simulation.playing=false;simulation.elapsed=0;cancelAnimationFrame(simulation.frame);$('sim-play').textContent='▶ Simulate';$('sim-seek').value=0;$('sim-position').textContent='Ready';map?.simulation(null);}
function selectPanel(value){panel=value;document.querySelectorAll('[data-panel]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.panel===panel)));renderPanel();}
function setTool(value){tool=value;anchor=null;stopId=null;map?.preview('');document.querySelectorAll('[data-tool]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tool===tool)));const hints={select:'Drag objects to move. Shift-click to select more; Shift-drag to box-select.',aisle:'Click a start, then an end. Junctions connect automatically. Esc finishes the aisle.',route:'Click service stops in visiting order. Select a press to add a front or rear service stop.',delete:'Click an object or aisle to remove it. Undo is always available.'};$('tool-hint').textContent=hints[tool] || `Click to place ${tool==='row'?'a press row':tool}. R rotates presses. Esc returns to Select.`;if(tool==='route')selectPanel('routes');}
function renderMap(){map.render(plan,{route:route(),selected,overlay:$('overlay').value,problems:$('overlay').value==='validation'?validatePlan(plan):[]});}
function render(){
  routeId=route()?.id;renderMap();renderPanel();$('map-name').textContent=plan.name;$('scale-label').textContent=`${plan.gridScale} units / meter`;
  $('undo').disabled=!past.length;$('redo').disabled=!future.length;$('selection-status').textContent=selected.length?`${selected.length} selected`:'No selection';
  const p=routePath(plan,route());$('route-metrics').innerHTML=`<span><strong>${Math.round(p.meters)} m</strong>travel distance</span><span><strong>${(p.totalSeconds/60).toFixed(1)} min</strong>estimated cycle</span>`;
}
function renderPanel(){
  const host=$('panel-content'),r=route();
  if(panel==='routes') {
    const stop=r?.stops.find(s=>s.id===stopId),n=stop&&nodeFor(plan,stop.nodeId);
    host.innerHTML=`<div class="section-heading"><span>ROUTE LIBRARY</span><span>${plan.routes.length} ROUTES</span></div><div class="route-controls"><select id="route-choice" aria-label="Active route">${plan.routes.map(r=>`<option value="${esc(r.id)}" ${r.id===routeId?'selected':''}>${esc(r.name)}</option>`).join('')}</select><button id="add-route" aria-label="Create route">+</button></div>${r?`<div class="inline-fields">${field('Route name','route.name',r.name)}${field('Line color','route.color',r.color,'color')}</div><label class="checkbox"><input id="route-loop" type="checkbox" ${r.loop?'checked':''}>Return from last stop to first</label><div class="route-summary"><i class="route-dot" style="background:${esc(r.color)}"></i>${r.stops.length} stops · ${r.loop?'Loop':'Point to point'}</div><button id="build-route">+ Click stops on the map</button>${stop?`<section class="stop-edit"><div class="section-heading"><span>STOP ${r.stops.indexOf(stop)+1}</span><button id="close-stop">Close</button></div><h3>${esc(n?.name||'Missing location')}</h3><label>Operation<input data-field="stop.operation" value="${esc(stop.operation)}"></label><label>Driver instructions<textarea data-field="stop.instructions">${esc(stop.instructions||'')}</textarea></label>${field('Expected dwell (seconds)','stop.dwellTimeSeconds',stop.dwellTimeSeconds,'number','min="0" max="7200"')}<button id="remove-stop" class="danger">Remove from route</button></section>`:''}<div class="section-heading"><span>STOP SEQUENCE</span><span>DRAG TO REORDER</span></div><ol class="stop-list">${r.stops.map((s,i)=>`<li class="stop-item" draggable="true" data-stop="${esc(s.id)}"><button data-edit-stop="${esc(s.id)}"><span class="stop-badge">${i+1}</span><span class="stop-name">${esc(nodeFor(plan,s.nodeId)?.name||'Missing location')}<small>${esc(s.operation.replaceAll('_',' '))} · ${s.dwellTimeSeconds}s</small></span></button><span class="reorder-buttons"><button data-move="${i}:-1" aria-label="Move stop ${i+1} earlier" ${i===0?'disabled':''}>↑</button><button data-move="${i}:1" aria-label="Move stop ${i+1} later" ${i===r.stops.length-1?'disabled':''}>↓</button><button class="remove-stop" data-remove-stop="${i}" type="button" aria-label="Remove stop ${i+1}" title="Remove stop ${i+1}"><svg aria-hidden="true" viewBox="0 0 24 24" focusable="false"><path d="M9 3h6l1 2h4v2H4V5h4l1-2Zm-3 6h12l-.8 11.2a2 2 0 0 1-2 1.8H8.8a2 2 0 0 1-2-1.8L6 9Zm3 2v8h2v-8H9Zm4 0v8h2v-8h-2Z"/></svg></button></span></li>`).join('')}</ol>${!r.stops.length?'<p class="empty-hint">Build a transit line for your factory. Click two or more connected service locations in visiting order.</p>':''}<button id="delete-route" class="danger">Delete this route</button>`:''}`;
    $('route-choice')?.addEventListener('change',e=>{routeId=e.target.value;stopId=null;resetSimulation();render();});
    $('add-route').onclick=()=>change('Create route',()=>{const r={id:uid('route'),name:`Route ${plan.routes.length+1}`,color:['#f97352','#83c7bd','#d8bf73','#ab9ce0'][plan.routes.length%4],loop:false,stops:[]};plan.routes.push(r);routeId=r.id;stopId=null;});
    $('route-loop')?.addEventListener('change',e=>change('Change loop',()=>r.loop=e.target.checked));
    $('build-route')?.addEventListener('click',()=>setTool('route'));
    $('delete-route')?.addEventListener('click',async()=>{if(await confirmAction(`Delete “${r.name}” from this draft? Published routes stay available.`))change('Delete route',()=>{plan.routes=plan.routes.filter(x=>x.id!==r.id);routeId=plan.routes[0]?.id;stopId=null;});});
    host.querySelectorAll('[data-edit-stop]').forEach(b=>b.onclick=()=>{stopId=b.dataset.editStop;const n=nodeFor(plan,r.stops.find(s=>s.id===stopId).nodeId);selected=n?[n.id]:[];if(n)map.focus([n]);renderPanel();renderMap();});
    host.querySelectorAll('[data-move]').forEach(b=>b.onclick=()=>{const [i,d]=b.dataset.move.split(':').map(Number);reorder(i,i+d);});
    host.querySelectorAll('[data-remove-stop]').forEach(b=>b.onclick=()=>{const index=Number(b.dataset.removeStop);if(!Number.isInteger(index)||index<0||index>=r.stops.length)return;change('Remove stop',()=>{if(r.stops[index].id===stopId)stopId=null;r.stops.splice(index,1);sequence(r);});});
    let dragged=null;host.querySelectorAll('[data-stop]').forEach(li=>{li.ondragstart=e=>{dragged=r.stops.findIndex(s=>s.id===li.dataset.stop);e.dataTransfer.setData('text/plain',li.dataset.stop);};li.ondragover=e=>e.preventDefault();li.ondrop=e=>{e.preventDefault();if(dragged!==null)reorder(dragged,r.stops.findIndex(s=>s.id===li.dataset.stop));};});
    $('close-stop')?.addEventListener('click',()=>{stopId=null;renderPanel();});
    $('remove-stop')?.addEventListener('click',()=>change('Remove stop',()=>{r.stops=r.stops.filter(s=>s.id!==stopId);stopId=null;sequence(r);}));
  } else if(panel==='object') {
    const o=selectedObject(),isRow=o?.bays,isSegment=o?.sourceNodeId;
    host.innerHTML=`<div class="section-heading"><span>OBJECT INSPECTOR</span><span>${selected.length} SELECTED</span></div>${o?`<h2>${esc(o.name||'Aisle')}</h2>${field('Name','object.name',o.name||'')} ${isSegment?`<label>Travel direction<select data-field="object.direction">${[['two_way','Two-way'],['one_way_forward','Start → end'],['one_way_reverse','End → start']].map(([v,l])=>`<option value="${v}" ${o.direction===v?'selected':''}>${l}</option>`).join('')}</select></label><div class="inline-fields">${field('Width (meters)','object.widthMeters',o.widthMeters,'number','min=".5" max="20" step=".5"')}${field('Speed (km/h)','object.speedLimitKmH',o.speedLimitKmH,'number','min="1" max="30"')}</div><label class="checkbox"><input id="aisle-closed" type="checkbox" ${o.closed?'checked':''}>Aisle closed to travel</label>`:`<div class="inline-fields">${field('X','object.x',o.x,'number','min="0"')}${field('Y','object.y',o.y,'number','min="0"')}</div>`}${isRow?`<div class="inline-fields">${field('Width','object.width',o.width,'number','min="30" max="2000"')}${field('Height','object.height',o.height,'number','min="30" max="2000"')}</div>${field('Row label','object.rowCode',o.rowCode||'')}<div class="panel-actions"><button id="rotate-object">Rotate 90°</button><button id="add-bay">+ Press bay</button></div><div class="section-heading"><span>INDIVIDUAL PRESSES</span></div>${o.bays.map(b=>`<label>Press code<input data-bay="${esc(b.id)}" value="${esc(b.pressCode)}"></label>`).join('')}<p class="field-note">Add a service location beside the selected row, then connect it to a travel aisle.</p><div class="panel-actions"><button data-port="front">+ Front stop</button><button data-port="rear">+ Rear stop</button></div>`:!isSegment?`<button id="append-stop">+ Add to active route</button>`:''}<div class="panel-actions"><button id="duplicate-object">Duplicate</button><button id="delete-object" class="danger">Remove</button></div>`:'<div class="empty-hint">Select a press, service location, or aisle on the map to edit it here.<br><br>Shift-click selects multiple objects. Drag the corner of a selected press row to resize it.</div>'}`;
    $('aisle-closed')?.addEventListener('change',e=>change('Close aisle',()=>o.closed=e.target.checked));
    $('rotate-object')?.addEventListener('click',rotateSelection);
    $('add-bay')?.addEventListener('click',()=>change('Add press bay',()=>o.bays.push({id:uid('bay'),pressCode:`P-${o.bays.length+1}`,name:'Press'})));
    host.querySelectorAll('[data-bay]').forEach(el=>el.onchange=()=>{if(el.value.trim())change('Rename press',()=>o.bays.find(b=>b.id===el.dataset.bay).pressCode=el.value.trim());});
    host.querySelectorAll('[data-port]').forEach(b=>b.onclick=()=>{const horizontal=o.width>o.height,rear=b.dataset.port==='rear';change('Add service stop',()=>{const n={id:uid('stop'),name:`${o.rowCode||o.name} · ${b.dataset.port}`,type:'press_stop',x:horizontal?o.x+o.width/2:rear?o.x+o.width+30:o.x-30,y:horizontal?(rear?o.y+o.height+30:o.y-30):o.y+o.height/2};if(n.x<0||n.y<0||n.x>plan.gridWidth||n.y>plan.gridHeight)throw new Error('Move the press farther from the floor edge first.');plan.nodes.push(n);splitAtNodes(plan);selected=[n.id];});});
    $('append-stop')?.addEventListener('click',()=>appendStop(o.id));
    $('duplicate-object')?.addEventListener('click',()=>{copySelection();pasteSelection();});
    $('delete-object')?.addEventListener('click',deleteSelection);
  } else {
    host.innerHTML=`<div class="section-heading"><span>FLOOR SETTINGS</span><span>SHARED BY ALL ROUTES</span></div>${field('Map name','map.name',plan.name)}<div class="inline-fields">${field('Floor width (units)','map.gridWidth',plan.gridWidth,'number','min="200" max="20000"')}${field('Floor height (units)','map.gridHeight',plan.gridHeight,'number','min="200" max="20000"')}</div>${field('Drawing units per meter','map.gridScale',plan.gridScale,'number','min="1" max="1000"')}<p class="field-note">Cycle estimates use this scale, aisle speed limits, and stop dwell times. They exclude congestion and vehicle turning clearance.</p><div class="section-heading"><span>PLAN FILES</span></div><button id="export-plan">Export plan JSON</button><button id="import-plan">Import plan JSON</button><p class="field-note">Original route-editor JSON exports are supported. Imports replace the draft after validation and can be undone.</p><button id="save-now">Save draft now</button>${!context.demo?'<button id="reload-server">Reload server draft</button>':''}<button id="new-map" class="danger">Start an empty map</button><a class="button" href="${pageLink('tugger-routes.html',context,{preview:'1'})}" target="_blank" rel="noopener">Preview draft as driver ↗</a>`;
    $('export-plan').onclick=exportPlan;$('import-plan').onclick=()=>$('import-file').click();$('save-now').onclick=()=>store.save().then(()=>toast('Draft saved.')).catch(e=>toast(e.message));
    $('reload-server')?.addEventListener('click',async()=>{if(await confirmAction('Reload the server draft? Export your unsynced changes first.'))try{plan=await store.discardLocal();past=[];future=[];selected=[];routeId=plan.routes[0]?.id;render();map.fit();}catch(e){toast(e.message);}});
    $('new-map').onclick=async()=>{if(await confirmAction('Replace the draft with an empty map? You can undo this.'))change('Empty map',()=>{plan=blankPlan(context.plantName);routeId=plan.routes[0].id;selected=[];map.fit(plan);});};
  }
  host.querySelectorAll('[data-field]').forEach(el=>el.addEventListener('change',()=>{
    if(!el.checkValidity()){el.reportValidity();return;}
    const [kind,key]=el.dataset.field.split('.'),target=kind==='route'?route():kind==='stop'?route().stops.find(s=>s.id===stopId):kind==='object'?selectedObject():plan;
    const value=el.type==='number'?Number(el.value):el.value;
    if(typeof value==='number'&&!Number.isFinite(value))return;
    if(['name','rowCode'].includes(key)&&!String(value).trim()){toast('Enter a name.');return;}
    const before=clone(plan);target[key]=value;
    if(target.bays&&!validRow(target)){plan=before;toast('Presses must fit on the floor without overlapping.');render();return;}
    if(target.type && (target.x<0||target.y<0||target.x>plan.gridWidth||target.y>plan.gridHeight)){plan=before;toast('Keep the location inside the floor.');render();return;}
    commit(before,'Edit properties');
  }));
}
function sequence(r){r.stops.forEach((s,i)=>s.stopSequence=i+1);}
function reorder(from,to){if(from===to||to<0||to>=route().stops.length)return;change('Reorder stops',()=>{const stops=route().stops;stops.splice(to,0,stops.splice(from,1)[0]);sequence(route());});}
function appendStop(id){const n=nodeFor(plan,id);if(!route()){toast('Create a route first.');return;}if(!n || n.type==='aisle_junction'){toast('Choose a service location, or add a pickup/drop-off point on the aisle.');return;}
  change('Add route stop',()=>{const s={id:uid('visit'),nodeId:id,stopSequence:route().stops.length+1,dwellTimeSeconds:60,operation:n.type==='pickup'?'Pickup':n.type==='dropoff'?'Drop off':'Exchange',instructions:''};route().stops.push(s);stopId=s.id;selected=[id];panel='routes';});selectPanel('routes');toast('Stop added. Enter its driver instructions.');}
function validRow(row,exclude=[]){return row.x>=0&&row.y>=0&&row.x+row.width<=plan.gridWidth&&row.y+row.height<=plan.gridHeight&&!plan.pressRows.some(r=>r.id!==row.id&&!exclude.includes(r.id)&&overlaps(row,r));}
function placement(p,build=false){let width=tool==='barrier'?160:tool==='row'?85:80,height=tool==='barrier'?30:tool==='row'?270:65;if(rotation)[width,height]=[height,width];return {id:build?uid('row'):'preview-row',name:tool==='barrier'?'Barrier':tool==='row'?'Press row':'Press',rowCode:tool==='barrier'?'BARRIER':`LINE ${plan.pressRows.length+1}`,x:snap(p.x-width/2),y:snap(p.y-height/2),width,height,orientation:width>height?'horizontal':'vertical',bays:Array.from({length:tool==='barrier'?0:tool==='row'?4:1},(_,i)=>({id:build?uid('bay'):`preview-bay-${i}`,pressCode:`P-${plan.pressRows.length+1}-${i+1}`,name:'Press'}))};}
function aislePoints(p){const end=snapPoint(plan,p),a=anchor;if(!a)return [end];const bend=Math.abs(end.x-a.x)>Math.abs(end.y-a.y)?{x:end.x,y:a.y}:{x:a.x,y:end.y};return [a,bend,end].filter((p,i,arr)=>i===0||distance(p,arr[i-1])>.1);}
function aisleValid(points){return points.every(p=>p.x>=0&&p.y>=0&&p.x<=plan.gridWidth&&p.y<=plan.gridHeight)&&points.slice(1).every((b,i)=>!plan.pressRows.some(row=>segmentHitsRow(points[i],b,row)));}
function preview(p){hover=p;if(['press','row','barrier'].includes(tool)){const r=placement(p);map.preview(`<rect class="ghost ${validRow(r)?'':'invalid'}" x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="5"/>`);}else if(tool==='aisle'){const pts=aislePoints(p);map.preview(pts.length>1?`<polyline class="ghost-aisle ${aisleValid(pts)?'':'invalid'}" points="${pts.map(p=>`${p.x},${p.y}`).join(' ')}"/>`:`<circle class="ghost" cx="${pts[0].x}" cy="${pts[0].y}" r="12"/>`);}else if(!['select','route','delete'].includes(tool)){const q=snapPoint(plan,p);map.preview(`<circle class="ghost" cx="${q.x}" cy="${q.y}" r="17"/>`);}}
function placeAt(p){
  if(tool==='aisle'){const pts=aislePoints(p);if(!anchor){anchor=pts[0];preview(p);return;}if(pts.length<2)return;if(!aisleValid(pts)){toast('Aisles must stay inside the floor and clear of press footprints.');return;}change('Draw aisle',()=>pts.slice(1).forEach((b,i)=>addAisle(plan,pts[i],b)));anchor=pts.at(-1);preview(p);return;}
  if(['press','row','barrier'].includes(tool)){const r=placement(p,true);if(!validRow(r)){toast('Choose an open area inside the floor.');return;}change('Place press',()=>{plan.pressRows.push(r);selected=[r.id];});return;}
  const q=snapPoint(plan,p);if(q.x<0||q.y<0||q.x>plan.gridWidth||q.y>plan.gridHeight){toast('Place locations inside the floor.');return;}
  if(plan.pressRows.some(r=>q.x>r.x&&q.x<r.x+r.width&&q.y>r.y&&q.y<r.y+r.height)){toast('Place service locations beside the press, in the aisle.');return;}
  const existing=plan.nodes.find(n=>distance(n,q)<.1);if(existing&&existing.type!=='aisle_junction'){toast('A location already exists here.');return;}
  change('Place service location',()=>{const n=existing||{id:uid('stop'),...q};n.type=tool;n.name=`${{pickup:'Pickup',dropoff:'Drop-off',supermarket:'Supermarket',depot:'Tugger staging',dock:'Receiving dock',landmark:'Landmark'}[tool]} ${plan.nodes.filter(n=>n.type===tool).length+1}`;if(!existing)plan.nodes.push(n);splitAtNodes(plan);selected=[n.id];});
}
function copySelection(){clipboard={rows:clone(plan.pressRows.filter(r=>selected.includes(r.id))),nodes:clone(plan.nodes.filter(n=>selected.includes(n.id)))};if(!clipboard.rows.length&&!clipboard.nodes.length){toast('Select presses or locations to copy.');clipboard=null;}else toast('Selection copied. Paste to place a copy.');}
function pasteSelection(){if(!clipboard)return;const rows=clipboard.rows.map(r=>({...r,id:uid('row'),x:r.x+100,y:r.y+60,bays:r.bays.map(b=>({...b,id:uid('bay')}))})),nodes=clipboard.nodes.map(n=>({...n,id:uid('stop'),x:n.x+100,y:n.y+60,name:`${n.name} copy`}));if(rows.some(r=>!validRow(r)) || nodes.some(n=>n.x>plan.gridWidth||n.y>plan.gridHeight)){toast('No room for the copy. Move the selection to an open area first.');return;}change('Duplicate selection',()=>{plan.pressRows.push(...rows);plan.nodes.push(...nodes);selected=[...rows,...nodes].map(n=>n.id);});}
function deleteSelection(){if(selected.length)change('Remove selection',()=>{removeItems(plan,selected);selected=[];stopId=null;});}
function rotateSelection(){if(['press','row','barrier'].includes(tool)){rotation=!rotation;if(hover)preview(hover);return;}const before=clone(plan);plan.pressRows.filter(r=>selected.includes(r.id)).forEach(r=>{[r.width,r.height]=[r.height,r.width];r.orientation=r.width>r.height?'horizontal':'vertical';});if(plan.pressRows.filter(r=>selected.includes(r.id)).some(r=>!validRow(r))){plan=before;toast('The rotated press would overlap or leave the floor.');return;}if(JSON.stringify(before)!==JSON.stringify(plan))commit(before,'Rotate selection');}
function exportPlan(){const blob=new Blob([JSON.stringify(plan,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`tugger-${context.plantId}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function review(){resetSimulation();const problems=validatePlan(plan),r=route();$('review-content').innerHTML=`<p>Publish this floor and all ${plan.routes.length} routes together. Active driver runs keep their starting revision.</p><div class="review-stat">${plan.nodes.filter(n=>n.type!=='aisle_junction').length} locations · ${plan.segments.length} aisle segments</div><a class="button" href="${pageLink('tugger-routes.html',context,{preview:'1'})}" target="_blank" rel="noopener">Preview draft as driver ↗</a>${problems.length?`<p>${problems.length} problems need attention.</p><div class="problem-list">${problems.map((p,i)=>`<button data-problem="${i}">${esc(p.message)}</button>`).join('')}</div>`:'<p>All routes are connected, instructions are filled in, and aisle centerlines clear press footprints.</p>'}<p class="field-note">Cycle times are estimates. Vehicle turning clearance is not modeled.</p>${context.demo?'<p>Example workspace: publication is saved only on this device.</p>':''}`;
  $('confirm-publish').disabled=problems.length>0;
  $('review-content').querySelectorAll('[data-problem]').forEach(b=>b.onclick=()=>{const p=problems[Number(b.dataset.problem)];if(p.routeId)routeId=p.routeId;selected=p.id?[p.id]:[];panel=p.routeId?'routes':'object';stopId=p.routeId?route()?.stops.find(s=>s.nodeId===p.id)?.id:null;$('overlay').value='validation';render();const o=selectedObject();if(o?.x!==undefined)map.focus([o]);else if(o?.sourceNodeId)map.focus([nodeFor(plan,o.sourceNodeId),nodeFor(plan,o.targetNodeId)]);$('review-dialog').close();});
  $('review-dialog').showModal();
}
function animate(now){if(!simulation.playing)return;const items=timeline(plan,route()),total=items.reduce((a,i)=>a+i.seconds,0);simulation.elapsed=Math.min(total,simulation.elapsed+(now-simulation.last)/1000*Number($('sim-speed').value));simulation.last=now;map.simulation(simulationPoint(items,simulation.elapsed));$('sim-seek').value=total?simulation.elapsed/total*100:0;$('sim-position').textContent=`${(simulation.elapsed/60).toFixed(1)} / ${(total/60).toFixed(1)} min`;if(simulation.elapsed>=total){simulation.playing=false;$('sim-play').textContent='▶ Simulate';return;}simulation.frame=requestAnimationFrame(animate);}
async function init(){
  context=await loadContext({editor:true});if(!context.canEdit)throw new Error('Tugger Studio is available to plant admins. Use the driver viewer to follow published routes.');
  $('plant').innerHTML=context.plants.map(p=>`<option value="${esc(p.plantId)}" ${p.plantId===context.plantId?'selected':''}>${esc(p.plantName)}</option>`).join('');
  $('plant').onchange=e=>location.href=`./tugger-studio.html?plant=${encodeURIComponent(e.target.value)}`;
  $('viewer-link').href=pageLink('tugger-routes.html',context);$('workspace-status').textContent=context.demo?'Example workspace · device only':'Admin workspace';
  store=new PlanStore(context,message=>$('save-status').textContent=message);plan=await store.loadDraft();routeId=plan.routes[0]?.id;
  map=new FloorMap($('floor'),{
    hover:preview,
    select:(id,e)=>{if(tool==='route')return appendStop(id);if(tool==='delete'){selected=[id];return deleteSelection();}selected=e.shiftKey?[...new Set([...selected,id])]:[id];selectPanel('object');renderMap();},
    down:(p,id,e,handle,portData)=>{
      if(portData){gestureBefore=clone(plan);return 'connect-press';}
      if(tool!=='select')return 'tool';
      if(id){if(e.shiftKey)selected=selected.includes(id)?selected.filter(x=>x!==id):[...selected,id];else if(!selected.includes(id))selected=[id];gestureBefore=clone(plan);selectPanel('object');renderMap();return handle?'resize':plan.segments.some(s=>s.id===id)?'pan':'move';}
      if(e.shiftKey){gestureBefore=clone(plan);return 'box';}
      selected=[];renderPanel();renderMap();return 'pan';
    },
    drag:(p,g)=>{
      if(!g.moved)return;
      if(g.kind==='connect-press'){
        const port={x:g.start.x,y:g.start.y,pressId:g.portData.pressId,bayId:g.portData.bayId,pressCode:g.portData.pressCode,side:g.portData.side,label:g.portData.label};
        const nearest=findNearestAislePoint(plan,p,260);
        const target=nearest?{x:nearest.x,y:nearest.y}:snapPoint(plan,p);
        const hitsRow=plan.pressRows.some(r=>segmentHitsRow(port,target,r));
        const isSnapped=!!nearest && !hitsRow;
        g.target=target;g.isSnapped=isSnapped;g.hitsRow=hitsRow;g.port=port;
        map.preview(`
          <g class="connect-preview">
            <circle class="ghost-source-ring" cx="${port.x}" cy="${port.y}" r="8"/>
            <line class="ghost-connector ${isSnapped?'snapped':''} ${hitsRow?'invalid':''}" x1="${port.x}" y1="${port.y}" x2="${target.x}" y2="${target.y}"/>
            ${isSnapped?`<circle class="ghost-target-snap" cx="${target.x}" cy="${target.y}" r="9"/>`:''}
            <text class="ghost-snap-label" x="${target.x+12}" y="${target.y-10}">
              ${hitsRow?'Crosses press footprint':isSnapped?`Connect ${esc(port.pressCode)} to aisle`:'Drag to an aisle'}
            </text>
          </g>
        `);
        return;
      }
      if(g.kind==='move'||g.kind==='resize'){
        plan=clone(gestureBefore);const dx=snap(p.x-g.start.x),dy=snap(p.y-g.start.y);
        if(g.kind==='resize'){const r=plan.pressRows.find(r=>r.id===g.id);if(r){r.width=Math.max(30,snap(p.x-r.x));r.height=Math.max(30,snap(p.y-r.y));}}
        else {
          const movedRowIds=new Set(plan.pressRows.filter(r=>selected.includes(r.id)).map(r=>r.id));
          [...plan.nodes,...plan.pressRows].filter(n=>selected.includes(n.id)||(n.pressId&&movedRowIds.has(n.pressId))).forEach(n=>{
            n.x = Math.max(0, Math.min(plan.gridWidth, n.x+dx));
            n.y = Math.max(0, Math.min(plan.gridHeight, n.y+dy));
          });
        }
        renderMap();
      }else if(g.kind==='box')map.preview(`<rect class="selection-box" x="${Math.min(g.start.x,p.x)}" y="${Math.min(g.start.y,p.y)}" width="${Math.abs(p.x-g.start.x)}" height="${Math.abs(p.y-g.start.y)}"/>`);
      else if(g.kind==='tool'){if(tool==='aisle'&&!anchor)anchor=snapPoint(plan,g.start);preview(p);}
    },
    up:(p,g)=>{
      if(g.kind==='connect-press'){
        map.preview('');
        const port=g.port||{x:g.start.x,y:g.start.y,pressId:g.portData.pressId,bayId:g.portData.bayId,pressCode:g.portData.pressCode,side:g.portData.side,label:g.portData.label};
        if(g.moved){
          if(g.hitsRow){toast('Cannot connect through a press footprint. Drag to the aisle on this side of the press.');plan=gestureBefore;render();return;}
          if(!g.isSnapped||!g.target){toast('Drag all the way to an aisle to connect this press.');plan=gestureBefore;render();return;}
          change(`Connect ${port.pressCode} to aisle`,()=>{
            const result=connectPressToAisle(plan,port,g.target,routeId);
            if(result){
              selected=[result.stopNode.id];
              stopId=result.visit?.id||null;
              selectPanel('routes');
              toast(`Connected ${result.stopNode.name} to aisle and added to ${route()?.name||'route'}.`);
            }
          });
        }else{
          const existingStop=plan.nodes.find(n=>n.type==='press_stop'&&((n.pressId===port.pressId&&n.side===port.side&&(!port.bayId||n.bayId===port.bayId))||distance(n,port)<10));
          if(existingStop){
            const r=route();
            if(r&&!r.stops.some(s=>s.nodeId===existingStop.id)){
              change(`Add ${existingStop.name} to route`,()=>{
                const visit={id:uid('visit'),nodeId:existingStop.id,stopSequence:r.stops.length+1,dwellTimeSeconds:60,operation:'Exchange',instructions:`Exchange totes at ${existingStop.name}.`};
                r.stops.push(visit);stopId=visit.id;selected=[existingStop.id];selectPanel('routes');toast(`Added ${existingStop.name} to ${r.name}.`);
              });
            }else{
              selected=[existingStop.id];if(r)stopId=r.stops.find(s=>s.nodeId===existingStop.id)?.id||null;
              selectPanel(stopId?'routes':'object');renderMap();toast(`${existingStop.name} is already connected.`);
            }
          }else{
            const nearest=findNearestAislePoint(plan,port,180);
            const hitsRow=nearest&&plan.pressRows.some(r=>segmentHitsRow(port,nearest,r));
            if(nearest&&!hitsRow){
              change(`Connect ${port.pressCode} to aisle`,()=>{
                const result=connectPressToAisle(plan,port,nearest,routeId);
                if(result){
                  selected=[result.stopNode.id];stopId=result.visit?.id||null;selectPanel('routes');toast(`Connected ${result.stopNode.name} to aisle and added to ${route()?.name||'route'}.`);
                }
              });
            }else{
              toast(`Drag this node to the adjacent aisle to connect ${port.pressCode}.`);
            }
          }
        }
        return;
      }
      if(g.kind==='tool'&&(!g.moved||tool==='aisle')){if(tool==='delete'){if(g.id){selected=[g.id];deleteSelection();}}else if(tool==='route'){if(plan.pressRows.some(r=>r.id===g.id)){selected=[g.id];selectPanel('object');renderMap();}else appendStop(g.id);}else placeAt(p);}
      else if((g.kind==='move'||g.kind==='resize')&&g.moved){const invalid=plan.pressRows.some(r=>selected.includes(r.id)&&!validRow(r))||plan.nodes.some(n=>selected.includes(n.id)&&(n.x<0||n.y<0||n.x>plan.gridWidth||n.y>plan.gridHeight));if(invalid){plan=gestureBefore;toast('Keep the selection in an open area inside the floor.');render();}else commit(gestureBefore,'Move / resize selection');}
      else if(g.kind==='box'){selected=[...plan.nodes,...plan.pressRows].filter(n=>n.x>=Math.min(g.start.x,p.x)&&n.x<=Math.max(g.start.x,p.x)&&n.y>=Math.min(g.start.y,p.y)&&n.y<=Math.max(g.start.y,p.y)).map(n=>n.id);selectPanel('object');renderMap();}
    },cancel:()=>{if(gestureBefore && map?.gesture && ['move','resize','connect-press'].includes(map.gesture.kind)){plan=gestureBefore;render();}anchor=null;map?.preview('');}
  });map.fit(plan);render();
  document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));document.querySelectorAll('[data-panel]').forEach(b=>b.onclick=()=>selectPanel(b.dataset.panel));
  document.querySelectorAll('[data-map]').forEach(b=>b.onclick=()=>b.dataset.map==='fit'?map.fit():map.zoom(b.dataset.map==='in'?.8:1.25));
  $('overlay').onchange=renderMap;$('publish').onclick=review;
  $('confirm-publish').onclick=async()=>{if(validatePlan(plan).length)return;const button=$('confirm-publish');button.disabled=true;button.textContent='Publishing…';try{const result=await store.publish();$('review-dialog').close();toast(`Revision ${result.revision} ${context.demo?'saved on this device':'published to drivers'}.`);}catch(e){toast(e.message);}finally{button.disabled=false;button.textContent='Publish revision';}};
  $('undo').onclick=()=>{if(!past.length)return;future.push({plan:clone(plan),label:'Redo'});plan=past.pop().plan;selected=[];stopId=null;resetSimulation();saveLocal();render();};
  $('redo').onclick=()=>{if(!future.length)return;past.push({plan:clone(plan),label:'Undo'});plan=future.pop().plan;selected=[];stopId=null;resetSimulation();saveLocal();render();};
  $('import-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>750000)throw new Error('Plan must be smaller than 750 KB.');const next=normalizePlan(JSON.parse(await file.text()));if(await confirmAction(`Replace this draft with “${next.name}”? You can undo the import.`))change('Import plan',()=>{plan=next;selected=[];routeId=plan.routes[0]?.id;map.fit(plan);});}catch(e){toast(e.message);}finally{e.target.value='';}};
  $('sim-play').onclick=()=>{if(simulation.playing){simulation.playing=false;cancelAnimationFrame(simulation.frame);$('sim-play').textContent='▶ Resume';return;}if(!route()?.stops.length || routePath(plan,route()).problems.length){toast('Connect the route stops before simulating.');return;}const total=timeline(plan,route()).reduce((a,i)=>a+i.seconds,0);if(simulation.elapsed>=total)simulation.elapsed=0;simulation.playing=true;simulation.last=performance.now();$('sim-play').textContent='Ⅱ Pause';simulation.frame=requestAnimationFrame(animate);};
  $('sim-reset').onclick=resetSimulation;$('sim-seek').oninput=()=>{simulation.playing=false;cancelAnimationFrame(simulation.frame);const items=timeline(plan,route()),total=items.reduce((a,i)=>a+i.seconds,0);simulation.elapsed=total*Number($('sim-seek').value)/100;map.simulation(simulationPoint(items,simulation.elapsed));$('sim-play').textContent='▶ Resume';$('sim-position').textContent=`${(simulation.elapsed/60).toFixed(1)} / ${(total/60).toFixed(1)} min`;};
  document.addEventListener('keydown',e=>{
    if(e.target.closest('input,textarea,select,[contenteditable]')||document.querySelector('dialog[open]'))return;
    const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
    if(mod&&key==='z'){e.preventDefault();$(e.shiftKey?'redo':'undo').click();}else if(mod&&key==='c'){e.preventDefault();copySelection();}else if(mod&&key==='v'){e.preventDefault();pasteSelection();}else if(key==='delete'||key==='backspace'){e.preventDefault();deleteSelection();}else if(key==='r')rotateSelection();else if(key==='escape'){setTool('select');map.cancel();}else if(!mod&&{v:'select',a:'aisle',p:'press',l:'route'}[key])setTool({v:'select',a:'aisle',p:'press',l:'route'}[key]);
  });
  window.addEventListener('beforeunload',e=>{if(saveFailed || (store.dirty&&!context.demo)){e.preventDefault();e.returnValue='';}});
  window.addEventListener('online',()=>{if(store.dirty)store.save().catch(e=>toast(e.message));});
}
init().catch(e=>{$('app').innerHTML=`<main class="error-page"><span class="eyebrow">TUGGER STUDIO</span><h1>Open your workspace</h1><p>${esc(e.message)}</p><a class="button primary" href="./index.html">Open AP Tracker</a><a class="button" href="./tugger-routes.html">Driver viewer</a><a class="button" href="./tugger-studio.html?demo=1">Explore example Studio</a></main>`;});
