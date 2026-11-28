import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { error, log } from 'node:console';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { createBetaRegistration } from '../deploy/registration.mjs';

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const edge = (input, init) => globalThis.fetch(input, { ...init, redirect: 'error' });
const clientOptions = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }, global: { fetch: edge } };
const defaultEnv = fileURLToPath(new URL('../../server-runtime/.env', import.meta.url));

function loopbackOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Registration fixtures require an HTTP server on 127.0.0.1.');
  }
  return url.origin;
}

function ok(result, operation) {
  assert.ok(!result.error, `${operation} failed.`);
  return result.data;
}

export async function createRegistrationFixtures() {
  const gateway = loopbackOrigin(process.env.BLOOM_ONLINE_TEST_URL ?? 'http://127.0.0.1:8080');
  const frontend = loopbackOrigin(process.env.BLOOM_ONLINE_FRONTEND_URL ?? 'http://127.0.0.1:8787');
  const docker = process.env.BLOOM_ONLINE_DOCKER ?? 'docker';
  const database = process.env.BLOOM_ONLINE_DB_CONTAINER ?? 'bloomverse-db';
  if (!/^[a-z][a-z0-9_.-]*$/i.test(database)) throw new Error('Invalid local test database container name.');
  let env;
  try {
    env = parseEnv(await readFile(process.env.BLOOM_SERVER_ENV ?? defaultEnv, 'utf8'));
  } catch {
    throw new Error('Could not read the private registration test environment.');
  }
  if (!env.SERVICE_ROLE_KEY || !env.ANON_KEY || env.SERVICE_ROLE_KEY === env.ANON_KEY) throw new Error('Local registration test keys are missing.');

  const admin = createClient(gateway, env.SERVICE_ROLE_KEY, clientOptions);
  const makeClient = () => createClient(gateway, env.ANON_KEY, clientOptions);
  const identities = new Set();
  const invites = new Set();

  function query(statement) {
    try {
      return execFileSync(docker, ['exec', '-i', database, 'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], {
        input: statement + '\n', encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 15_000,
      }).trim();
    } catch {
      throw new Error('Could not inspect the local registration test database.');
    }
  }

  function lookup(email) {
    assert.ok(identities.has(email) && /^invite-qa-[a-z0-9-]+-[0-9a-f-]{36}@example\.test$/.test(email));
    return query(`select id from auth.users where email = '${email}';`);
  }

  function identity(label) {
    assert.match(label, /^[a-z0-9-]+$/);
    const email = `invite-qa-${label}-${randomUUID()}@example.test`;
    const password = `Рост!5-${randomBytes(16).toString('base64url')}`;
    identities.add(email);
    try {
      assert.equal(lookup(email), '', 'The synthetic identity already exists.');
    } catch (failure) {
      identities.delete(email);
      throw failure;
    }
    return { email, password };
  }

  function newInviteToken() {
    const token = randomBytes(32).toString('base64url');
    const hash = createHash('sha256').update(token).digest('hex');
    invites.add(hash);
    return { token, hash };
  }

  async function issue({ expired = false } = {}) {
    const { token, hash } = newInviteToken();
    const expiry = ok(await admin.rpc('bv_issue_invite', { p_token_hash: hash }), 'Issue synthetic invitation');
    assert.ok(typeof expiry === 'string' && Date.parse(expiry) > Date.now(), 'Invalid issued invitation expiry.');
    if (expired) query(`update bloomverse_private.bv_beta_invites set expires_at = statement_timestamp() - interval '1 minute' where token_hash = '${hash}';`);
    return { token, hash };
  }

  async function uninvited(account) {
    assert.ok(identities.has(account.email));
    const { user } = ok(await admin.auth.admin.createUser({ ...account, email_confirm: true }), 'Create synthetic account without a beta invitation');
    assert.ok(uuidPattern.test(user?.id ?? ''), 'Invalid synthetic user identifier.');
  }

  async function signIn(account) {
    assert.ok(identities.has(account.email));
    const client = makeClient();
    ok(await client.auth.signInWithPassword(account), 'Sign in as synthetic test account');
    return client;
  }

  async function register(account, invite, acceptedRules = true) {
    assert.ok(identities.has(account.email));
    const response = await edge(`${frontend}/api/beta/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: frontend },
      body: JSON.stringify({ ...account, invite, acceptedRules }),
    });
    const text = await response.text();
    assert.ok([account.email, account.password, invite].filter(Boolean).every(value => !text.includes(value)), 'Registration response exposed a fixture secret.');
    assert.ok(response.headers.get('cache-control')?.includes('no-store'), 'Registration responses must not be cached.');
    return { status: response.status, body: JSON.parse(text) };
  }

  function inviteState(hash) {
    assert.ok(invites.has(hash) && /^[a-f0-9]{64}$/.test(hash));
    const raw = query(`select row_to_json(state) from (select (claim_nonce is not null) as claimed, (completed_at is not null) as completed from bloomverse_private.bv_beta_invites where token_hash = '${hash}') as state;`);
    return raw ? JSON.parse(raw) : null;
  }

  async function checkClosedSignup() {
    const settings = await edge(`${gateway}/auth/v1/settings`, { headers: { apikey: env.ANON_KEY } });
    assert.ok(settings.ok && (await settings.json()).disable_signup === true, 'Auth self-service signup must remain disabled.');
    const signup = await edge(`${frontend}/api/auth/v1/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: frontend }, body: '{}' });
    assert.equal(signup.status, 404, 'The frontend must not expose the Auth signup route.');
  }

  async function close() {
    let failure;
    for (const email of identities) {
      try {
        const id = lookup(email);
        if (!id) continue;
        assert.ok(uuidPattern.test(id), 'Unexpected identifier for disposable registration account.');
        const { user } = ok(await admin.auth.admin.getUserById(id), 'Verify disposable registration account before cleanup');
        assert.ok(user?.id === id && user.email === email, 'Disposable registration account identity mismatch.');
        ok(await admin.auth.admin.deleteUser(id), 'Remove verified disposable registration account');
      } catch (cleanupError) {
        failure ??= cleanupError;
      }
    }
    for (const hash of invites) {
      try {
        assert.ok(/^[a-f0-9]{64}$/.test(hash));
        query(`delete from bloomverse_private.bv_beta_invites where token_hash = '${hash}';`);
      } catch (cleanupError) {
        failure ??= cleanupError;
      }
    }
    if (failure) throw failure;
  }

  return { frontend, identity, issue, lookup, uninvited, signIn, register, inviteState, newInviteToken, checkClosedSignup, close, anonymous: makeClient };
}

