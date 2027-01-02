import { AddressBookApi, SyncError, validPublicKey } from '../services/solventifyAddressApi.ts'
import { encodeBook, parseLocalBook, restoreBook, type LocalBook, type Config } from '../services/solventifyBookMapping.ts'
import { walletSigner } from '../services/solventifyMessageWallet.ts'
import { splitRemoteBook, mergeRemoteBook } from '../services/solventifyRemoteScope.ts'
import { normalizeWalletError, type WalletIssue } from '../services/solventifyWalletErrors.ts'
import { confirmAction, type ConfirmationOptions } from '../services/solventifyConfirm.ts'

type Wallet = { provider: string; address: string }
type RegistrationSession = Wallet & { epoch: number }
type Options = {
  apiUrl: string
  getStorageKey: () => string | null
  config: Config
  getWallet: () => Wallet | null
  getBook: () => LocalBook
  applyBook: (book: LocalBook) => void
  notify: (message: string, type: 'success' | 'error' | 'warning' | 'info', walletIssue?: WalletIssue) => void
  syncSelect?: (select: HTMLSelectElement) => void
}

export function setupAddressBookSync(options: Options) {
  const dialog = document.querySelector<HTMLDialogElement>('#bookSyncDialog')
  const trigger = document.querySelector<HTMLButtonElement>('#bookSync')
  const upload = dialog?.querySelector<HTMLButtonElement>('#bookSyncUpload')
  const restore = dialog?.querySelector<HTMLButtonElement>('#bookSyncRestore')
  const remove = dialog?.querySelector<HTMLButtonElement>('#bookSyncRemove')
  const close = dialog?.querySelector<HTMLButtonElement>('#bookSyncClose')
  const walletLabel = dialog?.querySelector<HTMLElement>('#bookSyncWallet')
  const status = dialog?.querySelector<HTMLElement>('#bookSyncStatus')
  const syncReady = Boolean(dialog && trigger && upload && restore && remove && close && walletLabel && status)
  const lifecycle = new AbortController()
  const events = { signal: lifecycle.signal }
  let busy = false
  let epoch = 0
  let disposed = false
  let confirmation: AbortController | null = null
  const addMenu = document.getElementById('bookAddMenu') as HTMLDetailsElement | null
  const addSummary = addMenu?.querySelector('summary')
  const registrationControls = [
    'bookAddOne',
    'bookAddMany',
    'bookEmptyAdd',
    'bookImport',
    'bookImportFile',
  ]
  const iconPath = trigger?.querySelector('svg path')
  if (iconPath?.getAttribute('d')?.startsWith('M3 3l18 18')) {
    iconPath.setAttribute('d', 'M20 16a4.5 4.5 0 0 0-3-7.5h-1a6 6 0 0 0-11.4 2.3A4 4 0 0 0 6 18h3M12 14v7m-3-3 3 3 3-3')
  }
  function getConnectedWallet(): Wallet | null {
    if (disposed) return null
    const wallet = options.getWallet()
    if (!wallet || typeof wallet.provider !== 'string' ||
        !wallet.provider.trim() || !validPublicKey(wallet.address)) return null
    return { provider: wallet.provider, address: wallet.address }
  }

  function isWalletConnected(): boolean {
    return getConnectedWallet() !== null
  }

  function requireConnectedWallet(session?: RegistrationSession): boolean {
    const wallet = getConnectedWallet()

    if (!wallet) {
      if (!disposed) options.notify('Connect your wallet to save or import addresses', 'warning')
      return false
    }

    if (busy) {
      options.notify('Wait for the current backup operation to finish', 'warning')
      return false
    }

    if (session && (session.epoch !== epoch ||
        session.provider !== wallet.provider || session.address !== wallet.address)) {
      options.notify('The connected wallet changed. Open the address form or import the file again', 'warning')
      return false
    }

    return true
  }

  function captureRegistrationSession(): RegistrationSession | null {
    if (!requireConnectedWallet()) return null
    const wallet = getConnectedWallet()
    return wallet ? { ...wallet, epoch } : null
  }

  function updateSyncAccess(): void {
    const connected = isWalletConnected()
    const disabled = !syncReady || disposed || busy || !connected
    if (trigger) {
      trigger.disabled = disabled
      trigger.title = !syncReady ? 'Backup dialog unavailable'
        : !connected ? 'Connect a wallet to use remote backups'
        : 'Optional remote address backup'
    }
    const hasAddresses = options.getBook().contacts.length > 0
    if (upload) {
      upload.disabled = disabled || !hasAddresses
      upload.title = hasAddresses ? 'Back up saved addresses' : 'Add an address first'
    }
    if (restore) restore.disabled = disabled
    if (remove) remove.disabled = disabled
    if (close) close.disabled = busy
  }

  function updateAddressRegistrationAccess(): void {
    const disabled = disposed || busy || !isWalletConnected()
    updateSyncAccess()

    for (const id of registrationControls) {
      const element = document.getElementById(id) as
        HTMLButtonElement | HTMLSelectElement | HTMLInputElement | null
      if (element) element.disabled = disabled
    }

    if (addSummary) {
      addSummary.setAttribute('aria-disabled', String(disabled))
      addSummary.classList.toggle('is-disabled', disabled)
    }

    if (disabled && addMenu) addMenu.open = false

    const importSelect = document.getElementById('bookImport') as HTMLSelectElement | null
    if (importSelect) options.syncSelect?.(importSelect)
  }

  function setBusy(value: boolean) {
    busy = value
    dialog?.setAttribute('aria-busy', String(value))
    updateAddressRegistrationAccess()
  }
  function readRaw(key: string) {
    try { return localStorage.getItem(key) }
    catch { throw new SyncError('Local storage is unavailable. No backup operation was started') }
  }
  function snapshot() {
    const key = options.getStorageKey()
    if (!key) throw new SyncError('The current wallet address book is unavailable')
    const raw = readRaw(key)
    const current = parseLocalBook(JSON.stringify(options.getBook()))
    if (raw !== null && JSON.stringify(parseLocalBook(raw)) !== JSON.stringify(current)) {
      throw new SyncError('The local address book changed in another tab. Reload before syncing')
    }
    return { key, raw, current, serialized: JSON.stringify(current) }
  }
  function unchanged(snap: ReturnType<typeof snapshot>) {
    if (options.getStorageKey() !== snap.key || readRaw(snap.key) !== snap.raw || JSON.stringify(parseLocalBook(JSON.stringify(options.getBook()))) !== snap.serialized) {
      throw new SyncError('Local addresses changed during synchronization. Review them and try again')
    }
  }
  function open() {
    if (!syncReady || !dialog || !walletLabel || !status || busy || disposed) return
    const wallet = getConnectedWallet()
    if (!wallet) {
      options.notify('Connect a wallet to use optional remote backups', 'warning')
      return
    }
    walletLabel.textContent = wallet.address
    updateSyncAccess()
    status.textContent = options.getBook().contacts.length === 0
      ? 'Your address book is empty. Add an address before backing up, or choose Restore backup to recover a saved copy'
      : 'Choose an action. Your wallet will ask you to sign an authentication message'
    if (!dialog.open) dialog.showModal()
  }

  async function ask(confirmationOptions: ConfirmationOptions): Promise<boolean> {
    const controller = new AbortController()
    confirmation = controller
    try {
      return await confirmAction({ ...confirmationOptions, signal: controller.signal })
    } finally {
      if (confirmation === controller) confirmation = null
    }
  }

  async function run(action: 'upload' | 'restore' | 'remove') {
    if (!syncReady || !status || busy || disposed) return
    const wallet = getConnectedWallet()
    if (!wallet) { status.textContent = 'Connect a wallet first'; return }
    const version = epoch
    const isCurrent = () => {
      const current = getConnectedWallet()
      return !disposed && epoch === version && current !== null &&
        current.address === wallet.address && current.provider === wallet.provider
    }
    let api: AddressBookApi | null = null
    setBusy(true)
    try {
      // Remote deletion does not require reading or changing local storage.
      const snap = action === 'remove' ? null : snapshot()
      if (action === 'upload' && (!snap || snap.raw === null || snap.current.contacts.length === 0)) {
        throw new SyncError('Add an address or restore a backup before backing up')
      }
      const payload = action === 'upload' && snap ? encodeBook(snap.current, options.config) : null
      status.textContent = 'Waiting for wallet authentication…'
      const signer = walletSigner(wallet.provider, wallet.address, isCurrent)
      api = new AddressBookApi(options.apiUrl, signer, window.location.origin)
      await api.authenticate()
      status.textContent = 'Checking remote backup…'
      const remote = await api.read()
      const scoped = splitRemoteBook(remote.exists ? remote.book.addresses : [], options.config.network)
      if (!isCurrent()) throw new SyncError('Wallet changed. Start again')
      if (snap) unchanged(snap)
      if (action === 'upload' && payload && snap) {
        const accepted = await ask({
          title: scoped.current.length ? 'Replace network backup?' : 'Create a network backup?',
          message: 'Save addresses for the selected wallet and network. Other networks remain unchanged',
          tone: scoped.current.length ? 'warning' : 'info',
          confirmLabel: scoped.current.length ? 'Replace backup' : 'Create backup',
          details: [
            { label: 'Wallet', value: wallet.address },
            { label: 'Network', value: options.config.network },
            { label: 'Local addresses', value: payload.length },
            { label: 'Current network backup', value: scoped.current.length },
            { label: 'Other networks retained', value: scoped.other.length },
          ],
          note: 'Allowlist preferences and custom origin labels remain local. No blockchain transaction or network fee is required',
        })
        if (!accepted) {
          status.textContent = 'Backup cancelled. Nothing was uploaded'
          return
        }
        await signer.assertCurrent()
        if (!isCurrent()) throw new SyncError('Wallet changed. Start again')
        unchanged(snap)
        status.textContent = 'Saving backup…'
        const revision = await api.save(remote.revision, mergeRemoteBook(scoped.other, payload))
        if (isCurrent()) {
          try {
            unchanged(snap)
            status.textContent = 'Backup saved (revision ' + revision + ')'
            options.notify('Address backup saved', 'success')
            if (dialog?.open) dialog.close()
          } catch {
            status.textContent = 'Backup saved, but local addresses changed afterwards. Sync again after reviewing them'
            options.notify('The earlier snapshot was saved. Review newer local changes', 'warning')
          }
        }
      } else if (action === 'restore' && snap) {
        if (!scoped.current.length) { status.textContent = 'No backup for this network was found. Local addresses are unchanged'; return }
        const next = restoreBook(scoped.current, snap.current, options.config)
        const accepted = await ask({
          title: 'Restore address book?',
          message: 'Restore the saved addresses to this browser',
          tone: 'warning',
          confirmLabel: 'Restore backup',
          details: [
            { label: 'Wallet', value: wallet.address },
            { label: 'Network', value: options.config.network },
            { label: 'Saved backup', value: next.contacts.length },
            { label: 'Local addresses', value: snap.current.contacts.length },
          ],
          note: 'This replaces your current local address book. Review your allowlist after restoring',
        })
        if (!accepted) {
          status.textContent = 'Restore cancelled. Local addresses are unchanged'
          return
        }
        await signer.assertCurrent()
        if (!isCurrent()) throw new SyncError('Wallet changed. Start again')
        unchanged(snap)
        options.applyBook(next)
        status.textContent = 'Backup restored to this browser'
        options.notify('Address backup restored', 'success');
        if (dialog?.open) dialog.close()
      } else if (action === 'remove') {
        if (!remote.exists || !scoped.current.length) { status.textContent = 'No remote backup exists for this network'; return }
        const accepted = await ask({
          title: 'Delete remote backup?',
          message: 'Permanently remove this network’s remote addresses. Backups for other networks remain unchanged',
          tone: 'danger',
          confirmLabel: 'Delete backup',
          details: [
            { label: 'Wallet', value: wallet.address },
            { label: 'Network', value: options.config.network },
            { label: 'Saved addresses', value: scoped.current.length },
            { label: 'Other networks retained', value: scoped.other.length },
          ],
          note: 'Local addresses will remain in this browser. The deleted remote backup cannot be restored',
        })
        if (!accepted) {
          status.textContent = 'Deletion cancelled'
          return
        }
        await signer.assertCurrent()
        if (!isCurrent()) throw new SyncError('Wallet changed. Start again')
        if (scoped.other.length) await api.save(remote.revision, scoped.other)
        else await api.remove(remote.revision)
        if (isCurrent()) { status.textContent = 'Network backup deleted'; options.notify('Network backup deleted', 'success'); if (dialog?.open) dialog.close() }
      }
    } catch (error) {
      if (isCurrent()) {
        const issue = normalizeWalletError(error, navigator.onLine)
        const message = error instanceof SyncError ? error.message : issue.message
        // Do not echo backend data, signatures or third-party errors.
        status.textContent = message
        const securityFailure = ['SIGNATURE_INVALID', 'SIGNING_MESSAGE_MISMATCH',
          'SIGNATURE_VERIFICATION_UNAVAILABLE', 'PROVIDER_CONFLICT'].includes(issue.code)
        if (securityFailure || issue.code === 'SIGNING_TIMEOUT' ||
            (error instanceof SyncError && error.code === 'SIGNING_SESSION_MISMATCH')) {
          if (dialog?.open) dialog.close()
        }
        options.notify(message, error instanceof SyncError || securityFailure ? 'error' : issue.type,
          securityFailure || ['SIGNING_TIMEOUT', 'PENDING'].includes(issue.code) ? issue.code : undefined)
      }
    } finally {
      // The scoped bearer never enters localStorage. Revocation is best effort; the server also expires it.
      if (api) { try { await api.logout() } catch { /* server token expires automatically */ } }
      if (!disposed) {
        setBusy(false)
        if (!isCurrent()) status.textContent = 'Wallet disconnected or changed. Reconnect before using sync'
      }
    }
  }
  addSummary?.addEventListener('click', event => {
    if (!requireConnectedWallet()) {
      event.preventDefault()
      if (addMenu) addMenu.open = false
    }
  }, events)
  addMenu?.addEventListener('toggle', () => {
    if (addMenu?.open && (busy || !isWalletConnected())) addMenu.open = false
  }, events)

  if (syncReady && trigger && upload && restore && remove && close && dialog) {
    trigger.addEventListener('click', () => open(), events)
    upload.addEventListener('click', () => { void run('upload') }, events)
    restore.addEventListener('click', () => { void run('restore') }, events)
    remove.addEventListener('click', () => { void run('remove') }, events)
    close.addEventListener('click', () => dialog.close(), events)
    dialog.addEventListener('cancel', e => { if (busy) e.preventDefault() }, events)
  }
  updateAddressRegistrationAccess()

  return {
    isWalletConnected,
    requireConnectedWallet,
    captureRegistrationSession,
    updateAddressRegistrationAccess,

    invalidate() {
      epoch++
      confirmation?.abort()
      if (dialog?.open) dialog.close()
      updateSyncAccess()
    },
    offerRestore() {
      // Keep existing controller calls compatible; opening the dialog is user initiated.
      updateSyncAccess()
    },
    dispose() {
      disposed = true
      epoch++
      confirmation?.abort()
      lifecycle.abort()
      updateAddressRegistrationAccess()
      if (dialog?.open) dialog.close()
    },
  }
}
