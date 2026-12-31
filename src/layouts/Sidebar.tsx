export function Sidebar() {
  return (
    <aside className="sidebar" id="appSidebar" aria-label="Solventify menu">
      <div className="brand">
        <div className="mark" aria-hidden="true">
          <svg className="svg-icon brand-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <use href="#sv-brand" />
          </svg>
        </div>
        <div>
          <strong><a className="home-solventify" href="">{"Solventify"}</a></strong>
          <small>{" by Bloject"}</small>
        </div>
        <button className="mobile-drawer-close" id="mobileNavClose" type="button" aria-label="Close menu">
          <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true">
            <use href="#sv-x" />
          </svg>
        </button>
      </div>
      <nav className="nav" aria-label="Main navigation">
        <button type="button" data-view="home" className="active" aria-current="page">
          <span className="navicon">
            <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <use href="#sv-home" />
            </svg>
          </span>
          {" Home"}
        </button>
        <div className="transfer-nav">
          <button className="transfer-menu-toggle" id="transferMenuToggle" data-view="send" aria-current="false" aria-expanded="false" aria-controls="transferMenuItems">
            <span className="navicon">
              <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true">
                <use href="#sv-transfer" />
              </svg>
            </span>
            {" Transfer "}
            <svg className="svg-icon menu-chevron" viewBox="0 0 24 24" aria-hidden="true">
              <use href="#sv-chevron" />
            </svg>
          </button>
          <div className="transfer-submenu" id="transferMenuItems" role="group" hidden aria-label="Transfer modes">
            <button type="button" data-mode="oneMany" aria-current="false">{"Multi-Wallet"}</button>
            <button type="button" data-mode="manyOne">{"Multi-Asset"}</button>
            <button type="button" data-mode="manyMany">{"Combined Transfer"}</button>
          </div>
        </div>
        <button type="button" data-view="assets">
          <span className="navicon">
            <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <use href="#sv-wallet" />
            </svg>
          </span>
          {" My Assets"}
        </button>
        <button data-view="addresses">
          <span className="navicon">
            <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true">
              <use href="#sv-book" />
            </svg>
          </span>
          {" Address Management"}
        </button>
        <button data-view="history">
          <span className="navicon">
            <svg className="svg-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <use href="#sv-history" />
            </svg>
          </span>
          {" History"}
        </button>
        <button data-view="security">
          <span className="navicon">
            <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true">
              <use href="#sv-shield" />
            </svg>
          </span>
          {" Security Center"}
        </button>
        <button data-view="help">
          <span className="navicon">
            <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true">
              <use href="#sv-help" />
            </svg>
          </span>
          {" Help"}
        </button>
      </nav>
      <div className="sidebar-bottom">
        <div className="network-box" />
        <span className="network-box-content">
          <svg className="svg-icon icon-page" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <use href="#sv-brand" />
          </svg>
          {"\u00a0 "}
          <span id="appVersion">{"V 1.0.0-alpha"}</span>
        </span>
      </div>
    </aside>
  )
}
