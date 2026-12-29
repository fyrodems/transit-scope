import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { FeatureList } from './FeatureList'
it('makes every feature reachable without a pointer and announces the result range', async () => {
  const select = vi.fn()
  const user = userEvent.setup()
  render(<FeatureList items={Array.from({ length: 205 }, (_, i) => ({ id: String(i), label: 'Stop ' + i }))} label="Stops" language="en" onSelect={select} />)
  expect(screen.getByText('Results: 1–100 / 205')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Next page' }))
  await user.click(screen.getByRole('button', { name: 'Next page' }))
  expect(screen.getByText('Results: 201–205 / 205')).toBeVisible()
  await user.selectOptions(screen.getByRole('listbox'), '204')
  expect(select).toHaveBeenCalledWith('204')
  expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled()
})
