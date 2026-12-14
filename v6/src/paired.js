/* 同林双人同步。私钥只在本地和配对链接的片段中。每个事件独立加密，重放不重复入账。 */
(function (TL) {
  'use strict';
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '');
  const bytes = s => Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0));
  const random = n => b64(crypto.getRandomValues(new Uint8Array(n)));
  async function box(secret) {
    if (!/^[\w-]{32}$/.test(secret)) throw Error('配对码不正确');
    const digest = async purpose => new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(purpose+secret)));
    const key = await crypto.subtle.importKey('raw',await digest('pair-v1-key'), 'AES-GCM',false,['encrypt','decrypt']);
    const channel = 'tl7'+b64((await digest('pair-v1-channel')).slice(0,20));
    return {
      channel,
      async seal(data) {
        const iv=crypto.getRandomValues(new Uint8Array(12));
        const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(data)));
        return b64(iv)+'.'+b64(new Uint8Array(cipher));
      },
      async open(text) {
        const [iv,cipher]=text.split('.');
        return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv)},key,bytes(cipher))));
      }
    };
  }
  function forest(events) {
    const rows=new Map(), names=new Map(), gifts=[], notes=[];
    const sorted=events.slice().sort((a,b)=>a.time-b.time || a.id.localeCompare(b.id));
    for(const e of sorted) {
      if(e.kind==='name') names.set(e.tree,e.text);
      if(e.kind==='note') notes.push(e);
      if(e.kind==='gift') gifts.push(e);
      if(e.kind!=='result') continue;
      if(!rows.has(e.tree)) rows.set(e.tree,{...e,votes:{}});
      const row=rows.get(e.tree);
      if(row.votes[e.by]!=='failed') row.votes[e.by]=e.status;
    }
    const trees=[],states=new Map();
    for(const row of rows.values()){
      const votes=Object.values(row.votes);
      const status=votes.includes('failed')?'failed':votes.length===2 && votes.every(x=>x==='done')?'done':'unconfirmed';
      states.set(row.tree,status);
      if(status==='done') trees.push({...row,name:names.get(row.tree)||''});
    }
    const minutes=trees.reduce((a,t)=>a+t.minutes,0);
    const days=[...new Set(trees.map(t=>Math.floor((t.start+28800000)/86400000)))].sort((a,b)=>a-b);
    let run=0,best=0;
    days.forEach((d,i)=>{run=days[i-1]===d-1?run+1:1;best=Math.max(best,run)});
    const seasons=new Set(trees.map(t=>t.season));
    return {trees,states,notes,gifts,minutes,days:days.length,awards:[
      ['初遇',trees.length,1,'棵'],['并肩',minutes,600,'分钟'],['默契',best,7,'连日'],
      ['跨越山海',minutes,6000,'分钟'],['一年四季',seasons.size,4,'季'],['我们的森林',trees.length,100,'棵']
    ]};
  }
  // 仅缓存已加密事件。ntfy 负责短期离线转交，同时在线时双方补齐本地记录。
  async function connect(config, hooks) {
    const codec=await box(config.secret), by=config.side, other=1-by;
    const topic='tonglin/paired/'+codec.channel, url='https://ntfy.sh/'+codec.channel;
    const prefix='tl7.'+codec.channel+'.';
    const events=new Map(), pending=new Set(), delivered=new Set();
    let client,closed=false,seen=0,backoff=1000,retry,timer,flushing=false,polling=false;
    let lastPull=0,lastPing=0,lastSync=0;
    const session=random(8);
    const valid=e=>e && /^[\w-]{16}$/.test(e.id) && [0,1].includes(e.by) && Number.isFinite(e.time) &&
      ['result','gift','note','name','date','receipt','member','decor','goal'].includes(e.kind);
    function read(){
      for(let i=0;i<localStorage.length;i++){
        const k=localStorage.key(i);
        if(!k.startsWith(prefix))continue;
        const row=JSON.parse(localStorage.getItem(k));
        if(valid(row.event)){events.set(row.event.id,row.event);if(row.pending)pending.add(row.event.id)}
      }
    }
    read();
    let archive=null;
    function changed(){hooks.change([...events.values()])}
    function store(event,wait){
      localStorage.setItem(prefix+event.id,JSON.stringify({event,pending:wait}));
      events.set(event.id,event);
      archive?.schedule();
      if(wait)pending.add(event.id);else pending.delete(event.id);
    }
    async function send(kind,data){
      if(closed||!client?.connected)return false;
      const msg=await codec.seal({kind,data,by,session,time:Date.now()});
      if(closed||!client?.connected)return false;
      return client.publish(topic,msg);
    }
    function accept(e){
      if(!valid(e)||events.has(e.id)||closed)return;
      store(e,false);changed();
      if(e.by===other && ['note','gift'].includes(e.kind)) {
        hooks.notice('收到一份新的陪伴');
        add('receipt',{ref:e.id});
      }
    }
    async function flush(){
      if(flushing||closed)return;
      flushing=true;
      try{
        for(const id of pending){
          if(closed)break;
          const e=events.get(id);
          const body=await codec.seal(e);
          const r=await fetch(url,{method:'POST',body,credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
          if(!r.ok)break;
          store(e,false);
        }
      }catch{}finally{flushing=false;status()}
    }
    async function pull(){
      if(polling||closed)return;
      polling=true;lastPull=Date.now();
      try{
        const r=await fetch(url+'/json?poll=1&since=all',{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)});
        if(!r.ok)return;
        for(const line of (await r.text()).split('\n')){
          if(!line||closed)continue;
          try{accept(await codec.open(JSON.parse(line).message))}catch{}
        }
      }catch{}finally{polling=false}
    }
    function add(kind,data){
      const e={...data,kind,id:random(12),by,time:Date.now()};
      store(e,true);changed();send('event',e);flush();return e;
    }
    function status(){if(!closed)hooks.status(!!client?.connected,Date.now()-seen<16000,pending.size)}
    async function receive(_,msg){
      if(closed||msg.length>48000)return;
      try{
        const p=await codec.open(msg);
        if(closed||p.by!==other||Math.abs(Date.now()-p.time)>60000)return;
        const fresh=Date.now()-seen>16000;
        seen=Date.now();status();
        if(fresh){send('hello',{});lastSync=0}
        if(p.kind==='event')accept(p.data);
        else if(p.kind==='list'){
          for(const id of p.data)if(events.has(id))delivered.add(id);
          const want=p.data.filter(id=>!events.has(id));
          if(want.length)send('want',want);
        }else if(p.kind==='want'){
          const wanted=p.data.map(id=>events.get(id)).filter(Boolean);
          for(let i=0;i<wanted.length;i+=12)await send('batch',wanted.slice(i,i+12));
        }else if(p.kind==='batch')p.data.forEach(accept);
        else if(p.kind!=='hello')hooks.message(p.kind,p.data);
      }catch{}
    }
    function reconnect(){
      if(closed||retry)return;
      status();
      retry=setTimeout(()=>{retry=null;open()},backoff);
      backoff=Math.min(30000,backoff*2);
    }
    function open(){
      if(closed)return;
      const c=client=new TL.mqtt.Client();
      c.onMessage=receive;
      c.onClose=()=>{if(c===client)reconnect()};
      c.connect(TL.mqtt.BROKERS[0],null,9000,ok=>{
        if(closed||client!==c){c.close();return}
        if(!ok){reconnect();return}
        backoff=1000;c.subscribe(topic);send('hello',{});status();lastSync=0;
      });
    }
    function tick(){
      if(closed)return;
      const now=Date.now();
      if(now-lastPing>=4500){lastPing=now;send('hello',{});status()}
      if(now-lastPull>120000){pull();flush()}
      if(now-seen<16000 && now-lastSync>=30000){
        lastSync=now;
        const ids=[...events.keys()].filter(id=>!delivered.has(id));
        for(let i=0;i<ids.length;i+=200)send('list',ids.slice(i,i+200));
      }
    }
    function resume(){if(!closed){archive?.sync();lastSync=0;lastPing=0;if(Date.now()-lastPull>15000)pull();tick();flush()}}
    if(TL.cloud){
      archive=await TL.cloud.archive(config.secret,codec,events,accept,text=>{
        if(!closed)hooks.cloud?.(text);
      });
      if(![...events.values()].some(e=>e.kind==='member'&&e.by===by)){
        const member={kind:'member',by,time:Date.now(),id:random(12)};
        store(member,false);
      }
    }
    changed();open();pull();flush();timer=setInterval(tick,1000);
    return {send,add,resume,sync:()=>archive?.sync(),channel:codec.channel,
      snapshot:()=>[...events.values()],importRows:rows=>rows.forEach(accept),
      close(){closed=true;archive?.close();clearInterval(timer);clearTimeout(retry);client?.close()}
    };
  }
  TL.paired={connect,forest,box,secret:()=>random(24)};
})(window.TL);
