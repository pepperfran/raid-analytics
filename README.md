# Raid Analytics

A standalone, Classic-inspired Warcraft Logs Forever dashboard for raid progression, pull analysis and speed-kill benchmarking.

**Live frontend:** https://pepperfran.github.io/raid-analytics/

The demo uses clearly identified synthetic data; it is not a report of Team Numen's actual performance.

## Prototype features

- Load a public Warcraft Logs Forever report URL or report code; select a boss, difficulty group and pull.
- Progression chart, pull history, fight duration, remaining boss HP, damage/healing throughput and recorded deaths.
- Reference cohort: up to 100 distinct entries in the selected encounter's **speed** leaderboard. Report-linked ranked entries can be enriched with damage, healing and deaths via a deliberately throttled, pausable request sequence.
- Each statistic shows its own valid sample size. A missing metric is not treated as zero. Median and interquartile range use observed values. Wipe duration is not scored as a kill time.
- Original fantasy-inspired interface; no Blizzard assets or copied interface.

## Connect to Warcraft Logs

The frontend (GitHub Pages) and backend (Cloudflare Workers) are separate. The demo works **without** an API account.

**Hosted Worker:** https://raid-analytics.nyktiqt.workers.dev/api/health (health only; `configured: false` means OAuth secrets are missing). GitHub and Cloudflare are connected to `main`, and the repository Actions variable `VITE_API_BASE_URL` points to the production Worker. The owner can create a Warcraft Logs OAuth client and add `WCL_CLIENT_ID` and `WCL_CLIENT_SECRET` as encrypted Worker secrets via Cloudflare → Workers & Pages → raid-analytics → Settings → Variables and Secrets. Never put these credentials in GitHub or the frontend.

For a separate deployment, live API access requires one-time setup:

1. Create a client at [Warcraft Logs API clients](https://www.warcraftlogs.com/api/clients). Use the documented OAuth client credentials flow.
2. Create or sign in to a free [Cloudflare](https://dash.cloudflare.com/sign-up) account. Install Node.js 22+ and clone this repository.
3. In the repository root:

   ```bash
   npm ci
   npx wrangler login
   npx wrangler secret put WCL_CLIENT_ID
   npx wrangler secret put WCL_CLIENT_SECRET
   npm run worker:deploy
   ```

   If prompted to create a Worker when setting the first secret, confirm **raid-analytics**. Enter each credential only when prompted by Wrangler. Do not commit credentials, place them in GitHub variables, or paste them in the frontend.

4. Copy the HTTPS Worker URL printed by Wrangler (e.g. `https://raid-analytics.<account>.workers.dev`).
5. Open Raid Analytics and use **API settings → Worker base URL → Test connection → Save connection**. This health check reports configuration only; loading a report performs the live API validation.
6. For a shared default connection across browsers, set the GitHub Actions repository **variable** `VITE_API_BASE_URL` to that public Worker URL and run the Pages deployment workflow again. The URL is not secret.

The Worker uses the official central public Warcraft Logs GraphQL endpoint (`https://www.warcraftlogs.com/api/v2/client`) and OAuth token endpoint. This configuration was verified against a public Forever Barrow Deeps report: report metadata, an Umbrinoth fight's damage/healing/death tables, and two speed-ranking pages with 50 entries each returned successfully. The direct Forever subdomain returned HTTP 401; do not change back without verifying live access. Client credentials permit public information only.

### Cost and safety

- Public repository / GitHub Pages and the Workers Free plan are sufficient to start. Do not upgrade to a paid plan merely to deploy the prototype.
- Worker exposes only fixed, narrowly parameterized GET routes for public data; no arbitrary GraphQL proxy. OAuth secrets remain on the Worker. Returned reports must explicitly be public; unlisted and private data are not served or cached.
- Short-lived report cache (5 min), combat table cache (6 h) and ranking cache (24 h) use Cloudflare's edge Cache API. Cache is per location, not a durable global database. A public report later made private may remain in an edge cache until the short TTL expires; do not use this prototype to publish confidential logs.
- Approximate per-IP and shared rate limits are enforced on cache misses with rate limit bindings. These apply per Cloudflare location, not globally. WCL's application/database quotas are authoritative; quota errors pause enrichment and preserve partial coverage. CORS is not authentication. This is a public community prototype, not an unrestricted private-log service.
- Access to private/unlisted and archived reports, encounter-specific mechanic detection, advanced raid composition/partition matching and user-selected percentile cohorts are future features. Ranked entries may be guild-best scores, and the 100 fastest kills are a selective reference, not representative of progression.

## Develop locally

```bash
npm ci
npm test
npm run dev
npm run build
```

For local Worker testing, create ignored `.dev.vars` with `WCL_CLIENT_ID` and `WCL_CLIENT_SECRET`, then use `npm run worker:dev` and set the frontend Worker URL to the local address. Never commit `.dev.vars`.

The `pages.yml` workflow builds, tests and deploys to GitHub Pages. Set Repository → Settings → Pages → Source to GitHub Actions.

### API documentation

- [Warcraft Logs Forever API docs](https://www.archon.gg/wow-forever/articles/help/api-documentation)
- [GraphQL schema](https://www.warcraftlogs.com/v2-api-docs/warcraft/)
- [Workers Free limits](https://developers.cloudflare.com/workers/platform/limits/)
