export const APP_CONFIG = {
    version: '1.0.0-alpha',
    developerUrl: 'https://github.com/blojectlabs/solventify',
    network: 'devnet',
    rpcUrl: '',
    rpcExpectedGenesisHash: '',
    rpcTimeoutMs: 7000,
    rpcRefreshMs: 60000,
    walletIdleTimeoutMs: 15 * 60 * 1000,
    currency: 'USD',
    maxTransferRows: 100,
    maxCsvBytes: 100000,
    assets: {
        SOL: { decimals: 9, mint: null, native: true },
        USDC: { decimals: 6, mint: '', native: false },
        BOCE: { decimals: 6, mint: '', native: false }
    }
};

export function networkName() {
  const names: Record<string, string> = { devnet: 'Devnet', testnet: 'Testnet', 'mainnet-beta': 'Mainnet' }
  return names[APP_CONFIG.network] || APP_CONFIG.network
}
