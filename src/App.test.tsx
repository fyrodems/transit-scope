import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import App from './App'

beforeEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/')
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ service: 'transit-scope', status: 'ok', dataStatus: 'not_configured' }))))
})
function mount() {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><App /></QueryClientProvider>)
}
it('shows explicit missing data and actual API status', async () => {
  mount()
  expect(await screen.findByText('Transport data not connected')).toBeInTheDocument()
  expect(await screen.findByText('Available')).toBeInTheDocument()
})
it('switches and persists language and theme', async () => {
  mount()
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'PL — Change language to Polish' }))
  expect(screen.getByRole('heading', { name: 'Mapa transportu na żywo' })).toBeVisible()
  expect(document.documentElement.lang).toBe('pl')
  await user.click(screen.getByRole('button', { name: 'Włącz ciemny motyw' }))
  expect(document.documentElement).toHaveClass('dark')
  expect(localStorage.getItem('ts-language')).toBe('pl')
  expect(localStorage.getItem('ts-theme')).toBe('dark')
})
it('shows an honest error when the API fails', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })))
  mount()
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Unavailable'))
  expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible()
})
