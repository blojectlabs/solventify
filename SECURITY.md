# Security

Solventify is currently an alpha interface configured for Solana Devnet. It does not submit or sign transactions.

## Reporting vulnerabilities

Report suspected security issues privately to official@bloject.com. Do not include private keys, recovery phrases, credentials or sensitive user data. Avoid publishing exploitable details in a public issue.

## Frontend boundaries

- Never request, store or transmit wallet recovery phrases or private keys
- Keep server credentials and private RPC keys on the backend
- Use only public, intentionally exposed client configuration
- Verify network, token mints, amounts, fees and transaction instructions before requesting any future signature
- Treat client-side validation and the local allowlist as interface controls, not blockchain-enforced guarantees