async function checkRegistration(fixtures) {
  await fixtures.checkClosedSignup();
  const candidate = fixtures.identity('validation');
  const valid = await fixtures.issue();
  const expired = await fixtures.issue({ expired: true });
  const wrong = fixtures.newInviteToken();
  for (const [label, payload, token, rules] of [
    ['Missing invite', candidate, '', true],
    ['Wrong invite', candidate, wrong.token, true],
    ['Expired invite', candidate, expired.token, true],
    ['Short password', { ...candidate, password: 'Short7!' }, valid.token, true],
    ['Password longer than 72 UTF-8 bytes', { ...candidate, password: 'я'.repeat(37) }, valid.token, true],
    ['Unaccepted rules', candidate, valid.token, false],
  ]) {
    assert.equal((await fixtures.register(payload, token, rules)).status, 400, label);
    assert.equal(fixtures.lookup(candidate.email), '', label);
  }
  assert.deepEqual(fixtures.inviteState(valid.hash), { claimed: false, completed: false });
  log('PASS missing, wrong and expired invitations, short password and missing rules approval');

  const registered = await fixtures.register(candidate, valid.token);
  assert.equal(registered.status, 201);
  assert.deepEqual(registered.body, { ok: true });
  assert.ok(fixtures.inviteState(valid.hash)?.completed);
  const client = await fixtures.signIn(candidate);
  assert.equal(ok(await client.rpc('bv_my_beta_status'), 'Read registered beta status'), 'active');

  const replay = fixtures.identity('replay');
  assert.equal((await fixtures.register(replay, valid.token)).status, 400);
  assert.equal(fixtures.lookup(replay.email), '');
  log('PASS single-use registration and immediate active beta membership, including Cyrillic password');

  const existing = fixtures.identity('existing');
  await fixtures.uninvited(existing);
  const existingId = fixtures.lookup(existing.email);
  const spare = await fixtures.issue();
  assert.equal((await fixtures.register(existing, spare.token)).status, 400);
  assert.equal(fixtures.lookup(existing.email), existingId);
  const original = await fixtures.signIn(existing);
  assert.equal(ok(await original.rpc('bv_my_beta_status'), 'Read existing account beta status'), 'not_invited');
  assert.deepEqual(fixtures.inviteState(spare.hash), { claimed: false, completed: false });
  const retry = fixtures.identity('retry');
  assert.equal((await fixtures.register(retry, spare.token)).status, 201);
  log('PASS existing account cannot be changed or admitted by a code, with safe retry afterward');

  const contested = await fixtures.issue();
  const participants = [fixtures.identity('race-one'), fixtures.identity('race-two')];
  const results = await Promise.all(participants.map(account => fixtures.register(account, contested.token)));
  assert.deepEqual(results.map(result => result.status).sort(), [201, 400]);
  for (const [index, account] of participants.entries()) {
    const id = fixtures.lookup(account.email);
    if (results[index].status === 201) assert.ok(uuidPattern.test(id));
    else assert.equal(id, '');
  }
  assert.ok(fixtures.inviteState(contested.hash)?.completed);
  log('PASS simultaneous attempts with one invitation create exactly one account');

  const anonymous = fixtures.anonymous();
  const unavailableHash = wrong.hash;
  const nonce = randomUUID();
  const methods = [
    ['bv_issue_invite', { p_token_hash: unavailableHash }],
    ['bv_claim_invite', { p_token_hash: unavailableHash, p_nonce: nonce }],
    ['bv_complete_invite', { p_token_hash: unavailableHash, p_nonce: nonce, p_user_id: fixtures.lookup(candidate.email) }],
    ['bv_release_invite', { p_token_hash: unavailableHash, p_nonce: nonce }],
  ];
  for (const caller of [anonymous, client]) {
    for (const [method, args] of methods) {
      const result = await caller.rpc(method, args);
      assert.ok(['42501', 'PGRST202'].includes(result.error?.code), `Unexpected grant for ${method}.`);
    }
  }
  log('PASS invitation lifecycle RPCs are restricted to the server');
}

