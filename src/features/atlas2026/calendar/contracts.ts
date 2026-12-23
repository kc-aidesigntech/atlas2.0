/**
 * Calendar screen types. Shift, availability, and week-draft shapes live with
 * the calendar domain and repositories; this file is the calendar module's
 * public type surface.
 */
export type {
  CalendarView,
  PillGlow,
  ShiftKind,
  ShiftStatus
} from '@/features/atlas2026/calendar/domain/shiftPlannerRules'
export type {
  AvailabilityBlock,
  AvailabilitySet,
  ShiftBoard,
  ShiftSlot,
  UnavailabilityWindow
} from '@/features/atlas2026/calendar/data/shiftPlannerRepository'
