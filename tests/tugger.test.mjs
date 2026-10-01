import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {blankPlan,addAisle,clone,normalizePlan,routePath,validatePlan,removeItems,simulationPoint,timeline,structureErrors,getPressPorts,findNearestAislePoint,pressConnectorPath,connectPressToAisle,repairPressConnector,repairPressConnectors,ensurePressStop,segmentHitsRow,splitAtNodes} from '../js/tugger/model.mjs';
import {handleTuggerRequest} from '../server/tugger-api.mjs';
function fixture(){
  const p=blankPlan('Test factory');p.gridScale=10;
  addAisle(p,{x:100,y:100},{x:300,y:100});
  p.nodes.forEach((n,i)=>{n.type='pickup';n.name=`Stop ${i+1}`;});
  p.routes[0].stops=p.nodes.map((n,i)=>({id:`visit-${i}`,nodeId:n.id,stopSequence:i+1,instructions:'Exchange full and empty totes.',operation:'Exchange',dwellTimeSeconds:30}));
  return p;
}
test('drawn aisle intersections create a connected junction and preserve one-way restrictions',()=>{
  const p=blankPlan();addAisle(p,{x:100,y:100},{x:300,y:100},{direction:'one_way_forward'});addAisle(p,{x:200,y:50},{x:200,y:150});
  assert.equal(p.nodes.filter(n=>n.x===200&&n.y===100).length,1);assert.equal(p.segments.length,4);
  const start=p.nodes.find(n=>n.x===200&&n.y===150),left=p.nodes.find(n=>n.x===100),right=p.nodes.find(n=>n.x===300);
  const r={stops:[{id:'a',nodeId:start.id,dwellTimeSeconds:0},{id:'b',nodeId:right.id,dwellTimeSeconds:0}]};
  assert.equal(routePath(p,r).problems.length,0);r.stops[1].nodeId=left.id;assert.equal(routePath(p,r).problems.length,1);
});
test('endpoint and overlapping aisle drawing do not duplicate nodes or edges',()=>{
  const p=blankPlan();addAisle(p,{x:100,y:100},{x:300,y:100});addAisle(p,{x:200,y:100},{x:400,y:100});
  assert.equal(p.nodes.length,4);assert.equal(p.segments.length,3);
  addAisle(p,{x:100,y:100},{x:300,y:100});assert.equal(p.segments.length,3);
});
test('closed aisles cannot route; loops validate the return leg',()=>{
  const p=fixture(),r=p.routes[0];assert.equal(validatePlan(p).length,0);
  p.segments[0].direction='one_way_forward';r.loop=true;assert.equal(routePath(p,r).problems.length,1);
  r.loop=false;p.segments[0].closed=true;assert.equal(routePath(p,r).problems.length,1);
});
test('removing locations preserves dangling stops and produces actionable validation',()=>{
  const p=fixture();removeItems(p,[p.nodes[0].id]);assert.equal(p.routes[0].stops.length,2);assert.ok(validatePlan(p).some(p=>p.message.includes('removed')));assert.equal(routePath(p,p.routes[0]).legs[0].points.length,0);
});
test('publication rejects aisles crossing press footprints and missing instructions',()=>{
  const p=fixture();p.pressRows=[{id:'machine',name:'Press',x:180,y:80,width:40,height:40,bays:[]}];p.routes[0].stops[0].instructions='';
  const issues=validatePlan(p);assert.ok(issues.some(x=>x.message.includes('footprint')));assert.ok(issues.some(x=>x.message.includes('instructions')));
});
test('time estimates and simulation include dwell before travel',()=>{
  const p=fixture(),r=p.routes[0],path=routePath(p,r);assert.equal(path.meters,20);assert.equal(path.dwell,60);assert.equal(path.totalSeconds,72);
  const items=timeline(p,r);assert.equal(simulationPoint(items,15).x,100);assert.equal(simulationPoint(items,36).x,200);assert.equal(simulationPoint(items,71).x,300);
});
test('original bundled plan imports both routes and every repeated visit without DOM assumptions',()=>{
  const p=normalizePlan(JSON.parse(fs.readFileSync(new URL('../js/tugger/example-plan.json',import.meta.url))));assert.equal(p.routes.length,2);assert.equal(p.routes[0].stops.length,23);assert.equal(routePath(p,p.routes[0]).legs.length,22);assert.equal(routePath(p,p.routes[0]).problems.length,0);
});
test('malformed imports fail before replacing the draft',()=>{
  for(const bad of [null,{}, {...fixture(),nodes:[null]}, {...fixture(),routes:[{id:'r',stops:[null]}]}, {...fixture(),gridScale:-1}])assert.throws(()=>normalizePlan(bad));
  const bad=fixture();bad.nodes[0].x=Infinity;assert.ok(structureErrors(bad).length);
});
test('repair mode opens legacy aisles and keeps irreparable edges visible for cleanup',()=>{
  const p=fixture();
  p.segments[0].sourceNodeId='legacy-start';
  p.segments[0].source={x:100,y:100};
  delete p.segments[0].direction;
  delete p.segments[0].widthMeters;
  delete p.segments[0].speedLimitKmH;
  const repaired=normalizePlan(p,{repairSegments:true});
  assert.equal(repaired.segments[0].sourceNodeId,p.nodes[0].id);
  assert.equal(repaired.segments[0].direction,'two_way');
  assert.equal(repaired.segments[0].widthMeters,3);
  assert.equal(repaired.segments[0].speedLimitKmH,6);
  assert.ok(repaired.repairWarnings.length);
  const broken=clone(fixture());broken.segments[0].sourceNodeId='missing';
  const opened=normalizePlan(broken,{repairSegments:true});
  assert.equal(opened.segments[0].disabled,true);
  assert.ok(validatePlan(opened).some(problem=>problem.message.includes('needs repair')));
});
function database(){
  const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON; CREATE TABLE plants(plant_id TEXT PRIMARY KEY); CREATE TABLE plant_members(plant_id TEXT,uid TEXT,role TEXT,is_active INTEGER); INSERT INTO plants VALUES (\'a\'),(\'b\'); INSERT INTO plant_members VALUES (\'a\',\'admin\',\'admin\',1),(\'a\',\'driver\',\'viewer\',1),(\'a\',\'inactive\',\'admin\',0);');
  sql.exec(fs.readFileSync(new URL('../docs/migrations/2026-09-21-tugger.sql',import.meta.url),'utf8'));
  return {sql,prepare(query){return {bind(...args){return {async first(){return sql.prepare(query).get(...args)||null;},async run(){return sql.prepare(query).run(...args);}};}};}};
}
async function call(db,user,resource,method='GET',body,plant='a'){
  const req=new Request(`https://example.com/api/plants/${plant}/tugger/${resource}`,{method,body:body===undefined?undefined:JSON.stringify(body),headers:{'Content-Type':'application/json'}});
  const response=await handleTuggerRequest(req,db,{uid:user},plant,resource);return {status:response.status,body:await response.json()};
}
test('D1 enforces active membership, plant isolation and admin-only draft/publication access',async()=>{
  const db=database();
  for(const user of ['driver','inactive','unknown']) assert.equal((await call(db,user,'draft')).status,403);
  assert.equal((await call(db,'admin','draft','GET',undefined,'b')).status,403);
  assert.equal((await call(db,'driver','published')).status,200);
  assert.equal((await call(db,'driver','publish','POST',{version:1})).status,403);db.sql.close();
});
test('optimistic draft writes reject stale versions and publication keeps an immutable snapshot',async()=>{
  const db=database(),p=fixture();
  assert.equal((await call(db,'admin','draft','PUT',{version:9,plan:p})).status,409);
  assert.equal((await call(db,'admin','draft','PUT',{version:0,plan:p})).body.version,1);
  assert.equal((await call(db,'admin','draft','PUT',{version:0,plan:p})).status,409);
  assert.equal((await call(db,'admin','publish','POST',{version:1})).body.revision,1);
  p.name='New draft';assert.equal((await call(db,'admin','draft','PUT',{version:1,plan:p})).body.version,2);
  assert.equal((await call(db,'driver','published')).body.published.plan.name,'Test factory');
  assert.equal((await call(db,'admin','publish','POST',{version:1})).status,409);
  assert.equal((await call(db,'admin','publish','POST',{version:2})).body.revision,2);
  assert.equal((await call(db,'admin','publish','POST',{version:2})).status,200);db.sql.close();
});
test('invalid draft can be saved for repair but cannot publish',async()=>{
  const db=database(),p=fixture();p.routes[0].stops[0].instructions='';
  assert.equal((await call(db,'admin','draft','PUT',{version:0,plan:p})).status,200);assert.equal((await call(db,'admin','publish','POST',{version:1})).status,422);
  assert.equal((await call(db,'driver','published')).body.published,null);db.sql.close();
});
test('server publication rejects legacy diagonal press connectors with a repairable blocker',async()=>{
  const db=database(),p=blankPlan('Diagonal');
  p.nodes.push({id:'press-stop',name:'4-6 · West',type:'press_stop',x:100,y:100},{id:'junction',name:'Aisle junction',type:'aisle_junction',x:160,y:140});
  p.segments.push({id:'legacy-connector',name:'4-6 access',sourceNodeId:'press-stop',targetNodeId:'junction',direction:'two_way',widthMeters:3,speedLimitKmH:6});
  p.routes[0].stops=[{id:'a',nodeId:'press-stop',stopSequence:1,dwellTimeSeconds:0,instructions:'Start',operation:'Pickup'},{id:'b',nodeId:'junction',stopSequence:2,dwellTimeSeconds:0,instructions:'Finish',operation:'Drop off'}];
  assert.equal((await call(db,'admin','draft','PUT',{version:0,plan:p})).status,200);
  const response=await call(db,'admin','publish','POST',{version:1});
  assert.equal(response.status,422);
  assert.ok(response.body.problems.some(problem=>problem.code==='press_connector_diagonal'));
  db.sql.close();
});
test('run events deduplicate retries and verify revision/route/stop ownership',async()=>{
  const db=database(),p=fixture();await call(db,'admin','draft','PUT',{version:0,plan:p});await call(db,'admin','publish','POST',{version:1});
  const event={id:'event-1',runId:'run-1',revision:1,routeId:p.routes[0].id,stopId:p.routes[0].stops[0].id,type:'complete',note:''};
  assert.equal((await call(db,'driver','events','POST',event)).status,200);assert.equal((await call(db,'driver','events','POST',event)).status,200);assert.equal(db.sql.prepare('SELECT count(*) AS n FROM tugger_run_events').get().n,1);
  assert.equal((await call(db,'driver','events','POST',{...event,id:'event-2',stopId:'unknown'})).status,400);
  assert.equal((await call(db,'driver','events','POST',{...event,revision:999})).status,400);
  assert.equal((await call(db,'driver','events','POST',event,'b')).status,403);db.sql.close();
});
test('press side ports generate accessible connection nodes on each side', () => {
  const singlePress = { id: 'p1', name: 'Press 1', x: 200, y: 200, width: 80, height: 60, bays: [{ id: 'b1', pressCode: 'P-1' }] };
  const ports = getPressPorts(singlePress);
  assert.equal(ports.length, 4);
  const sides = ports.map(p => p.side);
  assert.ok(sides.includes('top') && sides.includes('bottom') && sides.includes('left') && sides.includes('right'));
  // Ensure ports are strictly outside the press footprint
  assert.ok(ports.find(p => p.side === 'top').y < singlePress.y);
  assert.ok(ports.find(p => p.side === 'bottom').y > singlePress.y + singlePress.height);
  assert.ok(ports.find(p => p.side === 'left').x < singlePress.x);
  assert.ok(ports.find(p => p.side === 'right').x > singlePress.x + singlePress.width);

  // Multi-bay vertical row
  const row = { id: 'r1', name: 'Line 1', x: 500, y: 200, width: 80, height: 240, bays: [{ id: 'b1', pressCode: '1-1' }, { id: 'b2', pressCode: '1-2' }] };
  const rowPorts = getPressPorts(row);
  assert.equal(rowPorts.length, 6); // 2 left, 2 right, 1 top, 1 bottom
  assert.equal(getPressPorts({ bays: [] }).length, 0); // Barrier has no ports
});
test('connecting a press side node to an adjacent aisle builds the route stop and valid path', () => {
  const p = blankPlan('Factory');
  p.gridScale = 10;
  // Main aisle running vertically at x = 400
  addAisle(p, { x: 400, y: 100 }, { x: 400, y: 500 });
  const depot = { id: 'depot', name: 'Depot', type: 'depot', x: 400, y: 100 };
  p.nodes.push(depot);
  p.routes[0].stops.push({ id: 's0', nodeId: depot.id, stopSequence: 1, dwellTimeSeconds: 30, instructions: 'Start run', operation: 'Pickup' });

  // Press placed to the left of the aisle at x = 280..360, y = 200..260
  const press = { id: 'press-1', name: 'Press 1', x: 280, y: 200, width: 80, height: 60, bays: [{ id: 'b1', pressCode: 'P-101' }] };
  p.pressRows.push(press);

  const ports = getPressPorts(press);
  const rightPort = ports.find(pt => pt.side === 'right');
  assert.ok(rightPort);

  // Find nearest aisle point from this port
  const nearest = findNearestAislePoint(p, rightPort);
  assert.ok(nearest);
  assert.equal(nearest.x, 400);

  // Verify footprint collision helper works
  assert.equal(segmentHitsRow(rightPort, nearest, press), false);
  const leftPort = ports.find(pt => pt.side === 'left');
  assert.equal(segmentHitsRow(leftPort, nearest, press), true); // Cannot drag across press

  // Connect right port to aisle and add to route
  const result = connectPressToAisle(p, rightPort, nearest, p.routes[0].id);
  assert.ok(result.stopNode);
  assert.ok(result.junction);
  assert.ok(result.visit);
  assert.equal(result.stopNode.type, 'press_stop');
  assert.equal(result.stopNode.side, 'right');
  assert.equal(p.routes[0].stops.length, 2);
  assert.equal(p.routes[0].stops[1].nodeId, result.stopNode.id);

  // Verify route path reaches the newly connected press stop
  const path = routePath(p, p.routes[0]);
  assert.equal(path.problems.length, 0);
  assert.equal(path.legs.length, 1);
  assert.ok(path.legs[0].meters > 0);
  assert.equal(validatePlan(p).length, 0);
});

