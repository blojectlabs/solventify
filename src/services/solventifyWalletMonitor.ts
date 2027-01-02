import { validPublicKey } from './solventifyAddressApi.ts'
import type { WalletIssue } from './solventifyWalletErrors.ts'

export type WalletPublicKey = { toBase58?: () => string; toString?: () => string }
export type InjectedWalletProvider = {
  publicKey?: WalletPublicKey | null
  isConnected?: boolean
  isPhantom?: boolean
  isSolflare?: boolean
  isBackpack?: boolean
  connect?: (options?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey?: WalletPublicKey } | void>
  disconnect?: () => Promise<void> | void
  signMessage?: (message: Uint8Array, encoding?: 'utf8') => Promise<Uint8Array | { signature: Uint8Array }>
  on?: (event: string, listener: (...args: unknown[]) => void) => void
  off?: (event: string, listener: (...args: unknown[]) => void) => void
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void
}
import { boundStandardProvider, standardProviderConflict, type StandardConnection } from './solventifyWalletStandard.ts'
type Provider = StandardConnection

// Kept as a compatibility name for the existing runtime; returns only a bound Wallet Standard connection
export function injectedProvider(name: string): Provider | null {
  return boundStandardProvider(name)
}
export function activeAddress(provider: Provider | null): string | null {
  try {
    if (!provider || provider.isConnected === false) return null
    const key = provider.publicKey
    const value = key?.toBase58?.() ?? key?.toString?.()
    return validPublicKey(value) ? value : null
  } catch { return null }
}

export function createWalletMonitor(options: {
  provider: string; address: string; pollMs: number
  onLost: (issue: WalletIssue) => void
}) {
  const expected = injectedProvider(options.provider)
  const life = new AbortController()
  const subscriptions: Array<[string, (...args: unknown[]) => void]> = []
  let timer: number | undefined
  let disposed = false
  function dispose() {
    if (disposed) return
    disposed = true
    life.abort()
    if (timer !== undefined) window.clearInterval(timer)
    for (const [event, handler] of subscriptions) {
      try { expected?.off(event, handler) } catch { /* No more callbacks */ }
    }
  }
  function lost(code: WalletIssue): false {
    if (!disposed) { dispose(); options.onLost(code) }
    return false
  }
  function check(): boolean {
    if (disposed) return false
    if (standardProviderConflict(options.provider)) return lost('PROVIDER_CONFLICT')
    const actual = injectedProvider(options.provider)
    if (!expected || actual !== expected) return lost('UNAVAILABLE')
    const address = activeAddress(actual)
    if (!address) return lost('DISCONNECTED')
    if (address !== options.address) return lost('ACCOUNT_CHANGED')
    return true
  }
  function accountChanged(key: unknown) {
    if (disposed) return
    if (key === null) { check(); return }
    try {
      const k = key as { toBase58?: () => string; toString?: () => string } | undefined
      const value = k?.toBase58?.() ?? k?.toString?.()
      if (validPublicKey(value) && value !== options.address) { lost('ACCOUNT_CHANGED'); return }
    } catch { /* Fall back to actual provider state */ }
    check()
  }
  function subscribe(name: string, handler: (...args: unknown[]) => void) {
    if (!expected?.on || disposed) return
    try { expected.on(name, handler); if (disposed) expected.off(name, handler); else subscriptions.push([name, handler]) } catch { /* Polling remains available */ }
  }
  subscribe('accountChanged', accountChanged)
  subscribe('disconnect', () => { check() })
  window.addEventListener('focus', check, { signal: life.signal })
  window.addEventListener('pageshow', check, { signal: life.signal })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() }, { signal: life.signal })
  // Local state only: no signatures, HTTP requests or network polling
  if (!disposed) timer = window.setInterval(() => { if (document.visibilityState === 'visible') check() }, Math.max(1000, options.pollMs || 5000))
  return { check, dispose }
}
