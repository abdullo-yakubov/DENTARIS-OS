/** Spoken form of ticket codes and room labels. Speech engines read "A-07" badly, so numbers are written out. */
import type { LanguageCode } from '@/i18n'

interface Words {
  units: readonly string[]
  tens: readonly string[]
  hundreds: readonly string[]
  join: (head: string, tail: string) => string
  letters: readonly string[]
  ticket: string
  room: string
}

const words: Record<LanguageCode, Words> = {
  ru: {
    units: ['ноль', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять', 'одиннадцать', 'двенадцать',
      'тринадцать', 'четырнадцать', 'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать'],
    tens: ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто'],
    hundreds: ['', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот', 'девятьсот'],
    join: (head, tail) => `${head} ${tail}`,
    letters: ['А', 'Бэ', 'Цэ', 'Дэ', 'Е', 'Эф', 'Гэ', 'Аш', 'И', 'Йот', 'Ка', 'Эль', 'Эм', 'Эн', 'О', 'Пэ', 'Ку', 'Эр', 'Эс', 'Тэ', 'У', 'Вэ', 'Дубль вэ', 'Икс', 'Игрек', 'Зэт'],
    ticket: 'Талон', room: 'кабинет',
  },
  tg: {
    units: ['сифр', 'як', 'ду', 'се', 'чор', 'панҷ', 'шаш', 'ҳафт', 'ҳашт', 'нӯҳ', 'даҳ', 'ёздаҳ', 'дувоздаҳ', 'сездаҳ', 'чордаҳ',
      'понздаҳ', 'шонздаҳ', 'ҳабдаҳ', 'ҳаждаҳ', 'нуздаҳ'],
    tens: ['', '', 'бист', 'сӣ', 'чил', 'панҷоҳ', 'шаст', 'ҳафтод', 'ҳаштод', 'навад'],
    hundreds: ['', 'сад', 'дусад', 'сесад', 'чорсад', 'панҷсад', 'шашсад', 'ҳафтсад', 'ҳаштсад', 'нӯҳсад'],
    join: (head, tail) => `${head.endsWith('ӣ') ? `${head.slice(0, -1)}ию` : `${head}у`} ${tail}`,
    letters: ['А', 'Бе', 'Се', 'Де', 'Е', 'Эф', 'Ге', 'Аш', 'И', 'Йот', 'Ка', 'Эл', 'Эм', 'Эн', 'О', 'Пе', 'Ку', 'Эр', 'Эс', 'Те', 'У', 'Ве', 'Дубл ве', 'Икс', 'Игрек', 'Зет'],
    ticket: 'Талони', room: 'утоқи',
  },
  en: {
    units: ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
      'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'],
    tens: ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'],
    hundreds: ['', 'one hundred', 'two hundred', 'three hundred', 'four hundred', 'five hundred', 'six hundred', 'seven hundred', 'eight hundred', 'nine hundred'],
    join: (head, tail) => `${head} ${tail}`,
    letters: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'],
    ticket: 'Ticket', room: 'room',
  },
}

/** Whole numbers from 0 to 999; anything else is returned as digits. */
export function numberWords(n: number, language: LanguageCode): string {
  if (!Number.isInteger(n) || n < 0 || n > 999) return String(n)
  const w = words[language]
  if (n < 20) return w.units[n]!
  if (n < 100) return n % 10 === 0 ? w.tens[n / 10]! : w.join(w.tens[Math.floor(n / 10)]!, w.units[n % 10]!)
  const hundred = w.hundreds[Math.floor(n / 100)]!
  return n % 100 === 0 ? hundred : w.join(hundred, numberWords(n % 100, language))
}

const spellNumbers = (text: string, language: LanguageCode) => text.replace(/\d+/g, (d) => numberWords(Number(d), language))

export function spokenCode(code: string, language: LanguageCode): string {
  const match = /^([A-Z])-?(\d+)$/.exec(code)
  if (!match) return spellNumbers(code, language)
  return `${words[language].letters[match[1]!.charCodeAt(0) - 65]!} ${numberWords(Number(match[2]), language)}`
}

/** "Талон А семь, кабинет два". Takes only the ticket code and the room label: never a person's name. */
export function callPhrase(code: string, place: string | null, language: LanguageCode): string {
  const w = words[language]
  const head = `${w.ticket} ${spokenCode(code, language)}`
  if (!place?.trim()) return head
  const label = /^\s*\d+\s*$/.test(place) ? `${w.room} ${place.trim()}` : place.trim()
  return `${head}, ${spellNumbers(label, language)}`
}
