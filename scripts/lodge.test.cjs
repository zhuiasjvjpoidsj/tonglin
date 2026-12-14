const {test}=require('node:test');
const assert=require('node:assert/strict');
global.window={TL:{}};
require('../v6/src/paired.js');require('../v6/src/lodge.js');
const {model,month}=window.TL.lodge;
const now=Date.UTC(2026,11,31,16),period=month(now);
const row={id:'a',by:0,kind:'result',time:now,start:now,tree:'t',minutes:24,status:'done'};
const peer={...row,id:'b',by:1};
function snapshot(rows){return model(rows,window.TL.paired.forest(rows),now)}
test('北京跨月，只算共同开始所在月份',()=>{
 assert.equal(period,'2027-01');assert.equal(month(now-1),'2026-12');
 const m=model([],{minutes:65,trees:[{start:now-1,minutes:41},{start:now,minutes:24}]},now);
 assert.equal(m.minutes,24);assert.equal(m.total,65);assert.equal(m.goal,600);
});
test('单边或提前退出不能解锁，重传幂等',()=>{
 assert.equal(snapshot([row]).minutes,0);
 assert.equal(snapshot([row,{...peer,status:'failed'}]).minutes,0);
 const m=snapshot([row,peer,peer]);assert.equal(m.minutes,24);assert.ok(m.items[1].on);assert.ok(!m.items[2].available);
});
test('同步顺序不同仍保留最近目标与布置',()=>{
 const a={id:'a',kind:'goal',month:period,minutes:30,time:1},b={...a,time:2,minutes:90};
 const d={id:'d',kind:'decor',item:'flowers',on:false,time:2};
 const m=snapshot([b,d,peer,row,a]);assert.equal(m.goal,90);assert.equal(m.items[1].on,false);assert.equal(m.total,24);
 assert.equal(snapshot([{...b,month:'2026-12'}]).goal,600);
});
test('每项装饰在达标时可用，解锁不消耗分钟',()=>{
 const m=model([],{minutes:600,trees:[]},now);assert.ok(m.items.every(i=>i.available));assert.equal(m.total,600)
});
