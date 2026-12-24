/**
 * The legal pad that holds My Wallet's task list: a black header with the
 * Atlas logo, a ruled white page with a red margin line, and colored tabs
 * hanging under the page. The tab behavior comes from the shared Radix `Tabs`
 * wrapper; the pad look, the round checkboxes, the arrow inside a linked row's
 * checkbox, the chainlink on a linked row, the row flags and the row kinds
 * are defined in this file and nowhere else.
 */
import React from 'react'
import { usesLightTextOnZCodeColor } from '@atlas/shared'
import type { TabsContentProps, TabsListProps, TabsTriggerProps } from '@radix-ui/react-tabs'
import { Check, Link2 } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import AtlasArrowIcon from '@/features/atlas2026/components/AtlasArrowIcon'
import atlasLogoSrc from '@/features/atlas2026/assets/branding/ATLAS_LOGO_simple_lucidGreenBlue4.png'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import type { WalletTab } from '@/features/atlas2026/wallet/domain/walletTasks'

// The shared wrapper is a `.jsx` file, so its three components reach TypeScript with no props.
// These names are the same components read with the Radix prop types.
const PadTabsContent = TabsContent as React.ComponentType<TabsContentProps>
const PadTabsList = TabsList as React.ComponentType<TabsListProps>
const PadTabsTrigger = TabsTrigger as React.ComponentType<TabsTriggerProps>

const PAPER_COLOR = '#ffffff'
const RULE_COLOR = '#6f9fd8'
const INK_COLOR = '#1b1b1b'
/** Height of one ruled line, in pixels; every row on the page is this tall. */
const ROW_PX = 44
/** Width of the category flag at a row's right edge, in pixels. */
const FLAG_WIDTH_PX = 14
/** Distance from the page's left edge to the red margin line, in pixels. */
const MARGIN_PX = 52

interface LegalPadProps {
  tabs: WalletTab[]
  activeTabKey: string
  onSelectTab: (tabKey: string) => void
  /** The scrolling page element; the scroll track beside the pad reads it. */
  pageRef: React.RefObject<HTMLDivElement>
  pageId: string
  /** Printed at the right end of the black header. */
  headerTrailing?: React.ReactNode
  children: React.ReactNode
}

