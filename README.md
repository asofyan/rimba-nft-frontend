# Rimba NFT Store — Frontend

Single-page React app (Vite + React-Bootstrap) for the Rimba NFT
Store API: register/login, wallet dashboard, NFT gallery, user-status administration
for SuperAdmin, and — for SuperAdmin/Subscriber — asset upload and on-chain minting.

The backend must be running: <http://localhost:3000> (see `../backend/README.md`).

## Stack

| Concern | Tech |
|---|---|
| Runtime | React 19 |
| Build / dev server | Vite 8 |
| Routing | react-router-dom 7 |
| UI | Bootstrap 5 via react-bootstrap |
| HTTP | axios (interceptors for auth + 401 handling) |
| State | component state only, token in `localStorage` |
| Tests | Vitest 5 + Testing Library (jsdom) |

## Requirements

- **Node.js 22.12+** — required by Vitest 5 (verified on Node 22.23, npm 10.9)
- The backend running and reachable at `VITE_API_URL`
- Port **3001** free — the dev server exits if it is taken

## Quick start

```bash
npm install
npm start        # -> http://localhost:3001
```

That is enough for a default local setup: the shipped `.env` points at
`http://localhost:3000`, and `vite.config.mjs` runs the dev server on port 3001.

## Configuration

`.env` is committed with a working local default:

```dotenv
VITE_API_URL=http://localhost:3000
```

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_URL` | `http://localhost:3000` | Backend base URL. No trailing slash. Used by `src/api.js` |
| `VITE_FEE_RECIPIENT` | empty | Marketplace fee address. When set, orders that pay the fee to any other address are refused. **Required on public chains** |
| `VITE_COLLECTION_ADDRESS` | empty | NFT contract. When set, minting and trading on any other contract are refused. **Required on public chains** |

The last two are fixed in the build on purpose: a hacked API then cannot redirect
money or approvals. Without `VITE_FEE_RECIPIENT` the local chain uses `feeRecipient`
from `GET /api/config`.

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
| `/login` | public | login form |
| `/register` | public | sign-up: username, password, ETH address |
| `/logout` | public | clears token, redirects to `/login` |
| `/dashboard` | any logged-in user | username, role, ETH wallet balance, shortcuts |
| `/nfts` | public | gallery of all NFTs + mint status, paginated and sortable; the uploader and SuperAdmin see **Mint** and **Edit** |
| `/nfts/:id` | public | item page: attributes, token data, metadata link |
| `/nfts/mine` | SuperAdmin, Subscriber | gallery limited to your own uploads |
| `/nfts/new` | SuperAdmin, Subscriber | upload asset: name, description, image, attributes, bid price |
| `/nfts/:id/edit` | SuperAdmin, Subscriber | edit metadata of an existing asset |
| `/users` | SuperAdmin | user status: role, active flag, ETH balance, NFT count, last login + deactivate/reactivate |

`/` redirects to `/nfts`. Unknown paths have no route and show only the navbar.

## First-run walkthrough

1. Start backend + Hardhat node + MongoDB (see backend README) and seed a SuperAdmin:
   `node scripts/createAdmin.js admin admin123 0x90F8bf6A479f320ead074411a4B0e7944Ea8c9C1`
   (add `Subscriber` as a 4th argument for seller-only accounts).
2. `npm start` here, open <http://localhost:3001>.
3. Register a normal user (`/register`) — it always becomes a `Client`;
   the ETH address is required and must be a valid address.
4. Log in as the SuperAdmin to see **Upload** + **Users** tabs, add an asset, then press
   **Mint** in the gallery. The tx hash is shown on success.
5. Log in as the Client to confirm the gallery/mint status is read-only
   (no Upload nav item, no Mint button).

## How auth works

- `POST /login` returns a JWT, stored in `localStorage.token`.
- `src/api.js` axios request interceptor attaches `Authorization: Bearer <token>`
  to every call; a response interceptor clears the token and redirects to
  `/login` on `401`.
- `src/auth.js` decodes the JWT payload client-side (`id`, `role`, `username`)
  and treats an expired `exp` as logged out.
- `PrivateRoute` redirects to `/login` when there is no valid token.
- Role checks in the UI (`hasRole()`, `canSell()`, `isSuperAdmin()`) are **cosmetic only** — the API enforces
  RBAC, so a Client calling admin endpoints still gets `403`.

