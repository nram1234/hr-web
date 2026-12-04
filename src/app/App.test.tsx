import { render, screen } from '@testing-library/react'
import { App } from './App'

test('renders the shell with a coral primary button', () => {
  render(<App />)
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('نظام الموارد البشرية')
  expect(screen.getByRole('button', { name: 'ابدأ' })).toHaveClass('bg-cta', 'text-on-cta')
})
