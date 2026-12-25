import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { loginAndCreatePatient, openTab, shot } from './helpers'

test('files: upload, list, download same bytes, reject disguised file, archive', async ({ page }, testInfo) => {
  await loginAndCreatePatient(page)
  await openTab(page, 'Записи и файлы')
  const marker = `E2E-${Date.now()}`
  const pdf = Buffer.from(`%PDF-1.4\n% ${marker}\n%%EOF`)
  await expect(page.getByRole('heading', { name: 'Файлы и снимки' })).toBeVisible()

  await page.getByLabel('Выбрать файл').setInputFiles({ name: 'снимок.pdf', mimeType: 'application/pdf', buffer: pdf })
  await expect(page.getByText('снимок.pdf')).toBeVisible()
  await page.screenshot({ path: shot('16-files') })

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Скачать: снимок\.pdf/ }).click(),
  ])
  const saved = testInfo.outputPath('dl.pdf')
  await download.saveAs(saved)
  expect(readFileSync(saved).equals(pdf)).toBe(true)

  // a program disguised as a PDF is refused by the server (type is detected from bytes)
  await page.getByLabel('Выбрать файл').setInputFiles({ name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('MZ not a pdf at all') })
  await expect(page.getByText('fake.pdf')).toHaveCount(0)

  await page.getByRole('listitem').filter({ hasText: 'снимок.pdf' }).getByRole('button', { name: 'В архив' }).click()
  await page.getByLabel('Причина архивации').fill('Загружен не тому пациенту')
  await page.getByRole('dialog').getByRole('button', { name: 'В архив' }).click()
  await expect(page.getByText('Файлов пока нет')).toBeVisible()
})
