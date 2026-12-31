import { APP_CONFIG } from "../config/app.ts"

const decimals: Record<string, number> = Object.fromEntries(Object.entries(APP_CONFIG.assets).map(([asset, settings]) => [asset, settings.decimals]))

export function units(s: unknown, asset: string): bigint | null {
    const d = decimals[asset];
    if (!Number.isInteger(d) || d < 0 || typeof s !== 'string' || s.length > 27) return null;
    const valid = d === 0 ? /^\d+$/ : new RegExp('^\\d+(?:\\.\\d{1,' + d + '})?$');
    if (/[^0-9.]/.test(s) || !valid.test(s)) return null;
    const [whole, fraction = ''] = s.split('.');
    return BigInt(whole) * 10n ** BigInt(d) + BigInt(fraction.padEnd(d, '0') || '0');
}
export function amountString(n: bigint, asset: string): string {
    const sign = n < 0n ? '-' : '';
    if (n < 0n) n = -n;
    const d = decimals[asset], base = 10n ** BigInt(d);
    const fraction = d > 0 ? (n % base).toString().padStart(d, '0').replace(/0+$/, '') : '';
    return sign + (n / base).toString() + (fraction ? '.' + fraction : '');
}
export function normalizeAmountDraft(value: unknown, asset: string): string | null {
    const d = decimals[asset];
    if (typeof value !== 'string' || !Number.isInteger(d) || d < 0) return null;
    let text = value.replace(/,/g, '.');
    if (text === '') return '';
    if (text.startsWith('.')) text = '0' + text;
    if (text.length > 27 || /[^0-9.]/.test(text)) return null;
    const valid = d === 0 ? /^\d+$/ : new RegExp('^\\d+(?:\\.\\d{0,' + d + '})?$');
    return valid.test(text) ? text : null;
}
export const amountModelValue = (text: string) => text.endsWith('.') ? text.slice(0, -1) : text;
