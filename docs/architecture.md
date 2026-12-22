# Architecture

One Cloudflare Worker serves HTML pages and a small JSON API, with D1 as its database. The pages work with a
little vanilla TypeScript in the browser. This page says where code lives and why.

## Layers

```
index.ts, app.tsx     entry point, middleware order, error pages
└─ routes/            one file per area: read the request, check who is asking, choose the answer
   ├─ views/          HTML (JSX), no decisions about the game
   ├─ http/           cookies and sessions, security headers, request validation
   └─ services/       what the game does; the only code that runs SQL
      ├─ db/          the SQL itself, and the row types
      ├─ lib/         tokens and network addresses
      └─ domain/      the rules of the game: pure functions, no I/O
client/               browser scripts, one per page, with shared helpers in client/lib/
styles/               style sheets, bundled into one file
contract.ts           the data that crosses from Worker to browser, typed once for both sides
limits.ts             every cap and rate limit
```

A file imports only from layers below its own. Browser code imports only `contract.ts` and `domain/`, so server
code can't end up in a script. `test/architecture.test.ts` fails when an import breaks this, or when code outside
`services/` runs SQL.

## Where to make a change

| Change | Place |
|---|---|
| A limit or a retention period | `src/limits.ts`, and the table in [SECURITY.md](../SECURITY.md#controls) |
| A rule of the game (lines, cards, ranking) | `src/domain/` |
| A query | `src/db/queries.ts`; `test/indexes.test.ts` checks that it uses an index |
| What an action does | `src/services/` |
| A page | `src/routes/` for the request, `src/views/` for the HTML |
| Data for a browser script | `src/contract.ts` first; the type checker then points at both sides |
| Colours and fonts | `src/styles/tokens.css` |
| The database schema | a new file in `migrations/`; never edit one that has been applied |

`public/js/` and `public/css/` are build output (`npm run build`, which `npm run dev` and `npm run deploy` run for
you). Edit `src/client/` and `src/styles/` instead.

## Things that look like they could be simpler

- **The three statements in `checkJoinCode` stay in one batch, in that order.** D1 runs a batch as one transaction.
  Splitting the check from the count lets parallel guesses slip past the limit.
- **`allow` is one conditional `INSERT`** for the same reason.
- **Writes repeat the ownership and "still active" checks inside the SQL**, although the route has checked them too.
  The game can end between the check and the write.
- **The middleware order in `app.tsx` is deliberate**: headers go on every response, including refusals.
