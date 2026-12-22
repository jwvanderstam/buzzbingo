# Buzzword Bingo

Mobile-first buzzword bingo for meetings. Start a gameday, share the link and code, and tap a word when
you hear it. No accounts.

Cloudflare Workers + Hono + D1, server-rendered HTML with a little vanilla TypeScript. Runs on the
Workers Free plan.

<img src="docs/images/card.jpg" alt="A bingo card with four words marked" width="600">

## Contents

- [User guide](docs/user-guide.md): hosting, playing and managing words, with screenshots
- [Installation](#installation): [run it locally](#run-it-locally), then deploy
  [from GitHub Actions](#deploy-from-github-actions-recommended) or [by hand](#deploy-by-hand)
- [Configuration](#configuration)
- [GitHub Actions settings](docs/github-actions.md): what each setting does and why
- [Architecture](docs/architecture.md): where code lives, and where to make a change
- [Security](SECURITY.md): threat model, controls, limits and accepted risks
- [Updating](#updating)
- [Troubleshooting](#troubleshooting)
- [Development](#development)
- [Host screen and results](#host-screen-and-results)
- [Editing the word pool](#editing-the-word-pool)
- [How it works](#how-it-works-short)

## Installation

You need:

- [Git](https://git-scm.com/downloads)
- [Node.js](https://nodejs.org/) **22.19 or newer** (check with `node --version`)
- A [Cloudflare account](https://dash.cloudflare.com/sign-up), only for deploying. The free plan is enough.

The commands below work in PowerShell, macOS and Linux shells.

### Run it locally

1. Get the code and install the dependencies:

   ```sh
   git clone https://github.com/jwvanderstam/buzzbingo.git
   cd buzzbingo
   npm ci --ignore-scripts
   ```

2. Generate two secrets. Run this twice and keep both results:

   ```sh
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

3. Create a file called `.dev.vars` in the project folder, with one result on each line:

   ```
   ADMIN_TOKEN=<first result>
   SESSION_SECRET=<second result>
   ```

   Both are required. Git ignores this file. Never commit it, and use different values in production.

4. Create the local database and fill the word pool:

   ```sh
   npm run db:migrate:local
   npm run db:seed:local
   ```

5. Start the app:

   ```sh
   npm run dev
   ```

**Check that it works:** open http://localhost:8787 and press **Start a gameday**. You should get a link,
a 4-digit code and a QR code. Then open http://localhost:8787/admin (no page links to it) and sign in with
your `ADMIN_TOKEN`. The word pool should show 96 approved words.

The local link and QR code only work on your own computer. To play with others, deploy the app.

### Deploy from GitHub Actions (recommended)

Every push to `main` is tested and then deployed by `.github/workflows/ci.yml`. To set that up in your
own copy:

1. Fork the repository, open the **Actions** tab of your fork and enable workflows.
2. In the Cloudflare dashboard, open **Workers & Pages**. If you have never used Workers, choose your
   `workers.dev` subdomain when asked; the deploy can't do that for you. Copy the **Account ID** from
   **Account Details**.
3. [Create an API token](https://dash.cloudflare.com/?to=/:account/api-tokens) with the
   **Edit Cloudflare Workers** permissions, and add **D1: Edit**. Limit it to the one account you deploy to.
4. In your fork, go to **Settings > Secrets and variables > Actions** and add these repository secrets:

   | Secret | Value |
   | --- | --- |
   | `CLOUDFLARE_API_TOKEN` | The token from step 3 |
   | `CLOUDFLARE_ACCOUNT_ID` | The account id from step 2 |
   | `ADMIN_TOKEN` | A new random value (use the command from the local install) |
   | `SESSION_SECRET` | Another new random value |

5. Go to **Actions > CI > Run workflow** and run it on `main`.

**Check that it works:** the **Deploy to Cloudflare** job is green and shows the address,
`https://buzzbingo.<your-subdomain>.workers.dev`. Start a gameday there and sign in at `/admin`.

The deploy job creates the `buzzbingo` D1 database if it does not exist, applies migrations, seeds the word
pool only while it is completely empty (so deleted words stay deleted, unless an admin deletes every word),
uploads whichever of the two Worker secrets are set in GitHub, and deploys. The database is created with
Western Europe as its location. That is a placement hint, not a data-residency guarantee. Without the Cloudflare secrets the deploy is
skipped and CI stays green.

Before you rely on it, also protect `main` and restrict what Actions may do. See
[GitHub Actions settings](docs/github-actions.md).

### Deploy by hand

Do steps 1 and 2 of [the local install](#run-it-locally) first, with new secrets for production. Then, in
the project folder:

```sh
npx wrangler login
npx wrangler d1 create buzzbingo --location weur --update-config=false
npm run db:migrate:remote
npm run db:seed:remote
npx wrangler secret put ADMIN_TOKEN
npx wrangler secret put SESSION_SECRET
npm run deploy
```

- `d1 create` is needed once. The configuration finds the database by name, so no id has to be filled in.
- The first `secret put` asks whether to create the Worker. Answer yes. Paste each secret when asked,
  not on the command line, so it stays out of your shell history.
- On a new account, `npm run deploy` asks you to choose a `workers.dev` subdomain.

**Check that it works:** Wrangler prints the `https://buzzbingo.<your-subdomain>.workers.dev` address. Start
a gameday there and sign in at `/admin`.

## Configuration

| Name | Where | Purpose |
| --- | --- | --- |
| `ADMIN_TOKEN` | `.dev.vars` locally, Worker secret in production | Signs you in at `/admin`, for 12 hours at a time. Use a long random value; the admin page warns when it is under 24 characters. Changing it signs out every admin. |
| `SESSION_SECRET` | `.dev.vars` locally, Worker secret in production | Required: without it the app refuses requests. Signs half-finished joins and hashes IP addresses. Changing it only interrupts people who are between code and nickname; players and hosts stay signed in. It also resets the rate-limit counters that are kept per IP address. |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | GitHub Actions secrets | Let the deploy job publish to your account. The app itself never sees them. |

Everything else (database binding, flood limits, daily purge of gamedays older than 30 days) is in `wrangler.jsonc`.

To rotate a secret, update the GitHub secret and run the workflow again, or run `npx wrangler secret put`
again if you deploy by hand. If you do both, change it in both places: the next workflow run uploads the
GitHub value.

## Updating

- **GitHub Actions:** sync your fork with this repository. The push to `main` deploys it.
- **By hand:** `git pull`, `npm ci --ignore-scripts`, `npm run db:migrate:remote`, `npm run deploy`.
- **Locally:** `git pull`, `npm ci --ignore-scripts`, `npm run db:migrate:local`, `npm run dev`.

## Troubleshooting

| Problem | Cause and fix |
| --- | --- |
| `no such table` locally | The local database is missing. Run `npm run db:migrate:local` and `npm run db:seed:local`. |
| Every page says "Something went wrong" | A secret is missing. Locally, check that `.dev.vars` has both lines and restart `npm run dev`. In production, check both Worker secrets. |
| "The word pool needs at least 24 approved words" | On a fresh database, run the seed command. On an existing pool, approve more words at `/admin`: seeding again brings back deleted words and leaves rejected ones rejected. |
| `/admin` says "Wrong token" | The value differs from `ADMIN_TOKEN`. Locally, check `.dev.vars` and restart `npm run dev`. |
| "Too many attempts" at `/admin` | Too many sign-in attempts from your network. Wait a while and try again. |
| The deploy job is green but nothing is deployed | `CLOUDFLARE_API_TOKEN` or `CLOUDFLARE_ACCOUNT_ID` is missing; the job log says so. |
| The deploy fails on a D1 step | The API token lacks **D1: Edit**. |
| Pages fail late in the day, then recover | A daily free-plan limit was reached. Limits [reset at 00:00 UTC](https://developers.cloudflare.com/workers/platform/pricing/). |

## Development

```sh
npm test            # unit + integration tests (runs inside workerd with a real local D1)
npm run typecheck
npm run lint        # style and common mistakes (Biome); `npm run format` fixes what it can
```

[Architecture](docs/architecture.md) explains how the code is organised.

Covered: seeded card generation, bingo detection on all 12 lines, expiry, join-code rate limiting
and lockout, authorisation on every mutation, CSRF, and an `EXPLAIN QUERY PLAN` check that every
query in `src/db/queries.ts` is index-backed. CI runs these commands, an audit of the packages that ship, a
dry-run build and CodeQL on every push to `main` and every pull request.

## Host screen and results

- **Projector screen** (`/g/<id>/host/screen`, linked from the host page): QR code, join code (with a
  *Hide code* button for recorded calls), live leaderboard and a "just heard" feed. It polls every
  10 s while things happen, slowing to 60 s and then 5 min when the room goes quiet. Unchanged polls
  are a 304 after one row read, so a single 10 s screen costs about 360 requests per hour.
  Players' phones keep polling every 30 s.
- **Results** (`/g/<id>/results`, host and current players only, once the game has ended): final leaderboard,
  most-heard buzzword (players who had it marked at the end, out of those who had it on their card),
  a timeline of the first tap and every bingo, and a chart of taps over time. Everything is computed
  from the existing tables; no schema change.

## Editing the word pool

- `seed/words.sql` holds the starting words. Re-running the seed only adds missing words
  (`INSERT OR IGNORE`). `text_norm` must be the lowercased, whitespace-collapsed text.
- Players can suggest words during an active gameday; they arrive as *pending* in `/admin`.
- Only approved words reach **new** gamedays: each gameday keeps a snapshot taken at creation.
- A gameday can only be created with at least 24 approved words.

## How it works (short)

| Concern | Approach |
|---|---|
| Expiry | `ends_at = created_at + 24h`; every mutation's SQL includes `ended_at IS NULL AND ends_at > now`. No cron needed for correctness. |
| Tokens | 128-bit random, httpOnly/Secure/SameSite=Lax cookies scoped to `/g/<id>`; only SHA-256 hashes stored. Admin sessions are kept on the server for 12 hours and deleted on sign-out. |
| Join | Code → short-lived HMAC-signed cookie → nickname. A new code voids joins that are half finished. Resume link token lives in the URL `#fragment`. |
| Limits | Exact limits in D1 sliding windows (`rate_events`), per IPv4 address or IPv6 /64, stored only as salted hashes. Coarse flood limits at Cloudflare's edge. All values are in [SECURITY.md](SECURITY.md#controls). |
| Marks | 25-bit mask on the player row, updated with an optimistic-lock `UPDATE`; every mark/unmark is logged in `events` with a timestamp (also the feed). |
| Bingo | Detected server-side on each tap; the first bingo time is kept (undo does not revoke it). |
| Polling | Every 30 s while the tab is visible, backing off to 2 min after 10 idle minutes and 5 min after an hour; stops when the game is over. Unchanged version → `304` after two single-row reads. |

### Free-plan budget (estimate)

30 players, 2-hour meeting, all tabs visible: about 8k requests, about 265k rows read, 3k rows written
(8%, 5% and 3% of the daily free limits). A full 24 h with tabs left open is about 15k requests
thanks to the polling back-off. Static assets don't count as Worker requests.

## License

MIT, see [LICENSE](LICENSE).
