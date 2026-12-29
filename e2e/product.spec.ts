import { test, expect } from '@playwright/test'

test('route explorer, coverage radius/mode and historical gaps', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ts-city', 'warsaw'))
  const id = 'a'.repeat(24)
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date())
  const stamp = new Date().toISOString()
  await page.route('https://tile.openstreetmap.org/**', r => r.abort())
  await page.route('**/api/transport/network', r => r.fulfill({ json: { status: 'available', data: {
    source: 'https://example.test', attribution: ['Test fixture'], retrievedAt: stamp, validFrom: date, validUntil: date,
    stops: [{ id: 's1', name: 'Test stop', position: [21.012, 52.23], modes: ['bus'] }], routes: [{ id, line: 'TEST', name: 'Fixture route', mode: 'bus' }],
  } } }))
  await page.route('**/api/transport/routes/**', r => r.fulfill({ json: { id, line: 'TEST', name: 'Fixture route', mode: 'bus', stopIds: ['s1'], shapes: [[[21.012, 52.23], [21.02, 52.24]]] } }))
  await page.route('**/api/transport/timetables/**', r => r.fulfill({ json: { patterns: [{ dates: [date], direction: '0', headsign: 'Terminal', stopIds: ['s1'], departures: [[3600], [7200]], frequencies: [{ offsets: [0], windows: [[10800, 14400, 600, false]] }] }] } }))
  await page.route('**/api/transport/history', r => r.fulfill({ json: { status: 'available', generatedAt: '2026-12-29T12:00:00Z', slots: [{ at: '2026-12-29T12:00:00Z', bus: 10, tram: null }] } }))
  await page.goto('/#routes')
  await page.getByLabel('Select route').selectOption(id)
  await expect(page.getByRole('heading', { name: 'Scheduled departures (2)' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Frequency-based service (approximate)' })).toBeVisible()
  await page.getByLabel('Search lines').fill('nothing')
  await expect(page.getByText('No matching routes')).toBeVisible()
  await page.getByRole('link', { name: 'Coverage' }).click()
  await expect(page.getByText('Served stops: 1')).toBeVisible()
  await page.getByLabel('Distance').selectOption('800')
  await expect(page.getByLabel('Distance')).toHaveValue('800')
  await page.getByLabel('Mode').selectOption('tram')
  await expect(page.getByText('Served stops: 0')).toBeVisible()
  await page.getByRole('link', { name: 'Analytics' }).click()
  await expect(page.getByText('1 / 672 · 0.1%')).toBeVisible()
  await page.getByLabel('Mode').selectOption('tram')
  await expect(page.getByText(/No valid observations/)).toBeVisible()
  await page.getByLabel('Window').selectOption('30')
  await expect(page.getByText('0 / 2880 · 0%')).toBeVisible()
})
