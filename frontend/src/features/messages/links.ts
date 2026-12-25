import type { Channel } from './types'

/** Opens the person's own phone or messenger with the text filled in. Following it hands the text to another application. */
export function externalLink(channel: Channel, address: string, body: string): string {
  const phone = address.replace(/[^\d+]/g, '')
  const digits = phone.replace(/\+/g, '')
  const text = encodeURIComponent(body)
  switch (channel) {
    case 'WhatsApp': return `https://wa.me/${digits}?text=${text}`
    // Telegram links by phone cannot carry a text: the person pastes the copied one
    case 'Telegram': return `https://t.me/+${digits}`
    case 'Sms': return `sms:${phone}?body=${text}`
    case 'Phone': return `tel:${phone}`
    case 'Email': return `mailto:${encodeURIComponent(address).replace('%40', '@')}?body=${text}`
  }
}
