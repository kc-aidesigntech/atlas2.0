/**
 * One sponsee, opened from the sponsees tab: the identity header My Wallet
 * prints for its own holder, filled with the sponsee's name and tier, then a
 * legal pad listing the sponsee's forms that are due. The rows are read-only;
 * the checkbox on each takes no press.
 */
import React from 'react'
import {
  Close as RadixDialogClose,
  Content as RadixDialogContent,
  type DialogDescriptionProps,
  type DialogOverlayProps,
  type DialogTitleProps
} from '@radix-ui/react-dialog'
import { Dialog, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog'
import { AtlasCloseButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { createFallbackAvatarDataUrl } from '@/features/atlas2026/components/avatarFallback'
import type { AccountSettings } from '@/features/atlas2026/shared/contracts'
import type { WalletSponsee } from '@/features/atlas2026/singlepane/domain/walletSponsees'
import { taskFlag, type WalletTab } from '@/features/atlas2026/singlepane/domain/walletTasks'
import LegalPad, { PadCheckRow, PadNoteRow } from './LegalPad'
import PadScrollTrack from './PadScrollTrack'
import WalletTaskText from './WalletTaskText'
import WalletTierHeader from './WalletTierHeader'

// The shared wrapper is a `.jsx` file, so its components reach TypeScript with no props; see `CompletedTasksDialog.tsx`.
const PadDialogOverlay = DialogOverlay as React.ComponentType<DialogOverlayProps>
const PadDialogTitle = DialogTitle as React.ComponentType<DialogTitleProps>
const PadDialogDescription = DialogDescription as React.ComponentType<DialogDescriptionProps>

const SINCE_FORMAT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

interface SponseeDialogProps {
  /** The sponsee the overlay prints; null closes it. */
  sponsee: WalletSponsee | null
  onClose: () => void
  /** The one tab the sponsee's pad prints. */
  tab: WalletTab
  /** Every tab; a row's flag takes its color from this list. */
  flagTabs: WalletTab[]
}

function noop() {}

export default function SponseeDialog({ sponsee, onClose, tab, flagTabs }: SponseeDialogProps) {
  const pageRef = React.useRef<HTMLDivElement>(null)
  const pageId = React.useId()
  const name = sponsee?.name ?? ''
  const fallbackAvatar = React.useMemo(() => createFallbackAvatarDataUrl(name), [name])
  // The header reads three account fields; a sponsee's organization and email are not read, so only the name is filled.
  const account: AccountSettings = React.useMemo(() => ({ fullName: name, email: '', organization: '', enabledRoles: [] }), [name])
  const since = sponsee?.sponsoredSinceIso ? new Date(sponsee.sponsoredSinceIso) : null
  const sinceLabel = since && Number.isFinite(since.getTime()) ? SINCE_FORMAT.format(since) : null

  return (
    <Dialog
      open={sponsee !== null}
      onOpenChange={(nextOpen: boolean) => {
        if (!nextOpen) onClose()
      }}
    >
      <DialogPortal>
        <PadDialogOverlay />
        <RadixDialogContent
          data-sponsee-dialog={sponsee?.personId}
          className="atlas-surface-panel fixed left-1/2 top-1/2 z-50 flex h-[min(92vh,820px)] w-[calc(100vw-2rem)] max-w-[640px] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 p-5 text-white"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <PadDialogTitle className="text-[20px] font-medium text-white">sponsee</PadDialogTitle>
              <PadDialogDescription className="atlas-caption mt-1 text-[#b1bcc8]">
                {sinceLabel ? `you have sponsored them since ${sinceLabel} · ` : ''}their forms that are due, read from their saved records
              </PadDialogDescription>
            </div>
            <RadixDialogClose asChild>
              <AtlasCloseButton />
            </RadixDialogClose>
          </div>
          {sponsee ? (
            <>
              <div className="shrink-0">
                <WalletTierHeader
                  accountSettings={account}
                  displayName={sponsee.name}
                  fallbackAvatar={fallbackAvatar}
                  standing={sponsee.standing}
                  metaLines={[]}
                  showAccountLines={false}
                  isUploadingAvatar={false}
                  avatarUploadError={null}
                />
              </div>
              <div className="relative min-h-[180px] flex-1">
                <div className="absolute inset-0 flex gap-3">
                  <LegalPad tabs={[tab]} activeTabKey={tab.key} onSelectTab={noop} pageRef={pageRef} pageId={pageId}>
                    {sponsee.tasks.length ? (
                      sponsee.tasks.map((task) => (
                        <PadCheckRow key={task.id} checked={false} onToggle={noop} disabled flag={taskFlag(task, flagTabs)}>
                          <WalletTaskText task={task} />
                        </PadCheckRow>
                      ))
                    ) : (
                      <PadNoteRow>{sponsee.recordsRead ? 'no form is due' : 'their records could not be read'}</PadNoteRow>
                    )}
                  </LegalPad>
                  <PadScrollTrack listRef={pageRef} listId={pageId} contentKey={sponsee.tasks.map((task) => task.id).join('|')} />
                </div>
              </div>
            </>
          ) : null}
        </RadixDialogContent>
      </DialogPortal>
    </Dialog>
  )
}
