import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { error, log } from 'node:console';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';

const defaultEnvFile = fileURLToPath(new URL('../../server-runtime/.env', import.meta.url));
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clientOptions = {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  global: { fetch: (input, init) => globalThis.fetch(input, { ...init, redirect: 'error' }) },
};
const safePlantFields = 'id,name,species,avatar,bio,is_public,created_at';

function resultCode(result) {
  const code = result.error?.code;
  return typeof code === 'string' && /^[a-z0-9_]+$/i.test(code) ? code : 'unknown';
}

function ok(result, operation) {
  assert.ok(!result.error, `${operation} failed (${resultCode(result)})`);
  return result.data;
}

function denied(result, operation, expectedCodes = ['42501']) {
  assert.ok(result.error && expectedCodes.includes(resultCode(result)), `${operation} was not denied as expected (${resultCode(result)})`);
}

function localGateway(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Synthetic-account fixtures require an HTTP gateway on 127.0.0.1.');
  }
  return url.origin;
}

export async function createOnlineTestFixtures() {
  const url = localGateway(process.env.BLOOM_ONLINE_TEST_URL ?? 'http://127.0.0.1:8080');
  const database = process.env.BLOOM_ONLINE_DB_CONTAINER ?? 'bloomverse-db';
  if (!/^[a-z][a-z0-9_.-]*$/i.test(database)) throw new Error('Invalid local test database container name.');
  const docker = process.env.BLOOM_ONLINE_DOCKER ?? 'docker';
  let environment;
  try {
    environment = parseEnv(await readFile(process.env.BLOOM_SERVER_ENV ?? defaultEnvFile, 'utf8'));
  } catch {
    throw new Error('Could not read the private local test environment.');
  }
  const { ANON_KEY: anonymousKey, SERVICE_ROLE_KEY: serviceKey } = environment;
  if (!anonymousKey || !serviceKey || anonymousKey === serviceKey) throw new Error('Local test gateway keys are missing.');

  const admin = createClient(url, serviceKey, clientOptions);
  const newClient = () => createClient(url, anonymousKey, clientOptions);
  const run = randomUUID();
  const records = new Map();

  function invite(account) {
    if (records.get(account.id) !== account || !idPattern.test(account.id)) throw new Error('Invitation requires a disposable account created by this run.');
    try {
      execFileSync(docker, ['exec', '-i', database, 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], {
        input: `insert into bloomverse_private.bv_beta_members (user_id) values ('${account.id}') on conflict (user_id) do nothing;\n`,
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: 15_000,
      });
    } catch {
      throw new Error('Could not add the disposable account to the local beta database.');
    }
  }

  async function create(label, { invited = true } = {}) {
    if (!/^[a-z0-9-]+$/.test(label)) throw new Error('Invalid disposable account label.');
    const email = `bloomverse-${label}-${randomUUID()}@example.test`;
    const password = `Qa!7-${randomBytes(24).toString('base64url')}`;
    const { user } = ok(await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { bloomverse_test_run: run } }), 'Create disposable Auth user');
    assert.ok(user && idPattern.test(user.id), 'Disposable Auth user ID is invalid.');
    const account = Object.freeze({ id: user.id, email, password });
    records.set(account.id, account);
    if (invited) invite(account);
    return account;
  }

  async function signIn(account) {
    const client = newClient();
    ok(await client.auth.signInWithPassword({ email: account.email, password: account.password }), 'Sign in as disposable user');
    return client;
  }

  async function checkAuthenticationBoundary() {
    const response = await globalThis.fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonymousKey }, redirect: 'error' });
    assert.ok(response.ok, 'Could not read local Auth settings.');
    const settings = await response.json();
    assert.equal(settings.disable_signup, true, 'Self-service registration must be disabled on the closed beta gateway.');
    denied(await admin.rpc('bv_create_plant', plantArgs('Service-role QA plant')), 'Content writes using the service role', ['42501', 'PGRST202']);
  }

  async function close() {
    let failure;
    for (const account of records.values()) {
      try {
        const { user } = ok(await admin.auth.admin.getUserById(account.id), 'Verify disposable Auth user before cleanup');
        assert.ok(user?.id === account.id && user.email === account.email && user.user_metadata?.bloomverse_test_run === run, 'Disposable Auth identity verification failed.');
        ok(await admin.auth.admin.deleteUser(account.id), 'Delete verified disposable Auth user');
        records.delete(account.id);
      } catch (cleanupError) {
        failure ??= cleanupError;
      }
    }
    if (failure) throw failure;
  }

  return { create, invite, signIn, close, anonymous: newClient, checkAuthenticationBoundary };
}

