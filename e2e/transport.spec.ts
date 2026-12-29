import { test, expect } from '@playwright/test'

test('transport layers, selection, partial outage and route details', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ts-city', 'warsaw'))
  const stamp = new Date().toISOString()
  const routeId = 'a'.repeat(24)
  await page.route('**/api/transport/live', r => r.fulfill({ json: {
    source: 'https://api.um.warszawa.pl', attribution: 'Miasto Stołeczne Warszawa',
    bus: { status: 'available', retrievedAt: stamp, vehicles: [{ id: 'bus:test', mode: 'bus', number: 'test-1', line: 'TEST', brigade: '1', position: [21.012, 52.23], observedAt: stamp }, { id: 'bus:other', mode: 'bus', number: 'other-2', line: 'OTHER', brigade: '2', position: [21.02, 52.24], observedAt: stamp }] },
    tram: { status: 'unavailable', retrievedAt: null, vehicles: [] },
  } }))
  await page.route('**/api/transport/network', r => r.fulfill({ json: { status: 'available', data: {
    source: 'https://api.um.warszawa.pl', attribution: ['Test fixture'], retrievedAt: stamp, validFrom: null, validUntil: null,
    stops: [{ id: 'test-stop', name: 'Test stop', position: [21.012, 52.23] }],
    routes: [{ id: routeId, line: 'TEST', name: 'Fixture route', mode: 'bus' }],
  } } }))
  await page.route('**/api/transport/routes/**', r => r.fulfill({ json: { id: routeId, line: 'TEST', name: 'Fixture route', mode: 'bus', stopIds: ['test-stop'], shapes: [[[21.012,52.23],[21.02,52.24]]] } }))
  // Don't hit OSM in automated tests.
  await page.route('https://tile.openstreetmap.org/**', r => r.abort())
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Interactive map of Warsaw' })).toBeVisible()
  await expect(page.getByText('Trams · Unavailable')).toBeVisible()
  await page.getByLabel('Vehicle', { exact: true }).selectOption('bus:test')
  await expect(page.getByText('test-1', { exact: true })).toBeVisible()
  await expect(page.getByText('Nearest stop (straight-line distance)')).toBeVisible()
  await page.getByRole('checkbox', { name: 'Buses' }).uncheck()
  await expect(page.getByRole('option', { name: /test-1/ })).toHaveCount(0)
  await page.getByRole('checkbox', { name: 'Buses' }).check()
  await expect(page.getByRole('option', { name: /other-2/ })).toHaveCount(1)
  await page.getByLabel('Route', { exact: true }).selectOption(routeId)
  await expect(page.getByRole('option', { name: /other-2/ })).toHaveCount(0)
  await expect(page.getByRole('option', { name: /test-1/ })).toHaveCount(1)
  await expect(page.getByText(/TEST · Fixture route · 1 Stops/)).toBeVisible()
  await page.getByRole('listbox', { name: 'Stops', exact: true }).selectOption('test-stop')
  await expect(page.getByText('Test stop · test-stop', { exact: true }).last()).toBeVisible()
})
