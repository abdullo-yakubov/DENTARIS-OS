import { describe, expect, it } from 'vitest'
import { messages } from '@/i18n/modules/auditlog'
import { auditActionKey } from './auditLabel'

const sources = import.meta.glob<string>('../../../../src/Tabassum.{Application,Infrastructure}/**/*Service*.cs', { query: '?raw', import: 'default', eager: true })

const literals = (pattern: RegExp) => [...new Set(Object.values(sources).flatMap((text) =>
  [...text.matchAll(/\b(?:Record|RecordAndSaveAsync|Audit)\(([^;]*);/g)].flatMap(([, args = '']) => [...args.matchAll(pattern)].map((m) => m[1] ?? ''))))]

describe('audit labels', () => {
  it('drops the detail and unifies separators', () => {
    expect(auditActionKey('appointment.status:Arrived')).toBe('auditlog.actions.appointment_status')
    expect(auditActionKey('queue.board.token-issued')).toBe('auditlog.actions.queue_board_token_issued')
  })

  it('names every action the server writes as a literal', () => {
    const codes = literals(/"([a-z_]+(?:\.[a-z_-]+)+)"/g)
    expect(codes.length).toBeGreaterThan(80)
    const known = messages.ru.auditlog.actions
    expect(codes.filter((code) => !(auditActionKey(code).replace('auditlog.actions.', '') in known))).toEqual([])
  })

  it('names every object type the server writes', () => {
    const types = literals(/nameof\(([A-Z]\w+)\)/g)
    expect(types.length).toBeGreaterThan(25)
    expect(types.filter((type) => !(type in messages.ru.auditlog.entities))).toEqual([])
  })
})
