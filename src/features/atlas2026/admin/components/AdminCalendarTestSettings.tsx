import { useCallback, useEffect, useRef, useState } from 'react'
import { AtlasPanel, AtlasInsetCard, AtlasTextButton, AtlasTextLink } from '@/features/atlas2026/components/AtlasPrimitives'
import { calendarDestinations } from '@/features/atlas2026/shared/calendarDestinations'
import {
  CalendarTestConflict, googleCalendarTestSummary, publicGoogleTestAddress, requestGoogleCalendarTest,
  type GoogleCalendarTestStatus, type GoogleCalendarTestWrite
} from '@/features/atlas2026/singlepane/data-access/adminGoogleCalendarTestRepository'
import { Field } from './AdminControlPanelPrimitives'

const sampleTime = new Intl.DateTimeFormat(undefined, {
  year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
})

export default function AdminCalendarTestSettings() {
  const [status, setStatus] = useState<GoogleCalendarTestStatus | null>(null)
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')
  const controller = useRef<AbortController | null>(null)

  const refresh = useCallback(async (signal: AbortSignal, notice = '') => {
    setBusy(true)
    setMessage('')
    try {
      const current = await requestGoogleCalendarTest(signal, { action: 'status' })
      if (signal.aborted) return
      setStatus(current)
      setMessage(notice)
    } catch (error) {
      if (signal.aborted) return
      setStatus(null)
      setMessage(error instanceof Error ? error.message : 'The calendar test status is unavailable.')
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }, [])

  useEffect(() => {
    const lifetime = new AbortController()
    controller.current = lifetime
    void refresh(lifetime.signal)
    return () => lifetime.abort()
  }, [refresh])

  async function change(action: GoogleCalendarTestWrite) {
    const signal = controller.current?.signal
    if (!signal || signal.aborted || busy || !status) return
    setBusy(true)
    setMessage('')
    try {
      const next = await requestGoogleCalendarTest(signal, { action, current: status })
      if (signal.aborted) return
      setStatus(next)
      if (action === 'disable' && !next.enabled) setMessage('Test feed retired. Personal subscriptions are unchanged.')
    } catch (error) {
      if (signal.aborted) return
      // Read back uncertain writes; a refresh never replays the administrator's action.
      await refresh(signal, error instanceof CalendarTestConflict
        ? 'Another administrator changed the test. Its latest status is shown; review it before continuing.'
        : 'Atlas could not verify the change. Review the refreshed status before trying again.')
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  const address = status?.enabled ? publicGoogleTestAddress(status.generation) : null
  async function copyAddress() {
    const signal = controller.current?.signal
    if (!address || busy || !signal || signal.aborted) return
    setBusy(true)
    try {
      await navigator.clipboard.writeText(address)
      if (!signal.aborted) setMessage('Public test address copied.')
    } catch {
      if (!signal.aborted) setMessage('Select and copy the public test address from the field.')
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  return (
    <AtlasPanel title="Settings" contentClassName="space-y-4">
      <label className="flex items-center gap-3 font-semibold">
        <input type="checkbox" role="switch" checked={status?.enabled === true} disabled={busy || !status}
          aria-describedby="google-test-description" onChange={() => void change(status.enabled ? 'disable' : 'enable')} />
        Live Google Calendar subscription test
      </label>
      <p id="google-test-description">
        Turning this on publishes one synthetic event. It does not check Google Calendar.
        Turning it off retires this test address without changing any personal calendar subscription.
      </p>
      {!status && (busy ? <p>Loading test status…</p> : (
        <AtlasTextButton onClick={() => void refresh(controller.current.signal)}>Retry status</AtlasTextButton>
      ))}
      {status?.enabled && (
        <AtlasInsetCard className="min-w-0 space-y-3">
          <h4 className="font-semibold">Subscribe in Google Calendar</h4>
          <p>In Google Calendar on a computer, choose Other calendars → + → From URL.
            Paste the public test address and choose Add calendar.</p>
          {address ? (
            <Field label="Public test address">
              <input className="atlas-input" type="text" readOnly value={address} spellCheck={false}
                onFocus={(event) => event.currentTarget.select()} />
            </Field>
          ) : <p>A secure public project address is not configured.</p>}
          <div className="flex flex-wrap gap-2">
            {address && <AtlasTextButton disabled={busy} onClick={() => void copyAddress()}>Copy public test address</AtlasTextButton>}
            <AtlasTextLink href={calendarDestinations.googleSubscribe} target="_blank" rel="noopener noreferrer">
              Open Google Calendar
            </AtlasTextLink>
          </div>
          <div aria-live="polite">
            <h4 className="font-semibold">Sample revision {status.revision}</h4>
            <p>Look for “{googleCalendarTestSummary}” in Google Calendar.</p>
            <p>Device time ({sampleTime.resolvedOptions().timeZone}):{' '}
              <time dateTime={status.starts_at}>{sampleTime.format(new Date(status.starts_at))}</time>
              {' – '}<time dateTime={status.ends_at}>{sampleTime.format(new Date(status.ends_at))}</time>
            </p>
            <p>{status.confirmed_revision === status.revision
              ? `An administrator confirmed seeing revision ${status.revision} in Google Calendar.`
              : 'No administrator has confirmed this revision in Google Calendar.'}</p>
          </div>
          <p>Revise the sample to move its time. Google chooses when to refresh the subscription.
            Confirm only after the time in Google Calendar matches this revision.</p>
          <div className="flex flex-wrap gap-2">
            <AtlasTextButton disabled={busy} onClick={() => void change('revise')}>Revise sample</AtlasTextButton>
            <AtlasTextButton disabled={busy || status.confirmed_revision === status.revision} onClick={() => void change('confirm')}>
              I saw this revision in Google Calendar
            </AtlasTextButton>
          </div>
        </AtlasInsetCard>
      )}
      <p role="status">{message}</p>
    </AtlasPanel>
  )
}
