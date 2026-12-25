import { describe, expect, it } from 'vitest'
import { en } from '@/i18n/en'
import { ru } from '@/i18n/ru'
import { tg } from '@/i18n/tg'
import { P } from '@/lib/auth'
import { NAV } from './nav'

describe('navigation', () => {
  it('has a label in every language and no duplicate routes', () => {
    for (const dictionary of [ru, tg, en]) {
      const labels: Record<string, string> = dictionary.nav
      expect(NAV.filter((n) => !labels[n.key]).map((n) => n.key)).toEqual([])
    }
    expect(new Set(NAV.map((n) => n.to)).size).toBe(NAV.length)
  })

  it.each([
    ['/booking', P.appointmentsRead, 'day'],
    ['/payroll', P.payrollRead, 'resources'],
    ['/documents', P.patientsRead, 'control'],
  ])('lists %s with its permission and group', (to, perm, group) => {
    expect(NAV.find((n) => n.to === to)).toMatchObject({ perm, group })
  })
})
