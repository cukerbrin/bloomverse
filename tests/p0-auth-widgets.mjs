// Real Auth + PostgREST, reachable only inside this run's disconnected network namespace.
// No existing container name, environment file, volume or database URL is accepted.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, unlinkSync, rmdirSync, writeFileSync } from 'node:fs';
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
import { createOnlinePhotos } from '../deploy/photos.mjs';
import { createWidgetApi } from '../deploy/widgets.mjs';

const label = 'bv.integration=' + randomUUID();
const ids = [];
const start = Date.now();
const sha = v => createHash('sha256').update(v).digest('hex');
const secret = randomBytes(48).toString('hex');
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
function jwt(role) {
  const payload = encode({alg:'HS256',typ:'JWT'}) + '.' + encode({role,exp:Math.floor(Date.now()/1000)+900});
  return payload + '.' + createHmac('sha256',secret).update(payload).digest('base64url');
}
const serviceKey = jwt('service_role');
const publishableKey = jwt('anon');
const work = mkdtempSync(join(tmpdir(),'bv-auth-test-'));
const configPath = join(work,'online-config.json');
const api = 'http://127.0.0.1:9999';
const rest = 'http://127.0.0.1:3000';
let bridge, gateway, stage = 'start';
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
const sql = query => docker(['exec','-i',ids[0],'psql','-XqAt','-U','postgres','-h','/tmp','-v','ON_ERROR_STOP=1'],query);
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
  if (!/^\/(auth\/v1\/(token\?grant_type=password|admin\/users|user)|rest\/v1\/rpc\/bv_[a-z_]+)$/.test(req.url)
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
  launch('supabase/postgres:17.6.1.136',{},['-c',
    'initdb -D /tmp/data -U postgres --auth=trust --no-locale -E UTF8 >/tmp/init.log && exec postgres -D /tmp/data -k /tmp -c listen_addresses=127.0.0.1']);
  await ready(()=>sql('select 1;')==='1');
  sql(`create role anon; create role authenticated; create role service_role bypassrls;
    create role authenticator login noinherit; grant anon,authenticated,service_role to authenticator;
    create role supabase_auth_admin login; create schema auth authorization supabase_auth_admin;
    alter role supabase_auth_admin set search_path=auth,public;
    grant usage on schema auth to anon,authenticated,service_role;`);
  stage='auth';
  launch('supabase/gotrue:v2.198.0',{
    GOTRUE_API_HOST:'127.0.0.1',GOTRUE_API_PORT:'9999',API_EXTERNAL_URL:api,
    GOTRUE_SITE_URL:api,GOTRUE_DB_DRIVER:'postgres',GOTRUE_DB_DATABASE_URL:'postgres://supabase_auth_admin@127.0.0.1:5432/postgres?sslmode=disable',
    GOTRUE_JWT_SECRET:secret,GOTRUE_JWT_AUD:'authenticated',GOTRUE_JWT_ADMIN_ROLES:'service_role',
    GOTRUE_JWT_DEFAULT_GROUP_NAME:'authenticated',GOTRUE_DISABLE_SIGNUP:'true',
    GOTRUE_EXTERNAL_EMAIL_ENABLED:'true',GOTRUE_MAILER_AUTOCONFIRM:'true',
  });
  await ready(()=>docker(['exec',ids[0],'curl','-fsS',api+'/health']).includes('version'));
  stage='migrations';
  sql(`create or replace function auth.uid() returns uuid language sql stable as $$
    select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
  $$;`);
  for(const f of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()) sql(readFileSync('supabase/migrations/'+f));
  stage='rest';
  launch('postgrest/postgrest:v14.18',{
    PGRST_DB_URI:'postgres://authenticator@127.0.0.1:5432/postgres?sslmode=disable',
    PGRST_JWT_SECRET:secret,PGRST_DB_SCHEMAS:'public',PGRST_DB_ANON_ROLE:'anon',PGRST_SERVER_HOST:'127.0.0.1',
  });
  await ready(()=>docker(['exec',ids[0],'curl','-fsS',rest+'/']).includes('swagger'));
  stage='gateway';
  writeFileSync(configPath,JSON.stringify({publishableKey}));
  bridge=createServer(forward);
  const upstreamPort=await listen(bridge);
  gateway=createBloomverseServer({configPath,distDir:join(process.cwd(), "dist"),privateEnvPath:join(work,'empty'),upstreamPort,
    onlinePhotos:createOnlinePhotos({serviceKey,publishableKey,upstreamPort}),
    betaRegistration:createBetaRegistration({serviceKey,upstreamPort}), widgetApi:createWidgetApi({serviceKey,upstreamPort})});
  const port=await listen(gateway);
  async function post(path,body,access) {
    const response=await globalThis.fetch('http://127.0.0.1:'+port+'/api/'+path,{method:'POST',
      headers:{'content-type':'application/json',...(access && {authorization:'Bearer '+access})},
      body:JSON.stringify(body),redirect:'error',signal:globalThis.AbortSignal.timeout(14000)});
    return {status:response.status,data:await response.json().catch(()=>null)};
  }
  async function register(index){
    stage='register-'+index;
    const invite=randomBytes(32).toString('base64url');
    sql("select public.bv_issue_invite('"+sha(invite)+"');");
    const person={email:'participant'+index+'@example.test',password:randomBytes(20).toString('hex')};
    const signup=()=>post('beta/register',{...person,invite,acceptedRules:true});
    const results=await Promise.all([signup(),signup()]);
    assert.deepEqual(results.map(response=>response.status).sort(),[201,400]);
    if(index===1) first=person;
    assert.equal((await post('beta/register',{...person,invite,acceptedRules:true})).status,400);
    stage='sign-in-'+index;
    const auth=await post('auth/v1/token?grant_type=password',person,publishableKey);
    assert.equal(auth.status,200);
    assert.ok(auth.data?.access_token);
    return auth.data.access_token;
  }
  let first;
  const a=await register(1), b=await register(2);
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
} catch (err) {
  if (stage==='migrations') error(err.stderr?.toString().slice(-400));
  error('FAIL '+stage,err.name === 'AssertionError' && typeof err.actual === 'number' ? err.actual : err.name);
  process.exitCode=1;
} finally {
  for (const server of [gateway,bridge]) {server?.closeAllConnections();server?.close();}
  for(const id of ids.reverse()) {
    try{docker(['stop','--time','2',id]);}catch{ /* verified by run label below */ }
  }
  if (docker(['ps','-aq','--filter','label='+label])) {error('Cleanup incomplete');process.exitCode=1;}
  else log('PASS disposable containers removed in',Date.now()-start,'ms total');
  try { unlinkSync(configPath); } catch(e) { if(e.code!=='ENOENT') { error('Config cleanup failed'); process.exitCode=1; } }
  rmdirSync(work);
}
