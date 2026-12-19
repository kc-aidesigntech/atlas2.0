const hex64 = /^[a-f0-9]{64}$/
const slotId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const zonedInstant = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/
const title = { respite: 'Respite shift', warmline: 'Warm-line shift' }
export const calendarFilename = 'atlas-shifts.ics'
export const calendarPath = `/personal-calendar/${calendarFilename}`

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function newCalendarToken(): string {
  return hex(crypto.getRandomValues(new Uint8Array(32)))
}

export async function digestCalendarToken(token: string): Promise<string> {
  if (!hex64.test(token)) throw new Error('Invalid calendar credential')
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))))
}

export function privateCalendarUrl(projectUrl: string, token: string): string {
  const project = new URL(projectUrl)
  if (project.protocol !== 'https:' || project.username || project.password) {
    throw new Error('A secure calendar endpoint is required')
  }
  if (!hex64.test(token)) throw new Error('Invalid calendar credential')
  const url = new URL(`${project.pathname.replace(/\/$/, '')}/functions/v1${calendarPath}`, project.origin)
  url.searchParams.set('key', token)
  return url.href
}

export function calendarInstant(value: unknown): string {
  if (typeof value !== 'string' || !zonedInstant.test(value)) throw new Error('Invalid calendar timestamp')
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) throw new Error('Invalid calendar timestamp')
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

export function renderCalendar(events: unknown): string {
  if (!Array.isArray(events)) throw new Error('Invalid calendar data')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Atlas//Work Calendar//EN', 'CALSCALE:GREGORIAN']
  for (const event of events) {
    if (!event || typeof event.id !== 'string' || !slotId.test(event.id) || !(event.kind === 'respite' || event.kind === 'warmline') ||
        !Number.isInteger(event.sequence) || event.sequence < 0 || event.sequence > 2147483647) {
      throw new Error('Invalid calendar event')
    }
    const revised = calendarInstant(event.revised_at)
    lines.push('BEGIN:VEVENT', `UID:${event.id}@shifts.atlas`, `DTSTAMP:${revised}`, `LAST-MODIFIED:${revised}`,
      `SEQUENCE:${event.sequence}`, `DTSTART:${calendarInstant(event.starts_at)}`, `DTEND:${calendarInstant(event.ends_at)}`,
      `SUMMARY:${title[event.kind as keyof typeof title]}`, 'CLASS:PRIVATE', 'END:VEVENT')
  }
  // Every emitted line contains only fixed text, a validated identifier, a date or an integer.
  return [...lines, 'END:VCALENDAR', ''].join('\r\n')
}
