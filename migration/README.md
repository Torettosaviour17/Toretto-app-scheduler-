# App Scheduler independent-hosting migration

This branch contains the isolated migration work. It must remain separate from production `main` until the replacement is verified. **Do not delete the original ChatGPT-hosted After Dark app, redirect production traffic, or enable publishing as part of staging work.**

## Current staging infrastructure

- Backend: Render web service `after-dark-api-staging` at `https://after-dark-api-staging-oixd.onrender.com`, tracking `migration/vercel-render`.
- Frontend preview: Vercel project `after-dark-migration-staging`; the branch-specific Preview environment has Supabase URL, publishable key, and `VITE_AFTER_DARK_API_URL`.
- Canonical Vercel app: `afterdark-virid-seven.vercel.app`. Its current production deployment is still built from `main`, but its API origin points to the staging Render service. It is therefore **not a verified production cutover**.
- Database: Supabase project with the `after_dark` schema, `objects` and `account_roles` tables, and `compare_and_put` concurrency function.
- The migration branch is synchronized with `main` and contains migration-only commits. Keep it isolated.

## Data inventory verified in Supabase

- 247 imported post records: Facebook 207, Instagram 27, YouTube 13.
- Two encrypted social-private records, 15 OAuth state records, and two social-status records.
- One existing admin role and one Supabase Auth user.
- One staging queue record.
- No `media/` objects have been copied yet. Of the 247 imported posts, 182 media URLs still point to the old ChatGPT-hosted media domain; 40 point to Pexels and 25 to Unsplash. External stock-image URLs are left unchanged.

The imported archive is not yet fully independent because those 182 media files still depend on the old host.

## Changes completed in this migration branch

- Supabase-backed authentication verification and role lookup.
- Staging API routes for health/readiness, account identity, migration inventory, Meta/YouTube OAuth authorization, and a durable per-user staging queue.
- PostgreSQL bucket adapter with conditional writes, binary payload support, and byte-range reads.
- Vercel Preview API origin configuration and Render CORS allow-list for the migration frontend.
- Accurate build status: API origin configured, database still unverified, publishing disabled.
- Additional `.gitignore` protections for local environment files, build output, and local key material.
- A paginated, admin-only media migration endpoint and public media-serving route have been added; they still require a successful database connection and end-to-end test.

## Media migration

The backend now exposes:

- `POST /api/v1/admin/migrate-media` — admin-only. Send `{"apply":false,"limit":10}` for a dry run, or `{"apply":true,"limit":10,"cursor":"..."}` to copy one page. Continue with the returned `nextCursor` until it is null.
- `GET /media/<sha256>.<extension>` and `HEAD` — serves migrated files from the new database-backed store, including HTTP byte ranges for video.

Only URLs on the exact old media host and under `/media/` are fetched. The migration validates media types and file sizes, stores content-addressed binary objects, and conditionally rewrites the imported post record. It never deletes or modifies the source files. Pexels and Unsplash URLs are not fetched or rewritten.

The endpoint has not been run yet. First restore Render-to-Supabase connectivity, then dry-run and review failures before applying batches.

## Remaining blockers and missing capabilities

1. **Database connectivity:** Render starts successfully, but the PostgreSQL readiness check has previously failed with `XX000`. Render environment variable values are not visible to the connector, so the current `DATABASE_URL` hostname has not been verified. Supabase documents recommend the shared Session Pooler in Session mode (port 5432) for persistent IPv4-only hosts such as Render. Copy the exact connection string from Supabase Dashboard → Connect → Session pooler and replace Render's `DATABASE_URL` there. Never paste the password into chat.
2. **Readiness verification:** call `GET /ready` after the connection string is corrected. It must report `storage_ready` before any migration write is attempted.
3. **Media transfer:** run the dry-run endpoint, then copy and verify all 182 old-host media references. Confirm the new media URLs work before retiring the old host.
4. **Owner dashboard:** the current migration frontend is still the customer workspace; the full owner planner/admin dashboard has not been rebuilt.
5. **Real publishing:** the queue is staging-only. No scheduled delivery runner is enabled. Do not connect a second worker to the original queue.
6. **Platform coverage:** the staging API has Meta and YouTube OAuth-start/callback scaffolding, but no verified publishing pipeline. X, WhatsApp, Meta Ads, delivery receipts, retries, cancellations, audit/history, and customer membership/billing still need independent implementations and tests.
7. **Original platform state:** the old app remains connected to Facebook and Instagram. Its YouTube connection needs reconnection, WhatsApp API verification is failing, and its Instagram delivery runner is stale. The old app must remain available until all replacement functions and data are verified.

## Security notes

- `after_dark.objects` currently has RLS disabled, but live grants checks showed that `anon` and `authenticated` have neither schema usage nor table privileges. `account_roles` has RLS enabled. Keep the schema unexposed; enable RLS on `objects` as defense in depth after verifying the backend's database role and access pattern.
- The GitHub repository is public. No tracked `.env` file was found in the repository tree, and this branch now ignores `.env.*`, `.vercel/`, build output, and local key files. Never commit credentials or provider tokens.
- New provider credentials must be generated through the official Meta and Google authorization flows and encrypted in the staging database. Do not copy secrets from the original OpenAI Sites runtime.

## Cutover policy

Do not remove the original app until authentication, owner administration, social connections, media, real scheduling and publishing, reporting/history, and failure recovery have all passed end-to-end tests against the independent backend. Keep publishing disabled until the queue and delivery worker are proven idempotent and a coordinated cutover prevents duplicate posts.