import { createClient, type SupabaseClient } from '@supabase/supabase-js';

type RuntimeConfig = { supabaseUrl: '/api'; publishableKey: string };

function isBrowserKey(key: string): boolean {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;

  const parts = key.split('.');
  if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) return false;
  try {
    return JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon';
  } catch {
    return false;
  }
}

async function loadConfig(): Promise<RuntimeConfig> {
  const response = await fetch('/online-config.json', { cache: 'no-store', credentials: 'same-origin', redirect: 'error' });
  if (!response.ok) throw new Error('The online garden configuration is unavailable.');

  const config: Partial<RuntimeConfig> | null = await response.json().catch(() => null);
  if (config?.supabaseUrl !== '/api' || typeof config.publishableKey !== 'string' || !isBrowserKey(config.publishableKey)) {
    throw new Error('The online garden configuration is invalid.');
  }
  return { supabaseUrl: config.supabaseUrl, publishableKey: config.publishableKey };
}

let client: Promise<SupabaseClient> | undefined;

export function getOnlineClient(): Promise<SupabaseClient> {
  client ??= loadConfig().then(({ supabaseUrl, publishableKey }) => createClient(
    new URL(supabaseUrl, window.location.origin).toString(),
    publishableKey,
    {
      auth: { storageKey: 'bloomverse-online-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store', redirect: 'error' }) },
    },
  )).catch((error: unknown) => {
    client = undefined;
    throw error;
  });
  return client;
}
