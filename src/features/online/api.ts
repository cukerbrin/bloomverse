import type { SupabaseClient } from '@supabase/supabase-js';
import { characterIds, roster, type CharacterId } from '../roster';

export const plantColumns = 'id,name,species,avatar,bio,is_public,created_at';
export const postColumns = 'id,plant_id,body,created_at,has_poll';
export const commentColumns = 'id,post_id,plant_id,body,created_at';
export const messageColumns = 'id,sender_plant_id,recipient_plant_id,body,created_at';
export const followColumns = 'from_plant_id,to_plant_id,created_at';
export const pageSize = 24;

export const avatars = characterIds;
export const speciesOptions = [
  { value: roster.fred.species, label: 'ficus' },
  { value: roster.bella.species, label: 'orchid' },
  { value: roster.spike.species, label: 'cactus' },
  { value: roster.monti.species, label: 'monstera' },
  { value: roster.sana.species, label: 'snakePlant' },
  { value: roster.ivy.species, label: 'pothos' },
  { value: roster.zizi.species, label: 'zzPlant' },
  { value: roster.lily.species, label: 'peaceLily' },
  { value: roster.arlo.species, label: 'aloeVera' },
  { value: roster.curly.species, label: 'spiderPlant' },
  { value: roster.gera.species, label: 'geranium' },
  { value: 'Другое', label: 'other' },
] as const;

export type Avatar = CharacterId;
export type Species = (typeof speciesOptions)[number]['value'];
export type Plant = { id: string; name: string; species: Species; avatar: Avatar; bio: string | null; is_public: boolean; created_at: string };
export type Post = { id: string; plant_id: string; body: string; created_at: string; has_poll: boolean };
export type Comment = Omit<Post, 'has_poll'> & { post_id: string };
export type Message = { id: string; sender_plant_id: string; recipient_plant_id: string; body: string; created_at: string };
export type Follow = { from_plant_id: string; to_plant_id: string; created_at: string };
export type Block = { plant_id: string; name: string };
export type BetaStatus = 'not_invited' | 'needs_rules' | 'active';
export type ReportTarget = { type: 'plant' | 'post' | 'comment' | 'message' | 'contest_entry'; id: string };

export function getPasswordIssue(password: string): 'passwordLength' | 'passwordTooLong' | undefined {
  if (Array.from(password).length < 12) return 'passwordLength';
  if (new TextEncoder().encode(password).byteLength > 72) return 'passwordTooLong';
}

type Result<T> = PromiseLike<{ data: T | null; error: unknown }>;

export async function readResult<T>(query: Result<T>): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error) throw error;
  if (data === null || data === undefined) throw new Error('The server response was empty.');
  return data as NonNullable<T>;
}

export async function confirmResult(query: Result<unknown>, message: string): Promise<void> {
  if (await readResult(query) !== true) throw new Error(message);
}

export function errorDetail(error: unknown): string {
  if (typeof error !== 'object' || error === null || !('message' in error) || typeof error.message !== 'string') return '';
  return error.message.slice(0, 240);
}

export async function plantsById(client: SupabaseClient, ids: string[]): Promise<Plant[]> {
  if (!ids.length) return [];
  return readResult(client.from('bv_plants').select(plantColumns).in('id', [...new Set(ids)]).overrideTypes<Plant[]>());
}

export function searchFilter(search: string): string {
  const escaped = search.replace(/[%"\\_]/g, '\\$&');
  return 'name.ilike."%' + escaped + '%",species.ilike."%' + escaped + '%"';
}

export function getOlderFilter(row: { created_at: string; id: string }): string {
  return 'created_at.lt.' + row.created_at + ',and(created_at.eq.' + row.created_at + ',id.lt.' + row.id + ')';
}