const rpc = async (client, name, args) => ok(await client.rpc(name, args), name);
const plantArgs = (name, species = 'Фикус', avatar = 'fred') => ({ p_name: name, p_species: species, p_avatar: avatar });
const createPlant = (client, ...args) => rpc(client, 'bv_create_plant', plantArgs(...args));
const publicPlant = (client, id, visibility = true) => rpc(client, 'bv_set_plant_public', { p_plant_id: id, p_is_public: visibility });
const publish = (client, id, body) => rpc(client, 'bv_publish_post', { p_plant_id: id, p_body: body });
const followArgs = (from, to) => ({ p_from_plant_id: from, p_to_plant_id: to, p_following: true });
const messageArgs = (from, to, body) => ({ p_sender_plant_id: from, p_recipient_plant_id: to, p_body: body });

async function membership(client) {
  assert.equal(await rpc(client, 'bv_my_beta_status'), 'needs_rules');
  assert.equal(await rpc(client, 'bv_accept_rules'), true);
  assert.equal(await rpc(client, 'bv_my_beta_status'), 'active');
}

async function row(client, table, id, fields = 'id') {
  return ok(await client.from(table).select(fields).eq('id', id), `Read a row in ${table}`);
}

async function allowedRow(client, table, id, expected) {
  assert.equal((await row(client, table, id)).length, expected ? 1 : 0, `Row visibility in ${table}`);
}