test('network-only press connections do not silently mutate the active route', () => {
  const p = blankPlan('Factory');
  addAisle(p, { x: 400, y: 100 }, { x: 400, y: 500 });
  const press = { id: 'press-1', name: 'Press 1', x: 280, y: 200, width: 80, height: 60, bays: [{ id: 'b1', pressCode: '6.01' }] };
  p.pressRows.push(press);
  const port = getPressPorts(press).find(pt => pt.side === 'right');
  const result = connectPressToAisle(p, port, findNearestAislePoint(p, port));
  assert.ok(result.stopNode);
  assert.equal(result.visit, null);
  assert.equal(p.routes[0].stops.length, 0);
});

test('press-to-aisle connectors stay orthogonal and do not borrow a nearby row junction', () => {
  const p = blankPlan('Factory');
  p.gridScale = 10;
  addAisle(p, { x: 400, y: 100 }, { x: 400, y: 280 });
  addAisle(p, { x: 400, y: 280 }, { x: 400, y: 500 });

  const press = { id: 'press-4-6', name: 'Press 4-6', x: 280, y: 240, width: 80, height: 60, bays: [{ id: 'b1', pressCode: '4-6' }] };
  p.pressRows.push(press);
  const port = getPressPorts(press).find(pt => pt.side === 'right');
  const nearest = findNearestAislePoint(p, port);
  assert.equal(nearest.node?.y, 280); // Simulates the nearby 3-7 junction.

  const result = connectPressToAisle(p, port, nearest);
  assert.equal(result.junction.y, port.y);
  assert.notEqual(result.junction.id, nearest.node.id);

  const connectors = p.segments.filter(segment => segment.kind === 'press_connector');
  assert.equal(connectors.length, 1);
  assert.ok(connectors.every(segment => {
    const from = p.nodes.find(node => node.id === segment.sourceNodeId);
    const to = p.nodes.find(node => node.id === segment.targetNodeId);
    return Math.abs(from.x - to.x) < 0.1 || Math.abs(from.y - to.y) < 0.1;
  }));
});

