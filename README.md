# ATL / Away

ATL / Away is a local flight comparison app for round trips from **Atlanta (ATL)**. Filter by budget and travel preferences, see how fares compare with typical prices for the route, and save options to verify in Google Flights. It runs without an API key or cloud account.

**Built with React, TypeScript, Cloudflare Workers, D1, and Drizzle.** The [finder](app/finder.tsx) calls a Worker API that searches fares in small batches, caches recent results, and stores preferences and saved fares in local D1. See the [search and cache flow](lib/monitor.ts).

## Run locally

Install [Node.js 24 LTS](https://nodejs.org/) and [Git](https://git-scm.com/), then:

```bash
git clone https://github.com/rcerejo/atl-away.git
cd atl-away
npm ci
npm run dev
```

Open **http://127.0.0.1:5173**. The local database is created automatically. There is no signup or `.env` setup.

Windows, macOS, and Linux use the same commands. Later, run `npm run dev` again to reopen your workspace. Stop the server with **Ctrl+C**.

## What you can do

- Set a budget, minimum savings, destinations, travel months, trip length, and stop preferences.
- Compare each fare with its typical route-price range and available price history.
- Browse matching deals or all checked fares.
- Save trips in your local database and open Google Flights to confirm prices.

Start with **Preferences**, save your choices, then select **Check live flights**. Each batch checks up to four route/date combinations. **Check next batch** explores more.

## A few things to know

- Google Flights is scraped directly. Requests may be blocked or the page format may change.
- Prices can be cached for six hours. Saved trips are snapshots; confirm the final fare, return itinerary, and baggage fees before booking.
- Google Flights supplies the typical fare ranges. Missing comparisons remain unrated.
- “Anywhere” covers a curated set of 12 destinations. Specific airport codes override the region.
- The local server runs as a **single-user workspace on this computer**.

Your preferences and saved trips live in `.wrangler/state/`, which is ignored by Git. No email or notification setup is used.

## Useful commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Prepare the database and start the app |
| `npm run setup` | Apply any pending local database migrations |
| `npm run check` | Type-check and run offline tests |
| `npm run test:local` | Test local startup and preferences without scraping |
| `npm run build` | Build the Cloudflare Worker app |

Using port 5173 already? Run `npm run dev -- --port 5174` and open the URL printed in the terminal.

For architecture, optional API access, deployment, and troubleshooting, see [Development notes](docs/DEVELOPMENT.md).

## License

[MIT](LICENSE). Third-party attributions are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the vendored plugin's license.
