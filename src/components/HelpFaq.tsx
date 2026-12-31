import { isValidElement, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { APP_CONFIG, networkName } from '../config/app'

function nodeText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(nodeText).join(' ')
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeText(node.props.children)
  return ''
}

const groups = [
  {
    id: "start",
    title: "Getting started",
    items: [
      {
        question: "What does Solventify do?",
        body: (
          <div className="help-answer">
            <p>{"Solventify is a Bloject application designed to prepare Solana asset transfers from a single interface. Its goal is to enable multiple transfers in one transaction with one signature once transaction integration is available."}</p>
          </div>
        ),
      },
      {
        question: "Which wallets are supported?",
        body: (
          <div className="help-answer">
            <p>{"The interface is designed for Phantom, Solflare and Backpack. Wallet connections will be available once their adapters have been implemented and verified. Use wallets only from their official websites."}</p>
          </div>
        ),
      },
      {
        question: "Which assets can I select?",
        body: (
          <div className="help-answer">
            <p>{"The interface lets you select SOL, USDC and BOCE. Actual balances and availability depend on the wallet, network and integration of each asset. Always verify the correct mint before authorizing a future transfer."}</p>
          </div>
        ),
      },
      {
        question: "Are real funds being sent currently?",
        body: (
          <div className="help-answer">
            <p>{"No. This version allows you to prepare drafts and review details, but live wallet connections, fee estimation, signing and submission are still pending. The confirmation button remains disabled."}</p>
            <p>
              {"The current version is configured for "}
              <strong data-network-name="">{networkName()}</strong>
              {". Never enter private keys or recovery phrases."}
            </p>
          </div>
        ),
      },
    ],
  },
  {
    id: "transfer",
    title: "Transfers and balances",
    items: [
      {
        question: "What transfer modes are available?",
        body: (
          <div className="help-answer">
            <ul>
              <li>
                <strong>{"One asset to multiple wallets:"}</strong>
                {" select one currency and add one or more addresses with their amounts."}
              </li>
              <li>
                <strong>{"Multiple assets to one wallet:"}</strong>
                {" enter a shared destination address and select the assets to send."}
              </li>
              <li>
                <strong>{"Multiple assets to multiple wallets:"}</strong>
                {" select the asset and destination in each row; the same wallet can receive different assets."}
              </li>
            </ul>
          </div>
        ),
      },
      {
        question: "How do I prepare a transfer?",
        body: (
          <div className="help-answer">
            <ol>
              <li>{"Select a mode from Transfer."}</li>
              <li>{"Enter public Solana addresses, or select them from your address book, and enter the amounts."}</li>
              <li>{"Check the totals, recipients and remaining balance."}</li>
              <li>{"Select “Review transfer.” Real transaction confirmation is not yet integrated."}</li>
            </ol>
          </div>
        ),
      },
      {
        question: "What does the MAX button do?",
        body: (
          <div className="help-answer">
            <p>{"MAX fills the row with the known available balance of the asset, minus amounts assigned to other rows for the same asset. It remains disabled if no verifiable balance is available."}</p>
            <p>{"For SOL, this calculation does not yet reserve the network fee; leave enough SOL for fees once submission is enabled."}</p>
          </div>
        ),
      },
      {
        question: "Why can't I enter certain amounts?",
        body: (
          <div className="help-answer">
            <p>{"Amounts must be positive, numeric and compatible with the configured decimal precision of the asset. The application validates known balances and rejects duplicate asset-recipient combinations. Changing currencies may clear an incompatible amount."}</p>
          </div>
        ),
      },
      {
        question: "How much does a transfer cost?",
        body: (
          <div className="help-answer">
            <p>{"The final fee will depend on the network, transaction instructions and required accounts. Fee estimation is currently pending. The remaining balance displayed in the transfer view excludes network fees."}</p>
          </div>
        ),
      },
      {
        question: "How many transfers can I prepare?",
        body: (
          <div className="help-answer">
            <p>
              {"This interface allows up to "}
              <strong id="helpRowLimit">{APP_CONFIG.maxTransferRows}</strong>
              {" rows per draft. The multiple-assets-to-one-wallet mode is also limited to the available assets, without duplicates. This interface limit does not guarantee that every row can be executed in a single transaction; transaction size and capacity must be checked before signing."}
            </p>
          </div>
        ),
      },
      {
        question: "Why are my assets or balances displayed as “—”?",
        body: (
          <div className="help-answer">
            <p>{"The symbol indicates that data is unavailable, not necessarily that the balance is zero. Retrieving balances and valuations depends on the wallet connection and data service, which are not yet integrated in this version."}</p>
          </div>
        ),
      },
    ],
  },
  {
    id: "security",
    title: "Addresses and security",
    items: [
      {
        question: "How do I save and organize recipients?",
        body: (
          <div className="help-answer">
            <p>
              {"In "}
              <button type="button" className="help-inline-link" data-view="addresses">{"Address Management"}</button>
              {", select Add to save one or more addresses. Choose a label and a specific asset, or Universal to use the address with any supported asset. You can then search, edit, copy, delete or select saved addresses when preparing a transfer."}
            </p>
          </div>
        ),
      },
      {
        question: "What is the allowlist and how do I enable it?",
        body: (
          <div className="help-answer">
            <p>
              {"In "}
              <button type="button" className="help-inline-link" data-view="addresses">{"Address Management"}</button>
              {", open Configure allowlist, enable the restriction and mark authorized addresses. When enabled, Solventify prevents the review of drafts containing destinations not authorized for the selected asset."}
            </p>
            <p>{"This is a local application control, not a change to wallet permissions or a guarantee of address ownership."}</p>
          </div>
        ),
      },
      {
        question: "Where are my addresses stored? Can I export them?",
        body: (
          <div className="help-answer">
            <p>{"The address book uses the browser's local storage. You can export visible addresses as a CSV file from Address Management. Remote synchronization is not yet available. Clearing browser data, switching browsers or losing access to that storage may result in the loss of saved addresses. "}</p>
          </div>
        ),
      },
      {
        question: "What does the Security Center check?",
        body: (
          <div className="help-answer">
            <p>
              {"The "}
              <button type="button" className="help-inline-link" data-view="security">{"Security Center"}</button>
              {" checks HTTPS, Internet status, the wallet, address formats, amounts and duplicates, the allowlist and configured RPC status. It does not verify address ownership or scan your device for malware or malicious extensions."}
            </p>
          </div>
        ),
      },
      {
        question: "How do I protect my wallet before signing?",
        body: (
          <div className="help-answer">
            <p>{"Make sure you are on the official website. Check the network, complete address, asset, amount and details displayed by your wallet. Reject unexpected signature requests. Never share your recovery phrase, private key, password or access codes, even with someone claiming to represent Bloject."}</p>
          </div>
        ),
      },
    ],
  },
  {
    id: "status",
    title: "Notifications and troubleshooting",
    items: [
      {
        question: "What do Solventify alerts mean?",
        body: (
          <div className="help-answer">
            <p>{"Toast notifications show the result of an action or the status of an operation:"}</p>
            <ul>
              <li>
                <strong>{"Green:"}</strong>
                {" action completed successfully."}
              </li>
              <li>
                <strong>{"Red:"}</strong>
                {" error or failure."}
              </li>
              <li>
                <strong>{"Gold:"}</strong>
                {" warning or review required."}
              </li>
              <li>
                <strong>{"Teal:"}</strong>
                {" information or processing in progress. "}
              </li>
            </ul>
            <p>{"A prepared draft notification does not mean a transfer has been confirmed."}</p>
          </div>
        ),
      },
      {
        question: "Where can I view notifications and history?",
        body: (
          <div className="help-answer">
            <p>{"The bell in the header opens the notification center, where you can review recorded alerts and mark them as read. Not all Toast messages are added to the center; recorded alerts are kept in memory during the session."}</p>
            <p>
              <button type="button" className="help-inline-link" data-view="history">{"History"}</button>
              {" is intended for your own network-confirmed operations retrieved through the future history adapter. Drafts are not recorded as real transfers."}
            </p>
          </div>
        ),
      },
      {
        question: "What is the difference between Internet, RPC and the Solana network?",
        body: (
          <div className="help-answer">
            <p>
              <strong>{"Internet:"}</strong>
              {" indicates the connection status reported by the browser. "}
              <strong>{"RPC:"}</strong>
              {" is the service used to query the Solana network; select its indicator to repeat the read-only check. "}
              <strong>{"Solana:"}</strong>
              {" shows the configured network environment. "}
            </p>
            <p>{"Being online does not mean the RPC is available or that a transaction is confirmed. If “Not configured” appears, no RPC endpoint has been configured."}</p>
          </div>
        ),
      },
      {
        question: "What is the difference between Devnet, Testnet and Mainnet?",
        body: (
          <div className="help-answer">
            <p>{"Devnet and Testnet are development and testing environments. Mainnet is the production network. The wallet network must match the network configured in the application. The header displays the active environment; switching networks requires reviewing configuration and the relevant assets."}</p>
          </div>
        ),
      },
      {
        question: "What should I do if an error occurs or confirmation is missing?",
        body: (
          <div className="help-answer">
            <p>{"Check your connection, RPC, network and draft details. If a future transaction has been submitted but its confirmation is unverified, check its public signature in the appropriate network explorer before retrying. If the issue persists, contact official support and include the error message and public signature, if available."}</p>
          </div>
        ),
      },
    ],
  },
]

