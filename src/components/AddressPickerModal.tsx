export function AddressPickerModal() {
  return (
    <div className="modal-backdrop" id="addressPickerModal" hidden>
      <div className="modal book-modal" role="dialog" aria-modal="true" aria-labelledby="pickerTitle">
        <div className="modal-head">
          <h2 id="pickerTitle">{"Select address"}</h2>
          <button className="close" data-close="addressPickerModal" aria-label="Close">
            <svg className="svg-icon">
              <use href="#sv-x" />
            </svg>
          </button>
        </div>
        <p className="book-note" id="pickerDescription">{"Select a saved address"}</p>
        <div className="picker-tools">
          <label className="book-field book-search">
            {"Search"}
            <svg className="svg-icon">
              <use href="#sv-search" />
            </svg>
            <input id="pickerSearch" className="book-filter-input" placeholder="Label or address" autoComplete="off" />
          </label>
          <label className="book-check">
            <input type="checkbox" id="pickerOnlyWhite" />
            {" Allowlist only"}
          </label>
        </div>
        <div className="picker-list" id="pickerList" />
        <div className="book-dialog-footer" style={{"marginTop": "18px"}}>
          <button className="btn" id="pickerManage">
            <svg className="svg-icon">
              <use href="#sv-book" />
            </svg>
            {" Manage addresses"}
          </button>
        </div>
      </div>
    </div>
  )
}
