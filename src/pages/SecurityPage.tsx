import '../styles/securityCenter.css'

export function SecurityPage() {
  return (
    <>
    <aside id="securitySessionWarning" className="security-session-warning" aria-labelledby="securitySessionTitle" hidden>
      <div>
        <strong id="securitySessionTitle" role="status">Session expiring soon</strong>
        <p>Wallet disconnects in <span id="securitySessionTime">01:00</span> unless you stay connected.</p>
      </div>
      <div className="security-session-actions">
        <button type="button" className="btn btn-primary" id="securityStayConnected">Stay connected</button>
        <button type="button" className="btn" id="securityDisconnectNow">Disconnect</button>
      </div>
    </aside>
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
        <div className="security-card">
          <h2>Wallet preferences</h2>
          <p className="security-desc">Manage local session settings for this browser.</p>
          <div className="security-pref-row">
            <label htmlFor="securityIdleMinutes"><strong>Automatic disconnection</strong><small>Disconnect after inactivity.</small></label>
            <select className="sv-select" id="securityIdleMinutes" defaultValue="">
              <option value="">App default</option>
              <option value="5">5 minutes</option><option value="10">10 minutes</option>
              <option value="15">15 minutes</option><option value="30">30 minutes</option>
            </select>
          </div>
          <label className="security-pref-row">
            <span><strong>Trusted reconnection</strong><small>Only reconnect the previously authorized account.</small></span>
            <input type="checkbox" id="securityAutoReconnect" defaultChecked />
          </label>
          <label className="security-pref-row">
            <span><strong>Session expiration warning</strong><small>Warn before the idle timeout.</small></span>
            <input type="checkbox" id="securityWarn" defaultChecked />
          </label>
          <label className="security-pref-row">
            <span><strong>New recipient warning</strong><small>Flag recipients outside this wallet's address book.</small></span>
            <input type="checkbox" id="securityNewRecipient" defaultChecked />
          </label>
          <div className="security-pref-row">
            <span><strong>Mandatory transfer checks</strong><small>Signing and submission are not enabled in this alpha.</small></span>
            <span className="security-tag">Required</span>
          </div>
          <div className="security-pref-row">
            <span><strong>Address allowlist</strong><small>Managed separately for each wallet and network.</small></span>
            <button type="button" className="btn" id="securityAllowlist">Configure</button>
          </div>
          <p className="security-meta" id="securityPreferencesStatus" role="status" />
          <div className="security-legacy" id="securityLegacy" hidden>
            <h3>Previous address book</h3>
            <p>Copy your previous local contacts into the connected wallet and network. Approval flags will be reset.</p>
            <button type="button" id="securityMigrate" className="btn">Copy previous addresses</button>
          </div>
        </div>
        <div className="security-card">
          <div className="security-activity-head"><h2>Security activity</h2><button type="button" id="securityClearActivity" className="btn btn-small">Clear</button></div>
          <p className="security-desc">Recent events in this page session. No signatures or private keys are stored.</p>
          <div id="securityActivity" className="security-activity" aria-live="polite" />
        </div>
      </div>
    </section>
    </>
  )
}
