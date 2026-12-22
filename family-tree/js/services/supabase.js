// Set these values to your Supabase project URL and publishable/anon key.
export const SUPABASE_URL = 'https://arfsggndgyezukwuvmad.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_Wso8pBQlyjISd5Qqv-FqyQ_J0fQSHor';
export const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