async function checkCompletionRollback() {
  const registration = {
    email: 'mock-invite-rollback@example.test', password: `Mock!7-${randomBytes(16).toString('base64url')}`,
    invite: randomBytes(32).toString('base64url'), acceptedRules: true,
  };
  const expectedHash = createHash('sha256').update(registration.invite).digest('hex');

  for (const outcome of ['refused', 'ambiguous', 'unrelated-user']) {
    let nonce;
    let createMatchesClaim = false;
    let completionMatchesClaim = false;
    const operations = [];
    const create = createBetaRegistration({
      serviceKey: 'synthetic-fixture',
      async fetchImpl(input, init) {
        const path = new URL(input).pathname;
        const args = init.body === undefined ? {} : JSON.parse(init.body);
        if (path.endsWith('/bv_claim_invite')) {
          operations.push('claim');
          if (args.p_token_hash !== expectedHash || !uuidPattern.test(args.p_nonce)) return globalThis.Response.json(false);
          nonce = args.p_nonce;
          return globalThis.Response.json(true);
        }
        if (path === '/auth/v1/admin/users' && init.method === 'POST') {
          operations.push('create');
          createMatchesClaim = args.id === nonce && args.app_metadata?.bloomverse_invite_claim === nonce && args.email === registration.email;
          const id = outcome === 'unrelated-user' ? randomUUID() : nonce;
          return globalThis.Response.json({ id, app_metadata: { bloomverse_invite_claim: nonce } });
        }
        if (path.endsWith('/bv_complete_invite')) {
          operations.push('complete');
          completionMatchesClaim = args.p_nonce === nonce && args.p_user_id === nonce && args.p_token_hash === expectedHash;
          return outcome === 'ambiguous' ? globalThis.Response.json({}, { status: 503 }) : globalThis.Response.json(false);
        }
        if (init.method === 'DELETE') {
          operations.push(path === `/auth/v1/admin/users/${nonce}` ? 'delete-created-user' : 'delete-unrelated-user');
          return globalThis.Response.json({});
        }
        operations.push('unexpected');
        return globalThis.Response.json({}, { status: 500 });
      },
    });
    assert.equal((await create(registration)).status, 503);
    assert.ok(createMatchesClaim && (outcome === 'unrelated-user' || completionMatchesClaim));
    const expected = {
      refused: ['claim', 'create', 'complete', 'delete-created-user'],
      ambiguous: ['claim', 'create', 'complete', 'complete'],
      'unrelated-user': ['claim', 'create'],
    };
    assert.deepEqual(operations, expected[outcome], `Completion handling for ${outcome}`);
  }
  log('PASS creation compensation is scoped to the confirmed new account and preserves ambiguous claims');
}

async function main() {
  await checkCompletionRollback();
  if (process.argv[2] === '--compensation-only') return;
  const fixtures = await createRegistrationFixtures();
  try {
    await checkRegistration(fixtures);
  } finally {
    await fixtures.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(failure => {
    error(failure instanceof Error ? failure.message : 'Registration checks failed.');
    process.exitCode = 1;
  });
}
