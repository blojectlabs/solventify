// Browser preferences only; never use them as API authorization
export const SECURITY_CONFIG = {
  storageKey: 'solventify.security.v1',
  idleMinutes: [5, 10, 15, 30] as const,
  warningMs: 60_000,
  walletPollMs: 5000,
  reviewLifetimeMs: 120_000,
} as const

export type SecurityPreferences = {
  idleMinutes: number | null
  autoReconnect: boolean
  sessionWarning: boolean
  newRecipientWarning: boolean
}
export const defaultSecurityPreferences = (): SecurityPreferences => ({
  idleMinutes: null, autoReconnect: true, sessionWarning: true, newRecipientWarning: true,
})
export function parseSecurityPreferences(raw: string | null): SecurityPreferences {
  const defaults = defaultSecurityPreferences()
  try {
    const v = JSON.parse(raw || 'null')
    if (!v || typeof v !== 'object' || Array.isArray(v)) return defaults
    return {
      idleMinutes: SECURITY_CONFIG.idleMinutes.some(n => n === v.idleMinutes) ? v.idleMinutes : null,
      autoReconnect: typeof v.autoReconnect === 'boolean' ? v.autoReconnect : defaults.autoReconnect,
      sessionWarning: typeof v.sessionWarning === 'boolean' ? v.sessionWarning : defaults.sessionWarning,
      newRecipientWarning: typeof v.newRecipientWarning === 'boolean' ? v.newRecipientWarning : defaults.newRecipientWarning,
    }
  } catch { return defaults }
}
export function getSecurityPreferences(): SecurityPreferences {
  try { return parseSecurityPreferences(window.localStorage.getItem(SECURITY_CONFIG.storageKey)) }
  catch { return defaultSecurityPreferences() }
}
export function saveSecurityPreferences(preferences: SecurityPreferences): boolean {
  try {
    window.localStorage.setItem(SECURITY_CONFIG.storageKey, JSON.stringify(parseSecurityPreferences(JSON.stringify(preferences))))
    return true
  } catch { return false }
}
