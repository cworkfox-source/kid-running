import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read=f=>readFile(new URL(`../${f}`,import.meta.url),'utf8');
const [pages,sw,html,server,app]=await Promise.all(['.github/workflows/pages.yml','sw.js','index.html','server.js','app.js'].map(read));

// 從 app.js 走訪所有本地 import，得到網站實際需要的檔案（firebase-config.local.js 為選用、不進倉庫）
async function moduleGraph(entry){
 const seen=new Set(),queue=[entry];
 while(queue.length){
  const file=queue.shift();if(seen.has(file))continue;seen.add(file);
  const src=await read(file);
  for(const m of src.matchAll(/(?:from\s*|import\s*\(\s*)['"]\.\/([\w.-]+\.js)['"]/g)){
   if(m[1]!=='firebase-config.local.js')queue.push(m[1]);
  }
 }
 return seen;
}
const required=[...await moduleGraph('app.js'),'index.html','styles.css','sw.js'];
const copyLine=pages.match(/cp ([^\n]+) _site\//)?.[1].split(/\s+/)||[];
const swAssets=[...sw.match(/ASSETS=\[([^\]]+)\]/)[1].matchAll(/'\.\/([^']*)'/g)].map(m=>m[1]);
const bootFiles=[...html.match(/FILES=\[([^\]]+)\]/)[1].matchAll(/'\.\/([^']*)'/g)].map(m=>m[1]);

test('Pages 發佈清單包含網站需要的每個檔案',()=>{
 for(const f of required)assert.ok(copyLine.includes(f),`pages.yml 的 cp 漏了 ${f}`);
});
test('Service Worker 預先快取每個網站檔案',()=>{
 for(const f of required.filter(f=>f!=='sw.js'))assert.ok(swAssets.includes(f),`sw.js ASSETS 漏了 ${f}`);
});
test('開機修復會重抓每個網站檔案',()=>{
 for(const f of required)assert.ok(bootFiles.includes(f),`index.html FILES 漏了 ${f}`);
});
test('本機測試伺服器允許每個網站檔案',()=>{
 const allowed=new RegExp(server.match(/allowed=\/(.+)\/;/)[1]);
 for(const f of required)assert.ok(allowed.test(f),`server.js allowed 漏了 ${f}`);
});
test('部署會把 build id 同時蓋進 sw.js 與 app.js',()=>{
 assert.match(sw,/const CACHE='kid-running-v\d+'/);
 assert.match(app,/const APP_BUILD='dev'/);
 assert.match(pages,/_site\/sw\.js/);
 assert.match(pages,/_site\/app\.js/);
});
test('CSS 與 JS、HTML 一樣走 network-first',()=>{
 assert.match(sw,/endsWith\('\.css'\)/);
});
test('開機檢查涵蓋 file://、非 https 與舊瀏覽器，且 app.js 尊重檢查結果',()=>{
 assert.match(html,/protocol==='file:'/);
 assert.match(html,/isSecureContext/);
 assert.match(html,/randomUUID/);
 assert.match(app,/__kidRunningBlocked/);
});
