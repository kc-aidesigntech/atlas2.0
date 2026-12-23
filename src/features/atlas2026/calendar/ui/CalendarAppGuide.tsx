import React from 'react'
import { AtlasTextLink } from '@/features/atlas2026/components/AtlasPrimitives'
import { calendarDestinations as pages } from '@/features/atlas2026/shared/calendarDestinations'
import { PlannerField, plannerInputClass } from './plannerChrome'

function PageLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <AtlasTextLink href={href} target="_blank" rel="noopener noreferrer">{children}</AtlasTextLink>
}

function OutlookLinks() {
  return (
    <div className="flex flex-wrap gap-2">
      <PageLink href={pages.outlookPersonal}>Open Outlook.com (personal)</PageLink>
      <PageLink href={pages.outlookWork}>Open Outlook (work or school)</PageLink>
    </div>
  )
}

const choices = ['Google Calendar', 'Apple Calendar on iPhone or iPad', 'Apple Calendar on Mac', 'Outlook', 'Another calendar app'] as const
type CalendarApp = (typeof choices)[number]

function Steps({ children }: { children: React.ReactNode }) {
  return <ol className="list-decimal space-y-2 pl-6">{children}</ol>
}

function OpenInApp({ address }: { address: string | null }) {
  return address && <div className="flex">
    <AtlasTextLink href={address.replace(/^https:/, 'webcal:')} rel="noreferrer">Open in my calendar app</AtlasTextLink>
  </div>
}

function AppSteps({ app, address }: { app: CalendarApp; address: string | null }) {
  switch (app) {
    case 'Google Calendar':
      return <>
        <p>Use a computer for this step. The Google Calendar phone app can show your shifts afterward, but it can’t add the link.</p>
        <div className="flex flex-wrap gap-2"><PageLink href={pages.googleSubscribe}>Open Google’s “From URL” page</PageLink></div>
        <Steps>
          <li>Sign in to the Google account you use for your calendar. If you land on your calendar instead, find <strong>Other calendars</strong> on the left. Click <strong>+</strong>, then <strong>From URL</strong>.</li>
          <li>Click <strong>URL of calendar</strong> and paste your private link. Leave the option to make the calendar public unchecked.</li>
          <li>Click <strong>Add calendar</strong>. Go back to your calendar. Look under <strong>Other calendars</strong> and make sure the new calendar is checked.</li>
        </Steps>
        <div className="flex"><PageLink href={pages.googleHelp}>Google’s step-by-step help</PageLink></div>
      </>
    case 'Outlook':
      return <>
        <p>Choose the account where you want to see your shifts. Both links open Outlook in a new tab.</p>
        <OutlookLinks />
        <Steps>
          <li>Sign in. If the add window doesn’t open, choose <strong>Calendar → Add calendar</strong>. Open the left menu if you don’t see it.</li>
          <li>Choose <strong>Subscribe from web</strong>, not <strong>Upload from file</strong>. Paste your private link in the address box.</li>
          <li>Name it <strong>Atlas shifts</strong>. Select <strong>Import</strong>, then <strong>Save</strong> if asked. Make sure <strong>Atlas shifts</strong> is checked in your calendar list.</li>
        </Steps>
        <div className="flex"><PageLink href={pages.outlookHelp}>Microsoft’s step-by-step help</PageLink></div>
      </>
    case 'Apple Calendar on iPhone or iPad':
    case 'Apple Calendar on Mac':
      return <>
        <OpenInApp address={address} />
        {app === 'Apple Calendar on Mac' ? <Steps>
          <li>{address && <>Choose <strong>Open in my calendar app</strong>. If nothing opens, use this path: </>}Open <strong>Calendar → File → New Calendar Subscription</strong> and paste your private link.</li>
          <li>Click <strong>Subscribe</strong>. Name it <strong>Atlas shifts</strong>. For all your Apple devices, choose <strong>iCloud</strong> under <strong>Location</strong>.</li>
          <li>Click <strong>OK</strong>. Look for <strong>Atlas shifts</strong> in the calendar list.</li>
        </Steps> : <Steps>
          <li>{address && <>Choose <strong>Open in my calendar app</strong>. If nothing opens, use this path: </>}Open <strong>Calendar</strong>. Tap <strong>Calendars → Add Calendar → Add Subscription Calendar</strong> and paste your private link.</li>
          <li>Tap <strong>Find</strong> (or <strong>Subscribe</strong> on older devices). Name it <strong>Atlas shifts</strong>. Choose <strong>iCloud</strong> if you want it on your other Apple devices.</li>
          <li>Tap <strong>Done</strong> or <strong>Add</strong>. Tap <strong>Calendars</strong> and check that <strong>Atlas shifts</strong> is selected.</li>
        </Steps>}
        <div className="flex"><PageLink href={pages.appleHelp}>Apple’s step-by-step help</PageLink></div>
      </>
    case 'Another calendar app':
      return <>
        <OpenInApp address={address} />
        <Steps>
          <li>Open your calendar app and find <strong>Add calendar</strong>.</li>
          <li>Choose <strong>Subscribe</strong> or <strong>From URL</strong>. Paste your private link and save. Look for the new calendar in the app’s calendar list.</li>
          <li>If the app only offers a file import, use the one-time download below. It won’t update when shifts change.</li>
        </Steps>
      </>
    default: {
      const unhandled: never = app
      return unhandled
    }
  }
}

