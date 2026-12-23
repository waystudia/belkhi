import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {Resolver} from 'node:dns/promises';
import nodemailer from 'nodemailer';

const env=process.env;
const qa=env.LOCAL_MAIL_TEST==='1' && env.DOMAIN==='127.0.0.1:8201';
const origin=(qa?'http://':'https://')+env.DOMAIN;
const base=env.SUPABASE_URL;
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||!env.SUPABASE_SERVICE_ROLE_KEY)throw Error('Missing local API');
const smtp=qa || !env.SMTP_PASS ? null : nodemailer.createTransport({
  host:'smtp.mail.selcloud.ru',port:1127,secure:true,auth:{user:env.SMTP_USER,pass:env.SMTP_PASS},
  connectionTimeout:6500,socketTimeout:10000,disableFileAccess:true,disableUrlAccess:true
});
// During initial provisioning Selectel accepts SMTP login before the domain is linked.
// Avoid issuing codes and registering users until the signing record is published.
const resolver=new Resolver({timeout:2000,tries:2});
let signingReady=qa, signingCheck, retryAfter=0;
async function ensureSender(){
  if(signingReady)return;
  if(!smtp||!env.MAIL_FROM||Date.now()<retryAfter)throw 503;
  signingCheck??=resolver.resolveTxt('selcloud._domainkey.'+env.DOMAIN)
    .then(rows=>rows.some(row=>/(?:^|;)\s*p\s*=\s*[a-z\d+/]+/i.test(row.join(''))))
    .catch(()=>false)
    .then(ready=>{
      signingReady=ready;
      if(!ready)retryAfter=Date.now()+15000;
      signingCheck=undefined;
    });
  await signingCheck;
  if(!signingReady)throw 503;
}
const buckets=new Map();
function limit(key,cap,seconds){
  const now=Date.now();
  let row=buckets.get(key);
  if(!row||row.end<now){row={end:now+seconds*1000,count:0};buckets.set(key,row);}
  if(++row.count>cap)throw 429;
}
setInterval(()=>{for(const [k,v] of buckets)if(v.end<Date.now())buckets.delete(k)},60000).unref();
async function request(path,body,token){
  const result=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    signal:AbortSignal.timeout(6000),redirect:'error',body:JSON.stringify(body)});
  if(!result.ok){await result.body?.cancel();throw result.status;}
  return result.status===204?null:result.json();
}
const service=(path,body)=>request(path,body,env.SUPABASE_SERVICE_ROLE_KEY);
const record=(p_action,p_email,p_purpose,p_id)=>service('/rest/v1/rpc/belkhi_mail_record',{p_action,p_email,p_purpose,p_id:p_id||null});

