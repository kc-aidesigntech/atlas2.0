import PersonCircleButton from '@/features/atlas2026/singlepane/components/PersonCircleButton'
import type { EnrolleeProfile } from '@/features/atlas2026/shared/contracts'

interface EnrolleeSwitchCirclesProps {
  enrollees: readonly Pick<EnrolleeProfile, 'id' | 'fullName'>[]
  selectedEnrolleeId: string
  syncingEnrolleeIds?: readonly string[]
  onSelectEnrollee: (enrolleeId: string) => void
}

/** Initials circles for each assigned enrollee. A press opens that enrollee's page. */
export default function EnrolleeSwitchCircles({
  enrollees,
  selectedEnrolleeId,
  syncingEnrolleeIds = [],
  onSelectEnrollee
}: EnrolleeSwitchCirclesProps) {
  if (!enrollees.length) return null
  return (
    <div
      role="group"
      aria-label="Assigned enrollees"
      className="mb-3 flex flex-wrap items-center gap-2"
    >
      {enrollees.map((enrollee) => {
        const selected = enrollee.id === selectedEnrolleeId
        const syncing = syncingEnrolleeIds.includes(enrollee.id)
        return (
          <PersonCircleButton
            key={enrollee.id}
            name={enrollee.fullName}
            selected={selected}
            title={syncing ? `${enrollee.fullName} · syncing` : enrollee.fullName}
            aria-label={syncing ? `${enrollee.fullName}, syncing` : enrollee.fullName}
            onClick={() => onSelectEnrollee(enrollee.id)}
          />
        )
      })}
    </div>
  )
}
