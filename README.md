# Milan IG Pulse

Live Instagram watchboard for all **20 Milan Institute campus accounts**, complete with post statistics, trend notifications, and local competitor intelligence.

## Features
- **20 Milan Institute Campus Accounts**: Pre-configured with state and market tags (`TX`, `CA`, `NV`, `NM`, `Brand`).
- **Trend Notifications**: Detects breakout/viral campus posts, format winners (Reels vs Carousels vs Photos), top engagement leaders, follower growth deltas, and quiet/stale campus reminders.
- **Local Competition Intelligence**: Tracks local beauty and career-college competitors in your markets, firing dashboard alerts for rival viral hits, enrollment/salon promo pushes, and posting cadence gaps—plus market-by-market head-to-head matchups and an in-app watchlist manager.
- **Post Stats Explorer**: Filter and sort recent posts across all 20 campuses by engagement, breakout multiplier, format, campus, or caption/hashtag keyword, plus best posting days and CSV export.
- **Persistent Apify Storage**: Snapshots, custom competitors, and alert rules persist in an Apify Key-Value Store (`milan-ig-pulse-state`) so Render free-tier restarts never lose data.

## Environment Variables
Set any one of the following on Render or locally:
- `APIFY_TOKEN` or `APIFY_API_TOKEN` or `apify_api_token` — Apify Personal API Token
- `PORT` — HTTP port (Render sets this automatically; defaults to `3000`)

## Running Locally
```bash
npm install
npm start
```
