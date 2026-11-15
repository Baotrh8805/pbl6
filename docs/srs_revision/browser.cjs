const { createRequire } = require('module');
const req = createRequire('C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1105-1297-0_26.1105.1297.0_x64__3k8sg7r9htsxt/dependencies/node/package.json');
const { chromium } = req('playwright');
const fs = require('fs');
(async()=>{
 const browser=await chromium.connectOverCDP('http://127.0.0.1:9333');
 const context=browser.contexts()[0];
 const page=context.pages()[0] || await context.newPage();
 await page.setViewportSize({width:1440,height:1000});
 const api=async(path,body,token,method)=>{
   const r=await fetch('http://localhost:8082/api'+path,{method:method||(body?'POST':'GET'),headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
   const t=await r.text(); if(!r.ok)throw Error(path+' '+r.status+' '+t); return t?JSON.parse(t):null;
 };
 await eval('(async()=>{'+fs.readFileSync(process.argv[2],'utf8')+'})()');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
