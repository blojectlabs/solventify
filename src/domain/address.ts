const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

export function validAddress(s: string): boolean { if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return false; let n = 0n; for (const c of s) n = n * 58n + BigInt(alphabet.indexOf(c)); let bytes = 0; while (n > 0n) { bytes++; n >>= 8n } return bytes + (s.match(/^1*/)?.[0].length || 0) === 32 }
