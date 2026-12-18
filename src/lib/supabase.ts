import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import schemaSqlRaw from '../../supabase/schema.sql?raw';

export const SUPABASE_SCHEMA_SQL = schemaSqlRaw;

function getValidatedSupabaseConfig(): { url: string; anonKey: string } | null {
  const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
  const rawKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

  if (!rawUrl || !rawKey) return null;

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (rawKey.length < 20) return null;
    return { url: parsed.origin, anonKey: rawKey };
  } catch {
    return null;
  }
}

const config = getValidatedSupabaseConfig();

export const isSupabaseConfigured = config !== null;

export const supabase: SupabaseClient | null = config
  ? createClient(config.url, config.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
