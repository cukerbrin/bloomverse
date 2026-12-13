import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync,mkdirSync,readFileSync,writeFileSync,renameSync,unlinkSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReplica, makeRecoveryKeys, restoreJournal, saveDump, loadDump, witnessTip } from '../deploy/privacy-backup.mjs';
import { openJournal, provisionJournal } from '../deploy/privacy-journal.mjs';
import { createPrivacy } from '../deploy/privacy.mjs';

const subject=randomUUID();
const event={kind:'close',subject:createHash('sha256').update(subject).digest('hex'),target:null,invite:null};

function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),'bv-replica-'));
  // Single isolated tree allocated by this test only.
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const [directory,archive,witness,offline,target]=['source','archive','witness','offline','restored'].map(x=>join(root,x));
  for (const folder of [directory,archive,witness]) mkdirSync(folder);
  makeRecoveryKeys(offline);
  provisionJournal(directory);
  const journal=openJournal(directory);
  const stores={directory,archive,witness};
  const replica=createReplica({...stores,publicKey:readFileSync(join(offline,'public.pem'))});
  replica.sync(journal);
  const restore=()=>restoreJournal({...stores,directory:target,offline});
  return {...stores,offline,journal,target,replica,restore};
}

test('encrypted archive and separate custody reconstruct the journal and dump, refusing overwrites',t=>{
  const {directory,archive,witness,journal,replica,restore,target}=fixture(t);
  journal.append(event);
  replica.sync(journal);
  const tip=journal.tip;
  assert.equal(witnessTip(witness),tip);
  journal.close();
  const bytes=Buffer.from('PGDMPsynthetic record');
  saveDump(directory,archive,'snapshot',bytes);
  assert.throws(()=>saveDump(directory,archive,'snapshot',bytes));
  assert.throws(()=>createReplica({directory,archive,witness:archive}));
  assert.throws(()=>createReplica({directory,archive,witness:directory}));
  const record=readFileSync(join(archive,'000000000001.bv'));
  assert.ok(!record.includes(event.subject));
  assert.ok(!readFileSync(join(archive,'snapshot.dump.enc')).includes(bytes));
  assert.equal(restore(),tip);
  assert.throws(restore);
  assert.deepEqual(loadDump(target,archive,'snapshot'),bytes);
  const damaged=readFileSync(join(archive,'snapshot.dump.enc'));
  damaged[32]^=1;
  writeFileSync(join(archive,'snapshot.dump.enc'),damaged);
  assert.throws(()=>loadDump(target,archive,'snapshot'));
});

test('missing receipt fails cold restore, interrupted publication can resume only from original journal',t=>{
  const {witness,journal,replica,restore}=fixture(t);
  journal.append(event);
  replica.sync(journal);
  unlinkSync(join(witness,'000000000001.ack'));
  assert.throws(restore);
  replica.sync(journal);
  journal.acknowledge();
  unlinkSync(join(witness,'000000000001.ack'));
  assert.throws(()=>replica.sync(journal));
  journal.close();
});

test('a rollback, swapped envelope, lost key or edited ciphertext cannot authorize a replay',t=>{
  const {archive,witness,journal,offline,replica,restore}=fixture(t);
  journal.append(event);
  replica.sync(journal);
  journal.close();
  const item=join(archive,'000000000001.bv');
  const original=readFileSync(item);
  unlinkSync(item);
  assert.throws(restore);
  writeFileSync(item,original);
  const key=join(offline,'recovery.pem');
  renameSync(key,key+'.offline');
  assert.throws(restore);
  renameSync(key+'.offline',key);
  const wrap=join(archive,'journal.wrap');
  const sealed=readFileSync(wrap);
  writeFileSync(wrap,sealed.subarray(2));
  assert.throws(restore);
  writeFileSync(wrap,sealed);
  original[5]^=1;
  writeFileSync(item,original);
  assert.throws(restore);
  assert.match(witnessTip(witness),/^[0-9a-f]{64}$/);
});

test('storage outage prevents SQL deletion and acknowledgement, retry publishes first', async t=>{
  const {directory,archive,witness,journal,replica}=fixture(t);
  const genesis=journal.tip;
  journal.close();
  let calls=0;
  const fetchImpl=async(url)=>{
    const reply=data=>({ok:true,status:200,json:async()=>data});
    const user={id:subject,email:'test@example.invalid',role:'authenticated'};
    if(url.endsWith('/user'))return reply(user);
    if(url.endsWith('grant_type=password'))return reply({user,access_token:'test'});
    if(url.endsWith('privacy_plan'))return reply(event);
    if(url.endsWith('privacy_head'))return reply({position:0,digest:genesis});
    if(url.endsWith('privacy_apply')){
      assert.ok(readFileSync(join(archive,'000000000001.bv')).length);
      assert.equal(witnessTip(witness),privacy.tip);
      calls++;
      return reply(true);
    }
    throw new Error('Unexpected service');
  };
  const privacy=createPrivacy({directory,replica,fetchImpl,serviceKey:'private',publishableKey:'test',retryMs:60000});
  try {
    await privacy.initialize();
    renameSync(archive,archive+'.disconnected');
    const result=await privacy.handle({route:['close'],authorization:'Bearer test.test.test',
      body:{password:'fixture password',confirm:'CLOSE'}});
    assert.equal(result.status,503);
    assert.equal(privacy.ready,false);
    assert.equal(calls,0);
    renameSync(archive+'.disconnected',archive);
    await privacy.initialize();
    assert.equal(calls,1);
    assert.equal(privacy.ready,true);
  } finally {await privacy.close();}
});
