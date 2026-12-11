import { describe, expect, it } from 'vitest';
import { createLocalSupabaseClient } from '../src/lib/supabase';

describe('stage 0 environment boundary', () => {
  it('needs no credentials to run', () => expect(createLocalSupabaseClient()).toBeNull());
  it('rejects accidental production connections', () => {
    expect(() => createLocalSupabaseClient('https://example.supabase.co', 'public')).toThrow('local');
  });
  it('rejects secret keys', () => {
    expect(() => createLocalSupabaseClient('http://127.0.0.1:54321', 'sb_secret_example')).toThrow('Server keys');
  });
  it('rejects legacy service-role JWTs too', () => {
    const key = 'header.' + btoa(JSON.stringify({ role: 'service_role' })) + '.signature';
    expect(() => createLocalSupabaseClient('http://127.0.0.1:54321', key)).toThrow('Server keys');
  });
});
