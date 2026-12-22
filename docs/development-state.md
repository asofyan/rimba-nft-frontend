# Development State

Snapshot date: **2026-12-22** · Node 22.23 · Vite 8.4 · Vitest 5.1 · React 19.3 · React Router 7.18

## Phases

| Phase | Scope | Status |
|---|---|---|
| 0 | CRA scaffold, Bootstrap, base layout | ✅ done |
| 1 | Login / register / logout, token storage, navbar | ✅ done |
| 2 | Auth guard (`PrivateRoute`), dashboard, wallet balance card | ✅ done |
| 3 | Gallery + mint action, NFT create/edit form | ✅ done |
| 4 | Central axios layer (`src/api.js`), friendly error messages, smoke test | ✅ done |
| 5 | 3-tier roles in UI (`hasRole`/`canSell`/`isSuperAdmin`), Users page with user status | ✅ done |
| 6 | Marketplace UI: bid, buy, transfer | 📋 planned |
| 7 | Stack upgrade: CRA → Vite 8 + Vitest 5, React 19, React Router 7 | ✅ done |

## What works today (verifiable)

```bash
npm test         # 28 tests: routes, Gallery, NFTDetail, NFTForm
npm run build    # production bundle in build/
npm start        # http://localhost:3001
```

Manual check that requires a running backend: login as `admin`, open Gallery →
"Upload NFT" appears, mint an asset, dashboard shows the ETH balance.

Last verified end to end in Chrome on 2026-12-22: register, login, upload, mint,
edit, and users, with no console errors.

## Known gaps / backlog

| # | Gap | Impact | Sketch of a fix |
|---|---|---|---|
| 1 | ~~No Users page~~ | resolved: `src/components/Users.jsx` + `GET /api/users/status` | — |
| 2 | ~~Role gate only in the backend~~ | resolved: `PrivateRoute roles={[...]}` redirects to `/dashboard` | — |
| 3 | No bid/buy/transfer UI | Store cannot trade | Blocked by backend contract work (Phase 6) |
| 5 | No search | Finding an item means paging through the gallery | Filters once the API supports them |
| 6 | Token expiry mid-session is abrupt | User is redirected to `/login` and loses context | Interceptor message or refresh token |
| 7 | No error boundary | A render error blanks the page | Class component boundary around routes |
| 8 | ~~CRA is unmaintained~~ | resolved: migrated to Vite 8 (Phase 7) | — |
| 9 | Few per-page tests | Login, Register, Dashboard and Users have no tests of their own | Testing Library cases per component with mocked `axios` |

## Decision log

Newest first.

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
