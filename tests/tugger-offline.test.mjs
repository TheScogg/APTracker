import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
test('offline worker caches only public viewer assets, handles query URLs, and leaves APIs alone',async()=>{
  const handlers={},entries=new Map();let online=true;
  const cache={async addAll(paths){if(!online)throw new Error('offline');for(const p of paths)entries.set(p,new Response(p));},async match(path){return entries.get(path)?.clone();}};
  vm.runInNewContext(fs.readFileSync(new URL('../js/tugger/offline-sw.js',import.meta.url),'utf8'),{self:{location:{origin:'https://example.com'},addEventListener:(type,fn)=>handlers[type]=fn},caches:{open:async()=>cache},fetch:async request=>{if(!online)throw new Error('offline');return new Response('network');},URL,Response});
  let pending,ready;
  handlers.message({data:{type:'CACHE_TUGGER_VIEWER'},ports:[{postMessage:value=>ready=value.ready}],waitUntil:p=>pending=p});await pending;assert.equal(ready,true);
  assert.equal([...entries.keys()].some(path=>path.includes('/api/')),false);
  let intercepted=false;handlers.fetch({request:new Request('https://example.com/api/plants/a/tugger/published'),respondWith:()=>intercepted=true});assert.equal(intercepted,false);
  online=false;let response;
  handlers.fetch({request:new Request('https://example.com/tugger-routes.html?plant=a'),respondWith:p=>response=p});assert.equal(await (await response).text(),'/tugger-routes.html');
  handlers.message({data:{type:'CACHE_TUGGER_VIEWER'},ports:[{postMessage:value=>ready=value.ready}],waitUntil:p=>pending=p});await pending;assert.equal(ready,true);
});