async function deliver(email,type,id,company){
  let state='failed';
  try {
    const signup=type==='signup';
    const result=await service('/auth/v1/admin/generate_link',{email,type,...(signup?{
      password:randomBytes(35).toString('base64url')+'!a8Z',data:{belkhi_registration:'email-first-v1',terms_version:consentVersion,personal_version:consentVersion,company_version:company?consentVersion:null}}:{})});
    if(result.verification_type!==type || !/^\d{6}$/.test(result.email_otp)||!result.hashed_token)throw Error();
    const url=origin+'/#mail-'+type+'?token='+encodeURIComponent(result.hashed_token);
    const code=result.email_otp;
    const label=signup?'Подтвердить почту':'Задать новый пароль';
    const subject=signup?'Строй Болх · Подтверждение почты':'Строй Болх · Восстановление пароля';
    const note='Код и ссылка действуют 10 минут. Никому не сообщайте код. Если вы не запрашивали письмо, проигнорируйте его.';
    const content={from:{name:'Строй Болх',address:env.MAIL_FROM},to:email,subject,
      text:label+' в Строй Болх. Введите код '+code+' или перейдите по ссылке '+url+'\n'+note,
      html:'<div lang="ru" style="color:#14291f;font:16px/1.5 Arial,sans-serif;max-width:460px;margin:20px auto;padding:24px;border:1px solid #dfe6df;border-radius:20px"><b style="color:#00753e;font-size:23px">Строй Болх</b><h2>'+label+'</h2>Введите код на сайте<div style="font-size:32px;letter-spacing:7px;font-weight:bold;margin:10px 0 24px">'+code+'</div>Или воспользуйтесь кнопкой<p><a href="'+url+'" style="background:#00753e;color:white;display:inline-block;text-decoration:none;padding:12px 22px;border-radius:10px">'+label+'</a></p><p style="font-size:14px;color:#51665a">'+note+'</p></div>'};
    if(qa){
      if(!/^[a-z0-9_-]+@example\.invalid$/.test(email))throw Error();
      await writeFile('/qa/'+email+'-'+type,JSON.stringify({code,url}),{mode:0o600});
    }else{
      const info=await smtp.sendMail(content);
      if(!info.accepted?.length) throw Error();
    }
    state='sent';
  }catch(error){
    // Never log addresses, provider response text, codes or links.
    console.error('mail delivery failed',type,Number.isInteger(error)?'auth':'smtp',
      Number.isInteger(error)?error:Number(error?.responseCode)||0);
  }
  await record(state,email,type,id);
}
const errors={400:'Проверьте введённые данные.',403:'Код или ссылка недействительны. Запросите новое письмо.',429:'Слишком много попыток. Попробуйте позже.',503:'Отправка временно недоступна. Попробуйте позже.'};
const consentVersion='2026-12-23.2';
const server=createServer({requestTimeout:12000},async(req,res)=>{
  res.setHeader('content-type','application/json');
  res.setHeader('cache-control','no-store');
  const reply=(value,status=200)=>{res.statusCode=status;res.end(JSON.stringify(value));};
  try{
    if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']?.split(';')[0]!=='application/json')throw 400;
    const ip=req.headers['x-real-ip']||req.socket.remoteAddress;
    limit('all'+ip,300,60);
    let data='';
    for await(const chunk of req){data+=chunk;if(data.length>1500)throw 400;}
    const body=JSON.parse(data);
    if(req.url==='/belkhi-mail/visit')return reply({},403);
    const type=body.type;
    const email=String(body.email||'').trim().toLowerCase();
    if(!['signup','recovery'].includes(type))throw 400;
    const valid=email.length<=254 && /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,63}$/.test(email);
    if(req.url==='/belkhi-mail/request'){
      if(type==='signup' && (body.agreement!==consentVersion || body.personal!==consentVersion))throw 400;
      if(!valid || (!qa && email.endsWith('.invalid')))throw 400;
      limit('send'+ip,12,900);
      const company=body.company===consentVersion;
      if(type==='signup'){
        const code=body.invite;
        if(typeof code!=='string'||!(company?/^[a-f0-9]{32}$/:/^[a-f0-9]{64}$/).test(code)||
          !await service('/rest/v1/rpc/belkhi_signup_invitation',{p_code:code,p_email:email,p_company:company})){
          return reply({message:'Приглашение недействительно, истекло или уже привязано к другой почте.'},403);
        }
      }
      await ensureSender();
      limit('delay'+email+type,1,qa?1:60);
      limit('addr'+email,6,3600);
      const id=await record('reserve',email,type);
      if(id==='limit')throw 503;
      // Do not expose which recipients have accounts or SMTP responses.
      reply({accepted:true},202);
      if(id!=='skip')void deliver(email,type,id,company).catch(()=>console.error('mail status update failed'));
      return;
    }
    if(req.url==='/belkhi-mail/verify'){
      limit('verify'+ip,25,600);
      const hash=body.hash;
      if(hash){if(typeof hash!=='string'|| !/^[a-zA-Z0-9_-]{32,160}$/.test(hash))throw 400;}
      else if(!valid||!/^\d{6}$/.test(body.code))throw 400;
      if(!hash)limit('verifyAddress'+email,7,600);
      let session;
      try{session=await request('/auth/v1/verify',hash?{type,token_hash:hash}:{type,email,token:body.code});}
      catch(e){throw e===429?429:403;}
      if(!session?.access_token||!session.user?.email)throw 403;
      await record('verified',session.user.email,type).catch(()=>console.error('verification counter failed'));
      return reply(session);
    }
    throw 400;
  }catch(e){const status=Object.hasOwn(errors,e)?e:503;reply({message:errors[status]},status);}
});
server.listen(Number(env.PORT),'127.0.0.1');
