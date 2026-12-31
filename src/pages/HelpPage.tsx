import { HelpFaq } from '../components/HelpFaq'

export function HelpPage() {
  return (
    <section className="view" id="help" aria-labelledby="helpHeading">
      <div className="heading">
        <div>
          <h1 id="helpHeading">{"Help Center"}</h1>
        </div>
        <div className="available-balance help-support-compact" id="helpSupport">
          <button type="button" className="balance-wallet help-copy-email" id="helpCopyEmail" aria-label="Copy support email to clipboard" title="Copy email address">
            <svg className="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="m4 7 8 6 8-6" />
            </svg>
          </button>
          <div>
            <a className="help-support-email" id="helpSupportEmail" href={"mailto:official@bloject.com?subject=Solventify%20%7C%20Support%20Request&body=Hello%20Bloject%20team%2C%0A%0ADescription%20of%20your%20issue%3A%0A%0ASolventify%20section%3A%0ANetwork%20%28Devnet%2C%20Testnet%20or%20Mainnet%29%3A%0AApplication%20version%3A%0AError%20message%20%28if%20applicable%29%3A%0APublic%20transaction%20signature%20%28if%20available%29%3A%0A%0AThank%20you."} aria-label="Send email to official@bloject.com">
              <span className="balance-label">{"Official support"}</span>
              <strong>{"official@bloject.com"}</strong>
            </a>
          </div>
        </div>
      </div>
      <div className="help-layout">
        <div className="help-main">
          <HelpFaq />
        </div>
      </div>
    </section>
  )
}
