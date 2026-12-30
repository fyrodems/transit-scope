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
  const coverageMap = page.getByRole('region', { name: 'Stop coverage map' })
  await expect(page.getByRole('button', { name: 'Heatmap' })).toHaveAttribute('aria-pressed', 'true')
  await expect(coverageMap).toHaveAttribute('data-coverage-mode', 'heatmap')
  await expect(page.getByRole('group', { name: 'Heatmap legend' })).toBeVisible()
  // Verify a real, fully opaque rendered cell matches its legend swatch, including in dark mode.
  const matchesLegend = () => page.evaluate(() => {
    const swatch = document.querySelector<HTMLElement>('.coverage-bands > div > span')
    const canvas = document.querySelector<HTMLCanvasElement>('.transit-coverage-layer canvas')
    const ctx = canvas?.getContext('2d')
    if (!swatch || !canvas || !ctx || !canvas.width || !canvas.height) return false
    const rgb = getComputedStyle(swatch).backgroundColor.match(/\d+/g)?.map(Number)
    if (!rgb || getComputedStyle(canvas).filter !== 'none') return false
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] === rgb[0] && pixels[i + 1] === rgb[1] && pixels[i + 2] === rgb[2] && pixels[i + 3] === 255) return true
    }
    return false
  })
  await expect.poll(matchesLegend).toBe(true)
  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  await expect(coverageMap).toHaveClass(/dark-map/)
  await expect.poll(matchesLegend).toBe(true)
  await page.getByRole('button', { name: 'Switch to light theme' }).click()
  await page.getByRole('button', { name: 'Stop buffers' }).click()
  await expect(coverageMap).toHaveAttribute('data-coverage-mode', 'buffers')
  await expect(page.getByRole('group', { name: 'Heatmap legend' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Heatmap' }).click()
  await expect(coverageMap).toHaveAttribute('data-coverage-mode', 'heatmap')
  await page.getByLabel('Distance').selectOption('800')
  await expect(page.getByLabel('Distance')).toHaveValue('800')
  await expect(page.getByText('Stops within radius 800 m')).toBeVisible()
  await page.getByLabel('Mode').selectOption('tram')
  await expect(page.getByText('Served stops: 0')).toBeVisible()
  await page.getByRole('link', { name: 'Analytics' }).click()
  await expect(page.getByText('1 / 672 · 0.1%')).toBeVisible()
  await page.getByLabel('Mode').selectOption('tram')
  await expect(page.getByText(/No valid observations/)).toBeVisible()
  await page.getByLabel('Window').selectOption('30')
  await expect(page.getByText('0 / 2880 · 0%')).toBeVisible()
})

