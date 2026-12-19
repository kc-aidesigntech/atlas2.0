import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'
import {
  calendarFilename, digestCalendarToken, newCalendarToken, privateCalendarUrl, renderCalendar
} from '../../../../../supabase/functions/_shared/calendarFeed'

async function calendarRpc(name: string, args = {}): Promise<unknown> {
  if (!hasSupabaseConfig || !supabase) throw new Error('Calendar service not configured')
  const { data, error } = await supabase.schema('atlas').rpc(name, args)
  if (error) {
    if (error.code === '42501') throw new Error('Current staff schedule access is required.')
    if (error.code === '40001') throw new Error('Your calendar link changed in another window.')
    throw new Error('Could not reach your calendar. Please try again.')
  }
  return data
}

function generation(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value)) {
    throw new Error('Could not read the calendar link status.')
  }
  return value
}

export async function getCalendarLink(): Promise<string | null> {
  const result = await calendarRpc('fn_my_calendar_link')
  return result === null ? null : generation(result)
}

export async function issueCalendarLink(previous: string | null): Promise<{ id: string; url: string }> {
  const token = newCalendarToken()
  const url = privateCalendarUrl(import.meta.env.VITE_SUPABASE_URL, token)
  const id = generation(await calendarRpc('fn_set_my_calendar_link', {
    new_digest: await digestCalendarToken(token), expected_link: previous
  }))
  return { id, url }
}

export async function revokeCalendarLink(previous: string): Promise<void> {
  await calendarRpc('fn_revoke_my_calendar_link', { expected_link: previous })
}

export async function getCalendarSnapshot(): Promise<string> {
  return renderCalendar(await calendarRpc('fn_my_calendar_snapshot'))
}

export function downloadCalendarSnapshot(contents: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type: 'text/calendar;charset=utf-8' }))
  const download = document.createElement('a')
  download.href = url
  download.download = calendarFilename
  document.body.append(download)
  try {
    download.click()
  } finally {
    download.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
