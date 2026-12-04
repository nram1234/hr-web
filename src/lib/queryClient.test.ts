import { createQueryClient, qk } from './queryClient'

test('query keys are prefixed by tenant', () => {
  expect(qk('t1', 'employees', { page: 1 })).toEqual(['t', 't1', 'employees', { page: 1 }])
})

test('retries only transient errors, at most twice', () => {
  const retry = createQueryClient().getDefaultOptions().queries?.retry as (n: number, e: unknown) => boolean
  expect(retry(0, new TypeError('Failed to fetch'))).toBe(true)
  expect(retry(2, new TypeError('Failed to fetch'))).toBe(false)
  expect(retry(0, { code: '42501', message: 'not allowed' })).toBe(false)
})
