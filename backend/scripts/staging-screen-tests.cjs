'use strict';
// Real Chromium login and screen-load coverage; no production traffic or writes.
const { chromium }=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os');
assert.equal(process.env.GMS_PREVIEW_NETNS,'1');
assert.ok(!Object.entries(os.networkInterfaces()).some(([n,a])=>n!=='lo'&&a?.length));
const base='http://127.0.0.1:5050', state=process.env.GMS_PREVIEW_STATE;
const {password,accounts}=JSON.parse(fs.readFileSync(path.join(state,'credentials.json'),'utf8'));
const inventory=require('./staging-screen-inventory.json');
const rows=[];
const out=r=>{rows.push(r);console.log('UI_RESULT '+JSON.stringify(r));};
async function main(){
 const setup=await fetch(base+'/api/auth/setup',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
 assert.equal(setup.status,403,'Unattended bootstrap must be blocked');
 const loginHtml=await fetch(base+'/login');assert.equal(loginHtml.status,200,'SPA deep link /login must return HTML');assert.match(await loginHtml.text(),/<div id="root"><\/div>/,'SPA root missing');
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const [name,paths] of Object.entries(inventory)){
   const account=accounts.find(u=>u.login===name+'@test.local'); assert.ok(account);
   const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
   await context.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin===base||['data:','blob:'].includes(u.protocol))await route.continue();else await route.abort('blockedbyclient');});
   const page=await context.newPage();
   let errors=[], http=[], consoleErrors=[], failedRequests=[];
   page.on('pageerror', e=>errors.push(String(e.stack||e.message).slice(0,500)));
   page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text().slice(0,300))});
   page.on('requestfailed',r=>{if(r.url().startsWith(base))failedRequests.push({path:new URL(r.url()).pathname,error:r.failure()?.errorText})});
   page.on('response',r=>{const u=new URL(r.url());if(u.origin===base&&u.pathname.startsWith('/api/')&&r.status()>=400)http.push({path:u.pathname,status:r.status()});});
   try{
    await page.goto(base+'/login',{waitUntil:'domcontentloaded',timeout:20000});
    await page.locator('input[placeholder*="EMP-"]').fill(account.login,{timeout:10000});
    await page.locator('input[type=password]').fill(password);
    await page.locator('button[type=submit]').click();
    await page.waitForURL(url=>url.pathname!=='/login',{timeout:25000});
    await page.locator('.page-slot').waitFor({state:'visible',timeout:25000});
    out({role:account.role,path:'/login',kind:errors.length?'FAIL_JS':'PASS',errors});
   }catch(e){
    out({role:account.role,path:'/login',kind:'FAIL_LOGIN',detail:String(e.message).slice(0,250),http,errors,consoleErrors,failedRequests,body:(await page.locator('body').innerText().catch(()=>'' )).slice(0,500),title:await page.title()});
    for(const route of paths)out({role:account.role,path:route,kind:'NOT_RUN_LOGIN'});
    await context.close();if(name==='admin')break;continue;
   }
   for(const route of paths){
    errors=[];http=[];
    try{
     await page.goto(base+route,{waitUntil:'domcontentloaded',timeout:20000});
     await page.locator('.page-slot').waitFor({state:'visible',timeout:15000});
     await page.waitForFunction(()=>{const el=document.querySelector('.page-slot');return !!el&&el.innerText.trim().length>0&&!/^Loading module\.\.\.$/.test(el.innerText.trim());},{},{timeout:12000}).catch(()=>{});
     await page.waitForTimeout(750);
     const content=(await page.locator('.page-slot').innerText()).trim();
     const target=new URL(page.url()); const expected=new URL(base+route);
     const serverErrors=http.filter(r=>r.status>=500);
     const missing=http.filter(r=>r.status===404);
     let kind='PASS';
     if(errors.length)kind='FAIL_JS';
     else if(serverErrors.length)kind='FAIL_API_5XX';
     else if(/page not found|something went wrong|unexpected error|failed to render/i.test(content.slice(0,500)))kind='FAIL_RENDER';
     else if(!content||/^loading(?: module)?[.\s]*$/i.test(content))kind='FAIL_EMPTY';
     else if(/coming soon|under development|currently being developed|currently building this module|available in an upcoming update|^leaves module$/i.test(content.slice(0,500)))kind='PLACEHOLDER';
     else if(/access denied|access restricted|not authorized|don't have permission|unauthorized/i.test(content.slice(0,500)))kind='REVIEW_PERMISSION';
     else if(target.pathname!==expected.pathname||target.search!==expected.search)kind='REVIEW_REDIRECT';
     else if(missing.length)kind='REVIEW_API_404';
     else if(http.length)kind='REVIEW_API_4XX';
     out({role:account.role,path:route,kind,actual:target.pathname+target.search,...(errors.length?{errors}:{}),...(http.length?{http}:{}),...(kind==='PLACEHOLDER'?{detail:content.slice(0,140)}:{})});
    }catch(e){out({role:account.role,path:route,kind:'FAIL_NAVIGATION',detail:String(e.message).slice(0,240),http});}
   }
   await context.close();
  }
 }finally{await browser.close();}
 const summary=rows.reduce((a,r)=>(a[r.kind]=(a[r.kind]||0)+1,a),{});
 console.log('UI_SUMMARY '+JSON.stringify({total:rows.length,summary}));
 if(rows.some(r=>r.kind.startsWith('FAIL_')))process.exitCode=1;
}
main().catch(e=>{console.error('UI test failed:',e.message);process.exitCode=1});
