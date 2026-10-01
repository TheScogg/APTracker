// Shared by Studio, the driver viewer, and server-side publication validation.
export const clone = value => JSON.parse(JSON.stringify(value));
export const uid = prefix => `${prefix}-${crypto.randomUUID()}`;
export const snap = n => Math.round(n / 10) * 10;
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const nodeFor = (plan, id) => plan.nodes.find(n => n.id === id);
export const ZONE_TYPES = new Set(['zone', 'supermarket', 'dock']);
export const isZoneType = type => ZONE_TYPES.has(type);
export function blankPlan(name = 'Factory floor') {
  return { schemaVersion: 1, name, gridWidth: 1450, gridHeight: 820, gridScale: 20, nodes: [], segments: [], pressRows: [], routes: [{ id: uid('route'), name: 'Route 1', color: '#f97352', stops: [], loop: false }] };
}
function endpointId(plan, value) {
  if (typeof value === 'string' && plan.nodes.some(n => n.id === value)) return value;
  if (Number.isInteger(value) && plan.nodes[value]) return plan.nodes[value].id;
  if (value && typeof value === 'object') {
    if (typeof value.id === 'string' && plan.nodes.some(n => n.id === value.id)) return value.id;
    if (Number.isInteger(value.index) && plan.nodes[value.index]) return plan.nodes[value.index].id;
    if (Number.isFinite(value.x) && Number.isFinite(value.y)) {
      const nearest = plan.nodes.reduce((best, node) => {
        const d = distance(node, value);
        return d < best.distance ? { node, distance: d } : best;
      }, { node: null, distance: 28 });
      if (nearest.node) return nearest.node.id;
    }
  }
  return null;
}

function repairSegments(plan) {
  const warnings = [];
  const direction = value => ({
    'two-way': 'two_way', bidirectional: 'two_way', both: 'two_way',
    'one-way': 'one_way_forward', forward: 'one_way_forward', reverse: 'one_way_reverse'
  }[String(value || '').trim().toLowerCase()] || value);
  plan.segments.forEach((segment, index) => {
    const before = { sourceNodeId: segment.sourceNodeId, targetNodeId: segment.targetNodeId, direction: segment.direction, widthMeters: segment.widthMeters, speedLimitKmH: segment.speedLimitKmH };
    segment.sourceNodeId = [segment.sourceNodeId, segment.source, segment.from, segment.fromNodeId, segment.start].map(value => endpointId(plan, value)).find(Boolean) || null;
    segment.targetNodeId = [segment.targetNodeId, segment.target, segment.to, segment.toNodeId, segment.end].map(value => endpointId(plan, value)).find(Boolean) || null;
    segment.direction = direction(segment.direction ?? segment.travelDirection) || 'two_way';
    segment.widthMeters = Number.isFinite(Number(segment.widthMeters)) ? Number(segment.widthMeters) : Number(segment.width) || 3;
    segment.speedLimitKmH = Number.isFinite(Number(segment.speedLimitKmH)) ? Number(segment.speedLimitKmH) : Number(segment.speed) || 6;
    const missingEndpoint = !segment.sourceNodeId || !segment.targetNodeId || segment.sourceNodeId === segment.targetNodeId;
    const invalidShape = !['two_way','one_way_forward','one_way_reverse'].includes(segment.direction) || !(segment.speedLimitKmH > 0 && segment.speedLimitKmH <= 30) || !(segment.widthMeters > 0 && segment.widthMeters <= 20);
    if (missingEndpoint) {
      segment.disabled = true;
      segment.repairState = 'needs_repair';
      warnings.push(`${segment.name || `Aisle ${index + 1}`} has an endpoint that no longer exists. It is excluded from routing.`);
    } else if (invalidShape) {
      // Keep the aisle usable when old exports omitted optional travel fields;
      // publication validation still catches genuinely unsafe values.
      segment.direction = ['two_way','one_way_forward','one_way_reverse'].includes(segment.direction) ? segment.direction : 'two_way';
      segment.widthMeters = segment.widthMeters > 0 && segment.widthMeters <= 20 ? segment.widthMeters : 3;
      segment.speedLimitKmH = segment.speedLimitKmH > 0 && segment.speedLimitKmH <= 30 ? segment.speedLimitKmH : 6;
      warnings.push(`${segment.name || `Aisle ${index + 1}`} used safe defaults for direction, width, or speed.`);
    }
    if (JSON.stringify(before) !== JSON.stringify({ sourceNodeId: segment.sourceNodeId, targetNodeId: segment.targetNodeId, direction: segment.direction, widthMeters: segment.widthMeters, speedLimitKmH: segment.speedLimitKmH }) && !warnings.length) {
      warnings.push(`${segment.name || `Aisle ${index + 1}`} was repaired while opening the workspace.`);
    }
  });
  return warnings;
}

