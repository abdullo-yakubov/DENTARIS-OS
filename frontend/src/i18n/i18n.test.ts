import { describe, expect, it } from 'vitest'
import { en } from './en'
import type { Messages } from './index'
import { ru } from './ru'
import { tg } from './tg'

const PLURAL = /_(zero|one|two|few|many|other)$/

/** Flattens a dictionary; plural forms of one text are grouped under the key without the suffix. */
function flatten(node: object, prefix = '', out = new Map<string, string[]>()): Map<string, string[]> {
  for (const [key, value] of Object.entries(node)) {
    const path = prefix + key
    if (typeof value === 'string') {
      const base = path.replace(PLURAL, '')
      out.set(base, [...(out.get(base) ?? []), value])
    } else {
      flatten(value as object, `${path}.`, out)
    }
  }
  return out
}

const placeholders = (texts: string[]) =>
  [...new Set(texts.flatMap((text) => text.match(/\{\{[^}]+\}\}/g) ?? []).map((p) => p.replace(/\s/g, '')))].sort()

function check(messages: Messages<object>) {
  const reference = flatten(messages.ru)

  it('has no empty strings', () => {
    for (const [lang, dictionary] of Object.entries(messages)) {
      const empty = [...flatten(dictionary)].filter(([, texts]) => texts.some((t) => !t.trim())).map(([key]) => key)
      expect(empty, lang).toEqual([])
    }
  })

  it.each(['en', 'tg'] as const)('%s has the same keys and placeholders as ru', (lang) => {
    const other = flatten(messages[lang])
    expect([...other.keys()].sort()).toEqual([...reference.keys()].sort())
    for (const [key, texts] of reference) {
      expect(placeholders(other.get(key) ?? []), key).toEqual(placeholders(texts))
    }
  })
}

describe('base dictionaries', () => check({ ru, en, tg }))

const modules = import.meta.glob<{ messages: Messages<object> }>('./modules/*.ts', { eager: true })

for (const [file, module] of Object.entries(modules)) {
  describe(file, () => check(module.messages))
}

describe('plural forms', () => {
  const required = { ru: ['one', 'few', 'many'], en: ['one', 'other'] } as const
  const dictionaries: [string, Messages<object>][] = [['base', { ru, en, tg }], ...Object.entries(modules).map(([file, m]) => [file, m.messages] as [string, Messages<object>])]

  /** Full keys, suffixes included. */
  const keys = (node: object, prefix = ''): string[] =>
    Object.entries(node).flatMap(([key, value]) => (typeof value === 'string' ? [prefix + key] : keys(value as object, `${prefix}${key}.`)))

  it.each(dictionaries)('%s: every counted text has all the forms its language needs', (_, messages) => {
    for (const [lang, forms] of Object.entries(required)) {
      const all = new Set(keys(messages[lang as keyof typeof required]))
      // "_one" marks a text that changes with the number; "_other" alone may be an ordinary key.
      const counted = [...all].filter((k) => k.endsWith('_one')).map((k) => k.slice(0, -'_one'.length))
      const missing = counted.flatMap((base) => forms.map((form) => `${base}_${form}`)).filter((k) => !all.has(k))
      expect(missing, lang).toEqual([])
    }
  })
})
