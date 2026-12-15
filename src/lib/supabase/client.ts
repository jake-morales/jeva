import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY (see .env.example)')
}

/** One typed client for the whole app (publishable key only; RLS + RPCs enforce access). */
export const supabase = createSupabaseClient<Database>(supabaseUrl, supabasePublishableKey)

/** Kept for the Supabase UI Library blocks, which call createClient(). Returns the shared client. */
export function createClient() {
  return supabase
}
