import { type AddressRecord, SyncError, validPublicKey, isUuid, plainLabel, object } from './solventifyAddressApi.ts'

export type LocalContact = { id: string; label: string; currency: string; address: string; origin: string; white: boolean; updated: string }
export type LocalBook = { contacts: LocalContact[]; enabled: boolean }
export type Assets = Record<string, { mint: string | null }>
export type Config = { network: string; assets: Assets }

function networkName(network: string): AddressRecord['network'] {
  switch (network) {
    case 'mainnet-beta': case 'mainnet': return 'solana-mainnet'
    case 'devnet': return 'solana-devnet'
    case 'testnet': return 'solana-testnet'
    default: throw new SyncError('Unsupported Solana network')
  }
}
function date(value: unknown): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new SyncError('Invalid address timestamp')
  return new Date(value).toISOString()
}
function validLocalLabel(label: unknown): label is string {
  return plainLabel(label) && label.trim().length >= 4 && label.length <= 20
}
function asset(currency: string, config: Config): { type: AddressRecord['type']; currency: string | null; mint: string | null } {
  if (currency === 'ALL') return { type: 'universal', currency: null, mint: null }
  if (currency === 'SOL') return { type: 'specific', currency, mint: null }
  const mint = Object.hasOwn(config.assets, currency) ? config.assets[currency]?.mint : null
  if (!['USDC', 'BOCE'].includes(currency) || !validPublicKey(mint)) {
    throw new SyncError('Configure the correct token mint for ' + currency + ' on the active network before syncing')
  }
  return { type: 'specific', currency, mint }
}
function checkUnique(contacts: LocalContact[]): void {
  const ids = new Set<string>()
  const addresses = new Map<string, Set<string>>()
  for (const c of contacts) {
    if (ids.has(c.id.toLowerCase())) throw new SyncError('Duplicate address record ID')
    ids.add(c.id.toLowerCase())
    const currencies = addresses.get(c.address) ?? new Set<string>()
    if (currencies.has(c.currency) || currencies.has('ALL') || (c.currency === 'ALL' && currencies.size > 0)) {
      throw new SyncError('Duplicate recipient or universal address')
    }
    currencies.add(c.currency)
    addresses.set(c.address, currencies)
  }
}
export function parseLocalBook(raw: string): LocalBook {
  let data: Record<string, unknown>
  try { data = object(JSON.parse(raw)) } catch { throw new SyncError('Local address storage is damaged. Export or repair it before syncing') }
  if (!Array.isArray(data.contacts) || typeof data.enabled !== 'boolean' || data.contacts.length > 1000) {
    throw new SyncError('Unsupported local address book')
  }
  const contacts = data.contacts.map((item): LocalContact => {
    const c = object(item)
    if (!isUuid(c.id) || !validLocalLabel(c.label) || !validPublicKey(c.address) ||
        typeof c.currency !== 'string' || !['SOL', 'USDC', 'BOCE', 'ALL'].includes(c.currency) ||
        typeof c.white !== 'boolean' || typeof c.origin !== 'string' || c.origin.length > 60 ||
        typeof c.updated !== 'string' || !Number.isFinite(Date.parse(c.updated))) {
      throw new SyncError('A local address has an invalid or unsupported field. Review it before syncing')
    }
    return { id: c.id, label: c.label, address: c.address, currency: c.currency,
      white: c.white, origin: c.origin, updated: date(c.updated) }
  })
  checkUnique(contacts)
  return { contacts, enabled: data.enabled }
}
export function encodeBook(book: LocalBook, config: Config): AddressRecord[] {
  const normalized = parseLocalBook(JSON.stringify(book))
  return normalized.contacts.map(c => ({
    id: c.id, label: c.label, address: c.address, network: networkName(config.network),
    ...asset(c.currency, config), updatedAt: c.updated,
    // Free-text origin and allowlist are local-only.
  }))
}
export function restoreBook(records: unknown[], previous: LocalBook, config: Config): LocalBook {
  if (records.length > 1000) throw new SyncError('The backup exceeds the local address limit')
  const contacts = records.map((item): LocalContact => {
    const c = object(item)
    if (!isUuid(c.id) || !validLocalLabel(c.label) || !validPublicKey(c.address) ||
        c.network !== networkName(config.network)) {
      throw new SyncError('This backup contains an invalid or unsupported address or a different network. Local data was not changed')
    }
    const currency = c.type === 'universal' ? 'ALL' : c.currency
    if (typeof currency !== 'string') throw new SyncError('Unsupported backup currency')
    const expected = asset(currency, config)
    if (c.type !== expected.type || c.currency !== expected.currency || c.mint !== expected.mint) {
      throw new SyncError('The backup token configuration does not match this network')
    }
    // Never import allowlist permissions from the server. Preserve only local exact matches.
    const match = previous.contacts.find(old => old.address === c.address && old.currency === currency)
    const updated = date(c.updatedAt ?? c.createdAt ?? new Date().toISOString())
    return { id: c.id, label: c.label, address: c.address, currency,
      white: match?.white === true, origin: match?.origin ?? '', updated }
  })
  checkUnique(contacts)
  return { contacts, enabled: previous.enabled }
}
