/**
 * Wallet screen types. Task, sponsee, and card-aging shapes live with the
 * wallet domain modules; this file is the wallet module's public type surface.
 */
export type { CardAgeStage, CardAgingThreshold, WalletCardNumber } from '@/features/atlas2026/wallet/domain/cardAging'
export type { FormSchedule, FormSchedules } from '@/features/atlas2026/wallet/domain/formSchedule'
export type { WalletSponsee } from '@/features/atlas2026/wallet/domain/walletSponsees'
export type { CompletedTask, WalletTaskCheck } from '@/features/atlas2026/wallet/domain/walletTaskChecks'
export type { RegulationInstrument, WalletPerson, WalletTab, WalletTask } from '@/features/atlas2026/wallet/domain/walletTasks'
