import React from 'react'
import { Field, RecordTable } from '@/features/atlas2026/admin/components/AdminControlPanelPrimitives'
import { AtlasMetricPill } from '@/features/atlas2026/components/AtlasPrimitives'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import {
  AUTHORIZED_COVERAGE_PLANS,
  coverageLabel,
  coverageNeedsInsuranceNumber
} from '@/features/atlas2026/singlepane/domain/authorizedCoverage'
import {
  admitLead,
  claimLead,
  LEAD_STAGES,
  listLeads,
  upsertLead,
  type LeadRecord,
  type LeadStage
} from '@/features/atlas2026/singlepane/data-access/tierFeatureRepository'
import {
  PersonSelect,
  StatusWordPill,
  TierFeatureActionButton,
  TierFeatureErrorLine,
  TierFeatureListNotice,
  TierFeatureNoAccess,
  TierFeaturePanel,
  dateTimeLabel,
  usePeopleDirectory,
  useTierFeatureList,
  useTierFeatureWrite
} from '@/features/atlas2026/singlepane/components/tierFeaturePanels/tierFeaturePanelShared'

interface LeadsPanelProps {
  canEngageLeads: boolean
  /** The lead opened from the task pad. That row is the one on screen. */
  focusLeadId?: string | null
  /** Reloads assigned enrollees after admission. */
  onLeadAdmitted?: () => void
}

const STAFF_LEAD_STAGES: LeadStage[] = LEAD_STAGES.filter((stage) => stage !== 'referred')

interface LeadDraft {
  displayName: string
  phone: string
  email: string
  source: string
  stage: LeadStage
  notes: string
  ownerPersonId: string
}

const EMPTY_DRAFT: LeadDraft = { displayName: '', phone: '', email: '', source: '', stage: 'new', notes: '', ownerPersonId: '' }

/**
 * Leads pipeline for `leads.engage` holders: every `atlas.leads` row the
 * Row-Level Security (RLS) policy returns, grouped by stage, with a create
 * form and per-row stage, contact, and note edits. Every write is one
 * `fn_upsert_lead` call. Pickup calls `fn_claim_lead`. Refer for scheduling
 * calls `fn_admit_lead`.
 */
