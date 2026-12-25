import { createClient } from '@supabase/supabase-js'

const url: string | undefined = import.meta.env.VITE_SUPABASE_URL
const key: string | undefined = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

// Without a .env the sign-in page still opens, but signing in does not work.
export const supabaseConfigured = Boolean(url && key)

// Used for sign-in, and to upload audio with a link from our API. All app data goes through our own .NET API.
export const supabase = createClient(url || 'http://localhost', key || 'not-configured')
