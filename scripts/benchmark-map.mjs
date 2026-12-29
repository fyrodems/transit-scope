/* global requestAnimationFrame */
import { chromium } from '@playwright/test'
import { readdir, stat } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { readFile } from 'node:fs/promises'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const base = process.env.BENCHMARK_URL || 'http://127.0.0.1:8787'
const stops = Array.from({ length: 7271 }, (_, i) => ({ id: 's'+i, name: 'Stop '+i, position: [20.85 + (i % 100)*.003, 52.13 + Math.floor(i/100)*.003], modes: ['bus'] }))
const stamp = new Date().toISOString()
const assets = await readdir('dist/assets')
const js = await Promise.all(assets.filter(x => x.endsWith('.js')).map(async x => ({ file: x, bytes: (await stat('dist/assets/'+x)).size, gzip: gzipSync(await readFile('dist/assets/'+x)).length })))
const runs = []
try {
  for (let i=0; i<5; i++) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    await page.route('https://tile.openstreetmap.org/**', r => r.abort())
    await page.route('**/api/transport/network', r => r.fulfill({ json: { status: 'available', data: { source: 'https://example.test', attribution: ['Benchmark fixture'], retrievedAt: stamp, validFrom: null, validUntil: null, stops, routes: [] } } }))
    await page.goto(base+'/#about')
    await page.getByRole('heading', { name: /About/ }).first().waitFor()
    const aboutJs = await page.evaluate(() => performance.getEntriesByType('resource').filter(r => new URL(r.name).pathname.endsWith('.js')).map(r => new URL(r.name).pathname.split('/').pop()))
    const start = Date.now()
    await page.getByRole('link', { name: 'Coverage' }).click()
    await page.getByRole('region', { name: 'Stop coverage map' }).locator('canvas').first().waitFor()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const openMs = Date.now()-start
    const radiusMs = []
    for (const radius of ['800','400','800']) {
      const t = Date.now()
      await page.getByLabel('Distance').selectOption(radius)
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      radiusMs.push(Date.now()-t)
    }
    runs.push({ aboutJsBytes: js.filter(a => aboutJs.includes(a.file)).reduce((n,a)=>n+a.bytes,0), openMs, radiusMs })
    await page.close()
  }
  console.log(JSON.stringify({ stops: stops.length, js, runs },null,2))
} finally { await browser.close() }