Changing the backend's `JWT_SECRET` invalidates all stored tokens: the app will
bounce you to `/login` (expected).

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

28 tests, no backend needed (`src/api.js` is mocked):

- `src/App.test.jsx` — public gallery and item page, login required for `/nfts/mine`.
- `src/components/Gallery.test.jsx` — minting, who sees **Mint** and **Edit**, paging, sorting, bad page URLs.
- `src/components/NFTDetail.test.jsx` — token data, mint failure and success, missing NFT.
- `src/components/NFTForm.test.jsx` — loading one NFT, failed loads, cleared fields, locked metadata after minting.

### End-to-end scenarios

`npm run e2e` builds this app and drives it in headless Chrome with a test wallet.
It starts its own MongoDB, Hardhat node, backend and web server on ports
19100-19103 with empty data, then stops them. It works on a temporary copy of the
backend, so the real `.env`, uploads and database are never touched. Run one
scenario with `npm run e2e -- stage4`.

- `stage3` - wallet login, upload, mint, server crash, chain reset.
- `stage4` - list, buy, cancel and exact ETH payouts.
- `stage5` - search, filters, WETH offers and exact WETH payouts.

Needs Google Chrome and `npm install` in the backend. When a scenario fails, logs
and screenshots are kept and their folder is printed.

| Variable | Default |
|---|---|
| `E2E_BACKEND_DIR` | `../backend` |
| `E2E_MONGOD` | `../.local/mongodb-macos-x86_64-7.0.14/bin/mongod` |
| `E2E_BASE_PORT` | `19100` |
| `E2E_CHROME_CHANNEL` | `chrome` |

## Documentation

Living docs in [`docs/`](docs/README.md) — keep them in sync with the code:

- [`docs/architecture.md`](docs/architecture.md) — stack, routes, auth/token flow, API layer
- [`docs/roles-and-ui.md`](docs/roles-and-ui.md) — what each role sees, where the UI is gated
- [`docs/development-state.md`](docs/development-state.md) — phase status, known gaps, decision log

## Project layout

```
index.html             HTML entry, loads src/index.jsx
vite.config.mjs        port, build output, Vitest setup
src/
  index.jsx            React root
  api.js               axios instance + auth/401 interceptors, getErrorMessage()
  auth.js              token helpers: getUser(), hasRole(), canSell(), isSuperAdmin(), logout()
  App.jsx              router + navbar
  components/
    Login.jsx          POST /login
    Register.jsx       POST /register
    Dashboard.jsx      GET /api/wallet/balance
    Gallery.jsx        GET /api/nfts (one page; `mine` = own uploads)
    NFTDetail.jsx      GET /api/nfts/:id
    NFTActions.jsx     Mint (POST /api/nfts/:id/mint) and Edit buttons (uploader/SuperAdmin)
    Users.jsx          GET /api/users/status, deactivate/reactivate (SuperAdmin)
    NFTForm.jsx        POST /api/nfts (upload, multipart), PUT /api/nfts/:id
    PrivateRoute.jsx   auth guard
    Logout.jsx         clears token
```

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Page loads but every request fails, console shows a CORS error | backend `CORS_ORIGIN` does not match this origin exactly (protocol + port) — fix `backend/.env` and restart the backend |
| `Network Error` / `ERR_CONNECTION_REFUSED` | backend not running, or `VITE_API_URL` wrong |
| Instant redirect to `/login`, or a redirect loop | token missing/expired, or `JWT_SECRET` rotated on the backend → log in again |
| `401` on login | wrong credentials, or rate limit hit (20 attempts / 15 min; wait or restart backend with `NODE_ENV=test`) |
| `npm start` exits with `Port 3001 is already in use` | `strictPort` is on — stop the process using 3001 (often an older dev server), then start again |
| Changed `.env` but nothing happened | variable lacks the `VITE_` prefix, or you are looking at an old `build/` → run `npm run build` again |
| Upload fails | SuperAdmin/Subscriber only; JPEG/PNG/WebP, max 5 MB; `attributes` must be valid JSON |
| Mint button does nothing / error says contract missing | contract not deployed on the current Hardhat node run → redeploy (backend README) |
| NFT image broken after restart | local disk storage + `PROJECT_URL` mismatch; images live under the backend's `uploads/` |
