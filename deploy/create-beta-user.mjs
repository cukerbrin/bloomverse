import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { parseEnv } from 'node:util';
import { fileURLToPath, URL } from 'node:url';
import { join } from 'node:path';
import process from 'node:process';
import { createClient } from '@supabase/supabase-js';

// Operator-only stdin protocol: never put passwords in arguments or logs.
try {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 4096) throw new Error('Input too large');
  }
  const { email, password } = JSON.parse(input);
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Invalid email');
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) throw new Error('Password must have 12–128 characters');
  const envPath = fileURLToPath(new URL('../../server-runtime/.env', import.meta.url));
  const env = parseEnv(await readFile(envPath, 'utf8'));
  const admin = createClient('http://127.0.0.1:8080', env.SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const result = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (result.error || !result.data.user) throw new Error('Account could not be created; it may already exist');
  const id = result.data.user.id;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Invalid account identifier');
  try {
    const docker = join(process.env.LOCALAPPDATA, 'Programs/DockerDesktop/resources/bin/docker.exe');
    execFileSync(docker, ['exec', '-i', 'bloomverse-db', 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], {
      input: `insert into bloomverse_private.bv_beta_members(user_id) values ('${id}'::uuid);`,
      stdio: ['pipe', 'pipe', 'pipe'], timeout: 15000,
    });
  } catch {
    // Only compensate the new account created by this invocation, never an existing user.
    const cleanup = await admin.auth.admin.deleteUser(id);
    throw new Error(cleanup.error ? 'Invitation failed; operator must review the newly created account' : 'Invitation failed; the new empty account was rolled back');
  }
  process.stdout.write('Invited account created. No email was sent. The member must accept the 18+ beta rules at first sign-in.\n');
} catch (error) {
  const known = ['Input too large', 'Invalid email', 'Password must have 12–128 characters', 'Account could not be created; it may already exist', 'Invalid account identifier', 'Invitation failed; operator must review the newly created account', 'Invitation failed; the new empty account was rolled back'];
  process.stderr.write(`${known.includes(error.message) ? error.message : 'Account setup failed. No credentials were logged.'}\n`);
  process.exitCode = 1;
}
