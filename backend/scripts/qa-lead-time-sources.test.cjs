'use strict';
// Pure, offline regression tests: node --test scripts/qa-lead-time-sources.test.cjs
const test=require('node:test'), a=require('node:assert/strict');
const {istDateKey,istDayBounds,parseIstSchedule}=require('../src/domains/telecrm/utils/istDates');
const {LEAD_SOURCES,cleanPhone,cleanEmail,idFor,bySlug,customSource}=require('../src/domains/integration/leadSources');
test('IST follows date boundary before UTC midnight',()=>{
 a.equal(istDateKey('2026-12-27T18:29:59Z'),'2026-12-27');
 a.equal(istDateKey('2026-12-27T18:30:00Z'),'2026-12-28');
 a.equal(istDateKey('2026-12-28'),'2026-12-28');
 const x=istDayBounds('2026-12-27T20:00:00Z');
 a.equal(x.start.toISOString(),'2026-12-27T18:30:00.000Z');
 a.equal(x.end.toISOString(),'2026-12-28T18:29:59.999Z');
});
test('schedule 10:00 IST is 04:30 UTC, calendar validation strict',()=>{
 a.equal(parseIstSchedule('2026-12-28','10:00').toISOString(),'2026-12-28T04:30:00.000Z');
 for(const [d,t] of [['2027-02-29','10:00'],['2027-02-31','10:00'],['2027-13-01','10:00'],['2027-01-01','24:00'],['2027-01-01','10:60'],['2027-01-01','9:00']]) a.equal(parseIstSchedule(d,t),null);
 a.ok(parseIstSchedule('2028-02-29','00:00'));
});
test('IST formatted browser label is independent of local zone',()=>{
 const d=parseIstSchedule('2026-12-28','10:00');
 const opt={timeZone:'Asia/Kolkata',hour:'numeric',minute:'2-digit',timeZoneName:'short'};
 const parts=new Intl.DateTimeFormat('en-IN',opt).formatToParts(d);
 a.equal(parts.find(x=>x.type==='hour').value,'10');
 a.equal(parts.find(x=>x.type==='minute').value,'00');
});
const phone='+1 202 555 0101', email='qa-source@example.test';
test('normalized phone and email',()=>{a.equal(cleanPhone('+91 00000 01234'),'0000001234');a.equal(cleanPhone(phone),'+12025550101');a.equal(cleanEmail(' QA@EXAMPLE.TEST '),'qa@example.test');a.equal(cleanEmail('bad'),'');});
test('IndiaMART fields and source mapping',()=>{const d=LEAD_SOURCES.INDIAMART_LEADS.read({RESPONSE:{UNIQUE_QUERY_ID:'QA-IM',SENDER_NAME:'QA only',SENDER_MOBILE:phone,SENDER_EMAIL:email,QUERY_PRODUCT_NAME:'Banner'}});a.equal(d.externalId,'QA-IM');a.equal(d.phone,phone);a.equal(d.product,'Banner');});
for(const name of ['TRADEINDIA','JUSTDIAL','SULEKHA','WEBSITE']){
 test(name+' generic source mapping',()=>{const d=LEAD_SOURCES[name].read({lead_id:'QA-'+name,contact:{name:'QA only',mobile:phone,email},message:'Banner enquiry'});a.equal(d.externalId,'QA-'+name);a.equal(d.phone,phone);a.equal(d.name,'QA only');a.equal(d.email,email);});
}
test('Google ad form columns + provider test flag',()=>{const d=LEAD_SOURCES.GOOGLE_ADS.read({lead_id:'QA-G',is_test:true,user_column_data:[{column_id:'FULL_NAME',string_value:'QA only'},{column_id:'PHONE_NUMBER',string_value:phone},{column_id:'EMAIL',string_value:email}]});a.equal(d.phone,phone);a.equal(d.email,email);a.equal(d.test,true);});
test('Meta Facebook and Instagram field data stay distinct',()=>{for(const [platform,source] of [['fb','Facebook'],['ig','Instagram']]){const d=LEAD_SOURCES.FACEBOOK_LEAD_ADS.read({id:'QA-M-'+platform,platform,field_data:[{name:'full_name',values:['QA only']},{name:'phone_number',values:[phone]},{name:'email',values:[email]}]});a.equal(d.source,source);a.equal(d.phone,phone);}});
test('Custom source mapping and idempotency fallback',()=>{const d=customSource({name:'QA custom',receive:{map:{name:'x.n',phone:'x.p'}}}).read({x:{n:'QA only',p:phone}});a.equal(d.name,'QA only');a.equal(d.phone,phone);a.equal(bySlug('website'),'WEBSITE');a.equal(idFor('same'),idFor('same'));a.notEqual(idFor('a'),idFor('b'));});
