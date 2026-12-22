import { createHmac } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { shot } from './helpers'

const OWNER = 'owner@e2e.invalid'
const EMAIL = `mfa-${Date.now()}@e2e.invalid`
const PASSWORD = 'E2e-Test-Pass-2026'

/** RFC 6238 TOTP (SHA-1, 30 s, 6 digits). */
function totp(base32: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const bits = [...base32.replace(/[\s=]/g, '').toUpperCase()].map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('')
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)))
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
  const h = createHmac('sha1', key).update(msg).digest()
  const o = h[h.length - 1]! & 0xf
  const bin = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!
  return String(bin % 1_000_000).padStart(6, '0')
}

async function passwordLogin(page: Page, email = EMAIL, password = PASSWORD) {
  await page.goto('/login')
  await page.getByLabel('Электронная почта').fill(email)
  await page.getByLabel('Пароль').fill(password)
  await page.getByRole('button', { name: 'Войти' }).click()
}

/** MFA changes the account's sign-in, so the test uses its own throw-away staff user and never touches the shared E2E owner. */
async function createOwnUser(page: Page) {
  await passwordLogin(page, OWNER)
  await expect(page.getByRole('navigation', { name: 'Меню' })).toBeVisible()
  const { token } = (await (await page.request.get('/api/auth/csrf')).json()) as { token: string }
  const r = await page.request.post('/api/users', { headers: { 'X-CSRF-TOKEN': token }, data: { fullName: 'MFA Tester', email: EMAIL, password: PASSWORD, role: 'Receptionist' } })
  expect(r.status()).toBe(201)
  await page.request.post('/api/auth/logout', { headers: { 'X-CSRF-TOKEN': token } })
}

test('MFA: enrol, sign in with second factor, recovery code, disable', async ({ page }) => {
  await createOwnUser(page)
  await passwordLogin(page)
  await expect(page.getByRole('navigation', { name: 'Меню' })).toBeVisible()
  await page.goto('/security')
  await page.getByRole('button', { name: 'Включить' }).click()
  const key = await page.getByLabel('Ключ для ручного ввода').inputValue()
  await page.getByLabel('Код из приложения-аутентификатора').fill(totp(key))
  await page.getByRole('button', { name: 'Подтвердить и включить' }).click()
  const region = page.getByRole('region', { name: 'Резервные коды' })
  await expect(region).toBeVisible()
  const codes = (await region.getByRole('listitem').allTextContents()).map((c) => c.trim())
  expect(codes).toHaveLength(10)
  await page.screenshot({ path: shot('14-mfa-recovery') })
  await region.getByRole('button', { name: 'Я сохранил коды' }).click()

  // sign out, then password alone must not give a session
  await page.getByRole('button', { name: /MFA Tester/ }).click()
  await page.getByRole('menuitem', { name: 'Выйти' }).click()
  await passwordLogin(page)
  await expect(page.getByRole('heading', { name: 'Второй фактор' })).toBeVisible()
  await page.screenshot({ path: shot('15-mfa-challenge') })
  await page.getByLabel('Код из приложения-аутентификатора').fill('000000')
  await page.getByRole('button', { name: 'Подтвердить' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByLabel('Код из приложения-аутентификатора').fill(totp(key))
  await page.getByRole('button', { name: 'Подтвердить' }).click()
  await expect(page.getByRole('navigation', { name: 'Меню' })).toBeVisible()

  // cleanup: disable MFA (own user; shared owner untouched)
  await page.goto('/security')
  await page.getByRole('button', { name: 'Отключить' }).click()
  await page.getByLabel('Текущий пароль').fill(PASSWORD)
  await page.getByLabel('Код из приложения-аутентификатора').fill(codes[0]!) // a recovery code is accepted here
  await page.getByRole('button', { name: 'Отключить' }).last().click()
  await expect(page.getByText('Выключена')).toBeVisible()
})
