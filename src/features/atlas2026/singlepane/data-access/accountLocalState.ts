import type { AccountSettings, AtlasRole, PartnerTroubleshootingGrant } from '@/features/atlas2026/shared/contracts'
import {
  loadConfigPayloadMapByPrefix,
  loadLatestConfigPayload,
  upsertConfigPayload
} from '@/features/atlas2026/singlepane/data-access/configDocumentPersistence'
import { normalizeAtlasRoleKeys } from '@/features/atlas2026/singlepane/domain/roles'
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'

const SETTINGS_CONFIG_KEY = 'account_settings'
const PARTNER_TROUBLESHOOTING_GRANT_CONFIG_KEY_PREFIX = 'partner_troubleshooting_grant:'

function getDefaultAccountSettings(): AccountSettings {
  return {
    fullName: '',
    email: '',
    organization: '',
    avatarUrl: null,
    enabledRoles: []
  }
}

const PLACEHOLDER_ROLE_LIST: readonly AtlasRole[] = ['t4plus', 't4', 'partner', 't3a']

function isPlaceholderRoleList(roles: readonly AtlasRole[]) {
  return roles.length === PLACEHOLDER_ROLE_LIST.length && PLACEHOLDER_ROLE_LIST.every((role) => roles.includes(role))
}

function normalizeAccountSettingsPayload(payload: Partial<AccountSettings> | null | undefined, fallback: AccountSettings = getDefaultAccountSettings()) {
  // Stored legacy role keys map onto their tier here so older settings documents keep loading.
  const storedRoles: AtlasRole[] = Array.isArray(payload?.enabledRoles)
    ? normalizeAtlasRoleKeys(payload.enabledRoles)
    : fallback.enabledRoles
  // The old empty-account seed listed four roles. That list is not an assignment.
  const enabledRoles = isPlaceholderRoleList(storedRoles) ? fallback.enabledRoles : storedRoles
  const fullName = payload?.fullName || fallback.fullName
  const email = payload?.email || fallback.email
  const organization = payload?.organization || fallback.organization
  return {
    // Earlier builds wrote these strings when no person field existed. They are not account data.
    fullName: fullName.trim().toLowerCase() === 'atlas operator' ? '' : fullName,
    email: email.trim().toLowerCase() === 'operator@atlas.local' ? '' : email,
    organization: organization.trim().toLowerCase() === 'atlas operations' ? '' : organization,
    enabledRoles: enabledRoles.length ? enabledRoles : fallback.enabledRoles
  } satisfies AccountSettings
}

interface AccountSettingsIdentityContext {
  configKey: string | null
  fallback: AccountSettings
}

function buildAccountSettingsFallbackFromSession(session: Awaited<ReturnType<typeof supabase.auth.getSession>>['data']['session']): AccountSettings {
  const metadata = (session?.user?.user_metadata || {}) as Record<string, unknown>
  const email = session?.user?.email?.trim() || getDefaultAccountSettings().email
  const fullName =
    String(metadata.full_name || '').trim() ||
    `${String(metadata.first_name || '').trim()} ${String(metadata.last_name || '').trim()}`.trim() ||
    email
  const organization =
    String(metadata.organization_name || '').trim() ||
    String(metadata.organization || '').trim() ||
    getDefaultAccountSettings().organization
  return { fullName, email, organization, avatarUrl: null, enabledRoles: [] }
}

async function resolveAccountSettingsIdentityContext(): Promise<AccountSettingsIdentityContext> {
  if (!hasSupabaseConfig || !supabase) {
    return { configKey: null, fallback: getDefaultAccountSettings() }
  }
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session?.user) {
    return { configKey: null, fallback: getDefaultAccountSettings() }
  }
  const userId = data.session.user.id?.trim()
  return {
    configKey: userId ? `${SETTINGS_CONFIG_KEY}:${userId}` : null,
    fallback: buildAccountSettingsFallbackFromSession(data.session)
  }
}

export async function loadAccountSettings(): Promise<AccountSettings> {
  const context = await resolveAccountSettingsIdentityContext()
  if (!context.configKey) return context.fallback
  const { payload, error } = await loadLatestConfigPayload<Partial<AccountSettings>>(context.configKey)
  if (error) throw error
  return normalizeAccountSettingsPayload(payload, context.fallback)
}

export async function saveAccountSettings(settings: AccountSettings): Promise<AccountSettings> {
  const context = await resolveAccountSettingsIdentityContext()
  if (!context.configKey) throw new Error('Sign in before saving account settings.')
  const normalized = normalizeAccountSettingsPayload(settings, context.fallback)
  const error = await upsertConfigPayload(context.configKey, normalized)
  if (error) throw error
  return normalized
}

function normalizePartnerTroubleshootingGrant(payload: Partial<PartnerTroubleshootingGrant> | null | undefined, partnerId: string): PartnerTroubleshootingGrant {
  return {
    partnerId,
    organizationName: payload?.organizationName?.trim() || '',
    allowedMenus: Array.isArray(payload?.allowedMenus) ? payload.allowedMenus.map(String).filter(Boolean) : [],
    allowWrite: Boolean(payload?.allowWrite),
    updatedAtIso: payload?.updatedAtIso || new Date().toISOString()
  }
}

export async function loadPartnerTroubleshootingGrants(): Promise<Record<string, PartnerTroubleshootingGrant>> {
  const { rows, error } = await loadConfigPayloadMapByPrefix<PartnerTroubleshootingGrant>(PARTNER_TROUBLESHOOTING_GRANT_CONFIG_KEY_PREFIX)
  if (error) throw error
  const normalized = Object.fromEntries((rows || []).map((row) => {
    const id = row.config_key?.replace(PARTNER_TROUBLESHOOTING_GRANT_CONFIG_KEY_PREFIX, '')
    return id ? [id, normalizePartnerTroubleshootingGrant(row.payload as Partial<PartnerTroubleshootingGrant>, id)] : null
  }).filter((entry): entry is [string, PartnerTroubleshootingGrant] => Boolean(entry)))
  return normalized
}

export async function savePartnerTroubleshootingGrant(grant: PartnerTroubleshootingGrant): Promise<PartnerTroubleshootingGrant> {
  const normalized = normalizePartnerTroubleshootingGrant(grant, grant.partnerId)
  if (!hasSupabaseConfig || !supabase) throw new Error('A database connection is required to save troubleshooting access.')
  const error = await upsertConfigPayload(`${PARTNER_TROUBLESHOOTING_GRANT_CONFIG_KEY_PREFIX}${normalized.partnerId}`, normalized)
  if (error) throw error
  return normalized
}
