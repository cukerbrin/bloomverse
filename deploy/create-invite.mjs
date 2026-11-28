import console from 'node:console';
import { randomBytes } from 'node:crypto';
import process from 'node:process';
import { URL } from 'node:url';
import { hashBetaInvite, readServiceRoleKey, serviceHttp } from './registration.mjs';

function onlineOrigin(input) {
  try {
    const url = new URL(input);
    if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) return undefined;
    const secureTunnel = url.protocol === 'https:' && !url.port && /^[a-z0-9-]+\.(?:ngrok-free\.(?:app|dev)|ngrok\.(?:app|dev|io))$/.test(url.hostname);
    const local = url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && url.port === '8787';
    return secureTunnel || local ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

async function issue() {
  const origin = onlineOrigin(process.argv[2]);
  if (!origin || process.argv.length !== 3) {
    console.error('Pass the HTTPS ngrok origin or http://127.0.0.1:8787.');
    return false;
  }

  const serviceKey = readServiceRoleKey();
  if (!serviceKey) return false;
  const token = randomBytes(32).toString('base64url');
  const request = serviceHttp({ serviceKey });
  const result = await request('/rest/v1/rpc/bv_issue_invite', 'POST', { p_token_hash: hashBetaInvite(token) });
  if (!result?.ok || typeof result.data !== 'string' || !Number.isFinite(Date.parse(result.data))) return false;

  console.log(`${origin}/online/register#invite=${token}`);
  return true;
}

if (!(await issue())) {
  process.exitCode = 1;
  console.error('Bloomverse invitation could not be issued.');
}
