import { SyncError, validPublicKey } from './solventifyAddressApi.ts'
import { WalletOperationError } from './solventifyWalletErrors.ts'
import { createSigningGuard, prepareSignatureVerifier } from './solventifyWalletSignature.ts'

type Account = {
  readonly address: string
  readonly publicKey: Uint8Array
  readonly chains: readonly string[]
  readonly features: readonly string[]
}
type StandardWallet = {
  readonly name: string
  readonly chains: readonly string[]
  readonly accounts: readonly Account[]
  readonly features: {
    'standard:connect'?: { connect: (options?: { silent?: boolean }) => Promise<{ accounts: readonly Account[] }> }
    'standard:disconnect'?: { disconnect: () => Promise<void> }
    'standard:events'?: { on: (event: 'change', listener: (change: unknown) => void) => () => void }
    'solana:signMessage'?: {
      signMessage: (input: { account: Account; message: Uint8Array }) => Promise<readonly {
        signedMessage: Uint8Array; signature: Uint8Array; signatureType?: string
      }[]>
    }
  }
}
type Listener = (...args: unknown[]) => void
export type StandardConnection = {
  readonly publicKey: { toBase58: () => string } | null
  readonly isConnected: boolean
  disconnect: () => Promise<void>
  signMessage: (message: Uint8Array, encoding?: 'utf8') => Promise<Uint8Array>
  on: (event: string, listener: Listener) => void
  off: (event: string, listener: Listener) => void
}
type Registry = {
  wallets: Set<StandardWallet>
  sessions: Map<string, StandardConnection>
  attempts: Map<string, number>
  signing: ReturnType<typeof createSigningGuard>
}
const registries = new WeakMap<Window, Registry>()
const names = new Set(['Phantom', 'Solflare', 'Backpack'])
const solana = (chains: unknown): boolean =>
  Array.isArray(chains) && chains.some(chain => typeof chain === 'string' && chain.startsWith('solana:'))

// Discover registered wallets via Wallet Standard browser events
function registry(): Registry {
  const host = window
  const existing = registries.get(host)
  if (existing) return existing
  const state: Registry = { wallets: new Set(), sessions: new Map(), attempts: new Map(), signing: createSigningGuard() }
  registries.set(host, state)
  const api = Object.freeze({
    register(...wallets: StandardWallet[]) {
      const added = wallets.filter(wallet => wallet && typeof wallet === 'object' && !state.wallets.has(wallet))
      for (const wallet of added) state.wallets.add(wallet)
      return () => { for (const wallet of added) state.wallets.delete(wallet) }
    },
  })
  host.addEventListener('wallet-standard:register-wallet', event => {
    const callback = (event as CustomEvent).detail
    if (typeof callback === 'function') {
      try { callback(api) } catch { /* Ignore invalid registrations */ }
    }
  })
  host.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api }))
  return state
}
function candidates(state: Registry, name: string): StandardWallet[] {
  return [...state.wallets].filter(wallet => {
    try { return wallet.name === name && solana(wallet.chains) } catch { return false }
  })
}
function sameWallet(state: Registry, name: string, wallet: StandardWallet): boolean {
  const found = candidates(state, name)
  return found.length === 1 && found[0] === wallet
}
function equals(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, index) => byte === b[index])
}
function encodeKey(bytes: Uint8Array): string {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
  let number = 0n
  for (const byte of bytes) number = (number << 8n) + BigInt(byte)
  let encoded = ''
  while (number) { encoded = alphabet[Number(number % 58n)] + encoded; number /= 58n }
  let zeros = 0
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++
  return '1'.repeat(zeros) + encoded
}
function eligible(accounts: unknown): Account[] {
  if (!Array.isArray(accounts)) return []
  return accounts.filter((account): account is Account => {
    try {
      return !!account && validPublicKey(account.address) &&
        account.publicKey instanceof Uint8Array && account.publicKey.length === 32 &&
        encodeKey(account.publicKey) === account.address && solana(account.chains) &&
        Array.isArray(account.features) && account.features.includes('solana:signMessage')
    } catch { return false }
  })
}
function oneAccount(wallet: StandardWallet): Account | null {
  try {
    const accounts = eligible(wallet.accounts)
    return accounts.length === 1 ? accounts[0] : null
  } catch { return null }
}
function failUnavailable(): never { throw new WalletOperationError('UNAVAILABLE') }
function failConflict(): never { throw new WalletOperationError('PROVIDER_CONFLICT') }

