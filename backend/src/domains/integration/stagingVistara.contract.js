'use strict';
// Vistara Connect API contract, deliberately limited to an approved isolated staging run.
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const OID = /^[a-f0-9]{24}$/i;
const PHONE = /^(?:\+91)?[6-9]\d{9}$/;
const phone = value => typeof value === 'string' && PHONE.test(value.trim()) ? '+91' + value.trim().slice(-10) : null;
const clean = (v, n = 200) => typeof v === 'string' ? v.trim().slice(0,n) : '';
function config(env, db, now=Date.now()) {
  const maxSeconds = Number(env.GMS_VISTARA_AGENT_MAX_SECONDS);
  const expires = Date.parse(env.GMS_VISTARA_TEST_EXPIRES_AT || '');
  const approved = phone(env.GMS_VISTARA_TEST_PHONE);
  if (env.GMS_STAGING !== '1' || env.GMS_VISTARA_ENABLED !== '1' ||
      env.GMS_PREVIEW_NETNS || db !== 'gms_crm_vistara_staging' ||
      env.GMS_VISTARA_VERIFIED_AGENT !== '1' || ![120,180].includes(maxSeconds) ||
      !UUID.test(env.GMS_VISTARA_AGENT_ID || '') || !UUID.test(env.GMS_VISTARA_TEST_RUN || '') ||
      !OID.test(env.GMS_VISTARA_TEST_OWNER_ID || '') || !approved ||
      !env.GMS_VISTARA_API_KEY || !Number.isFinite(expires) || expires <= now || expires > now+864e5) return null;
  return { agentId: env.GMS_VISTARA_AGENT_ID, runId: env.GMS_VISTARA_TEST_RUN, ownerId: env.GMS_VISTARA_TEST_OWNER_ID,
    approved, maxSeconds, apiKey: env.GMS_VISTARA_API_KEY, expires };
}
function request(row, lead, cfg) {
  if (!cfg || row.provider !== 'WEBSITE' || !lead || row.status !== 'added' || lead.source !== 'Website' ||
      lead.isDeleted || String(lead.enquiryRefs?.[0]) !== String(row._id)) return null;
  let data; try { data=JSON.parse(row.raw); } catch { return null; }
  if (!data || data.staging_test !== true || data.call_consent !== true || data.recording_consent !== true ||
      data.test_run !== cfg.runId) return null;
  // The destination is the submitted mobile, never a hard-coded test number.
  const submitted = phone(data.phone ?? data.mobile ?? data.mobileNumber);
  if (!submitted || submitted !== phone(lead.phone) || submitted !== cfg.approved) return null;
  const name = clean(lead.contactPerson), service=clean(lead.requirement?.type);
  if (!name || !service) return null;
  return {phone:submitted,agentId:cfg.agentId,name,metadata:{customer_name:name,lead_source:'Website',
    requested_service:service,business_name:clean(lead.companyName),crm_intake_id:String(row._id),crm_lead_id:String(lead._id),staging_test:'true'}};
}
const STATUS={completed:'Connected','no-answer':'No Answer',busy:'Busy',failed:'Failed',canceled:'Failed'};
function exactDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const date = new Date(value);
  const [year, month, day] = value.slice(0,10).split('-').map(Number);
  const calendar = new Date(Date.UTC(year,month-1,day));
  return Number.isFinite(date.getTime()) && calendar.getUTCFullYear()===year && calendar.getUTCMonth()===month-1 && calendar.getUTCDate()===day ? date : null;
}
function consentAnswer(answers) {
  const v = answers?.['Test lead service, interest, consent and follow-up'];
  if (typeof v !== 'string') return false;
  return /(?:^|[;\n])\s*consent\s*=\s*yes\s*(?:;|\n|$)/i.test(v) && !/consent\s*=\s*(?:no|unknown)/i.test(v);
}
function recording(value) {
  try { const u=new URL(value); if (u.protocol==='https:' && !u.username && !u.password && !u.port &&
    ['media.vistaraai.in','pub-289b538dd626497894edab150e829e31.r2.dev'].includes(u.hostname)) return u.href; } catch {}
  return null;
}
function result(payload, job) {
  const d=payload?.data, m=d?.metadata;
  if (payload?.success !== true || payload.callId !== job.providerCallId ||
    !['call.completed','call.failed'].includes(payload.event) || !d ||
    m?.crm_intake_id !== String(job.intakeId) || m?.crm_lead_id !== String(job.leadId) ||
    phone(d.phone) !== job.phone || !Object.hasOwn(STATUS,d.status)) return null;
  const duration=Number(d.duration);
  const ended=exactDate(payload.timestamp);
  if (!Number.isFinite(duration) || duration < 0 || !ended) return null;
  const optOut=d.dnd===true || ['opt_out','wrong_number'].includes(d.outcome);
  const consent=consentAnswer(d.answers);
  const callback= !optOut && d.outcome==='callback' ? exactDate(d.callbackAt) : null;
  return { status:d.outcome==='wrong_number'?'Wrong Number':STATUS[d.status],duration,endTime:ended,
    consent,optOut,recordingUrl:consent?recording(d.recordingUrl):null,
    transcript:consent?clean(d.transcript,30000):'',summary:consent?clean(d.summary,4000):'',
    outcome:clean(d.outcome,80),callbackAt:callback && callback>ended ? callback:null,
    needsReview:duration>job.maxSeconds || (d.outcome==='callback' && (!callback || callback<=ended)) };
}
function localParts(date) {
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(x=>[x.type,x.value]));
  return {followupDate:parts.year+'-'+parts.month+'-'+parts.day,followupTime:parts.hour+':'+parts.minute};
}
module.exports={config,request,result,localParts,UUID};
