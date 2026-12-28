'use strict';
// Staging-only website intake QA. No dialer, no outbound network, no provider secrets.
// Mount only inside the preview server's isolated fresh database and private port.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const os = require('node:os');
const express = require('express');
const mongoose = require('mongoose');

const LANGUAGES = {
  te: {name:'తెలుగు', opening:'నమస్కారం! నేను Global Marketing Solutions AI అసిస్టెంట్‌ని. మీరు మా వెబ్‌సైట్‌లో enquiry ఇచ్చారు. ఇప్పుడు మాట్లాడటానికి సమయం ఉందా? మీ అనుమతితో ఈ కాల్ రికార్డ్ చేయవచ్చా?'},
  en: {name:'English', opening:"Hello! I'm the Global Marketing Solutions AI assistant. You submitted a website enquiry. Is now a good time? May we record this call for follow-up?"},
  hi: {name:'हिन्दी', opening:'नमस्कार! मैं Global Marketing Solutions का AI असिस्टेंट हूँ। आपने वेबसाइट पर enquiry दी थी। क्या अभी बात कर सकते हैं? क्या आपकी अनुमति से कॉल रिकॉर्ड कर सकते हैं?'}
};
const services = ['Digital marketing', 'ATL / BTL advertising', 'Branding', 'Printing', 'Events'];
const esc = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean = (value,max) => typeof value === 'string' ? value.trim().replace(/\s+/g,' ').slice(0,max) : '';
const style = 'body{margin:0;background:#f4f6fb;color:#172440;font:16px system-ui,sans-serif;line-height:1.55}main{max-width:740px;margin:36px auto;background:white;padding:30px;border-radius:20px;box-shadow:0 8px 32px #17244015}h1{color:#233d80;font-size:30px;line-height:1.2;margin:10px 0}h2{font-size:20px}label{display:block;font-weight:600;margin:15px 0 5px}input:not([type=checkbox]),select{box-sizing:border-box;width:100%;border:1px solid #aab6d0;border-radius:8px;padding:12px;background:#fff;color:#172440;font:inherit}button{background:#234a94;color:#fff;border:0;border-radius:10px;padding:14px 24px;font:inherit;font-weight:600;cursor:pointer}aside{background:#fff5dc;border-left:4px solid #c38b21;padding:12px 15px;border-radius:6px}small{color:#536582}a{color:#234a94}ol{padding-left:24px}li{margin:10px 0}blockquote{margin:12px 0;padding:12px;background:#eef3fe;border-radius:8px}footer{border-top:1px solid #d5dcec;padding-top:14px;margin-top:24px}@media(max-width:760px){main{margin:12px;padding:20px}}';
const page = (title,body) => '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><style>'+style+'</style></head><body><main><small>GLOBAL MARKETING SOLUTIONS · PRIVATE STAGING QA</small><h1>'+esc(title)+'</h1>'+body+'<footer><a href="/staging-website-test">Test form</a> · <a href="/login">Staging CRM login</a></footer></main></body></html>';

