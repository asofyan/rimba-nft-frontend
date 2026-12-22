# Roles and UI

Frontend role handling exists **for usability only**. Every permission is
enforced by the API; a user who edits `localStorage` can reveal hidden buttons
but still receives `403` from the backend. Authoritative matrix:
`../backend/docs/rbac.md`.

## Roles

| Role | Source | Meaning |
|---|---|---|
| `SuperAdmin` | seeded (`admin`) | Operator: user administration + everything a seller can do |
| `Subscriber` | seeded (`admin1`…`admin5`), or the first wallet sign-in | Creator: uploads assets and mints them |
| `Client` | `POST /register` | Browses, and trades after linking a wallet. Cannot upload or mint |

Implemented in `src/auth.js`: `hasRole(...roles)`, `isSuperAdmin()`,
`canSell()` (= SuperAdmin or Subscriber, may upload), `canManage(nft)` (edit: SuperAdmin, or
the Subscriber who uploaded it) and `canMint(nft)` (the uploader only). Nothing compares
raw role strings at call sites anymore.

Trading does not depend on the role. It needs a **linked wallet** (`getWalletAddress()`), and
what the user can do then depends on who owns the NFT.

## What each role sees

Visitors without a login see the gallery, item, collection and profile pages, including prices,
offers and activity, but no trade buttons.

| Surface | Client | Subscriber | SuperAdmin |
|---|---|---|---|
| Navbar: Gallery | ✅ | ✅ | ✅ |
| Navbar: Upload | ❌ | ✅ | ✅ |
| Navbar: Users | ❌ | ❌ | ✅ |
| Dashboard: wallet balance card | ✅ | ✅ | ✅ |
| Dashboard: gallery card | ✅ | ✅ | ✅ |
| Dashboard: upload card | ❌ | ✅ | ✅ |
| Navbar: My NFTs | ❌ | ✅ | ✅ |
| Navbar: Profile | linked wallet | linked wallet | linked wallet |
| Dashboard: link a wallet | until linked | until linked | until linked |
| Mint button (before minting) | ❌ | own uploads | own uploads |
| Edit button (before minting) | ❌ | own uploads | ✅ |
| `/nfts/new`, `/nfts/:id/edit` | ❌ (redirect to `/dashboard`) | ✅ | ✅ |
| `/users` (status table) | ❌ (redirect) | ❌ (redirect) | ✅ |

Trading on the item page of a minted NFT, for every role:

| State | Sees |
|---|---|
| Not logged in | "Log in to buy, sell or make an offer" |
| Logged in, no wallet | "Link a wallet to buy, sell or make an offer" |
| Linked wallet, owns the NFT | List for sale, Accept on offers |
| Linked wallet, does not own it | Buy now (when listed), Make offer |
| Has an own order for the NFT | Cancel, as long as the order could still be executed |

A minting user without a wallet sees **Link a wallet to mint**, which opens the dashboard. On a profile
page, only the wallet's own user sees **Cancel**.

## Where the UI is gated

| Concern | File | Mechanism |
|---|---|---|
| Role helpers | `src/auth.js` | `getUser()` decodes the JWT; `hasRole(...)`, `isSuperAdmin()`, `canSell()` derive booleans |
| Navigation | `src/App.jsx` | `canSell()` → My NFTs and Upload links; `getWalletAddress()` → Profile link; `isSuperAdmin()` → Users link |
| Route guard | `src/components/PrivateRoute.jsx` | `roles` prop; wrong role → `<Navigate to="/dashboard" />` instead of a 403 screen |
| Mint and Edit buttons | `src/components/NFTActions.jsx` | hidden once minted; Edit needs `canManage(nft)`, Mint also `canMint(nft)` |
| Trade buttons | `src/components/TradePanel.jsx` | linked wallet compared with `nft.owner` and the order's maker |
| Cancel on a profile | `src/components/OrderList.jsx` | linked wallet equals the profile address |
| Dashboard shortcuts | `src/components/Dashboard.jsx` | upload card rendered only when `canSell()`; `WalletLink` only without a linked wallet |

Design rules that keep this predictable:

1. **One helper per capability**, not per role, at call sites —
   `canSell()` reads better than `role === 'SuperAdmin' || role === 'Subscriber'`
   and survives a future role reshuffle.
2. **Guards redirect, they do not blank out.** A `Client` hitting `/users` lands
   on `/dashboard` with the app intact.
3. **Never assume the UI gate is security.** Anything hidden must also return
   `403` server-side; the RBAC test suite is the proof.
4. **Show the role.** The dashboard prints `user.role` verbatim, which is the
   quickest way to spot a stale token after a role change (re-login required).

## Failure modes to keep in mind

| Symptom | Cause |
|---|---|
| Navbar shows Upload for a Client | Token issued before the role migration, or localStorage edited — re-login |
| User page accessible but every call 403s | UI gate missing; the API is still authoritative (add the gate) |
| Buttons disappear after deploy | Role renamed on the server but the frontend still compares the old string — update `auth.js` |
| SuperAdmin sees Edit but no Mint | Only the uploader can mint, from their own linked wallet |
| Trade buttons fail with "Switch your wallet to 0x…" | The wallet's active account is not the linked one — not a role problem |
