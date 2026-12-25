const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const escapeText = (s: string) => s.replace(/\\/g, '\\\\').replace(/[;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n')

/** Builds the calendar file in the browser: nothing about the visit is sent anywhere. */
export function downloadIcs({ uid, start, durationMinutes, title, description }: {
  uid: string; start: string; durationMinutes: number; title: string; description: string
}) {
  const from = new Date(start)
  const to = new Date(from.getTime() + durationMinutes * 60_000)
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dentalis//Booking//EN', 'BEGIN:VEVENT',
    `UID:${uid}@dentalis-booking`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(from)}`, `DTEND:${stamp(to)}`,
    `SUMMARY:${escapeText(title)}`, `DESCRIPTION:${escapeText(description)}`, 'STATUS:TENTATIVE',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n')
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `visit-${uid}.ics`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
