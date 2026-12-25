/** Full years between two `YYYY-MM-DD` dates; null when the birth date is missing, malformed or in the future. */
export function ageOn(birthDate: string | null | undefined, today: string): number | null {
  const b = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate ?? '')
  const t = /^(\d{4})-(\d{2})-(\d{2})/.exec(today)
  if (!b || !t) return null
  const beforeBirthday = `${t[2]}${t[3]}` < `${b[2]}${b[3]}`
  const age = Number(t[1]) - Number(b[1]) - (beforeBirthday ? 1 : 0)
  return age >= 0 ? age : null
}

/** Localised file size. Intl has no reliable Tajik data, so tg uses the Russian unit names. */
export function formatSize(bytes: number, lang: string): string {
  const mb = bytes >= 1_048_576
  const value = mb ? bytes / 1_048_576 : Math.max(1, Math.round(bytes / 1024))
  return new Intl.NumberFormat(lang.startsWith('tg') ? 'ru' : lang, {
    style: 'unit', unit: mb ? 'megabyte' : 'kilobyte', unitDisplay: 'short', maximumFractionDigits: mb ? 1 : 0,
  }).format(value)
}
