import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test('keyboard alternatives, bilingual axe audit and reflow with populated data', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ts-city', 'warsaw'))
  const stamp = new Date().toISOString()
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date())
  const id = 'a'.repeat(24)
  const stops = Array.from({ length: 205 }, (_, i) => ({ id: 's'+i, name: 'Stop '+i, position: [21.012, 52.23], modes: ['bus'] }))
  await page.route('https://tile.openstreetmap.org/**', r => r.abort())
  await page.route('**/api/transport/network', r => r.fulfill({ json: { status: 'available', data: { source: 'https://example.test', attribution: ['Fixture'], retrievedAt: stamp, validFrom: date, validUntil: date, stops, routes: [{ id, line: '1', name: 'Route 1', mode: 'bus' }] } } }))
  await page.route('**/api/transport/live', r => r.fulfill({ json: { source: 'https://api.um.warszawa.pl', attribution: 'Miasto Stołeczne Warszawa', bus: { status: 'available', retrievedAt: stamp, vehicles: [] }, tram: { status: 'unavailable', retrievedAt: null, vehicles: [] } } }))
  await page.route('**/api/transport/routes/**', r => r.fulfill({ json: { id, line: '1', name: 'Route 1', mode: 'bus', stopIds: ['s0'], shapes: [[[21.012,52.23],[21.02,52.24]]] } }))
  await page.route('**/api/transport/timetables/**', r => r.fulfill({ json: { patterns: [{ dates: [date], direction: '0', headsign: 'Terminal', stopIds: ['s0'], departures: [[3600]], frequencies: [] }] } }))
  await page.route('**/api/transport/history', r => r.fulfill({ json: { status: 'available', generatedAt: stamp, slots: [] } }))
  await page.goto('/#coverage')
  await expect(page.getByRole('region', { name: 'Stop coverage map' })).toBeVisible()
  await page.getByRole('button', { name: 'Next page' }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Results: 201–205 / 205')).toBeVisible()
  await page.getByRole('listbox', { name: 'Stop', exact: true }).focus()
  await page.keyboard.press('End')
  await expect(page.getByText(/Selected stop: Stop 204/)).toBeVisible()
  await page.getByRole('region', { name: 'Stop coverage map' }).focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('region', { name: 'Stop coverage map' })).not.toBeFocused()
  for (const language of ['en', 'pl']) {
    if (language === 'pl') {
      await page.getByRole('button', { name: 'PL — Change language to Polish' }).click()
      await page.getByRole('button', { name: 'Włącz ciemny motyw' }).click()
    }
    for (const section of ['map', 'routes', 'coverage', 'analytics', 'about']) {
      await page.locator('nav a[href="#'+section+'"]').click()
      if (section === 'routes') await page.getByLabel(language === 'en' ? 'Select route' : 'Wybierz trasę').selectOption(id)
      if (section === 'map' || section === 'routes' || section === 'coverage') await expect(page.locator('.ol-viewport')).toBeVisible()
      if (section === 'analytics') await expect(page.getByRole('table')).toBeVisible()
      const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      expect(audit.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) })), language + '/' + section).toEqual([])
    }
  }
  await page.setViewportSize({ width: 320, height: 800 })
  await page.locator('nav a[href="#coverage"]').click()
  await expect(page.locator('.ol-viewport')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})
