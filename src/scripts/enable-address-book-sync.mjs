import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const root = process.cwd()
const checkOnly = process.argv.includes('--check')
const appPath = resolve(root, 'src/App.tsx')
const runtimePath = resolve(root, 'src/runtime/initializeSolventify.js')
const marker = '// Solventify address book backup integration'
const files = [
  'src/components/AddressBookSyncModal.tsx', 'src/components/AddressBookSyncModal.css',
  'src/services/solventifyAddressApi.ts', 'src/services/solventifyBookMapping.ts',
  'src/services/solventifyMessageWallet.ts', 'src/runtime/addressBookSyncBridge.ts',
]
try {
  if (files.some(file => !existsSync(resolve(root, file)))) throw Error('Copy all supplied src files first')
  const originalApp = readFileSync(appPath, 'utf8')
  const originalRuntime = readFileSync(runtimePath, 'utf8')
  if (originalRuntime.includes(marker) && originalApp.includes('<AddressBookSyncModal />')) {
    console.log('Address book sync already installed')
    process.exit(0)
  }
  function replace(source, old, next, name) {
    const hits = source.split(old).length - 1
    if (hits !== 1) throw Error('Cannot safely install: expected exactly one ' + name + ' anchor, found ' + hits + '. No files changed')
    return source.replace(old, () => next)
  }
  const normalize = s => s.replace(/\r\n/g, '\n')
  let app = normalize(originalApp)
  let runtime = normalize(originalRuntime)
  app = replace(app, "import { AddressPickerModal } from './components/AddressPickerModal'", "import { AddressPickerModal } from './components/AddressPickerModal'\nimport { AddressBookSyncModal } from './components/AddressBookSyncModal'", 'App import')
  app = replace(app, '<AddressPickerModal />', '<AddressPickerModal />\n      <AddressBookSyncModal />', 'App modal')
  runtime = replace(runtime, "import { INTEGRATION } from '../config/integration'", `import { INTEGRATION } from '../config/integration'
import { setupAddressBookSync } from './addressBookSyncBridge'
import { connectMessageWallet, disconnectMessageWallet, observeMessageWallet } from '../services/solventifyMessageWallet'
import '../components/AddressBookSyncModal.css'`, 'runtime imports')
  runtime = replace(runtime, "let rows = [{ address: '', amount: '' }]", "let stopWalletObserver = () => {};\n    let rows = [{ address: '', amount: '' }]", 'wallet observer')
  runtime = replace(runtime, "if (id === 'addresses') renderBook();", "if (id === 'addresses') { renderBook(); bookSyncBridge.offerRestore(); }", 'address view')
  runtime = replace(runtime, "$('bookSync').onclick = () => toast(\"Remote synchronization is not yet available. Your addresses are stored locally\");", `// Solventify address book backup integration
    const bookSyncBridge = setupAddressBookSync({
        apiUrl: import.meta.env.VITE_API_URL || '',
        storageKey: BOOK_KEY,
        config: APP_CONFIG,
        getWallet: () => wallet && walletAddress ? { provider: wallet, address: walletAddress } : null,
        getBook: () => bookState,
        applyBook: next => {
            // Persist first: a failed write must not replace the in-memory book.
            try { localStorage.setItem(BOOK_KEY, JSON.stringify(next)); }
            catch (_) { throw new Error('Local storage write failed'); }
            bookState = next; bookStorageAvailable = true; bookSelected.clear();
            renderBook(); refresh();
        },
        notify: (message, type) => toast(message, type, 'Address book sync')
    });`, 'existing Sync button')
  runtime = replace(runtime, `        if (typeof INTEGRATION.connectWallet !== 'function') {
            setWalletMessage("Wallet connection integration pending"); toast("Wallet connections are not yet integrated.", 'warning', "Wallet unavailable"); return;
        }`, `        const connectAdapter = INTEGRATION.connectWallet || connectMessageWallet;`, 'wallet connection placeholder')
  runtime = replace(runtime, "await INTEGRATION.connectWallet({ provider, network: APP_CONFIG.network })", "await connectAdapter({ provider, network: APP_CONFIG.network })", 'wallet connection call')
  runtime = replace(runtime, "++accountLoadVersion; clearAccountData(); wallet = provider; walletAddress = result.address;", `++accountLoadVersion; clearAccountData(); wallet = provider; walletAddress = result.address;
            stopWalletObserver();
            if (!INTEGRATION.connectWallet) {
                stopWalletObserver = observeMessageWallet(provider, walletAddress, () => {
                    stopWalletObserver(); stopWalletObserver = () => {};
                    bookSyncBridge.invalidate();
                    ++accountLoadVersion; clearAccountData(); wallet = null; walletAddress = null;
                    setConnectLabel("Connect wallet"); $('disconnect').hidden = true; refresh();
                    if ($('history').classList.contains('active')) renderHistory();
                    toast("The wallet account changed or disconnected. Reconnect to continue.", 'warning', "Wallet disconnected");
                });
            }`, 'wallet connection result')
  runtime = replace(runtime, "            await refreshAccountData();\n        } catch (_) {\n            setWalletMessage", "            await refreshAccountData();\n            bookSyncBridge.offerRestore();\n        } catch (_) {\n            setWalletMessage", 'restore offer')
  runtime = replace(runtime, `            if (typeof INTEGRATION.disconnectWallet !== 'function') {
                setWalletMessage("Adapter disconnection is not yet integrated"); toast("The disconnection adapter is not yet integrated.", 'warning', "Disconnection unavailable"); return;
            }
            await INTEGRATION.disconnectWallet(accountContext());`, `            const disconnectAdapter = INTEGRATION.disconnectWallet || disconnectMessageWallet;
            bookSyncBridge.invalidate();
            stopWalletObserver(); stopWalletObserver = () => {};
            await disconnectAdapter(accountContext());`, 'wallet disconnection')
  runtime = replace(runtime, "        lifecycle.abort();\n        ++rpcRequestVersion;", "        bookSyncBridge.dispose();\n        stopWalletObserver();\n        lifecycle.abort();\n        ++rpcRequestVersion;", 'runtime cleanup')
  if (!checkOnly) {
    writeFileSync(appPath, originalApp.includes('\r\n') ? app.replace(/\n/g, '\r\n') : app)
    writeFileSync(runtimePath, originalRuntime.includes('\r\n') ? runtime.replace(/\n/g, '\r\n') : runtime)
  }
  console.log(checkOnly ? 'Compatibility check passed. No files changed' : 'Installed. Review git diff, run npm test and npm run build')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
