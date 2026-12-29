# Deployment runbook

## One-time setup (owner)
1. Use a Cloudflare account on **Workers Free** only. Confirm plan in dashboard; do not activate paid Workers, billing add-ons or custom domains.
2. Enable the account's free workers.dev subdomain.
3. Create an account-scoped Cloudflare API token with Workers Scripts Edit (and any minimal account-read permission required by Wrangler); restrict it to the chosen account. Never paste the token into chat or commit it.
4. In GitHub repository Settings → Secrets and variables → Actions, set repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
5. Add repository variable `PUBLIC_URL` equal to `https://transit-scope.<account-subdomain>.workers.dev` (a single trailing slash is also accepted and normalized by CI).
6. Run Deploy free Workers on main. The workflow fails visibly if the setup is absent. It builds, tests, deploys and verifies homepage, API and OpenAPI. Confirm the URL in the run and manually check both languages/themes. Use a deployment rollback in Cloudflare or revert the offending commit if needed.

No database or ingestion secrets are needed for Foundation. If later adding Neon, use Free plan only and store secrets in Worker secret storage, never Vite build variables. Keep upstream credentials server-side. Deploy only the last green main commit. No paid retry or upgrade path is configured.

## Local equivalent
`npm ci && npm run build && npm run preview:worker`.
The local Worker uses the same asset routing as production. API paths run the Worker; static frontend requests bypass it.
