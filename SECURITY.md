# Security

Buzzword Bingo is a small public web app without accounts. This document describes what it protects,
how, and which risks are accepted. File names point to the code that backs each claim.

## Reporting a vulnerability

Please don't open a public issue for a vulnerability.
[Report it privately](https://github.com/jwvanderstam/buzzbingo/security/advisories/new) and include the steps to
reproduce. Only the current `main` branch, which is what runs in production, is supported.

Testing is welcome against your own copy (`npm run dev` runs everything locally). Please don't
load-test the public site: it runs on a free plan with a daily quota.

## What is worth protecting

| Asset | Where it lives | Worst case if lost |
|---|---|---|
| `ADMIN_TOKEN`, `SESSION_SECRET` | Cloudflare Worker secrets, GitHub Actions secrets | Control of the shared word pool; forged join proofs |
| Cloudflare API token | GitHub Actions secrets | Control of the owner's Workers and D1 databases |
| Host and player tokens | Browser cookies and recovery links; the database has only SHA-256 hashes | Control of one gameday, or of one card |
| Join codes | Database, in plain text (the host has to be able to read them) | A stranger joins one game |
| Nicknames, taps, suggested words | Database | Minor personal data; purged after 30 days |

No email addresses, passwords or payment data are collected, and there are no analytics or third-party scripts.

## Trust boundaries

```
browser ──HTTPS──> Cloudflare edge ──> Worker (src/) ──binding──> D1
GitHub Actions ──API token──> Cloudflare (deploys main)
```

Everything from the browser is untrusted. There are four roles, each with its own credential:

| Role | Credential | Can do |
|---|---|---|
| Link holder | Gameday id in the URL (96 random bits) | See the code prompt, try codes |
| Player | 128-bit token, cookie scoped to `/g/<id>` | Tap their own card, follow that game, suggest words |
| Host | 128-bit token, cookie scoped to `/g/<id>` | Renew the code, remove players, end that game |
| Admin | `ADMIN_TOKEN`, exchanged for a 12-hour session | Manage the shared word pool |

Roles don't stack. A host token opens one gameday and an admin session opens none, so there is no
lateral path from one game to another or from a game to the word pool. The Worker has one database
binding and makes no outbound requests, so there is nothing to pivot to through SSRF.

## Controls

**Authentication and sessions** (`src/http/auth.ts`, `src/services/admin-sessions.ts`, `src/lib/tokens.ts`)
- Tokens come from `crypto.getRandomValues`. The database stores hashes, compared in constant time or looked up by hash.
- Cookies are `HttpOnly` and `Secure`; game cookies are `SameSite=Lax`, the admin cookie is `__Host-` and `SameSite=Strict`.
- Admin sessions exist on the server. Signing out deletes the session, and rotating `ADMIN_TOKEN` ends all of them.
- The proof that someone entered the join code is an HMAC bound to the current code. Renewing the code voids it.
- A missing secret stops requests instead of signing with an empty key.

**Authorisation** (`src/routes/`, `src/db/queries.ts`)
- Every route checks its own credential on the server. Writes repeat the ownership and "game still active" checks inside the SQL statement.
- Removed players lose the feed, the leaderboard and the results.

**Injection and browser-side attacks** (`src/http/security.ts`, `src/http/validate.ts`)
- All SQL is fixed text with bound parameters, kept in one file and run only by `src/services/`.
- HTML is escaped by the JSX renderer; browser code writes user text with `textContent` only.
- The Content Security Policy starts from `default-src 'none'` and allows no inline script or style and no other origins. Framing is refused.
- State-changing requests must come from the same origin (`Origin`, or `Sec-Fetch-Site` when the browser withholds it).
- Nicknames and words reject control and bidirectional-override characters. Invisible and full-width variants count as the same name.
- Recovery tokens travel in the URL fragment, which browsers don't send to servers, and `Referrer-Policy` is `no-referrer`.

**Abuse limits** (`src/limits.ts`, `src/services/ratelimit.ts`, `src/services/joining.ts`)

| Limit | Value | Enforced |
|---|---|---|
| Wrong join codes per network, per gameday | 5 in 10 minutes | Exactly, in one D1 transaction |
| Wrong join codes per gameday, from anyone | 100, then locked until the host renews the code | Exactly, same transaction |
| Admin sign-ins per network | 10 in 10 minutes | Exactly, in one statement |
| New gamedays per network | 10 per hour | Exactly, in one statement |
| Word suggestions | 5 in 10 minutes per player; 500 waiting in total | Exactly, in one statement |
| Players and taps | 200 players per gameday; 1000 taps per player | In the write itself |
| Request body | 200 KB | Before parsing |
| All requests per network; taps per player | 3000 and 90 per minute | Approximately, per Cloudflare location |

"Network" means one IPv4 address or one IPv6 /64. Addresses are stored only as keyed hashes, for at most two days.

**Supply chain** (`.github/`, `package.json`)
- Only three packages ship in the app: `hono`, `zod` and `qrcode-generator`. Everything else is build tooling.
- Dependencies are pinned to exact versions, and `npm ci` checks every download against the hash in the lockfile.
- Install scripts are disabled in CI, which closes the usual route for a hijacked package to run code there.
- GitHub Actions are pinned to commit hashes, because a tag can be moved to malicious code.
- Dependabot waits a week before proposing a new release, since most hijacked ones are caught within days. Security fixes skip the wait.
- An audit of the packages that ship runs before every deploy, and a known vulnerability stops it.
- What remains: build tools still run in the job that deploys, so a compromised `wrangler` release could reach the Cloudflare token.

**Delivery** (`.github/workflows/`, `wrangler.jsonc`)
- Only `main` deploys, and only after type checks, tests and the audit pass.
- Pull requests from forks get no secrets. In the deploy job, only the steps that need a secret receive it.
- CodeQL scans the code and the workflows.
- Cloudflare preview URLs are off, so superseded versions don't stay reachable with production data.

**Retention** (`src/services/housekeeping.ts`): gamedays, with their players and taps, are deleted after 30 days,
and suggested words lose the suggester's nickname after the same period.

## Accepted risks

1. **Quota exhaustion.** The free plan has a daily request allowance and a `workers.dev` address has no
   configurable firewall in front of it. Enough traffic can take the site down until the quota resets.
   The limits above protect the data and the database budget, not availability against a determined flood.
2. **A 4-digit join code.** It is a second factor beside an unguessable link. An attacker who has the link gets at
   most 100 guesses, a 1% chance, per code the host issues.
3. **Deliberate lockout.** Someone with the link can use up those 100 guesses from about 20 networks and block new
   players until the host renews the code. Existing players are unaffected.
4. **Bearer links.** Anyone holding a recovery link has that role. The host and welcome pages show it once
   opened, so screen sharing those pages exposes it. The projector screen never shows it.
5. **Unmoderated host word lists and nicknames.** They are visible only inside that game, and the host can remove
   players. Look-alike letters from other alphabets (Latin `a`, Cyrillic `а`) are not detected.
6. **One shared admin credential.** There is no second factor and no per-person audit trail. It only controls the word pool.
7. **Honour system.** Players mark their own cards. The server verifies that a line is complete, not that a word was said.

## Verifying this yourself

```sh
npm ci --ignore-scripts
npm test                      # includes parallel brute-force tests in test/hardening.test.ts
npm audit --omit=dev
```

`test/authz.test.ts` covers roles, forged cookies, CSRF and escaping. `test/hardening.test.ts` covers the limits
under parallel load, session revocation, body size, headers and retention.