export function normalizePlan(input, options = {}) {
  const p = clone(input?.plan || input);
  if (!p || !Array.isArray(p.nodes) || !Array.isArray(p.segments) || !Array.isArray(p.routes)) throw new Error('Choose a Tugger Studio or original route-editor JSON plan.');
  p.schemaVersion = 1; p.pressRows ||= []; p.gridScale ||= 20;
  if (options.repairSegments) {
    const warnings = repairSegments(p);
    if (warnings.length) p.repairWarnings = [...new Set([...(p.repairWarnings || []), ...warnings])];
  }
  // Older plans may omit user-entered stop fields. Normalize them once so
  // every renderer can safely display imported data.
  p.routes.forEach(r => (r.stops || []).forEach(s => {
    s.operation = String(s.operation || 'Exchange');
    s.instructions = String(s.instructions || '');
    s.dwellTimeSeconds = Number.isFinite(s.dwellTimeSeconds) ? s.dwellTimeSeconds : 60;
  }));
  // Zones are containers; give each one a real graph endpoint so aisles and
  // route stops can connect to a door/access point without using the zone body.
  const zoneAnchorIds = new Map();
  for (const zone of p.nodes.filter(n => isZoneType(n.type))) {
    let anchor = p.nodes.find(n => n.type === 'zone_anchor' && n.parentZoneId === zone.id);
    if (!anchor) {
      const width = Number.isFinite(zone.width) ? zone.width : 0;
      const height = Number.isFinite(zone.height) ? zone.height : 0;
      const x = Math.max(0, Math.min(p.gridWidth, snap(zone.x + width / 2)));
      const y = Math.max(0, Math.min(p.gridHeight, snap(zone.y + height)));
      anchor = { id: uid('anchor'), name: `${zone.name} · Door A`, type: 'zone_anchor', x, y, parentZoneId: zone.id, role: 'door', label: 'Door A' };
      p.nodes.push(anchor);
    }
    zoneAnchorIds.set(zone.id, anchor.id);
  }
  p.segments.forEach(s => {
    if (zoneAnchorIds.has(s.sourceNodeId)) s.sourceNodeId = zoneAnchorIds.get(s.sourceNodeId);
    if (zoneAnchorIds.has(s.targetNodeId)) s.targetNodeId = zoneAnchorIds.get(s.targetNodeId);
  });
  if (options.repairSegments) {
    const loopWarnings = p.segments.filter(s => s.sourceNodeId && s.sourceNodeId === s.targetNodeId && !s.disabled);
    loopWarnings.forEach(s => { s.disabled = true; s.repairState = 'needs_repair'; });
    if (loopWarnings.length) p.repairWarnings = [...new Set([...(p.repairWarnings || []), ...loopWarnings.map(s => `${s.name || 'Aisle'} connects a zone to itself after normalization. It is excluded from routing.`)])];
  }
  p.routes.forEach(r => r.stops?.forEach(s => { if (zoneAnchorIds.has(s.nodeId)) s.nodeId = zoneAnchorIds.get(s.nodeId); }));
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
  const allIds = [...p.nodes,...p.segments,...p.pressRows,...p.routes].map(x=>x?.id);
  if (new Set(allIds).size !== allIds.length || [p.nodes,p.segments,p.pressRows,p.routes].some(list=>!unique(list) || list.some(x=>!x || !id(x.id)))) errors.push('Map IDs must be unique across locations, aisles, rows, and routes.');
  for (const n of p.nodes) {
    if (!coord(n.x) || !coord(n.y) || !text(n.name) || !['press_stop','zone','supermarket','depot','aisle_junction','dock','pickup','dropoff','landmark','zone_anchor','shelf'].includes(n.type)) errors.push('Invalid location coordinates, name, or type.');
    if (isZoneType(n.type) && ((n.width !== undefined && !(n.width > 0 && n.width <= 20000)) || (n.height !== undefined && !(n.height > 0 && n.height <= 20000)) || (n.width !== undefined && n.x + n.width > p.gridWidth) || (n.height !== undefined && n.y + n.height > p.gridHeight))) errors.push('Zone dimensions or floor bounds are invalid.');
    if (isZoneType(n.type) && n.color !== undefined && !/^#[0-9a-f]{6}$/i.test(n.color)) errors.push('Zone color is invalid.');
    if (n.type === 'shelf') {
      const zone = p.nodes.find(z => z.id === n.parentZoneId && isZoneType(z.type));
      if (!zone || !(n.width > 0 && n.width <= 2000) || !(n.height > 0 && n.height <= 2000) || n.x + n.width > zone.x + zone.width || n.y + n.height > zone.y + zone.height || n.x < zone.x || n.y < zone.y) errors.push('Shelf must have valid dimensions and fit inside a dock or supermarket zone.');
    }
  }
  for (const s of p.segments) if (!s.disabled && (!nodeFor(p,s.sourceNodeId) || !nodeFor(p,s.targetNodeId) || s.sourceNodeId===s.targetNodeId || !['two_way','one_way_forward','one_way_reverse'].includes(s.direction) || !(s.speedLimitKmH > 0 && s.speedLimitKmH <= 30) || !(s.widthMeters > 0 && s.widthMeters <= 20))) errors.push('An aisle has invalid endpoints, direction, width, or speed.');
  for (const row of p.pressRows) if (!text(row.name) || !coord(row.x) || !coord(row.y) || row.x + row.width > p.gridWidth || row.y + row.height > p.gridHeight || !(row.width > 0 && row.width <= 2000) || !(row.height > 0 && row.height <= 2000) || !Array.isArray(row.bays) || row.bays.length>100 || row.bays.some(b=>!b || !id(b.id) || !text(b.pressCode))) errors.push('Invalid press row or floor bounds.');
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
export function snapPoint(plan, point, radius = 14, grid = true) {
  let best = grid ? {x:snap(point.x), y:snap(point.y)} : {x:point.x, y:point.y}, d = radius;
  for (const n of plan.nodes) if (distance(n,point)<d) { best={x:n.x,y:n.y}; d=distance(n,point); }
  if (d < radius) return best;
  for (const s of plan.segments) {
    if (s.disabled) continue;
    const a = nodeFor(plan,s.sourceNodeId), b = nodeFor(plan,s.targetNodeId);
    if (!a || !b) continue;
    const p=projectPoint(point,a,b);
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
    if (s.disabled) return [s];
    const a=nodeFor(plan,s.sourceNodeId),b=nodeFor(plan,s.targetNodeId);
    if (!a || !b) return [s];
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
export function findNearestAislePoint(plan, point, maxDistance = 200, grid = true, options = {}) {
  let best = null, bestDist = maxDistance;
  for (const s of plan.segments) {
    if (s.closed || s.disabled || options.excludeServiceSpurs && isPressConnectorSegment(plan, s)) continue;
    const a = nodeFor(plan, s.sourceNodeId), b = nodeFor(plan, s.targetNodeId);
    if (!a || !b) continue;
    const proj = projectPoint(point, a, b);
    const d = distance(point, proj);
    if (d < bestDist) {
      bestDist = d;
      best = { x: grid ? snap(proj.x) : proj.x, y: grid ? snap(proj.y) : proj.y, segment: s, distance: d };
    }
  }
  if (best) {
    const a = nodeFor(plan, best.segment.sourceNodeId), b = nodeFor(plan, best.segment.targetNodeId);
    if (a && distance(best, a) < 14) { best.x = a.x; best.y = a.y; best.node = a; }
    else if (b && distance(best, b) < 14) { best.x = b.x; best.y = b.y; best.node = b; }
  }
  return best;
}

function segmentAxis(plan, segment) {
  const a = nodeFor(plan, segment?.sourceNodeId), b = nodeFor(plan, segment?.targetNodeId);
  if (!a || !b) return null;
  return Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? 'horizontal' : 'vertical';
}

function simplifyPath(points) {
  return points.filter((point, index, list) => index === 0 || distance(point, list[index - 1]) > 0.1);
}

function pathLength(points) {
  return points.slice(1).reduce((sum, point, index) => sum + distance(points[index], point), 0);
}

function isDiagonalSegment(plan, segment) {
  const from = nodeFor(plan, segment?.sourceNodeId), to = nodeFor(plan, segment?.targetNodeId);
  return !!from && !!to && Math.abs(from.x - to.x) > 0.1 && Math.abs(from.y - to.y) > 0.1;
}

export function isPressConnectorSegment(plan, segment) {
  const from = nodeFor(plan, segment?.sourceNodeId), to = nodeFor(plan, segment?.targetNodeId);
  return segment?.kind === 'press_connector' || from?.type === 'press_stop' && to?.type === 'aisle_junction' || from?.type === 'aisle_junction' && to?.type === 'press_stop';
}

/**
 * Build a press-to-aisle connection as orthogonal geometry. A port should
 * attach to the aisle at the port's own row/column whenever the aisle runs in
 * the expected direction. Existing junctions are reused only when they are
 * exactly at the computed attachment point; a nearby junction from another
 * press must not pull the connector diagonally toward it.
 */
export function pressConnectorPath(plan, port, targetPoint) {
  if (!port || !targetPoint) return null;
  let segment = targetPoint.segment;
  if (!segment || !nodeFor(plan, segment.sourceNodeId) || !nodeFor(plan, segment.targetNodeId)) {
    segment = findNearestAislePoint(plan, targetPoint, 12, false)?.segment || null;
  }
  const a = segment && nodeFor(plan, segment.sourceNodeId), b = segment && nodeFor(plan, segment.targetNodeId);
  const projected = a && b ? projectPoint(targetPoint, a, b) : { x: targetPoint.x, y: targetPoint.y };
  if (a && b && Math.abs(a.x - b.x) > 0.1 && Math.abs(a.y - b.y) > 0.1) return { valid: false, reason: 'aisle', points: [port, projected], target: projected, segment };
  const axis = segmentAxis(plan, segment);
  const side = String(port.side || '').toLowerCase();
  const sideAxis = side === 'left' || side === 'right' ? 'horizontal' : side === 'top' || side === 'bottom' ? 'vertical' : null;
  let attach = { x: projected.x, y: projected.y };

  if (axis === 'vertical' && sideAxis === 'horizontal') {
    const minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
    attach = { x: projected.x, y: Math.max(minY, Math.min(maxY, port.y)) };
  } else if (axis === 'horizontal' && sideAxis === 'vertical') {
    const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x);
    attach = { x: Math.max(minX, Math.min(maxX, port.x)), y: projected.y };
  }

  const direct = simplifyPath([port, attach]);
  const directIsOrthogonal = direct.length < 2 || Math.abs(port.x - attach.x) < 0.1 || Math.abs(port.y - attach.y) < 0.1;
  const candidates = directIsOrthogonal ? [direct] : [];
  if (!directIsOrthogonal) {
    const horizontalFirst = simplifyPath([port, { x: attach.x, y: port.y }, attach]);
    const verticalFirst = simplifyPath([port, { x: port.x, y: attach.y }, attach]);
    candidates.push(sideAxis === 'vertical' ? verticalFirst : horizontalFirst, sideAxis === 'vertical' ? horizontalFirst : verticalFirst);
  }
  const valid = candidates
    .filter(points => points.every(point => point.x >= 0 && point.y >= 0 && point.x <= plan.gridWidth && point.y <= plan.gridHeight))
    .filter(points => points.slice(1).every((point, index) => !plan.pressRows.some(row => segmentHitsRow(points[index], point, row))));
  if (!valid.length) return { valid: false, reason: 'row', points: direct, target: attach, segment };
  valid.sort((left, right) => pathLength(left) - pathLength(right));
  return { valid: true, points: valid[0], target: attach, segment };
}

export function ensurePressStop(plan, port) {
  if (!port) return null;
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
  }
  return stopNode;
}
export function connectPressToAisle(plan, port, targetPoint, routeId = null) {
  if (!port || !targetPoint) return null;
  if (port.x < 0 || port.y < 0 || port.x > plan.gridWidth || port.y > plan.gridHeight) throw new Error('This press access point is outside the floor. Move the row inward before connecting it.');
  const connector = pressConnectorPath(plan, port, targetPoint);
  if (!connector?.valid) throw new Error(connector?.reason === 'row' ? 'Cannot connect through a press footprint. Drag to the aisle on this side of the press.' : connector?.reason === 'aisle' ? 'Choose an orthogonal aisle segment to connect this press.' : 'Choose an aisle segment to connect this press.');
  const attachment = connector.target;
  let junction = plan.nodes.find(n => n.type === 'aisle_junction' && distance(n, attachment) < 0.1);
  if (!junction) {
    junction = { id: uid('junction'), name: 'Aisle junction', type: 'aisle_junction', x: attachment.x, y: attachment.y };
    plan.nodes.push(junction);
    splitAtNodes(plan);
  }
  const stopNode = ensurePressStop(plan, port);
  if (plan.segments.some(s => s.sourceNodeId === stopNode.id || s.targetNodeId === stopNode.id)) {
    // Remove existing segments connected to this stop node to prevent orphans
    plan.segments = plan.segments.filter(s => s.sourceNodeId !== stopNode.id && s.targetNodeId !== stopNode.id);
  }
  const path = [stopNode, ...connector.points.slice(1, -1).map(point => {
    const existing = plan.nodes.find(n => n.type === 'aisle_junction' && distance(n, point) < 0.1);
    if (existing) return existing;
    const node = { id: uid('junction'), name: 'Aisle junction', type: 'aisle_junction', x: point.x, y: point.y };
    plan.nodes.push(node);
    return node;
  }), junction];
  const connectorSettings = { name: `${port.pressCode || 'Press'} access`, speedLimitKmH: 6, widthMeters: 3, kind: 'press_connector' };
  path.slice(1).forEach((node, index) => addAisle(plan, path[index], node, connectorSettings));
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

export function repairPressConnector(plan, segmentId) {
  const segment = plan.segments.find(item => item.id === segmentId);
  if (!segment || !isPressConnectorSegment(plan, segment) || !isDiagonalSegment(plan, segment)) return null;

  // A connector can be an L-shaped chain after it has been created. Repair the
  // whole chain from the press stop to the travel aisle, rather than trying to
  // repair just the diagonal leg that happened to be selected.
  const component = [];
  const pending = [segment.id], seen = new Set();
  while (pending.length) {
    const id = pending.pop();
    if (seen.has(id)) continue;
    const current = plan.segments.find(item => item.id === id);
    if (!current || !isPressConnectorSegment(plan, current)) continue;
    seen.add(id);component.push(current);
    const endpoints = [current.sourceNodeId, current.targetNodeId];
    plan.segments.forEach(item => {
      if (!seen.has(item.id) && isPressConnectorSegment(plan, item) && endpoints.some(endpoint => endpoint && (item.sourceNodeId === endpoint || item.targetNodeId === endpoint))) pending.push(item.id);
    });
  }
  const componentIds = new Set(component.map(item => item.id));
  const componentNodeIds = new Set(component.flatMap(item => [item.sourceNodeId, item.targetNodeId]));
  const stop = [...componentNodeIds].map(id => nodeFor(plan, id)).find(node => node?.type === 'press_stop');
  if (!stop) throw new Error('This connector has no press stop to repair.');
  const junctionNodes = [...componentNodeIds].map(id => nodeFor(plan, id)).filter(node => node?.type === 'aisle_junction');
  const junctionCandidates = junctionNodes.flatMap(junction => plan.segments
    .filter(item => !componentIds.has(item.id) && !item.disabled && !isPressConnectorSegment(plan, item) && (item.sourceNodeId === junction.id || item.targetNodeId === junction.id))
    .map(item => ({ junction, segment: item })));
  const junctionCandidate = junctionCandidates.sort((left, right) => {
    const leftFrom = nodeFor(plan, left.segment.sourceNodeId), leftTo = nodeFor(plan, left.segment.targetNodeId);
    const rightFrom = nodeFor(plan, right.segment.sourceNodeId), rightTo = nodeFor(plan, right.segment.targetNodeId);
    return distance(stop, projectPoint(stop, leftFrom, leftTo)) - distance(stop, projectPoint(stop, rightFrom, rightTo));
  })[0];
  const junction = junctionCandidate?.junction;
  const row = stop && plan.pressRows.find(item => item.id === stop.pressId);
  const port = row && getPressPorts(row).find(item => item.side === stop.side && (!stop.bayId || item.bayId === stop.bayId));
  const adjacent = junctionCandidate?.segment;
  if (!stop || !junction || !port || !adjacent) throw new Error('This connector has no adjacent aisle to repair against.');
  const before = clone(plan);
  try {
    plan.segments = plan.segments.filter(item => !componentIds.has(item.id));
    const routeNodeIds = new Set(plan.routes.flatMap(route => route.stops.map(stop => stop.nodeId)));
    plan.nodes = plan.nodes.filter(node => {
      if (!componentNodeIds.has(node.id) || node.id === stop.id || node.id === junction.id || routeNodeIds.has(node.id)) return true;
      return plan.segments.some(item => item.sourceNodeId === node.id || item.targetNodeId === node.id);
    });
    return connectPressToAisle(plan, port, { x: junction.x, y: junction.y, segment: adjacent });
  } catch (error) {
    Object.assign(plan, before);
    throw error;
  }
}

/** Repair every safe legacy diagonal press connector in one undoable batch. */
export function repairPressConnectors(plan) {
  const candidates = plan.segments.filter(segment => isPressConnectorSegment(plan, segment) && isDiagonalSegment(plan, segment)).map(segment => segment.id);
  const repaired = [], skipped = [];
  for (const id of candidates) {
    if (!plan.segments.some(segment => segment.id === id)) continue; // The previous leg belonged to the same repaired chain.
    try {
      if (repairPressConnector(plan, id)) repaired.push(id);
    } catch (error) {
      skipped.push({ id, message: error.message });
    }
  }
  return { repaired, skipped };
}
export function routePath(plan, route) {
  const adjacency=new Map(plan.nodes.map(n=>[n.id,[]]));
  for (const s of plan.segments) {
    if(s.closed || s.disabled) continue;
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
    let cursor=to.nodeId,ids=[cursor],segmentIds=[],lm=0,ls=0;
    while(cursor!==from.nodeId) {const e=prev.get(cursor);if(!e) break;segmentIds.unshift(e.segment);lm+=e.meters;ls+=e.seconds;cursor=e.from;ids.unshift(cursor);}
    legs.push({from:from.id,to:to.id,points:ids.map(id=>nodeFor(plan,id)),segmentIds,meters:lm,seconds:ls});meters+=lm;seconds+=ls;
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
  for (const s of plan.segments) if (s.disabled) problems.push({id:s.id,code:'disabled_segment',message:`${s.name || 'Aisle'} needs repair before publishing.`});
  if(!plan.routes.length) problems.push({message:'Add at least one route.'});
  for(const row of plan.pressRows) {
    if(row.x+row.width>plan.gridWidth || row.y+row.height>plan.gridHeight) problems.push({id:row.id,message:`${row.name} extends outside the floor.`});
    for(const other of plan.pressRows) if(row.id<other.id && overlaps(row,other)) problems.push({id:row.id,message:`${row.name} overlaps ${other.name}.`});
  }
  for(const n of plan.nodes) if(n.x>plan.gridWidth || n.y>plan.gridHeight) problems.push({id:n.id,message:`${n.name} is outside the floor.`});
  for(const s of plan.segments) {
    const from=nodeFor(plan,s.sourceNodeId), to=nodeFor(plan,s.targetNodeId);
    if(isPressConnectorSegment(plan,s) && from && to && isDiagonalSegment(plan,s)) problems.push({id:s.id,code:'press_connector_diagonal',message:`${s.name || 'Press connector'} must use right-angle segments. Redraw or repair this connection.`});
    if(!s.closed && !s.clearanceExempt && from && to && plan.pressRows.some(r=>segmentHitsRow(from,to,r))) problems.push({id:s.id,code:'aisle_footprint',message:`${s.name || 'Aisle'} crosses a press footprint. Mark it as an intentional corridor or redraw it around the row.`});
  }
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
// Route checks include geometry on the chosen path, but exclude unrelated routes.
export function validateRoute(plan, route) {
  if (!route) return [{message:'Choose a route to validate.'}];
  const problems=validatePlan(plan), path=routePath(plan,route);
  const used=new Set(path.legs.flatMap(leg=>leg.segmentIds||[]));
  const visited=new Set(path.legs.flatMap(leg=>leg.points.map(point=>point.id)));
  route.stops.forEach(stop=>visited.add(stop.nodeId));
  return problems.filter(problem=>problem.routeId===route.id || (!problem.routeId && (!problem.id || used.has(problem.id) || visited.has(problem.id))));
}
export function removeItems(plan, ids, options = {}) {
  const set=new Set(ids);
  plan.pressRows.filter(r=>set.has(r.id)).forEach(row=>plan.nodes.filter(n=>n.pressId===row.id).forEach(n=>set.add(n.id)));
  plan.nodes.filter(n => n.parentZoneId && set.has(n.parentZoneId)).forEach(n => set.add(n.id));
  plan.nodes=plan.nodes.filter(n=>!set.has(n.id));plan.pressRows=plan.pressRows.filter(r=>!set.has(r.id));
  plan.segments=plan.segments.filter(s=>!set.has(s.id)&&!set.has(s.sourceNodeId)&&!set.has(s.targetNodeId));
  if (options.removeRouteStops) plan.routes.forEach(r=>{r.stops=r.stops.filter(s=>!set.has(s.nodeId));r.stops.forEach((s,i)=>s.stopSequence=i+1);});
}

export function syncPressStops(plan, rowId) {
  const row = plan.pressRows.find(r=>r.id === rowId);
  if (!row) return;
  getPressPorts(row).forEach(port => {
    const stop = plan.nodes.find(n => n.type === 'press_stop' && n.pressId === row.id && n.bayId === port.bayId && n.side === port.side);
    if (stop) { stop.x = port.x; stop.y = port.y; stop.name = `${port.pressCode || 'Press'} · ${port.label}`; }
  });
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