export default function LeadsPanel({ canEngageLeads, focusLeadId = null, onLeadAdmitted }: LeadsPanelProps) {
  const leads = useTierFeatureList(listLeads)
  const people = usePeopleDirectory()
  const write = useTierFeatureWrite(leads.reload)
  const [draft, setDraft] = React.useState<LeadDraft>(EMPTY_DRAFT)
  const [isComposerOpen, setIsComposerOpen] = React.useState(false)
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [editingNotes, setEditingNotes] = React.useState('')
  const [stageFilter, setStageFilter] = React.useState<LeadStage | 'all'>('all')

  if (!canEngageLeads) return <TierFeatureNoAccess permissionKey="leads.engage" title="leads" />

  const countsByStage = LEAD_STAGES.map((stage) => ({ stage, count: leads.rows.filter((lead) => lead.stage === stage).length }))
  const focusedLead = focusLeadId ? leads.rows.find((lead) => lead.id === focusLeadId) ?? null : null
  const visibleLeads = focusedLead ? [focusedLead] : stageFilter === 'all' ? leads.rows : leads.rows.filter((lead) => lead.stage === stageFilter)
  const isBusy = Boolean(write.busyKey)

  function submitDraft() {
    const displayName = draft.displayName.trim()
    if (!displayName) return
    void write.run('create', async () => {
      await upsertLead({
        displayName,
        phone: draft.phone.trim() || null,
        email: draft.email.trim() || null,
        source: draft.source.trim() || null,
        stage: draft.stage,
        notes: draft.notes.trim() || null,
        ownerPersonId: draft.ownerPersonId || undefined
      })
      setDraft(EMPTY_DRAFT)
      setIsComposerOpen(false)
    })
  }

  function setStage(lead: LeadRecord, stage: LeadStage) {
    if (stage === lead.stage) return
    if (stage === 'referred') {
      admit(lead)
      return
    }
    void write.run(`stage:${lead.id}`, () => upsertLead({ id: lead.id, stage }))
  }

  function pickUp(lead: LeadRecord) {
    void write.run(`claim:${lead.id}`, () => claimLead(lead.id))
  }

  function admit(lead: LeadRecord) {
    void write.run(`admit:${lead.id}`, async () => {
      await admitLead(lead.id)
      onLeadAdmitted?.()
    })
  }

  function markContacted(lead: LeadRecord) {
    // A lead still at `new` moves to `contacted` with the timestamp.
    void write.run(`contact:${lead.id}`, () =>
      upsertLead({ id: lead.id, lastContactAtIso: new Date().toISOString(), stage: lead.stage === 'new' ? 'contacted' : undefined })
    )
  }

  function saveCoverage(lead: LeadRecord, coverageName: string, insuranceNumber: string) {
    if (coverageNeedsInsuranceNumber(coverageName) && !insuranceNumber.trim()) return
    void write.run(`coverage:${lead.id}`, () =>
      upsertLead({
        id: lead.id,
        coverageName: coverageName || null,
        insuranceNumber: insuranceNumber.trim() || null
      })
    )
  }

  function markAgreementCleared(lead: LeadRecord) {
    void write.run(`sca:${lead.id}`, () => upsertLead({ id: lead.id, scaStatus: 'cleared' }))
  }

  function saveNotes(lead: LeadRecord) {
    void write.run(`notes:${lead.id}`, async () => {
      await upsertLead({ id: lead.id, notes: editingNotes.trim() || null })
      setEditingId(null)
    })
  }

  return (
    <TierFeaturePanel
      kicker="leads"
      title="Leads pipeline"
      description="People being engaged toward enrollment. A referral arrives unowned. Pick it up, record coverage, clear the agreement when the plan needs one, then refer and admit."
      actions={
        <TierFeatureActionButton onClick={() => setIsComposerOpen((open) => !open)} disabled={isBusy} accent={SP_COLORS.yellow}>
          {isComposerOpen ? 'close' : 'new lead'}
        </TierFeatureActionButton>
      }
    >
      <div className="space-y-4">
        {focusedLead ? (
          <p className="text-[13px] text-white/70">
            {focusedLead.displayName} stays on the task pad until admission. A covered lead needs a single case agreement (SCA) before that admission.
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setStageFilter('all')} className="text-left" aria-pressed={stageFilter === 'all'}>
            <AtlasMetricPill label="all" value={leads.rows.length} accentColor={stageFilter === 'all' ? SP_COLORS.yellow : undefined} />
          </button>
          {countsByStage.map((entry) => (
            <button key={entry.stage} type="button" onClick={() => setStageFilter(entry.stage)} className="text-left" aria-pressed={stageFilter === entry.stage}>
              <AtlasMetricPill label={entry.stage} value={entry.count} accentColor={stageFilter === entry.stage ? SP_COLORS.yellow : undefined} />
            </button>
          ))}
        </div>

        {isComposerOpen ? (
          <div className="atlas-surface-raised grid grid-cols-1 gap-3 px-4 py-4 md:grid-cols-2">
            <Field label="display name">
              <input value={draft.displayName} onChange={(event) => setDraft({ ...draft, displayName: event.target.value })} className="atlas-admin-input" />
            </Field>
            <Field label="stage">
              <select value={draft.stage} onChange={(event) => setDraft({ ...draft, stage: event.target.value as LeadStage })} className="atlas-admin-input">
                {STAFF_LEAD_STAGES.map((stage) => (
                  <option key={stage} value={stage}>
                    {stage}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="phone">
              <input value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} className="atlas-admin-input" />
            </Field>
            <Field label="email">
              <input value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} className="atlas-admin-input" />
            </Field>
            <Field label="source">
              <input value={draft.source} onChange={(event) => setDraft({ ...draft, source: event.target.value })} className="atlas-admin-input" placeholder="warm line, referral, event…" />
            </Field>
            <Field label="owner (defaults to you)">
              <PersonSelect people={people.rows} value={draft.ownerPersonId} onChange={(ownerPersonId) => setDraft({ ...draft, ownerPersonId })} placeholder="me" />
            </Field>
            <div className="md:col-span-2">
              <Field label="notes">
                <textarea value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} className="atlas-admin-input min-h-[80px] resize-y" />
              </Field>
            </div>
            <div className="flex items-center gap-3 md:col-span-2">
              <TierFeatureActionButton onClick={submitDraft} disabled={isBusy || !draft.displayName.trim()} accent={SP_COLORS.deepGreen}>
                {write.busyKey === 'create' ? 'saving…' : 'save lead'}
              </TierFeatureActionButton>
            </div>
          </div>
        ) : null}

        <TierFeatureErrorLine message={write.error} />
        <TierFeatureListNotice state={leads} emptyLabel="No leads yet." tableLabel="The leads table" />

        {visibleLeads.length ? (
          <RecordTable
            columns={['lead', 'stage', 'owner', 'last contact', 'actions']}
            rows={visibleLeads}
            renderRow={(row) => {
              const lead = row as LeadRecord
              const isEditing = editingId === lead.id
              if (!lead.ownerPersonId) {
                return <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <span>{lead.displayName}</span>
                  <TierFeatureActionButton onClick={() => pickUp(lead)} disabled={isBusy} accent={SP_COLORS.yellow}>
                    {write.busyKey === `claim:${lead.id}` ? 'picking up…' : 'pick up'}
                  </TierFeatureActionButton>
                </div>
              }
              return (
                <div className="px-4 py-3">
                  <div className="grid items-center gap-3 text-[13px] text-white" style={{ gridTemplateColumns: '1.3fr repeat(4, minmax(0, 1fr))' }}>
                    <div className="min-w-0">
                      <div className="truncate font-medium">{lead.displayName}</div>
                      <small className="block truncate text-[11px] text-[var(--foreground-secondary)]">
                        {[lead.phone, lead.email, lead.source].filter(Boolean).join(' · ') || 'no contact details'}
                      </small>
                    </div>
                    <div>
                      <select value={lead.stage} onChange={(event) => setStage(lead, event.target.value as LeadStage)} disabled={isBusy || lead.stage === 'referred'} className="atlas-admin-input" aria-label="Stage">
                        {(lead.stage === 'referred' ? LEAD_STAGES : STAFF_LEAD_STAGES).map((stage) => (
                          <option key={stage} value={stage}>
                            {stage}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="truncate text-[12px]">{lead.ownerName || 'unowned'}</div>
                    <div className="text-[12px]">{dateTimeLabel(lead.lastContactAtIso, 'never')}</div>
                    <div className="flex flex-wrap gap-2">
                      <TierFeatureActionButton onClick={() => markContacted(lead)} disabled={isBusy}>
                        {write.busyKey === `contact:${lead.id}` ? 'saving…' : 'contacted now'}
                      </TierFeatureActionButton>
                      <TierFeatureActionButton
                        onClick={() => {
                          setEditingId(isEditing ? null : lead.id)
                          setEditingNotes(lead.notes || '')
                        }}
                        disabled={isBusy}
                      >
                        {isEditing ? 'cancel' : 'notes'}
                      </TierFeatureActionButton>
                    </div>
                  </div>
                  {isEditing ? (
                    <div className="mt-3 space-y-2">
                      <textarea value={editingNotes} onChange={(event) => setEditingNotes(event.target.value)} className="atlas-admin-input min-h-[72px] resize-y" />
                      <TierFeatureActionButton onClick={() => saveNotes(lead)} disabled={isBusy} accent={SP_COLORS.deepGreen}>
                        {write.busyKey === `notes:${lead.id}` ? 'saving…' : 'save notes'}
                      </TierFeatureActionButton>
                    </div>
                  ) : lead.notes ? (
                    <small className="mt-2 block text-[12px] text-[var(--foreground-secondary)]">{lead.notes}</small>
                  ) : null}
                  <LeadCoverageRow
                    key={`${lead.id}:${lead.coverageName || ''}:${lead.insuranceNumber || ''}:${lead.scaStatus || ''}`}
                    lead={lead}
                    busy={isBusy}
                    onSave={saveCoverage}
                    onClearAgreement={markAgreementCleared}
                    onRefer={admit}
                    admitBusy={write.busyKey === `admit:${lead.id}`}
                  />
                  <div className="mt-2">
                    <StatusWordPill status={lead.stage} />
                  </div>
                </div>
              )
            }}
          />
        ) : null}
      </div>
    </TierFeaturePanel>
  )
}

function LeadCoverageRow({
  lead,
  busy,
  onSave,
  onClearAgreement,
  onRefer,
  admitBusy
}: {
  lead: LeadRecord
  busy: boolean
  onSave: (lead: LeadRecord, coverageName: string, insuranceNumber: string) => void
  onClearAgreement: (lead: LeadRecord) => void
  onRefer: (lead: LeadRecord) => void
  admitBusy: boolean
}) {
  const [coverageName, setCoverageName] = React.useState(lead.coverageName || '')
  const [insuranceNumber, setInsuranceNumber] = React.useState(lead.insuranceNumber || '')
  const needsNumber = coverageNeedsInsuranceNumber(coverageName)
  const canRefer =
    Boolean(lead.ownerPersonId) &&
    Boolean(lead.coverageName) &&
    (lead.coverageName === 'uninsured' || (Boolean(lead.insuranceNumber) && lead.scaStatus === 'cleared'))

  return (
    <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-[1.2fr_1fr_auto]">
      <select value={coverageName} onChange={(event) => setCoverageName(event.target.value)} disabled={busy} className="atlas-admin-input" aria-label="authorized coverage">
        <option value="">coverage not recorded</option>
        {AUTHORIZED_COVERAGE_PLANS.map((plan) => (
          <option key={plan.value} value={plan.value}>
            {plan.label}
          </option>
        ))}
      </select>
      <input
        value={insuranceNumber}
        onChange={(event) => setInsuranceNumber(event.target.value)}
        disabled={busy}
        className="atlas-admin-input"
        placeholder={needsNumber ? 'insurance number' : 'insurance number optional'}
        aria-label="insurance number"
      />
      <div className="flex flex-wrap gap-2">
        <TierFeatureActionButton onClick={() => onSave(lead, coverageName, insuranceNumber)} disabled={busy || (needsNumber && !insuranceNumber.trim())}>
          save coverage
        </TierFeatureActionButton>
        <TierFeatureActionButton onClick={() => onClearAgreement(lead)} disabled={busy || !lead.coverageName || lead.scaStatus === 'cleared' || lead.coverageName === 'uninsured'}>
          {lead.scaStatus === 'cleared' ? 'agreement cleared' : 'clear agreement'}
        </TierFeatureActionButton>
        <TierFeatureActionButton onClick={() => onRefer(lead)} disabled={busy || !canRefer || lead.stage === 'referred'} accent={SP_COLORS.green}>
          {admitBusy ? 'admitting…' : 'refer for scheduling'}
        </TierFeatureActionButton>
      </div>
      <small className="text-[12px] text-[var(--foreground-secondary)] md:col-span-3">
        {lead.coverageName ? coverageLabel(lead.coverageName) : 'no coverage'}
        {lead.scaStatus ? ` · agreement ${lead.scaStatus}` : ''}
      </small>
    </div>
  )
}
