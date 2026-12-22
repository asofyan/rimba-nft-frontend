# Development State

Snapshot date: **2026-12-22** · Node 22.23 · Vite 8.4 · Vitest 5.1 · React 19.3 · React Router 7.18 · viem 2.58

## Resume here

**State on 2026-12-22:** all phases below are finished and merged to `main`. Nothing has been deployed.
Setup on a new computer, what was built, and next steps for the whole project are in the backend repository:
[docs/development-state.md](https://github.com/asofyan/rimba-nft-store/blob/main/docs/development-state.md#resume-here).
Server deployment: [docs/deployment.md](https://github.com/asofyan/rimba-nft-store/blob/main/docs/deployment.md).

Frontend work that is still open, most useful first:

1. Try the whole flow with a real MetaMask (gap 11).
2. WETH unwrap and NFT transfer (gap 12): sellers who accept an offer receive WETH.
3. An error boundary (gap 7).

## Phases

| Phase | Scope | Status |
|---|---|---|
| 0 | CRA scaffold, Bootstrap, base layout | ✅ done |
| 1 | Login / register / logout, token storage, navbar | ✅ done |
| 2 | Auth guard (`PrivateRoute`), dashboard, wallet balance card | ✅ done |
| 3 | Gallery + mint action, NFT create/edit form | ✅ done |
| 4 | Central axios layer (`src/api.js`), friendly error messages, smoke test | ✅ done |
| 5 | 3-tier roles in UI (`hasRole`/`canSell`/`isSuperAdmin`), Users page with user status | ✅ done |
| 6 | Marketplace UI: Stage 3 (wallet sign-in, self-mint, item, collection and profile pages), Stage 4 (list, buy, cancel), Stage 5 (search, filters, WETH offers) | ✅ done |
| 7 | Stack upgrade: CRA → Vite 8 + Vitest 5, React 19, React Router 7 | ✅ done |
| 8 | Rimba theme: light and dark, phone to desktop, own icon and self-hosted font | ✅ done |

## What works today (verifiable)

```bash
npm test         # 338 tests, no backend needed
npm run build    # production bundle in build/
npm start        # http://localhost:3001
npm run e2e      # browser scenarios for Stages 3-5, starts its own stack
```

Manual check: [Try it with MetaMask](../README.md#try-it-with-metamask) in the root README.

## Known gaps / backlog

| # | Gap | Impact | Sketch of a fix |
|---|---|---|---|
| 6 | Token expiry mid-session is abrupt | User is redirected to `/login` and loses context | Interceptor message or refresh token |
| 7 | No error boundary | A render error blanks the page | Class component boundary around routes |
| 9 | Few per-page tests | Register, Dashboard and Users have no tests of their own | Testing Library cases per component with mocked `axios` |
| 10 | No external security audit | Unknown bugs could cost users money | Audit **before** any mainnet use |
| 11 | No recorded test with a real wallet or a public chain | `npm run e2e` uses its own test wallet on chain 1337 | Manual MetaMask run, then Base Sepolia |
| 12 | No transfer or WETH unwrap UI | Sellers who accept an offer receive WETH and must unwrap it elsewhere | Two more wallet actions |
| 17 | The item page shows at most 50 offers | Lower offers are hidden | Paging in `OfferList` |

## Decision log

Newest first.

**2026-12-22 — MIT license; `.env` is no longer tracked.**
The repository is public, so local settings now start from `.env.example`. Without a `.env` the app uses
`http://localhost:3000`, so nothing changes for local work.

**2026-12-22 — Rimba theme on Bootstrap variables, without a UI library.**
Colours are CSS variables in `src/index.css`, light or dark follows the system, and page layout is in `src/App.css`.
The font is stored in `src/fonts/` (SIL Open Font License), so no visitor data goes to a font service.

**2026-12-22 — Browser scenarios run against a real stack.**
`npm run e2e` starts its own MongoDB, chain, backend and website, and checks balances and owners on
chain, not only on the page. Mocked tests cannot notice when real backend answers differ from the
mocks, such as its backdated `startTime`. It uses a copy of the backend, so real data is never touched.

**2026-12-22 — Orders that can revive must be cancelled first.**
Moving an NFT, or removing an approval, makes an order inactive but does not cancel its signature. A
later approval or more WETH would revive it at the old price. The app checks before asking for any
approval, because an approval alone is enough to revive an order.

**2026-12-22 — The fee address and collection are pinned at build time.**
The API supplies both, so a hacked API could send the fee or the approval elsewhere. The pins are
optional on chain 1337, where addresses belong to a local deploy, and required everywhere else.

**2026-12-22 — The app checks every order itself.**
The backend builds orders, but the user signs them. `assertOrderMatches()` compares each part with the
screen and the chain, and the EIP-712 types are fixed in the code. The cost is that a change to the order
format needs a change in both repositories.

**2026-12-22 — A pending mint is kept in `sessionStorage`.**
Without it, a reload during a slow mint offered **Mint** again and could create two tokens.

**2026-12-22 — Gallery filters live in the URL.**
Same reason as page and sort in Stage 2. Prices in the URL are in ETH, and are converted to wei for the API.

**2026-12-22 — viem directly, loaded on demand.**
Visitors who only browse do not download it. The app needs few contract calls, so a wallet UI kit was
not added; EIP-6963 covers choosing between installed wallets.

**2026-12-22 — Users mint from their own wallet; `bidPrice` left the UI.**
Custodial minting is gone from the backend, so only the uploader can mint, not a SuperAdmin. The price
of an NFT is now its signed listing. The API still accepts `bidPrice`, but the app neither shows nor sends it.

**2026-12-22 — Stage 2: public gallery, item page, My NFTs.**
`/` opens the gallery, so visitors see items before they log in. Page and sort live in
the URL, which keeps the Back button and shared links correct. "My NFTs" lists uploads,
not wallet holdings, because wallet addresses are not verified yet.

**2026-12-22 — Phase 7 implemented: Create React App replaced by Vite.**
CRA is unmaintained and gets no security patches; over the whole upgrade
`npm audit` went from 81 findings to 0. Vite keeps the app a plain SPA, so
no component had to be rewritten, and Vitest reuses the same config. React 19 and
React Router 7 followed in separate commits. Kept on purpose: port 3001 (the
backend's `CORS_ORIGIN`) and the `build/` output folder. Changed: files with JSX
are `.jsx`, `index.html` sits at the repo root, `REACT_APP_API_URL` became
`VITE_API_URL`, and the port moved from `.env` to `vite.config.mjs`. `strictPort`
makes a port conflict fail at startup instead of as a CORS error later.

**2026-10-26 — Phase 5 implemented: capability helpers + Users page.**
`isAdmin()` was replaced by `canSell()` (SuperAdmin/Subscriber) and
`isSuperAdmin()`; nav and buttons follow those helpers instead of comparing role
strings. New `/users` page (SuperAdmin) renders the server's status report and
calls the existing deactivate/reactivate endpoints; the current user's own
"Deactivate" button is disabled because the API rejects self-deactivation.
`PrivateRoute` gained a `roles` prop and redirects to `/dashboard`.

**2026-10-26 — Capability helpers (`canSell()`) instead of comparing role strings at call sites.**
Adding a third role would otherwise mean editing every `role === 'Admin'` check.
Capability helpers keep the call sites stable when the role model changes.

**2026-10-26 — Role guards redirect to `/dashboard`, they do not render a 403 page.**
Fewer states to design and test; a wrong-role deep link quietly lands the user
somewhere useful. Revisit if operators ask for an explicit "not allowed" screen.

**2026-10-26 — Keep the JWT in `localStorage`, no refresh token.**
Simple for a local demo; the trade-off is XSS exposure and a hard 1 h expiry
boundary. A cookie-based session belongs to a later security pass.

**2026-10-26 — No state library yet.**
Pages fetch on mount and refetch after mutations. With ≤ 3 screens this is less
code than React Query's cache plumbing; revisit when bid/buy introduce
cross-page state.

## How to continue

1. Read [architecture.md](architecture.md) for routes and data flow.
2. Check the backend contract for the endpoint you need in
   `../backend/docs/api.md` — do not invent payloads.
3. Implement, then update: this file (status + decision), `architecture.md`
   (route/module), `roles-and-ui.md` (visibility).
4. Verify with `npm test` and `npm run build`
   before committing.