function createConnection(state: Registry, name: string, wallet: StandardWallet, selected: Account): StandardConnection {
  // Pin the registered wallet and the selected account's key
  const address = selected.address
  const key = Uint8Array.from(selected.publicKey)
  const subscriptions = new Map<Listener, () => void>()
  let closed = false
  const current = () => !closed && sameWallet(state, name, wallet) ? oneAccount(wallet) : null
  function assertAccount(): Account {
    if (closed || state.sessions.get(name) !== connection || !sameWallet(state, name, wallet)) failConflict()
    const account = current()
    if (!account || account.address !== address || !equals(account.publicKey, key)) {
      throw new SyncError('The wallet account changed or disconnected. Reconnect and try again')
    }
    return account
  }
  const connection: StandardConnection = {
    get publicKey() {
      const account = current()
      return account ? { toBase58: () => account.address } : null
    },
    get isConnected() { return current() !== null },
    async disconnect() {
      closed = true
      if (state.sessions.get(name) === connection) state.sessions.delete(name)
      for (const dispose of subscriptions.values()) { try { dispose() } catch {} }
      subscriptions.clear()
      const feature = wallet.features['standard:disconnect']
      if (typeof feature?.disconnect === 'function') await feature.disconnect()
    },
    async signMessage(message) {
      assertAccount()
      const original = Uint8Array.from(message)
      // Do not open a wallet prompt if the browser cannot verify its signature
      const verify = await prepareSignatureVerifier(key)
      return state.signing.run(async () => {
        const account = assertAccount()
        const feature = wallet.features['solana:signMessage']
        if (typeof feature?.signMessage !== 'function') failUnavailable()
        const outputs = await feature.signMessage({ account, message: Uint8Array.from(original) })
        assertAccount()
        const output = Array.isArray(outputs) && outputs.length === 1 ? outputs[0] : null
        if (!output || !(output.signedMessage instanceof Uint8Array) || !equals(output.signedMessage, original) ||
            (output.signatureType !== undefined && output.signatureType !== 'ed25519')) {
          throw new WalletOperationError('SIGNING_MESSAGE_MISMATCH')
        }
        if (!(output.signature instanceof Uint8Array) || output.signature.length !== 64) {
          throw new WalletOperationError('SIGNATURE_INVALID')
        }
        const signature = Uint8Array.from(output.signature)
        await verify(original, signature)
        assertAccount()
        return signature
      })
    },
    on(event, listener) {
      if (!['accountChanged', 'disconnect'].includes(event) || subscriptions.has(listener)) return
      const feature = wallet.features['standard:events']
      const dispose = feature?.on('change', () => {
        const account = current()
        if (event === 'disconnect') { if (!account) listener() }
        else listener(account ? { toBase58: () => account.address } : null)
      })
      if (typeof dispose === 'function') subscriptions.set(listener, dispose)
    },
    off(_event, listener) {
      const dispose = subscriptions.get(listener)
      subscriptions.delete(listener)
      dispose?.()
    },
  }
  return connection
}

export function standardProviderConflict(name: string): boolean {
  try {
    const state = registries.get(window)
    return !!state && candidates(state, name).length > 1
  } catch { return false }
}
export function boundStandardProvider(name: string): StandardConnection | null {
  // Only the connection explicitly selected by the app may sign
  try { return registries.get(window)?.sessions.get(name) ?? null } catch { return null }
}
export function releaseStandardConnection(name: string): void {
  const state = registries.get(window)
  if (!state) return
  state.sessions.delete(name)
  state.attempts.set(name, (state.attempts.get(name) ?? 0) + 1)
}

export async function connectStandardWallet(options: {
  provider: string; silent?: boolean; expectedAddress?: string; signal?: AbortSignal
}): Promise<{ address: string }> {
  const name = options.provider
  if (!names.has(name)) failUnavailable()
  const state = registry()
  state.sessions.delete(name)
  const attempt = (state.attempts.get(name) ?? 0) + 1
  state.attempts.set(name, attempt)
  const check = () => {
    if (options.signal?.aborted || state.attempts.get(name) !== attempt) failUnavailable()
  }
  check()
  let found = candidates(state, name)
  // Allow time for extensions registering after the page has loaded
  for (let i = 0; !found.length && i < 20; i++) {
    await new Promise(resolve => setTimeout(resolve, 50))
    check()
    found = candidates(state, name)
  }
  if (found.length > 1) failConflict()
  if (!found.length) failUnavailable()
  const wallet = found[0]
  const connect = wallet.features['standard:connect']
  if (typeof connect?.connect !== 'function' ||
      typeof wallet.features['standard:events']?.on !== 'function' ||
      typeof wallet.features['solana:signMessage']?.signMessage !== 'function') failUnavailable()
  // Silent reconnection never becomes an interactive request
  const result = await connect.connect(options.silent ? { silent: true } : undefined)
  check()
  if (!sameWallet(state, name, wallet)) failConflict()
  const returned = eligible(result?.accounts)
  if (returned.length > 1 || eligible(wallet.accounts).length > 1) {
    throw new WalletOperationError('MULTIPLE_ACCOUNTS')
  }
  const active = oneAccount(wallet)
  if (!active || returned.length !== 1 || returned[0].address !== active.address ||
      !equals(returned[0].publicKey, active.publicKey) ||
      (options.expectedAddress !== undefined && options.expectedAddress !== active.address)) {
    throw new WalletOperationError('ACCOUNT_CHANGED')
  }
  state.sessions.set(name, createConnection(state, name, wallet, active))
  return { address: active.address }
}
