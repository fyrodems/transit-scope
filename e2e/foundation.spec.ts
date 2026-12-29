import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test('shell and endpoint work; locale and theme persist', async ({ page, request }) => {
  expect((await request.get('/api/health')).ok()).toBeTruthy()
  await page.route('https://tile.openstreetmap.org/**', r => r.abort())
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Live transport map' })).toBeVisible()
  await expect(page.getByText('Available', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Coverage' }).click()
  await expect(page.getByText('Straight-line distances are not a measure of walking accessibility.')).toBeVisible()
  await page.getByRole('button', { name: 'PL — Change language to Polish' }).click()
  await page.getByRole('button', { name: 'Włącz ciemny motyw' }).click()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Pokrycie przestrzenne' })).toBeVisible()
  await expect(page.locator('html')).toHaveClass('dark')
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
test('mobile layout has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.route('https://tile.openstreetmap.org/**', r => r.abort())
  await page.goto('/')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await expect(page.getByRole('heading', { name: 'Live transport map' })).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
