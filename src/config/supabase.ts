import { createClient, SupabaseClient } from '@supabase/supabase-js';

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

export const SUPABASE_URL = (
  env.VITE_SUPABASE_URL || 'https://ixfbrjjwqvvrlfkkqsty.supabase.co'
).trim();

export const SUPABASE_ANON_KEY = (
  env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_l-iNjC4rNs8U846YBhfZYA_CQWOHzM2'
).trim();

export const SUPABASE_BUCKET = (env.VITE_SUPABASE_BUCKET || 'dln-media').trim();

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;
