import { expect, test } from '@playwright/test'
import { openTab } from './helpers'

const shot = (name: string) => `e2e-results/screens/${name}.png`
const PASSWORD = 'E2e-Test-Pass-2026'

test('first run → patient → clinical + finance panels render', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/setup|\/login/)
  if (page.url().includes('/setup')) {
    await page.getByLabel('Название организации').fill('E2E Test Org')
    await page.getByLabel('Название клиники').fill('E2E Clinic')
    await page.getByRole('button', { name: 'Далее' }).click()
    await page.getByLabel('Полное имя владельца').fill('E2E Owner')
    await page.getByLabel('Электронная почта').fill('owner@e2e.invalid')
    await page.getByLabel('Пароль').fill(PASSWORD)
    await page.getByRole('button', { name: 'Создать и войти' }).click()
  } else {
    await page.getByLabel('Электронная почта').fill('owner@e2e.invalid')
    await page.getByLabel('Пароль').fill(PASSWORD)
    await page.getByRole('button', { name: 'Войти' }).click()
  }
  await expect(page.getByRole('navigation', { name: 'Меню' })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: shot('01-dashboard'), fullPage: true })

  await page.goto('/patients?new=1')
  await page.getByLabel('Фамилия').fill('Тестов')
  await page.getByLabel('Имя', { exact: true }).fill('Тест')
  await page.screenshot({ path: shot('02-patient-form') })
  await page.getByRole('button', { name: 'Сохранить' }).click()
  await page.getByRole('link', { name: /Тестов/ }).first().click().catch(async () => { await page.getByRole('button', { name: 'Открыть' }).first().click() })
  await openTab(page, 'Зубы и лечение')
  await expect(page.getByRole('heading', { name: 'Зубная карта' })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: shot('03-patient-2d'), fullPage: true })

  await page.getByRole('button', { name: '3D', exact: true }).click()
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shot('04-patient-3d'), fullPage: true })
  await page.getByRole('button', { name: '2D', exact: true }).click()

  await openTab(page, 'Счета')
  await page.getByRole('button', { name: 'Новый счёт' }).click()
  await page.getByLabel('Наименование').fill('Консультация')
  await page.getByLabel('Цена').fill('150')
  await page.getByRole('button', { name: 'Создать' }).click()
  await expect(page.getByRole('button', { name: 'Выставить' })).toBeVisible()
  await page.getByRole('button', { name: 'Выставить' }).click()
  await page.getByRole('button', { name: 'Принять оплату' }).click()
  await page.getByLabel('Сумма').fill('50')
  await page.getByRole('button', { name: 'Принять оплату' }).last().click()
  await page.waitForTimeout(1000)
  await page.screenshot({ path: shot('05-invoice') })
})
