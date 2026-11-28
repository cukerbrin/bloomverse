import type { SupabaseClient } from '@supabase/supabase-js';
import type { Plant, ReportTarget } from './api';
import type { OnlineCopy, OnlineLanguage } from './copy';

export type CommunityProps = {
  client: SupabaseClient;
  copy: OnlineCopy;
  language: OnlineLanguage;
  ownPlants: Plant[];
  activePlant?: Plant;
  report: (target: ReportTarget) => void;
};
