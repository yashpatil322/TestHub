import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabase =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          // PKCE code exchange happens automatically on page load when the URL
          // carries ?code=… (the OAuth redirect target).
          flowType: 'pkce',
          detectSessionInUrl: true,
        },
      })
    : null
