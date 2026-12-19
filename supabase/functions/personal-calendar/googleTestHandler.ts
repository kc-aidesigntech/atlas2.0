import { calendarInstant } from '../_shared/calendarFeed.ts'
import { googleCalendarTestSummary, isGoogleCalendarTestId } from '../_shared/googleCalendarTest.ts'

export async function readGoogleTestCalendar(generation: string, read: (id: string) => Promise<unknown>): Promise<string | null> {
  const sample = await read(generation)
  if (sample === null) return null
  if (typeof sample !== 'object' || Array.isArray(sample)) throw new Error('Invalid calendar test data')
  const { id, sequence, starts_at, ends_at, revised_at } = sample as Record<string, unknown>
  if (!isGoogleCalendarTestId(id) || typeof sequence !== 'number' || !Number.isInteger(sequence) ||
      sequence < 1 || sequence > 2147483647) throw new Error('Invalid calendar test event')
  const stamp = calendarInstant(revised_at)
  const start = calendarInstant(starts_at)
  const end = calendarInstant(ends_at)
  if (end <= start) throw new Error('Invalid calendar test period')
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Atlas//Subscription Test//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:${id}@google-test.atlas`, `DTSTAMP:${stamp}`, `LAST-MODIFIED:${stamp}`,
    `SEQUENCE:${sequence}`, `DTSTART:${start}`, `DTEND:${end}`, `SUMMARY:${googleCalendarTestSummary}`,
    'END:VEVENT', 'END:VCALENDAR', ''
  ].join('\r\n')
}
