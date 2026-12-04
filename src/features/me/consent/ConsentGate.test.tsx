import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createFakeSupabase } from '@/test/fakeSupabase'
import { renderWithProviders, employeeSession } from '@/test/utils'

const fake = vi.hoisted(() => ({
  current: null as ReturnType<typeof import('@/test/fakeSupabase').createFakeSupabase> | null,
}))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))

import { ConsentGate } from './ConsentGate'

function Locator() {
  navigator.geolocation.getCurrentPosition(() => {})
  return <p>check-in</p>
}

beforeEach(() => {
  fake.current = createFakeSupabase()
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition: vi.fn(), watchPosition: vi.fn() },
  })
})

test('no consent yet → consent card, nothing reads the location; accept inserts a web consent', async () => {
  fake.current!.table('location_consents', { data: [], error: null }, { data: null, error: null })
  renderWithProviders(
    <ConsentGate>
      <Locator />
    </ConsentGate>,
    { session: employeeSession },
  )
  expect(await screen.findByRole('heading', { name: 'بنستخدم موقعك لحظة التسجيل بس' })).toBeInTheDocument()
  expect(navigator.geolocation.getCurrentPosition).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'موافق، اسمح بالموقع' }))
  expect(await screen.findByText('check-in')).toBeInTheDocument()
  const insert = fake.current!.calls.find((c) => c.op === 'insert')
  expect(insert?.args[0]).toMatchObject({ platform: 'web', text_version: 'v1', employee_id: 'e1', tenant_id: 't1' })
  expect(navigator.geolocation.watchPosition).not.toHaveBeenCalled()
})

test('"not now" keeps the card with an explanation', async () => {
  fake.current!.table('location_consents', { data: [], error: null })
  renderWithProviders(
    <ConsentGate>
      <Locator />
    </ConsentGate>,
    { session: employeeSession },
  )
  await userEvent.click(await screen.findByRole('button', { name: 'مش دلوقتي' }))
  expect(screen.getByText(/مش هتقدر تسجّل حضور من الويب/)).toBeInTheDocument()
  expect(navigator.geolocation.getCurrentPosition).not.toHaveBeenCalled()
})

test('already consented (e.g. on mobile) → straight to the content', async () => {
  fake.current!.table('location_consents', { data: [{ id: 'c1' }], error: null })
  renderWithProviders(
    <ConsentGate>
      <p>check-in</p>
    </ConsentGate>,
    { session: employeeSession },
  )
  expect(await screen.findByText('check-in')).toBeInTheDocument()
})
