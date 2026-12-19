import React from 'react'
import { AtlasInsetCard, AtlasTextButton, AtlasTextLink } from '@/features/atlas2026/components/AtlasPrimitives'
import {
  downloadCalendarSnapshot, getCalendarLink, getCalendarSnapshot, issueCalendarLink, revokeCalendarLink
} from '@/features/atlas2026/singlepane/data-access/calendarFeedRepository'
import { supabase } from '@/lib/supabaseClient'
import { PlannerField, plannerInputClass } from './plannerChrome'

export default function CalendarConnections() {
  const [open, setOpen] = React.useState(false)
  const [account, setAccount] = React.useState<string | null>(null)

  React.useEffect(() => {
    const subscription = supabase?.auth.onAuthStateChange((_event, session) => setAccount(session?.user.id ?? null))
    return () => subscription?.data.subscription.unsubscribe()
  }, [])

  return (
    <AtlasInsetCard>
      <details onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className="cursor-pointer font-semibold">Connect my calendar</summary>
        {open && (account ? <ConnectionSettings key={account} /> : <p>Sign in to manage your work calendar.</p>)}
      </details>
    </AtlasInsetCard>
  )
}

function ConnectionSettings() {
  const [id, setId] = React.useState<string | null | undefined>(undefined)
  const [url, setUrl] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(true)
  const [message, setMessage] = React.useState('')
  const mounted = React.useRef(false)

  React.useEffect(() => {
    let active = true
    mounted.current = true
    void getCalendarLink().then((current) => { if (active) setId(current) })
      .catch((error) => { if (active) setMessage(error.message) })
      .finally(() => { if (active) setBusy(false) })
    return () => { active = false; mounted.current = false }
  }, [])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setMessage('')
    try { await action() }
    catch (error) {
      if (mounted.current) setMessage(error instanceof Error ? error.message : 'Calendar action failed. Please try again.')
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  async function changeLink(remove: boolean) {
    if (id === undefined) return
    // Unknown write outcomes require rereading the active generation before the next change.
    setId(undefined)
    setUrl(null)
    if (remove && id) {
      await revokeCalendarLink(id)
      if (mounted.current) { setId(null); setMessage('Link revoked. It can no longer fetch shifts.') }
    } else {
      const link = await issueCalendarLink(id)
      if (mounted.current) {
        setId(link.id)
        setUrl(link.url)
        setMessage('Private link ready. Copy it before closing this section.')
      }
    }
  }

  async function copyLink() {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      if (mounted.current) setMessage('Private calendar address copied.')
    } catch {
      if (mounted.current) setMessage('Select and copy the private address from the subscription address field.')
    }
  }

  return (
    <div className="mt-3 space-y-3 text-sm text-white/85">
      <p>Only your published shifts appear. An offered shift stays until someone takes it. Change coverage in Atlas.</p>
      <p>Anyone with your private link can read your shifts. Replacing or revoking it stops future fetches;
        it cannot erase downloaded or cached copies. Providers refresh on their own schedule, not instantly.</p>
      {id && !url && <p>You have an active link. Atlas cannot show it again. Replace it for a new address, then update your subscriptions.</p>}
      <div className="flex flex-wrap gap-2">
        {id === undefined ? (
          <AtlasTextButton disabled={busy} onClick={() => void run(async () => {
            const current = await getCalendarLink()
            if (mounted.current) setId(current)
          })}>{busy ? 'Please wait…' : 'Reload link status'}</AtlasTextButton>
        ) : (
          <AtlasTextButton disabled={busy} onClick={() => void run(() => changeLink(false))}>
            {id ? 'Replace private link' : 'Create private link'}
          </AtlasTextButton>
        )}
        {id && <AtlasTextButton disabled={busy} onClick={() => void run(() => changeLink(true))}>Revoke private link</AtlasTextButton>}
      </div>
      {url && (
        <PlannerField label="Private subscription address (HTTPS)">
          <input className={plannerInputClass} readOnly value={url} spellCheck={false} autoComplete="off"
            onFocus={(event) => event.currentTarget.select()} />
        </PlannerField>
      )}
      <div>
        <h4 className="font-semibold">Google Calendar</h4>
        <p>On a computer, copy the private address, then choose Other calendars → + → From URL → Add calendar.</p>
        <AtlasTextLink href="https://calendar.google.com/calendar/u/0/r/settings/addbyurl" target="_blank" rel="noopener noreferrer">
          Open Google Calendar
        </AtlasTextLink>
      </div>
      <div>
        <h4 className="font-semibold">Subscribe in a calendar app</h4>
        <p>Use Apple Calendar or a compatible app, or paste the private address into Outlook’s “Subscribe from web”.</p>
        {url && (
          <div className="flex flex-wrap gap-2">
            <AtlasTextLink href={url.replace(/^https:/, 'webcal:')} rel="noreferrer">Subscribe in a calendar app</AtlasTextLink>
            <AtlasTextButton disabled={busy} onClick={() => void run(copyLink)}>Copy HTTPS address</AtlasTextButton>
          </div>
        )}
      </div>
      <div>
        <h4 className="font-semibold">Import a snapshot</h4>
        <p>Import this file into your calendar app. It includes all your held shifts, not just this month.
          A snapshot does not refresh and does not need a private link.</p>
        <AtlasTextButton disabled={busy} onClick={() => void run(async () => {
          const contents = await getCalendarSnapshot()
          if (mounted.current) { downloadCalendarSnapshot(contents); setMessage('Calendar snapshot downloaded.') }
        })}>Download .ics</AtlasTextButton>
      </div>
      <p role="status" aria-live="polite">{message}</p>
    </div>
  )
}
