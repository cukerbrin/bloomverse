import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import console from 'node:console';
import { createOnlineTestFixtures } from './online-security.mjs';

const fixtures = await createOnlineTestFixtures();
const rpc = async (c,n,a) => { const r = await c.rpc(n,a); assert.equal(r.error,null,`${n}: ${r.error?.code}`); return r.data; };
try {
  const a = await fixtures.create('poll-owner');
  const b = await fixtures.create('poll-voter');
  const c = await fixtures.create('poll-third');
  const ca = await fixtures.signIn(a), cb = await fixtures.signIn(b), cc = await fixtures.signIn(c);
  for (const client of [ca,cb,cc]) await rpc(client,'bv_accept_rules');
  const p = await rpc(ca,'bv_create_plant',{p_name:'Опрос QA',p_species:'Фикус',p_avatar:'fred'});
  await rpc(ca,'bv_set_plant_public',{p_plant_id:p,p_is_public:true});
  const args={p_plant_id:p,p_question:'Где уютнее?',p_options:['На окне','На полке'],p_duration:'24h',p_request_id:randomUUID()};
  const posts = await Promise.all([rpc(ca,'bv_create_poll',args),rpc(ca,'bv_create_poll',args)]);
  assert.equal(posts[0],posts[1]);
  assert.ok((await ca.rpc('bv_create_poll',{...args,p_question:'Changed'})).error);
  const poll=await rpc(cb,'bv_poll_for_post',{p_post_id:posts[0]});
  assert.equal(poll.total_votes,null);
  assert.ok(poll.options.every(o=>o.votes===null));
  const vote={p_poll_id:poll.id,p_option_id:poll.options[0].id,p_request_id:randomUUID()};
  assert.ok((await ca.rpc('bv_vote_poll',vote)).error, 'No self vote');
  assert.ok((await cb.rpc('bv_vote_poll',{...vote,p_option_id:randomUUID()})).error,'No foreign option');
  assert.deepEqual(await Promise.all([rpc(cb,'bv_vote_poll',vote),rpc(cb,'bv_vote_poll',vote)]),[true,true]);
  assert.ok((await cb.rpc('bv_vote_poll',{...vote,p_request_id:randomUUID()})).error,'One vote/account');
  const voted=await rpc(cb,'bv_poll_for_post',{p_post_id:posts[0]});
  assert.equal(voted.total_votes,1);
  assert.equal(voted.options[0].votes,1);
  assert.equal((await rpc(cc,'bv_poll_for_post',{p_post_id:posts[0]})).total_votes,null);
  await rpc(ca,'bv_set_plant_public',{p_plant_id:p,p_is_public:false});
  assert.equal((await cb.rpc('bv_poll_for_post',{p_post_id:posts[0]})).data,null);
  await rpc(ca,'bv_set_plant_public',{p_plant_id:p,p_is_public:true});
  const bp=await rpc(cb,'bv_create_plant',{p_name:'Друг QA',p_species:'Кактус',p_avatar:'spike'});
  await rpc(cb,'bv_set_plant_public',{p_plant_id:bp,p_is_public:true});
  await rpc(ca,'bv_block_plant',{p_target_plant_id:bp,p_blocked:true});
  assert.equal((await cb.rpc('bv_poll_for_post',{p_post_id:posts[0]})).data,null);
  const direct=await cb.from('bv_poll_votes').select('*');
  assert.ok(direct.error,'No direct vote access');
  // Expire only the poll this fixture created; no real content or global clock change.
  assert.match(poll.id,/^[0-9a-f-]{36}$/);
  execFileSync(process.env.BLOOM_ONLINE_DOCKER??'docker',['exec','-i','bloomverse-db','psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],{
    input:`update bloomverse_private.bv_polls set closes_at=now()-interval '1 second' where id='${poll.id}' and owner_id='${a.id}';`,stdio:['pipe','pipe','pipe']
  });
  assert.ok((await cc.rpc('bv_vote_poll',{...vote,p_request_id:randomUUID()})).error,'No late votes');
  assert.equal((await rpc(cc,'bv_poll_for_post',{p_post_id:posts[0]})).total_votes,1);
  console.log('Poll checks passed: idempotency, account limits, hidden results, ownership, privacy, blocks, deadline.');
} finally { await fixtures.close(); }
