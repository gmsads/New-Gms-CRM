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
const expectedRedirects = {
  'ADMIN:/hr': '/hr/dashboard',
  'ADMIN:/communications': '/communications/whatsapp',
  'DESIGNER:/': '/design',
  'DESIGNER:/design/notifications': '/notifications',
  'PRODUCTION_MANAGER:/': '/production/manager',
  'PRODUCTION_EXEC:/': '/production/executive',
  'SERVICE_MANAGER:/': '/service/manager/overview',
  'SERVICE_MANAGER:/service/manager': '/service/manager/overview',
  'SERVICE_EXEC:/': '/service/executive'
};
for (const [name, routes] of Object.entries({ accounts: ['/finance/transactions', '/finance/refunds', '/analytics/revenue'], hr: ['/hr/inactive'] })) inventory[name].push(...routes);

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
     const target=new URL(page.url()); const expectedRedirect = expectedRedirects[account.role + ':' + route]; const expected=new URL(base+(expectedRedirect || route));
     const serverErrors=http.filter(r=>r.status>=500);
     const missing=http.filter(r=>r.status===404);
     let kind='PASS';
     if(errors.length)kind='FAIL_JS';
     else if(serverErrors.length)kind='FAIL_API_5XX';
     else if(/page not found|something went wrong|unexpected error|failed to render/i.test(content.slice(0,500)))kind='FAIL_RENDER';
     else if(!content||/^loading(?: module)?[.\s]*$/i.test(content))kind='FAIL_EMPTY';
     else if(/coming soon|under development|currently being developed|currently building this module|available in an upcoming update|^leaves module$/i.test(content.slice(0,500)))kind='PLACEHOLDER';
     else if(/access denied|access restricted|not authorized|don't have permission|unauthorized/i.test(content.slice(0,500)))kind='REVIEW_PERMISSION';
     else if(target.pathname!==expected.pathname||target.search!==expected.search)kind=expectedRedirect?'FAIL_EXPECTED_REDIRECT':'REVIEW_REDIRECT';
     else if(/^(Transactions|Refunds|Revenue Reports|Workflow Reports|Activity Logs|Change History|Login History|Approval History|Inactive Employees)\b/.test(content)&&/Unable to (load|complete)|HTTP [45]\d\d|Failed to fetch/i.test(content))kind='FAIL_REVIEW_DATA';
     else if(missing.length)kind='REVIEW_API_404';
     else if(http.length)kind='REVIEW_API_4XX';
     out({role:account.role,path:route,kind,actual:target.pathname+target.search,...(expectedRedirect?{expectedRedirect}:{}),...(errors.length?{errors}:{}),...(http.length?{http}:{}),...(kind==='PLACEHOLDER'?{detail:content.slice(0,140)}:{})});
    }catch(e){out({role:account.role,path:route,kind:'FAIL_NAVIGATION',detail:String(e.message).slice(0,240),http});}
   }
   await context.close();
  }
 }finally{await browser.close();}
 const summary=rows.reduce((a,r)=>(a[r.kind]=(a[r.kind]||0)+1,a),{});
 console.log('UI_SUMMARY '+JSON.stringify({total:rows.length,summary}));
 if(rows.some(r=>r.kind!=='PASS'))process.exitCode=1;
 await regression();
}
async function regression() {
 const call = async (method, endpoint, token, body) => {
   const response = await fetch(base + '/api' + endpoint, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000) });
   return { status: response.status, data: await response.json() };
 };
 const login = async name => {
   const r = await call('POST', '/auth/login', null, { login: name + '@test.local', password });
   assert.equal(r.status, 200); assert.ok(r.data.token); return r.data;
 };
 const admin = await login('admin'), accounts = await login('accounts'), ops = await login('operations'), exec = await login('exec'), manager = await login('manager');
 let passed = 0, failed = 0, receipt, refundId;
 async function check(name, fn) { try { await fn(); passed++; console.log('REVIEW_TEST PASS ' + name); } catch(e) { failed++; console.log('REVIEW_TEST FAIL ' + name + ': ' + String(e.message).slice(0,180)); } }
 await check('verified receipt list and search', async () => {
   const r = await call('GET', '/finance-review/transactions?search=QA-REVIEW-001&status=Verified', accounts.token);
   assert.equal(r.status, 200); assert.equal(r.data.total, 1); receipt = r.data.rows[0]; assert.equal(receipt.amount, 500); assert.ok(receipt.receiptId);
 });
 await check('finance access is forbidden to sales exec', async () => { assert.equal((await call('GET', '/finance-review/transactions', exec.token)).status, 403); assert.equal((await call('GET', '/finance-review/refunds', exec.token)).status, 403); });
 await check('date validation', async () => { assert.equal((await call('GET', '/finance-review/revenue?from=2026-02-31', admin.token)).status, 400); });
 await check('revenue reconciles synthetic order', async () => {
   const r = await call('GET', '/finance-review/revenue', admin.token); assert.equal(r.status, 200); assert.equal(r.data.totals.booked, 1000); assert.equal(r.data.totals.collected, 500); assert.equal(r.data.totals.outstanding, 500);
 });
 await check('workflow stage totals', async () => { const r = await call('GET', '/finance-review/workflow', admin.token); assert.equal(r.status, 200); assert.equal(r.data.rows.find(x => x._id === 'Confirmed')?.count, 1); });
 await check('over-refund rejected', async () => { assert.ok(receipt); assert.equal((await call('POST', '/finance-review/refunds', accounts.token, { orderId: receipt.orderId, receiptId: receipt.receiptId, amount: 501, reason: 'QA only' })).status, 400); });
 await check('refund request creates pending case', async () => {
   assert.ok(receipt); const r = await call('POST', '/finance-review/refunds', accounts.token, { orderId: receipt.orderId, receiptId: receipt.receiptId, amount: 100, reason: 'QA only' }); assert.equal(r.status, 201); assert.equal(r.data.status, 'PENDING'); refundId = r.data.id;
 });
 await check('duplicate reservation rejected', async () => { assert.ok(receipt); assert.equal((await call('POST', '/finance-review/refunds', accounts.token, { orderId: receipt.orderId, receiptId: receipt.receiptId, amount: 100, reason: 'QA duplicate' })).status, 409); });
 await check('accounts cannot approve', async () => { assert.ok(refundId); assert.equal((await call('PATCH', '/finance-review/refunds/' + refundId, accounts.token, { decision: 'APPROVED', decisionNote: 'QA self approval' })).status, 403); });
 await check('admin independently approves', async () => { assert.ok(refundId); const r = await call('PATCH', '/finance-review/refunds/' + refundId, admin.token, { decision: 'APPROVED', decisionNote: 'QA approval only' }); assert.equal(r.status, 200); assert.equal(r.data.status, 'APPROVED'); });
 await check('decision cannot be replayed', async () => { assert.ok(refundId); assert.equal((await call('PATCH', '/finance-review/refunds/' + refundId, admin.token, { decision: 'REJECTED', decisionNote: 'QA replay' })).status, 409); });
 await check('internal approval leaves ledger unchanged', async () => { const r = await call('GET', '/finance-review/revenue', admin.token); assert.equal(r.status, 200); assert.equal(r.data.totals.collected, 500); assert.equal(r.data.totals.outstanding, 500); });
 await check('activity and change logs redact sensitive field values', async () => {
   for(const view of ['activity', 'changes']) { const r=await call('GET', '/audit-logs/screen/' + view + '?search=PROFILE_UPDATED', admin.token); assert.equal(r.status, 200); const log=r.data.logs.find(x=>x.action==='PROFILE_UPDATED'); assert.ok(log); assert.deepEqual(log.changedFields, ['name']); assert.equal(log.previousValue, undefined); }
 });
 await check('login history includes only logins', async () => { const r=await call('GET','/audit-logs/screen/logins',admin.token); assert.equal(r.status,200); assert.ok(r.data.logs.length); assert.ok(r.data.logs.every(x=>x.action==='LOGIN')); });
 await check('approval history includes refund approval', async () => { const r=await call('GET','/audit-logs/screen/approvals?search=REFUND_APPROVED',admin.token); assert.equal(r.status,200); assert.equal(r.data.total,1); });
 await check('audit forbidden to operational role', async () => { assert.equal((await call('GET','/audit-logs/screen/activity',ops.token)).status,403); });
 await check('inactive employee filtered and inactive login blocked', async () => { const r=await call('GET','/employees?status=INACTIVE&simple=true&search=QA%20inactive',admin.token); assert.equal(r.status,200); assert.equal(r.data.total,1); assert.equal(r.data.employees[0].status,'INACTIVE'); assert.equal((await call('POST','/auth/login',null,{login:'inactive@test.local',password})).status,403); });
 await check('manager personal leave submit and withdrawal', async () => {
   const day=new Date(Date.now()+86400000*2).toISOString().slice(0,10);
   const r=await call('POST','/leaves',manager.token,{leaveType:'UNPAID',fromDate:day,toDate:day,reason:'QA synthetic leave'}); assert.equal(r.status,201);
   const list=await call('GET','/leaves?mine=1',manager.token); assert.equal(list.status,200); assert.ok(list.data.leaves.some(l=>l._id===r.data.leave._id));
   assert.equal((await call('PUT','/leaves/'+r.data.leave._id+'/cancel',manager.token,{})).status,200);
 });
 await check('operations targets are team-scoped', async () => {
   const r=await call('GET','/targets',ops.token); assert.equal(r.status,200); assert.equal(r.data.data.length,1); assert.equal(r.data.data[0].employee.role,'FIELD_EXEC');
   const outside=await call('GET','/targets?employee='+exec._id,ops.token); assert.equal(outside.status,200); assert.equal(outside.data.data.length,0);
   assert.equal((await call('POST','/targets',ops.token,{})).status,403);
   assert.equal((await call('PATCH','/targets/'+r.data.data[0]._id,ops.token,{targetValue:20})).status,403);
   assert.equal((await call('PATCH','/targets/'+r.data.data[0]._id+'/progress',ops.token,{achievedValue:1})).status,403);
 });
 console.log('REVIEW_SUMMARY '+JSON.stringify({passed,failed,total:passed+failed}));
 if(failed)process.exitCode=1;
}
main().catch(e=>{console.error('UI test failed:',e.message);process.exitCode=1});
