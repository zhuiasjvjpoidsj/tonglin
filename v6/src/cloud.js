/* 只有可发布的项目标识可放进网页。数据库只能看到独立的访问凭据和密文。 */
(function(TL){
  'use strict';
  const endpoint='https://uoayxmfaehjqczibwyom.supabase.co/rest/v1/rpc/tl_sync';
  const apikey='sb_publishable_oq0fwnOro4Xk2VvBTHAXng_Pv35XR94';
  const enc=new TextEncoder();
  const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
  const digest=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
  async function rpc(token,cursor_id=0,batch=[]){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),15000);
    try{
      const r=await fetch(endpoint,{method:'POST',headers:{apikey,'Content-Type':'application/json'},
        body:JSON.stringify({token,cursor_id,batch}),signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'});
      if(!r.ok)throw Error('同步请求失败 '+r.status);
      const rows=await r.json();
      if(!Array.isArray(rows))throw Error('invalid reply');
      return rows;
    }finally{clearTimeout(timer)}
  }
  async function account(id,password,config){
    id=id.trim().toLowerCase();
    if(!/^[a-z0-9_-]{6,40}$/.test(id)||password.length<12)throw Error('请输入 6–40 位英文或数字账号，密码至少 12 位');
    const base=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
    const material=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode('tl8:'+id),iterations:600000},base,448));
    const token=hex(material.slice(0,32));
    const codec=await TL.paired.box(btoa(String.fromCharCode(...material.slice(32))).replaceAll('+','-').replaceAll('/','_'));
    const batch=config?[{id:'account000000001',body:await codec.seal({secret:config.secret,side:config.side})}]:[];
    const rows=await rpc(token,0,batch);
    if(!rows.length)throw Error('未找到这组账号和密码，请核对或用恢复码登录');
    const saved=await codec.open(rows[0].body);
    if(config&&(saved.secret!==config.secret||saved.side!==config.side))throw Error('这组账号和密码已绑定其他身份');
    return saved;
  }
  async function archive(secret,codec,events,accept,report){
    const token=await digest('tl8-vault:'+secret),sent=new Set();
    let cursor=0,closed=false,busy=false,queued=false,retry,periodic;
    function schedule(){
      if(closed)return;
      clearTimeout(retry);
      retry=setTimeout(sync,300);
    }
    async function sync(){
      if(closed)return;
      if(busy){queued=true;return}
      busy=true;queued=false;
      report('正在同步…');
      try{
        for(;;){
          const batch=[];
          for(const e of events.values()){
            if(sent.has(e.id))continue;
            batch.push({id:e.id,body:await codec.seal(e)});
            if(batch.length===40)break;
          }
          if(closed)return;
          const rows=await rpc(token,cursor,batch);
          if(closed)return;
          for(const row of rows){
            if(!events.has(row.id)){
              const event=await codec.open(row.body);
              if(event.id!==row.id)throw Error('invalid record');
              accept(event);
              if(!events.has(row.id))throw Error('unsupported event');
            }
            sent.add(row.id);cursor=row.seq;
          }
          batch.forEach(e=>sent.add(e.id));
          if(rows.length<150 && sent.size===events.size)break;
        }
        if(!closed)report('已同步 · '+events.size+' 条记录');
      }catch{
        if(!closed)report('同步未完成 · 保留本机记录，稍后重试');
      }finally{busy=false;if(queued)schedule()}
    }
    periodic=setInterval(()=>{if(!document.hidden)sync()},90000);
    schedule();
    return {sync,schedule,close(){closed=true;clearTimeout(retry);clearInterval(periodic)}};
  }
  TL.cloud={account,archive};
})(window.TL);
