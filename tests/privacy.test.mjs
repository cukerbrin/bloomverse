import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readdirSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createPrivacy } from '../deploy/privacy.mjs';
import { provisionJournal, openJournal } from '../deploy/privacy-journal.mjs';

function directory(t, beforeCleanup) {
  const dir=mkdtempSync(join(tmpdir(),'bv-privacy-'));
  t.after(async()=>{
    await beforeCleanup?.();
    for(const name of readdirSync(dir)) {
      assert.ok(['privacy.key','privacy.sqlite'].includes(name));
      unlinkSync(join(dir,name));
    }
    rmdirSync(dir);
  });
  return dir;
}
const subject=randomUUID();
const event={kind:'close',subject:createHash('sha256').update(subject).digest('hex'),target:null,invite:null};

test('privacy journal refuses missing files, re-provisioning and edits to a committed decision',t=>{
  const dir=directory(t);
  assert.throws(()=>openJournal(dir));
  provisionJournal(dir);
  assert.throws(()=>provisionJournal(dir));
  const db=openJournal(dir);
  db.append(event);
  db.acknowledge();
  db.close();
  const edited=new DatabaseSync(join(dir,'privacy.sqlite'));
  edited.exec("UPDATE events SET payload='{}' WHERE position=1");
  edited.close();
  assert.throws(()=>openJournal(dir),/chain/);
});

test('privacy journal refuses a truncated confirmed tail',t=>{
  const dir=directory(t);
  provisionJournal(dir);
  const db=openJournal(dir);
  db.append(event);
  db.acknowledge();
  db.close();
  const truncated=new DatabaseSync(join(dir,'privacy.sqlite'));
  truncated.exec("DELETE FROM events WHERE position=1");
  truncated.close();
  assert.throws(()=>openJournal(dir),/acknowledgement/);
});

test('password grant must match session, then a lost commit response recovers once without storing credentials',async t=>{
  let privacy;
  const dir=directory(t,()=>privacy?.close());
  provisionJournal(dir);
  const user={id:subject,role:'authenticated',email:'fiction@example.invalid'};
  let mismatch=true, writes=0, head, paused=0, resumed=0;
  const fetchImpl=async(url,options)=>{
    const payload=options.body?JSON.parse(options.body):{};
    const reply=value=>({ok:true,status:200,json:async()=>value});
    if (url.endsWith('/user')) return reply(user);
    if (url.endsWith('grant_type=password')) return reply({user:{...user,id:mismatch?randomUUID():subject},access_token:'temporary'});
    if (url.endsWith('privacy_head')) {
      head??={position:0,digest:payload.p_genesis};
      return reply(head);
    }
    if (url.endsWith('privacy_plan')) return reply(event);
    if (url.endsWith('privacy_apply')) {
      writes++;
      head={position:payload.p_position,digest:payload.p_digest};
      throw new Error('response lost');
    }
    throw new Error('unexpected route');
  };
  privacy=createPrivacy({directory:dir,replica:{sync(){}},serviceKey:'private',publishableKey:'fixture',fetchImpl,
    retryMs:15,onPause:()=>paused++,onResume:()=>resumed++});
  await privacy.initialize({bind:true});
  const action=()=>privacy.handle({route:['close'],authorization:'Bearer session.test.fixture',
    body:{password:'fiction-password',confirm:'CLOSE'}});
  assert.equal((await action()).status,403);
  assert.equal(writes,0);
  mismatch=false;
  assert.equal((await action()).status,202);
  assert.equal(privacy.ready,false);
  assert.equal(paused,1);
  for(let i=0;i<50&&!privacy.ready;i++) await delay(10);
  assert.equal(privacy.ready,true);
  assert.equal(writes,1);
  assert.equal(resumed,1);
  const bytes=readFileSync(join(dir,'privacy.sqlite'));
  for (const value of [subject,user.email,'fiction-password','session.test.fixture','temporary']) assert.ok(!bytes.includes(value));
});
