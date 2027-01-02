export type WalletIssue = 'REJECTED' | 'PENDING' | 'UNAUTHORIZED' | 'OFFLINE' | 'UNAVAILABLE' | 'TIMEOUT' | 'ACCOUNT_CHANGED' | 'DISCONNECTED' | 'PROVIDER_CONFLICT' | 'MULTIPLE_ACCOUNTS' | 'SIGNATURE_INVALID' | 'SIGNING_MESSAGE_MISMATCH' | 'SIGNATURE_VERIFICATION_UNAVAILABLE' | 'SIGNING_TIMEOUT' | 'UNKNOWN'

const messages: Record<WalletIssue, string> = {
  REJECTED: 'You declined the wallet request. No new operation was authorized',
  PENDING: 'A wallet request is already open. Review it in your wallet before trying again',
  UNAUTHORIZED: 'Reconnect and authorize Solventify in your wallet',
  OFFLINE: 'Check your Internet connection and try again',
  UNAVAILABLE: 'The wallet extension is unavailable. Unlock or open the wallet and reconnect',
  TIMEOUT: 'The wallet did not respond in time. Check its approval window before retrying',
  ACCOUNT_CHANGED: 'The active wallet account changed. Reconnect to continue',
  DISCONNECTED: 'Your wallet connection was lost. Reconnect to continue',
  PROVIDER_CONFLICT: 'Wallet provider conflict. Reconnect the selected wallet before continuing',
  MULTIPLE_ACCOUNTS: 'Select a single Solana account in your wallet and reconnect',
  SIGNATURE_INVALID: 'Wallet verification failed. The signature does not match your connected wallet. Reject unexpected requests and reconnect',
  SIGNING_MESSAGE_MISMATCH: 'The wallet did not sign the exact Solventify authentication message',
  SIGNATURE_VERIFICATION_UNAVAILABLE: 'Secure signature verification is unavailable. Use an updated browser on HTTPS or localhost',
  SIGNING_TIMEOUT: 'The signing request timed out. Close or reject the pending request in your wallet before retrying. Refresh only after closing it if the wallet does not respond',
  UNKNOWN: 'The wallet could not complete the request. Check the extension and try again',
}
export function walletIssue(code: WalletIssue) {
  return { code, message: messages[code], type: code === 'REJECTED' ? 'info' as const : 'warning' as const }
}
export class WalletOperationError extends Error {
  readonly code: WalletIssue
  constructor(code: WalletIssue) { super(messages[code]); this.code = code; this.name = 'WalletOperationError' }
}

// Normalize known codes; never display or persist extension error text or data
export function normalizeWalletError(error: unknown, online = true) {
  if (error instanceof WalletOperationError) return walletIssue(error.code)
  let code: unknown
  try { if (error && typeof error === 'object') code = (error as { code?: unknown }).code } catch { /* Untrusted provider object */ }
  if (code === 4001 || code === '4001' || code === 'USER_REJECTED') return walletIssue('REJECTED')
  if (code === -32002 || code === '-32002') return walletIssue('PENDING')
  if (code === 4100 || code === '4100') return walletIssue('UNAUTHORIZED')
  if (code === 4900 || code === '4900') return walletIssue('DISCONNECTED')
  if (!online) return walletIssue('OFFLINE')
  return walletIssue('UNKNOWN')
}
