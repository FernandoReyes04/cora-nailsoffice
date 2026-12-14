import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const STORAGE_URL_KEY = 'cora_supabase_url';
const STORAGE_ANON_KEY = 'cora_supabase_anon_key';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  source: 'env' | 'local' | 'none';
}

export function getSupabaseConfig(): SupabaseConfig {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

  if (envUrl && envKey && !envUrl.includes('tu-proyecto')) {
    return { url: envUrl, anonKey: envKey, source: 'env' };
  }

  try {
    const savedUrl = localStorage.getItem(STORAGE_URL_KEY)?.trim();
    const savedKey = localStorage.getItem(STORAGE_ANON_KEY)?.trim();
    if (savedUrl && savedKey) {
      return { url: savedUrl, anonKey: savedKey, source: 'local' };
    }
  } catch {
    // ignore storage errors
  }

  return { url: '', anonKey: '', source: 'none' };
}

export function saveLocalSupabaseConfig(url: string, anonKey: string): void {
  localStorage.setItem(STORAGE_URL_KEY, url.trim());
  localStorage.setItem(STORAGE_ANON_KEY, anonKey.trim());
  cachedClient = null;
  cachedKey = '';
}

export function clearLocalSupabaseConfig(): void {
  localStorage.removeItem(STORAGE_URL_KEY);
  localStorage.removeItem(STORAGE_ANON_KEY);
  cachedClient = null;
  cachedKey = '';
}

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (cfg.source === 'none') return null;

  const key = `${cfg.url}::${cfg.anonKey}`;
  if (cachedClient && cachedKey === key) return cachedClient;

  cachedClient = createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: false },
  });
  cachedKey = key;
  return cachedClient;
}
