import test from 'node:test';
import assert from 'node:assert/strict';
import {blankPlan,clone} from '../js/tugger/model.mjs';
const values=new Map();
globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
globalThis.window={fetch:globalThis.fetch};
const token=['e30',Buffer.from(JSON.stringify({sub:'u1'})).toString('base64url'),'sig'].join('.');
localStorage.setItem('ap_api_session_v1',JSON.stringify({token,expiresAt:new Date(Date.now()+3600000).toISOString()}));
const {PlanStore,readLocal,writeLocal}=await import('../js/tugger/store.mjs');
const context={uid:'u1',plantId:'a',plantName:'Plant A',canEdit:true};
function makeStore(){const store=new PlanStore(context);store.plan=blankPlan('Map');return store;}
test('local draft changes never replace published data and cache keys isolate plants and accounts',async()=>{
  const s=makeStore(),pub={revision:1,plan:clone(s.plan)};writeLocal(`${s.key}:published`,pub);
  s.changed({...s.plan,name:'Unsynced edit'});clearTimeout(s.timer);
  assert.equal(readLocal(`${s.key}:published`).plan.name,'Map');assert.equal(readLocal(`${s.key}:draft`).dirty,true);
  assert.notEqual(new PlanStore({...context,plantId:'b'}).key,s.key);assert.notEqual(new PlanStore({...context,uid:'u2'}).key,s.key);
});
test('queued events remain until a server acknowledgment; retry sends the same event ID',async()=>{
  const s=makeStore();s.queue({runId:'run',revision:1,routeId:'r',type:'start'});const id=s.driverState().queue[0].id;
  globalThis.fetch=async()=>{throw new Error('offline');};await assert.rejects(s.syncEvents());assert.equal(s.driverState().queue[0].id,id);
  let sent;globalThis.fetch=async(url,options)=>{sent=JSON.parse(options.body);return Response.json({accepted:sent.id});};await s.syncEvents();assert.equal(sent.id,id);assert.deepEqual(s.driverState().queue,[]);
});
test('save conflict survives reloads and retains the original base version',async()=>{
  const s=makeStore();writeLocal(`${s.key}:draft`,{version:1,dirty:true,plan:s.plan});
  globalThis.fetch=async()=>Response.json({version:3,plan:{...s.plan,name:'Other admin draft'}});
  await s.loadDraft();assert.equal(s.conflict,true);assert.equal(s.version,1);s.changed({...s.plan,name:'Continue local work'});clearTimeout(s.timer);
  const again=makeStore();await again.loadDraft();assert.equal(again.conflict,true);assert.equal(again.plan.name,'Continue local work');await assert.rejects(again.save(),/conflict/);
});
test('edits made during an in-flight save remain dirty and the next save uses the acknowledged version',async()=>{
  const s=makeStore();s.changed(s.plan);clearTimeout(s.timer);let finish,body;
  globalThis.fetch=async(url,options)=>{body=JSON.parse(options.body);return new Promise(resolve=>{finish=()=>resolve(Response.json({version:1}));});};
  const pending=s.save();await new Promise(resolve=>setImmediate(resolve));s.changed({...s.plan,name:'Newer edit'});clearTimeout(s.timer);finish();await pending;
  assert.equal(body.plan.name,'Map');assert.equal(s.dirty,true);assert.equal(s.version,1);
  globalThis.fetch=async(url,options)=>{body=JSON.parse(options.body);return Response.json({version:2});};await s.save();assert.equal(body.version,1);assert.equal(body.plan.name,'Newer edit');assert.equal(s.dirty,false);
});

 test('run progress and its pending event are stored atomically',()=>{
  const s=makeStore();const run={id:'r',completed:['s1']};s.queue({type:'complete',stopId:'s1'},run);assert.deepEqual(s.driverState().run,run);assert.equal(s.driverState().queue.at(-1).stopId,'s1');
});
