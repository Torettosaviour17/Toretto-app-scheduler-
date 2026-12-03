# After Dark independent-hosting migration (staging only)

This branch is isolated from `main`. **Do not redirect traffic or delete the existing OpenAI Sites project.**

## Verified current architecture
- Current deployment: OpenAI Sites project `appgprj_6af0f16f75f4819196ffda1abb662ebb`.
- Hosted server artifact: `hosted/dist/server/index.js`, assembled from `hosted/worker/*.js`.
- User-facing owner page: `hosted/owner.html`; customer React frontend in `hosted/customer`.
- Queue: `env.BUCKET` object `planner/queue-v1`, updated with conditional ETag writes.
- Other customer records, media, account connection state, and encrypted OAuth tokens are stored under additional object keys.
- Vault: AES-GCM via `FB_VAULT_KEY` and `fb/<name>` encrypted records.
- Owner identity: trusted `oai-authenticated-user-email` header; must NOT be accepted from the public Internet on Render.
- Customer identity: inspect and replace OpenAI-specific identity headers before public release.
- OAuth callback origins and canonical hostname are hardcoded in `hosted/worker/app.js` and platform-specific code.
- Scheduled delivery: `/api/tick` and provider-specific runners; need authenticated cron/worker on Render.
- Existing customer YouTube OAuth depends on `YOUTUBE_CLIENT_ID` and `YOUTUBE_CLIENT_SECRET` hosting secrets.

## Migration gates
1. Build independent authentication and session verification for owner and customers; deny all privileged routes by default.
2. Choose durable object storage with equivalent conditional writes and retention; use managed SQL for customer accounts and durable job state if necessary. Never store credentials in the repo.
3. Obtain **authorized** export of the existing object-store data and secure transfer of `FB_VAULT_KEY`; verify record counts and decryption in a private staging environment. Do not log or expose secrets.
4. Preserve stable IDs, provider OAuth tokens, media URLs, customer data and queued/scheduled post timestamps. Confirm OAuth provider callback URLs for the new domain before cutover.
5. Deploy backend on Render, with health/readiness checks, authenticated delivery runner, job idempotency and monitoring. Do not start a second publishing worker against the same queue.
6. Deploy frontend on Vercel with its API origin configured to the Render service; verify cookie/session/CORS behavior and all mobile routes.
7. Test read-only data access first, then owner/customer login, provider status, scheduling, publication receipts, cancellations, and mobile navigation.
8. Only after successful validation, plan a coordinated cutover and prevent duplicate publishing. Keep the old deployment available for rollback.

## Current blockers
- GitHub alone cannot export OpenAI Sites R2 data or its runtime secrets.
- The connected Render account currently has no After Dark service.
- The connected Vercel account currently has no After Dark project.
- Do not claim customer accounts or encrypted tokens have migrated until an export and verification actually succeeds.

## Deployment policy
All new hosting work stays in staging. The old app and production `main` remain unchanged until verified and explicitly promoted.
