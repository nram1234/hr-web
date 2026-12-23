import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders, setLang } from '@/test/utils'
import { shouldAutoReload } from './chunkError'
import { NotFound, RouteError } from './RouteError'
import { routes } from './router'

const Boom = ({ message }: { message: string }): never => {
  throw new Error(message)
}
const show = (message: string, reload = vi.fn()) => {
  renderWithProviders(<></>, {
    routes: [{ path: '/', element: <Boom message={message} />, errorElement: <RouteError reload={reload} /> }],
  })
  return reload
}

beforeEach(() => {
  sessionStorage.clear()
  setLang('ar')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  setLang('ar')
  vi.restoreAllMocks()
})

test('a crash shows our screen in the person’s language, without the technical message, and does not reload', async () => {
  const reload = show('Invalid time value')
  expect(await screen.findByRole('alert')).toHaveTextContent('حصلت مشكلة')
  expect(screen.queryByText(/Invalid time value|Unexpected Application Error/)).toBeNull()
  expect(screen.getByRole('link', { name: 'الصفحة الرئيسية' })).toHaveAttribute('href', '/')
  expect(reload).not.toHaveBeenCalled()
})

test('a missing page file (new deploy) reloads once, then explains instead of looping', async () => {
  setLang('en')
  const msg = 'Failed to fetch dynamically imported module: /assets/Page-abc.js'
  const reload = show(msg)
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
  expect(screen.getByRole('alert')).toHaveTextContent('A newer version is available')
  expect(shouldAutoReload(new Error(msg))).toBe(false)
  expect(shouldAutoReload(new Error(msg), Date.now() + 61_000)).toBe(true)
})

test('offline: no automatic reload, says it is the connection', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const reload = show('Importing a module script failed.')
  expect(await screen.findByRole('alert')).toHaveTextContent('مفيش اتصال')
  expect(reload).not.toHaveBeenCalled()
})

test('every area has an error screen and a 404 for unknown addresses', () => {
  const areas = routes[0]!.children!.filter((r) => ['/me', '/hr', '/sa'].includes(r.path ?? ''))
  expect(areas).toHaveLength(3)
  for (const a of areas) {
    expect(a.children![0]!.errorElement).toBeTruthy()
    expect(a.children![0]!.children!.at(-1)).toMatchObject({ path: '*' })
  }
  renderWithProviders(<NotFound />)
  expect(screen.getByRole('heading', { name: 'الصفحة دي مش موجودة' })).toBeInTheDocument()
})
