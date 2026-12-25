// Your Supabase project's URL and publishable (anon) key, from .env.local:
//   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
//   VITE_SUPABASE_ANON_KEY=sb_publishable_...
// The publishable key is meant for browsers and ends up in the built site; that is fine,
// because every table is locked and access is checked by invite code or host PIN.
// Never put the secret / service_role key here.
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || ''
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || ''
