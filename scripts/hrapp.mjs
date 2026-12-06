// Where the mobile/backend repo (hrapp: Supabase migrations, BACKEND_API.md, DB scripts) lives.
// This web repo is standalone; the backend tooling stays in hrapp. Override with HRAPP_DIR.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** Absolute hrapp path, or null when it isn't checked out next to this repo. */
export function hrappDir() {
  const dir = path.resolve(process.env.HRAPP_DIR ?? path.join(webRoot, '../hr/hrapp'))
  return fs.existsSync(path.join(dir, 'supabase')) ? dir : null
}
