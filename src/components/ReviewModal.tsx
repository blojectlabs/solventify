export function ReviewModal() {
  return (
    <div className="modal-backdrop" id="reviewModal" hidden>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="reviewTitle">
        <div className="modal-head">
          <h2 id="reviewTitle">{"Review transfer"}</h2>
          <button className="close" data-close="reviewModal" aria-label="Close">
            <svg className="svg-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <use href="#sv-x" />
            </svg>
          </button>
        </div>
        <p>{"Review addresses and amounts carefully before authorizing a transfer."}</p>
        <p className="mode-note" id="reviewMode" />
        <div className="review-list" id="reviewList" />
        <div className="rule" />
        <div className="metric">
          <span>{"Total"}</span>
          <b id="reviewTotal" className="review-total-lines" />
        </div>
        <p className="mode-note" id="reviewNotice" role="status">{"Signing and submission integration is pending."}</p>
        <div className="modal-actions">
          <button className="btn" data-close="reviewModal">
            <svg className="svg-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <use href="#sv-left" />
            </svg>
            {" Back"}
          </button>
          <button className="btn btn-accent" id="confirm" disabled aria-describedby="reviewNotice">
            <svg className="svg-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <use href="#sv-check" />
            </svg>
            {" Confirm transfer"}
          </button>
        </div>
      </div>
    </div>
  )
}
