// يحفظ ملفات المحفظة لتفتح بسرعة وبدون إنترنت. الصفحة نفسها تُجلب من الشبكة أولاً لتصل التحديثات.
const V='wallet-v1';
const SHELL=['./','index.html','cloud.js','config.js','manifest.webmanifest','icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js'];
self.addEventListener('install',e=>{ e.waitUntil(caches.open(V).then(c=>Promise.all(SHELL.map(u=>c.add(u).catch(()=>{})))).then(()=>self.skipWaiting())); });
self.addEventListener('activate',e=>{ e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim())); });
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||/supabase\.co$/.test(u.hostname)||u.hostname==='open.er-api.com') return;
  const local=u.origin===location.origin;
  if(local){ // الشبكة أولاً، والمحفوظ عند انقطاع الاتصال
    e.respondWith(fetch(e.request).then(r=>{ const c=r.clone(); caches.open(V).then(x=>x.put(e.request,c)); return r; }).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match('index.html'))));
  } else { // المكتبات والخطوط: المحفوظ أولاً
    e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(res=>{ const c=res.clone(); caches.open(V).then(x=>x.put(e.request,c)); return res; })));
  }
});
