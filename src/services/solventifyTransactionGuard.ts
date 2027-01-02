import { validPublicKey } from './solventifyAddressApi.ts'
import type { LocalBook } from './solventifyBookMapping.ts'
const U64_MAX = (1n << 64n) - 1n
export type TransferEntry = { asset: string; address: string; amount: string }
type Assets = Record<string, { decimals: number; mint: string | null; native: boolean }>
export type ReviewContext = {
  provider: string | null; address: string | null; network: string; epoch: number
  bookKey: string | null; bookCurrent: boolean; book: LocalBook
  online: boolean; rpcVerified: boolean; balances: Record<string, bigint | null>
  assets: Assets; maxRows: number; parseUnits: (input: string, asset: string) => bigint | null
}
function compatible(currency: string, asset: string) { return currency === 'ALL' || currency === asset }
export function inspectTransfer(entries: TransferEntry[], context: ReviewContext) {
  const errors: string[] = [], blockers: string[] = []
  const newRecipients = new Set<string>(), seen = new Set<string>(), mints = new Map<string, string>(), totals: Record<string, bigint> = Object.create(null)
  if (!entries.length || entries.length > context.maxRows) errors.push('Check the number of transfer rows')
  for (const [i, entry] of entries.entries()) {
    const prefix = 'Row ' + (i + 1) + ': '
    const asset = Object.hasOwn(context.assets, entry.asset) ? context.assets[entry.asset] : null
    if (!asset) { errors.push(prefix + 'select a valid asset'); continue }
    if (!validPublicKey(entry.address)) { errors.push(prefix + 'enter a valid Solana address'); continue }
    const pair = entry.asset + '|' + entry.address
    if (seen.has(pair)) errors.push(prefix + 'duplicate asset and address. Combine the amounts')
    seen.add(pair)
    const amount = context.parseUnits(entry.amount, entry.asset)
    if (amount === null || amount <= 0n || amount > U64_MAX) { errors.push(prefix + 'enter a valid positive amount'); continue }
    const matching = context.book.contacts.filter(c => c.address === entry.address && compatible(c.currency, entry.asset))
    if (!matching.length) newRecipients.add(entry.address)
    if (context.book.enabled && !matching.some(c => c.white)) errors.push(prefix + 'recipient is not allowed for this asset')
    if (asset.native !== (entry.asset === 'SOL') || (asset.native && asset.mint !== null)) blockers.push('The asset configuration is inconsistent')
    if (!asset.native) {
      if (!validPublicKey(asset.mint)) blockers.push('Configure the verified ' + entry.asset + ' mint for this network')
      else {
        const previous = mints.get(asset.mint)
        if (previous && previous !== entry.asset) blockers.push('Multiple asset symbols use the same token mint')
        mints.set(asset.mint, entry.asset)
      }
    }
    totals[entry.asset] = (totals[entry.asset] ?? 0n) + amount
    if (totals[entry.asset] > U64_MAX) errors.push('Total ' + entry.asset + ' exceeds the supported amount')
  }
  if (!validPublicKey(context.address) || !context.provider) blockers.push('Connect a verified wallet')
  if (!context.bookKey || !context.bookCurrent) blockers.push('The current wallet address book must be available and up to date')
  if (!context.online) blockers.push('The browser is offline')
  if (!context.rpcVerified) blockers.push('Verify the Solana RPC and network')
  for (const [asset, amount] of Object.entries(totals)) {
    const balance = context.balances[asset]
    if (typeof balance !== 'bigint') blockers.push('Available ' + asset + ' balance has not been verified')
    else if (balance < amount) errors.push('Total ' + asset + ' exceeds the available balance')
  }
  if (typeof context.balances.SOL !== 'bigint' || context.balances.SOL <= (totals.SOL ?? 0n)) blockers.push('Verify sufficient SOL for network fees and account creation')
  return { errors, blockers: [...new Set(blockers)], totals, newRecipients: [...newRecipients] }
}
// Bind the review to exact draft, account, network and allowlist. Not a signature authorization.
export function reviewFingerprint(entries: TransferEntry[], context: ReviewContext) {
  return JSON.stringify([context.provider, context.address, context.network, context.epoch, context.bookKey, context.book,
    entries.map(e => [e.asset, e.address, e.amount])])
}
export function createTransactionGuard(lifetimeMs: number) {
  let review: { fingerprint: string; expiresAt: number } | null = null
  return {
    inspect: inspectTransfer,
    prepare(entries: TransferEntry[], context: ReviewContext) {
      const result = inspectTransfer(entries, context)
      review = result.errors.length ? null : { fingerprint: reviewFingerprint(entries, context), expiresAt: Date.now() + lifetimeMs }
      return result
    },
    invalidate() { review = null },
    verify(entries: TransferEntry[], context: ReviewContext) {
      const result = inspectTransfer(entries, context)
      if (!review || Date.now() >= review.expiresAt || review.fingerprint !== reviewFingerprint(entries, context)) {
        return { ...result, valid: false, canSubmit: false, reason: 'The review expired or its details changed. Review the transfer again' }
      }
      // An actual transaction still requires fresh fee calculation, exact-message simulation and signature
      return { ...result, valid: result.errors.length === 0 && result.blockers.length === 0, canSubmit: false, reason: '' }
    },
  }
}
