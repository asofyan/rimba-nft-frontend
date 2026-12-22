# Architecture

## Stack

| Concern | Choice | Notes |
|---|---|---|
| Runtime / build | React 19 + Vite 8 | No SSR; config in `vite.config.mjs`, output in `build/` |
| Routing | `react-router-dom` 7 (`BrowserRouter`) | All routes declared in `src/App.jsx` |
| UI | Bootstrap 5 via `react-bootstrap` | No design system, no CSS modules; `App.css`/`index.css` are near-empty |
| HTTP | `axios` instance in `src/api.js` | Single place for base URL, token, and error extraction |
| Session | JWT in `localStorage` under the key `token` | Payload decoded client-side; no refresh flow |
| State | Component state only | No Redux/Zustand/React Query; every page fetches on mount |
| Tests | Vitest 5 + Testing Library (jsdom) | 28 tests: `App` routes, `Gallery`, `NFTDetail`, `NFTForm` |

Dev server runs on **3001** (`vite.config.mjs` → `server.port`, `strictPort`),
because the API owns 3000. It listens on `localhost` only unless `--host` is passed.

## Module map

| Path | Responsibility |
|---|---|
| `index.html` | HTML entry at the repo root, loads `src/index.jsx` |
| `src/index.jsx` | React root, imports Bootstrap CSS, renders `<App />` in StrictMode |
| `src/App.jsx` | `<Router>`, top navbar, all route declarations |
| `src/api.js` | axios instance (`VITE_API_URL`), request interceptor (attach bearer), response interceptor (`401` → clear token + `/login`), `getErrorMessage()` |
| `src/auth.js` | `getToken()`, `getUser()` (decode + `exp` check), `hasRole()`, `isSuperAdmin()`, `canSell()`, `logout()` |
| `src/components/PrivateRoute.jsx` | Auth guard: no valid token → `<Navigate to="/login" />` |
| `src/components/Login.jsx` | `POST /login` → store token → `/dashboard` |
| `src/components/Register.jsx` | `POST /register` (username, password, ETH address) → `/login` |
| `src/components/Dashboard.jsx` | `GET /api/wallet/balance`; wallet card, gallery shortcut, admin card |
| `src/components/Gallery.jsx` | One page of `GET /api/nfts`; page and sort live in the URL; `mine` limits it to the user's uploads |
| `src/components/NFTDetail.jsx` | `GET /api/nfts/:id`; attributes, token data, metadata link |
| `src/components/NFTActions.jsx` | Mint (`POST /api/nfts/:id/mint`) and Edit, shown when `canManage(nft)` |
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
| `/nfts/mine` | `PrivateRoute` + SuperAdmin/Subscriber | `Gallery mine` |
| `/nfts/new` | `PrivateRoute` + SuperAdmin/Subscriber | `NFTForm` (create) |
| `/nfts/:id/edit` | `PrivateRoute` + SuperAdmin/Subscriber | `NFTForm` (edit) |
| `/users` | `PrivateRoute` + SuperAdmin | `Users` — user status table |

`PrivateRoute` takes a `roles` prop; a logged-in user whose role is not allowed is
redirected to `/dashboard` (no dead-end error page). The server still enforces
the same rule, so hiding a route is convenience, not security.

## Auth and token flow

```
Login form ──POST /login──► { token }
   │                          │
   └── localStorage.token ◄───┘

any request ──axios interceptor──► Authorization: Bearer <token>

response 401 ──axios interceptor──► localStorage.removeItem('token')
                                     window.location = '/login'
```

- `getUser()` decodes the JWT payload without verification (the server does the
  real check) and treats an expired `exp` as logged out.
- Because the role lives in the token, a role change takes effect only after the
  next login (token TTL is 1 h).
- The redirect is skipped when the browser is already on `/login`, which avoids
  a redirect loop on a failed login attempt.

## API layer

`src/api.js` is the only place that knows the backend URL. Conventions:

- `baseURL = import.meta.env.VITE_API_URL || 'http://localhost:3000'`
- `getErrorMessage(err, fallback)` turns the backend's error shapes into one
  string the UI can render:
  `400 {"error":"Invalid input","details":[...]}` → `details.join(', ')`;
  otherwise `error`; otherwise `fallback`.
- Pages do not catch-and-alert; they store a message and render `<Alert>`.

Every page owns its loading/error state (`useState`), which is why there is no
global store yet. After a mutation, `Users` refetches its list; `Gallery` and
`NFTDetail` use the NFT returned by the mint request.

## Error and empty states

| Situation | UI |
|---|---|
| Request fails | `<Alert variant="danger">` with `getErrorMessage()` |
| Loading | Bootstrap `<Spinner>` |
| Empty gallery | "No NFTs here" alert (`Gallery.jsx`) |
| Not authorised (backend `403`) | Error alert — no dedicated 403 page yet (`⚠️`) |
| Unknown route | No catch-all route: navbar with an empty page (`⚠️`) |
| Invalid JWT stored | `getUser()` returns `null` → `PrivateRoute` sends to `/login` |

## Constraints

| Item | Note |
|---|---|
| Env prefix | Only `VITE_` variables reach the browser, inlined at build time |
| No TypeScript | All files are `.js`/`.jsx` (JSX only in `.jsx`) with runtime-only validation |
| "My NFTs" means uploaded by me | Tokens received by transfer are not shown until wallets are verified (Stage 3) |
| No user pagination | `GET /api/users` returns everything; the UI renders all |
| Port coupling | Frontend port (`vite.config.mjs`) must match the backend's `CORS_ORIGIN` |