test('press connector previews reject footprint crossings and keep every bend orthogonal', () => {
  const p = blankPlan('Factory');
  addAisle(p, { x: 500, y: 100 }, { x: 500, y: 500 });
  const press = { id: 'press-bend', name: 'Press bend', x: 280, y: 220, width: 80, height: 60, bays: [{ id: 'b1', pressCode: 'B-1' }] };
  p.pressRows.push(press);
  const right = getPressPorts(press).find(port => port.side === 'right');
  const left = getPressPorts(press).find(port => port.side === 'left');
  const target = findNearestAislePoint(p, right);
  const preview = pressConnectorPath(p, right, target);
  assert.equal(preview.valid, true);
  assert.ok(preview.points.length <= 3);
  assert.ok(preview.points.slice(1).every((point, index) => Math.abs(preview.points[index].x - point.x) < 0.1 || Math.abs(preview.points[index].y - point.y) < 0.1));
  assert.throws(() => connectPressToAisle(p, left, target), /press footprint/);
});

test('ambiguous press targets ignore existing service spurs and prefer the travel aisle', () => {
  const p = blankPlan('Factory');
  addAisle(p, { x: 500, y: 100 }, { x: 500, y: 500 });
  const press = { id: 'press-target', name: 'Press target', x: 280, y: 200, width: 80, height: 60, bays: [{ id: 'b1', pressCode: 'T-1' }] };
  p.pressRows.push(press);
  const port = getPressPorts(press).find(item => item.side === 'right');
  connectPressToAisle(p, port, findNearestAislePoint(p, port));
  const pointer = { x: 440, y: port.y };
  const nearest = findNearestAislePoint(p, pointer, 200, false, { excludeServiceSpurs: true });
  assert.ok(nearest);
  assert.equal(nearest.segment.kind, undefined);
  assert.equal(nearest.x, 500);
  assert.equal(nearest.y, port.y);
});

