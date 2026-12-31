export function TransferPage() {
  return (
    <section className="view" id="send">
      <div className="heading">
        <div>
          <h1 id="modeHeading">{"New transfer"}</h1>
        </div>
        <div className="available-balance" title="Available balance of the selected asset">
          <span className="balance-wallet" aria-hidden="true">
            <svg className="svg-icon" viewBox="0 0 24 24">
              <use href="#sv-wallet" />
            </svg>
          </span>
          <div>
            <span className="balance-label">{"Available balance"}</span>
            <strong id="sendBalance">{"—"}</strong>
          </div>
        </div>
      </div>
      <div className="section-grid">
        <div className="card card-pad">
          <div className="steps" aria-label="Transfer flow">
            <div className="step active" id="s1">
              <i>{"1"}</i>
              {" Prepare"}
            </div>
            <span className="step-line" />
            <div className="step" id="s2">
              <i>{"2"}</i>
              {" Review"}
            </div>
            <span className="step-line" />
            <div className="step" id="s3">
              <i>{"3"}</i>
              {" Confirm"}
            </div>
          </div>
          <div className="mode-shared" id="sharedRecipientBlock" hidden>
            <div className="section-heading">
              <h2>{"Destination wallet"}</h2>
            </div>
            <div id="sharedRecipientField" />
            <p>{"All assets will be sent to this Solana address"}</p>
          </div>
          <div id="globalAssetBlock">
            <div className="section-heading">
              <div>
                <h2>{"Asset to transfer"}</h2>
              </div>
            </div>
            <div className="asset-control">
              <div className="asset-icon" id="assetIcon">
                <svg className="svg-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <use href="#sv-solana" />
                </svg>
              </div>
              <select className="sv-select" id="asset" aria-label="Asset to transfer" defaultValue="SOL">
                <option value="SOL">{"Solana (SOL)"}</option>
                <option value="USDC">{"USD Coin (USDC)"}</option>
                <option value="BOCE">{"Bloject (BOCE)"}</option>
              </select>
              <div className="balance">
                {"Available balance"}
                <b id="balance">{"—"}</b>
              </div>
            </div>
            <div className="rule" />
          </div>
          <div className="section-heading">
            <div>
              <h2>
                <span id="rowHeadingText">{"Recipients"}</span>
                {" "}
                <span id="count">{"(1)"}</span>
              </h2>
              <p className="sub" id="rowHelp">{"Enter the address and amount for each transfer"}</p>
            </div>
            <div className="toolbar">
              <button className="btn btn-small" id="clear">
                <svg className="svg-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <use href="#sv-trash" />
                </svg>
                {" Clear"}
              </button>
              <input type="file" id="csv" accept=".csv,text/csv" hidden />
            </div>
          </div>
          <div className="recipients-scroll" id="recipientsScroll" role="region" aria-labelledby="rowHeadingText" tabIndex={0}>
            <div className="recipient-head" id="recipientHead">
              <span>{"Solana address"}</span>
              <span style={{"textAlign": "right"}}>{"Amount"}</span>
              <span />
            </div>
            <div id="recipients" />
          </div>
          <button className="add" id="add">
            <svg className="svg-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <use href="#sv-plus" />
            </svg>
            {" "}
            <span id="addLabel">{"Add recipient"}</span>
          </button>
          <div id="error" className="error" role="alert" hidden />
        </div>
        <div className="side-stack">
          <div className="card summary">
            <h2>{"Transfer summary"}</h2>
            <div className="summary-top">
              <small id="totalLabel">{"Total to transfer"}</small>
              <div className="total">
                <strong id="total">{"0"}</strong>
                <span id="sym">{"SOL"}</span>
              </div>
              <div id="modeTotals" className="mode-totals" hidden />
              <p id="summaryNote" className="mode-note" hidden>{"Totals by asset, without combining different currencies"}</p>
            </div>
            <div className="metrics">
              <div className="metric">
                <span>{"Recipients"}</span>
                <b id="num">{"0"}</b>
              </div>
              <div className="metric">
                <span>{"Prepared transfers"}</span>
                <b id="sendCount">{"0"}</b>
              </div>
              <div className="metric">
                <span>{"Network"}</span>
                <b data-network-label="">{"Solana"}</b>
              </div>
              <div className="metric">
                <span>{"Network fee"}</span>
                <b id="networkFee">{"—"}</b>
              </div>
              <div className="metric">
                <span>{"Remaining balance (excluding fees)"}</span>
                <b id="remaining">{"—"}</b>
              </div>
            </div>
            <button className="btn btn-accent review-btn" id="review">
              {"Review transfer "}
              <svg className="svg-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <use href="#sv-right" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
