# Buzzword Bingo

Mobile-first buzzword bingo for meetings. Cloudflare Workers + Hono + D1, server-rendered HTML with a
little vanilla TypeScript. Runs on the Workers Free plan.

## Requirements

- Node.js **22.19 or newer** (the Vitest Workers plugin needs it; `wrangler` alone works on 22.12+).
- A Cloudflare account (only for deploying).

```sh
npm install
```

## Local development

1. Create `.dev.vars` (gitignored) with two secrets:

   ```
   ADMIN_TOKEN=some-long-random-string
   SESSION_SECRET=another-long-random-string
   ```

2. Create the local database and seed the word pool:

   ```sh
   npm run db:migrate:local
   npm run db:seed:local
   ```

3. Start the dev server (it also bundles the client scripts):

   ```sh
   npm run dev
   ```

   Open http://localhost:8787. The admin page is http://localhost:8787/admin (not linked anywhere).

## Tests

```sh
npm test          # unit + integration tests (runs inside workerd with a real local D1)
npm run typecheck
```

Covered: seeded card generation, bingo detection on all 12 lines, expiry, join-code rate limiting
and lockout, authorisation on every mutation, CSRF, and an `EXPLAIN QUERY PLAN` check that every
query in `src/db.ts` is index-backed.

## Deploying to *.workers.dev

### Automatically, from GitHub Actions (recommended)

`.github/workflows/ci.yml` typechecks, tests and dry-run builds every push and pull request. On a push
to `main` it also deploys, once these repository secrets exist (Settings → Secrets and variables →
Actions):

| Secret | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | A token from the **Edit Cloudflare Workers** template, plus **Account → D1 → Edit** |
| `CLOUDFLARE_ACCOUNT_ID` | Your account id (Workers & Pages overview, right-hand column) |
| `ADMIN_TOKEN` | A long random string; you use it to sign in at `/admin` |
| `SESSION_SECRET` | Another long random string |

The deploy job creates the `buzzbingo` D1 database (in Western Europe) if it does not exist, applies
migrations, seeds the word pool only while it is empty (so deleted words stay deleted), uploads
whichever of the two Worker secrets are set in GitHub, and deploys. Without the
Cloudflare secrets the job is skipped and CI stays green.

### By hand

```sh
npx wrangler login
npx wrangler d1 create buzzbingo --location weur   # once; the config finds it by name
npm run db:migrate:remote
npm run db:seed:remote
npx wrangler secret put ADMIN_TOKEN      # paste a long random string
npx wrangler secret put SESSION_SECRET   # paste another long random string
npm run deploy
```

Wrangler prints the `https://buzzbingo.<your-subdomain>.workers.dev` URL. The daily cron trigger
(purging gamedays older than 30 days) is deployed with it.

Changing `ADMIN_TOKEN` signs out the admin. Changing `SESSION_SECRET` invalidates
half-finished joins (code entered, no nickname yet); players and hosts are unaffected.

## Host screen and results

- **Projector screen** (`/g/<id>/host/screen`, linked from the host page): QR code, join code (with a
  *Hide code* button for recorded calls), live leaderboard and a "just heard" feed. It polls every
  10 s while things happen, slowing to 60 s and then 5 min when the room goes quiet. Unchanged polls
  are a 304 after one row read, so a single 10 s screen costs about 360 requests per hour.
  Players' phones keep polling every 30 s.
- **Results** (`/g/<id>/results`, host and players only, once the game has ended): final leaderboard,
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
| Tokens | 128-bit random, httpOnly/Secure/SameSite=Lax cookies scoped to `/g/<id>`; only SHA-256 hashes stored. |
| Join | Code → short-lived HMAC-signed cookie → nickname. Resume link token lives in the URL `#fragment`. |
| Rate limits | D1 sliding window (`rate_events`): wrong codes 5/10 min/IP/gameday, creation 10/h/IP, suggestions 5/10 min/player, admin login 10/10 min/IP. Code entry locks after 100 wrong attempts; regenerating the code unlocks. IPs are stored only as salted hashes. |
| Marks | 25-bit mask on the player row, updated with an optimistic-lock `UPDATE`; every mark/unmark is logged in `events` with a timestamp (also the feed). |
| Bingo | Detected server-side on each tap; the first bingo time is kept (undo does not revoke it). |
| Polling | Every 30 s while the tab is visible, backing off to 2 min after 10 idle minutes and 5 min after an hour; stops when the game is over. Unchanged version → `304` after a single-row read. |

### Free-plan budget (estimate)

30 players, 2-hour meeting, all tabs visible: about 8k requests, 255k rows read, 3k rows written
(8%, 5% and 3% of the daily free limits). A full 24 h with tabs left open is about 15k requests
thanks to the polling back-off. Static assets don't count as Worker requests.

## License

MIT, see [LICENSE](LICENSE).
