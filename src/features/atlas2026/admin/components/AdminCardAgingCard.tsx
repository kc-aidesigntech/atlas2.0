import React from 'react'
import { Field } from '@/features/atlas2026/admin/components/AdminControlPanelPrimitives'
import { AtlasInsetCard, AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import {
  WALLET_CARD_NUMBERS,
  cardAgingThresholdProblem,
  type WalletCardNumber
} from '@/features/atlas2026/singlepane/domain/cardAging'
import { useCardAgingThresholds } from '@/features/atlas2026/singlepane/hooks/useCardAgingThresholds'

const EVENT_LINE: Record<WalletCardNumber, string> = {
  'nav-001': 'Enrollee survey uses: saved Intentional Peer Support Core Competencies (IPSCC) encounters.',
  'nav-002': 'Self-reflection uses: saved self-reflection records.',
  'nav-003': 'C.R.E.A.T.E. uses: saved Connect, Recognize, Encourage, Acknowledge, Train, and Empower (C.R.E.A.T.E.) sessions.'
}

interface Draft {
  usedAfter: string
  tatteredAfter: string
}

/**
 * The administrator's editor for `atlas.card_aging_thresholds`. Each card
 * number has the event count that moves it from new to used, and the count
 * that moves it from used to tattered.
 */
export default function AdminCardAgingCard() {
  const { thresholds, source, reason, save } = useCardAgingThresholds()
  const [drafts, setDrafts] = React.useState<Partial<Record<WalletCardNumber, Draft>>>({})
  const [savingNumber, setSavingNumber] = React.useState<WalletCardNumber | null>(null)
  const [message, setMessage] = React.useState<{ kind: 'saved' | 'error'; text: string } | null>(null)

  function draftFor(cardNumber: WalletCardNumber): Draft {
    return drafts[cardNumber] ?? { usedAfter: String(thresholds[cardNumber].usedAfter), tatteredAfter: String(thresholds[cardNumber].tatteredAfter) }
  }

  function edit(cardNumber: WalletCardNumber, next: Draft) {
    setDrafts((current) => ({ ...current, [cardNumber]: next }))
    setMessage(null)
  }

  async function saveCard(cardNumber: WalletCardNumber) {
    const draft = draftFor(cardNumber)
    const usedAfter = Number(draft.usedAfter)
    const tatteredAfter = Number(draft.tatteredAfter)
    const problem = cardAgingThresholdProblem(usedAfter, tatteredAfter)
    if (problem || source !== 'table' || savingNumber) return
    setSavingNumber(cardNumber)
    try {
      const stored = await save({ ...thresholds[cardNumber], usedAfter, tatteredAfter })
      setDrafts((current) => {
        const next = { ...current }
        delete next[cardNumber]
        return next
      })
      setMessage({ kind: 'saved', text: `Saved ${stored.label}. Used at ${stored.usedAfter}, tattered at ${stored.tatteredAfter}.` })
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'The threshold could not be saved.' })
    } finally {
      setSavingNumber(null)
    }
  }

  return (
    <AtlasInsetCard className="rounded-[22px] px-5 py-5">
      <div data-card-aging>
        <div className="mb-4">
          <div className="text-[22px] font-medium text-white">Card aging</div>
          <small className="block text-[13px] text-[var(--foreground-secondary)]">
            A wallet card ages as its correlated events add up. Below the first number the face is new. At that number it is used. At the
            second number it is tattered. Aging records use.
          </small>
        </div>
        {source === 'defaults' ? (
          <small className="mb-4 block text-[13px]" style={{ color: SP_COLORS.yellow }}>
            The aging table was not read{reason ? `: ${reason}` : ''}. The built-in numbers are shown and cannot be changed here.
          </small>
        ) : null}
        <div className="space-y-4">
          {WALLET_CARD_NUMBERS.map((cardNumber) => {
            const stored = thresholds[cardNumber]
            const draft = draftFor(cardNumber)
            const usedAfter = Number(draft.usedAfter)
            const tatteredAfter = Number(draft.tatteredAfter)
            const problem = cardAgingThresholdProblem(usedAfter, tatteredAfter)
            const dirty = usedAfter !== stored.usedAfter || tatteredAfter !== stored.tatteredAfter
            const canSave = source === 'table' && dirty && !problem && savingNumber === null
            return (
              <div key={cardNumber} data-card-aging-row={cardNumber} className="rounded-[18px] border border-white/10 bg-white/5 px-4 py-4">
                <div className="text-[15px] font-medium text-white">
                  {cardNumber} · {stored.label}
                </div>
                <small className="mt-1 block text-[13px] text-[var(--foreground-secondary)]">{EVENT_LINE[cardNumber]}</small>
                <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                  <Field label="used after">
                    <input
                      type="number"
                      min={1}
                      value={draft.usedAfter}
                      onChange={(event) => edit(cardNumber, { ...draft, usedAfter: event.target.value })}
                      className="atlas-admin-input"
                      aria-label={`${cardNumber} used after`}
                    />
                  </Field>
                  <Field label="tattered after">
                    <input
                      type="number"
                      min={2}
                      value={draft.tatteredAfter}
                      onChange={(event) => edit(cardNumber, { ...draft, tatteredAfter: event.target.value })}
                      className="atlas-admin-input"
                      aria-label={`${cardNumber} tattered after`}
                    />
                  </Field>
                  <AtlasTextButton type="button" disabled={!canSave} onClick={() => void saveCard(cardNumber)}>
                    {savingNumber === cardNumber ? 'saving' : 'save thresholds'}
                  </AtlasTextButton>
                </div>
                {problem && dirty ? (
                  <small className="mt-2 block text-[13px]" style={{ color: SP_COLORS.yellow }}>
                    {problem}
                  </small>
                ) : null}
              </div>
            )
          })}
        </div>
        {message ? (
          <small className="mt-4 block text-[13px]" style={{ color: message.kind === 'saved' ? SP_COLORS.green : SP_COLORS.red }}>
            {message.text}
          </small>
        ) : null}
      </div>
    </AtlasInsetCard>
  )
}
