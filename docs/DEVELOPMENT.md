# Development notes

## Stack

React + TypeScript, Vinext/Vite, and Cloudflare Workers. D1 is simulated locally by Wrangler/Miniflare. Drizzle owns the schema migrations. The small Sites integration is vendored in `scripts/vite/`; no Codex installation is needed to run this repository.

## Local workspace

`npm run dev` first runs `scripts/setup-local.mjs`. It applies pending SQL migrations to local D1 without a Cloudflare login, then starts the server on loopback. This setup is idempotent. Local requests receive one development identity automatically; this is convenience for personal local use, not production authentication.

There are no production Site identifiers, visitor records, or runtime secrets in this repository. `.openai/hosting.json` declares only optional storage binding names.

Useful locations:

- `app/finder.tsx`: interface and preferences.
- `app/api/radar/route.ts`: account-scoped preferences, searches, and saved fares.
- `lib/google-flights.ts`: Google search URL construction and parsing.
- `lib/monitor.ts`: on-demand search batches, caching, failure handling, and source health. Despite the legacy filename, it does not schedule jobs or send notifications.
- `db/schema.ts` and `drizzle/`: schema and migrations.
- `scripts/setup-local.mjs`: automatic local database setup.

## Optional alternative provider

Direct Google scraping is the default. If you want to use SerpApi instead, add an untracked `.dev.vars` file in the project root:

```dotenv
SERPAPI_KEY=your_key_here
```

Restart the server. A provider account/key is needed only for this optional adapter; usage depends on the provider's plan. Never commit real keys. Production keys belong in your host's secret store.

## Search and price behavior

Searches are one-adult economy round-trip estimates in USD. Empty month preferences cover the current month and the next two. Explicit airports override the selected region.

Each batch samples up to four route/date combinations. Rotation spreads results across destinations, three departure days per month and up to three stay lengths. Coverage is sampled, not exhaustive.

A deal must fit the budget AND beat the low end of a valid source-provided typical range by the user's exact minimum percentage. Displayed percentages are rounded; qualification is not. Benchmarks may mix airlines and fare families. They are not a computed historical arithmetic average.

Responses are cached for six hours and keep their original retrieval timestamp. Active fares expire after 24 hours or their departure date. Saved fares remain snapshots. A source block or parser-layout failure opens a 15-minute circuit; failed individual searches also cool down. The app preserves previous unexpired prices when a refresh fails and never substitutes sample fares.

## Tests

`npm run check` runs TypeScript, scoring/parser/cache tests and SQLite-backed API isolation tests. The tests use reduced public result captures and in-memory account data; they do not need live Google access.

`npm run test:local` starts an isolated local server on an available loopback port, checks database health and local identity, saves/reads/restores preferences, confirms fake fares are rejected, and stops the server. It does not scrape Google or send messages.

GitHub Actions runs checks on Windows and Linux and builds on Linux.

## Deployment

`npm run build` creates a Cloudflare Worker artifact in `dist/`. Building does not deploy it or create cloud resources.

For an online deployment, provision a real D1 database, apply the migrations, and configure trusted authentication. The development identity injection runs only in the local Vite server. Hosted request identity is read from the Sites authentication headers in `app/chatgpt-auth.ts`; deploying elsewhere requires a real authentication adapter that validates sessions server-side. Do not expose this local workspace through a tunnel or bind it to a public interface as a substitute for authentication.

The health endpoint verifies storage and reports past source status. It does not prove Google is currently returning prices. A live scrape is a separate explicit check.

## Troubleshooting

- **Wrong Node version:** install Node 24 LTS; `.nvmrc` is included for version managers.
- **First startup takes a moment:** the database and Vite dependency cache are initialized on the first run.
- **Database error:** stop the app, run `npm run setup`, then restart. Keep your `.wrangler/state` directory if you want to preserve saved trips.
- **Port in use:** use `npm run dev -- --port 5174`.
- **No exceptional deals:** inspect All checked fares, lower the savings threshold, or widen your preferences.
- **Search unavailable:** respect the cooldown and retry later. Google may be limiting requests or may have changed its response format.