async function runSecurityChecks(fixtures) {
  const alice = await fixtures.signIn(await fixtures.create('alice'));
  const bob = await fixtures.signIn(await fixtures.create('bob'));
  const outsiderAccount = await fixtures.create('outsider', { invited: false });
  const outsider = await fixtures.signIn(outsiderAccount);
  const anonymous = fixtures.anonymous();

  assert.equal(await rpc(outsider, 'bv_my_beta_status'), 'not_invited');
  denied(await outsider.rpc('bv_create_plant', plantArgs('Uninvited QA plant')), 'Uninvited write');
  denied(await alice.rpc('bv_create_plant', plantArgs('QA plant before rules')), 'Write before rules acceptance');
  const currentAuth = ok(await outsider.auth.getUser(), 'Read viewer profile');
  const profile = ok(await outsider.auth.updateUser({ data: { ...currentAuth.user.user_metadata, role: 'service_role', beta_invited: true } }), 'Edit viewer metadata');
  assert.equal(profile.user.role, 'authenticated');
  assert.equal(await rpc(outsider, 'bv_my_beta_status'), 'not_invited');
  denied(await outsider.schema('bloomverse_private').from('bv_beta_members').select('user_id'), 'Private membership schema read', ['42501', 'PGRST106']);
  denied(await outsider.rpc('bv_is_accepted', { p_user: outsiderAccount.id }), 'Internal membership helper RPC', ['42501', 'PGRST202']);
  denied(await anonymous.rpc('bv_create_plant', plantArgs('Anonymous QA plant')), 'Anonymous write', ['42501', 'PGRST202']);
  await fixtures.checkAuthenticationBoundary();
  await membership(alice);
  await membership(bob);
  log('PASS invite, rules acceptance and restricted roles');

  const privateName = 'QA private fern';
  const privatePlant = await createPlant(alice, privateName);
  const a = await createPlant(alice, 'QA Alice', 'Фикус', 'fred');
  const b = await createPlant(bob, 'QA Bob', 'Орхидея', 'bella');
  assert.ok([privatePlant, a, b].every(id => typeof id === 'string' && idPattern.test(id)));
  await allowedRow(alice, 'bv_plants', privatePlant, true);
  await allowedRow(bob, 'bv_plants', privatePlant, false);
  await allowedRow(outsider, 'bv_plants', privatePlant, false);
  const anonRead = await anonymous.from('bv_plants').select('id').eq('id', privatePlant);
  if (anonRead.error) denied(anonRead, 'Anonymous private plant read');
  else assert.deepEqual(anonRead.data, []);
  denied(await bob.from('bv_plants').select('owner_id').eq('id', a), 'Hidden owner column read');
  denied(await bob.from('bv_plants').update({ name: 'Unauthorized QA rename' }).eq('id', privatePlant), 'Direct cross-account plant write');
  denied(await bob.rpc('bv_set_plant_public', { p_plant_id: privatePlant, p_is_public: true }), 'Setting another owner’s plant public');
  denied(await bob.rpc('bv_publish_post', { p_plant_id: a, p_body: 'Unauthorized QA post' }), 'Using another owner’s publishing identity');
  await publicPlant(alice, a);
  await publicPlant(bob, b);
  assert.equal((await row(bob, 'bv_plants', a, safePlantFields))[0].name, 'QA Alice');
  await allowedRow(outsider, 'bv_plants', a, false);
  log('PASS default privacy, anonymous boundary and plant ownership');

  const aPost = await publish(alice, a, 'QA Alice post');
  const bPost = await publish(bob, b, 'QA Bob post');
  const disposablePost = await publish(bob, b, 'QA post for owner deletion');
  await allowedRow(bob, 'bv_posts', aPost, true);
  await allowedRow(outsider, 'bv_posts', aPost, false);
  const commentArgs = { p_post_id: bPost, p_plant_id: a, p_body: 'QA Alice comment' };
  denied(await bob.rpc('bv_add_comment', commentArgs), 'Using another owner’s comment identity');
  denied(await alice.rpc('bv_add_comment', { ...commentArgs, p_body: 'x'.repeat(301) }), 'Oversized comment', ['22023']);
  const comment = await rpc(alice, 'bv_add_comment', commentArgs);
  await allowedRow(bob, 'bv_comments', comment, true);
  assert.equal(await rpc(bob, 'bv_delete_my_comment', { p_comment_id: comment }), false);
  assert.equal(await rpc(alice, 'bv_delete_my_comment', { p_comment_id: comment }), true);
  await allowedRow(bob, 'bv_comments', comment, false);
  assert.equal(await rpc(alice, 'bv_delete_my_post', { p_post_id: disposablePost }), false);
  assert.equal(await rpc(bob, 'bv_delete_my_post', { p_post_id: disposablePost }), true);
  await allowedRow(alice, 'bv_posts', disposablePost, false);
  log('PASS public consent, post and comment validation, owner-only deletion');

  const text = 'QA private message';
  const message = await rpc(alice, 'bv_send_message', messageArgs(a, b, text));
  await allowedRow(alice, 'bv_messages', message, true);
  await allowedRow(bob, 'bv_messages', message, true);
  await allowedRow(outsider, 'bv_messages', message, false);
  denied(await bob.rpc('bv_send_message', messageArgs(a, b, 'Unauthorized QA sender')), 'Using another owner’s sender identity');
  const bToA = await rpc(bob, 'bv_send_message', messageArgs(b, a, 'QA participant reply'));
  assert.equal(await rpc(alice, 'bv_delete_my_message', { p_message_id: bToA }), false);
  assert.equal(await rpc(bob, 'bv_delete_my_message', { p_message_id: bToA }), true);
  await allowedRow(alice, 'bv_messages', bToA, false);
  const repeatedFollows = await Promise.all(Array.from({ length: 3 }, () => rpc(alice, 'bv_follow_plant', followArgs(a, b))));
  assert.ok(repeatedFollows.every(Boolean));
  const activeFollow = ok(await alice.from('bv_follows').select('from_plant_id,to_plant_id').eq('from_plant_id', a).eq('to_plant_id', b), 'Check concurrent follow uniqueness');
  assert.equal(activeFollow.length, 1);
  assert.equal(await rpc(bob, 'bv_follow_plant', followArgs(b, a)), true);
  assert.equal(await rpc(bob, 'bv_block_plant', { p_target_plant_id: a, p_blocked: true }), true);
  await allowedRow(alice, 'bv_plants', b, false);
  await allowedRow(bob, 'bv_plants', a, false);
  await allowedRow(alice, 'bv_posts', bPost, false);
  for (const [sender, from, to] of [[alice, a, b], [bob, b, a]]) {
    denied(await sender.rpc('bv_follow_plant', followArgs(from, to)), 'Follow across a block');
    denied(await sender.rpc('bv_send_message', messageArgs(from, to, 'Blocked QA message')), 'Message across a block');
  }
  denied(await alice.rpc('bv_add_comment', commentArgs), 'Comment across a block');
  assert.equal(await rpc(bob, 'bv_block_plant', { p_target_plant_id: a, p_blocked: false }), true);
  await allowedRow(alice, 'bv_posts', bPost, true);
  const follow = ok(await alice.from('bv_follows').select('from_plant_id,to_plant_id').eq('from_plant_id', a).eq('to_plant_id', b), 'Check follow after unblocking');
  assert.deepEqual(follow, []);
  log('PASS participant-only messages and symmetric block');

  await fixtures.invite(outsiderAccount);
  await membership(outsider);
  await allowedRow(outsider, 'bv_posts', aPost, true);
  await allowedRow(outsider, 'bv_messages', message, false);
  const attempts = await Promise.all(Array.from({ length: 6 }, (_, index) => outsider.rpc('bv_create_plant', plantArgs(`QA cap plant ${index + 1}`))));
  assert.equal(attempts.filter(result => !result.error).length, 5, 'Concurrent plant creation must observe the account cap.');
  denied(attempts.find(result => result.error), 'Plant quota', ['54000']);
  assert.equal((await rpc(outsider, 'bv_my_plants')).length, 5);
  log('PASS third-member isolation and atomic concurrent plant quota');

  const report = await rpc(alice, 'bv_report_content', { p_target_type: 'post', p_target_id: bPost, p_reason: 'QA private report' });
  await allowedRow(alice, 'bv_reports', report, true);
  await allowedRow(bob, 'bv_reports', report, false);
  const exported = await rpc(alice, 'bv_export_my_data');
  assert.ok(exported.plants.some(plant => plant.id === privatePlant && plant.name === privateName));
  assert.deepEqual(exported.posts.map(post => post.id), [aPost]);
  assert.ok(exported.messages.some(item => item.id === message));
  assert.ok(exported.reports.some(item => item.id === report));
  assert.equal(exported.plants.some(plant => plant.id === b), false);
  assert.equal(JSON.stringify(exported).includes('owner_id'), false);
  assert.equal(JSON.stringify(await rpc(outsider, 'bv_export_my_data')).includes(text), false);
  await publicPlant(alice, a, false);
  await allowedRow(bob, 'bv_plants', a, false);
  await allowedRow(bob, 'bv_posts', aPost, false);
  await publicPlant(alice, a);
  assert.equal(await rpc(bob, 'bv_block_plant', { p_target_plant_id: a, p_blocked: true }), true);
  assert.equal(await rpc(alice, 'bv_delete_my_data'), true);
  assert.equal((await rpc(alice, 'bv_my_plants')).length, 0);
  await allowedRow(bob, 'bv_messages', message, false);
  await allowedRow(outsider, 'bv_posts', bPost, true);
  const replacement = await createPlant(alice, 'QA recreated plant');
  await publicPlant(alice, replacement);
  await allowedRow(bob, 'bv_plants', replacement, false);
  denied(await alice.rpc('bv_send_message', messageArgs(replacement, b, 'QA message while still blocked')), 'Block after app data deletion');
  log('PASS private reporting, scoped export, privacy changes and app data deletion with retained incoming block');
}

async function main() {
  const fixtures = await createOnlineTestFixtures();
  try {
    await runSecurityChecks(fixtures);
  } finally {
    await fixtures.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((failure) => {
    error(failure instanceof Error ? failure.message : 'Online security checks failed.');
    process.exitCode = 1;
  });
}
