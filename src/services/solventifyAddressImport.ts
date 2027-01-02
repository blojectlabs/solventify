import { validateAddressFields } from './solventifyValidation.ts'
import { parseLocalBook, type LocalBook, type LocalContact } from './solventifyBookMapping.ts'

export const BOOK_FILE_BYTES = 524288
export const BOOK_MAX_CONTACTS = 1000
type ImportConfig = { network: string; currencies: readonly string[]; knownMints?: readonly string[] }
type Candidate = Pick<LocalContact, 'label' | 'currency' | 'address' | 'origin'>
type Status = 'new' | 'duplicate' | 'conflict' | 'invalid' | 'limit'
export type ImportRow = {
  row: number
  status: Status
  reason: string
  entry?: Candidate
  existing?: LocalContact
  canUpdate?: boolean
  earlierRow?: number
}
export type ImportPlan = {
  rows: ImportRow[]
  counts: Record<Status, number>
  snapshot: string
  network: string
}

export function validImportNetwork(value: unknown, network: string): boolean {
  // Legacy files without a cluster are explicitly imported into the active cluster.
  if (value === undefined || value === null || value === '') return true
  if (typeof value !== 'string') return false
  const current = network.toLowerCase()
  const clusters = current === 'mainnet-beta' || current === 'mainnet' ? ['mainnet', 'mainnet-beta'] : [current]
  return ['solana', ...clusters.flatMap(cluster => [cluster, 'solana-' + cluster, 'solana - ' + cluster])]
    .includes(value.trim().toLowerCase())
}

function parseCsv(source: string): unknown[] {
  const rows: string[][] = []
  let row: string[] = [], value = '', quoted = false, afterQuote = false
  const field = () => { row.push(value); value = ''; afterQuote = false }
  const line = () => {
    field()
    if (row.some(cell => cell.trim())) rows.push(row)
    row = []
    if (rows.length > BOOK_MAX_CONTACTS + 1) throw Error('The CSV exceeds the address limit')
  }
  for (let i = 0; i < source.length; i++) {
    const c = source[i]
    if (quoted) {
      if (c === '"') {
        if (source[i + 1] === '"') { value += '"'; i++ }
        else { quoted = false; afterQuote = true }
      } else value += c
      continue
    }
    if (afterQuote && ![',', '\r', '\n'].includes(c)) throw Error('Invalid CSV quoting')
    if (c === '"') {
      if (value.length || afterQuote) throw Error('Invalid CSV quoting')
      quoted = true
    } else if (c === ',') field()
    else if (c === '\r' || c === '\n') {
      if (c === '\r' && source[i + 1] === '\n') i++
      line()
    } else value += c
  }
  if (quoted) throw Error('Unclosed quote in CSV')
  if (row.length || value || afterQuote) line()
  if (!rows.length) throw Error('The CSV is empty')
  const header = rows.shift()!.map(cell => cell.trim().toLowerCase())
  if (new Set(header).size !== header.length || !['label', 'currency', 'address'].every(name => header.includes(name))) {
    throw Error('CSV requires Label, Currency and Address columns')
  }
  const col = (name: string) => header.indexOf(name)
  // Structural quoting errors reject the file. Individual malformed rows can be skipped.
  return rows.map(cells => cells.length !== header.length ? null : ({
    label: cells[col('label')], currency: cells[col('currency')], address: cells[col('address')],
    network: cells[col('network')], origin: cells[col('origin')]
  }))
}

export function parseAddressImport(text: string, format: string, network: string): unknown[] {
  const source = text.replace(/^\uFEFF/, '')
  if (format === 'csv') return parseCsv(source)
  if (format !== 'json') throw Error('Select an import format first')
  let value: unknown
  try { value = JSON.parse(source) } catch { throw Error('Invalid JSON address book') }
  if (Array.isArray(value)) return value
  if (!value || typeof value !== 'object') throw Error('Unsupported address book JSON format')
  const envelope = value as Record<string, unknown>
  if (envelope.schemaVersion !== 1 || !Array.isArray(envelope.addresses)) throw Error('Unsupported address book JSON format')
  if (!validImportNetwork(envelope.network, network)) throw Error('The file belongs to a different or unsupported network')
  return envelope.addresses
}

function normalize(item: unknown, config: ImportConfig): Candidate | string {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return 'Invalid record or inconsistent CSV columns'
  const data = item as Record<string, unknown>
  if (!validImportNetwork(data.network, config.network)) return 'Address belongs to a different or unsupported network'
  if (typeof data.label !== 'string' || typeof data.address !== 'string' ||
      (data.origin != null && typeof data.origin !== 'string')) return 'Label, address or origin has an invalid type'
  const rawCurrency = typeof data.currency === 'string' ? data.currency.trim().toUpperCase() : null
  const currency = rawCurrency === 'UNIVERSAL' ? 'ALL' : rawCurrency
  let resolvedCurrency: string | null = currency
  if (data.type === 'universal' && data.currency === null) resolvedCurrency = 'ALL'
  if ((data.type !== undefined && data.type !== 'specific' && data.type !== 'universal') ||
      (data.type === 'universal' && resolvedCurrency !== 'ALL') ||
      (data.type === 'specific' && resolvedCurrency === 'ALL')) return 'Address type and currency are inconsistent'
  const candidate = { label: data.label, address: data.address, currency: resolvedCurrency, origin: data.origin ?? '' }
  const errors = validateAddressFields(candidate, [], { currencies: config.currencies, knownMints: config.knownMints })
  const reason = Object.values(errors).join(' ')
  if (reason || resolvedCurrency === null) return reason || 'Select a valid Solana currency'
  return { label: data.label.trim(), address: data.address.trim(), currency: resolvedCurrency, origin: (data.origin ?? '').trim() }
}

