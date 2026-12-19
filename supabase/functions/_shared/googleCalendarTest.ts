const testPath = '/personal-calendar/google-test/'
export const googleCalendarTestSummary = 'Atlas Google Calendar test event'

export function isGoogleCalendarTestId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
}

export function googleCalendarTestUrl(projectUrl: string, generation: string): string {
  const project = new URL(projectUrl)
  if (project.protocol !== 'https:' || project.username || project.password || !isGoogleCalendarTestId(generation)) {
    throw new Error('Invalid calendar test address')
  }
  return new URL(`${project.pathname.replace(/\/$/, '')}/functions/v1${testPath}${generation}.ics`, project.origin).href
}

export function googleCalendarTestGeneration(pathname: string): string | null {
  const path = pathname.startsWith('/functions/v1/') ? pathname.slice('/functions/v1'.length) : pathname
  if (!path.startsWith(testPath) || !path.endsWith('.ics')) return null
  const generation = path.slice(testPath.length, -'.ics'.length)
  return isGoogleCalendarTestId(generation) ? generation.toLowerCase() : null
}
