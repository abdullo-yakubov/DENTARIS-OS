import { describe, expect, it } from 'vitest'
import { externalLink } from './links'

describe('externalLink', () => {
  it('keeps the address clean and the text encoded', () => {
    expect(externalLink('WhatsApp', '+992 90 000-00-00', 'a & b')).toBe('https://wa.me/992900000000?text=a%20%26%20b')
    expect(externalLink('Phone', '+992 (90) 000', 'x')).toBe('tel:+99290000')
    expect(externalLink('Email', 'a@example.test', 'x y')).toBe('mailto:a@example.test?body=x%20y')
  })
})