test('repair all rebuilds multiple legacy diagonal connectors and leaves no diagonal service spurs', () => {
  const p = blankPlan('Factory');
  addAisle(p, { x: 500, y: 100 }, { x: 500, y: 500 });
  const rows = [
    { id: 'legacy-row-a', name: 'Legacy A', x: 280, y: 180, width: 80, height: 60, bays: [{ id: 'a', pressCode: 'A-1' }] },
    { id: 'legacy-row-b', name: 'Legacy B', x: 280, y: 360, width: 80, height: 60, bays: [{ id: 'b', pressCode: 'B-1' }] }
  ];
  p.pressRows.push(...rows);
  rows.forEach((row, index) => {
    const port = getPressPorts(row).find(item => item.side === 'right');
    const stop = ensurePressStop(p, port), junction = { id: `legacy-junction-${index}`, name: 'Legacy junction', type: 'aisle_junction', x: 500, y: port.y + 40 };
    p.nodes.push(junction);
    p.segments.push({ id: `legacy-${index}`, name: `${port.pressCode} access`, sourceNodeId: stop.id, targetNodeId: junction.id, direction: 'two_way', widthMeters: 3, speedLimitKmH: 6 });
  });
  // Give each legacy junction a real adjacent aisle edge.
  splitAtNodes(p);
  const aisleNodes = p.nodes.filter(node => node.x === 500 && node.type === 'aisle_junction');
  const vertical = p.segments.find(segment => {
    const from = p.nodes.find(node => node.id === segment.sourceNodeId), to = p.nodes.find(node => node.id === segment.targetNodeId);
    return from?.x === 500 && to?.x === 500;
  });
  assert.ok(aisleNodes.length >= 2 && vertical);
  const result = repairPressConnectors(p);
  assert.equal(result.repaired.length, 2);
  assert.equal(result.skipped.length, 0);
  assert.equal(validatePlan(p).some(problem => problem.code === 'press_connector_diagonal'), false);
  assert.ok(p.segments.filter(segment => segment.kind === 'press_connector').every(segment => {
    const from = p.nodes.find(node => node.id === segment.sourceNodeId), to = p.nodes.find(node => node.id === segment.targetNodeId);
    return Math.abs(from.x - to.x) < 0.1 || Math.abs(from.y - to.y) < 0.1;
  }));
});

