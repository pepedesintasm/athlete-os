/* Installable iPhone shell. Authentication and private state remain network-only. */
(()=>{
 if('serviceWorker' in navigator&&window.isSecureContext){
  window.addEventListener('load',()=>navigator.serviceWorker.register('/mobile-worker.js').catch(()=>{}));
 }
 const banner=document.createElement('div');banner.className='mobile-connection-notice';banner.setAttribute('role','status');banner.hidden=true;banner.textContent='Sin conexión. Los cambios pendientes se enviarán al volver a conectar.';document.body.append(banner);
 const update=()=>{banner.hidden=navigator.onLine};window.addEventListener('offline',update);window.addEventListener('online',update);update();
})();
