export type AddressRecord = {
  id: string
  label: string
  address: string
  network: 'solana-mainnet' | 'solana-devnet' | 'solana-testnet'
  type: 'universal' | 'specific'
  currency: string | null
  mint: string | null
  origin?: 'manual' | 'imported'
  createdAt?: string
  updatedAt?: string
}
export type Revision = { revision: number }
export type RemoteBook = Revision & { schemaVersion: 1; updatedAt: string; addresses: AddressRecord[] }
export type RemoteState = { exists: false; revision: number } | { exists: true; book: RemoteBook; revision: number }
export type WalletSigner = {
  address: string
  assertCurrent: () => void | Promise<void>
  signMessage: (message: Uint8Array) => Promise<Uint8Array>
}
export type SyncErrorCode = 'SIGNING_SESSION_MISMATCH'

export class SyncError extends Error {
  readonly status: number
  readonly code?: SyncErrorCode
  constructor(message: string, status = 0, code?: SyncErrorCode) {
    super(message)
    this.name = 'SyncError'
    this.status = status
    this.code = code
  }
}

const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
export function validPublicKey(value: unknown): value is string {
  if (typeof value !== 'string' || (value.length < 32 || value.length > 44 || /[^1-9A-HJ-NP-Za-km-z]/.test(value))) return false
  let n = 0n
  for (const c of value) n = n * 58n + BigInt(alphabet.indexOf(c))
  let bytes = 0
  while (n > 0n) { bytes++; n >>= 8n }
  return bytes + (value.match(/^1*/)?.[0].length ?? 0) === 32
}
export function isRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 9007199254740990
}
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SyncError('Invalid response from the API')
  return value as Record<string, unknown>
}
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}
export function plainLabel(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && [...value].length <= 100 &&
    !/[<>\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value)
}

export function apiBase(raw: string): URL {
  let url: URL
  try { url = new URL(raw) } catch { throw new SyncError('Configure VITE_API_URL first') }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (!(url.protocol === 'https:' || (local && url.protocol === 'http:')) ||
    url.username || url.password || url.search || url.hash ||
    url.pathname.replace(/\/$/, '') !== '/api/v1') {
    throw new SyncError('The API URL must use HTTPS (or local HTTP) and end in /api/v1')
  }
  return url
}

export function validateChallenge(raw: unknown, wallet: string, frontendOrigin: string, apiOrigin: string, now = Date.now()) {
  const data = object(raw)
  if (!isUuid(data.challengeId) || typeof data.message !== 'string' ||
    typeof data.expiresAt !== 'string' || data.message.length > 2048) {
    throw new SyncError('Invalid wallet authentication challenge')
  }
  const lines = data.message.split('\n')
  // Authentication message must match the Laravel contract exactly
  const fixed = [
    'Solventify Address Book — Wallet Authentication',
    'Sign this message only to access your optional encrypted remote backup.',
    'This is not a blockchain transaction and does not authorize token transfers.',
    '',
    'Wallet: ' + wallet,
    'Application: ' + frontendOrigin,
    'API audience: ' + apiOrigin,
    'Purpose: address-book:sync',
    'Challenge: ' + data.challengeId,
  ]
  const issuedAt = Date.parse(lines[10]?.slice('Issued at: '.length) ?? '')
  const expiresAt = Date.parse(data.expiresAt)
  if (lines.length !== 12 || !fixed.every((line, i) => lines[i] === line) ||
    !/^Nonce: [a-f0-9]{64}$/.test(lines[9] ?? '') ||
    !lines[10]?.startsWith('Issued at: ') ||
    lines[11] !== 'Expires at: ' + data.expiresAt ||
    !Number.isFinite(issuedAt) || !Number.isFinite(expiresAt) ||
    issuedAt > now + 60_000 || expiresAt <= now || expiresAt <= issuedAt ||
    expiresAt - issuedAt > 180_000) {
    throw new SyncError('The signing message does not match this Solventify session', 0, 'SIGNING_SESSION_MISMATCH')
  }
  return { challengeId: data.challengeId, message: data.message, expiresAt }
}

export function signatureBase64(bytes: Uint8Array): string {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 64) throw new SyncError('The wallet did not return a 64-byte signature')
  return btoa(String.fromCharCode(...bytes))
}

const descriptions: Record<number, string> = {
  400: 'Invalid request',
  401: 'Wallet authentication expired or was rejected. Try again',
  403: 'This wallet is not authorized',
  409: 'Another device changed the backup. Review it again before retrying',
  413: 'The address book exceeds the size limit',
  415: 'Unsupported request format',
  422: 'The API rejected one or more address fields',
  429: 'Too many requests. Wait before trying again',
}
export class AddressBookApi {
  private readonly base: URL
  private token: string | null = null
  private readonly signer: WalletSigner
  private readonly frontendOrigin: string
  private readonly transport: typeof fetch
  constructor(url: string, signer: WalletSigner, frontendOrigin: string, transport: typeof fetch = fetch) {
    this.base = apiBase(url)
    this.signer = signer
    this.frontendOrigin = frontendOrigin
    this.transport = transport
  }

