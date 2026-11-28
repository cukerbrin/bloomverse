import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import process from 'node:process';
import { URL } from 'node:url';
import console from 'node:console';
import sharp from 'sharp';
import { createOnlineTestFixtures } from './online-security.mjs';
const { fetch, AbortSignal } = globalThis;

const destination = new URL(process.env.BLOOM_PUBLIC_TEST_URL ?? 'http://127.0.0.1:8787');
if (destination.username || destination.password || destination.search || destination.hash || destination.pathname !== '/') throw new Error('Invalid public test origin.');
if (!(destination.protocol === 'https:' && /^[a-z0-9-]+\.ngrok-free\.dev$/.test(destination.hostname)) && destination.origin !== 'http://127.0.0.1:8787') throw new Error('Unexpected test gateway.');
const origin = destination.origin;
const fixtures = await createOnlineTestFixtures();
try {
  // Administrative identity provisioning is strictly loopback inside fixtures.
  const account=await fixtures.create('public-game');
  const client=await fixtures.signIn(account);
  assert.equal((await client.rpc('bv_accept_rules')).error,null);
  const {data:{session}}=await client.auth.getSession();
  const headers={authorization:`Bearer ${session.access_token}`,'content-type':'application/json',origin,'ngrok-skip-browser-warning':'1'};
  async function call(path,method='GET',body) {
    const response=await fetch(origin+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(30_000)});
    assert.ok(response.ok,`${path}: ${response.status}`);
    assert.equal(response.headers.get('cache-control'),'no-store');
    return response;
  }
  const rpc=async(name,args={})=>(await call('/api/rest/v1/rpc/'+name,'POST',args)).json();
  const plant=await rpc('bv_create_plant',{p_name:'Private QA',p_species:'Фикус',p_avatar:'fred'});
  const jpeg=await sharp({create:{width:50,height:70,channels:3,background:'#647d39'}}).jpeg().toBuffer();
  const photo=await (await call('/api/beta/photos','POST',{plantId:plant,date:new Date().toISOString().slice(0,10),caption:'Private gateway QA',inputBase64:jpeg.toString('base64')})).json();
  assert.ok(photo.id);
  const image=await call('/api/beta/photos/'+photo.id);
  assert.equal(image.headers.get('content-type'),'image/jpeg');
  const care=await rpc('bv_game_action',{p_action:'care',p_plant_id:plant,p_request_id:randomUUID(),p_payload:{outcome:'no_action',note:'Synthetic private check'}});
  assert.equal(care.xp,20);
  const state=await rpc('bv_game_snapshot',{p_plant_id:plant});
  assert.equal(state.progress.xp,40);
  const backup=await (await call('/api/beta/backup?plantId='+plant)).json();
  assert.equal(backup.photos.length,1);
  const exported=await rpc('bv_export_my_data');
  assert.equal(exported.plants.length,1);
  assert.ok(exported.game && exported.polls);
  const anonymous=await fetch(origin+'/api/beta/photos/'+photo.id,{headers:{'ngrok-skip-browser-warning':'1'},redirect:'error'});
  assert.equal(anonymous.status,401);
  console.log('Public gateway passed: private photo upload/read, care XP, account snapshot, album and full data export, anonymous denial.');
} finally { await fixtures.close(); }
