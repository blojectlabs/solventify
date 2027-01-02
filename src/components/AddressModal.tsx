export function AddressModal() {
  return (
    <div className="modal-backdrop" id="addressModal" hidden>
      <div className="modal book-modal" role="dialog" aria-modal="true" aria-labelledby="addressTitle">
        <div className="modal-head">
          <h2 id="addressTitle">{"Save address"}</h2>
          <button className="close" data-close="addressModal" aria-label="Close">
            <svg className="svg-icon">
              <use href="#sv-x" />
            </svg>
          </button>
        </div>
        <form id="addressForm" className="book-form" noValidate>
          <label className="book-field">
            {"Address label"}
            <input id="addressLabel" aria-label="Address label" placeholder="e.g. Main wallet" required autoComplete="off" />
          </label>
          <div className="book-inline">
            <label className="book-field">
              {"Currency"}
              <select className="sv-select" id="addressCurrency" aria-label="Currency" defaultValue="SOL">
                <option>{"SOL"}</option>
                <option>{"USDC"}</option>
                <option>{"BOCE"}</option>
              </select>
            </label>
            <label className="book-field">
              {"Network"}
              <input defaultValue="Solana" readOnly />
            </label>
          </div>
          <label className="book-check">
            <input type="checkbox" id="addressUniversal" />
            <span>{"Set as a universal address, not associated with a specific currency"}</span>
          </label>
          <label className="book-field">
            {"Public address"}
            <input id="addressValue" aria-label="Public address" required autoCapitalize="none" placeholder="Enter Solana address" autoComplete="off" spellCheck={false} />
          </label>
          <label className="book-check">
            <input type="checkbox" id="addressHasOrigin" />
            <span>{"Specify address origin"}</span>
          </label>
          <label className="book-field" id="originWrap" hidden>
            {"Origin"}
            <input id="addressOrigin" aria-label="Origin" disabled placeholder="e.g. Personal wallet or exchange" />
          </label>
          <label className="book-check">
            <input type="checkbox" id="addressWhite" />
            <span>{"Add address to allowlist"}</span>
          </label>
          <div id="addressError" className="book-dialog-error" role="alert" hidden />
          <div className="book-dialog-footer">
            <button className="btn" type="button" data-close="addressModal">{"Cancel"}</button>
            <button className="btn btn-primary" type="submit">
              <svg className="svg-icon">
                <use href="#sv-check" />
              </svg>
              {" Save address"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
