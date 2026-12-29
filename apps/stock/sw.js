const CACHE='adn66-stock-wix-v3-catalogue2';
const FILES=['./','./index.html','./manifest.webmanifest','./wix-stock.js','./wix-stock.css','./assets/placeholder.svg','./assets/camera-beta.svg','./assets/glacons.svg','./assets/ethylotest.svg'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('adn66-stock-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.includes('/stock/_snapshot'))return;
  if(event.request.mode==='navigate'||/\.(?:html|js|css)$/.test(url.pathname)){
    event.respondWith(fetch(event.request).then(response=>{if(response.ok){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(event.request,copy)));}return response;}).catch(()=>caches.match(event.request).then(response=>response||Response.error())));
    return;
  }
  event.respondWith(caches.match(event.request).then(response=>response||fetch(event.request)));
});
