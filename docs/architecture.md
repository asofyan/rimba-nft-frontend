# Architecture

## Stack

| Concern | Choice | Notes |
|---|---|---|
| Runtime / build | React 19 + Vite 8 | No SSR; config in `vite.config.mjs`, output in `build/` |
| Routing | `react-router-dom` 7 (`BrowserRouter`) | All routes declared in `src/App.jsx` |
| UI | Bootstrap 5 via `react-bootstrap` | Rimba theme: `src/index.css` has the colour variables (light and dark), Bootstrap overrides and utility classes, `src/App.css` the page layout. No CSS modules |
| HTTP | `axios` instance in `src/api.js` | Single place for base URL, token, and error extraction |
| Wallet and chain | `viem` 2 in `src/wallet/` | Loaded with `import()` on the first wallet action, so it is not in the main bundle |
| Session | JWT in `localStorage` under the key `token` | Payload decoded client-side; no refresh flow |
| State | Component state only | No Redux/Zustand/React Query; every page fetches on mount |
| Tests | Vitest 5 + Testing Library (jsdom) | 338 tests in 24 files; browser scenarios in `e2e/` with `playwright-core` |

Dev server runs on **3001** (`vite.config.mjs` → `server.port`, `strictPort`),
because the API owns 3000. It listens on `localhost` only unless `--host` is passed.

## Module map

| Path | Responsibility |
|---|---|
| `index.html` | HTML entry at the repo root, loads `src/index.jsx` |
| `src/index.jsx` | React root, imports Bootstrap CSS, renders `<App />` in StrictMode |
| `src/App.jsx` | `<Router>`, top navbar, all route declarations |
| `src/api.js` | axios instance (`VITE_API_URL`), request interceptor (attach bearer), response interceptor (`401`, or `403 Invalid token` → clear token + `/login`), `getErrorMessage()` |
| `src/auth.js` | `getToken()`, `getUser()` (decode + `exp` check), `hasRole()`, `isSuperAdmin()`, `canSell()`, `canManage(nft)`, `canMint(nft)`, `getWalletAddress()`, `logout()` |
| `src/format.js` | `formatWei()`, `parseEth()` (BigInt only, never rounded), `shortAddress()` |
| `src/orders.js` | `canStillExecute(order)`: Seaport could still accept the signature, now or later |
| `src/poll.js` | `pollUntil()`: repeat a check every 2 s, for at most 60 s |
| `src/wallet/providers.js` | Finds wallets (EIP-6963, `window.ethereum` as fallback) and remembers the choice. No viem |
| `src/wallet/wallet.js` | `getConfig()`, `connectWallet()`, `connectAs()`, `signIn()`, `transactionFailed()` |
| `src/wallet/trade.js` | `mintNft()`, `createOrder()`, `fulfillOrder()`, `cancelOrder()`, `assertOrderMatches()` |
| `src/wallet/abi.js` | The parts of the collection, WETH and Seaport ABIs that are used |
| `src/wallet/errors.js` | `WalletError` with a stable `code`, `walletErrorMessage()`. No viem |
| `src/components/PrivateRoute.jsx` | Auth guard: no valid token → `<Navigate to="/login" />` |
| `src/components/Login.jsx` | Wallet sign-in or `POST /login` → store token → `/dashboard` |
| `src/components/WalletPicker.jsx` | Wallet list, shown only when two or more wallets are installed |
| `src/components/WalletLink.jsx` | Links a wallet to the account; hidden once linked |
| `src/components/Register.jsx` | `POST /register` (username, password, ETH address) → `/login` |
| `src/components/Dashboard.jsx` | `GET /api/wallet/balance`; wallet card, `WalletLink`, gallery and upload shortcuts |
| `src/components/Gallery.jsx` | Gallery page: sort, `Filters`, `NFTGrid`; `mine` limits it to the user's uploads |
| `src/components/Filters.jsx` | Search, price range, for sale only, traits (`GET /api/traits`); `readFilters()` turns the URL into API parameters |
| `src/components/PagedList.jsx` | One page of any paged endpoint; the page number lives in the URL, so only one per screen |
| `src/components/NFTGrid.jsx`, `NFTCard.jsx` | `GET /api/nfts` as cards, with the listing price; `actions` adds Mint and Edit |
| `src/components/NFTImage.jsx` | NFT picture with a fallback when it is missing or fails to load |
| `src/components/IdentityHeader.jsx`, `Rings.jsx` | Header of collection and profile pages; the tree-ring drawing generated for it |
| `src/components/NFTDetail.jsx` | `GET /api/nfts/:id`; attributes, token data, `NFTActions`, `TradePanel`, `ActivityList` |
| `src/components/NFTActions.jsx` | Mint with a royalty (uploader) and Edit (uploader, SuperAdmin), only before minting; resumes a pending mint |
| `src/components/TradePanel.jsx` | List, buy, offer, accept and cancel for one minted NFT |
| `src/components/OfferList.jsx` | Active offers for an NFT; **Accept** for the owner |
| `src/components/OrderList.jsx` | Listings or offers of one wallet; **Cancel** for that wallet |
| `src/components/ActivityList.jsx` | `GET /api/activities` for an NFT or an address |
| `src/components/Collection.jsx` | `GET /api/collections/:address` statistics + `NFTGrid` |
| `src/components/Profile.jsx` | Tabs for a wallet: NFTs, listings, offers, activity |
| `src/components/NFTForm.jsx` | Create (`POST /api/nfts`, multipart) and edit (`PUT /api/nfts/:id`) in one component |
| `src/components/Users.jsx` | `GET /api/users/status` table + deactivate/reactivate; SuperAdmin only |
| `src/components/Logout.jsx` | Clears the token (also reachable as `/logout`) |

