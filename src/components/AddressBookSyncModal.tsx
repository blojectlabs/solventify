export function AddressBookSyncModal() {
  return (
    <dialog id="bookSyncDialog" className="book-sync-dialog" aria-labelledby="bookSyncTitle">
      <div className="modal book-modal">
        <div className="modal-head">
          <h2 id="bookSyncTitle">Address book sync</h2>
          <button type="button" className="close" id="bookSyncClose" aria-label="Close">
            <svg className="svg-icon"><use href="#sv-x" /></svg>
          </button>
        </div>
        <div className="book-form">
          <p className="book-note">Your address book stays on this browser unless you choose to back it up. The backup is associated with the connected wallet.</p>
          <label className="book-field">
            Wallet
            <span id="bookSyncWallet" style={{ overflowWrap: 'anywhere' }} />
          </label>
          <p id="bookSyncStatus" role="status" aria-live="polite" className="book-note" />
          <div className="book-sync-actions">
            <button className="btn btn-primary" id="bookSyncUpload" type="button">Back up addresses</button>
            <button className="btn" id="bookSyncRestore" type="button">Restore backup</button>
            <button className="btn" id="bookSyncRemove" type="button">Delete remote backup</button>
          </div>
          <p className="book-note">Allowlist preferences and custom origin labels remain local. No blockchain transaction or network fee is required.</p>
        </div>
      </div>
    </dialog>
  )
}
