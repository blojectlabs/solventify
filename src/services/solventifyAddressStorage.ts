import { validPublicKey } from './solventifyAddressApi.ts'
import { parseLocalBook, type LocalBook } from './solventifyBookMapping.ts'

export const LEGACY_BOOK_KEY = 'solventify.addressbook.v1'
export function canonicalNetwork(network: string) {
  if (network === 'mainnet' || network === 'mainnet-beta') return 'mainnet-beta'
  if (network === 'devnet' || network === 'testnet') return network
  throw new Error('Unsupported network')
}
export const emptyBook = (): LocalBook => ({ contacts: [], enabled: false })
export function scopedBookKey(network: string, address: string) {
  if (!validPublicKey(address)) throw new Error('Invalid wallet address')
  return LEGACY_BOOK_KEY + ':' + canonicalNetwork(network) + ':' + address
}
type BookStatus = 'closed' | 'ready' | 'invalid' | 'unavailable'
export function createScopedBookStorage(storage: Pick<Storage, 'getItem' | 'setItem'>) {
  let key: string | null = null
  let raw: string | null = null
  let status: BookStatus = 'closed'
  let book = emptyBook()
  function close() { key = null; raw = null; status = 'closed'; book = emptyBook() }
  function reload(): LocalBook {
    book = emptyBook()
    if (!key) { status = 'closed'; return book }
    try { raw = storage.getItem(key) } catch { status = 'unavailable'; return book }
    try { book = raw === null ? emptyBook() : parseLocalBook(raw); status = 'ready' }
    catch { status = 'invalid' } // Preserve corrupt bytes; never overwrite them with an empty book
    return book
  }
  function open(network: string, address: string) { close(); key = scopedBookKey(network, address); return reload() }
  function current() {
    try { return key !== null && status === 'ready' && storage.getItem(key) === raw }
    catch { return false }
  }
  function write(next: LocalBook): LocalBook {
    if (!key || !current()) throw new Error('The local address book changed or is unavailable. Review it before saving')
    const validated = parseLocalBook(JSON.stringify(next))
    const nextRaw = JSON.stringify(validated)
    storage.setItem(key, nextRaw)
    raw = nextRaw
    book = validated
    return book
  }
  function legacyRaw() { try { return storage.getItem(LEGACY_BOOK_KEY) } catch { return null } }
  function canMigrate() { return current() && raw === null && legacyRaw() !== null }
  function previewLegacy() {
    const source = legacyRaw()
    if (!source) throw new Error('No legacy address book found')
    const data = JSON.parse(source)
    if (!data || !Array.isArray(data.contacts) || !data.contacts.length || data.contacts.length > 1000) throw new Error('Legacy address book is invalid or empty')
    // Copy only contacts. Generate new unique IDs; never carry allowlist permissions across accounts.
    const migrated = parseLocalBook(JSON.stringify({
      enabled: false,
      contacts: data.contacts.map((c: Record<string, unknown>) => ({
        id: globalThis.crypto.randomUUID(), label: c.label, currency: c.currency, address: c.address,
        origin: c.origin ?? '', updated: c.updated, white: false,
      })),
    }))
    return { source, key, book: migrated }
  }
  function migrate(preview: ReturnType<typeof previewLegacy>) {
    if (!canMigrate() || preview.key !== key || legacyRaw() !== preview.source) throw new Error('The address book or wallet changed. Nothing was copied')
    return write(preview.book)
  }
  return { open, close, reload, current, write, canMigrate, legacyRaw, previewLegacy, migrate,
    get key() { return key }, get status() { return status }, get book() { return book },
  }
}
