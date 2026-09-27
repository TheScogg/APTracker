import {confirmAction} from './ui.mjs';
import {clone,nodeFor,routePath,uid,normalizePlan} from './model.mjs';
import {PlanStore,loadContext,pageLink} from './store.mjs';
import {FloorMap,esc} from './map.mjs';
const $=id=>document.getElementById(id);
let context,store,published,plan,map,routeId,index=0,run=null,latest=null,preview=false,syncError='',checking=false,offlineReady=false;
const toast=message=>{$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,4500);};
const route=()=>plan?.routes.find(r=>r.id===routeId);
const stop=()=>route()?.stops[index];
function persistRun(){store.saveRun(run);}
function event(type,note='',stopId=stop()?.id){if(!run)return;store.queue({runId:run.id,revision:run.published.revision,routeId:run.routeId,stopId:stopId||null,type,note},type==='finish'?null:run);void sync();}
function status(){
  const queue=store.driverState().queue;
  $('connection-status').textContent=context.demo?'Example · device only':preview?'Admin draft preview':navigator.onLine===false?`Offline · ${offlineReady?'route available':'cached route data'}`:published?.cached?'Cached route · check for updates':offlineReady?'Online · available offline':'Online';
  $('run-status').textContent=syncError?`${queue.length} queued · ${syncError}`:queue.length?`${queue.length} update${queue.length===1?'':'s'} queued`:run?`${context.demo?'Example run':'Run tracking'} · ${run.completed.length}/${route().stops.length} complete · ${context.demo?'saved on device':'synced'}`:'Viewer · no run tracking';
}
async function sync(){try{await store.syncEvents();syncError='';}catch(e){syncError=e.message;}status();}
function usePublished(value){published=value;plan=normalizePlan(value.plan);routeId=plan.routes.some(r=>r.id===routeId)?routeId:plan.routes[0]?.id;index=0;}
function focusDestination(){const n=nodeFor(plan,stop()?.nodeId);if(n){const p=routePath(plan,route()),leg=p.legs.find(l=>l.to===stop().id);map.focus([...(leg?.points.slice(-2)||[]),n]);}}
function fitRoute(){const r=route();const points=r?routePath(plan,r).legs.flatMap(l=>l.points):[];points.length?map.focus(points):map.fit(plan);}
function render(){
  const r=route(),s=stop(),n=nodeFor(plan,s?.nodeId),done=run?.completed.includes(s?.id);
  $('route-select').innerHTML=plan.routes.map(r=>`<option value="${esc(r.id)}" ${r.id===routeId?'selected':''}>${esc(r.name)}</option>`).join('');$('route-select').disabled=!!run;
  $('revision').textContent=preview?'ADMIN PREVIEW · UNPUBLISHED DRAFT':context.demo?'EXAMPLE ROUTE':`PUBLISHED REVISION ${published.revision}`;
  map.render(plan,{route:r,driver:true,currentStop:s?.id});
  $('stop-number').textContent=s?index+1:'—';$('stop-progress').textContent=s?`STOP ${index+1} OF ${r.stops.length}`:'NO STOPS';
  $('operation').textContent=s?`${s.operation.replaceAll('_',' ')} · ${s.dwellTimeSeconds}s expected`:'';
  $('destination').textContent=n?.name || (s?'Location unavailable':'This route has no stops');
  $('instructions').textContent=s?.instructions || (preview||context.demo?'No instructions have been written for this example stop.':'Choose a published route to get started.');
  const next=r?.stops[index+1];$('next-stop').textContent=next?`NEXT  ${nodeFor(plan,next.nodeId)?.name||'Missing location'}`:r?.loop?`THEN RETURN TO  ${nodeFor(plan,r.stops[0]?.nodeId)?.name||'Start'}`:'Last stop on this route';
  $('previous').disabled=index<=0;$('next').disabled=!r||index>=r.stops.length-1;
  $('start-run').hidden=preview;$('start-run').disabled=!!run||!r?.stops.length;$('start-run').textContent=run?'Run active':'Start run';
  $('complete').hidden=!run;$('complete').disabled=!!done;$('complete').textContent=done?'Stop completed ✓':'Complete stop ✓';
  $('undo-stop').hidden=!run?.completed.length;$('report').hidden=!run;$('finish').hidden=!run;$('finish').textContent=run?.completed.length===r?.stops.length?'Finish run':'End run';
  $('stop-list').innerHTML=r?.stops.map((s,i)=>`<button data-index="${i}" ${index===i?'aria-current="step"':''}><span class="stop-badge">${run?.completed.includes(s.id)?'✓':i+1}</span><span>${esc(nodeFor(plan,s.nodeId)?.name||'Missing location')}<small class="muted"> · ${esc(s.operation.replaceAll('_',' '))}</small></span></button>`).join('')||'<p>No stops in this route.</p>';
  $('stop-list').querySelectorAll('[data-index]').forEach(b=>b.onclick=()=>{index=Number(b.dataset.index);rememberIndex();render();focusDestination();toggleList(false);});status();
}
function rememberIndex(){if(run){run.index=index;persistRun();}}
function toggleList(open){$('stop-list').hidden=!open;$('stop-list-toggle').setAttribute('aria-expanded',String(open));}
function updateNotice(){const notice=$('update-notice');notice.hidden=!latest;if(latest){notice.innerHTML=`<span>Revision ${latest.revision} is available.${run?' Your active run keeps its starting map.':' Load it when you are ready.'}</span><button id="load-revision" ${run?'disabled':''}>Load revision</button>`;$('load-revision').onclick=()=>{usePublished(latest);latest=null;updateNotice();render();fitRoute();};}}
async function checkUpdates(){if(checking||preview||!store)return;checking=true;try {await sync();const value=await store.published();if(value && value.revision>published.revision)latest=value;else if(value && !value.cached)published.cached=false;updateNotice();status();}catch(e){toast(e.message);}finally{checking=false;}}
async function enableOffline(){
  if(!('serviceWorker' in navigator)||context.demo||preview)return;
  try{
    await navigator.serviceWorker.register('/firebase-messaging-sw.js');
    const registration=await navigator.serviceWorker.ready;
    const channel=new MessageChannel();channel.port1.onmessage=e=>{offlineReady=e.data?.ready===true;status();};
    registration.active?.postMessage({type:'CACHE_TUGGER_VIEWER'},[channel.port2]);
  }catch{ /* Route data remains cached; do not claim shell availability. */ }
}
async function init(){
  context=await loadContext();preview=new URLSearchParams(location.search).get('preview')==='1';
  if(preview&&!context.canEdit)throw new Error('Only plant admins can preview unpublished drafts.');
  store=new PlanStore(context);
  $('plant').innerHTML=context.plants.map(p=>`<option value="${esc(p.plantId)}" ${p.plantId===context.plantId?'selected':''}>${esc(p.plantName)}</option>`).join('');
  $('plant').onchange=async e=>{if(run&&!await confirmAction('Leave this run? It will be saved for when you return to this plant.')){$('plant').value=context.plantId;return;}location.href=`./tugger-routes.html?plant=${encodeURIComponent(e.target.value)}`;};
  $('editor-link').hidden=!context.canEdit;$('editor-link').href=pageLink('tugger-studio.html',context);
  if(preview){const draft=await store.loadDraft();published={revision:'draft',plan:draft};}
  else {run=store.driverState().run;published=run?.published || await store.published();}
  if(!published)throw new Error('No routes have been published for this plant yet. A plant admin can create and publish them in Tugger Studio.');
  plan=normalizePlan(published.plan);routeId=run?.routeId || plan.routes[0]?.id;index=Math.min(Math.max(0,run?.index||0),Math.max(0,(route()?.stops.length||0)-1));
  const selectLocation=id=>{const stops=route()?.stops||[],matches=stops.map((s,i)=>s.nodeId===id?i:-1).filter(i=>i>=0);if(matches.length){index=matches.find(i=>i>=index)??matches[0];rememberIndex();render();focusDestination();}};
  map=new FloorMap($('floor'),{select:selectLocation,down:()=> 'pan',up:(p,g)=>{if(!g.moved&&g.id)selectLocation(g.id);}});render();run?focusDestination():fitRoute();
  $('route-select').onchange=e=>{routeId=e.target.value;index=0;render();fitRoute();};
  $('stop-list-toggle').onclick=()=>toggleList($('stop-list').hidden);
  $('previous').onclick=()=>{index=Math.max(0,index-1);rememberIndex();render();focusDestination();};$('next').onclick=()=>{index=Math.min(route().stops.length-1,index+1);rememberIndex();render();focusDestination();};$('focus-stop').onclick=focusDestination;
  document.querySelectorAll('[data-map]').forEach(b=>b.onclick=()=>b.dataset.map==='fit'?fitRoute():map.zoom(b.dataset.map==='in'?.8:1.25));
  $('start-run').onclick=()=>{if(!route()?.stops.length)return;run={id:uid('run'),routeId,published:clone(published),index:0,completed:[],history:[]};index=0;event('start');render();focusDestination();toast('Run started. Confirm stops when safely parked.');};
  $('complete').onclick=()=>{if(!run||run.completed.includes(stop()?.id))return;const id=stop().id;run.completed.push(id);run.history.push(id);event('complete','',id);render();toast('Stop completed. Use Next stop when ready.');};
  $('undo-stop').onclick=()=>{if(!run?.history.length)return;const id=run.history.pop();run.completed=run.completed.filter(s=>s!==id);index=route().stops.findIndex(s=>s.id===id);run.index=index;event('undo','',id);render();focusDestination();};
  $('finish').onclick=async()=>{if(!run)return;const all=run.completed.length===route().stops.length;if(!all&&!await confirmAction('End this run with incomplete stops? Completed stops will remain recorded.'))return;event('finish',all?'All stops completed':'Ended with incomplete stops');run=null;persistRun();render();updateNotice();toast('Run ended.');void checkUpdates();};
  $('report').onclick=()=>{$('report-dialog').showModal();$('report-note').focus();};$('cancel-report').onclick=()=>$('report-dialog').close();
  $('report-form').onsubmit=e=>{e.preventDefault();const note=$('report-note').value.trim();if(!note)return;event('obstruction',note);$('report-note').value='';$('report-dialog').close();toast(context.demo?'Example obstruction saved on this device.':'Obstruction queued. Sync status appears below.');};
  $('retry-sync').onclick=()=>{void checkUpdates();};window.addEventListener('online',()=>{void checkUpdates();void enableOffline();});window.addEventListener('offline',status);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void checkUpdates();});window.addEventListener('storage',e=>{if(e.key===`${store.key}:published`)void checkUpdates();});
  void checkUpdates();void enableOffline();
}
init().catch(e=>{$('app').innerHTML=`<main class="error-page"><span class="eyebrow">TUGGER ROUTES</span><h1>Your plant routes</h1><p>${esc(e.message)}</p><a class="button primary" href="./index.html">Open AP Tracker</a>${context?.canEdit?`<a class="button" href="${pageLink('tugger-studio.html',context)}">Open Studio</a>`:''}<a class="button" href="./tugger-routes.html?demo=1">Explore example viewer</a></main>`;});
