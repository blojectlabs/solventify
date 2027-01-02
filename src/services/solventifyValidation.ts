import { validPublicKey } from './solventifyAddressApi.ts'

export type FieldErrors = Record<string, string>
export type Rule = (value: unknown) => string

export const required = (label: string): Rule => value =>
  typeof value !== 'string' || !value.trim() ? label + ' is required' : ''

export const textLength = (label: string, min: number, max: number): Rule => value => {
  if (typeof value !== 'string') return label + ' must be text'
  const length = value.trim().length
  if (length < min) return label + ' must contain at least ' + min + ' characters'
  if (length > max) return label + ' must contain no more than ' + max + ' characters'
  return ''
}

export const plainText = (label: string): Rule => value =>
  typeof value !== 'string' || /[<>\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value)
    ? 'Use plain-text ' + label.toLowerCase() + ' without markup or control characters' : ''

export const accepted = (label: string): Rule => value => value === true ? '' : label + ' must be accepted'

export const emailAddress: Rule = value =>
  typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
    ? '' : 'Enter a valid email address'

export const matches = (other: unknown, message: string): Rule => value => value === other ? '' : message

export const oneOf = (values: readonly string[], message: string): Rule => value =>
  typeof value === 'string' && values.includes(value) ? '' : message

export const solanaAddress: Rule = value =>
  typeof value === 'string' && validPublicKey(value.trim())
    ? '' : 'Enter a valid public Solana address'

export function firstError(value: unknown, ...rules: Rule[]): string {
  for (const rule of rules) {
    const error = rule(value)
    if (error) return error
  }
  return ''
}

type Recipient = { id?: string | null; label: unknown; currency: unknown; address: unknown; origin: unknown }
type Existing = { id?: string | null; currency: string; address: string }
type AddressRules = {
  currencies: readonly string[]
  originRequired?: boolean
  knownMints?: readonly string[]
}

// Recipient addresses are not mint addresses. No RPC calls are required to save a contact.
export function validateAddressFields(entry: Recipient, existing: readonly Existing[], options: AddressRules): FieldErrors {
  const errors: FieldErrors = {}
  const labelError = firstError(entry.label, required('Address label'), plainText('Address label'), textLength('Address label', 4, 20))
  if (labelError) errors.label = labelError

  const currencyError = firstError(entry.currency, oneOf(options.currencies, 'Select a valid Solana currency'))
  if (currencyError) errors.currency = currencyError

  const addressError = firstError(entry.address, required('Public address'), solanaAddress)
  if (addressError) errors.address = addressError
  else {
    const address = (entry.address as string).trim()
    if (options.knownMints?.includes(address)) {
      errors.address = 'Enter the recipient address, not the token mint address'
    } else if (!currencyError && existing.some(c =>
      (entry.id == null || c.id !== entry.id) && c.address === address &&
      (c.currency === entry.currency || c.currency === 'ALL' || entry.currency === 'ALL')
    )) {
      errors.address = 'This address is already saved for this currency or as a universal address'
    }
  }

  const originRules = [
    ...(options.originRequired ? [required('Origin')] : []),
    plainText('Origin'), textLength('Origin', 0, 60)
  ]
  const originError = firstError(entry.origin, ...originRules)
  if (originError) errors.origin = originError
  return errors
}
