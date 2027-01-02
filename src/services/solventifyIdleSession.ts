import { validPublicKey } from './solventifyAddressApi.ts'

export type WalletPreference = {
  provider: string
  autoConnect: boolean
  address: string
  lastActivity: number
  sessionId: string
}

type EndReason = 'inactive' | 'changed'
type IdleOptions = {
  storageKey: string
  timeoutMs: number
  providers: readonly string[]
  onEnd: (reason: EndReason) => void
  onWarning?: (remainingMs: number | null) => void
  warningMs?: number
  autoReconnect?: boolean
}

const DEFAULT_TIMEOUT = 15 * 60 * 1000
const WRITE_INTERVAL = 1000

/** Local connection preference and inactivity tracking. Not a server authentication session. */
export function createIdleSession(options: IdleOptions) {
  let timeout = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
    ? options.timeoutMs : DEFAULT_TIMEOUT
  let warningMs = options.warningMs ?? 0
  let autoReconnect = options.autoReconnect !== false
  let warned = false
  const lifecycle = new AbortController()
  const events = { signal: lifecycle.signal }
  const activityEvents = ['pointerdown', 'keydown', 'input', 'wheel', 'touchstart'] as const
  let active: WalletPreference | null = null
  let persisted = false
  let lastWritten = 0
  let timer: number | undefined

  function read(): WalletPreference | null {
    try {
      const item = JSON.parse(window.localStorage.getItem(options.storageKey) || 'null')
      if (typeof item?.autoConnect !== 'boolean' || !validPublicKey(item.address) || !options.providers.includes(item.provider) ||
          typeof item.sessionId !== 'string' || !item.sessionId ||
          !Number.isSafeInteger(item.lastActivity) || item.lastActivity <= 0) return null
      return {
        provider: item.provider, address: item.address, autoConnect: item.autoConnect,
        lastActivity: item.lastActivity, sessionId: item.sessionId,
      }
    } catch { return null }
  }

  function expired(item: WalletPreference, now = Date.now()): boolean {
    return now < item.lastActivity || now - item.lastActivity >= timeout
  }

  function sameSession(a: WalletPreference | null, b: WalletPreference | null): boolean {
    return !!a && !!b && a.sessionId === b.sessionId && a.provider === b.provider && a.address === b.address
  }

  function removeIfCurrent(item: WalletPreference) {
    if (!sameSession(read(), item)) return
    try { window.localStorage.removeItem(options.storageKey) }
    catch {
      try { window.localStorage.setItem(options.storageKey, JSON.stringify({ autoConnect: false })) }
      catch { /* Storage may be unavailable; the in-memory connection is still cleared */ }
    }
  }

  function write(item: WalletPreference): boolean {
    try {
      window.localStorage.setItem(options.storageKey, JSON.stringify(item))
      lastWritten = Date.now()
      return true
    } catch { return false }
  }

  function cancelTimer() {
    if (timer !== undefined) window.clearTimeout(timer)
    timer = undefined
  }

  function stop(forget = true) {
    const previous = active
    active = null
    cancelTimer()
    if (forget && previous && persisted) removeIfCurrent(previous)
    persisted = false
    lastWritten = 0
    if (warned) { warned = false; options.onWarning?.(null) }
  }

  function end(reason: EndReason) {
    if (!active) return
    stop(reason === 'inactive')
    options.onEnd(reason)
  }

  function schedule() {
    cancelTimer()
    if (!active || lifecycle.signal.aborted) return
    const remaining = timeout - (Date.now() - active.lastActivity)
    const warning = Math.min(warningMs, Math.floor(timeout / 2))
    if (warning > 0 && remaining <= warning && remaining > 0) {
      warned = true
      options.onWarning?.(remaining)
    } else if (warned) { warned = false; options.onWarning?.(null) }
    const delay = warning > 0 ? (remaining > warning ? remaining - warning : Math.min(remaining, 1000)) : remaining
    timer = window.setTimeout(() => {
      timer = undefined
      if (check()) schedule()
    }, Math.max(0, Math.min(delay, 2147483647)))
  }

  // Validate expiry before recording activity, including after sleep and background throttling.
  function check(): boolean {
    if (!active || lifecycle.signal.aborted) return false
    if (persisted) {
      const latest = read()
      if (!latest || !sameSession(active, latest)) {
        end('changed')
        return false
      }
      if (latest.lastActivity > active.lastActivity) active.lastActivity = latest.lastActivity
      active.autoConnect = latest.autoConnect
    }
    if (expired(active)) {
      end('inactive')
      return false
    }
    return true
  }

  function flush() {
    if (!check() || !active || !persisted) return
    const latest = read()
    if (!latest || !sameSession(active, latest)) {
      end('changed')
      return
    }
    if (latest.lastActivity >= active.lastActivity) return
    write(active)
  }

  function activity(event: Event) {
    const target = event.target as Element | null
    if (target?.closest?.('#securitySessionWarning')) return
    // Refresh shortcuts do not renew the saved inactivity deadline
    if (event.type === 'keydown') {
      const key = event as KeyboardEvent
      if (key.key === 'F5' || ((key.ctrlKey || key.metaKey) && (key.key || '').toLowerCase() === 'r')) return
    }
    if (!event.isTrusted || document.visibilityState !== 'visible' || !check() || !active) return
    active.lastActivity = Date.now()
    if (persisted && active.lastActivity - lastWritten >= WRITE_INTERVAL) flush()
    schedule()
  }

  function recheck() {
    if (check()) schedule()
  }

  function visibilityChanged() {
    if (!check()) return
    if (document.visibilityState === 'hidden') flush()
    schedule()
  }

  function getRemembered(): WalletPreference | null {
    if (lifecycle.signal.aborted) return null
    const item = read()
    if (!item) return null // Older preferences without timestamps must reconnect manually.
    if (expired(item)) {
      removeIfCurrent(item)
      return null
    }
    return autoReconnect && item.autoConnect ? item : null
  }

  function start(provider: string, address: string): boolean {
    if (lifecycle.signal.aborted || !options.providers.includes(provider) || !validPublicKey(address)) return false
    stop(false)
    active = {
      provider, address, autoConnect: autoReconnect, lastActivity: Date.now(),
      sessionId: globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2),
    }
    persisted = write(active)
    if (!persisted) {
      // Do not leave an older reconnect preference after a failed write.
      try { window.localStorage.removeItem(options.storageKey) } catch { /* Storage is blocked */ }
    }
    schedule()
    return true
  }

  function resume(expected: WalletPreference): boolean {
    const latest = getRemembered()
    if (!latest || !sameSession(expected, latest)) return false
    stop(false)
    active = latest
    persisted = true
    lastWritten = Date.now()
    schedule()
    return true
  }

  function renew() {
    if (!check() || !active) return false
    active.lastActivity = Date.now()
    flush()
    schedule()
    return true
  }
  function configure(next: { timeoutMs: number; warningMs: number; autoReconnect: boolean }) {
    timeout = Number.isFinite(next.timeoutMs) && next.timeoutMs > 0 ? next.timeoutMs : DEFAULT_TIMEOUT
    warningMs = Math.max(0, Number.isFinite(next.warningMs) ? next.warningMs : 0)
    const changed = autoReconnect !== next.autoReconnect
    autoReconnect = next.autoReconnect
    if (active && check() && changed && persisted && active) {
      active.autoConnect = autoReconnect
      // Persist even if activity timestamp is unchanged
      if (!write(active)) { end('changed'); return }
    } else if (!active && !autoReconnect) {
      const remembered = read()
      if (remembered?.autoConnect) write({ ...remembered, autoConnect: false })
    }
    recheck()
  }
  for (const event of activityEvents) {
    document.addEventListener(event, activity, { ...events, capture: true, passive: true })
  }
  document.addEventListener('visibilitychange', visibilityChanged, events)
  window.addEventListener('focus', recheck, events)
  window.addEventListener('pageshow', recheck, events)
  window.addEventListener('pagehide', flush, events)
  window.addEventListener('storage', event => {
    if (event.key === options.storageKey || event.key === null) recheck()
  }, events)

  return {
    start,
    resume,
    forgetRemembered: removeIfCurrent,
    renew,
    configure,
    getRemembered,
    check,
    stop,
    dispose() {
      // Preserve a valid preference for the next page load.
      flush()
      stop(false)
      lifecycle.abort()
    },
  }
}
