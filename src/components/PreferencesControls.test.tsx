import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PreferencesControls } from './PreferencesControls'
import { setPreferences } from '@/lib/preferences'

beforeEach(() => act(() => setPreferences({ lang: 'ar', theme: 'system' })))

test('language toggle flips <html lang dir> live and persists', async () => {
  render(<PreferencesControls />)
  expect(document.documentElement).toHaveAttribute('dir', 'rtl')
  await userEvent.click(screen.getByRole('button', { name: 'اللغة' }))
  expect(document.documentElement).toHaveAttribute('dir', 'ltr')
  expect(document.documentElement).toHaveAttribute('lang', 'en')
  expect(screen.getByRole('button', { name: 'Language' })).toHaveTextContent('العربية')
  expect(JSON.parse(localStorage.getItem('hr.prefs') ?? '{}')).toMatchObject({ lang: 'en' })
  await userEvent.click(screen.getByRole('button', { name: 'Language' }))
  expect(document.documentElement).toHaveAttribute('dir', 'rtl')
})

test('theme choice is persisted and checked', async () => {
  render(<PreferencesControls />)
  await userEvent.click(screen.getByRole('radio', { name: 'داكن' }))
  expect(screen.getByRole('radio', { name: 'داكن' })).toHaveAttribute('aria-checked', 'true')
  expect(JSON.parse(localStorage.getItem('hr.prefs') ?? '{}')).toMatchObject({ theme: 'dark' })
})
