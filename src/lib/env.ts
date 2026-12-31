/**
 * The two public Supabase values the browser needs.
 * Security does not depend on keeping them secret: every table is guarded by RLS.
 */
const url = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

export const isSupabaseConfigured = url.length > 0 && anonKey.length > 0 && /^https?:\/\//.test(url);

export const supabaseUrl = url;
export const supabaseAnonKey = anonKey;

export const missingConfigMessage =
  'Golpo is not connected to Supabase yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env (see .env.example) and reload.';
