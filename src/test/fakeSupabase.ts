// Minimal chainable fake of supabase-js for component tests: queue results per table / rpc.
import { vi } from 'vitest'

type Result = { data: unknown; error: unknown; count?: number | null }
export interface FakeCall {
  table?: string
  rpc?: string
  op: string
  args: unknown[]
}

export function createFakeSupabase() {
  const calls: FakeCall[] = []
  const tables = new Map<string, Result[]>()
  const rpcs = new Map<string, Result[]>()
  const next = (m: Map<string, Result[]>, k: string): Result => {
    const q = m.get(k)
    if (!q || q.length === 0) return { data: null, error: null }
    return q.length > 1 ? q.shift()! : q[0]!
  }
  function builder(table: string) {
    const b: Record<string, unknown> = {}
    const chain =
      (op: string) =>
      (...args: unknown[]) => {
        calls.push({ table, op, args })
        return b
      }
    for (const op of [
      'select',
      'insert',
      'update',
      'upsert',
      'delete',
      'eq',
      'neq',
      'in',
      'is',
      'gte',
      'lte',
      'gt',
      'lt',
      'ilike',
      'or',
      'order',
      'range',
      'limit',
      'not',
      'filter',
      'contains',
      'match',
    ])
      b[op] = chain(op)
    b.single = () => Promise.resolve(next(tables, table))
    b.maybeSingle = () => Promise.resolve(next(tables, table))
    b.then = (res: (r: Result) => unknown, rej?: (e: unknown) => unknown) =>
      Promise.resolve(next(tables, table)).then(res, rej)
    return b
  }
  const channel = { on: vi.fn(() => channel), subscribe: vi.fn(() => channel), unsubscribe: vi.fn() }
  const client = {
    from: vi.fn((t: string) => builder(t)),
    rpc: vi.fn((name: string, args?: unknown) => {
      calls.push({ rpc: name, op: 'rpc', args: [args] })
      return Promise.resolve(next(rpcs, name))
    }),
    channel: vi.fn(() => channel),
    removeChannel: vi.fn(),
    storage: {
      from: vi.fn((bucket: string) => ({
        upload: vi.fn(async (...args: unknown[]) => {
          calls.push({ table: `storage:${bucket}`, op: 'upload', args })
          return { data: { path: args[0] }, error: null }
        }),
        createSignedUrl: vi.fn(async () => ({ data: { signedUrl: 'u' }, error: null })),
      })),
    },
    functions: { invoke: vi.fn(async () => ({ data: null, error: null })) },
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe() {} } } })),
    },
  }
  return {
    client,
    calls,
    channel,
    table: (t: string, ...results: Result[]) => tables.set(t, results),
    rpc: (n: string, ...results: Result[]) => rpcs.set(n, results),
  }
}

export type FakeSupabase = ReturnType<typeof createFakeSupabase>
