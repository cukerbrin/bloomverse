import { cp, mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { randomBytes, createHmac } from 'node:crypto';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import console from 'node:console';

// Initializes a NEW private runtime from the reviewed upstream Docker directory.
// Never prints credentials and never overwrites an existing runtime.
const [sourceArg, targetArg] = process.argv.slice(2);
if (!sourceArg || !targetArg) throw new Error('Usage: node deploy/prepare-selfhost.mjs <upstream/docker> <new-runtime>');
const source = resolve(sourceArg), target = resolve(targetArg);
try { await access(target); throw new Error('Runtime already exists; refusing to overwrite it.'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const example = await readFile(join(source, '.env.example'), 'utf8');
await mkdir(target, { recursive: true });
await cp(source, target, { recursive: true, filter: path => !path.endsWith('/.env') && !path.endsWith('\\.env') });
const hex = n => randomBytes(n).toString('hex');
const secret = hex(32);
const iat = Math.floor(Date.now() / 1000);
function jwt(role) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ role, iss: 'supabase', iat, exp: iat + 365 * 24 * 3600 })}`;
  return `${unsigned}.${createHmac('sha256', secret).update(unsigned).digest('base64url')}`;
}
const values = {
  COMPOSE_FILE: 'docker-compose.yml', POSTGRES_PASSWORD: hex(24), JWT_SECRET: secret,
  ANON_KEY: jwt('anon'), SERVICE_ROLE_KEY: jwt('service_role'),
  DASHBOARD_USERNAME: 'bloomverse-admin', DASHBOARD_PASSWORD: hex(24),
  SECRET_KEY_BASE: hex(48), REALTIME_DB_ENC_KEY: hex(8), VAULT_ENC_KEY: hex(16), PG_META_CRYPTO_KEY: hex(24),
  LOGFLARE_PUBLIC_ACCESS_TOKEN: hex(24), LOGFLARE_PRIVATE_ACCESS_TOKEN: hex(24),
  S3_PROTOCOL_ACCESS_KEY_ID: hex(16), S3_PROTOCOL_ACCESS_KEY_SECRET: hex(32), MINIO_ROOT_PASSWORD: hex(24),
  POOLER_TENANT_ID: 'bloomverse', OPENAI_API_KEY: '',
  SUPABASE_PUBLIC_URL: 'http://127.0.0.1:8787/api', API_EXTERNAL_URL: 'http://127.0.0.1:8787/api/auth/v1',
  SITE_URL: 'http://127.0.0.1:8787/online', ADDITIONAL_REDIRECT_URLS: '',
  API_GW_HTTP_PORT: '127.0.0.1:8080', DISABLE_SIGNUP: 'true', ENABLE_EMAIL_SIGNUP: 'true',
  ENABLE_EMAIL_AUTOCONFIRM: 'false', ENABLE_ANONYMOUS_USERS: 'false', ENABLE_PHONE_SIGNUP: 'false', ENABLE_PHONE_AUTOCONFIRM: 'false',
  FUNCTIONS_VERIFY_JWT: 'true', PGRST_DB_SCHEMAS: 'public', PGRST_DB_MAX_ROWS: '100',
};
let env = example;
for (const [key, value] of Object.entries(values)) {
  const pattern = new RegExp(`^${key}=.*$`, 'm');
  if (!pattern.test(env)) throw new Error(`Missing upstream variable: ${key}`);
  env = env.replace(pattern, `${key}=${value}`);
}
await writeFile(join(target, '.env'), env, { mode: 0o600 });
let compose = await readFile(join(target, 'docker-compose.yml'), 'utf8');
compose = compose.replace(/^name: supabase$/m, 'name: bloomverse').replace(/container_name: supabase-/g, 'container_name: bloomverse-');
await writeFile(join(target, 'docker-compose.yml'), compose);
await writeFile(join(target, 'docker-compose.private.yml'), 'services:\n  supavisor:\n    ports: !reset []\n');
await writeFile(join(target, 'online-config.json'), JSON.stringify({ supabaseUrl: '/api', publishableKey: values.ANON_KEY }));
await writeFile(join(target, '.gitignore'), '*\n');
console.log('Private runtime initialized. Credentials were written locally, not displayed.');