async function mount(app,{mode,origin}) {
  assert.ok(['ci','codespaces'].includes(mode));
  assert.equal(process.env.GMS_PREVIEW_NETNS,'1');
  assert.equal(process.env.GMS_STAGING,'1');
  assert.ok(!Object.entries(os.networkInterfaces()).some(([name,a])=>name!=='lo'&&a?.length));
  assert.equal(mongoose.connection.name,'gms_crm_preview');
  assert.equal(mongoose.connection.host,'127.0.0.1');
  const Registry=require('../src/domains/integration/models/integrationRegistry.model');
  const Intake=require('../src/domains/integration/models/leadIntake.model');
  const Lead=require('../src/domains/telecrm/models/lead.model');
  const {save,work}=require('../src/domains/integration/leadIntake.service');
  const {encrypt}=require('../src/utils/secretBox');
  await Registry.init();
  const existing=await Registry.findOne({provider:'WEBSITE',tenantId:null});
  // This is a brand-new isolated preview only. Never change a real integration.
  assert.ok(!existing || (existing.status==='NOT_CONNECTED' && !existing.isActive && !Object.keys(existing.config||{}).length),'Refuse existing enabled/credentialed website connection');
  const fixture={status:'CONNECTED',isActive:true,config:{webhookSecret:encrypt(crypto.randomBytes(32).toString('hex'))}};
  if(existing) await Registry.updateOne({_id:existing._id},{$set:fixture});
  else await Registry.create({provider:'WEBSITE',tenantId:null,...fixture});
  const tokens = new Map();
  let count=0;
  app.get('/staging-website-test',(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    for(const [t,expiry] of tokens) if(expiry<Date.now()) tokens.delete(t);
    if(tokens.size>=100 || count>=20) return res.status(429).type('html').send(page('Test limit reached','<p>The private QA limit has been reached. No call was placed.</p>'));
    const token=crypto.randomBytes(24).toString('hex');
    tokens.set(token,Date.now()+10*60e3);
    res.type('html').send(page('Website enquiry test',
      '<aside><strong>Simulation only.</strong> This form creates an actual synthetic Website lead in the isolated CRM preview. AI phone calls and recordings are disabled until free Voice Agent billing and consent are verified. Do not enter real customer details.</aside>'+
      '<form method="post" action="/staging-website-test"><input type="hidden" name="token" value="'+token+'">'+
      '<label for="name">Test contact name</label><input id="name" name="name" required maxlength="100" value="QA Test Contact">'+
      '<label for="company">Test company</label><input id="company" name="company" maxlength="100" value="QA Demo Business">'+
      '<label for="city">Test location</label><input id="city" name="city" maxlength="100" value="Hyderabad">'+
      '<label for="service">Service</label><select id="service" name="service">'+services.map(s=>'<option>'+esc(s)+'</option>').join('')+'</select>'+
      '<label for="lang">Preferred language</label><select id="lang" name="language">'+Object.entries(LANGUAGES).map(([key,l])=>'<option value="'+key+'">'+esc(l.name)+'</option>').join('')+'</select>'+
      '<p><small>A reserved dummy QA phone number and example.test email will be assigned automatically. No phone number is collected or dialed.</small></p>'+
      '<label><input type="checkbox" name="confirm" value="yes" required> I confirm the data is synthetic and this is a no-call test.</label><p><button type="submit">Submit test enquiry</button></p></form>'));
  });
  app.post('/staging-website-test',express.urlencoded({extended:false,limit:'4kb',parameterLimit:12} ),async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    const deny=(status,message)=>res.status(status).type('html').send(page('Test request rejected','<p>'+esc(message)+'</p>'));
    if(req.get('origin')!==origin) return deny(403,'Same origin required.');
    const b=req.body||{};
    const expiry=typeof b.token==='string' && tokens.get(b.token);
    if(!expiry||expiry<Date.now()) return deny(409,'Expired or already-used test form. Open a fresh form.');
    tokens.delete(b.token);
    if(b.confirm!=='yes') return deny(400,'Confirm synthetic data first.');
    const lang=typeof b.language==='string'&&Object.hasOwn(LANGUAGES,b.language)&&LANGUAGES[b.language];
    const name=clean(b.name,100),company=clean(b.company,100),city=clean(b.city,100);
    if(!lang||!name||!services.includes(b.service)) return deny(400,'Invalid test fields.');
    if(count>=20) return deny(429,'Private QA submission cap reached.');
    const n=++count;
    try {
      const row=await save('WEBSITE',{name:'[QA] '+name,company,city,product:b.service,
        phone:'+1 202 555 01'+String(n).padStart(2,'0'),email:'website-voice-qa-'+n+'@example.test',
        message:'Synthetic website AI voice QA; language '+lang.name+'; actual call blocked, no recording, no callback consent.'},
        {externalId:'website-voice-qa-'+crypto.randomUUID()});
      assert.ok(row);
      await work(row);
      const intake=await Intake.findById(row._id).lean();
      assert.equal(intake.status,'added');
      const lead=await Lead.findById(intake.lead).lean();
      assert.ok(lead&&lead.source==='Website'&&lead.currentStatus==='New');
      res.type('html').send(page('Test enquiry received',
        '<h2>CRM lead '+esc(lead.leadNumber)+'</h2><ol><li>Website submission: <strong>PASS</strong></li><li>Actual staging lead created: <strong>PASS</strong> — '+esc(lead.source)+' / '+esc(lead.currentStatus)+'</li><li>Selected language: '+esc(lang.name)+'</li><li>Automatic AI call: <strong>NOT PLACED</strong> — live AI provider not enabled</li><li>Call recording: <strong>NOT CREATED</strong></li><li>Follow-up: not scheduled because no conversation occurred</li></ol>'+
        '<h2>Planned AI opening (text only)</h2><blockquote>'+esc(lang.opening)+'</blockquote><aside>This is a dry run, not a real AI phone call. No provider was billed.</aside>'));
    } catch (error) {
      console.error('Staging website QA intake failed:',error.name);
      return deny(500,'The isolated test did not create a verified lead. No call was placed.');
    }
  });
}

module.exports={mount};
