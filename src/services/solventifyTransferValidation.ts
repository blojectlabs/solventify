import { APP_CONFIG } from '../config/app.ts'
import { units, normalizeAmountDraft, amountModelValue, amountString } from '../domain/amounts.ts'
import { firstError, required, solanaAddress, type FieldErrors } from './solventifyValidation.ts'

export const MAX_BASE_UNITS = (1n << 64n) - 1n

type Row = {
  asset: string
  address: string
  amount: string
  assetField: string
  addressField: string
  amountField: string
  rejectedAmount?: string
}
type Asset = { decimals: number; mint: string | null; native: boolean }
type Context = {
  assets: Readonly<Record<string, Asset>>
  balances: Readonly<Record<string, bigint | null>>
  book: { enabled: boolean; contacts: readonly { address: string; currency: string; white: boolean }[] }
  sharedRecipient: boolean
}

const configuredAsset = (asset: string) => Object.hasOwn(APP_CONFIG.assets, asset)
  ? APP_CONFIG.assets[asset as keyof typeof APP_CONFIG.assets] : null

function decimalMessage(asset: string) {
  const config = configuredAsset(asset)
  return config ? 'Use a number with up to ' + config.decimals + ' decimal places' : 'Select a valid asset'
}

// Keep the accepted input model and the exact amount in integer base units.
export function validateAmountEdit(raw: unknown, asset: string, cap: bigint | null, previous: string) {
  const text = normalizeAmountDraft(raw, asset)
  if (text === null) return { error: decimalMessage(asset) } as const
  const model = amountModelValue(text)
  const value = model === '' ? 0n : units(model, asset)
  if (value === null) return { error: decimalMessage(asset) } as const
  if (value > MAX_BASE_UNITS) return { error: 'Amount exceeds the supported limit' } as const
  const oldValue = units(previous, asset) ?? 0n
  // Permit reductions if the balance fell since entry, even before the field is fully corrected.
  if (cap !== null && value > cap && !(oldValue > cap && value < oldValue)) {
    return { error: 'Available: ' + amountString(cap, asset) + ' ' + asset + '' } as const
  }
  return { text, model } as const
}

export function transferAmountError(amount: string, asset: string): string {
  const missing = required('Amount')(amount)
  if (missing) return missing
  const n = units(amount, asset)
  if (n === null) return decimalMessage(asset)
  if (n <= 0n) return 'Amount must be greater than zero'
  if (n > MAX_BASE_UNITS) return 'Amount exceeds the supported limit'
  return ''
}

// Presentation errors use stable field names; the transaction guard remains authoritative.
export function validateTransferFields(rows: readonly Row[], context: Context): FieldErrors {
  const errors: FieldErrors = {}
  const seen = new Set<string>()
  const totals = new Map<string, bigint>()
  const amounts = new Map<string, Row[]>()
  const mints = new Set(Object.values(context.assets).map(asset => asset.mint).filter(Boolean))
  for (const row of rows) {
    const validAsset = Object.hasOwn(context.assets, row.asset) && configuredAsset(row.asset)
    if (!validAsset) errors[row.assetField] = 'Select a valid asset'

    const address = row.address.trim()
    const addressError = firstError(address, required('Solana address'), solanaAddress)
    if (addressError) errors[row.addressField] = addressError
    else if (mints.has(address)) errors[row.addressField] = 'Enter the recipient address, not a token mint'
    else if (validAsset) {
      const pair = row.asset + '|' + address
      if (seen.has(pair)) {
        const field = context.sharedRecipient ? row.assetField : row.addressField
        errors[field] ||= 'Duplicate asset and recipient. Combine the amounts'
      }
      seen.add(pair)
      if (context.book.enabled && !context.book.contacts.some(c =>
        c.address === address && c.white && (c.currency === row.asset || c.currency === 'ALL')
      )) {
        errors[row.addressField] ||= 'Recipient is not allowed for ' + row.asset + ''
      }
    }
    if (!validAsset) continue

    const amountError = transferAmountError(row.amount, row.asset)
    // Never silently review the previous accepted value after a rejected edit.
    if (row.rejectedAmount) errors[row.amountField] = row.rejectedAmount
    else if (amountError) errors[row.amountField] = amountError
    if (!amountError) {
      const amount = units(row.amount, row.asset)!
      totals.set(row.asset, (totals.get(row.asset) ?? 0n) + amount)
      const group = amounts.get(row.asset) ?? []
      group.push(row)
      amounts.set(row.asset, group)
    }
  }

  for (const [asset, total] of totals) {
    const balance = Object.hasOwn(context.balances, asset) ? context.balances[asset] : null
    const error = total > MAX_BASE_UNITS ? 'Total ' + asset + ' exceeds the supported limit'
      : typeof balance === 'bigint' && total > balance
        ? 'Total ' + asset + ' exceeds the available balance' : ''
    if (error) for (const row of amounts.get(asset) ?? []) errors[row.amountField] ||= error
  }
  return errors
}