export function updatedContactDetails(existing: LocalContact, entry: Candidate) {
  // Blank imported origins never erase existing metadata.
  return { label: entry.label, origin: entry.origin || existing.origin }
}

export function planAddressImport(records: unknown[], current: LocalBook, config: ImportConfig): ImportPlan {
  if (!Array.isArray(records) || records.length < 1 || records.length > BOOK_MAX_CONTACTS) {
    throw Error('Import between 1 and 1000 addresses')
  }
  const snapshot = JSON.stringify(current)
  const saved = parseLocalBook(snapshot)
  const existing = new Map<string, LocalContact[]>()
  for (const contact of saved.contacts) {
    const group = existing.get(contact.address) ?? []
    group.push(contact)
    existing.set(contact.address, group)
  }
  const seen = new Map<string, number>()
  const rows: ImportRow[] = records.map((record, index) => {
    const row = index + 1
    const entry = normalize(record, config)
    if (typeof entry === 'string') return { row, status: 'invalid', reason: entry }
    const key = entry.address + '|' + entry.currency
    const earlierRow = seen.get(key)
    if (earlierRow !== undefined) return { row, entry, status: 'duplicate', earlierRow,
      reason: 'Repeated in the file. First occurrence: row ' + earlierRow + '' }
    seen.set(key, row)

    const group = existing.get(entry.address) ?? []
    const exact = group.find(c => c.currency === entry.currency)
    if (exact) {
      const details = updatedContactDetails(exact, entry)
      const canUpdate = details.label !== exact.label || details.origin !== exact.origin
      return { row, entry, existing: exact, status: 'duplicate', canUpdate,
        reason: canUpdate ? 'Already saved. Review the imported details before updating' : 'Already saved. No details need updating' }
    }
    if (group.some(c => c.currency === 'ALL' || entry.currency === 'ALL')) {
      return { row, entry, status: 'conflict', reason: 'Overlaps an existing universal or currency-specific address. Existing scope retained' }
    }
    return { row, entry, status: 'new', reason: 'Ready to add' }
  })

  // Do not arbitrarily broaden scope when a new universal and specific record conflict within a file.
  const proposed = new Map<string, ImportRow[]>()
  for (const row of rows) if (row.status === 'new' && row.entry) {
    const group = proposed.get(row.entry.address) ?? []
    group.push(row)
    proposed.set(row.entry.address, group)
  }
  for (const group of proposed.values()) {
    if (group.length > 1 && group.some(row => row.entry?.currency === 'ALL')) {
      for (const row of group) {
        row.status = 'conflict'
        row.reason = 'Universal and currency-specific records overlap in this file. Resolve the scope and import again'
      }
    }
  }

  let available = BOOK_MAX_CONTACTS - saved.contacts.length
  const counts: Record<Status, number> = { new: 0, duplicate: 0, conflict: 0, invalid: 0, limit: 0 }
  for (const row of rows) {
    if (row.status === 'new' && available-- <= 0) {
      row.status = 'limit'
      row.reason = 'The address book is full. Free space and import this record again'
    }
    counts[row.status]++
  }
  return { rows, counts, snapshot, network: config.network }
}

// No mutation occurs until the caller commits the returned book through scoped storage.
export function applyAddressImport(plan: ImportPlan, current: LocalBook, selectedUpdates: readonly number[],
  network: string, createId: () => string = () => crypto.randomUUID(), now = new Date().toISOString()) {
  if (network !== plan.network || JSON.stringify(current) !== plan.snapshot) throw Error('The address book changed. Review the file again')
  const selected = new Set(selectedUpdates)
  const eligible = new Map(plan.rows.filter(row => row.status === 'duplicate' && row.canUpdate && row.existing && row.entry).map(row => [row.row, row]))
  if ([...selected].some(row => !eligible.has(row))) throw Error('Invalid duplicate selection')
  const updates = new Map<string, ReturnType<typeof updatedContactDetails>>()
  for (const number of selected) {
    const row = eligible.get(number)!
    updates.set(row.existing!.id, updatedContactDetails(row.existing!, row.entry!))
  }
  const added: LocalContact[] = plan.rows.filter(row => row.status === 'new').map(row => ({
    ...row.entry!, id: createId(), white: false, updated: now
  }))
  const contacts = current.contacts.map(contact => {
    const details = updates.get(contact.id)
    return details ? { ...contact, ...details, updated: now } : { ...contact }
  })
  const result = parseLocalBook(JSON.stringify({ contacts: [...added, ...contacts], enabled: current.enabled }))
  return { book: result, added: added.length, updated: updates.size, skipped: plan.rows.length - added.length - updates.size }
}
