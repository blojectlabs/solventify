export function AllowlistModal() {
  return (
    <div className="modal-backdrop" id="whiteSettingsModal" hidden>
      <div className="modal book-modal" role="dialog" aria-modal="true" aria-labelledby="whiteTitle">
        <div className="modal-head">
          <h2 id="whiteTitle">{"Allowlist settings"}</h2>
          <button className="close" data-close="whiteSettingsModal" aria-label="Close">
            <svg className="svg-icon">
              <use href="#sv-x" />
            </svg>
          </button>
        </div>
        <div className="book-form">
          <p className="book-note">{"When enabled, only transfers to addresses on your allowlist that are compatible with the selected asset can be reviewed. This restriction is not enforced by the blockchain"}</p>
          <label className="book-check">
            <input type="checkbox" id="whiteEnabledInput" />
            {" Enable allowlist"}
          </label>
          <div className="book-dialog-footer">
            <button className="btn" data-close="whiteSettingsModal">{"Cancel"}</button>
            <button className="btn btn-primary" id="whiteSave">{"Save settings"}</button>
          </div>
        </div>
      </div>
    </div>
  )
}
