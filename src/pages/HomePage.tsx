export function HomePage() {
  return (
    <section className="view active dash" id="home" aria-labelledby="solventifyPageHeading">
      <div className="heading">
        <div>
          <h2 id="homeHeading" title="Estimated asset value of the connected wallet">
            <span id="dashValuation">{"—"}</span>
            {" "}
            <span className="heading-usd">{"USD"}</span>
          </h2>
          <p id="dashBalanceNote">{"Wallet not connected"}</p>
        </div>
        <button type="button" className="nav-new" id="newTransferNav">
          <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <use href="#sv-plus" />
          </svg>
          {" New transfer"}
        </button>
      </div>
      <div className="dash-section">
        <div className="dash-panel-head">
          <h2>{"Quick actions"}</h2>
        </div>
        <div className="dash-quick-grid">
          <button className="dash-quick" type="button" data-mode="oneMany">
            <span className="dash-quick-icon">
              <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <use href="#sv-transfer" />
              </svg>
            </span>
            <span>{"Multi-Wallet"}</span>
          </button>
          <button className="dash-quick" type="button" data-mode="manyOne">
            <span className="dash-quick-icon">
              <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <use href="#sv-layers" />
              </svg>
            </span>
            <span>{"Multi-Asset"}</span>
          </button>
          <button className="dash-quick" type="button" data-mode="manyMany">
            <span className="dash-quick-icon">
              <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <use href="#sv-combine" />
              </svg>
            </span>
            <span>{"Combined Transfer"}</span>
          </button>
          <button className="dash-quick" type="button" data-view="addresses">
            <span className="dash-quick-icon">
              <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <use href="#sv-book" />
              </svg>
            </span>
            <span>{"Addresses"}</span>
          </button>
          <button className="dash-quick" type="button" data-view="security">
            <span className="dash-quick-icon">
              <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <use href="#sv-shield" />
              </svg>
            </span>
            <span>{"Security"}</span>
          </button>
        </div>
      </div>
      <div className="dash-section">
        <div className="dash-panel-head">
          <h2>{"Recorded operations"}</h2>
        </div>
        <div className="dash-stats">
          <div className="dash-stat">
            <span>{"Recorded transfers"}</span>
            <strong id="dashCount">{"0"}</strong>
          </div>
          <div className="dash-stat">
            <span>{"Transfers completed"}</span>
            <strong id="dashSends">{"0"}</strong>
          </div>
          <div className="dash-stat" title="Sum of distinct recipients per operation; may include repeat recipients across operations">
            <span>{"Total recipients"}</span>
            <strong id="dashRecipients">{"0"}</strong>
          </div>
        </div>
      </div>
      <div className="dash-section dash-panel dash-recent">
        <div className="dash-panel-head">
          <h2>{"Recent activity"}</h2>
          <button className="dash-link" type="button" data-view="history">
            {"View history "}
            <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <use href="#sv-right" />
            </svg>
          </button>
        </div>
        <div id="dashRecent" aria-live="polite" />
      </div>
    </section>
  )
}
