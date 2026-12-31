import type { CSSProperties } from 'react'

export function Header() {
  return (
    <header className="topbar">
      <div className="mobile-brand">
        <button type="button" id="mobileNavOpen" aria-label="Open navigation menu" aria-controls="appSidebar" aria-expanded="false">
          <svg className="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
            <path d="M3 6h18M3 12h18M3 18h18" />
          </svg>
        </button>
        <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true">
          <use href="#sv-brand" />
        </svg>
        <span className="brand-mobile-name">{"Solventify"}</span>
      </div>
      <div className="header-status-group">
        <div className="crumb connection-status" id="connectionStatus" role="status" aria-live="polite" title="Status reported by the browser; does not verify Internet access or the Solana RPC">
          <svg className="connection-wifi" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M2 8.5a15 15 0 0 1 20 0M5 12a10.5 10.5 0 0 1 14 0M8.5 15.5a5.2 5.2 0 0 1 7 0" />
            <circle cx="12" cy="19" r="1.1" fill="currentColor" stroke="none" />
            <g className="wifi-off">
              <path d="M3 3l18 18" stroke="var(--paper, #fff)" strokeWidth="4" />
              <path d="M3 3l18 18" />
            </g>
          </svg>
          <b>{"Internet:"}</b>
          {" "}
          <span id="connectionValue">{"Checking"}</span>
        </div>
        <button type="button" className="rpc-status" id="rpcStatus" data-state="notConfigured" aria-label="Check Solana RPC: not configured" title="Solana RPC not configured">
          <svg className="rpc-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <rect x="3" y="3" width="18" height="7" rx="1.5" />
            <rect x="3" y="14" width="18" height="7" rx="1.5" />
            <path d="M7 6.5h.1M7 17.5h.1M11 6.5h6M11 17.5h6" />
          </svg>
          <strong>{"RPC:"}</strong>
          {" "}
          <span id="rpcValue" role="status" aria-live="polite">{"Not configured"}</span>
        </button>
        <span className="configured-network" title="Network configured for development; does not imply RPC cluster verification">
          <svg className="network-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
            <path d="M5 4h16l-3.5 4H1.5zM5 13h16l-3.5-4H1.5zM5 16h16l-3.5 4H1.5z" />
          </svg>
          <b>{"Solana:"}</b>
          <span data-network-name="">{"Devnet"}</span>
        </span>
      </div>
      <div className="top-actions">
        <div className="header-tools">
          <a href="https://github.com/blojectlabs/solventify" target="_blank" rel="noopener noreferrer" className="header-tool header-developers" id="developerLink" aria-label="Bloject Labs on GitHub" title="Bloject Labs on GitHub">
            <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <use href="#sv-code" />
            </svg>
          </a>
          <button className="header-tool header-share" id="shareOpen" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="shareModal" aria-label="Share Solventify" title="Share Solventify">
            <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true">
              <use href="#sv-share" />
            </svg>
          </button>
          <div className="header-popover share-popover" id="shareModal" hidden>
            <div className="popover-panel share-modal" role="dialog" aria-labelledby="shareTitle">
              <div className="modal-head">
                <h2 id="shareTitle">{"Share Solventify"}</h2>
                <button type="button" className="close" data-close="shareModal" aria-label="Close">
                  <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="#sv-x" />
                  </svg>
                </button>
              </div>
              <p className="share-intro">{"Share the Solventify link"}</p>
              <div className="share-grid">
                <a className="share-option" data-share="x" target="_blank" rel="noopener noreferrer">
                  <span className="share-circle" style={{"--share-color": "#171717"} as CSSProperties}>
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M17.3 3H21l-7.9 9L22 21h-7l-5.2-6.7L4 21H.4l7.8-9L0 3h7.2l4.7 6.1L17.3 3ZM16.1 19h2L6.1 4.9H4L16.1 19Z" />
                    </svg>
                  </span>
                  {" X (Twitter) "}
                </a>
                <a className="share-option" data-share="facebook" target="_blank" rel="noopener noreferrer">
                  <span className="share-circle" style={{"--share-color": "#1877f2"} as CSSProperties}>
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M14 22v-9h3l.5-3.5H14V7.2c0-1 .3-1.7 1.8-1.7H18V2.4A25 25 0 0 0 15.4 2C12.5 2 10 3.8 10 7v2.5H7V13h3v9z" />
                    </svg>
                  </span>
                  {" Facebook "}
                </a>
                <a className="share-option" data-share="telegram" target="_blank" rel="noopener noreferrer">
                  <span className="share-circle" style={{"--share-color": "#229ed9"} as CSSProperties}>
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M21.5 3.2 2.6 10.5c-1.3.5-1.3 1.2-.2 1.6l4.8 1.5 11-6.9c.5-.3 1-.1.6.3l-9 8.1-.3 4.4c.6 0 .8-.2 1.2-.6l2.3-2.2 4.7 3.5c.9.5 1.5.2 1.7-.9L23 4.7c.3-1.4-.6-2-1.5-1.5z" />
                    </svg>
                  </span>
                  {" Telegram "}
                </a>
                <a className="share-option" data-share="reddit" target="_blank" rel="noopener noreferrer">
                  <span className="share-circle" style={{"--share-color": "#ff4500"} as CSSProperties}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <ellipse cx="12" cy="14" rx="8" ry="5.5" />
                      <path d="M12 8.5 13.5 3l5 1.3M4.1 12.6a2.5 2.5 0 1 1 2-3m11.8 0a2.5 2.5 0 1 1 2 3M9 16.4q3 2 6 0" />
                      <circle cx="19.7" cy="4.7" r="1.8" />
                      <circle cx="9" cy="13.5" r=".9" fill="currentColor" />
                      <circle cx="15" cy="13.5" r=".9" fill="currentColor" />
                    </svg>
                  </span>
                  {" Reddit "}
                </a>
                <a className="share-option" data-share="whatsapp" target="_blank" rel="noopener noreferrer">
                  <span className="share-circle" style={{"--share-color": "#229b55"} as CSSProperties}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M20.8 11.7a8.8 8.8 0 0 1-13 7.8L3 21l1.4-4.7a8.8 8.8 0 1 1 16.4-4.6Z" />
                      <path fill="currentColor" stroke="none" d="M8.2 7.2c.3-.4 1-.5 1.3 0l1.1 2.1c.2.4 0 .7-.4 1.1l-.5.5c.6 1.4 1.7 2.5 3.2 3.2l.6-.7c.3-.4.6-.5 1-.3l2 1c.5.2.6.6.3 1.1-.6 1.2-2 1.6-3.3 1.1-3.3-1.2-5.8-3.7-6.5-6.4-.3-1.2.2-2.2 1.2-2.7Z" />
                    </svg>
                  </span>
                  {" WhatsApp "}
                </a>
                <button type="button" className="share-option" id="shareCopyLink">
                  <span className="share-circle" style={{"--share-ink": "var(--ink)"} as CSSProperties}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <use href="#sv-copy" />
                    </svg>
                  </span>
                  {" Copy link "}
                </button>
                <button type="button" className="share-option embed" id="shareCopyEmbed">
                  <span className="share-circle" style={{"--share-ink": "var(--ink)"} as CSSProperties}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <use href="#sv-code" />
                    </svg>
                  </span>
                  {" Copy iframe code "}
                </button>
              </div>
              <p className="share-feedback" id="shareFeedback" role="status" hidden />
              <div className="share-manual" id="shareManualWrap" hidden>
                <textarea id="shareManual" readOnly aria-label="Text to copy manually" />
              </div>
            </div>
          </div>
          <button className="header-tool" id="notificationsOpen" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="notificationsModal" aria-label="Notifications" title="Notifications">
            <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <use href="#sv-bell" />
            </svg>
            <span className="notification-count" id="notificationCount" aria-hidden="true" hidden>{"0"}</span>
          </button>
          <div className="header-popover notification-popover" id="notificationsModal" hidden>
            <div className="popover-panel" role="dialog" aria-labelledby="notificationsTitle">
              <div className="modal-head">
                <h2 id="notificationsTitle">{"Notifications"}</h2>
                <button type="button" className="close" data-close="notificationsModal" aria-label="Close notifications">
                  <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <use href="#sv-x" />
                  </svg>
                </button>
              </div>
              <div className="notification-toolbar">
                <span className="notification-summary" id="notificationSummary" role="status">{"0 unread"}</span>
                <button type="button" className="notification-mark-all" id="notificationReadAll" disabled>{"Mark all as read"}</button>
              </div>
              <div className="notification-scroll" id="notificationScroll" tabIndex={0} role="region" aria-label="Notification list">
                <div className="notification-empty" id="notificationEmpty">
                  <span className="notification-icon" aria-hidden="true">
                    <svg className="svg-icon" viewBox="0 0 24 24">
                      <use href="#sv-bell" />
                    </svg>
                  </span>
                  <strong>{"No notifications"}</strong>
                  <p>{"Your alerts and updates will appear here."}</p>
                </div>
                <ul className="notification-list" id="notificationList" hidden />
              </div>
            </div>
          </div>
          <span className="header-divider" aria-hidden="true" />
        </div>
        <button className="btn btn-primary" id="connect" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="walletModal">
          <img className="icon-page" src="images/solana.png" alt="" />
          <span className="connect-label">{"Connect wallet"}</span>
        </button>
        <div className="header-popover wallet-popover" id="walletModal" hidden>
          <div className="popover-panel" role="dialog" aria-labelledby="walletTitle">
            <div className="modal-head">
              <h2 id="walletTitle">{"Connect wallet"}</h2>
              <button className="close" data-close="walletModal" aria-label="Close" />
            </div>
            <p>{"Select the wallet you want to connect."}</p>
            <p id="walletMessage" className="error" role="status" hidden />
            <div className="wallet-options">
              <button className="wallet-option" data-wallet="Phantom">
                <span className="wallet-icon" style={{"backgroundImage": "initial", "backgroundPositionX": "initial", "backgroundPositionY": "initial", "backgroundSize": "initial", "backgroundRepeat": "initial", "backgroundAttachment": "initial", "backgroundOrigin": "initial", "backgroundClip": "initial", "backgroundColor": "rgb(118, 99, 201)"}}>
                  <img src="images/phantom.webp" alt="" />
                </span>
                <span>
                  <strong>{"Phantom"}</strong>
                </span>
              </button>
              <button className="wallet-option" data-wallet="Solflare">
                <span className="wallet-icon" style={{"backgroundImage": "initial", "backgroundPositionX": "initial", "backgroundPositionY": "initial", "backgroundSize": "initial", "backgroundRepeat": "initial", "backgroundAttachment": "initial", "backgroundOrigin": "initial", "backgroundClip": "initial", "backgroundColor": "rgb(229, 130, 58)"}}>
                  <img src="images/solflare.webp" alt="" />
                </span>
                <span>
                  <strong>{"Solflare"}</strong>
                </span>
              </button>
              <button className="wallet-option" data-wallet="Backpack">
                <span className="wallet-icon" style={{"backgroundImage": "initial", "backgroundPositionX": "initial", "backgroundPositionY": "initial", "backgroundSize": "initial", "backgroundRepeat": "initial", "backgroundAttachment": "initial", "backgroundOrigin": "initial", "backgroundClip": "initial", "backgroundColor": "rgb(202, 79, 87)"}}>
                  <img src="images/backpack.webp" alt="" />
                </span>
                <span>
                  <strong>{"Backpack"}</strong>
                </span>
              </button>
            </div>
            <button className="btn" id="disconnect" hidden>
              <svg className="svg-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <use href="#sv-logout" />
              </svg>
              {" Disconnect wallet"}
            </button>
          </div>
        </div>
      </div>
    </header>
  )
}
