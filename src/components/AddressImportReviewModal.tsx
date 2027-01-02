import '../styles/addressImportReview.css'

export function AddressImportReviewModal() {
  return (
    <dialog id="bookImportReview" className="sv-confirm-dialog sv-import-review" aria-labelledby="bookImportReviewTitle" aria-describedby="bookImportReviewDescription">
      <div className="sv-import-panel">
        <header className="sv-import-header">
          <div>
            <h2 id="bookImportReviewTitle">Review address import</h2>
            <p id="bookImportReviewDescription">Review the file before saving contacts to this wallet</p>
            <p id="bookImportReviewNetwork" className="sv-import-network" />
          </div>
          <button type="button" id="bookImportReviewClose" className="sv-confirm-close" aria-label="Close import review">
            <svg className="svg-icon" aria-hidden="true"><use href="#sv-x" /></svg>
          </button>
        </header>
        <div className="sv-import-body">
          <p id="bookImportCapacity" className="sv-import-notice" hidden />
          <fieldset id="bookImportDuplicatePolicy" className="sv-import-policy" hidden>
            <legend>Duplicate handling</legend>
            <label className="sv-import-option">
              <input type="radio" name="bookImportDuplicateMode" value="keep" defaultChecked />
              <span><strong>Keep existing addresses</strong><small>Import new records without changing saved contacts.</small></span>
            </label>
            <label className="sv-import-option">
              <input type="radio" name="bookImportDuplicateMode" value="update" />
              <span><strong>Update selected details</strong><small>Choose which matching contacts receive the imported label and non-empty origin.</small></span>
            </label>
          </fieldset>
          <div id="bookImportGroups" className="sv-import-groups" />
          <p className="sv-import-note">Existing allowlist permissions are preserved. New contacts are not allowlisted. Scope conflicts are skipped; resolve them separately before importing again.</p>
        </div>
        <footer className="sv-import-footer">
          <p className="sv-import-totals" role="status" aria-live="polite" />
          <div className="sv-import-actions">
            <button type="button" id="bookImportReviewCancel" className="btn">Cancel</button>
            <button type="button" id="bookImportReviewConfirm" className="btn btn-primary">Import addresses</button>
          </div>
        </footer>
      </div>
    </dialog>
  )
}