function normalize(value: string) {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

export function HelpFaq() {
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const words = normalize(query).split(/\s+/).filter(Boolean)
  const results = groups.map(group => ({
    ...group,
    items: group.items.map(item => ({
      ...item,
      visible: words.every(word => normalize(group.title + ' ' + item.question + ' ' + nodeText(item.body)).includes(word)),
    })),
  }))
  const anyMatch = results.some(group => group.items.some(item => item.visible))
  const reset = () => { setQuery(''); input.current?.focus() }

  return (
    <>
      <div className="help-search" role="search">
        <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#sv-search" /></svg>
        <input ref={input} id="helpSearch" type="search" aria-label="Search questions and answers"
          placeholder="Search for a question, asset or feature…" autoComplete="off"
          value={query} onChange={event => setQuery(event.target.value)} />
        <button type="button" className="help-clear" id="helpSearchClear" aria-label="Clear search" hidden={!query} onClick={reset}>
          <svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#sv-x" /></svg>
        </button>
      </div>
      <div className="faq" id="helpFaq">
        {results.map(group => (
          <section key={group.id} className="help-group" data-help-group={group.id}
            aria-labelledby={'helpGroup-' + group.id} hidden={!group.items.some(item => item.visible)}>
            <h2 id={'helpGroup-' + group.id}>{group.title}</h2>
            {group.items.map(item => (
              <details key={item.question} hidden={!item.visible}>
                <summary><span>{item.question}</span><svg className="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#sv-chevron" /></svg></summary>
                {item.body}
              </details>
            ))}
          </section>
        ))}
      </div>
      <div className="help-no-results" id="helpNoResults" hidden={anyMatch}>
        <h2>No questions found</h2>
        <p>Try another search term or show all questions again.</p>
        <button type="button" className="btn" id="helpReset" onClick={reset}>Reset search</button>
      </div>
    </>
  )
}
