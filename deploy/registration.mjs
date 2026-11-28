import { Buffer } from 'node:buffer';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { fileURLToPath, URL } from 'node:url';

export const DEFAULT_PRIVATE_ENV = fileURLToPath(new URL('../../server-runtime/.env', import.meta.url));

const knownCreationRefusals = new Set(['email_exists', 'user_already_exists', 'validation_failed', 'weak_password', 'email_address_invalid']);
const responseInvalid = { status: 400, body: { ok: false, message: 'Registration failed' } };
const responseUnavailable = { status: 503, body: { ok: false, message: 'Registration unavailable' } };
const responseCreated = { status: 201, body: { ok: true } };

export function hashBetaInvite(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function readServiceRoleKey(envPath = DEFAULT_PRIVATE_ENV) {
  try {
    if (statSync(envPath).size > 256 * 1024) return undefined;
    const key = parseEnv(readFileSync(envPath, 'utf8')).SERVICE_ROLE_KEY;
    if (typeof key !== 'string' || key.length > 6000 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) return undefined;
    const [header, payload] = key.split('.').slice(0, 2).map((part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8')));
    return header?.alg === 'HS256' && payload?.role === 'service_role' ? key : undefined;
  } catch {
    return undefined;
  }
}

function recognizeInvite(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value) && Buffer.from(value, 'base64url').toString('base64url') === value;
}

function parseRegistration(request) {
  if (request === null || typeof request !== 'object' || Array.isArray(request) || Object.keys(request).length !== 4) return undefined;
  const { email, password, invite, acceptedRules } = request;
  if (acceptedRules !== true || typeof email !== 'string' || typeof password !== 'string' || !recognizeInvite(invite)) return undefined;
  if (!password.isWellFormed() || [...password].length < 12 || Buffer.byteLength(password, 'utf8') > 72) return undefined;
  const normalizedEmail = email.trim().toLowerCase();
  if (Buffer.byteLength(normalizedEmail, 'utf8') > 254 || !/^[^\s@\p{Cc}]+@[^\s@\p{Cc}]+\.[^\s@\p{Cc}]+$/u.test(normalizedEmail)) return undefined;
  return { email: normalizedEmail, password, invite };
}

async function toJson(response) {
  try { return await response.json(); } catch { return undefined; }
}

export function serviceHttp({ serviceKey, upstreamPort = 8080, fetchImpl = globalThis.fetch }) {
  return async (path, method, body, timeout = 2500) => {
    try {
      const response = await fetchImpl(`http://127.0.0.1:${upstreamPort}${path}`, {
        method, body: body === undefined ? undefined : JSON.stringify(body),
        headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, 'content-type': 'application/json' },
        cache: 'no-store', redirect: 'error', signal: globalThis.AbortSignal.timeout(timeout),
      });
      return { ok: response.ok, status: response.status, data: await toJson(response) };
    } catch {
      return undefined;
    }
  };
}

export function createBetaRegistration({ serviceKey, upstreamPort = 8080, fetchImpl = globalThis.fetch }) {
  const request = serviceHttp({ serviceKey, upstreamPort, fetchImpl });

  async function booleanRpc(name, args) {
    const response = await request(`/rest/v1/rpc/${name}`, 'POST', args);
    return response?.ok && typeof response.data === 'boolean' ? response.data : undefined;
  }

  return async (rawRequest) => {
    const input = parseRegistration(rawRequest);
    if (!input) return responseInvalid;
    if (!serviceKey) return responseUnavailable;

    const nonce = randomUUID();
    const claim = { p_token_hash: hashBetaInvite(input.invite), p_nonce: nonce };
    const reserved = await booleanRpc('bv_claim_invite', claim);
    if (reserved !== true) return reserved === false ? responseInvalid : responseUnavailable;

    // The request picks an unused UUID and tags the Auth record. Only this record can complete this invite.
    const creation = await request('/auth/v1/admin/users', 'POST', {
      id: nonce, email: input.email, password: input.password, email_confirm: true,
      app_metadata: { bloomverse_invite_claim: nonce },
    }, 5000);
    if (!creation) return responseUnavailable;
    if (!creation.ok) {
      const code = creation.data?.error_code ?? creation.data?.code;
      if (![400, 422].includes(creation.status) || !knownCreationRefusals.has(code)) return responseUnavailable;
      const released = await booleanRpc('bv_release_invite', claim);
      return released === true ? responseInvalid : responseUnavailable;
    }

    const user = creation.data?.user ?? creation.data;
    if (user?.id !== nonce || user?.app_metadata?.bloomverse_invite_claim !== nonce) return responseUnavailable;

    const completion = { ...claim, p_user_id: nonce };
    let completed = await booleanRpc('bv_complete_invite', completion);
    if (completed === undefined) completed = await booleanRpc('bv_complete_invite', completion);
    if (completed === true) return responseCreated;

    if (completed === false) {
      // A definitive refusal permits rollback of the exact new Auth ID returned by this request.
      await request(`/auth/v1/admin/users/${nonce}`, 'DELETE');
    }
    // Ambiguous results remain reserved for operator review. Never reuse a claimed token here.
    return responseUnavailable;
  };
}
