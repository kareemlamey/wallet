// المحفظة خارج Claude: نفس واجهة window.claude.use('db') لكن البيانات في Supabase.
// كل مستند = صف في جدول docs (owner, path, col, data). التزامن عبر Realtime.
(function(){
  const CFG_KEY='wallet-supabase', CACHE_KEY='wallet-cache-';
  const ls={ get(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }, set(k,v){ try{ localStorage.setItem(k,v); }catch(e){} }, del(k){ try{ localStorage.removeItem(k); }catch(e){} } };
  const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
  const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);

  function config(){
    const c=window.WALLET_CONFIG||{};
    if(c.url&&c.key) return c;
    try{ const s=JSON.parse(ls.get(CFG_KEY)||'null'); if(s&&s.url&&s.key) return s; }catch(e){}
    return null;
  }

  // ---------- login / setup screen ----------
  const css=`#authBox{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;background:linear-gradient(160deg,#2fd059,#067b6b);font-family:'IBM Plex Sans Arabic',system-ui,sans-serif;direction:rtl}
#authBox form{width:100%;max-width:360px;background:#fff;color:#111;border-radius:22px;padding:26px 22px;box-shadow:0 20px 50px rgba(0,0,0,.25)}
#authBox img{width:64px;height:64px;border-radius:16px;display:block;margin:0 auto 10px}
#authBox h1{font-size:22px;text-align:center;margin:0 0 4px}#authBox p{font-size:13px;color:#666;text-align:center;margin:0 0 16px}
#authBox label{display:block;font-size:13px;color:#444;margin:10px 0 4px}#authBox input{width:100%;box-sizing:border-box;padding:12px;border:1px solid #ddd;border-radius:12px;font-size:16px;direction:ltr;text-align:left}
#authBox button{width:100%;margin-top:16px;padding:13px;border:0;border-radius:12px;background:#0a8f62;color:#fff;font-size:16px;font-weight:700;font-family:inherit}
#authBox .lnk{background:none;color:#0a8f62;font-weight:600;margin-top:8px;padding:6px}#authBox .err{color:#c0262d;font-size:13px;min-height:18px;margin-top:10px;text-align:center}`;
  function box(html){ let b=document.getElementById('authBox'); if(!b){ const st=document.createElement('style'); st.textContent=css; document.head.appendChild(st); b=document.createElement('div'); b.id='authBox'; document.body.appendChild(b); } b.innerHTML=html; b.hidden=false; return b; }
  const hideBox=()=>{ const b=document.getElementById('authBox'); if(b) b.remove(); };
  const LOGO='<img src="apple-touch-icon.png" alt="">';

  function askConfig(){ return new Promise(res=>{
    const b=box(`<form>${LOGO}<h1>إعداد المحفظة</h1><p>مرة واحدة على هذا الجهاز: الصق بيانات مشروع Supabase.</p>
      <label>Project URL</label><input name="u" required placeholder="https://xxxx.supabase.co">
      <label>anon public key</label><input name="k" required placeholder="eyJ...">
      <button>حفظ</button><div class="err"></div></form>`);
    b.querySelector('form').onsubmit=e=>{ e.preventDefault(); const u=e.target.u.value.trim().replace(/\/+$/,''), k=e.target.k.value.trim();
      if(!/^https:\/\/.+/.test(u)||k.length<20){ b.querySelector('.err').textContent='تأكد من الرابط والمفتاح'; return; }
      ls.set(CFG_KEY,JSON.stringify({url:u,key:k})); res({url:u,key:k}); };
  }); }

  function askLogin(sb){ return new Promise(res=>{
    let mode='in';
    const draw=msg=>{ const b=box(`<form>${LOGO}<h1>المحفظة</h1><p>${mode==='in'?'سجّل الدخول لعرض بياناتك':'أنشئ حسابك (مرة واحدة فقط)'}</p>
      <label>البريد الإلكتروني</label><input name="e" type="email" autocomplete="username" required>
      <label>كلمة المرور</label><input name="p" type="password" autocomplete="${mode==='in'?'current-password':'new-password'}" minlength="6" required>
      <button>${mode==='in'?'دخول':'إنشاء الحساب'}</button>
      <button type="button" class="lnk">${mode==='in'?'أول مرة؟ أنشئ حساباً':'عندي حساب، سجّل الدخول'}</button><div class="err">${msg||''}</div></form>`);
      b.querySelector('.lnk').onclick=()=>{ mode=mode==='in'?'up':'in'; draw(); };
      b.querySelector('form').onsubmit=async e=>{ e.preventDefault(); const btn=e.target.querySelector('button'); btn.disabled=true; const em=e.target.e.value.trim(), pw=e.target.p.value;
        const r=mode==='in'?await sb.auth.signInWithPassword({email:em,password:pw}):await sb.auth.signUp({email:em,password:pw});
        btn.disabled=false;
        if(r.error){ b.querySelector('.err').textContent=/Invalid login/i.test(r.error.message)?'البريد أو كلمة المرور غير صحيحة':/not confirmed/i.test(r.error.message)?'افتح رسالة التأكيد في بريدك أولاً':/Signups not allowed/i.test(r.error.message)?'إنشاء حسابات جديدة مقفول':r.error.message; return; }
        if(!r.data.session){ mode='in'; draw('أرسلنا رسالة تأكيد لبريدك. افتحها ثم سجّل الدخول.'); return; }
        res(r.data.session); };
    };
    draw();
  }); }

  // ---------- the db ----------
  let ready=null;
  function start(){
    if(ready) return ready;
    ready=(async()=>{
      if(!window.supabase){ box(`<form>${LOGO}<h1>المحفظة</h1><p>تعذّر التحميل. تأكد من الاتصال بالإنترنت ثم أعد فتح التطبيق.</p><button type="button" onclick="location.reload()">إعادة المحاولة</button></form>`); return new Promise(()=>{}); }
      let cfg=config(); if(!cfg) cfg=await askConfig();
      const sb=window.supabase.createClient(cfg.url,cfg.key,{auth:{persistSession:true,autoRefreshToken:true}});
      let {data:{session}}=await sb.auth.getSession();
      if(!session) session=await askLogin(sb);
      hideBox();
      const uid=session.user.id, email=session.user.email;
      const M=new Map(); // path -> data
      let fromCache=true;
      try{ const c=JSON.parse(ls.get(CACHE_KEY+uid)||'null'); if(c) for(const [k,v] of Object.entries(c)) M.set(k,v); else fromCache=false; }catch(e){ fromCache=false; }
      let saveT=0; const persist=()=>{ clearTimeout(saveT); saveT=setTimeout(()=>ls.set(CACHE_KEY+uid,JSON.stringify(Object.fromEntries(M))),400); };
      const subs=new Set(); let fireT=0;
      const fire=()=>{ clearTimeout(fireT); fireT=setTimeout(()=>subs.forEach(f=>{ try{ f(); }catch(e){ console.error(e); } }),0); };
      const colOf=p=>p.split('/')[0];

      async function loadAll(){
        const all=new Map(); for(let a=0;;a+=1000){ const {data,error}=await sb.from('docs').select('path,data').order('path').range(a,a+999); if(error) throw error; data.forEach(r=>all.set(r.path,r.data)); if(data.length<1000) break; }
        M.clear(); all.forEach((v,k)=>M.set(k,v)); fromCache=false; persist(); fire();
      }
      async function write(path,data){
        const old=M.has(path)?M.get(path):undefined; M.set(path,clone(data)); persist(); fire();
        const {error}=await sb.from('docs').upsert({owner:uid,path,col:colOf(path),data,updated_at:new Date().toISOString()});
        if(error){ if(old===undefined) M.delete(path); else M.set(path,old); persist(); fire(); throw error; }
      }
      async function remove(path){
        const old=M.get(path); M.delete(path); persist(); fire();
        const {error}=await sb.from('docs').delete().eq('path',path);
        if(error){ if(old!==undefined) M.set(path,old); persist(); fire(); throw error; }
      }
      sb.channel('docs-'+uid).on('postgres_changes',{event:'*',schema:'public',table:'docs'},p=>{
        if(p.eventType==='DELETE'){ if(p.old&&p.old.path&&(!p.old.owner||p.old.owner===uid)){ M.delete(p.old.path); persist(); fire(); } return; }
        const r=p.new; if(!r||r.owner!==uid) return; M.set(r.path,r.data); persist(); fire();
      }).subscribe(st=>{ if(st==='SUBSCRIBED') loadAll().catch(()=>{}); });
      document.addEventListener('visibilitychange',()=>{ if(!document.hidden) loadAll().catch(()=>{}); });
      window.addEventListener('online',()=>loadAll().catch(()=>{}));
      const first=loadAll().catch(e=>{ console.error(e); if(!M.size) alert('تعذّر الوصول إلى البيانات. تأكد من الاتصال.'); });
      if(!M.size) await first;

      const collSnap=c=>({ docs:[...M.entries()].filter(([k])=>colOf(k)===c&&k.indexOf('/')===c.length).map(([k,v])=>({id:k.slice(c.length+1),data:()=>clone(v)})), metadata:{fromCache} });
      const db={
        collection:c=>({
          onSnapshot(cb){ const f=()=>cb(collSnap(c)); subs.add(f); setTimeout(f,0); return ()=>subs.delete(f); },
          async add(d){ const id=newId(); await write(c+'/'+id,d); return {id}; }
        }),
        doc:path=>({
          id:path.split('/').pop(),
          onSnapshot(cb){ const f=()=>{ const v=M.get(path); cb({exists:v!==undefined,id:path.split('/').pop(),data:()=>clone(v),metadata:{fromCache}}); }; subs.add(f); setTimeout(f,0); return ()=>subs.delete(f); },
          async get(){ const v=M.get(path); return {exists:v!==undefined,data:()=>clone(v)}; },
          set:d=>write(path,d),
          update:d=>write(path,Object.assign({},M.get(path)||{},d)),
          delete:()=>remove(path)
        })
      };
      fxRefresh(db,M).catch(()=>{});
      addAccountUI(sb,email);
      return db;
    })();
    return ready;
  }

  // أسعار الصرف: كانت تُحدَّث من Claude، هنا تُجلب يومياً من خدمة مجانية
  async function fxRefresh(db,M){
    const L=M.get('fx/latest'); if(L&&L.updatedAt&&Date.now()-new Date(L.updatedAt)<12*3600e3) return;
    const r=await fetch('https://open.er-api.com/v6/latest/SAR'); const j=await r.json(); if(j.result!=='success') return;
    const keep=L&&L.rates?Object.keys(L.rates):Object.keys(j.rates).filter(k=>k!=='SAR');
    const rates={}; keep.forEach(k=>{ if(j.rates[k]) rates[k]=j.rates[k]; });
    await db.doc('fx/latest').set({base:'SAR',rates,updatedAt:new Date().toISOString(),sources:[{name:'ExchangeRate-API',url:'https://www.exchangerate-api.com'}]});
    const H=M.get('fx/history')||{points:[]}, day=new Date().toISOString().slice(0,10), pts=(H.points||[]).filter(p=>String(p.t).slice(0,10)!==day);
    if(rates.EGP){ pts.push({t:new Date().toISOString(),EGP:rates.EGP}); await db.doc('fx/history').set({points:pts.slice(-400)}); }
  }

  function addAccountUI(sb,email){
    const out=async()=>{ if(!confirm('تسجيل الخروج من المحفظة على هذا الجهاز؟')) return; await sb.auth.signOut(); Object.keys(localStorage).filter(k=>k.startsWith(CACHE_KEY)).forEach(k=>ls.del(k)); location.reload(); };
    const go=()=>{
      const lock=document.getElementById('sideLock');
      if(lock&&!document.getElementById('sideOut')){ const b=document.createElement('button'); b.type='button'; b.className='side-add'; b.id='sideOut'; b.textContent='تسجيل الخروج'; b.style.cssText='background:var(--sunk);color:var(--ink)'; b.onclick=out; lock.after(b); }
      const v=document.getElementById('v-backup');
      if(v&&!document.getElementById('acctCard')){ const host=v.querySelector('.stack')||v; const c=document.createElement('div'); c.className='card'; c.id='acctCard';
        c.innerHTML='<h2>الحساب</h2><p class="small muted" style="margin:0 0 12px">بياناتك محفوظة في حسابك ومتزامنة بين أجهزتك.</p><div class="small" style="margin-bottom:12px" dir="ltr"></div><button class="btn ghost" type="button">تسجيل الخروج</button>';
        c.querySelector('[dir]').textContent=email; c.querySelector('button').onclick=out; host.prepend(c); }
    };
    if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',go); else go();
  }

  // التنزيل العادي بدل قدرة Claude
  const downloads={ async save({filename,data}){ const blob=data instanceof Blob?data:new Blob([data],{type:/\.json$/.test(filename)?'application/json':/\.csv$/.test(filename)?'text/csv;charset=utf-8':'text/html;charset=utf-8'});
    const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=filename; document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1500); } };

  window.claude={ use:async k=>k==='db'?start():k==='downloads'?downloads:null };
  if('serviceWorker' in navigator) window.addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
})();
