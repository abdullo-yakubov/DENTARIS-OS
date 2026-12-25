import { describe, expect, it } from 'vitest'
import {
  appendDictation, availability, createLocalRecognition, dictationCode, dictationError, finalText, onDeviceEngine,
  type RecognitionClass, type RecognitionResults,
} from './dictation'

/** A fake engine; `keepsLocal` false models one that ignores the on-device request. */
function engine(answer: string, keepsLocal = true): RecognitionClass {
  class Fake {
    static available = () => Promise.resolve(answer)
    lang = ''
    continuous = false
    interimResults = true
    #local = false
    get processLocally() { return this.#local }
    set processLocally(value: boolean) { this.#local = keepsLocal && value }
  }
  return Fake as unknown as RecognitionClass
}

describe('on-device dictation', () => {
  it('refuses an engine that cannot promise local processing', () => {
    class CloudOnly {}
    class NoProperty { static available = () => Promise.resolve('available') }
    expect(onDeviceEngine({})).toBeNull()
    expect(onDeviceEngine({ webkitSpeechRecognition: CloudOnly })).toBeNull()
    expect(onDeviceEngine({ SpeechRecognition: NoProperty })).toBeNull()
    const good = engine('available')
    expect(onDeviceEngine({ SpeechRecognition: good })).toBe(good)
  })

  it('reports availability and treats unknown answers and failures as unavailable', async () => {
    expect(await availability(null, 'ru-RU')).toBe('unsupported')
    expect(await availability(engine('downloadable'), 'ru-RU')).toBe('downloadable')
    expect(await availability(engine('something'), 'ru-RU')).toBe('unavailable')
    const broken = { available: () => Promise.reject(new Error('no')) } as unknown as RecognitionClass
    expect(await availability(broken, 'ru-RU')).toBe('unavailable')
  })

  it('creates a recogniser only when it stays local', () => {
    expect(createLocalRecognition(engine('available'), 'tg-TJ')).toMatchObject({ lang: 'tg-TJ', continuous: true, interimResults: false })
    expect(createLocalRecognition(engine('available', false), 'tg-TJ')).toBeNull()
  })

  it('collects finished phrases from the result index on', () => {
    const phrase = (transcript: string, isFinal: boolean) => ({ isFinal, 0: { transcript } })
    const results = [phrase('old', true), phrase(' tooth sixteen ', true), phrase('partial', false)] as unknown as RecognitionResults
    expect(finalText({ resultIndex: 1, results })).toBe('tooth sixteen')
  })

  it('appends text and classifies errors', () => {
    expect(appendDictation('', 'a')).toBe('a')
    expect(appendDictation('a', 'b')).toBe('a b')
    expect(appendDictation('a\n', 'b')).toBe('a\nb')
    expect(appendDictation('a', '')).toBe('a')
    expect(dictationError('aborted')).toBeNull()
    expect(dictationError('not-allowed')).toBe('microphone')
    expect(dictationError('network')).toBe('failed')
    expect(dictationCode('en-GB')).toBe('en')
    expect(dictationCode('de')).toBe('ru')
  })
})
