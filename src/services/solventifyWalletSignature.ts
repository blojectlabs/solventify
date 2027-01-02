import { WalletOperationError } from './solventifyWalletErrors.ts'

const SIGNING_TIMEOUT_MS = 120_000

// Use the browser's Ed25519 implementation, with no remote verification or fallback
export async function prepareSignatureVerifier(publicKey: Uint8Array) {
  try {
    const subtle = globalThis.crypto?.subtle
    if (!subtle || publicKey.length !== 32) throw new Error()
    const key = await subtle.importKey('raw', Uint8Array.from(publicKey), 'Ed25519', false, ['verify'])
    return async (message: Uint8Array, signature: Uint8Array): Promise<void> => {
      if (signature.length !== 64) throw new WalletOperationError('SIGNATURE_INVALID')
      let valid: boolean
      try {
        valid = await subtle.verify('Ed25519', key, Uint8Array.from(signature), Uint8Array.from(message))
      } catch {
        throw new WalletOperationError('SIGNATURE_VERIFICATION_UNAVAILABLE')
      }
      if (!valid) throw new WalletOperationError('SIGNATURE_INVALID')
    }
  } catch {
    throw new WalletOperationError('SIGNATURE_VERIFICATION_UNAVAILABLE')
  }
}

// One in-flight signature per page, including across wallet switches
export function createSigningGuard(timeoutMs = SIGNING_TIMEOUT_MS) {
  let pending = false
  return {
    async run<T>(work: () => Promise<T>): Promise<T> {
      if (pending) throw new WalletOperationError('PENDING')
      pending = true
      const expires = Date.now() + timeoutMs
      // Only the actual settlement releases the lock, not the UI timeout
      const operation = (async () => {
        try { return await work() }
        finally { pending = false }
      })()
      let timer: ReturnType<typeof setTimeout> | undefined
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new WalletOperationError('SIGNING_TIMEOUT')), timeoutMs)
      })
      try {
        const result = await Promise.race([operation, deadline])
        if (Date.now() >= expires) throw new WalletOperationError('SIGNING_TIMEOUT')
        return result
      }
      finally { if (timer !== undefined) clearTimeout(timer) }
    },
  }
}
