import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from './App'
import { setPreferences } from '@/lib/preferences'

beforeEach(() => act(() => setPreferences({ lang: 'ar', theme: 'system' })))

test('renders Arabic RTL by default with a coral primary button', () => {
  render(<App />)
  expect(document.documentElement).toHaveAttribute('dir', 'rtl')
  expect(document.documentElement).toHaveAttribute('lang', 'ar')
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('نظام الموارد البشرية')
  expect(screen.getByRole('button', { name: 'دخول' })).toHaveClass('bg-cta', 'text-on-cta')
})

test('language toggle flips <html lang dir> live and persists', async () => {
  render(<App />)
  await userEvent.click(screen.getByRole('button', { name: 'اللغة' }))
  expect(document.documentElement).toHaveAttribute('dir', 'ltr')
  expect(document.documentElement).toHaveAttribute('lang', 'en')
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('HR System')
  expect(JSON.parse(localStorage.getItem('hr.prefs') ?? '{}')).toMatchObject({ lang: 'en' })
  await userEvent.click(screen.getByRole('button', { name: 'Language' }))
  expect(document.documentElement).toHaveAttribute('dir', 'rtl')
})

test('theme choice is persisted and checked', async () => {
  render(<App />)
  await userEvent.click(screen.getByRole('radio', { name: 'داكن' }))
  expect(screen.getByRole('radio', { name: 'داكن' })).toHaveAttribute('aria-checked', 'true')
  expect(JSON.parse(localStorage.getItem('hr.prefs') ?? '{}')).toMatchObject({ theme: 'dark' })
})
