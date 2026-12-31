export function AddressesPage() {
  return (
    <section className="view" id="addresses">
      <div className="heading" id="addressBook">
        <div>
          <h1>{"Address Management"}</h1>
          <p>{"Save and organize frequent recipients for easier transfers"}</p>
        </div>
        <div className="book-status">
          <span className="book-status-label" id="whiteStatus">
            <svg className="svg-icon">
              <use href="#sv-shield" />
            </svg>
            <span>{"Allowlist disabled"}</span>
          </span>
          <button type="button" className="btn" id="whiteSettings">
            <svg className="svg-icon">
              <use href="#sv-settings" />
            </svg>
            {" Configure allowlist"}
          </button>
        </div>
      </div>
      <div className="book-panel">
        <div className="book-toolbar">
          <div className="book-filters">
            <label className="book-field book-filter">
              {"Currency"}
              <select className="sv-select" id="bookCurrency" defaultValue="">
                <option value="">{"All"}</option>
                <option>{"SOL"}</option>
                <option>{"USDC"}</option>
                <option>{"BOCE"}</option>
                <option value="ALL">{"Universal"}</option>
              </select>
            </label>
            <label className="book-field book-filter">
              {"Allowlist"}
              <select className="sv-select" id="bookWhite" defaultValue="">
                <option value="">{"All"}</option>
                <option value="yes">{"Included"}</option>
                <option value="no">{"Not included"}</option>
              </select>
            </label>
            <label className="book-field book-filter">
              {"Type"}
              <select className="sv-select" id="bookType" defaultValue="">
                <option value="">{"All"}</option>
                <option value="universal">{"Universal"}</option>
                <option value="specific">{"By currency"}</option>
              </select>
            </label>
            <label className="book-field book-search">
              {"Search"}
              <svg className="svg-icon">
                <use href="#sv-search" />
              </svg>
              <input className="book-filter-input" id="bookSearch" placeholder="Label or address" autoComplete="off" />
            </label>
          </div>
          <div className="book-actions">
            <button type="button" className="btn" id="bookSync" title="Remote synchronization integration pending">
              <svg className="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                <path d="M3 3l18 18M20.5 16.5a4.5 4.5 0 0 0-3-7.5h-1A6 6 0 0 0 6.2 6.1M5.2 9.1A4.5 4.5 0 0 0 6.5 18H17" />
              </svg>
              {" Sync"}
            </button>
            <div className="book-file-action">
              <svg
                className="svg-icon book-file-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 16V3" />
                <path d="m7 8 5-5 5 5" />
                <path d="M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
              </svg>

              <select
                className="sv-select"
                id="bookImport"
                defaultValue=""
                aria-label="Import addresses"
              >
                <option value="" disabled>Import</option>
                <option value="json">Import from JSON</option>
                <option value="csv">Import from CSV</option>
              </select>
            </div>

            <div className="book-file-action">
              <svg className="svg-icon book-file-icon" aria-hidden="true">
                <use href="#sv-download" />
              </svg>

              <select
                className="sv-select"
                id="bookExport"
                defaultValue=""
                aria-label="Export addresses"
                disabled
              >
                <option value="" disabled>Export</option>
                <option value="json">Export as JSON</option>
                <option value="csv">Export as CSV</option>
              </select>
            </div>

            <input
              type="file"
              id="bookImportFile"
              accept=".json,.csv,application/json,text/csv"
              hidden
            />
            <details className="book-menu" id="bookAddMenu">
              <summary className="btn btn-primary">
                <svg className="svg-icon">
                  <use href="#sv-plus" />
                </svg>
                {" Add "}
                <svg className="svg-icon">
                  <use href="#sv-chevron" />
                </svg>
              </summary>
              <div className="book-menu-items">
                <button type="button" id="bookAddOne">
                  <svg className="svg-icon">
                    <use href="#sv-book" />
                  </svg>
                  {" Add address"}
                </button>
                <button type="button" id="bookAddMany">
                  <svg className="svg-icon">
                    <use href="#sv-copy" />
                  </svg>
                  {" Add multiple addresses"}
                </button>
              </div>
            </details>
          </div>
        </div>
        <div className="book-table-wrap" id="bookTableWrap" tabIndex={0} role="region" aria-label="Saved addresses; scroll horizontally to view all columns">
          <table className="book-table">
            <thead>
              <tr>
                <th>
                  <input type="checkbox" id="bookSelectAll" aria-label="Select visible addresses" />
                </th>
                <th>{"Label"}</th>
                <th>{"Allowlist"}</th>
                <th>{"Currency"}</th>
                <th>{"Address"}</th>
                <th>{"Network"}</th>
                <th>{"Origin"}</th>
                <th>{"Last modified"}</th>
                <th>{"Actions"}</th>
              </tr>
            </thead>
            <tbody id="bookRows" />
          </table>
        </div>
        <div className="book-empty" id="bookEmpty" hidden>
          <svg className="svg-icon">
            <use href="#sv-book" />
          </svg>
          <strong id="bookEmptyTitle">{"Your address book is empty"}</strong>
          <p id="bookEmptyText">{"Add an address to select it for future transfers. "}</p>
          <button className="btn btn-primary" id="bookEmptyAdd" type="button">
            <svg className="svg-icon">
              <use href="#sv-plus" />
            </svg>
            {" Add address"}
          </button>
        </div>
        <div className="book-foot">
          <span id="bookCount">{"0 addresses"}</span>
          <button className="btn btn-small" id="bookDeleteSelected" disabled>
            <svg className="svg-icon">
              <use href="#sv-trash" />
            </svg>
            {" Delete selected"}
          </button>
        </div>
      </div>
      <p className="book-note" style={{ "marginTop": "14px" }}>{"Addresses and settings are stored in this browser. The allowlist is a local restriction; it does not change your wallet permissions"}</p>
    </section>
  )
}
