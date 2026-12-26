import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Public publishable project config (safe for browser bundles; all access is enforced by RLS + Auth JWT)
const DEFAULT_SUPABASE_URL = 'https://kctysimznztnfsuvjkht.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_ZVRRR8kprkPH9xxffwbczw_bRis33Ba';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  source: 'env' | 'default';
}

export function getSupabaseConfig(): SupabaseConfig {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

  if (envUrl && envKey && !envUrl.includes('tu-proyecto')) {
    return { url: envUrl, anonKey: envKey, source: 'env' };
  }

  return {
    url: DEFAULT_SUPABASE_URL,
    anonKey: DEFAULT_SUPABASE_KEY,
    source: 'default',
  };
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (cachedClient) return cachedClient;
  const cfg = getSupabaseConfig();
  cachedClient = createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
    },
  });
  return cachedClient;
}
