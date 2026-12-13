// Real Auth + PostgREST, reachable only inside this run's disconnected network namespace.
// No existing container name, environment file, volume or database URL is accepted.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, unlinkSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import { log, error } from 'node:console';
import process from 'node:process';
import sharp from 'sharp';
import { chromium } from '@playwright/test';
import { createBloomverseServer } from '../deploy/server.mjs';
import { createBetaRegistration } from '../deploy/registration.mjs';
import { createPrivacy } from '../deploy/privacy.mjs';
import { createReplica, makeRecoveryKeys, saveDump, loadDump } from '../deploy/privacy-backup.mjs';
import { provisionJournal } from '../deploy/privacy-journal.mjs';
import { createOnlinePhotos } from '../deploy/photos.mjs';
import { createWidgetApi } from '../deploy/widgets.mjs';

const label = 'bv.integration=' + randomUUID();
const ids = [];
const start = Date.now();
const sha = v => createHash('sha256').update(v).digest('hex');
let secret = randomBytes(48).toString('hex');
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
function jwt(role) {
  const payload = encode({alg:'HS256',typ:'JWT'}) + '.' + encode({role,exp:Math.floor(Date.now()/1000)+900});
  return payload + '.' + createHmac('sha256',secret).update(payload).digest('base64url');
}
let serviceKey = jwt('service_role');
let publishableKey = jwt('anon');
let work = mkdtempSync(join(tmpdir(),'bv-auth-test-'));
let configPath = join(work,'online-config.json');
// Only a newly allocated subdirectory on the removable test drive is used.
const removable=process.argv[2]==='--usb-fixture';
const archive=mkdtempSync(join(removable?'D:/':tmpdir(),'bv-rehearsal-'));
const witness=mkdtempSync(join(tmpdir(),'bv-witness-'));
const custody=mkdtempSync(join(tmpdir(),'bv-custody-'));
const offline=join(custody,'offline');
const fixtureEnv={...process.env,BLOOM_PRIVACY_ARCHIVE:archive,BLOOM_PRIVACY_WITNESS:witness};
const customerLogins=new Map();
function discard(dir,pattern) {
  if (!existsSync(dir)) return;
  for (const file of readdirSync(dir)) {
    assert.match(file,pattern);
    unlinkSync(join(dir,file));
  }
  rmdirSync(dir);
}
const discardRuntime=()=>discard(work,/^(online-config\.json|privacy\.key|privacy\.sqlite|recovery\.required)$/);
function stopStack() {
  for(const id of ids.reverse()) {
    try{docker(['stop','--time','2',id]);}catch{ /* verified by run label below */ }
  }
  assert.equal(docker(['ps','-aq','--filter','label='+label]),'');
  ids.length=0;
}
let api = 'http://127.0.0.1:9999';
let rest = 'http://127.0.0.1:3000';
let bridge, gateway, privacy, stage = 'start';
let dropped = false;
function docker(args, input) {
  return execFileSync('docker', args, {input, encoding:'utf8',timeout:30000,stdio:['pipe','pipe','pipe']}).trim();
}
function launch(image, env, args=[]) {
  const id = docker(['run','--pull=never','--rm','--detach','--label',label,
    '--network',ids.length ? 'container:'+ids[0] : 'none','--read-only','--memory','512m','--cpus','1',
    '--tmpfs','/tmp:rw,size=300m,mode=1777', ...Object.keys(env).flatMap(k=>['--env',k+'='+env[k]]),
    ...(ids.length ? [] : ['--user','postgres','--entrypoint','sh']),image,...args]);
  assert.match(id,/^[a-f0-9]{64}$/);
  ids.push(id);
  const [info] = JSON.parse(docker(['inspect',id]));
  assert.equal(info.Config.Labels['bv.integration'],label.split('=')[1]);
  assert.equal(info.HostConfig.NetworkMode,ids.length===1?'none':'container:'+ids[0]);
  assert.equal(info.Mounts.filter(m=>m.Type!=='tmpfs').length,0);
}
let replacementRoot, database='postgres';
const sql = query => docker(['exec','-i',ids[0],'psql','-d',database,'-XqAt','-U','postgres','-h','/tmp','-v','ON_ERROR_STOP=1'],query);
async function ready(check) {
  for (let attempt=0;attempt<35;attempt++) {
    try { if (check()) return; } catch { /* the temporary process is starting */ }
    await wait(350);
  }
  throw new Error('Not ready');
}
const listen = server => new Promise((resolve,reject)=>{
  server.once('error',reject);
  server.listen(0,'127.0.0.1',()=>resolve(server.address().port));
});

