// Shared by Studio, the driver viewer, and server-side publication validation.
export const clone = value => JSON.parse(JSON.stringify(value));
export const uid = prefix => `${prefix}-${crypto.randomUUID()}`;
export const snap = n => Math.round(n / 10) * 10;
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const nodeFor = (plan, id) => plan.nodes.find(n => n.id === id);
export function blankPlan(name = 'Factory floor') {
  return { schemaVersion: 1, name, gridWidth: 1450, gridHeight: 820, gridScale: 20, nodes: [], segments: [], pressRows: [], routes: [{ id: uid('route'), name: 'Route 1', color: '#f97352', stops: [], loop: false }] };
}
export function normalizePlan(input) {
  const p = clone(input?.plan || input);
  if (!p || !Array.isArray(p.nodes) || !Array.isArray(p.segments) || !Array.isArray(p.routes)) throw new Error('Choose a Tugger Studio or original route-editor JSON plan.');
  p.schemaVersion = 1; p.pressRows ||= []; p.gridScale ||= 20;
  const errors = structureErrors(p);
  if (errors.length) throw new Error(errors[0]);
  p.routes.forEach(r => { r.loop ??= false; r.stops.sort((a,b) => (a.stopSequence || 0) - (b.stopSequence || 0)); });
  return p;
}
export function structureErrors(p) {
  const errors = [];
  if (!p || !Array.isArray(p.nodes) || !Array.isArray(p.segments) || !Array.isArray(p.routes) || !Array.isArray(p.pressRows)) return ['Invalid map structure.'];
  if (p.nodes.length > 500 || p.segments.length > 1200 || p.pressRows.length > 250 || p.routes.length > 30) return ['Map exceeds supported size (500 locations, 1,200 aisles, 250 rows, 30 routes).'];
  const text = v => typeof v === 'string' && v.length <= 2000;
  const id = v => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v);
  const coord = v => Number.isFinite(v) && v >= 0 && v <= 20000;
  const unique = arr => new Set(arr.map(x => x?.id)).size === arr.length;
  if ([p.nodes,p.segments,p.pressRows,p.routes].some(list=>list.some(x=>!x || typeof x!=='object'))) return ['Invalid map item.'];
  if (!text(p.name) || ![p.gridWidth,p.gridHeight,p.gridScale].every(v=>Number.isFinite(v) && v > 0 && v <= 20000)) errors.push('Map name, size, or scale is invalid.');
  for (const list of [p.nodes,p.segments,p.pressRows,p.routes]) if (!unique(list) || list.some(x=>!x || !id(x.id))) errors.push('Map IDs must be unique and valid.');
  for (const n of p.nodes) if (!coord(n.x) || !coord(n.y) || !text(n.name) || !['press_stop','supermarket','depot','aisle_junction','dock','pickup','dropoff','landmark'].includes(n.type)) errors.push('Invalid location coordinates, name, or type.');
  for (const s of p.segments) if (!nodeFor(p,s.sourceNodeId) || !nodeFor(p,s.targetNodeId) || s.sourceNodeId===s.targetNodeId || !['two_way','one_way_forward','one_way_reverse'].includes(s.direction) || !(s.speedLimitKmH > 0 && s.speedLimitKmH <= 30) || !(s.widthMeters > 0 && s.widthMeters <= 20)) errors.push('An aisle has invalid endpoints, direction, width, or speed.');
  for (const row of p.pressRows) if (!text(row.name) || !coord(row.x) || !coord(row.y) || !(row.width > 0 && row.width <= 2000) || !(row.height > 0 && row.height <= 2000) || !Array.isArray(row.bays) || row.bays.length>100 || row.bays.some(b=>!b || !id(b.id) || !text(b.pressCode))) errors.push('Invalid press row.');
  for (const r of p.routes) {
    if (!text(r.name) || !/^#[0-9a-f]{6}$/i.test(r.color) || !Array.isArray(r.stops) || r.stops.length > 150) { errors.push('Invalid route name, color, or stop count.'); continue; }
    if (r.stops.some(s=>!s || typeof s!=='object')) { errors.push('Invalid route stop.'); continue; }
    if (!unique(r.stops)) errors.push('Stop IDs must be unique within a route.');
    for (const s of r.stops) if (!id(s.id) || !id(s.nodeId) || !text(s.instructions || '') || !text(s.operation || '') || !Number.isFinite(s.dwellTimeSeconds) || s.dwellTimeSeconds < 0 || s.dwellTimeSeconds > 7200) errors.push('Invalid stop instructions or dwell time.');
  }
  return errors;
}
export function projectPoint(p, a, b) {
  const l2 = (b.x-a.x)**2 + (b.y-a.y)**2;
  const t = l2 ? Math.max(0,Math.min(1,((p.x-a.x)*(b.x-a.x)+(p.y-a.y)*(b.y-a.y))/l2)) : 0;
  return { x:a.x+t*(b.x-a.x), y:a.y+t*(b.y-a.y), t };
}
export function snapPoint(plan, point, radius = 14) {
  let best = {x:snap(point.x), y:snap(point.y)}, d = radius;
  for (const n of plan.nodes) if (distance(n,point)<d) { best={x:n.x,y:n.y}; d=distance(n,point); }
  if (d < radius) return best;
  for (const s of plan.segments) {
    const p=projectPoint(point,nodeFor(plan,s.sourceNodeId),nodeFor(plan,s.targetNodeId));
    if (distance(p,point)<d) { best={x:p.x,y:p.y}; d=distance(p,point); }
  }
  return best;
}
function ensureNode(plan, point) {
  let n=plan.nodes.find(n=>distance(n,point)<0.1);
  if (!n) { n={id:uid('junction'),name:'Aisle junction',type:'aisle_junction',x:point.x,y:point.y}; plan.nodes.push(n); }
  return n;
}
function intersection(a,b,c,d) {
  const den=(b.x-a.x)*(d.y-c.y)-(b.y-a.y)*(d.x-c.x);
  if (Math.abs(den)<0.0001) return null;
  const t=((c.x-a.x)*(d.y-c.y)-(c.y-a.y)*(d.x-c.x))/den;
  const u=((c.x-a.x)*(b.y-a.y)-(c.y-a.y)*(b.x-a.x))/den;
  return t>=0 && t<=1 && u>=0 && u<=1 ? {x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y)} : null;
}
export function splitAtNodes(plan) {
  plan.segments=plan.segments.flatMap(s=>{
    const a=nodeFor(plan,s.sourceNodeId),b=nodeFor(plan,s.targetNodeId);
    const ns=plan.nodes.filter(n=>distance(n,projectPoint(n,a,b))<0.1).sort((x,y)=>distance(a,x)-distance(a,y));
    return ns.slice(1).map((n,i)=>({...s,id:i===0?s.id:uid('aisle'),sourceNodeId:ns[i].id,targetNodeId:n.id}));
  });
}
export function addAisle(plan, start, end, settings = {}) {
  if (distance(start,end)<1) return;
  const a=ensureNode(plan,start), b=ensureNode(plan,end);
  for (const s of [...plan.segments]) {
    const p=intersection(a,b,nodeFor(plan,s.sourceNodeId),nodeFor(plan,s.targetNodeId));
    if (p) ensureNode(plan,p);
  }
  plan.segments.push({id:uid('aisle'),name:'Travel aisle',sourceNodeId:a.id,targetNodeId:b.id,direction:'two_way',widthMeters:3,speedLimitKmH:6,...settings});
  splitAtNodes(plan);
  const seen=new Set();
  plan.segments=plan.segments.filter(s=> { const k=[s.sourceNodeId,s.targetNodeId].sort().join('|'); if(seen.has(k)) return false;seen.add(k);return true; });
}
export function getPressPorts(row) {
  if (!row || !Array.isArray(row.bays) || !row.bays.length) return [];
  const horizontal = row.width > row.height, count = row.bays.length;
  const step = (horizontal ? row.width : row.height) / count;
  const ports = [];
  row.bays.forEach((bay, i) => {
    const code = bay.pressCode || `P-${i+1}`;
    if (horizontal) {
      const bx = row.x + step * i;
      const midX = snap(bx + step / 2);
      const midY = snap(row.y + row.height / 2);
      ports.push(
        { id: `${row.id}-${bay.id}-top`, pressId: row.id, bayId: bay.id, pressCode: code, side: 'top', label: 'North', x: midX, y: Math.min(row.y - 6, snap(row.y - 10)), normal: { x: 0, y: -1 } },
        { id: `${row.id}-${bay.id}-bottom`, pressId: row.id, bayId: bay.id, pressCode: code, side: 'bottom', label: 'South', x: midX, y: Math.max(row.y + row.height + 6, snap(row.y + row.height + 10)), normal: { x: 0, y: 1 } }
      );
      if (i === 0) {
        ports.push({ id: `${row.id}-${bay.id}-left`, pressId: row.id, bayId: bay.id, pressCode: code, side: 'left', label: 'West', x: Math.min(row.x - 6, snap(row.x - 10)), y: midY, normal: { x: -1, y: 0 } });
      }
      if (i === count - 1) {
        ports.push({ id: `${row.id}-${bay.id}-right`, pressId: row.id, bayId: bay.id, pressCode: code, side: 'right', label: 'East', x: Math.max(row.x + row.width + 6, snap(row.x + row.width + 10)), y: midY, normal: { x: 1, y: 0 } });
      }
    } else {
      const by = row.y + step * i;
      const midX = snap(row.x + row.width / 2);
      const midY = snap(by + step / 2);
      ports.push(
        { id: `${row.id}-${bay.id}-left`, pressId: row.id, bayId: bay.id, pressCode: code, side: 'left', label: 'West', x: Math.min(row.x - 6, snap(row.x - 10)), y: midY, normal: { x: -1, y: 0 } },
        { id: `${row.id}-${bay.id}-right`, pressId: row.id, bayId: bay.id, pressCode: code, side: 'right', label: 'East', x: Math.max(row.x + row.width + 6, snap(row.x + row.width + 10)), y: midY, normal: { x: 1, y: 0 } }
      );
      if (i === 0) {
        ports.push({ id: `${row.id}-${bay.id}-top`, pressId: row.id, bayId: bay.id, pressCode: code, side: 'top', label: 'North', x: midX, y: Math.min(row.y - 6, snap(row.y - 10)), normal: { x: 0, y: -1 } });
      }
      if (i === count - 1) {
        ports.push({ id: `${row.id}-${bay.id}-bottom`, pressId: row.id, bayId: bay.id, pressCode: code, side: 'bottom', label: 'South', x: midX, y: Math.max(row.y + row.height + 6, snap(row.y + row.height + 10)), normal: { x: 0, y: 1 } });
      }
    }
  });
  return ports;
}
export function findNearestAislePoint(plan, point, maxDistance = 200) {
  let best = null, bestDist = maxDistance;
  for (const s of plan.segments) {
    if (s.closed) continue;
    const a = nodeFor(plan, s.sourceNodeId), b = nodeFor(plan, s.targetNodeId);
    if (!a || !b) continue;
    const proj = projectPoint(point, a, b);
    const d = distance(point, proj);
    if (d < bestDist) {
      bestDist = d;
      best = { x: snap(proj.x), y: snap(proj.y), segment: s, distance: d };
    }
  }
  if (best) {
    const a = nodeFor(plan, best.segment.sourceNodeId), b = nodeFor(plan, best.segment.targetNodeId);
    if (a && distance(best, a) < 14) { best.x = a.x; best.y = a.y; best.node = a; }
    else if (b && distance(best, b) < 14) { best.x = b.x; best.y = b.y; best.node = b; }
  }
  return best;
}
export function connectPressToAisle(plan, port, targetPoint, routeId) {
  if (!port || !targetPoint) return null;
  let junction = plan.nodes.find(n => distance(n, targetPoint) < 8);
  if (!junction) {
    junction = { id: uid('junction'), name: 'Aisle junction', type: 'aisle_junction', x: snap(targetPoint.x), y: snap(targetPoint.y) };
    plan.nodes.push(junction);
    splitAtNodes(plan);
  }
  let stopNode = plan.nodes.find(n => n.type === 'press_stop' && ((n.pressId && n.pressId === port.pressId && n.side === port.side && (!port.bayId || n.bayId === port.bayId)) || distance(n, port) < 10));
  if (!stopNode) {
    stopNode = {
      id: uid('stop'),
      name: `${port.pressCode || 'Press'} · ${port.label}`,
      type: 'press_stop',
      x: port.x,
      y: port.y,
      pressId: port.pressId,
      bayId: port.bayId,
      side: port.side
    };
    plan.nodes.push(stopNode);
  } else {
    // Remove existing segments connected to this stop node to prevent orphans
    plan.segments = plan.segments.filter(s => s.sourceNodeId !== stopNode.id && s.targetNodeId !== stopNode.id);
  }
  addAisle(plan, stopNode, junction, { name: `${port.pressCode || 'Press'} access`, speedLimitKmH: 6, widthMeters: 3 });
  let visit = null;
  if (routeId) {
    const r = plan.routes.find(x => x.id === routeId) || plan.routes[0];
    if (r) {
      visit = r.stops.find(s => s.nodeId === stopNode.id);
      if (!visit) {
        visit = {
          id: uid('visit'),
          nodeId: stopNode.id,
          stopSequence: r.stops.length + 1,
          dwellTimeSeconds: 60,
          operation: 'Exchange',
          instructions: `Exchange totes at ${stopNode.name}.`
        };
        r.stops.push(visit);
      }
    }
  }
  return { stopNode, junction, visit };
}
export function routePath(plan, route) {
  const adjacency=new Map(plan.nodes.map(n=>[n.id,[]]));
  for (const s of plan.segments) {
    if(s.closed) continue;
    const a=nodeFor(plan,s.sourceNodeId),b=nodeFor(plan,s.targetNodeId); if(!a || !b) continue;
    const meters=distance(a,b)/plan.gridScale, seconds=meters/(s.speedLimitKmH/3.6);
    if(s.direction!=='one_way_reverse') adjacency.get(a.id).push({to:b.id,meters,seconds,segment:s.id});
    if(s.direction!=='one_way_forward') adjacency.get(b.id).push({to:a.id,meters,seconds,segment:s.id});
  }
  const legs=[], problems=[]; let meters=0,seconds=0;
  const stops=route?.stops || [], pairs=stops.slice(1).map((s,i)=>[stops[i],s]);
  if(route?.loop && stops.length>1) pairs.push([stops.at(-1),stops[0]]);
  for(const [from,to] of pairs) {
    if(!nodeFor(plan,from.nodeId) || !nodeFor(plan,to.nodeId)) { problems.push({id:to.nodeId,message:'A route stop location is missing.'});legs.push({from:from.id,to:to.id,points:[],meters:0,seconds:0});continue; }
    const costs=new Map([[from.nodeId,0]]),prev=new Map(),pending=new Set(adjacency.keys());
    while(pending.size) {
      let current=null,best=Infinity;
      for(const id of pending) if((costs.get(id)??Infinity)<best) { current=id;best=costs.get(id); }
      if(current===null || current===to.nodeId) break;
      pending.delete(current);
      for(const edge of adjacency.get(current)||[]) if(best+edge.seconds<(costs.get(edge.to)??Infinity)) { costs.set(edge.to,best+edge.seconds);prev.set(edge.to,{from:current,...edge}); }
    }
    if(!costs.has(to.nodeId)) {problems.push({id:to.nodeId,message:`No permitted path to ${nodeFor(plan,to.nodeId)?.name || 'missing stop'}.`});legs.push({from:from.id,to:to.id,points:[],meters:0,seconds:0});continue;}
    let cursor=to.nodeId,ids=[cursor],lm=0,ls=0;
    while(cursor!==from.nodeId) {const e=prev.get(cursor);if(!e) break;lm+=e.meters;ls+=e.seconds;cursor=e.from;ids.unshift(cursor);}
    legs.push({from:from.id,to:to.id,points:ids.map(id=>nodeFor(plan,id)),meters:lm,seconds:ls});meters+=lm;seconds+=ls;
  }
  const dwell=stops.reduce((n,s)=>n+s.dwellTimeSeconds,0);
  return {legs,problems,meters,seconds,dwell,totalSeconds:seconds+dwell};
}
export function overlaps(row, other) { return row.x < other.x+other.width && row.x+row.width > other.x && row.y < other.y+other.height && row.y+row.height > other.y; }
export function segmentHitsRow(a,b,row,padding=0) {
  // Apply a vehicle turning clearance of 1.5 drawing units to prevent tight routes
  padding = padding || 1.5;
  const r={x:row.x-padding,y:row.y-padding,width:row.width+padding*2,height:row.height+padding*2};
  const inside=p=>p.x>r.x && p.x<r.x+r.width && p.y>r.y && p.y<r.y+r.height;
  if(inside(a)||inside(b)) return true;
  const corners=[{x:r.x,y:r.y},{x:r.x+r.width,y:r.y},{x:r.x+r.width,y:r.y+r.height},{x:r.x,y:r.y+r.height}];
  return corners.some((c,i)=>intersection(a,b,c,corners[(i+1)%4]));
}
export function validatePlan(plan) {
  const problems=structureErrors(plan).map(message=>({message}));if(problems.length) return problems;
  if(!plan.routes.length) problems.push({message:'Add at least one route.'});
  for(const row of plan.pressRows) {
    if(row.x+row.width>plan.gridWidth || row.y+row.height>plan.gridHeight) problems.push({id:row.id,message:`${row.name} extends outside the floor.`});
    for(const other of plan.pressRows) if(row.id<other.id && overlaps(row,other)) problems.push({id:row.id,message:`${row.name} overlaps ${other.name}.`});
  }
  for(const n of plan.nodes) if(n.x>plan.gridWidth || n.y>plan.gridHeight) problems.push({id:n.id,message:`${n.name} is outside the floor.`});
  for(const s of plan.segments) if(!s.closed && plan.pressRows.some(r=>segmentHitsRow(nodeFor(plan,s.sourceNodeId),nodeFor(plan,s.targetNodeId),r))) problems.push({id:s.id,message:`${s.name || 'Aisle'} crosses a press footprint.`});
  for(const r of plan.routes) {
    if(!r.name.trim() || r.stops.length<2) problems.push({routeId:r.id,message:`${r.name || 'Route'} needs a name and at least two stops.`});
    for(const s of r.stops) {
      if(!nodeFor(plan,s.nodeId)) problems.push({routeId:r.id,message:`${r.name}: a stop location was removed.`});
      if(!s.instructions?.trim()) problems.push({id:s.nodeId,routeId:r.id,message:`Add driver instructions for ${nodeFor(plan,s.nodeId)?.name || 'missing stop'}.`});
    }
    problems.push(...routePath(plan,r).problems.map(p=>({...p,routeId:r.id})));
  }
  return problems;
}
export function removeItems(plan, ids) {
  const set=new Set(ids);
  plan.nodes=plan.nodes.filter(n=>!set.has(n.id));plan.pressRows=plan.pressRows.filter(r=>!set.has(r.id));
  plan.segments=plan.segments.filter(s=>!set.has(s.id)&&!set.has(s.sourceNodeId)&&!set.has(s.targetNodeId));
  // Keep dangling route references visible to validation; never silently drop work instructions.
}
export function timeline(plan, route) {
  const path=routePath(plan,route),items=[];
  route.stops.forEach((s,i)=>{
    const n=nodeFor(plan,s.nodeId);if(n) items.push({a:n,b:n,seconds:s.dwellTimeSeconds,label:n.name});
    const leg=path.legs[i];if(leg) leg.points.slice(1).forEach((b,j)=>{const a=leg.points[j];items.push({a,b,seconds:leg.meters?leg.seconds*(distance(a,b)/plan.gridScale)/leg.meters:0,label:'Travel'});});
  });return items;
}
export function simulationPoint(items, elapsed) {
  for(const item of items) {if(elapsed<=item.seconds) {const t=item.seconds?elapsed/item.seconds:0;return {x:item.a.x+(item.b.x-item.a.x)*t,y:item.a.y+(item.b.y-item.a.y)*t,label:item.label};} elapsed-=item.seconds;}
  const last=items.at(-1);return last?{...last.b,label:'Route complete'}:null;
}
