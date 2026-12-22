# Rimba NFT Store — Frontend

Single-page React app (Vite + React-Bootstrap) for the Rimba NFT
Store API: sign-in with a password or a wallet, NFT gallery with search and filters, item,
collection and profile pages, and a marketplace on Seaport 1.6. SuperAdmin and Subscriber
can upload assets and mint them; SuperAdmin also administers users.

Users mint, list, buy, make offers and cancel **from their own wallet**. Neither this app nor
the backend ever holds a private key.

The backend must be running: <http://localhost:3000> (see `../backend/README.md`).

## Stack

| Concern | Tech |
|---|---|
| Runtime | React 19 |
| Build / dev server | Vite 8 |
| Routing | react-router-dom 7 |
| UI | Bootstrap 5 via react-bootstrap |
| HTTP | axios (interceptors for auth + 401 handling) |
| Wallet and chain | viem 2, loaded only when a wallet action starts |
| State | component state only, token in `localStorage` |
| Tests | Vitest 5 + Testing Library (jsdom); Playwright with Chrome for `npm run e2e` |

## Requirements

- **Node.js 22.13+** — required by the backend's Hardhat; Vitest 5 needs 22.12 (verified on Node 22.23, npm 10.9)
- The backend running and reachable at `VITE_API_URL`
- Port **3001** free — the dev server exits if it is taken
- To mint or trade: a browser wallet such as MetaMask (see [Try it with MetaMask](#try-it-with-metamask))

## Quick start

To start the whole project (database, chain, API and this site), clone the backend beside this folder and use
`../backend/tools/dev.sh setup`, then `start`. For this site alone:

```bash
npm install
npm start        # -> http://localhost:3001
```

No `.env` is needed for a default local setup: the app uses the API at
`http://localhost:3000`, and `vite.config.mjs` runs the dev server on port 3001.

## Configuration

To change a setting, copy `.env.example` to `.env`:

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_URL` | `http://localhost:3000` | Backend base URL. No trailing slash. Used by `src/api.js` |
| `VITE_FEE_RECIPIENT` | empty | Marketplace fee address. When set, orders that pay the fee to any other address are refused. **Required on public chains** |
| `VITE_COLLECTION_ADDRESS` | empty | NFT contract. When set, minting, trading and cancelling are refused if the API names another contract. **Required on public chains** |

The last two are fixed in the build on purpose: a hacked API then cannot redirect
money or approvals. Without `VITE_FEE_RECIPIENT` the local chain uses `feeRecipient`
from `GET /api/config`. On any chain other than 1337, a build without both values refuses
to mint, list, buy, offer, accept or cancel.

Supported chains are 1337 (local) and 84532 (Base Sepolia, not deployed yet). The app reads the
chain, RPC URL and contract addresses from `GET /api/config`.

The port is not an environment variable: it is set in `vite.config.mjs`
(`server.port` and `preview.port`, both `3001` with `strictPort`).

Rules that bite:

- Only variables prefixed with `VITE_` reach the browser — never put a secret in one.
- Vite **inlines** these values at build time. The dev server restarts itself
  when `.env` changes, but an existing `build/` needs a new `npm run build`.
- `strictPort` means Vite exits instead of picking another port when 3001 is
  taken. `PORT` is ignored; for a one-off port use `npm start -- --port 3100`.
- The dev server listens on `localhost` only. To reach it from another device,
  run `npm start -- --host`; the CORS rule below applies to that origin too.
- The backend allow-lists exactly one origin via `CORS_ORIGIN`
  (`http://localhost:3001` by default). If you change the frontend port, change
  `CORS_ORIGIN` in `backend/.env` too, otherwise every request fails with a
  CORS error.

### Connecting to a different backend

```dotenv
VITE_API_URL=https://api.example.com
```

and make sure that API allows this origin.

## Routes

| Route | Access | Screen |
|---|---|---|
| `/login` | public | sign in with a wallet, or with username and password |
| `/register` | public | sign-up: username, password, ETH address |
| `/logout` | public | clears token, redirects to `/login` |
| `/dashboard` | any logged-in user | username, role, ETH balance, **Link wallet** when none is linked, shortcuts |
| `/nfts` | public | gallery with search, trait, price and for-sale filters, sorting and pages. Before minting, the uploader sees **Mint** and **Edit**, a SuperAdmin **Edit** |
| `/nfts/:id` | public | item page: attributes, token data, trading, offers and on-chain activity |
| `/collections/:address` | public | items, owners, floor price, volume, sales, and the NFTs |
| `/profile/:address` | public | a wallet's NFTs, listings, offers and activity (`?tab=nfts\|listings\|offers\|activity`); you can cancel your own orders here |
| `/nfts/mine` | SuperAdmin, Subscriber | gallery limited to your own uploads |
| `/nfts/new` | SuperAdmin, Subscriber | upload asset: name, description, image, attributes |
| `/nfts/:id/edit` | SuperAdmin, Subscriber | edit name, description and attributes; locked once minted |
| `/users` | SuperAdmin | user status: role, active flag, ETH balance, NFT count, last login + deactivate/reactivate |

`/` redirects to `/nfts`. Unknown paths have no route and show only the navbar.

## First-run walkthrough

1. Start MongoDB, the Hardhat node and the backend, deploy the contracts, and seed a SuperAdmin.
   Follow *Quick start* in `../backend/README.md`; its commands run in the backend folder.
2. `npm start` here, open <http://localhost:3001>.
3. Log in as the SuperAdmin to see **My NFTs**, **Upload** and **Users**.
4. Register a normal user (`/register`). It always becomes a `Client`: it cannot upload or mint,
   but it can trade after linking a wallet.

### Try it with MetaMask

> The test keys below are public. Anyone can take funds sent to them. Use them only on the local
> chain, **never on a public network**, and preferably in a separate browser profile.

1. In MetaMask, import two of the private keys listed under `networks.node.accounts` in
   `../backend/eth-nft/hardhat.config.js`. Each account has 1000 test ETH. The first key is the
   deployer and receives the marketplace fee by default, so use the second and third:
   `0xFFcf…09f0` as seller and `0x22d4…e32b` as buyer.
2. The site asks MetaMask to add and switch to the local network. To add it by hand: RPC URL
   `http://127.0.0.1:8545`, chain ID `1337`, currency `ETH`.
3. With the seller account active, open `/login` and press **Sign in with wallet**. The first
   sign-in creates a `Subscriber` account, so no registration is needed.
4. **Upload** an asset, open it, press **Mint**, choose a royalty from 0 to 10%, and confirm.
5. On the same page enter a price and press **List for sale**: approve the NFT, then sign.
6. Log out, switch MetaMask to the buyer account, and sign in with it. Press **Buy now**, or
   make an offer in WETH: wrap ETH, approve WETH, then sign.
7. To accept an offer, sign in with the owner's account and press **Accept** on the item page.

The chain keeps its state in memory. After a restart, deploy again; minted NFTs return to
"Not minted".

## How auth works

- `POST /login` or wallet sign-in returns a JWT, stored in `localStorage.token`.
- Wallet sign-in (SIWE): the server writes a message, the wallet signs it, the server returns
  the token. No transaction and no gas.
- A password account links a wallet once, from the dashboard. A linked wallet cannot be changed.
  Minting and trading need it, and the wallet's active account must be the linked one.
- `src/api.js` attaches `Authorization: Bearer <token>` to every call. On `401`, or `403 Invalid token`, it clears the
  token and redirects to `/login`, except for wallet sign-in requests.
- `src/auth.js` decodes the JWT payload client-side (`id`, `role`, `username`, `walletAddress`)
  and treats an expired `exp` as logged out.
- `PrivateRoute` redirects to `/login` when there is no valid token.
- Role checks in the UI (`hasRole()`, `canSell()`, `canMint()`, …) are **cosmetic only** — the API enforces
  RBAC, so a Client calling admin endpoints still gets `403`.

## Trading safely

The app does not trust the API with money. Before the wallet is asked to approve, sign or pay,
`src/wallet/trade.js` checks the order against the screen, the chain and the pinned addresses, and refuses it on any difference.
Orders that could still be executed at an old price must be cancelled on chain first. Details:
[`docs/architecture.md`](docs/architecture.md#safety-guards).

**Do not use this with real money before an external security audit.**

## Scripts

| Command | What it does |
|---|---|
| `npm start` | dev server with hot reload (port from `vite.config.mjs`) |
| `npm run build` | production bundle in `build/` |
| `npm run preview` | serves the existing `build/` on port 3001 |
| `npm test` | one-shot test run (`vitest run`) |
| `npm run e2e` | browser scenarios against a real backend, contracts and Seaport |

## Tests and build

```bash
npm test
npm run build
```

338 tests in 24 files, no backend or wallet needed. Test files sit next to the code they test
(`*.test.js`, `*.test.jsx`). The largest are `src/wallet/trade.test.js` (order checks and
cancel-first rules) and `src/components/TradePanel.test.jsx` (trading on the item page).

### End-to-end scenarios

`npm run e2e` builds this app and drives it in headless Chrome with a test wallet.
It starts its own MongoDB, Hardhat node, backend and web server on ports
19100-19103 with empty data, then stops them. It works on a temporary copy of the
backend, so the real `.env`, uploads and database are never touched. Run one
scenario with `npm run e2e -- stage4`. The test wallet signs automatically, so MetaMask is not needed.

- `stage3` - wallet login, upload, mint, server crash, chain reset.
- `stage4` - list, buy, cancel and exact ETH payouts. Built with both addresses pinned.
- `stage5` - search, filters, WETH offers, exact WETH payouts, and cancel-first rules. Built without pinned addresses.

Needs Google Chrome and `npm install` in the backend. When a scenario fails, logs
and screenshots are kept and their folder is printed.

| Variable | Default | Purpose |
|---|---|---|
| `E2E_BACKEND_DIR` | `../backend` | Backend checkout to copy |
| `E2E_MONGOD` | `mongod` in `PATH`, then `../.local/mongodb-*/bin/mongod` | MongoDB program to start |
| `E2E_BASE_PORT` | `19100` | First of four ports in a row: API, website, MongoDB, chain |
| `E2E_CHROME_CHANNEL` | `chrome` | Playwright browser channel |

`../` is relative to this folder, so set the first two when running from a git worktree.

## Documentation

Living docs in [`docs/`](docs/README.md) — keep them in sync with the code:

- [`docs/architecture.md`](docs/architecture.md) — stack, modules, routes, auth, wallet and order flows, safety guards
- [`docs/roles-and-ui.md`](docs/roles-and-ui.md) — what each role sees, where the UI is gated
- [`docs/development-state.md`](docs/development-state.md) — **start here to resume work**: status, open work, known gaps, decision log
- [Deployment guide](https://github.com/asofyan/rimba-nft-store/blob/main/docs/deployment.md) — server and Base Sepolia, in the backend repository

## Project layout

```
index.html             HTML entry, loads src/index.jsx
vite.config.mjs        port, build output, Vitest setup
src/
  index.jsx            React root
  api.js               axios instance + auth/401 interceptors, getErrorMessage()
  auth.js              token and role helpers: getUser(), canSell(), canMint(), getWalletAddress(), …
  format.js            wei <-> ETH text without rounding, short addresses
  orders.js            canStillExecute(): can an order's signature still be used?
  poll.js              pollUntil(): wait until the backend has seen a transaction
  App.jsx              router + navbar
  wallet/
    providers.js       find and choose a browser wallet (EIP-6963)
    wallet.js          connect, switch chain, sign in, link
    trade.js           mint, list, offer, buy, accept, cancel, and all order checks
    abi.js, errors.js  contract ABIs, error messages
  components/          pages and their parts (see docs/architecture.md)
e2e/
  run.cjs              runs the scenarios
  helper.cjs           starts the stack, page actions, chain reads
  testWallet.cjs       wallet for tests
  stage3.cjs … stage5.cjs
```

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Page loads but every request fails, console shows a CORS error | backend `CORS_ORIGIN` does not match this origin exactly (protocol + port) — fix `backend/.env` and restart the backend |
| `Network Error` / `ERR_CONNECTION_REFUSED` | backend not running, or `VITE_API_URL` wrong |
| Instant redirect to `/login` | token missing or expired (1 h) → log in again |
| `Too many attempts` on login | rate limit (20 per 15 min for login and register together) → wait |
| `npm start` exits with `Port 3001 is already in use` | `strictPort` is on — stop the process using 3001 (often an older dev server), then start again |
| Changed `.env` but nothing happened | variable lacks the `VITE_` prefix, or you are looking at an old `build/` → run `npm run build` again |
| Upload fails | SuperAdmin/Subscriber only; JPEG/PNG/WebP, max 5 MB; `attributes` must be valid JSON |
| Mint or trade fails right after a chain restart | contracts are not deployed on the new chain → run the deploy script (backend README), and restart the backend if an address changed |
| Wallet rejects or never confirms transactions after a chain restart | the wallet remembers the old chain's nonce → clear the account's activity data in MetaMask's settings |
| `No Ethereum wallet found` | install MetaMask or another wallet, then reload |
| `Choose which wallet to use` | several wallets are installed → pick one in the **Wallet** list |
| `Switch your wallet to 0x… and try again` | the active wallet account is not the one linked to this login |
| `This site was built without its marketplace addresses` | public chain without `VITE_FEE_RECIPIENT` and `VITE_COLLECTION_ADDRESS` → set both and rebuild |
| `Unexpected collection address` | `VITE_COLLECTION_ADDRESS` differs from the backend's `COLLECTION_ADDRESS` |
| `Order changed` | the order does not match the screen, the chain or the pinned fee address → reload and check the price; if it stays, check `VITE_FEE_RECIPIENT` |
| Listing or offer refused because of older orders | cancel them with the buttons shown, then try again |
| NFT image broken after restart | local disk storage + `PROJECT_URL` mismatch; images live under the backend's `uploads/` |

## License

[MIT](LICENSE). The font Familjen Grotesk in `src/fonts/` has its own license, the SIL Open Font License.
