import { test, expect } from '@playwright/test'
test('Kraków default, switching cities clears selected vehicle and keeps data isolated', async ({page}) => {
  const stamp = new Date().toISOString()
  await page.route('https://tile.openstreetmap.org/**', r => r.abort())
  await page.route('**/api/transport/live?city=*', async r => {
    const city = new URL(r.request().url()).searchParams.get('city')!
    const name = city === 'krakow' ? 'KRK-1' : 'SZC-1'
    await r.fulfill({json:{source:'https://example.test', attribution:city, bus:{status:'available',retrievedAt:stamp,vehicles:[{id:name,number:name,line:'1',brigade:'—',mode:'bus',position:[19.94,50.06],observedAt:stamp,delaySeconds:240}]},tram:{status:'empty',retrievedAt:stamp,vehicles:[]}}})
  })
  await page.route('**/api/transport/network?city=*', r => r.fulfill({json:{status:'not_configured',data:null}}))
  await page.goto('/')
  const city = page.getByLabel('City', {exact:true})
  await expect(city).toHaveValue('krakow')
  await expect(page.getByRole('region',{name:'Interactive map of Kraków'})).toBeVisible()
  await page.getByLabel('Vehicle',{exact:true}).selectOption('KRK-1')
  await expect(page.getByText('4.0 min',{exact:true})).toBeVisible()
  await city.selectOption('szczecin')
  await expect(page.getByRole('region',{name:'Interactive map of Szczecin'})).toBeVisible()
  await expect(page.getByRole('option',{name:/KRK-1/})).toHaveCount(0)
  await expect(page.getByRole('option',{name:/SZC-1/})).toHaveCount(1)
  await page.setViewportSize({width:320,height:800})
  await expect(city).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})
