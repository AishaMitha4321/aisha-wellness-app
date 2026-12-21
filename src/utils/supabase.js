import { createClient } from '@supabase/supabase-js'

// Public-safe values — the anon key is designed to be exposed to the browser.
// Row-level security policies on every table enforce per-user isolation.
const SUPABASE_URL      = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabaseConfigured = !!(SUPABASE_URL && SUPABASE_ANON_KEY)

// Create the client even if unconfigured so imports don't crash; auth calls
// will just fail with a friendly error until the env vars are set.
export const supabase = createClient(
  SUPABASE_URL      || 'https://placeholder.supabase.co',
  SUPABASE_ANON_KEY || 'placeholder',
  {
    auth: {
      persistSession:      true,
      autoRefreshToken:    true,
      detectSessionInUrl:  true,  // email-confirmation and password-reset links
    },
  },
)
