import { SyncError, type WalletSigner } from './solventifyAddressApi.ts'
import { activeAddress, injectedProvider } from './solventifyWalletMonitor.ts'
import { connectStandardWallet, releaseStandardConnection, type StandardConnection } from './solventifyWalletStandard.ts'

export const connectMessageWallet = connectStandardWallet
export { releaseStandardConnection }

function providerFor(name: string): StandardConnection {
  const provider = injectedProvider(name)
  if (!provider) throw new SyncError('Reconnect the selected Wallet Standard wallet')
  return provider
}

export async function disconnectMessageWallet({ provider, connection }: { provider: string; connection?: StandardConnection | null }) {
  const selected = connection ?? injectedProvider(provider)
  releaseStandardConnection(provider)
  await selected?.disconnect()
}

export function walletSigner(providerName: string, address: string, current: () => boolean): WalletSigner {
  const provider = providerFor(providerName)
  function assertCurrent() {
    if (!current() || injectedProvider(providerName) !== provider || activeAddress(provider) !== address) {
      throw new SyncError('The wallet account changed or disconnected. Reconnect and try again')
    }
  }
  return {
    address,
    assertCurrent,
    async signMessage(message) {
      assertCurrent()
      const result = await provider.signMessage(message)
      assertCurrent()
      return result
    },
  }
}

export function observeMessageWallet(providerName: string, address: string, invalidate: () => void): () => void {
  const provider = providerFor(providerName)
  const handle = () => { if (injectedProvider(providerName) !== provider || activeAddress(provider) !== address) invalidate() }
  const disconnected = () => invalidate()
  provider.on('accountChanged', handle)
  provider.on('disconnect', disconnected)
  return () => {
    provider.off('accountChanged', handle)
    provider.off('disconnect', disconnected)
  }
}