test('repairing one leg of a legacy connector rebuilds the complete bent chain', () => {
  const p = blankPlan('Factory');
  addAisle(p, { x: 500, y: 100 }, { x: 500, y: 500 });
  const press = { id: 'legacy-bend-row', name: 'Legacy bend', x: 280, y: 220, width: 80, height: 60, bays: [{ id: 'b1', pressCode: 'LB-1' }] };
  p.pressRows.push(press);
  const port = getPressPorts(press).find(item => item.side === 'right'), stop = ensurePressStop(p, port);
  const elbow = { id: 'legacy-elbow', name: 'Legacy elbow', type: 'aisle_junction', x: 430, y: 290 }, anchor = { id: 'legacy-anchor', name: 'Legacy anchor', type: 'aisle_junction', x: 500, y: 290 };
  p.nodes.push(elbow, anchor);splitAtNodes(p);
  p.segments.push(
    { id: 'legacy-bend-diagonal', name: 'LB-1 access', kind: 'press_connector', sourceNodeId: stop.id, targetNodeId: elbow.id, direction: 'two_way', widthMeters: 3, speedLimitKmH: 6 },
    { id: 'legacy-bend-horizontal', name: 'LB-1 access', kind: 'press_connector', sourceNodeId: elbow.id, targetNodeId: anchor.id, direction: 'two_way', widthMeters: 3, speedLimitKmH: 6 }
  );
  const result = repairPressConnector(p, 'legacy-bend-diagonal');
  assert.ok(result?.junction);
  assert.equal(p.segments.some(segment => segment.id === 'legacy-bend-diagonal' || segment.id === 'legacy-bend-horizontal'), false);
  assert.equal(validatePlan(p).some(problem => problem.code === 'press_connector_diagonal'), false);
  assert.ok(p.segments.filter(segment => segment.kind === 'press_connector').every(segment => {
    const from = p.nodes.find(node => node.id === segment.sourceNodeId), to = p.nodes.find(node => node.id === segment.targetNodeId);
    return Math.abs(from.x - to.x) < 0.1 || Math.abs(from.y - to.y) < 0.1;
  }));
});

