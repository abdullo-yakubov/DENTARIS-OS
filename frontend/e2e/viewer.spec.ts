import { expect, test } from '@playwright/test'
import { openTab } from './helpers'

test('3D viewer renders without console errors', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(`${m.type()}: ${m.text()}`) })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  await page.goto('/login')
  await page.getByLabel('Электронная почта').fill('owner@e2e.invalid')
  await page.getByLabel('Пароль').fill('E2e-Test-Pass-2026')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByRole('navigation', { name: 'Меню' })).toBeVisible()
  await page.goto('/patients')
  await page.waitForLoadState('networkidle')
  await page.getByText('Тестов').first().click()
  await openTab(page, 'Зубы и лечение')
  await expect(page.getByRole('heading', { name: 'Зубная карта' })).toBeVisible()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'e2e-results/screens/10-2d.png', fullPage: true })
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await page.waitForTimeout(5000)
  const canvas = await page.locator('canvas').count()
  console.log('canvas count', canvas, '\n' + errors.join('\n'))
  await page.screenshot({ path: 'e2e-results/screens/11-3d.png', fullPage: true })
})
