export function AssetsPage() {
  return (
    <section className="view dash dash-assets-page" id="assets" aria-labelledby="assetsHeading">
      <div className="heading">
        <div>
          <h1 id="assetsHeading">{"My Assets"}</h1>
          <p>{"View the balance of each asset in your wallet."}</p>
        </div>
      </div>
      <div className="dash-panel">
        <div className="dash-panel-head">
          <h2>{"Wallet assets"}</h2>
          <div className="dash-assets-toolbar">
            <button className="dash-icon-btn" type="button" id="assetsPrivacy" aria-label="Hide balances" aria-pressed="false" title="Hide balances">
              <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <use href="#sv-eye" />
              </svg>
            </button>
          </div>
        </div>
        <div className="dash-asset-context">
          <p id="assetsWalletStatus">{"Wallet not connected"}</p>
          <span data-network-label="">{"Solana"}</span>
        </div>
        <div id="assetsList" className="dash-assets-list" aria-live="polite" />
      </div>
    </section>
  )
}
