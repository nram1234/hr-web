// Where the mobile/backend repo (hrapp: Supabase migrations, BACKEND_API.md, DB scripts) lives.
// This web repo is standalone; the backend tooling stays in hrapp. Override with HRAPP_DIR.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** Absolute hrapp path, or null when it isn't available. Tries HRAPP_DIR, then the monorepo layout
 * (`../hrapp`, when this is `hr/web`), then a sibling checkout (`../hr/hrapp`, when this is `hr-web`). */
export function hrappDir() {
  const candidates = process.env.HRAPP_DIR
    ? [process.env.HRAPP_DIR]
    : [path.join(webRoot, '../hrapp'), path.join(webRoot, '../hr/hrapp')]
  for (const c of candidates) {
    const dir = path.resolve(c)
    if (fs.existsSync(path.join(dir, 'supabase'))) return dir
  }
  return null
}
