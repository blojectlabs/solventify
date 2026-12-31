# Migration notes

The supplied Solventify alpha HTML was migrated into React, TypeScript and Vite while preserving its existing markup, styling and functionality.

## Implementation

- The original head metadata and structured data remain in `index.html`.
- The interface is composed of JSX/TSX layouts, page components and modal components rather than a raw HTML injection or iframe.
- The stylesheet retains the original cascade and responsive breakpoints.
- The preloader and Help Center search use React state.
- Address format checks and exact base-unit arithmetic live in typed domain modules.
- The existing transfer, address-book, navigation, notification, diagnostics and wallet placeholder behavior runs in a compatibility controller initialized by a React lifecycle hook. This is an incremental migration: the controller still updates the DOM directly, and is not a complete state-management rewrite.
- Full-page reload is used for source changes in development to avoid reconciling DOM nodes owned by the compatibility controller. Migrate the remaining interactive features to React state and components in future iterations before enabling component hot refresh.

## Restore original assets

The original image and favicon folders were not supplied. The included fallback artwork allows the app to render without missing files.

Copy the following into `public/`, replacing the fallback assets:

```text
public/
  favicon.ico
  favicon/
    apple-touch-icon.png
    favicon-16x16.png
    favicon-32x32.png
    site.webmanifest
    ...other files from the original favicon folder
  images/
    solana.png
    phantom.webp
    solflare.webp
    backpack.webp
```

Keep the original file names and directory structure.

## Preserve integration boundaries

`src/config/app.ts` retains the original Devnet configuration, blank RPC URL, blank expected genesis hash and unconfigured SPL mints. `src/config/integration.js` keeps the adapters disabled. Do not put confidential values into this frontend or enable real signing/submission until implementations have been reviewed and tested.

The address book uses `solventify.addressbook.v1` in browser local storage, as in the original. Storage is origin-specific; existing saved addresses from another origin do not move automatically. Export or securely back up existing addresses before migrating origins.

## Checks

Run `npm ci`, `npm test`, `npm run typecheck`, `npm run build` and `npm run dev`. The project was checked with the original and migrated interface in Chromium using the same fallback assets, including desktop and mobile navigation, draft review, wallet-unavailable messaging, address saving and persistence, Help search and security checks. This does not constitute a blockchain integration test or security audit.
