import { beforeEach, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AnalysisSettings } from './analysis-settings'

const mocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('@/lib/axios', () => ({ api: mocks }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

beforeEach(() => {
  vi.resetAllMocks()
  mocks.get.mockResolvedValue({ data: { settings: { min: 50, max: 210 } } })
  mocks.put.mockImplementation(async (_url, settings) => ({ data: { settings } }))
})

it('validates and saves a shared BPM range', async () => {
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AnalysisSettings />
    </QueryClientProvider>
  )
  const min = await screen.findByLabelText('analysis.minimumBpm')
  const max = screen.getByLabelText('analysis.maximumBpm')
  await user.clear(min)
  await user.type(min, '220')
  expect(screen.getByRole('alert')).toHaveTextContent('analysis.invalidRange')
  expect(screen.getByRole('button', { name: 'analysis.saveSettings' })).toBeDisabled()
  await user.clear(min)
  await user.type(min, '120')
  await user.clear(max)
  await user.type(max, '200')
  await user.click(screen.getByRole('button', { name: 'analysis.saveSettings' }))
  await waitFor(() => expect(mocks.put).toHaveBeenCalledWith('/analysis/settings', { min: 120, max: 200 }))
})
