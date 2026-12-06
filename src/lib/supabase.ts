import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types'
import { isSecretKey } from '@/lib/keys'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

if (!url || !key) {
  throw new Error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY missing — copy web/.env.example to web/.env.local')
}
if (isSecretKey(key)) {
  throw new Error('Never use the service-role / secret key in the browser — use the publishable key')
}

/** Browser client: publishable key only; RLS is the boundary. */
export const supabase = createClient<Database>(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

export type Supabase = typeof supabase
