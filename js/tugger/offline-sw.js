// Loaded by the existing notification worker, so its registration is preserved.
const TUGGER_CACHE = 'ap-tugger-viewer-v1';
const TUGGER_ASSETS = ['/tugger-routes.html','/css/tugger.css','/js/tugger/viewer.mjs','/js/tugger/ui.mjs','/js/tugger/model.mjs','/js/tugger/map.mjs','/js/tugger/store.mjs','/js/auth-session-client.js'];
self.addEventListener('message', event => {
  if(event.data?.type !== 'CACHE_TUGGER_VIEWER') return;
  event.waitUntil((async()=>{
    try { const cache=await caches.open(TUGGER_CACHE);await cache.addAll(TUGGER_ASSETS);event.ports[0]?.postMessage({ready:true}); }
    catch {const cache=await caches.open(TUGGER_CACHE);const entries=await Promise.all(TUGGER_ASSETS.map(path=>cache.match(path)));event.ports[0]?.postMessage({ready:entries.every(Boolean)});}
  })());
});
self.addEventListener('fetch', event => {
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin||!TUGGER_ASSETS.includes(url.pathname))return;
  // Only public shell assets enter Cache Storage. Account/plant data stays in
  // user-scoped storage; authenticated API responses are never intercepted.
  event.respondWith((async()=>{
    try {return await fetch(event.request);}
    catch {const cached=await (await caches.open(TUGGER_CACHE)).match(url.pathname);return cached || Response.error();}
  })());
});
