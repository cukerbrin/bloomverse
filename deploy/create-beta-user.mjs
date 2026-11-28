import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { Buffer } from 'node:buffer';
import { parseEnv, TextDecoder } from 'node:util';
import { fileURLToPath, URL } from 'node:url';
import { join } from 'node:path';
import process from 'node:process';
import { createClient } from '@supabase/supabase-js';

class InvitationError extends Error {}

// Operator-only stdin protocol: never put passwords in arguments or logs.
async function readCredentials() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 4096) throw new InvitationError('Invitation input exceeds the size limit.');
    chunks.push(chunk);
  }
  let data;
  try {
    // Windows PowerShell 5.1 can send a UTF-8 BOM before the JSON document.
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
    data = JSON.parse(text);
  } catch {
    throw new InvitationError('Invitation input must be valid UTF-8 JSON.');
  }
  const { email, password } = data ?? {};
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new InvitationError('Password must have 12-128 characters.');
  }
  const address = typeof email === 'string' ? email.trim() : '';
  if (address.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    throw new InvitationError('Enter a valid email address.');
  }
  return { email: address, password };
}

async function localAuthAdmin() {
  const envPath = fileURLToPath(new URL('../../server-runtime/.env', import.meta.url));
  let key;
  try {
    key = parseEnv(await readFile(envPath, 'utf8')).SERVICE_ROLE_KEY;
  } catch {
    throw new InvitationError('Could not read the local server configuration.');
  }
  if (!key) throw new InvitationError('The local server configuration is missing the Auth administrator key.');
  return createClient('http://127.0.0.1:8080', key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => globalThis.fetch(input, { ...init, redirect: 'error' }) },
  });
}

try {
  const { email, password } = await readCredentials();
  const admin = await localAuthAdmin();
  const result = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (result.error || !result.data.user) {
    if (['email_exists', 'user_already_exists'].includes(result.error?.code)) {
      throw new InvitationError('An account already exists for this email. The existing account was not changed.');
    }
    if (result.error?.code === 'weak_password') throw new InvitationError('The local Auth service rejected the password. Choose a stronger password.');
    throw new InvitationError('The local Auth service could not create the account. Check that the local server is running.');
  }
  const { id, email: createdAddress } = result.data.user;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) || createdAddress?.toLowerCase() !== email.toLowerCase()) {
    throw new InvitationError('The Auth service returned an unexpected account. Check local Auth before retrying.');
  }
  try {
    const docker = join(process.env.LOCALAPPDATA, 'Programs/DockerDesktop/resources/bin/docker.exe');
    execFileSync(docker, ['exec', '-i', 'bloomverse-db', 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], {
      input: `insert into bloomverse_private.bv_beta_members(user_id) values ('${id}'::uuid);`,
      stdio: ['pipe', 'pipe', 'pipe'], timeout: 15000,
    });
  } catch {
    // Only compensate the new account created by this invocation, never an existing user.
    const cleanup = await admin.auth.admin.deleteUser(id).catch(() => undefined);
    throw new InvitationError(cleanup && !cleanup.error
      ? 'Invitation failed. The new empty account was removed.'
      : 'Invitation failed. Check the newly created account in local Auth before retrying.');
  }
  process.stdout.write('Invited account created. No email was sent. The member must accept the 18+ beta rules at first sign-in.\n');
} catch (error) {
  const message = error instanceof InvitationError ? error.message : 'Account setup failed. No credentials were logged.';
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}
