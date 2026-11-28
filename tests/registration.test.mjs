import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBetaRegistration, hashBetaInvite } from '../deploy/registration.mjs';

const invite = Buffer.alloc(32, 17).toString('base64url');
const password = ' Лист-2026🌿 ';
const request = { email: '  Friend@example.test ', password, invite, acceptedRules: true };

function response(data, status = 200) {
  return { status, ok: status >= 200 && status < 300, json: async () => data };
}

function simulatedBackend({ expired = false, duplicate = false, refusal = false, uncertainCreation = false, uncertainCompletions = 0, wrongUser = false } = {}) {
  let owner = null;
  let created = null;
  let completed = false;
  const calls = [];

  const fetchImpl = async (url, options) => {
    const path = url.replace('http://127.0.0.1:8080', '');
    const body = options.body === undefined ? undefined : JSON.parse(options.body);
    calls.push({ path, method: options.method, body });

    if (path.endsWith('/bv_claim_invite')) {
      if (body.p_token_hash !== hashBetaInvite(invite) || expired || owner !== null) return response(false);
      owner = body.p_nonce;
      return response(true);
    }
    if (path.endsWith('/bv_release_invite')) {
      if (created || owner !== body.p_nonce) return response(false);
      owner = null;
      return response(true);
    }
    if (path === '/auth/v1/admin/users') {
      if (uncertainCreation) throw new Error('Synthetic network loss');
      if (duplicate && body.email === 'friend@example.test') return response({ error_code: 'email_exists', message: 'details should not escape' }, 422);
      if (wrongUser) return response({ id: '9da79c13-32b0-4c17-9481-c8ec849deeae', app_metadata: { bloomverse_invite_claim: body.id } });
      assert.equal(body.id, owner);
      assert.equal(body.app_metadata.bloomverse_invite_claim, owner);
      created = { id: body.id, app_metadata: body.app_metadata };
      return response(created);
    }
    if (path.endsWith('/bv_complete_invite')) {
      if (refusal) return response(false);
      if (!created || body.p_nonce !== owner || body.p_user_id !== created.id) return response(false);
      completed = true;
      if (uncertainCompletions > 0) { uncertainCompletions -= 1; throw new Error('Synthetic lost completion response'); }
      return response(true);
    }
    if (path.startsWith('/auth/v1/admin/users/') && options.method === 'DELETE') {
      assert.equal(path, `/auth/v1/admin/users/${created.id}`);
      created = null;
      return response({}, 204);
    }
    throw new Error('Unexpected test path');
  };

  return { calls, state: () => ({ owner, created, completed }), register: createBetaRegistration({ serviceKey: 'synthetic-test-key', fetchImpl }) };
}

test('validates rules, invite and password UTF-8 length before reserving anything', async () => {
  const { register, calls } = simulatedBackend();
  for (const invalid of [
    { ...request, acceptedRules: false }, { ...request, password: 'короткий' }, { ...request, password: '🌿'.repeat(19) },
    { ...request, password: `${password}\ud800` }, { ...request, invite: 'short' },
    { ...request, email: 'no-at.example.test' }, { ...request, privilege: 'admin' },
  ]) assert.equal((await register(invalid)).status, 400);
  assert.deepEqual(calls, []);
});

test('reserves a single concurrent account, keeps password exact and never sends raw invite upstream', async () => {
  const { register, calls, state } = simulatedBackend();
  const results = await Promise.all([register(request), register({ ...request, email: 'another@example.test' })]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 400]);
  assert.equal(state().completed, true);
  const creations = calls.filter((entry) => entry.path === '/auth/v1/admin/users');
  assert.equal(creations.length, 1);
  assert.equal(creations[0].body.email, 'friend@example.test');
  assert.equal(creations[0].body.password, password);
  assert.equal(creations[0].body.email_confirm, true);
  assert.equal(JSON.stringify(calls).includes(invite), false);
  assert.equal((await register(request)).status, 400);
});

test('expired invites never reach Auth creation', async () => {
  const { register, calls } = simulatedBackend({ expired: true });
  assert.equal((await register(request)).status, 400);
  assert.deepEqual(calls.map((call) => call.path), ['/rest/v1/rpc/bv_claim_invite']);
});

test('known duplicate rejection releases the invite without changing or granting an existing account', async () => {
  const { register, calls, state } = simulatedBackend({ duplicate: true });
  assert.equal((await register(request)).status, 400);
  assert.deepEqual(calls.map((call) => call.path), ['/rest/v1/rpc/bv_claim_invite', '/auth/v1/admin/users', '/rest/v1/rpc/bv_release_invite']);
  assert.equal(state().owner, null);
  assert.equal((await register({ ...request, email: 'new@example.test' })).status, 201);
});

test('rolls back only the newly returned Auth UUID on a definitive completion refusal', async () => {
  const { register, calls, state } = simulatedBackend({ refusal: true });
  assert.equal((await register(request)).status, 503);
  const cleanup = calls.filter((call) => call.method === 'DELETE');
  assert.equal(cleanup.length, 1);
  assert.equal(cleanup[0].path, `/auth/v1/admin/users/${state().owner}`);
  assert.equal(state().created, null);
  assert.equal(calls.some((call) => call.path.endsWith('/bv_release_invite')), false);
});

test('ambiguous Auth creation or mismatched user never triggers release or cleanup', async () => {
  for (const options of [{ uncertainCreation: true }, { wrongUser: true }]) {
    const { register, calls, state } = simulatedBackend(options);
    assert.equal((await register(request)).status, 503);
    assert.ok(state().owner);
    assert.deepEqual(calls.map((call) => call.path), ['/rest/v1/rpc/bv_claim_invite', '/auth/v1/admin/users']);
  }
});

test('retries an ambiguous completion idempotently and keeps unresolved claims reserved', async () => {
  const recoverable = simulatedBackend({ uncertainCompletions: 1 });
  assert.equal((await recoverable.register(request)).status, 201);
  assert.equal(recoverable.calls.filter((call) => call.path.endsWith('/bv_complete_invite')).length, 2);
  assert.equal(recoverable.calls.filter((call) => call.path === '/auth/v1/admin/users').length, 1);
  const ambiguous = simulatedBackend({ uncertainCompletions: 2 });
  assert.equal((await ambiguous.register(request)).status, 503);
  assert.equal(ambiguous.state().completed, true);
  assert.ok(ambiguous.state().created);
  assert.equal(ambiguous.calls.some((call) => call.method === 'DELETE' || call.path.endsWith('/bv_release_invite')), false);
});
