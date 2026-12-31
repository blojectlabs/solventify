export function SecurityPage() {
  return (
    <section className="view" id="security">
      <div className="heading">
        <div>
          <h1>{"Security Center"}</h1>
          <p>{"Check the environment and details of your next transfer."}</p>
        </div>
        <button type="button" className="btn btn-primary" id="securityRun">
          <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true">
            <use href="#sv-shield" />
          </svg>
          {" Run security checks "}
        </button>
      </div>
      <div className="security-layout">
        <div className="security-card">
          <h2>{"Security checks"}</h2>
          <p className="security-desc">{"Local diagnostics for your browser and transfer draft. "}</p>
          <div id="securityResults" aria-live="polite" />
          <p id="securityCheckedAt" className="security-meta" />
        </div>
        <div className="security-card">
          <h2>{"Protect your wallet"}</h2>
          <p className="security-desc">{"Review addresses, amounts and signature requests. The diagnostics run locally and do not scan your device."}</p>
          <ul className="security-tips">
            <li>{"Install wallets only from their official websites."}</li>
            <li>{"Review installed extensions and remove any you do not recognize."}</li>
            <li>{"Verify complete addresses and amounts before signing."}</li>
            <li>{"Never share your recovery phrase or private keys."}</li>
            <li>{"Keep your browser, operating system and antivirus software up to date."}</li>
          </ul>
          <button type="button" className="btn" data-view="addresses">
            <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true">
              <use href="#sv-book" />
            </svg>
            {" Manage addresses "}
          </button>
        </div>
      </div>
    </section>
  )
}