## Routing

| Path | Guard | Component |
|---|---|---|
| `/` | public | redirects to `/nfts` |
| `/login` | public | `Login` |
| `/register` | public | `Register` |
| `/logout` | public | `Logout` |
| `/dashboard` | `PrivateRoute` | `Dashboard` |
| `/nfts` | public | `Gallery` |
| `/nfts/:id` | public | `NFTDetail` |
| `/collections/:address` | public | `Collection` |
| `/profile/:address` | public | `Profile` |
| `/nfts/mine` | `PrivateRoute` + SuperAdmin/Subscriber | `Gallery mine` |
| `/nfts/new` | `PrivateRoute` + SuperAdmin/Subscriber | `NFTForm` (create) |
| `/nfts/:id/edit` | `PrivateRoute` + SuperAdmin/Subscriber | `NFTForm` (edit) |
| `/users` | `PrivateRoute` + SuperAdmin | `Users` — user status table |

`PrivateRoute` takes a `roles` prop; a logged-in user whose role is not allowed is
redirected to `/dashboard` (no dead-end error page). The server still enforces
the same rule, so hiding a route is convenience, not security.

Lists keep their state in the URL, so Back, reload and shared links work:

| Parameter | Where | Meaning |
|---|---|---|
| `page` | gallery, collection, profile | page number; too high goes to the last page |
| `sort` | gallery | `newest`, `oldest`, `price_asc`, `price_desc` (price sorts show only NFTs for sale) |
| `q`, `listed`, `minPrice`, `maxPrice` | gallery | search text, for sale only, price range in ETH |
| `trait` | gallery | `type:value`, up to 10. Same type means OR, different types mean AND |
| `tab` | profile | `nfts`, `listings`, `offers`, `activity` |

## Auth and token flow

```
Login form or wallet ───────► { token }
   │                          │
   └── localStorage.token ◄───┘

any request ──axios interceptor──► Authorization: Bearer <token>

response 401, or 403 Invalid token ──axios interceptor──► localStorage.removeItem('token')
                                     window.location = '/login'
```

Wallet sign-in (`signIn()` in `src/wallet/wallet.js`) uses Sign-In with Ethereum:

1. Ask the wallet for its account, and add or switch to the site's chain when needed.
2. `POST /api/auth/siwe/challenge` → `{ nonce, message }`; the wallet signs `message`.
3. `POST /api/auth/siwe/verify` → `{ token }`. A new wallet gets a `Subscriber` account.

`signIn({ link: true })` does the same through `/api/auth/siwe/link/challenge` and
`/api/auth/siwe/link` for the logged-in account. The new token carries `walletAddress`, which every
wallet action compares with the wallet's active account (`connectAs()`).

- `getUser()` decodes the JWT payload without verification (the server does the
  real check) and treats an expired `exp` as logged out.
- Because the role lives in the token, a role change takes effect only after the
  next login (token TTL is 1 h).
- The redirect is skipped when the browser is already on `/login`, which avoids
  a redirect loop on a failed login attempt. It is also skipped for `/api/auth/siwe/*`,
  where `401` means a refused signature.
- The backend answers an invalid or expired token with `403`, which the interceptor ignores (`⚠️`).
  Expiry is caught by `getUser()` instead.

## Mint flow

1. The uploader chooses a royalty (0-10%, permanent) and confirms.
2. `POST /api/nfts/:id/mint` locks the metadata for 10 minutes and returns the token URI.
3. The wallet sends `mint(tokenURI, royaltyBps)`. The transaction hash goes to `sessionStorage`
   at once, so a reload in the same tab continues waiting instead of offering a second mint.
4. The page polls until the backend's indexer has recorded the owner and the mint activity. A failed
   transaction allows a new mint. After 60 s without a result the user can check again or start over.

## Trade flow

Orders are Seaport 1.6 orders. Listings are paid in ETH, offers in WETH.

