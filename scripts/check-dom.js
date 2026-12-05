/* 静态对账：node scripts/check-dom.js [子目录]
   没有浏览器时，把"JS 要的 DOM"和"HTML 给的 DOM"对一遍。
   不带参数查根路径那份，带 v6 查线上那份。 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', process.argv[2] || '');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');

let bad = 0;
function fail(msg) { console.error('  FAIL ' + msg); bad++; }
function ok(msg) { console.log('  ok   ' + msg); }

console.log('dom');

// 1. app.js 里那张 id 清单：先定位 forEach，再向前找最近的 '['
const marker = /\.forEach\(function \(id\)\s*\{\s*el\[id\]\s*=\s*document\.getElementById/.exec(app);
let wantedIds = [];
if (!marker) {
  fail('找不到 app.js 里的 id 清单');
} else {
  const head = app.slice(0, marker.index);
  const open = head.lastIndexOf('[');
  wantedIds = (head.slice(open).match(/'([^']+)'/g) || []).map(s => s.slice(1, -1));
}

const htmlIds = new Set((html.match(/id="([^"]+)"/g) || []).map(s => s.slice(4, -1)));

const missing = wantedIds.filter(id => !htmlIds.has(id));
if (missing.length) fail('HTML 里缺这些 id：' + missing.join(', '));
else ok(wantedIds.length + ' 个 id 全部对得上');

// 2. app.js 里直接用的 getElementById（如果以后有）
const direct = (app.match(/getElementById\('([^']+)'\)/g) || [])
  .map(s => s.match(/'([^']+)'/)[1])
  .filter(id => !wantedIds.includes(id));
const directMissing = direct.filter(id => !htmlIds.has(id));
if (directMissing.length) fail('getElementById 直接取用但 HTML 没有：' + directMissing.join(', '));
else if (direct.length) ok(direct.length + ' 个直接取的 id 都在');

// 3. script/link 引用的文件是否存在
const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1])
  .filter(u => !/^(https?:|data:|#)/.test(u))
  .map(u => u.replace(/\?.*$/, ''));
const noFile = refs.filter(r => !fs.existsSync(path.join(root, r)));
if (noFile.length) fail('引用不存在的文件：' + noFile.join(', '));
else ok(refs.length + ' 个资源引用都存在');

// 4. 每个 script 标签的顺序：engine 必须在 forest/audio/app 之前
const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)]
  .map(m => m[1].replace(/\?.*$/, ''));
const order = ['src/engine.js', 'src/forest.js', 'src/audio.js', 'src/app.js'];
const idx = order.map(f => scripts.indexOf(f));
if (idx.some(i => i < 0)) fail('脚本没全挂上：' + JSON.stringify(scripts));
else if (!(idx[0] < idx[1] && idx[1] < idx[2] && idx[2] < idx[3])) fail('脚本顺序不对：' + scripts.join(' → '));
else ok('脚本顺序 ' + scripts.join(' → '));

// 5. 检查 app.js 里引用的 el.xxx 是否都在清单里
// 前面加 \b：避开 peerEl.xxx / del.xxx 这种变量名尾巴
const usedEls = new Set([...app.matchAll(/\bel\.([A-Za-z_$][\w$]*)/g)].map(m => m[1]));
const declared = new Set(wantedIds);
const undeclared = [...usedEls].filter(n => !declared.has(n));
if (undeclared.length) fail('app.js 用了没在清单里声明的 el.xxx：' + undeclared.join(', '));
else ok(usedEls.size + ' 个 el.* 引用都在清单内');

// 6. HTML 里 class 引用（快速粗查 .sheet 之类）
if (!/class="sheet"/.test(html)) fail('index.html 少了 .sheet 容器');
else ok('容器结构在');

console.log('\n' + (bad ? bad + ' 个问题' : '全部通过'));
process.exitCode = bad ? 1 : 0;