export default function LegalPad({ tabs, activeTabKey, onSelectTab, pageRef, pageId, headerTrailing, children }: LegalPadProps) {
  return (
    <Tabs value={activeTabKey} onValueChange={onSelectTab} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="relative flex h-[68px] shrink-0 items-center justify-center gap-2 rounded-t-[16px] border border-white/20 bg-black">
        <img src={atlasLogoSrc} alt="" className="h-12 w-12 object-contain" />
        <span className="text-[30px] font-black leading-none tracking-[0.02em] text-white">atlas</span>
        {headerTrailing ? <div className="absolute right-3 top-1/2 -translate-y-1/2">{headerTrailing}</div> : null}
      </div>
      {/* One panel whose value always equals the chosen tab, so the page stays mounted while its rows change. */}
      <PadTabsContent
        value={activeTabKey}
        className="relative mt-0 min-h-0 flex-1 overflow-hidden rounded-b-[10px]"
        style={{ backgroundColor: PAPER_COLOR }}
      >
        <div
          ref={pageRef}
          id={pageId}
          className="absolute inset-0 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{
            color: INK_COLOR,
            // One blue rule at the bottom of every row; `local` scrolls the rules with the rows.
            backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${ROW_PX - 1}px, ${RULE_COLOR} ${ROW_PX - 1}px, ${RULE_COLOR} ${ROW_PX}px)`,
            backgroundAttachment: 'local'
          }}
        >
          {children}
        </div>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-px"
          style={{ left: MARGIN_PX, backgroundColor: SP_COLORS.red }}
        />
      </PadTabsContent>
      {/* Each tab is as wide as its label plus an equal share of the spare width, so five labels fit a phone-width pad. */}
      <PadTabsList className="flex h-auto w-full shrink-0 items-start justify-start gap-0.5 rounded-none bg-transparent p-0 px-1 sm:gap-1 sm:px-4">
        {tabs.map((tab) => (
          <PadTabsTrigger
            key={tab.key}
            value={tab.key}
            className="h-9 min-w-0 flex-auto rounded-none rounded-b-[12px] px-1.5 py-0 text-[11px] font-bold tracking-normal sm:px-2 sm:text-[13px] sm:tracking-[0.04em] transition-[height,opacity] data-[state=active]:h-11 data-[state=active]:shadow-none data-[state=inactive]:opacity-70 motion-reduce:transition-none"
            style={{ backgroundColor: tab.color, color: usesLightTextOnZCodeColor(tab.color) ? SP_COLORS.white : INK_COLOR }}
          >
            <span className="truncate">{tab.label}</span>
          </PadTabsTrigger>
        ))}
      </PadTabsList>
    </Tabs>
  )
}

/** The round checkbox printed in a pad row's margin. */
function PadCheckboxCircle({
  checked = false,
  focusClassName,
  children
}: {
  checked?: boolean
  focusClassName?: string
  children?: React.ReactNode
}) {
  return (
    <span
      aria-hidden
      data-pad-checkbox=""
      className={`flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 ${focusClassName ?? ''}`}
      style={checked ? { backgroundColor: SP_COLORS.yellow, borderColor: '#00000080' } : { borderColor: '#00000073' }}
    >
      {children}
    </span>
  )
}

interface PadCheckRowProps {
  checked: boolean
  onToggle: () => void
  /** False prints a checked row's text at full strength; a checked row's text is faded otherwise. */
  fadeWhenChecked?: boolean
  /** True prints the checkbox and takes no press: a row the viewer reads and cannot check. */
  disabled?: boolean
  /** Printed small after the row's text. */
  trailing?: React.ReactNode
  /** Buttons after the flag. A press on these does not check the row. */
  actions?: React.ReactNode
  /** The row's category flag: its fill color and the category name read to screen readers. Null prints no flag. */
  flag?: { color: string; label: string } | null
  children: React.ReactNode
}

/** One ruled row: a round checkbox in the margin, the row's text, then a colored rectangle at the row's right edge. */
export function PadCheckRow({
  checked,
  onToggle,
  fadeWhenChecked = true,
  disabled = false,
  trailing,
  actions,
  flag = null,
  children
}: PadCheckRowProps) {
  const row = (
    <label className={`flex min-w-0 flex-1 items-center ${disabled ? 'cursor-default' : 'cursor-pointer'}`} style={{ height: ROW_PX }}>
      <span className="flex shrink-0 items-center justify-center" style={{ width: MARGIN_PX }}>
        <input type="checkbox" className="peer sr-only" checked={checked} onChange={onToggle} disabled={disabled} />
        <PadCheckboxCircle
          checked={checked}
          focusClassName="peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-black"
        >
          {checked ? <Check className="h-3.5 w-3.5" strokeWidth={3.5} color={INK_COLOR} /> : null}
        </PadCheckboxCircle>
      </span>
      <span
        className={`flex min-w-0 flex-1 items-center gap-2 overflow-hidden whitespace-nowrap pl-3 pr-3 text-[16px] ${
          checked && fadeWhenChecked ? 'opacity-45' : ''
        }`}
      >
        {children}
      </span>
      {trailing ? <span className="shrink-0 whitespace-nowrap pr-3 text-[12px] opacity-60">{trailing}</span> : null}
      {/* A row with no flag keeps the flag's width empty, so every row's text ends at the same place. */}
      <span data-pad-flag={flag ? flag.label : undefined} className="h-6 shrink-0" style={{ width: FLAG_WIDTH_PX, backgroundColor: flag?.color }}>
        {flag ? <span className="sr-only">{flag.label}</span> : null}
      </span>
    </label>
  )
  if (!actions) return row
  return <div className="flex w-full items-center" style={{ height: ROW_PX }}>{row}<span className="flex shrink-0 items-center pr-2">{actions}</span></div>
}

interface PadLinkRowProps {
  onPress: () => void
  /** Printed small after the row's text. */
  trailing?: React.ReactNode
  /** Buttons after the flag. A press on these does not run the row's link. */
  actions?: React.ReactNode
  flag?: { color: string; label: string } | null
  /** When set, the margin checkbox checks the row and a press on the rest of the row still opens the link. */
  checked?: boolean
  onToggle?: () => void
  /** Read to screen readers on the checkbox when `onToggle` is set. */
  checkLabel?: string
  children: React.ReactNode
}

/** One ruled row that is a button: a round checkbox with an arrow in the margin, the row's text, a chainlink, small trailing text, then the flag. A row with `onToggle` uses a real checkbox instead of the arrow. */
export function PadLinkRow({ onPress, trailing, actions, flag = null, checked = false, onToggle, checkLabel, children }: PadLinkRowProps) {
  const canCheck = typeof onToggle === 'function'
  const link = (
    <button
      type="button"
      data-pad-link=""
      onClick={onPress}
      className="flex w-full min-w-0 flex-1 items-center text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black"
      style={{ height: ROW_PX, color: INK_COLOR }}
    >
      {canCheck ? null : (
        <span className="flex shrink-0 items-center justify-center" style={{ width: MARGIN_PX }}>
          {/* The arrow in the checkbox marks a row that opens a record to complete. */}
          <PadCheckboxCircle>
            {/* `brightness(0)` prints the arrow image black on the white page. */}
            <AtlasArrowIcon direction="right" className="h-3.5 w-3.5 shrink-0" style={{ filter: 'brightness(0)' }} />
          </PadCheckboxCircle>
        </span>
      )}
      <span
        className={`flex min-w-0 flex-1 items-center gap-2 overflow-hidden whitespace-nowrap pl-3 pr-3 text-[16px] ${
          canCheck && checked ? 'opacity-45' : ''
        }`}
      >
        {children}
      </span>
      {trailing ? <span className="shrink-0 whitespace-nowrap pr-3 text-[12px] opacity-60">{trailing}</span> : null}
      {/* The chainlink marks a row that opens a record; a press on the link area runs that link. */}
      <span aria-hidden data-pad-chainlink="" className="flex shrink-0 items-center pr-2">
        <Link2 className="h-4 w-4" strokeWidth={2.2} />
      </span>
      <span data-pad-flag={flag ? flag.label : undefined} className="h-6 shrink-0" style={{ width: FLAG_WIDTH_PX, backgroundColor: flag?.color }}>
        {flag ? <span className="sr-only">{flag.label}</span> : null}
      </span>
    </button>
  )
  if (!canCheck && !actions) return link
  return (
    <div className="flex w-full items-center" style={{ height: ROW_PX }}>
      {canCheck ? (
        <label className="flex shrink-0 cursor-pointer items-center justify-center" style={{ width: MARGIN_PX, height: ROW_PX }}>
          <input type="checkbox" className="peer sr-only" checked={checked} onChange={onToggle} aria-label={checkLabel} />
          <PadCheckboxCircle
            checked={checked}
            focusClassName="peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-black"
          >
            {checked ? <Check className="h-3.5 w-3.5" strokeWidth={3.5} color={INK_COLOR} /> : null}
          </PadCheckboxCircle>
        </label>
      ) : null}
      {link}
      {actions ? <span className="flex shrink-0 items-center pr-2">{actions}</span> : null}
    </div>
  )
}

/** One ruled row that files a new line: a plus in the margin, then the row's words. */
export function PadAddRow({ onPress, children }: { onPress: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onPress}
      className="flex w-full items-center text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black"
      style={{ height: ROW_PX, color: INK_COLOR }}
    >
      <span className="flex shrink-0 items-center justify-center text-[22px] font-light leading-none" style={{ width: MARGIN_PX }}>
        +
      </span>
      <span className="min-w-0 flex-1 truncate pl-3 pr-3 text-[16px]">{children}</span>
    </button>
  )
}

/** One ruled row with no checkbox, for a line of plain text on the page. */
export function PadNoteRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center text-[15px] italic" style={{ height: ROW_PX, paddingLeft: MARGIN_PX + 12, paddingRight: 12 }}>
      <span className="truncate">{children}</span>
    </div>
  )
}
