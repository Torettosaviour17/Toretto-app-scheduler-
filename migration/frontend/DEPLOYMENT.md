# After Dark staging frontend deployment
This directory builds the existing customer React frontend from ../../hosted.

## Vercel project
- Repository: Torettosaviour17/Toretto-app-scheduler-
- Branch: migration/vercel-render (preview only)
- Root directory: migration/frontend
- Install/build: npm run build
- Output directory: dist
- Node.js: 22+
- Never change the production main branch or assign production domains until approved.

## Verification
Run `npm run build` here. The generated `dist/migration-status.json` explicitly reports backend not connected; the static frontend must not claim functional login or publishing until the secure API is implemented.

## Permission blocker
The connected Vercel account returned HTTP 403 when attempting to create the project in team torettos-projects. Project creation requires appropriate team permissions. Do not retry with other accounts or deploy to production without owner authorization.
