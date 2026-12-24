# Charan Social Studio

Cloud-hosted Instagram Creator Automation Platform for **@charan_.exe_** combining:
- **DM & Comment Automation** (based on MIT-licensed `Qaxlabs/AutoDMX`)
- **Reels, Stories & Reel-to-Story Publishing** (official Instagram Graph API patterns adapted from MIT-licensed `JavoxirJava/ig-publisher`)
- **AI Intent Classification** (xAI Grok / Groq API + deterministic rule fallback)
- **Account-Safety Guardrails** (Emergency Kill Switch, Dry-Run mode, HMAC webhook verification, rate-limit caps, audit log)
- **Zero-Laptop 24/7 Cloud Execution** (Vercel + Neon Postgres + Vercel Blob + GitHub Actions 5-min cron)

## Architecture

- **Web & APIs:** Next.js 14 App Router deployed on Vercel (`https://charan-social-studio.vercel.app`)
- **Database:** Neon Serverless Postgres (`DATABASE_URL`)
- **Media Hosting:** Vercel Blob public store (`BLOB_READ_WRITE_TOKEN`) for scheduled Reels & Stories
- **Scheduler & Queue Runner:** GitHub Actions `.github/workflows/cron.yml` (`*/5 * * * *`)
- **No Telegram dependencies:** Alerts and errors are logged to `audit_log` inside the dashboard.

## Important Meta API Notes

1. **Development vs Live Mode:** Publishing Reels/Stories to your own account works in Development Mode. For Comment-to-DM webhooks from public followers, switch your Meta App to Live Mode and pass Meta App Review (Advanced Access).
2. **Reposting a Posted Reel as Story:** The official Graph API cannot trigger Instagram's native clickable *"Add Reel to Story"* sticker. Instead, Charan Social Studio re-uploads the Reel video as a Story (`media_type=STORIES`).
3. **DM Rate Safety:** Hard ceiling for Private Replies is 750/hr per Meta docs; Charan Social Studio defaults to a conservative **150 DMs/hour** (configurable 10–200/hr).
