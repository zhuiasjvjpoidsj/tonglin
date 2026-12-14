/* 离线回归，不访问公共中转网络。Node 22+ */
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
global.window={TL:{}};
require('../v6/src/paired.js');
const api=window.TL.paired;
const base={kind:'result',time:1,tree:'a',by:0,id:'a',start:Date.UTC(2026,1,1),season:'spring',status:'done',minutes:25};
const other={...base,id:'b',by:1};
test('单边结果不长树',()=>assert.equal(api.forest([base]).states.get('a'),'unconfirmed'));
test('重复投递不会增加共同分钟',()=>{
 const v=api.forest([base,other,base,other]);assert.equal(v.trees.length,1);assert.equal(v.minutes,25);
});
test('失败优先，顺序无关',()=>{
 for(const rows of [[base,other],[other,base]]){
  const v=api.forest([{...base,status:'failed'},...rows]);
  assert.equal(v.states.get('a'),'failed');assert.equal(v.minutes,0);
 }
});
test('改名和留言不增加树的数量',()=>{
 const v=api.forest([base,other,{kind:'name',tree:'a',text:'春日',time:3},{kind:'note',time:4}]);
 assert.equal(v.trees[0].name,'春日');assert.equal(v.notes.length,1);assert.equal(v.trees.length,1);
});
test('七天和四季成就',()=>{
 const rows=Array.from({length:7},(_,i)=>[base,other].map(x=>({...x,tree:String(i),start:x.start+i*86400000,season:i%4}))).flat();
 const v=api.forest(rows);
 assert.equal(v.days,7);assert.equal(v.awards[2][1],7);assert.equal(v.awards[4][1],4);
});
test('加密、随机化、密钥隔离、篡改检测',async()=>{
 const secret=api.secret(),a=await api.box(secret),b=await api.box(secret),c=await api.box(api.secret());
 const msg=await a.seal(base);assert.notEqual(msg,await a.seal(base));assert.deepEqual(await b.open(msg),base);
 await assert.rejects(c.open(msg));await assert.rejects(b.open(msg.slice(0,19)+(msg[19]==='A'?'B':'A')+msg.slice(20)));
});