  private async request(path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', body?: object,
    authorized = true, accepted: number[] = [200]): Promise<{ status: number; data: unknown }> {
    if (authorized && !this.token) throw new SyncError('Authenticate the wallet first')
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (authorized) headers.Authorization = 'Bearer ' + this.token
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const serialized = body === undefined ? undefined : JSON.stringify(body)
    if (serialized && new TextEncoder().encode(serialized).length > 524288) throw new SyncError(descriptions[413], 413)
    let response: Response
    try {
      response = await this.transport(this.base.href.replace(/\/$/, '') + path, {
        method, headers, ...(serialized === undefined ? {} : { body: serialized }),
        cache: 'no-store', credentials: 'omit', redirect: 'error',
        referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000),
      })
    } catch { throw new SyncError('Unable to reach the API. Check the connection and retry') }
    if (!accepted.includes(response.status)) {
      throw new SyncError(descriptions[response.status] ?? 'The API could not complete the request', response.status)
    }
    try { return { status: response.status, data: await response.json() } }
    catch { throw new SyncError('The API did not return valid JSON') }
  }

  async authenticate(): Promise<void> {
    await this.signer.assertCurrent()
    if (!validPublicKey(this.signer.address)) throw new SyncError('Invalid wallet address')
    const issued = await this.request('/auth/challenge', 'POST', { wallet: this.signer.address }, false)
    const challenge = validateChallenge(issued.data, this.signer.address, this.frontendOrigin, this.base.origin)
    await this.signer.assertCurrent()
    const signed = await this.signer.signMessage(new TextEncoder().encode(challenge.message))
    await this.signer.assertCurrent()
    if (Date.now() >= challenge.expiresAt) throw new SyncError('The signing challenge expired. Try again')
    const verified = object((await this.request('/auth/verify', 'POST', {
      challengeId: challenge.challengeId, signature: signatureBase64(signed),
    }, false)).data)
    // Retain the token temporarily so a failed account check can still revoke it.
    if (typeof verified.accessToken === 'string' && verified.accessToken.length > 0 &&
      verified.accessToken.length < 512 && !/\s/.test(verified.accessToken)) this.token = verified.accessToken
    if (!this.token || verified.wallet !== this.signer.address || verified.tokenType !== 'Bearer' ||
      typeof verified.expiresAt !== 'string' || !(Date.parse(verified.expiresAt) > Date.now())) {
      throw new SyncError('Invalid wallet authentication response')
    }
    await this.signer.assertCurrent()
  }

  async read(): Promise<RemoteState> {
    await this.signer.assertCurrent()
    const result = await this.request('/address-book', 'GET', undefined, true, [200, 404])
    const data = object(result.data)
    await this.signer.assertCurrent()
    if (!isRevision(data.revision)) throw new SyncError('Invalid backup revision')
    if (result.status === 404) {
      if (data.code !== 'NO_BACKUP') throw new SyncError('Invalid backup response')
      return { exists: false, revision: data.revision }
    }
    if (data.schemaVersion !== 1 || typeof data.updatedAt !== 'string' ||
      !Number.isFinite(Date.parse(data.updatedAt)) || !Array.isArray(data.addresses) || data.addresses.length > 1000) {
      throw new SyncError('Unsupported backup format')
    }
    return { exists: true, revision: data.revision, book: data as unknown as RemoteBook }
  }

  async save(baseRevision: number, addresses: AddressRecord[]): Promise<number> {
    await this.signer.assertCurrent()
    if (!isRevision(baseRevision) || addresses.length > 1000) throw new SyncError('Invalid backup data')
    const data = object((await this.request('/address-book', 'PUT', {
      schemaVersion: 1, baseRevision, addresses,
    }, true, [200, 201])).data)
    if (!isRevision(data.revision) || data.revision !== baseRevision + 1 || data.schemaVersion !== 1 ||
      data.count !== addresses.length) throw new SyncError('Unexpected synchronization response')
    return data.revision
  }

  async remove(baseRevision: number): Promise<void> {
    await this.signer.assertCurrent()
    if (!isRevision(baseRevision)) throw new SyncError('Invalid backup revision')
    const data = object((await this.request('/address-book', 'DELETE', { baseRevision })).data)
    if (data.deleted !== true || data.revision !== baseRevision + 1) throw new SyncError('Unexpected deletion response')
  }

  async logout(): Promise<void> {
    try { if (this.token) await this.request('/auth/logout', 'POST', {}) }
    finally { this.token = null }
  }
}
