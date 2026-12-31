export function HistoryPage() {
  return (
    <section className="view" id="history">
      <div className="heading">
        <div>
          <h1>{"Transfer history"}</h1>
          <p>{"View your recorded transfers."}</p>
        </div>
        <button className="btn" data-view="send">
          <svg className="svg-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <use href="#sv-plus" />
          </svg>
          {" New transfer"}
        </button>
      </div>
      <div className="card card-pad" id="historyBody" />
    </section>
  )
}
