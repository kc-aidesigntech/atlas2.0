import React from 'react'
import { AtlasInsetCard } from '@/features/atlas2026/components/AtlasPrimitives'
import { OptionSelect } from '@/features/atlas2026/admin/components/AdminControlPanelPrimitives'
import AdminPersonNameButton from '@/features/atlas2026/admin/components/AdminPersonNameButton'
import type {
  AdminOrganizationsSectionDataProps,
  FieldComponentType,
  RecordTableComponentType,
  StatusPillComponentType
} from '@/features/atlas2026/admin/components/types'

interface AdminOrganizationsSectionProps extends Omit<AdminOrganizationsSectionDataProps, 'organizationTypeOptions'> {
  ORG_TYPE_OPTIONS: AdminOrganizationsSectionDataProps['organizationTypeOptions']
  RecordTableComponent: RecordTableComponentType
  StatusPillComponent: StatusPillComponentType
  FieldComponent: FieldComponentType
}

export default function AdminOrganizationsSection({
  setOrganizationDraft,
  buildBlankOrganization,
  combinedOrganizations,
  selectedOrganizationId,
  setSelectedOrganizationId,
  combinedPeople,
  organizationDraft,
  ORG_TYPE_OPTIONS,
  handleSaveOrganizationDraft,
  handleDeleteOrganization,
  onOpenPerson,
  RecordTableComponent,
  StatusPillComponent,
  FieldComponent
}: AdminOrganizationsSectionProps) {
  return (
    <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
      <AtlasInsetCard className="rounded-[22px] px-5 py-5">
        <div className="mb-4 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => setOrganizationDraft(buildBlankOrganization())}
            className="text-[13px] font-medium text-[var(--atlas-signal-yellow)]"
          >
            New organization
          </button>
        </div>
        <RecordTableComponent
          columns={['organization', 'type', 'primary contact', 'status']}
          rows={combinedOrganizations.map((organization) => ({ id: organization.id }))}
          renderRow={({ id }: { id: string }) => {
            const organization = combinedOrganizations.find((entry) => entry.id === id)
            if (!organization) return null
            const contact = combinedPeople.find((person) => person.id === organization.primaryContactPersonId)
            return (
              <div
                role="button"
                tabIndex={0}
                className="grid w-full cursor-pointer grid-cols-[1.3fr_repeat(3,minmax(0,1fr))] gap-3 px-4 py-3 text-left transition hover:bg-white/5"
                style={selectedOrganizationId === organization.id ? { backgroundColor: 'rgba(252,192,26,0.08)' } : undefined}
                onClick={() => {
                  setSelectedOrganizationId(organization.id)
                  setOrganizationDraft(organization)
                }}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return
                  if (event.key !== 'Enter' && event.key !== ' ') return
                  event.preventDefault()
                  setSelectedOrganizationId(organization.id)
                  setOrganizationDraft(organization)
                }}
              >
                <div>
                  <div className="text-[14px] font-medium text-white">{organization.name}</div>
                  <small className="block text-[12px] text-[var(--foreground-secondary)]">{organization.countyName || 'county not set'}</small>
                </div>
                <div className="text-[13px] text-white">{organization.type}</div>
                <div className="text-[13px] text-[var(--foreground-secondary)]">
                  {contact ? (
                    <AdminPersonNameButton name={contact.fullName} onOpen={() => onOpenPerson(contact.id)} className="text-[13px]" />
                  ) : (
                    'unassigned'
                  )}
                </div>
                <div>
                  <StatusPillComponent status={organization.status} />
                </div>
              </div>
            )
          }}
        />
      </AtlasInsetCard>

      <AtlasInsetCard className="rounded-[22px] px-5 py-5">
        {organizationDraft ? (
          <div className="space-y-3">
            <FieldComponent label="name">
              <input value={organizationDraft.name} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setOrganizationDraft({ ...organizationDraft, name: event.target.value })} className="atlas-admin-input" />
            </FieldComponent>
            <div className="grid gap-3 md:grid-cols-2">
              <FieldComponent label="type">
                <OptionSelect
                  value={organizationDraft.type}
                  options={ORG_TYPE_OPTIONS}
                  onChange={(type) => setOrganizationDraft({ ...organizationDraft, type })}
                />
              </FieldComponent>
              <FieldComponent label="county">
                <input value={organizationDraft.countyName} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setOrganizationDraft({ ...organizationDraft, countyName: event.target.value })} className="atlas-admin-input" />
              </FieldComponent>
            </div>
            <FieldComponent label="primary contact">
              <select
                value={organizationDraft.primaryContactPersonId || ''}
                onChange={(event: React.ChangeEvent<HTMLSelectElement>) => setOrganizationDraft({ ...organizationDraft, primaryContactPersonId: event.target.value || null })}
                className="atlas-admin-input"
              >
                <option value="">Unassigned</option>
                {combinedPeople.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.fullName}
                  </option>
                ))}
              </select>
            </FieldComponent>
            <FieldComponent label="status">
              <OptionSelect
                value={organizationDraft.status}
                options={['active', 'draft', 'inactive']}
                onChange={(status) => setOrganizationDraft({ ...organizationDraft, status })}
              />
            </FieldComponent>
            <FieldComponent label="notes">
              <textarea
                value={organizationDraft.notes}
                onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) => setOrganizationDraft({ ...organizationDraft, notes: event.target.value })}
                className="atlas-admin-input min-h-[96px] resize-y"
              />
            </FieldComponent>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => void handleSaveOrganizationDraft()}
                className="text-[13px] font-medium text-[var(--atlas-signal-yellow)]"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteOrganization(organizationDraft)}
                className="text-[13px] font-medium text-[#ff5c5c]"
              >
                Delete
              </button>
            </div>
          </div>
        ) : (
          <small className="text-[13px] text-[var(--foreground-secondary)]">Select an organization row or create a new one to define ownership.</small>
        )}
      </AtlasInsetCard>
    </div>
  )
}
