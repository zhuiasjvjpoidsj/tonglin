'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(process.argv[2] || path.join(__dirname,'..'));
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const html = read('v6/index.html');
const sw = read('v6/service-worker.js');
const files = new Set(Array.from(sw.match(/const FILES\s*=\s*\[([\s\S]*?)\]/)[1].matchAll(/['"]\.\/([^'"]*)['"]/g), m=>m[1]));
const urls = Array.from(html.matchAll(/(?:href|src)=["'](?:\.\/)?(src\/[^"']+\.(?:js|css)(?:\?[^"']*)?)["']/g),m=>m[1]);
if (!urls.length || !files.size) throw Error('无法解析页面或缓存清单');
function issue(s){ console.log('需检查',s); process.exitCode=1; }
console.log('v6',sw.match(/const CACHE = (.*);/)[1], '页面脚本及样式',urls.length);
for(const url of urls) if(!files.has(url)) issue('预缓存未精确匹配 '+url);
for(const f of files) if(!fs.existsSync(path.join(root,'v6',f.split('?')[0]))) issue('本地缺少 '+f);
if(/return k !== CACHE;/.test(read('service-worker.js'))) issue('根版激活时清理范围未限定');
for(const dir of ['','next/','v6/']){
 console.log(dir||'根版',read(dir+'src/app.js').match(/STORE_KEY\s*=\s*['"]([^'"]+)/)?.[1]);
}
