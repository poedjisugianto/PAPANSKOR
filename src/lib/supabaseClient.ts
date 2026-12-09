import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
let supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

let cachedClient: SupabaseClient | null = null;
let runtimeInitPromise: Promise<SupabaseClient | null> | null = null;

export function isSupabaseClientConfigured(): boolean {
  return Boolean(supabaseUrl && supabaseAnonKey);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseClientConfigured()) return null;
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true
      }
    });
  }
  return cachedClient;
}

export async function ensureSupabaseClient(): Promise<SupabaseClient | null> {
  const existing = getSupabaseClient();
  if (existing) return existing;
  if (runtimeInitPromise) return runtimeInitPromise;

  runtimeInitPromise = (async () => {
    try {
      const res = await fetch('/api/public-config');
      if (!res.ok) return null;
      const payload = await res.json();
      if (payload?.supabaseConfigured && payload?.supabaseConfig?.url && payload?.supabaseConfig?.anonKey) {
        supabaseUrl = String(payload.supabaseConfig.url).trim();
        supabaseAnonKey = String(payload.supabaseConfig.anonKey).trim();
        return getSupabaseClient();
      }
    } catch {
      // ignore network error
    }
    return null;
  })();

  const client = await runtimeInitPromise;
  if (!client) runtimeInitPromise = null;
  return client;
}
