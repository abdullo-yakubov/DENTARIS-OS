import { beforeEach, describe, expect, it } from 'vitest'
import i18n, { applyProfileLanguage, pickLanguage } from './index'

describe('profile language', () => {
  beforeEach(async () => {
    sessionStorage.clear()
    await i18n.changeLanguage('ru')
  })

  it('applies the saved language', async () => {
    await applyProfileLanguage('tg')
    expect(i18n.language).toBe('tg')
  })

  it('ignores an empty or unknown value', async () => {
    await applyProfileLanguage(null)
    await applyProfileLanguage('de')
    expect(i18n.language).toBe('ru')
  })

  it('never overrides a language picked by hand in this session', async () => {
    await pickLanguage('en')
    await applyProfileLanguage('tg')
    expect(i18n.language).toBe('en')
  })
})
