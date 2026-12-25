import { expect, type Page } from '@playwright/test'

export const shot = (n: string) => `e2e-results/screens/${n}.png`

/** Logs in as the dev E2E owner and creates a fresh uniquely named patient, so every test is self-contained and repeatable. */
export async function loginAndCreatePatient(page: Page): Promise<string> {
  const last = `E2E${Date.now()}`
  await page.goto('/login')
  await page.getByLabel('Электронная почта').fill('owner@e2e.invalid')
  await page.getByLabel('Пароль').fill('E2e-Test-Pass-2026')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByRole('navigation', { name: 'Меню' })).toBeVisible()
  await page.goto('/patients?new=1')
  await page.getByLabel('Фамилия').fill(last)
  await page.getByLabel('Имя', { exact: true }).fill('Тест')
  const saved = page.waitForResponse((r) => r.url().includes('/api/patients') && r.request().method() === 'POST')
  await page.getByRole('button', { name: 'Сохранить' }).click()
  expect((await saved).status()).toBe(201)
  await page.goto('/patients')
  await page.getByPlaceholder('ФИО, телефон или номер карты').fill(last)
  await page.getByText(last).first().click()
  await openTab(page, 'Зубы и лечение')
  await expect(page.getByRole('heading', { name: 'Зубная карта' })).toBeVisible()
  return last
}

/** Opens a section of the patient card by its visible tab name. */
export async function openTab(page: Page, name: 'Зубы и лечение' | 'Записи и файлы' | 'Документы' | 'Счета'): Promise<void> {
  const tab = page.getByRole('tab', { name, exact: true })
  await tab.click()
  await expect(tab).toHaveAttribute('aria-selected', 'true')
}
