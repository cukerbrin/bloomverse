import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/** Stage 0 adapter seam. Demo never imports/calls this client. */
export function createLocalSupabaseClient(url?: string, key?: string): SupabaseClient | null {
  if (!url || !key) return null;
  const parsed = new URL(url);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)) {
    throw new Error('Stage 0 supports local Supabase only. Cloud access is not enabled.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Invalid Supabase URL.');
  if (!key.startsWith('sb_publishable_')) {
    let role: unknown;
    try {
      const payload = key.split('.')[1];
      role = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))).role;
    } catch { /* Invalid keys stay rejected. This is a guard, not JWT verification. */ }
    if (role !== 'anon') throw new Error('Server keys or invalid public keys are forbidden in the browser.');
  }
  // Do not start a session or token refresh until the real auth slice exists.
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}