// Local routing shim in place of Kong. Inputs and auth headers stay off the command line.
function forward(req, res) {
  const auth = req.url.startsWith('/auth/v1/');
  if (!/^\/(auth\/v1\/(token\?grant_type=(password|refresh_token)|admin\/users|user)|rest\/v1\/rpc\/bv_[a-z_]+)$/.test(req.url)
      || req.method !== (req.url==='/auth/v1/user'?'GET':'POST') || !/^Bearer [A-Za-z0-9_.-]+$/.test(req.headers.authorization ?? '')) {
    res.writeHead(400).end(); return;
  }
  const chunks = [];
  req.on('data', c=>chunks.push(c));
  req.on('end',()=>{
    const target = auth ? api + req.url.slice(8) : rest + req.url.slice(8);
    const client = spawn('docker',['exec','-i',ids[0],'curl','--silent','--max-time','5','--config','-',
      '--write-out','\\n%{http_code}',target],{stdio:['pipe','pipe','ignore']});
    const response=[];
    client.stdout.on('data', c=>response.push(c));
    client.stdin.on('error',()=>{});
    client.stdin.end('header = "Content-Type: application/json"\nheader = "Authorization: '+req.headers.authorization+
      '"\n'+(req.method==='GET'?'':'data-binary = '+JSON.stringify(Buffer.concat(chunks).toString())+'\n'));
    client.on('close',code=>{
      const raw=Buffer.concat(response).toString();
      if(code || !/\n[1-5]\d\d$/.test(raw)) {res.writeHead(502).end();return;}
      if (!dropped && req.url.endsWith('/bv_complete_invite') && raw.endsWith('200')) {
        dropped = true; // Simulate a lost success after the database committed.
        res.writeHead(502).end(); return;
      }
      res.writeHead(Number(raw.slice(-3)),{'content-type':'application/json'}).end(raw.slice(0,-4));
    });
  });
}
try {
  stage='database';
  async function startDB() {
  launch('supabase/postgres:17.6.1.136',{},['-c',
    'initdb -D /tmp/data -U postgres --auth=trust --no-locale -E UTF8 >/tmp/init.log && exec postgres -D /tmp/data -k /tmp -c listen_addresses=127.0.0.1']);
  await ready(()=>sql('select 1;')==='1');
  sql(`create role anon; create role authenticated; create role service_role bypassrls;
    create role authenticator login noinherit; grant anon,authenticated,service_role to authenticator;
    create role supabase_auth_admin login; create schema auth authorization supabase_auth_admin;
    alter role supabase_auth_admin set search_path=auth,public;
    grant usage on schema auth to anon,authenticated,service_role;`);
  }
  await startDB();
  stage='auth';
  async function startAuth(port) {
  api='http://127.0.0.1:'+port;
  launch('supabase/gotrue:v2.198.0',{
    GOTRUE_API_HOST:'127.0.0.1',GOTRUE_API_PORT:String(port),API_EXTERNAL_URL:api,
    GOTRUE_SITE_URL:api,GOTRUE_DB_DRIVER:'postgres',GOTRUE_DB_DATABASE_URL:'postgres://supabase_auth_admin@127.0.0.1:5432/'+database+'?sslmode=disable',
    GOTRUE_JWT_SECRET:secret,GOTRUE_JWT_AUD:'authenticated',GOTRUE_JWT_ADMIN_ROLES:'service_role',
    GOTRUE_JWT_DEFAULT_GROUP_NAME:'authenticated',GOTRUE_DISABLE_SIGNUP:'true',
    GOTRUE_EXTERNAL_EMAIL_ENABLED:'true',GOTRUE_MAILER_AUTOCONFIRM:'true',
  });
  await ready(()=>docker(['exec',ids[0],'curl','-fsS',api+'/health']).includes('version'));
  }
  await startAuth(9999);
  stage='migrations';
  sql(`create or replace function auth.uid() returns uuid language sql stable as $$
    select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
  $$;`);
  for(const f of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()) sql(readFileSync('supabase/migrations/'+f));
  stage='rest';
  async function startRest(port) {
  rest='http://127.0.0.1:'+port;
  launch('postgrest/postgrest:v14.18',{
    PGRST_SERVER_PORT:String(port),
    PGRST_DB_URI:'postgres://authenticator@127.0.0.1:5432/'+database+'?sslmode=disable',
    PGRST_JWT_SECRET:secret,PGRST_DB_SCHEMAS:'public',PGRST_DB_ANON_ROLE:'anon',PGRST_SERVER_HOST:'127.0.0.1',
  });
  await ready(()=>docker(['exec',ids[0],'curl','-fsS',rest+'/']).includes('swagger'));
  }
  await startRest(3000);
  stage='gateway';
  writeFileSync(configPath,JSON.stringify({publishableKey}));
  bridge=createServer(forward);
  let upstreamPort=await listen(bridge);
  provisionJournal(work);
  makeRecoveryKeys(offline);
  const makePrivacy=publicKey=>createPrivacy({directory:work,serviceKey,publishableKey,upstreamPort,retryMs:60000,
    replica:createReplica({directory:work,archive,witness,publicKey})});
  privacy=makePrivacy(readFileSync(join(offline,'public.pem')));
  await privacy.initialize({bind:true});
  const makeGateway=()=>createBloomverseServer({privacy,configPath,distDir:join(process.cwd(), "dist"),privateEnvPath:join(work,'empty'),upstreamPort,
    onlinePhotos:createOnlinePhotos({serviceKey,publishableKey,upstreamPort}),
    betaRegistration:createBetaRegistration({serviceKey,upstreamPort}), widgetApi:createWidgetApi({serviceKey,upstreamPort})});
  gateway=makeGateway();
  let port=await listen(gateway);
  async function post(path,body,access) {
    const response=await globalThis.fetch('http://127.0.0.1:'+port+'/api/'+path,{method:'POST',
      headers:{'content-type':'application/json',...(access && {authorization:'Bearer '+access})},
      body:JSON.stringify(body),redirect:'error',signal:globalThis.AbortSignal.timeout(14000)});
    return {status:response.status,data:await response.json().catch(()=>null)};
  }
  let ownerId,oldRefresh,oldInvite,latestPassword;
  async function register(index,email){
    stage='register-'+index;
    const invite=randomBytes(32).toString('base64url');
    sql("select public.bv_issue_invite('"+sha(invite)+"');");
    const person={email:email??'participant'+index+'@example.test',password:randomBytes(20).toString('hex')};
    customerLogins.set(index,person);
    latestPassword=person.password;
    const signup=()=>post('beta/register',{...person,invite,acceptedRules:true});
    const results=await Promise.all([signup(),signup()]);
    assert.deepEqual(results.map(response=>response.status).sort(),[201,400]);
    if(index===1) first=person;
    assert.equal((await post('beta/register',{...person,invite,acceptedRules:true})).status,400);
    stage='sign-in-'+index;
    const auth=await post('auth/v1/token?grant_type=password',person,publishableKey);
    assert.equal(auth.status,200);
    assert.ok(auth.data?.access_token);
    if(index===1){ownerId=auth.data.user.id;oldRefresh=auth.data.refresh_token;oldInvite=invite;}
    return auth.data.access_token;
  }
  let first;
  const a=await register(1);
  let b=await register(2);
  assert.equal(dropped,true);
  log('PASS real invitation, replay refusal and password sign-in for two temporary accounts');
  const rpc=(session,name,body={})=>post('rest/v1/rpc/bv_'+name,body,session);
  stage='garden';
  const created=await rpc(a,'create_plant',{p_name:'Synthetic',p_species:'Фикус',p_avatar:'fred'});
  assert.equal(created.status,200);
  const plant=created.data;
  assert.equal((await rpc(b,'my_plants')).data.length,0);
  stage='private photo';
  const jpeg=await sharp({create:{width:48,height:32,channels:3,background:'#284d3b'}}).jpeg()
    .withExif({IFD0:{ImageDescription:'Private test'}}).toBuffer();
  const photo=await post('beta/photos',{plantId:plant,date:'2026-11-01',caption:'',inputBase64:jpeg.toString('base64')},a);
  assert.equal(photo.status,201);
  const photoId=photo.data.id;
  assert.match(photoId,/^[a-f0-9-]{36}$/);
  const imageUrl='http://127.0.0.1:'+port+'/api/beta/photos/'+photoId;
  const image=(session,share)=>globalThis.fetch(imageUrl,{
    method:share===undefined?'GET':'PATCH',headers:{...(session&&{authorization:'Bearer '+session}),'content-type':'application/json'},
    body:share===undefined?undefined:JSON.stringify({requestPublication:share}),redirect:'error',
  });
  assert.equal((await image()).status,401);
  assert.equal((await image(b)).status,404);
  const bytes=await image(a);
  assert.equal(bytes.status,200);
  assert.equal((await sharp(Buffer.from(await bytes.arrayBuffer())).metadata()).exif,undefined);
  stage='soil check';
  assert.match(plant,/^[a-f0-9-]{36}$/);

  const care=(id)=>rpc(a,'game_action',{p_action:'care',p_plant_id:plant,p_request_id:id,p_payload:{outcome:'no_action'}});
  const id=randomUUID();
  const [one,retry,second]=await Promise.all([care(id),care(id),care(randomUUID())]);
  assert.equal(one.status,200);
  assert.deepEqual(one,retry);
  assert.equal(second.status,200);
  assert.equal(one.data.xp+second.data.xp,20);
  const snapshot=await rpc(a,'game_snapshot',{p_plant_id:plant});
  assert.equal(snapshot.data.care.streak.current,1);
  assert.equal(snapshot.data.journal.filter(entry=>entry.kind==='care').length,2);
  log('PASS concurrent signups, lost completion response, no-water check, replay and single credit');

  const issue=(session,code)=>rpc(session,'widget_issue',{p_plant:plant,p_platform:'android',p_digest:sha(code)});
  const widget=(action,access,code)=>post('beta/widget',{action,...(code && {code})},access);
  stage='browser sign-in';
  const base='http://127.0.0.1:'+port;
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',locale:'en-US'});
    page.setDefaultTimeout(9000);
    await page.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
    await page.addInitScript(()=>Object.defineProperty(globalThis.navigator,'clipboard',{value:undefined}));
    await page.goto(base+'/online/garden');
    await page.locator('input[name=email]').fill(first.email);
    await page.locator('input[name=password]').fill(first.password);
    await page.locator('form button[type=submit]').click();
    stage='browser pairing';
    await page.locator('.bv-widget-open').click();
    const dialog=page.getByRole('dialog');
    await dialog.getByRole('button',{name:'Windows'}).click();
    await dialog.locator('.bv-primary').click();
    await dialog.getByRole('button',{name:'Copy link'}).click();
    const code=(await dialog.getByRole('textbox').inputValue()).split('#widget=')[1];
    const connected=await widget('claim',null,code);
    assert.equal(connected.status,200);
    assert.equal(connected.data.plantId,plant);
    await dialog.getByRole('button',{name:'Refresh',exact:true}).click();
    await dialog.getByText('Windows · Connected').waitFor();
    await dialog.getByRole('button',{name:'Revoke'}).click();
    await dialog.getByText('No devices for this plant yet.').waitFor();
    assert.equal((await widget('refresh',connected.data.accessToken)).status,401);
    log('PASS mobile browser sign-in, garden, link, device claim, browser revoke, refresh denied');
  } finally { await browser.close(); }
  stage='expired and replaced codes';
  const old=randomBytes(32).toString('hex'), newer=randomBytes(32).toString('hex');
  assert.equal((await issue(a,old)).status,200);
  assert.equal((await issue(a,newer)).status,200);
  assert.equal((await widget('claim',null,old)).status,401);
  sql("update bloomverse_private.bv_widgets set expires_at=now()-interval '1 second' where code_digest='"+sha(newer)+"';");
  assert.equal((await widget('claim',null,newer)).status,401);
  stage='owner isolation';
  const code=randomBytes(32).toString('hex');
  assert.ok([401,403].includes((await issue(b,code)).status));
  const link=await issue(a,code);
  assert.equal(link.status,200);
  assert.equal((await rpc(b,'widget_list')).data.length,0);
  assert.equal((await rpc(a,'widget_list')).data.length,1);
  assert.equal((await rpc(a,'widget_device')).status,404);
  stage='concurrent claim';
  const responses=await Promise.all([widget('claim',null,code),widget('claim',null,code)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,401]);
  const claimed=responses.find(r=>r.status===200).data;
  assert.deepEqual(Object.keys(claimed).sort(),['accessToken','avatar','personality','plantId','version']);
  assert.equal(claimed.plantId,plant);
  assert.equal(claimed.avatar,'fred');
  const access=claimed.accessToken;
  stage='refresh/revoke';
  assert.equal((await rpc(access,'my_plants')).status,403);
  assert.equal((await widget('refresh',a)).status,401);
  await rpc(b,'widget_revoke',{p_id:link.data.id});
  const refreshed=await widget('refresh',access);
  assert.equal(refreshed.status,200);
  assert.deepEqual(Object.keys(refreshed.data).sort(),['avatar','personality','plantId','version']);
  assert.equal((await rpc(a,'widget_revoke',{p_id:link.data.id})).data,true);
  assert.equal((await widget('refresh',access)).status,401);
  log('PASS private plant, owner-only code, concurrent single use, token scope, refresh and owner revocation');
  stage='two private plants of the same species';
  const peer=await rpc(b,'create_plant',{p_name:'Second',p_species:'Фикус',p_avatar:'fred'});
  assert.equal(peer.status,200);
  const peerId=peer.data;
  const peerCode=randomBytes(32).toString('hex');
  const peerIssue=await rpc(b,'widget_issue',{p_plant:peerId,p_platform:'ios',p_digest:sha(peerCode)});
  assert.equal(peerIssue.status,200);
  const peerClaim=await widget('claim',null,peerCode);
  assert.equal(peerClaim.data.plantId,peerId);
  assert.equal(peerClaim.data.avatar,claimed.avatar);
  assert.notEqual(peerId,plant);
  const profile=viewer=>rpc(viewer,'game_public_profile',{p_plant_id:plant});
  assert.equal((await profile(b)).status,403);
  assert.equal((await profile(publishableKey)).status,401);
  const open=(session,id)=>rpc(session,'set_plant_public',{p_plant_id:id,p_is_public:true});
  assert.equal((await open(a,plant)).status,200);
  assert.equal((await open(b,peerId)).status,200);
  assert.equal((await profile(b)).data.plant.id,plant);
  stage='friend and photo review';
  for (const [viewer,from,to] of [[a,plant,peerId],[b,peerId,plant]]) {
    assert.equal((await rpc(viewer,'follow_plant',{p_from_plant_id:from,p_to_plant_id:to,p_following:true})).status,200);
  }
  const message=()=>rpc(a,'send_message',{p_sender_plant_id:plant,p_recipient_plant_id:peerId,p_body:'Synthetic message'});
  assert.equal((await message()).status,200);
  assert.equal((await image(b)).status,404);
  assert.equal((await image(a,true)).status,200);
  assert.equal((await image(b)).status,404);
  assert.equal(sql("select bloomverse_private.bv_photo_review('"+photoId+"',true);"),'t');
  assert.equal((await image(b)).status,200);
  assert.equal((await image(a,false)).status,200);
  assert.equal((await image(b)).status,404);
  stage='block and export';
  assert.equal((await rpc(b,'block_plant',{p_target_plant_id:plant,p_blocked:true})).data,true);
  assert.equal((await profile(b)).status,403);
  assert.equal((await message()).status,403);
  const exported=await rpc(a,'export_my_data');
  assert.equal(exported.status,200);
  assert.ok(JSON.stringify(exported.data).includes(plant));
  assert.ok(!JSON.stringify(exported.data).includes(sha(access)));
  log('PASS guest, same species, private JPEG, EXIF removal, manual review, unshare, friendship, block and export');
  for (const action of ['unlink','clear']) {
    stage=action;
    const next=randomBytes(32).toString('hex');
    assert.equal((await issue(a,next)).status,200);
    const claimed=await widget('claim',null,next);
    assert.equal(claimed.status,200);
    const token=claimed.data.accessToken;
    assert.equal((action==='unlink'?await widget('unlink',token):await rpc(a,'delete_my_data')).status,200);
    assert.equal((await widget('refresh',token)).status,401);
  }
  assert.equal((await rpc(b,'my_plants')).data[0].id,peerId);
  assert.equal((await widget('refresh',peerClaim.data.accessToken)).data.plantId,peerId);
  sql("update bloomverse_private.bv_widgets set expires_at=now()-interval '1 second' where token_digest='"+sha(peerClaim.data.accessToken)+"';");
  assert.equal((await widget('refresh',peerClaim.data.accessToken)).status,401);
  assert.equal((await image(a)).status,404);
  log('PASS client unlink and garden clearing invalidate access');
  stage='closure preparation';
  assert.match(ownerId,/^[a-f0-9-]{36}$/);
  const newPlant=(await rpc(a,'create_plant',{p_name:'Recovery',p_species:'Фикус',p_avatar:'fred'})).data;
  assert.match(newPlant,/^[a-f0-9-]{36}$/);
  const addPhoto=(owner,id)=>post('beta/photos',{plantId:id,date:'2026-11-01',caption:'',inputBase64:jpeg.toString('base64')},owner);
  const ownPhoto=await addPhoto(a,newPlant),otherPhoto=await addPhoto(b,peerId);
  assert.equal(ownPhoto.status,201);
  assert.equal(otherPhoto.status,201);
  const keptJpeg=await sharp({create:{width:64,height:40,channels:3,background:'#abc678'}}).jpeg().toBuffer();
  const keptPhoto=await post('beta/photos',{plantId:peerId,date:'2026-11-02',caption:'',inputBase64:keptJpeg.toString('base64')},b);
  assert.equal(keptPhoto.status,201);
  const retained=await globalThis.fetch('http://127.0.0.1:'+port+'/api/beta/photos/'+keptPhoto.data.id,
    {headers:{authorization:'Bearer '+b},redirect:'error'});
  assert.equal(retained.status,200);
  const retainedHash=sha(Buffer.from(await retained.arrayBuffer()));
  const savedState=(await rpc(b,'game_snapshot',{p_plant_id:peerId})).data;
  const newCode=randomBytes(32).toString('hex');
  assert.equal((await rpc(a,'widget_issue',{p_plant:newPlant,p_platform:'ios',p_digest:sha(newCode)})).status,200);
  const linkToken=(await widget('claim',null,newCode)).data.accessToken;
  const publish=body=>rpc(b,'publish_post',{p_plant_id:peerId,p_body:body});
  const keep=(await publish('Keep')).data, remove=(await publish('Remove')).data;
  for(const id of [keep,remove,peerId]) assert.match(id,/^[a-f0-9-]{36}$/);
  sql("insert into bloomverse_private.bv_push_subscriptions(owner_id,endpoint,p256dh,auth_key,timezone,language) values ('"+ownerId+"','https://example.invalid/fixture',repeat('a',87),repeat('b',22),'UTC','en');");
  const closeAccount=(token,params={})=>post('beta/account/close',{confirm:'CLOSE',password:first.password,...params},token);
  const initialTip=privacy.tip;
  assert.equal((await closeAccount(a,{confirm:'NO'})).status,400);
  assert.equal((await closeAccount(a,{userId:peerId})).status,400);
  assert.equal((await closeAccount(null)).status,401);
  assert.equal((await closeAccount(a,{password:'wrong-password'})).status,403);
  assert.equal((await rpc(a,'privacy_apply')).status,404);
  assert.equal(privacy.tip,initialTip);
  assert.equal((await rpc(a,'my_plants')).data[0].id,newPlant);
  // Snapshot includes the soon-to-be-deleted account, private photo and device.
  let clearOnly=await register(4);
  assert.equal((await rpc(clearOnly,'create_plant',{p_name:'Clear only',p_species:'Фикус',p_avatar:'fred'})).status,200);
  stage='dump before erasure';
  const dumpTime=Date.now();
  saveDump(work,archive,'old',execFileSync('docker',['exec',ids[0],'pg_dump','-h','/tmp','-U','postgres','-Fc','postgres'],
    {timeout:30000,maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']}));
  assert.equal((await rpc(clearOnly,'delete_my_data')).data,true);
  assert.equal((await rpc(a,'delete_my_post',{p_post_id:remove})).data,false);
  assert.equal((await rpc(b,'delete_my_post',{p_post_id:remove})).data,true);
  const photoRequest=(user,id,method='GET')=>globalThis.fetch('http://127.0.0.1:'+port+'/api/beta/photos/'+id,{
    method,headers:{authorization:'Bearer '+user},redirect:'error'});
  assert.equal((await photoRequest(a,otherPhoto.data.id,'DELETE')).status,404);
  assert.equal((await photoRequest(b,otherPhoto.data.id,'DELETE')).status,200);
  stage='injected Auth transaction failure';
  sql(`create function auth.fixture_reject() returns trigger language plpgsql as $body$
    begin raise exception 'synthetic interruption'; end; $body$;
    create trigger fixture_hold before delete on auth.users for each row execute function auth.fixture_reject();`);
  const pending=await closeAccount(a);
  assert.equal(pending.status,202);
  assert.equal(pending.data.status,'pending');
  assert.equal((await rpc(a,'my_plants')).status,503);
  assert.equal(sql("select count(*) from auth.users where id='"+ownerId+"';"),'1');
  assert.equal(sql("select count(*) from public.bv_plants where id='"+newPlant+"';"),'1');
  sql('drop trigger fixture_hold on auth.users; drop function auth.fixture_reject();');
  const tip=privacy.tip;
  const shutdown=async()=>{
    gateway.closeAllConnections();
    await new Promise(resolve=>gateway.close(resolve));
    await privacy.close();
  };
  await shutdown();
  stage='restart after Auth rollback';
  privacy=makePrivacy();
  assert.equal(await privacy.initialize(),tip);
  gateway=makeGateway();
  port=await listen(gateway);
  async function verifyErasure() {
    const phase=database==='recovered'?'restored':'original';
    stage=phase+' active peer';
    assert.equal((await rpc(clearOnly,'my_beta_status')).data,'active');
    assert.deepEqual((await rpc(clearOnly,'my_plants')).data,[]);
    stage=phase+' old access';
    const rejected=database==='recovered'?401:403;
    assert.equal((await rpc(a,'my_plants')).status,rejected);
    assert.equal((await rpc(a,'export_my_data')).status,rejected);
    stage=phase+' device and photos';
    assert.equal((await widget('refresh',linkToken)).status,401);
    assert.equal((await photoRequest(b,ownPhoto.data.id)).status,404);
    assert.equal((await photoRequest(b,otherPhoto.data.id)).status,404);
    const recoveredPhoto=await photoRequest(b,keptPhoto.data.id);
    assert.equal(recoveredPhoto.status,200);
    assert.equal(sha(Buffer.from(await recoveredPhoto.arrayBuffer())),retainedHash);
    assert.equal((await photoRequest(clearOnly,keptPhoto.data.id)).status,404);
    const state=(await rpc(b,'game_snapshot',{p_plant_id:peerId})).data;
    assert.equal(state.progress.xp,savedState.progress.xp);
    assert.equal(state.wallet.coins,savedState.wallet.coins);
    assert.deepEqual(state.journal,savedState.journal);
    stage=phase+' sign in and refresh';
    assert.equal((await post('auth/v1/token?grant_type=password',first,publishableKey)).status,400);
    assert.equal((await post('auth/v1/token?grant_type=refresh_token',{refresh_token:oldRefresh},publishableKey)).status,400);
    assert.equal((await rpc(b,'my_plants')).data[0].id,peerId);
    assert.equal(sql("select count(*) from public.bv_posts where id='"+keep+"';"),'1');
    assert.equal(sql("select count(*) from public.bv_posts where id='"+remove+"';"),'0');
    stage=phase+' private records';
    const missing=['auth.users:id','auth.identities:user_id','auth.sessions:user_id','auth.refresh_tokens:user_id',
      'bloomverse_private.bv_photo_uploads:owner_id','bloomverse_private.bv_push_subscriptions:owner_id',
      'bloomverse_private.bv_widgets:owner_id','bloomverse_private.bv_beta_members:user_id',
      'bloomverse_private.bv_beta_invites:claim_nonce','public.bv_plants:owner_id'].map(spec=>{
      const [table,col]=spec.split(':');
      return "select count(*) from "+table+" where "+col+"::text='"+ownerId+"'";
    });
    assert.equal(sql('select sum(n) from ('+missing.join(' union all ')+') as counts(n);'),'0');
    assert.equal(sql("select count(*) from auth.audit_log_entries where payload::text like '%"+ownerId+"%';"),'0');
    assert.equal(sql("select count(*) from bloomverse_private.bv_photos where plant_id='"+newPlant+"';"),'0');
    assert.equal(sql("select count(*) from bloomverse_private.bv_beta_invites where token_hash='"+sha(oldInvite)+"';"),'0');
  }
  stage='verify after closure';
  await verifyErasure();
  log('PASS wrong password, no mutation, transactional rollback, restart, old access/refresh rejected, peer preserved');
  await shutdown();
  stage='complete loss of original stack';
  const lostAt=Date.now();
  bridge.closeAllConnections();
  await new Promise(resolve=>bridge.close(resolve));
  privacy=undefined;
  stopStack();
  discardRuntime();
  assert.ok(!existsSync(work));
  // Only the client test credentials and the independent stores survive.
  // Rotate every server signing credential and rebuild the network and DB.
  secret=randomBytes(48).toString('hex');
  publishableKey=jwt('anon');
  serviceKey=jwt('service_role');
  log('PASS original DB/Auth/REST removed, gateway stopped, runtime including SQLite and key gone');
  stage='offline import in separate process';
  replacementRoot=mkdtempSync(join(tmpdir(),'bv-replacement-'));
  work=join(replacementRoot,'runtime');
  configPath=join(work,'online-config.json');
  execFileSync(process.execPath,['deploy/recovery.mjs','restore',work,offline],
    {env:fixtureEnv,stdio:'pipe',timeout:30000});
  writeFileSync(configPath,JSON.stringify({publishableKey}));
  stage='restore old DB into isolated target';
  await startDB();
  sql('create database recovered;');
  database='recovered';
  execFileSync('docker',['exec','-i',ids[0],'pg_restore','--exit-on-error','--single-transaction','-h','/tmp','-U','postgres','-d',database],
    {input:loadDump(work,archive,'old'),timeout:30000,stdio:'pipe'});
  assert.equal(sql("select count(*) from auth.users where id='"+ownerId+"';"),'1');
  assert.equal(sql("select count(*) from bloomverse_private.bv_photos where plant_id='"+newPlant+"';"),'1');
  await startAuth(9998);
  await startRest(3001);
  stage='independent recovery gate';
  bridge=createServer(forward);
  upstreamPort=await listen(bridge);
  privacy=makePrivacy();
  await assert.rejects(privacy.initialize(),/Imported journal requires explicit recovery/);
  await assert.rejects(privacy.initialize({recoveryTip:initialTip}));
  assert.equal(privacy.ready,false);
  const recoveredTip=execFileSync(process.execPath,['deploy/recovery.mjs','witness-tip'],
    {env:{...process.env,BLOOM_PRIVACY_WITNESS:witness},encoding:'utf8',stdio:'pipe',timeout:10000}).trim();
  assert.equal(recoveredTip,tip);
  assert.equal(await privacy.initialize({recoveryTip:recoveredTip}),tip);
  assert.equal(await privacy.initialize(),tip);
  gateway=makeGateway();
  port=await listen(gateway);
  stage='verify after restore';
  async function reenter(index) {
    const login=await post('auth/v1/token?grant_type=password',customerLogins.get(index),publishableKey);
    assert.equal(login.status,200);
    return login.data.access_token;
  }
  b=await reenter(2);
  clearOnly=await reenter(4);
  await verifyErasure();
  log('PASS fresh sign-in, retained JPEG byte hash and privacy, XP, wallet and journal');
  log(JSON.stringify({removable,lossToVerifiedAccessMs:Date.now()-lostAt,backupAgeAtLossMs:lostAt-dumpTime,
    verifiedRecords:readdirSync(witness).filter(name=>name.endsWith('.ack')).length-1}));
  stage='verification after fresh login';
  assert.equal((await post('beta/register',{...first,invite:oldInvite,acceptedRules:true})).status,400);
  const rebuilt=await rpc(clearOnly,'create_plant',{p_name:'Rebuilt',p_species:'Фикус',p_avatar:'fred'});
  assert.equal(rebuilt.status,200);
  await privacy.initialize();
  assert.equal((await rpc(clearOnly,'my_plants')).data[0].id,rebuilt.data);
  log('PASS cleared garden stays empty after restore, retains sign-in, later planting survives replay');
  const replacement=await register(3,first.email);
  assert.equal((await rpc(replacement,'my_plants')).data.length,0);
  assert.equal((await rpc(replacement,'my_beta_status')).data,'active');
  stage='full closure success';
  const closed=await closeAccount(replacement,{password:latestPassword});
  assert.equal(closed.status,200);
  assert.equal(closed.data.status,'closed');
  assert.equal((await rpc(b,'my_plants')).data[0].id,peerId);
  log('PASS real pre-deletion pg_restore, stale tip rejected, repeated replay, erased photo/post absent, new account independent');

} catch (err) {
  if (stage==='migrations') error(err.stderr?.toString().slice(-400));
  error('FAIL '+stage,err.name === 'AssertionError' && typeof err.actual === 'number' ? err.actual : err.name);
  process.exitCode=1;
} finally {
  for (const server of [gateway,bridge]) {server?.closeAllConnections();server?.close();}
  await privacy?.close();
  stopStack();
  discardRuntime();
  if (replacementRoot) rmdirSync(replacementRoot);
  discard(archive,/^(journal\.wrap|old\.dump\.enc|\d{12}\.bv)(\.part-[a-f0-9-]{36})?$/);
  discard(witness,/^\d{12}\.ack(\.part-[a-f0-9-]{36})?$/);
  discard(offline,/^(recovery|public)\.pem(\.part-[a-f0-9-]{36})?$/);
  rmdirSync(custody);
  log('PASS temporary stores and containers removed in',Date.now()-start,'ms total');
}
