import { isUuid, SyncError, type AddressRecord } from './solventifyAddressApi.ts'
import { canonicalNetwork } from './solventifyAddressStorage.ts'

export function splitRemoteBook(records: AddressRecord[], network: string) {
  const active = 'solana-' + (canonicalNetwork(network) === 'mainnet-beta' ? 'mainnet' : canonicalNetwork(network))
  const current: AddressRecord[] = [], other: AddressRecord[] = []
  const ids = new Set<string>()
  for (const record of records) {
    if (!record || !['solana-mainnet', 'solana-devnet', 'solana-testnet'].includes(record.network) ||
        !isUuid(record.id) || ids.has(record.id.toLowerCase())) {
      throw new SyncError('The remote backup contains invalid records. Nothing was changed')
    }
    ids.add(record.id.toLowerCase())
    ;(record.network === active ? current : other).push(record)
  }
  return { current, other }
}
export function mergeRemoteBook(other: AddressRecord[], replacement: AddressRecord[]) {
  const records = [...other, ...replacement]
  if (records.length > 1000 || new Set(records.map(record => record.id.toLowerCase())).size !== records.length) {
    throw new SyncError('Combined backup exceeds the limit or has conflicting record IDs. Nothing was changed')
  }
  return records
}
