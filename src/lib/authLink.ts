// Imported first in main.tsx — before supabase-js consumes and clears the URL hash.
// Invite / recovery links land with #…type=invite|recovery: the person must choose a password first.
export const arrivedForPasswordSetup =
  typeof window !== 'undefined' && /type=(invite|recovery)/.test(window.location.hash + window.location.search)