| Action | Who | Wallet requests |
|---|---|---|
| List | owner | approve this NFT (if needed), sign |
| Buy | anyone with a linked wallet except the owner | one transaction |
| Make an offer | anyone with a linked wallet except the owner | wrap missing ETH (if needed), approve WETH (if needed), sign |
| Accept an offer | owner | approve this NFT (if needed), one transaction |
| Cancel | the order's maker | one transaction |

- Listings and offers last 1, 3, 7, 30, 90 or 180 days. The price, fee, royalty and seller's share
  are shown before signing.
- Approvals are narrow: one token for an NFT, and the sum of the user's active offers for WETH.
- Every transaction is simulated first, so most failures cost no gas.
- After a transaction the panel stays locked until the backend shows the result. A transaction that is
  still pending asks the user not to submit it again.
- To change a price, cancel and create a new order.

## Safety guards

A hacked or faulty API must not be able to take funds. The guards are in `src/wallet/trade.js`.

**Fixed addresses** (`connectTrusted()`, before every mint, order and cancel):

- Only chains 1337 and 84532. The Seaport address is fixed in the code, and so is WETH on 84532.
- `VITE_FEE_RECIPIENT` and `VITE_COLLECTION_ADDRESS` pin the fee address and the collection at build
  time. Every chain except 1337 requires both; without them all wallet actions except sign-in and
  linking are refused. On 1337, missing values come from `GET /api/config`.

**Order checks** (`assertOrderMatches()`, before signing, buying or accepting):

- Kind, token, price and maker must match the screen. The fee may not be higher than shown.
- The payments must add up to the price. Besides the seller's share there may be one fee, to the
  expected fee address and at most 10%, and the royalty.
- The royalty is read from the contract (`royaltyInfo`), not from the API, and is at most 10%.
- Zones, conduits, partial fills and prices that change over time are refused.
- Before signing, the end time may not be later than the chosen duration plus 10 minutes. The EIP-712
  types and domain are built in the app, so the API cannot slip in another message to sign.
- Before buying or accepting, the order is read again and must be `active`.

**Cancel-first rules.** An inactive order keeps a valid signature and can come back to life at its old
price. Before any approval, the app therefore refuses:

| Action | Refused while the user still has |
|---|---|
| List an NFT, or accept an offer for it | an unexpired listing or offer of their own for that token |
| Make an offer | unexpired offers, for any token, that wait for WETH or approval, or that this site closed but the chain still accepts |

The panel then shows a button to cancel each old order it was told about. The API applies similar rules
(`ORDER_EXISTS`, `OFFER_MUST_BE_CANCELLED`). Orders closed on the site but still executable on chain keep
their **Cancel** button on the item page and the profile.

## API layer

`src/api.js` is the only place that knows the backend URL. Conventions:

- `baseURL = import.meta.env.VITE_API_URL || 'http://localhost:3000'`
- `getErrorMessage(err, fallback)` turns the backend's error shapes into one
  string the UI can render:
  `400 {"error":"Invalid input","details":[...]}` → `details.join(', ')`;
  otherwise `error`; otherwise `fallback`.
- Pages do not catch-and-alert; they store a message and render `<Alert>`.

Every page owns its loading/error state (`useState`), which is why there is no
global store yet. After a mutation, `Users` refetches its list. After a mint or trade, the
page polls the API and shows the NFT it returns.

## Error and empty states

| Situation | UI |
|---|---|
| Request fails | `<Alert variant="danger">` with `getErrorMessage()` |
| Loading | Bootstrap `<Spinner>` |
| Empty gallery | "No NFTs here" or "No NFTs match these filters" alert (`Gallery.jsx`) |
| Wallet request rejected | "You rejected the request in your wallet." |
| Order changed, filled or cancelled meanwhile | Error with a **Reload** button; trading stays locked until then |
| Invalid address in `/collections` or `/profile` | "Invalid address" alert |
| Not authorised (backend `403`) | Error alert — no dedicated 403 page yet (`⚠️`) |
| Unknown route | No catch-all route: navbar with an empty page (`⚠️`) |
| Invalid JWT stored | `getUser()` returns `null` → `PrivateRoute` sends to `/login` |

## Constraints

| Item | Note |
|---|---|
| Env prefix | Only `VITE_` variables reach the browser, inlined at build time |
| No TypeScript | All files are `.js`/`.jsx` (JSX only in `.jsx`) with runtime-only validation |
| "My NFTs" means uploaded by me | Tokens owned by a wallet are on its profile page |
| One wallet per account | A linked wallet cannot be replaced |
| Amounts are BigInt or decimal strings | Never convert wei to `Number` |
| No user pagination | `GET /api/users` returns everything; the UI renders all |
| Port coupling | Frontend port (`vite.config.mjs`) must match the backend's `CORS_ORIGIN` |
