import React from 'react'
import { AtlasInsetCard, AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import {
  downloadCalendarSnapshot, getCalendarLink, getCalendarSnapshot, issueCalendarLink, revokeCalendarLink
} from '@/features/atlas2026/singlepane/data-access/calendarFeedRepository'
import { supabase } from '@/lib/supabaseClient'
import { CalendarAppGuide, SnapshotImportHelp } from './CalendarAppGuide'
import { PlannerField, plannerInputClass } from './plannerChrome'

export default function CalendarConnections() {
  const [account, setAccount] = React.useState<string | null | undefined>(undefined)

  React.useEffect(() => {
    if (!supabase) { setAccount(null); return }
    const subscription = supabase?.auth.onAuthStateChange((_event, session) => setAccount(session?.user.id ?? null))
    return () => subscription?.data.subscription.unsubscribe()
  }, [])

  return (
    <AtlasInsetCard>
      <h3 className="font-semibold">Connect my calendar</h3>
      {account === undefined ? <p role="status">Loading your connection…</p>
        : account ? <ConnectionSettings key={account} /> : <p>Sign in to manage your work calendar.</p>}
    </AtlasInsetCard>
  )
}

function ConnectionSettings() {
  const [id, setId] = React.useState<string | null | undefined>(undefined)
  const [url, setUrl] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(true)
  const [message, setMessage] = React.useState('')
  const [messageArea, setMessageArea] = React.useState<'link' | 'file'>('link')
  const addressField = React.useRef<HTMLInputElement>(null)
  const mounted = React.useRef(false)

  React.useEffect(() => {
    let active = true
    mounted.current = true
    void getCalendarLink().then((current) => { if (active) setId(current) })
      .catch((error) => { if (active) setMessage(error.message) })
      .finally(() => { if (active) setBusy(false) })
    return () => { active = false; mounted.current = false }
  }, [])

  async function run(action: () => Promise<void>, area: 'link' | 'file' = 'link') {
    setBusy(true)
    setMessageArea(area)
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
    // The address and generation clear before the write; an uncertain result shows Reload link status.
    setId(undefined)
    setUrl(null)
    if (remove && id) {
      await revokeCalendarLink(id)
      if (mounted.current) { setId(null); setMessage('Link stopped. Your calendar app can no longer get updates from it.') }
    } else {
      const link = await issueCalendarLink(id)
      if (mounted.current) {
        setId(link.id)
        setUrl(link.url)
        setMessage('Your link is ready. Copy it before leaving this tab.')
      }
    }
  }

  async function copyLink() {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      if (mounted.current) setMessage('Link copied. Choose your calendar app in step 2.')
    } catch {
      if (mounted.current) {
        addressField.current?.focus()
        addressField.current?.select()
        setMessage('The copy button didn’t work. The link is selected. Press Ctrl+C (Command+C on Mac), or touch and hold the link and choose Copy.')
      }
    }
  }

  return (
    <div className="mt-3 min-w-0 space-y-5 text-sm text-white/85">
      <p>See your published Atlas shifts in the calendar you already use. Make shift changes in Atlas. An offered shift stays on your calendar until someone takes it.</p>
      <section aria-label="Private calendar link" className="space-y-2">
        <h4 className="font-semibold">1. Get your private link</h4>
        <p>Anyone with this link can see your shifts. Paste it only into your calendar app. Keep this Atlas tab open while you set it up.</p>
        {id === undefined ? (
          <AtlasTextButton disabled={busy} onClick={() => void run(async () => {
            const current = await getCalendarLink()
            if (mounted.current) setId(current)
          })}>{busy ? 'Please wait…' : 'Reload link status'}</AtlasTextButton>
        ) : !id ? <AtlasTextButton disabled={busy} onClick={() => void run(() => changeLink(false))}>Create private link</AtlasTextButton>
          : !url && <p>You already have a link. If your calendar is working, you’re done. If you saved the link, use it in step 2. Lost it? Open <strong>Replace or stop my link</strong> below.</p>}
        {url && <>
          <PlannerField label="Private calendar link">
            <input ref={addressField} className={`${plannerInputClass} normal-case`} readOnly value={url} spellCheck={false} autoComplete="off"
              onFocus={(event) => event.currentTarget.select()} />
          </PlannerField>
          <AtlasTextButton disabled={busy} onClick={() => void run(copyLink)}>Copy private link</AtlasTextButton>
        </>}
        <p role="status">{messageArea === 'link' && message}</p>
        {id && <details>
          <summary className="cursor-pointer py-2">Replace or stop my link</summary>
          <p>Replacing makes a new link. Stopping turns this one off. Either way, every calendar using the old link stops getting updates. Old copies may still be visible. If you replace it, remove the old calendar in each app and add the new link.</p>
          <div className="flex flex-wrap gap-2">
            <AtlasTextButton disabled={busy} onClick={() => void run(() => changeLink(false))}>Replace private link</AtlasTextButton>
            <AtlasTextButton disabled={busy} onClick={() => void run(() => changeLink(true))}>Stop private link</AtlasTextButton>
          </div>
        </details>}
      </section>
      <CalendarAppGuide address={url} />
      <section aria-label="One-time download" className="space-y-2 border-t border-white/15 pt-3">
        <h4 className="font-semibold">Just want a one-time copy?</h4>
        <p>Download all the published shifts you hold, not just this month. You don’t need a link. This file won’t update when your schedule changes.</p>
        <AtlasTextButton disabled={busy} onClick={() => void run(async () => {
          const contents = await getCalendarSnapshot()
          if (mounted.current) { downloadCalendarSnapshot(contents); setMessage('Look for atlas-shifts.ics in your downloads.') }
        }, 'file')}>Download .ics</AtlasTextButton>
        <p role="status">{messageArea === 'file' && message}</p>
        <SnapshotImportHelp />
      </section>
    </div>
  )
}
