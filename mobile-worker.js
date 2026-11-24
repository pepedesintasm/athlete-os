// Cache only a public loading screen, never account data or API responses.
const CACHE='athlete-mobile-offline-v2';
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.add('/offline.html')).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('athlete-mobile-offline-')&&key!==CACHE).map(key=>caches.delete(key)))),self.clients.claim()])));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.mode!=='navigate'||event.request.method!=='GET'||url.origin!==self.location.origin||!['/','/index.html'].includes(url.pathname))return;
 // After the loading screen confirms health, load the authenticated app normally.
 if(url.searchParams.has('aos_ready')){
  event.respondWith(fetch(event.request).catch(()=>caches.match('/offline.html')));return;
 }
 event.respondWith(caches.match('/offline.html').then(screen=>screen||fetch(event.request)));
});