export function CalendarAppGuide({ address }: { address: string | null }) {
  const [app, setApp] = React.useState<CalendarApp | ''>('')
  return <section aria-label="Calendar app setup" className="space-y-3">
    <h4 className="font-semibold">2. Add the link to your calendar</h4>
    <PlannerField label="Which calendar do you use?">
      <select className={plannerInputClass} value={app}
        onChange={event => setApp(choices.find(choice => choice === event.target.value) ?? '')}>
        <option value="">Choose your calendar app</option>
        {choices.map(choice => <option key={choice}>{choice}</option>)}
      </select>
    </PlannerField>
    {app && <>
      <AppSteps app={app} address={address} />
      <details>
        <summary className="cursor-pointer py-2">How do I paste the link?</summary>
        <p>Click the address box in your calendar, then press <strong>Ctrl+V</strong> (<strong>Command+V</strong> on Mac). On a phone, touch and hold the box, then tap <strong>Paste</strong>.</p>
      </details>
      <h4 className="font-semibold">3. Check one shift</h4>
      <p>In Atlas, open <strong>My Wallet → Calendar → My schedule</strong>. Find a published shift you hold. Look at that day in your calendar app and compare the time.</p>
      <p>No shifts assigned? An empty calendar is normal. If a shift just changed, check Atlas for the latest time. Your app may take a day or more to catch up.</p>
      <details>
        <summary className="cursor-pointer py-2">My app says it can’t open the link</summary>
        <p>Paste the whole link from step 1, not the address at the top of your browser. If you replaced your link, use the newest one. Still stuck? Tell your scheduler which app and error you saw, without sending the private link. You can use the one-time copy below while you wait.</p>
      </details>
    </>}
  </section>
}

export function SnapshotImportHelp() {
  return <details>
    <summary className="cursor-pointer py-2">How do I open the downloaded file?</summary>
    <div className="space-y-3">
      <p>Look in <strong>Downloads</strong> for <strong>atlas-shifts.ics</strong>. Import it only once to avoid extra copies.</p>
      <div className="flex"><PageLink href={pages.googleImport}>Open Google’s file import page</PageLink></div>
      <p>In Google Calendar on a computer, choose <strong>Select file from your computer</strong>, pick the file, choose your calendar, then click <strong>Import</strong>.</p>
      <OutlookLinks />
      <p>In Outlook, choose <strong>Add calendar → Upload from file → Browse</strong>. Pick the file, choose your calendar, then click <strong>Import</strong>.</p>
      <p>On a Mac, open <strong>Calendar → File → Import</strong>. Pick the file, choose your calendar and click <strong>OK</strong>.</p>
    </div>
  </details>
}
