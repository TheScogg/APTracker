import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as model from '../js/tugger/model.mjs';

function editor() {
  const elements=new Map();
  const element=id=>{if(!elements.has(id))elements.set(id,{hidden:false,textContent:'',setAttribute(){}});return elements.get(id);};
  const context=vm.createContext({...model,console,setTimeout:()=>0,clearTimeout:()=>{},esc:String,document:{getElementById:element,querySelectorAll:()=>[]}});
  const source=fs.readFileSync(new URL('../js/tugger/editor.mjs',import.meta.url),'utf8');
  vm.runInContext(source.replace(/^import .*;\n/gm,'').replace(/init\(\)\.catch\([\s\S]*$/,''),context);
  vm.runInContext("plan=blankPlan();map={preview(){},render(){}};render=()=>{};renderMap=()=>{};change=(label,fn)=>fn();",context);
  return context;
}
test('dragging from a press port commits at release point and preserves route membership',()=>{
  const c=editor();
  vm.runInContext(`
    tool='aisle';
    const press={id:'press',name:'Press',x:280,y:200,width:80,height:60,bays:[{id:'bay',pressCode:'6.01'}]};
    plan.pressRows.push(press);
    const port=getPressPorts(press).find(p=>p.side==='right');
    anchor={x:port.x,y:port.y};anchorPort=port;
  `,c);
  const source=fs.readFileSync(new URL('../js/tugger/editor.mjs',import.meta.url),'utf8');
  const up=source.slice(source.indexOf('up:(p,g)=>{')+3,source.indexOf('},cancel:()=>'))+'}';
  vm.runInContext(`(${up})({x:500,y:230},{kind:'tool',moved:true,portData:{portX:370,portY:230,pressId:'press',bayId:'bay',pressCode:'6.01',side:'right',label:'East'}})`,c);
  assert.equal(vm.runInContext('plan.segments.length',c),1);
  assert.equal(vm.runInContext('plan.nodes.some(n=>n.x===500&&n.y===230)',c),true);
  assert.equal(vm.runInContext('plan.routes[0].stops.length',c),0);
});
test('corner orientation remains stable when pointer crosses the diagonal',()=>{
 const c=editor();
 vm.runInContext("anchor={x:100,y:100};aisleHorizontalFirst=true",c);
 assert.equal(vm.runInContext('aislePoints({x:300,y:150})[1].y',c),100);
 assert.equal(vm.runInContext('aislePoints({x:150,y:300})[1].y',c),100);
 vm.runInContext('aisleHorizontalFirst=false',c);
 assert.equal(vm.runInContext('aislePoints({x:300,y:150})[1].x',c),100);
});
test('route validation includes clearance on its path and excludes other aisles',()=>{
 const p=model.blankPlan();
 model.addAisle(p,{x:100,y:100},{x:300,y:100});
 model.addAisle(p,{x:100,y:400},{x:300,y:400});
 p.pressRows.push({id:'obstacle',name:'Obstacle',x:190,y:80,width:40,height:350,bays:[]});
 p.routes[0].stops=p.nodes.filter(n=>n.y===100).map((n,i)=>({id:`visit${i}`,nodeId:n.id,stopSequence:i+1,instructions:'Exchange',dwellTimeSeconds:60}));
 const problems=model.validateRoute(p,p.routes[0]);
 const clearance=problems.filter(p=>p.message.includes('footprint'));
 assert.equal(clearance.length,1);
 assert.equal(clearance[0].id,p.segments[0].id);
});
test('finish and cancel events are wired, and double-click skips a second placement',async()=>{
 const {FloorMap}=await import('../js/tugger/map.mjs');
 const handlers={},calls={finish:0,cancel:0,up:0};
 const oldWindow=globalThis.window;
 globalThis.window={addEventListener(){}};
 try {
   const svg={addEventListener:(name,fn)=>handlers[name]=fn,setAttribute(){},hasPointerCapture:()=>false};
   const map=new FloorMap(svg,{finish:()=>{calls.finish++;return true;},cancelDrawing:()=>{calls.cancel++;return true;},up:()=>calls.up++});
   map.point=()=>({x:200,y:200});
   let prevented=0;
   handlers.contextmenu({preventDefault:()=>prevented++});
   handlers.dblclick({preventDefault:()=>prevented++});
   map.gesture={kind:'tool'};
   map.up({detail:2,pointerId:1});
   assert.equal(calls.cancel,1);
   assert.equal(calls.finish,2);
   assert.equal(calls.up,0);
   assert.equal(prevented,2);
 } finally {globalThis.window=oldWindow;}
});
