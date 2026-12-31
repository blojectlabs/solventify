export function BulkAddressModal() {
  return (
    <div className="modal-backdrop" id="bulkAddressModal" hidden>
      <div className="modal bulk-modal" role="dialog" aria-modal="true" aria-labelledby="bulkTitle">
        <div className="modal-head">
          <h2 id="bulkTitle">{"Add multiple addresses"}</h2>
          <button className="close" data-close="bulkAddressModal" aria-label="Close">
            <svg className="svg-icon">
              <use href="#sv-x" />
            </svg>
          </button>
        </div>
        <div className="bulk-top">
          <p className="book-note">{"Save multiple Solana addresses at once"}</p>
          <label className="book-check">
            <input type="checkbox" id="bulkWhiteAll" />
            {" Add all to allowlist"}
          </label>
        </div>
        <div className="bulk-scroll">
          <div className="bulk-row bulk-head">
            <span>{"Label"}</span>
            <span>{"Currency"}</span>
            <span>{"Public address"}</span>
            <span>{"Network"}</span>
            <span>{"MEMO"}</span>
            <span>{"Allowlist"}</span>
            <span>{"Actions"}</span>
          </div>
          <div id="bulkAddressRows" />
        </div>
        <button className="add" id="bulkAddRow">
          <svg className="svg-icon">
            <use href="#sv-plus" />
          </svg>
          {" Add address"}
        </button>
        <div className="book-dialog-error" id="bulkError" role="alert" hidden />
        <div className="book-dialog-footer">
          <button className="btn" data-close="bulkAddressModal">{"Cancel"}</button>
          <button className="btn btn-primary" id="bulkSave">
            <svg className="svg-icon">
              <use href="#sv-check" />
            </svg>
            {" Save addresses"}
          </button>
        </div>
      </div>
    </div>
  )
}
