#!/usr/bin/env node
// Regenerates src/lib/database.types.ts with the generator in hrapp (it reads the DB connection from
// hrapp/supabase/.env — DB credentials never live in this repo). Usage: npm run gen-types
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { hrappDir } from './hrapp.mjs'

const dir = hrappDir()
if (!dir) {
  console.error('hrapp not found. Clone it next to this repo (../hr/hrapp) or set HRAPP_DIR=/path/to/hrapp.')
  process.exit(1)
}
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/lib/database.types.ts')
execFileSync('node', [path.join(dir, 'supabase/scripts/gen-types.mjs'), out], { stdio: 'inherit' })
