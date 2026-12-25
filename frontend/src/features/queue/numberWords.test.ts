import { describe, expect, it } from 'vitest'
import { pickCallVoice } from '@/lib/narration'
import { callPhrase, numberWords, spokenCode } from './numberWords'

describe('numberWords', () => {
  it('writes numbers in each language', () => {
    expect(numberWords(0, 'ru')).toBe('ноль')
    expect(numberWords(21, 'ru')).toBe('двадцать один')
    expect(numberWords(115, 'ru')).toBe('сто пятнадцать')
    expect(numberWords(21, 'tg')).toBe('бисту як')
    expect(numberWords(35, 'tg')).toBe('сию панҷ')
    expect(numberWords(40, 'en')).toBe('forty')
    expect(numberWords(1000, 'en')).toBe('1000')
  })
  it('spells ticket codes and rooms', () => {
    expect(spokenCode('A-07', 'ru')).toBe('А семь')
    expect(spokenCode('B-01', 'en')).toBe('B one')
    expect(callPhrase('A-07', '2', 'ru')).toBe('Талон А семь, кабинет два')
    expect(callPhrase('A-07', 'Кабинет 2', 'ru')).toBe('Талон А семь, Кабинет два')
    expect(callPhrase('A-07', null, 'en')).toBe('Ticket A seven')
  })
})

describe('pickCallVoice', () => {
  const voices = [{ lang: 'ru-RU' }, { lang: 'en-US' }]
  it('lets a Russian voice read the Tajik call in Russian', () => {
    expect(pickCallVoice('tg', voices)).toEqual({ voice: { lang: 'ru-RU' }, language: 'ru' })
    expect(pickCallVoice('tg', [{ lang: 'en-US' }])).toBeNull()
    expect(pickCallVoice('ru', [{ lang: 'en-US' }])).toBeNull()
  })
})
