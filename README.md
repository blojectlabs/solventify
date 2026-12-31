# Solventify

React frontend for Solventify by Bloject Labs, a Solana multi-wallet and multi-asset transfer application.

**Version:** 1.0.0-alpha · **Environment:** Devnet · **Status:** In development

## Getting started

Requirements: Node.js 22.12+ (Node.js 24 LTS recommended) and npm.

```bash
npm ci
npm run dev
```

Open the local address printed by Vite, normally `http://localhost:5173/`.

```bash
npm run typecheck
npm test
npm run build
npm run preview
```

The production bundle is generated in `dist/`.

## Features

- Dashboard, asset overview and transfer history interface
- Multi-wallet, multi-asset and combined transfer drafts
- Public Solana address validation and precise integer-based amounts
- Asset selectors and balance-aware MAX controls
- Address book, allowlist, CSV export and browser-local persistence
- Local security diagnostics, connection status and read-only RPC checks
- Wallet selection, notifications, share controls and searchable Help Center
- Responsive sidebar, dialogs and loading animation

Wallet connection, live balances, fee estimation, signing, submission and confirmed transaction history are **not integrated** in this alpha. The confirmation button remains disabled. Drafts are not real transactions.

## Project structure

```text
public/            Images and favicons
src/
  components/      Shared UI, modal dialogs, preloader, FAQ and icons
  config/          Application configuration and pending integration adapters
  domain/          Typed address and amount validation
  hooks/           React lifecycle integration
  layouts/         Navigation, header and application shell
  pages/           Individual application views
  runtime/         Compatibility controller for the existing alpha logic
  styles/          Original responsive stylesheet
  App.tsx          React application composition
  main.tsx         Client entry point
tests/             Domain unit tests
docs/              Migration and asset instructions
```

## Assets

Copy the original `images/` and `favicon/` folders, and `favicon.ico`, into `public/` to restore the exact original artwork. Included wallet images are generic placeholder icons; the network and application fallback icons come from the inline symbols in the supplied HTML.

## Security

The frontend is public. Keep private RPC credentials, backend secrets, private keys and recovery phrases outside this repository and the browser bundle. See [SECURITY.md](SECURITY.md).

No software license was selected as part of this migration. Repository visibility does not grant an open-source license.

[Migration notes](docs/MIGRATION.md) · [Bloject](https://bloject.com) · [Solventify](https://solventify.bloject.app/)