test('validation flags legacy diagonal press connectors for repair', () => {
  const p = blankPlan('Factory');
  p.nodes.push(
    { id: 'press-stop', name: '4-6 · West', type: 'press_stop', x: 100, y: 100 },
    { id: 'junction', name: 'Aisle junction', type: 'aisle_junction', x: 160, y: 140 }
  );
  p.segments.push({ id: 'legacy-connector', name: '4-6 access', sourceNodeId: 'press-stop', targetNodeId: 'junction', direction: 'two_way', widthMeters: 3, speedLimitKmH: 6 });

  assert.ok(validatePlan(p).some(problem => problem.id === 'legacy-connector' && problem.message.includes('right-angle')));
});

test('selected legacy diagonal press connectors can be repaired in place', () => {
  const p = blankPlan('Factory');
  p.gridScale = 10;
  addAisle(p, { x: 400, y: 100 }, { x: 400, y: 280 });
  addAisle(p, { x: 400, y: 280 }, { x: 400, y: 500 });
  const press = { id: 'press-4-6', name: 'Press 4-6', x: 280, y: 240, width: 80, height: 60, bays: [{ id: 'b1', pressCode: '4-6' }] };
  p.pressRows.push(press);
  const port = getPressPorts(press).find(item => item.side === 'right');
  const stop = ensurePressStop(p, port);
  const junction = p.nodes.find(node => node.type === 'aisle_junction' && node.y === 280);
  const legacy = { id: 'legacy-connector', name: '4-6 access', sourceNodeId: stop.id, targetNodeId: junction.id, direction: 'two_way', widthMeters: 3, speedLimitKmH: 6 };
  p.segments.push(legacy);

  const result = repairPressConnector(p, legacy.id);
  assert.equal(result.junction.y, port.y);
  assert.equal(p.segments.some(segment => segment.id === legacy.id), false);
  assert.ok(p.segments.some(segment => segment.kind === 'press_connector'));
  assert.equal(validatePlan(p).some(problem => problem.id === legacy.id), false);
});

test('press ports can be direct aisle endpoints without an extra connector workflow', () => {
  const p = blankPlan('Factory');
  const press = { id: 'press-1', name: 'Press 1', x: 280, y: 200, width: 80, height: 60, bays: [{ id: 'b1', pressCode: '6.01' }] };
  p.pressRows.push(press);
  const port = getPressPorts(press).find(pt => pt.side === 'right');
  const stop = ensurePressStop(p, port);
  addAisle(p, { x: 500, y: stop.y }, stop);
  assert.ok(p.segments.some(segment => segment.sourceNodeId === stop.id || segment.targetNodeId === stop.id));
  assert.equal(p.routes[0].stops.length, 0);
});

test('custom rectangular zones keep independent colors and allow additive overlap', () => {
  const p = blankPlan('Zones');
  p.nodes.push(
    {id:'zone-a',name:'Assembly',type:'zone',x:100,y:100,width:240,height:160,color:'#7d90ff'},
    {id:'zone-b',name:'Safety overlay',type:'zone',x:200,y:160,width:240,height:160,color:'#ef4444'}
  );
  const normalized = normalizePlan(p);
  assert.equal(structureErrors(normalized).length, 0);
  assert.equal(normalized.nodes.filter(n => n.type === 'zone').length, 2);
  assert.equal(normalized.nodes.find(n => n.id === 'zone-a').color, '#7d90ff');
  assert.equal(normalized.nodes.find(n => n.id === 'zone-b').color, '#ef4444');
  assert.equal(normalized.nodes.filter(n => n.type === 'zone_anchor').length, 2);
});
