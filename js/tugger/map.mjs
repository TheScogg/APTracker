import {nodeFor,routePath,distance,getPressPorts,isZoneType} from './model.mjs';
export const esc = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Keep aisle geometry readable at the editor's overview scale. The stored width
// remains the physical value used for validation and cycle-time calculations;
// this is only the visual stroke used on the map.
export const aisleVisualWidth = (widthMeters, gridScale) => {
  const physicalWidth = Number(widthMeters) * Number(gridScale);
  return Math.max(18, Math.min(36, physicalWidth * 0.4));
};
const zonePoints = n => Array.isArray(n.points)&&n.points.length>=3?n.points:[{x:0,y:0},{x:n.width,y:0},{x:n.width,y:n.height},{x:0,y:n.height}];
const polygonCenter = points => ({x:points.reduce((sum,p)=>sum+p.x,0)/points.length,y:points.reduce((sum,p)=>sum+p.y,0)/points.length});
export class FloorMap {
  constructor(svg,callbacks={}) {
    this.svg=svg;this.callbacks=callbacks;this.view={x:-35,y:-35,w:1520,h:890};this.pointers=new Map();this.drawOptions={};this.spacePanning=false;
    const isTextInput=e=>e.target?.matches?.('input,textarea,select,[contenteditable="true"]');
    window.addEventListener('keydown',e=>{if(e.code==='Space'&&!isTextInput(e)){this.spacePanning=true;e.preventDefault();}});
    window.addEventListener('keyup',e=>{if(e.code==='Space'&&!isTextInput(e)){this.spacePanning=false;e.preventDefault();}});
    svg.addEventListener('wheel',e=>{e.preventDefault();this.zoom(Math.exp(e.deltaY*.001),this.point(e));},{passive:false});
    svg.addEventListener('pointerdown',e=>this.down(e));svg.addEventListener('pointermove',e=>this.move(e));svg.addEventListener('pointerup',e=>this.up(e));
    svg.addEventListener('dblclick',e=>{if(callbacks.finish?.())e.preventDefault();});
    svg.addEventListener('contextmenu',e=>{if(callbacks.cancelDrawing?.())e.preventDefault();});
    svg.addEventListener('pointercancel',()=>this.cancel());svg.addEventListener('lostpointercapture',()=>{if(!this.pointers.size)this.gesture=null;});
    svg.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){const port=e.target.closest('[data-port-node]');if(port&&!port.dataset.nodeId){e.preventDefault();callbacks.port?.({...port.dataset},e);return;}const id=e.target.closest('[data-id]')?.dataset.id;if(id){e.preventDefault();callbacks.select?.(id,e);}}});
    if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>this.updateDetail()).observe(svg);
    this.updateView();
  }
  point(e) {const p=this.svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(this.svg.getScreenCTM().inverse());}
  updateView(){const v=this.view;this.svg.setAttribute('viewBox',`${v.x} ${v.y} ${v.w} ${v.h}`);this.updateDetail();}
  updateDetail(){
    if(this.drawOptions.driver || !this.svg.getBoundingClientRect)return;
    const bounds=this.svg.getBoundingClientRect(),scale=Math.min(bounds.width/this.view.w,bounds.height/this.view.h);
    if(!scale)return;
    this.svg.dataset.detail=scale<.65?'overview':scale<1.2?'rows':'presses';
    this.svg.style.setProperty('--map-label-size',`${Math.max(9,Math.min(64,11/scale))}px`);
    this.svg.querySelectorAll('[data-bay-step]').forEach(row=>{
      const visible=Number(row.dataset.bayStep)*scale>=24 && Number(row.dataset.bayWidth)*scale>=32;
      row.classList.toggle('hide-bay-labels',!visible);
    });
  }
  fit(plan=this.plan){this.view={x:-35,y:-35,w:plan.gridWidth+70,h:plan.gridHeight+70};this.updateView();}
  focus(points){if(!points.length)return;const bounds=points.flatMap(p=>p&&p.width&&p.height?[{x:p.x,y:p.y},{x:p.x+p.width,y:p.y+p.height}]:[p]).filter(Boolean),xs=bounds.map(p=>p.x),ys=bounds.map(p=>p.y);const w=Math.max(260,Math.max(...xs)-Math.min(...xs)+160),h=Math.max(220,Math.max(...ys)-Math.min(...ys)+160);this.view={x:(Math.max(...xs)+Math.min(...xs)-w)/2,y:(Math.max(...ys)+Math.min(...ys)-h)/2,w,h};this.updateView();}
  zoom(factor,at={x:this.view.x+this.view.w/2,y:this.view.y+this.view.h/2}){const v=this.view;factor=Math.max(120/v.w,Math.min(6000/v.w,factor));this.view={x:at.x-(at.x-v.x)*factor,y:at.y-(at.y-v.y)*factor,w:v.w*factor,h:v.h*factor};this.updateView();}
  down(e){
    if(e.button!==0 && e.button!==1)return;
    e.preventDefault();this.svg.setPointerCapture(e.pointerId);this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(this.pointers.size===2){this.callbacks.cancel?.();const [a,b]=[...this.pointers.values()];this.gesture={kind:'pinch',distance:distance(a,b),view:{...this.view},center:this.point({clientX:(a.x+b.x)/2,clientY:(a.y+b.y)/2})};return;}
    const p=this.point(e),id=e.target.closest('[data-id]')?.dataset.id,handle=e.target.closest('[data-handle]')?.dataset.handle;
    const portEl=e.target.closest('[data-port-node]');
    const portData=portEl?{...portEl.dataset}:null;
    const kind=e.button===1||this.spacePanning?'pan':this.callbacks.down?.(p,id,e,handle,portData) || 'pan';
    this.gesture={kind,start:portData?{x:Number(portData.portX),y:Number(portData.portY)}:p,last:p,id,portData,additive:e.shiftKey,client:{x:e.clientX,y:e.clientY},moved:false};
  }
  move(e){
    const p=this.point(e);
    if(!this.pointers.has(e.pointerId)){this.callbacks.hover?.(p);return;}
    this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});const g=this.gesture;if(!g)return;
    if(g.kind==='pinch' && this.pointers.size===2){const [a,b]=[...this.pointers.values()];const f=g.distance/Math.max(1,distance(a,b));this.view={...g.view};this.zoom(f,g.center);const now=this.point({clientX:(a.x+b.x)/2,clientY:(a.y+b.y)/2});this.view.x+=g.center.x-now.x;this.view.y+=g.center.y-now.y;this.updateView();return;}
    if(distance(g.client,{x:e.clientX,y:e.clientY})>4)g.moved=true;
    if(g.kind==='pan' && g.moved){this.view.x+=g.last.x-p.x;this.view.y+=g.last.y-p.y;g.last=p;this.updateView();}
    else this.callbacks.drag?.(p,g,e);
  }
  up(e){
    const g=this.gesture,p=this.point(e);this.pointers.delete(e.pointerId);
    if(e.detail>1&&this.callbacks.finish?.()){this.gesture=null;if(this.svg.hasPointerCapture(e.pointerId))this.svg.releasePointerCapture(e.pointerId);return;}
    if(g?.kind==='pinch'){if(!this.pointers.size)this.gesture=null;return;}
    if(g)this.callbacks.up?.(p,g,e);
    this.gesture=null;if(this.svg.hasPointerCapture(e.pointerId))this.svg.releasePointerCapture(e.pointerId);
  }
  cancel(){this.callbacks.cancel?.();this.pointers.clear();this.gesture=null;}
  render(plan,options={}) {
    this.plan=plan;this.drawOptions=options;
    const {route,selected=[],overlay='normal',currentStop,driver=false,ghost,referenceVisible=false,buildingRoute=false,networkEditing=false}=options;
    const path=route?routePath(plan,route):null,color=route?.color || '#ff865e';
    const problems=new Set(options.problems?.map(p=>p.id));const selectedSet=new Set(selected);
    const endpointNodes=new Set(plan.segments.filter(s=>selectedSet.has(s.id)).flatMap(s=>[s.sourceNodeId,s.targetNodeId]));
    const attrs=id=>`data-id="${esc(id)}" ${!driver || route?.stops.some(s=>s.nodeId===id)?'tabindex="0" role="button"':''}`;
    const lines=plan.segments.map(s=>{
      const a=nodeFor(plan,s.sourceNodeId),b=nodeFor(plan,s.targetNodeId);if(!a||!b)return '';
      const connector=s.kind==='press_connector'||(a.type==='press_stop'&&b.type==='aisle_junction')||(a.type==='aisle_junction'&&b.type==='press_stop');
      const cls=`aisle ${connector?'aisle-connector service-spur':''} ${s.closed?'closed':''} ${s.disabled?'disabled':''} ${selectedSet.has(s.id)?'selected':''} ${overlay==='validation'&&problems.has(s.id)?'invalid':''}`;
      const roadWidth=driver?(window.matchMedia?.('(max-width:760px)').matches?14:18):connector?11:aisleVisualWidth(s.widthMeters,plan.gridScale);
      const angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI+(s.direction==='one_way_reverse'?180:0);
      return `<g ${attrs(s.id)} aria-label="${esc(s.name)}, ${s.disabled?'needs repair':s.closed?'closed':esc(s.direction.replaceAll('_',' '))}"><path class="${cls}" ${driver?'':`style="stroke-width:${roadWidth}"`} d="M${a.x} ${a.y}L${b.x} ${b.y}"/><path class="aisle-center" d="M${a.x} ${a.y}L${b.x} ${b.y}"/>${overlay==='directions'||(networkEditing&&s.direction!=='two_way')||s.closed||s.disabled?`<text class="direction-label" x="${(a.x+b.x)/2}" y="${(a.y+b.y)/2}" transform="rotate(${angle} ${(a.x+b.x)/2} ${(a.y+b.y)/2})">${s.disabled?'!':s.closed?'×':s.direction==='two_way'?'↔':'➜'}</text>`:''}</g>`;
    }).join('');
    const rows=plan.pressRows.map(row=>{
      const horizontal=row.width>row.height,count=Math.max(1,row.bays.length),step=(horizontal?row.width:row.height)/count;
      return `<g ${attrs(row.id)} aria-label="${esc(row.name)}" data-bay-step="${step}" data-bay-width="${horizontal?step:row.width}" class="press-row ${selectedSet.has(row.id)?'selected':''}" transform="translate(${row.x},${row.y})"><title>${esc(row.name)}</title><rect class="row-shadow" x="5" y="7" width="${row.width}" height="${row.height}" rx="5"/><rect class="row-base ${row.bays.length?'':'barrier-body'}" width="${row.width}" height="${row.height}" rx="5"/><text class="row-title" x="0" y="-12">${esc(row.rowCode||row.name)}</text>${row.bays.map((b,i)=>`<g transform="translate(${horizontal?step*i:0},${horizontal?0:step*i})"><rect class="press-body" x="5" y="5" width="${(horizontal?step:row.width)-10}" height="${(horizontal?row.height:step)-10}" rx="3"/><rect class="press-inset" x="10" y="10" width="${Math.max(5,(horizontal?step:row.width)-20)}" height="${Math.max(3,(horizontal?row.height:step)/3)}" rx="2"/><text class="press-name" x="${(horizontal?step:row.width)/2}" y="${(horizontal?row.height:step)*.72}">${esc(b.pressCode)}</text></g>`).join('')}${selectedSet.has(row.id)&&!driver?`<rect data-handle="resize" class="resize-handle" x="${row.width-6}" y="${row.height-6}" width="14" height="14"/>`:''}</g>`;
    }).join('');
    const allPorts=!driver?plan.pressRows.flatMap(row=>getPressPorts(row)):[];
    const portMap=new Map();
    allPorts.forEach(pt=>{
      const connectedNode=plan.nodes.find(n=>n.type==='press_stop'&&((n.pressId===pt.pressId&&n.side===pt.side&&(!pt.bayId||n.bayId===pt.bayId))||distance(n,pt)<12));
      if(connectedNode)portMap.set(connectedNode.id,pt);
    });
    const portsMarkup=allPorts.map(pt=>{
      const connectedNode=plan.nodes.find(n=>n.type==='press_stop'&&((n.pressId===pt.pressId&&n.side===pt.side&&(!pt.bayId||n.bayId===pt.bayId))||distance(n,pt)<12));
      const isConnected=connectedNode&&plan.segments.some(s=>s.sourceNodeId===connectedNode.id||s.targetNodeId===connectedNode.id);
      const stopIdx=connectedNode?route?.stops.findIndex(s=>s.nodeId===connectedNode.id):-1;
      const stopNum=stopIdx>=0?stopIdx+1:null;
      const isSel=connectedNode&&selectedSet.has(connectedNode.id);
      const nodeId=connectedNode?connectedNode.id:'';
      return `<g class="press-port ${isConnected?'connected':''} ${isSel?'selected':''} ${networkEditing?'aisle-candidate':''} ${buildingRoute&&connectedNode?'route-candidate':''} ${stopNum?'route-member':''}" ${nodeId?`data-id="${esc(nodeId)}" data-node-id="${esc(nodeId)}"`:''} data-port-node="true" data-port-id="${esc(pt.id)}" data-press-id="${esc(pt.pressId)}" data-bay-id="${esc(pt.bayId)}" data-side="${esc(pt.side)}" data-label="${esc(pt.label)}" data-port-x="${pt.x}" data-port-y="${pt.y}" data-press-code="${esc(pt.pressCode)}" tabindex="0" role="button" aria-label="${esc(pt.pressCode)} ${esc(pt.label)} node${networkEditing?', aisle endpoint':''}${stopNum?`, stop ${stopNum}`:''}${buildingRoute?', click to add or edit':''}">
        <circle class="port-hit" cx="${pt.x}" cy="${pt.y}" r="18"/>
        <circle class="port-glow" cx="${pt.x}" cy="${pt.y}" r="9"/>
        <circle class="port-ring" cx="${pt.x}" cy="${pt.y}" r="5.5"/>
        <circle class="port-core" cx="${pt.x}" cy="${pt.y}" r="2.5"/>
        ${stopNum?`<circle class="port-badge-bg" cx="${pt.x}" cy="${pt.y}" r="8"/><text class="port-badge-text" x="${pt.x}" y="${pt.y+3.5}">${stopNum}</text>`:''}
      </g>`;
    }).join('');
    const coverage=overlay==='coverage'?plan.routes.filter(r=>r.id!==route?.id).map(r=>routePath(plan,r).legs.map(leg=>leg.points.length?`<polyline class="route-line" style="stroke:${esc(r.color)};opacity:.5" points="${leg.points.map(p=>`${p.x},${p.y}`).join(' ')}"/>`:'').join('')).join(''):'';
    const routeLines=path?.legs.map((leg,i)=>{
      if(!leg.points.length)return '';
      const muted=currentStop && leg.to!==currentStop?' muted-leg':'';
      const edges=leg.points.slice(1).map((point,j)=>{
        const segment=plan.segments.find(item=>item.id===leg.segmentIds?.[j]);
        const from=leg.points[j],connector=segment?.kind==='press_connector'||(from.type==='press_stop'&&point.type==='aisle_junction')||(from.type==='aisle_junction'&&point.type==='press_stop');
        const cls=`${connector?' route-connector route-service-spur':''}${muted}`;
        const arrow=j===leg.points.length-2?' marker-end="url(#route-arrow)"':'';
        return `<line class="route-shadow${cls}" x1="${from.x}" y1="${from.y}" x2="${point.x}" y2="${point.y}"/><line class="route-line${cls}" style="stroke:${esc(color)}" x1="${from.x}" y1="${from.y}" x2="${point.x}" y2="${point.y}"${arrow}/>`;
      }).join('');
      return edges;
    }).join('')||'';
    const ns=plan.nodes.map(n=>{
      if(portMap.has(n.id))return '';
      const indices=route?.stops.map((s,i)=>s.nodeId===n.id?i+1:null).filter(Boolean)||[],isCurrent=route?.stops.find(s=>s.id===currentStop)?.nodeId===n.id;
      if(n.type==='aisle_junction' && overlay==='normal' && !networkEditing && !selectedSet.has(n.id) && !endpointNodes.has(n.id))return '';
      const anchor=n.type==='zone_anchor',shelf=n.type==='shelf',special=['zone','supermarket','depot','dock','zone_anchor'].includes(n.type),zone=isZoneType(n.type)&&n.width>0&&n.height>0,r=anchor?10:special?18:n.type==='aisle_junction'?5:12,zoneShape=zone?zonePoints(n):[],zoneCenter=zone?polygonCenter(zoneShape):null;
      const routeCandidate=buildingRoute&&!['aisle_junction','zone','supermarket','dock','shelf'].includes(n.type),routeMember=indices.length>0;
      const zoneColor=/^#[0-9a-f]{6}$/i.test(n.color||'')?n.color:(n.type==='dock'?'#d19a58':n.type==='supermarket'?'#3fb79d':'#7d90ff');
      const shape=zone?`<polygon class="facility-zone-body" style="--zone-color:${esc(zoneColor)}" points="${zoneShape.map(p=>`${p.x},${p.y}`).join(' ')}"/><text class="facility-zone-label" x="${zoneCenter.x}" y="${zoneCenter.y+4}">${esc(n.name)}</text>`:shelf?`<rect class="facility-shelf-body" x="0" y="0" width="${n.width}" height="${n.height}" rx="3"/><text class="facility-shelf-label" x="${n.width/2}" y="${n.height/2+3}">${esc(n.name)}</text>`:anchor?`<circle class="zone-anchor-node" r="${r}"/><text class="node-label zone-anchor-label" x="${r+8}" y="4">${esc(n.label||'Door')}</text>`:`<circle r="${r}"/><text class="node-number" y="4">${indices[0]|| (special?n.type==='depot'?'T':n.type==='dock'?'D':'S':'')}</text>${special||isCurrent||selectedSet.has(n.id)?`<text class="node-label" x="${r+9}" y="4">${esc(n.name)}</text>`:''}`;
      const resizeHandle=selectedSet.has(n.id)&&!driver&&shelf?`<rect data-handle="resize" class="resize-handle facility-resize-handle" x="${n.width-7}" y="${n.height-7}" width="14" height="14"/>`:'';
      const zoneNodes=selectedSet.has(n.id)&&!driver&&zone?zoneShape.map((p,i)=>`<circle data-zone-node="${i}" class="zone-node-handle" cx="${p.x}" cy="${p.y}" r="7"/>`).join(''):'';
      const hitRadius=anchor?22:n.type==='aisle_junction'?18:0,hit=hitRadius?`<circle class="node-hit" r="${hitRadius}"/>`:'';
      return `<g ${attrs(n.id)} aria-label="${esc(n.name)}${indices.length?`, stops ${indices.join(', ')}`:''}${routeCandidate?', click to add or edit':''}" class="map-node ${special||shelf?'facility':''} ${zone?'facility-zone':''} ${shelf?'facility-shelf':''} ${anchor?'zone-anchor':''} ${n.type==='aisle_junction'?'junction-handle':''} ${selectedSet.has(n.id)?'selected':''} ${isCurrent?'current':''} ${routeCandidate?'route-candidate':''} ${routeMember?'route-member':''} ${overlay==='validation'&&problems.has(n.id)?'invalid':''}" transform="translate(${n.x},${n.y})">${isCurrent?'<circle class="destinationring" r="25"/>':''}${hit}${shape}${resizeHandle}${zoneNodes}${indices.length>1?`<text class="repeat-label" x="-15" y="-20">${indices.join(' / ')}</text>`:''}</g>`;
    }).join('');
    const gridMarkup=options.gridVisible===false?'':`<rect class="floor-grid" x="0" y="0" width="${plan.gridWidth}" height="${plan.gridHeight}" fill="url(#floor-grid)"/>`;
    const reference=referenceVisible&&plan.referenceImage?.dataUrl?`<image class="reference-image" href="${esc(plan.referenceImage.dataUrl)}" x="0" y="0" width="${plan.gridWidth}" height="${plan.gridHeight}" preserveAspectRatio="none"/>`:'';
    this.svg.innerHTML=`<defs><pattern id="floor-grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#29363b" stroke-width=".6"/></pattern><marker id="route-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3" markerHeight="3" orient="auto-start-reverse"><path d="M1 1L9 5L1 9" fill="none" stroke="${esc(color)}" stroke-width="2"/></marker></defs><rect class="floor-base" x="0" y="0" width="${plan.gridWidth}" height="${plan.gridHeight}" rx="8"/>${reference}${gridMarkup}<text class="floor-caption" x="35" y="45">${esc(plan.name.toUpperCase())}</text><g>${lines}</g><g>${rows}</g><g class="press-ports-layer">${portsMarkup}</g><g>${coverage}${routeLines}</g><g>${ns}</g><g id="map-preview" pointer-events="none"></g><g id="simulation-marker" pointer-events="none" hidden><circle r="14" fill="#f9c86a" stroke="#101a20" stroke-width="4"/><text y="4" text-anchor="middle" fill="#101a20" font-size="11" font-weight="800">T</text></g>`;
    this.updateDetail();
    if(ghost)this.preview(ghost);
  }
  preview(markup){const g=this.svg.querySelector('#map-preview');if(g)g.innerHTML=markup;}
  simulation(point){const g=this.svg.querySelector('#simulation-marker');if(g){g.toggleAttribute('hidden',!point);if(point)g.setAttribute('transform',`translate(${point.x},${point.y})`);}}
}
