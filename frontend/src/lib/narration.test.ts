import { describe, expect, it } from 'vitest'
import { pickVoice } from './narration'

const voices = [{ lang: 'en-US' }, { lang: 'ru-RU' }]

describe('pickVoice', () => {
  it('takes a voice of the same language only', () => {
    expect(pickVoice('ru', voices)).toEqual({ lang: 'ru-RU' })
    expect(pickVoice('en', voices)).toEqual({ lang: 'en-US' })
    expect(pickVoice('tg', voices)).toBeNull()
  })
})
