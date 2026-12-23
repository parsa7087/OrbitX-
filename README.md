# ORBIT X — web client + AI bridge

ORBIT X is a Persian-first assistant (chat, math/LaTeX rendering, files, images, voice) served by one Express
server. The server also holds every API key, so no secret ever reaches the browser.

**Where is the code?** See [`docs/MAP.md`](docs/MAP.md): a "to change X, edit Y" table for the whole project.

**How do I work safely?** Follow the [developer workflow](docs/DEVELOPMENT.md) for branch creation, checks, CI, and Render deployment.

## How it fits together
- `server.js` is the single entry point: API routes and rate limits. The page routes (`/ORBIT_X_v*.html`) are in `src/pages.js`.
- The live page is `/ORBIT_X_v1495.html`. It is assembled at request time from
  `client/parts/v1495/part-001.txt … part-070.txt` (not publicly downloadable) plus the small scripts in `public/`.
  `/` (`public/index.html`) redirects to it. Older page versions are still served by their own routes.
- Chat providers: Groq (`/api/chat`), Cloudflare Workers AI (`/api/chat/cloudflare`), Gemini (`/api/chat/gemini`),
  GapGPT (`/api/chat/gapgpt`). Persian speech: `/api/tts/persian`. Live voice: `/api/voice/*`.
- Attachments can include audio files; Cloudflare Whisper Large V3 Turbo transcribes them, then the existing Cloudflare Gemma model analyzes the transcript. Supported audio: MP3, M4A, WAV, FLAC, OGG/OPUS, WebM, and AAC.
- Long-term conversation memory lives in Neon Postgres (`src/memory.js`); it is optional and off without `DATABASE_URL`.

## Run locally
1. Node.js `>=26.12.1 <27` (see `engines` in `package.json`).
2. `npm install`
3. Copy `.env.example` to `.env` and fill only the providers you use. Never commit `.env`.
4. `npm start`, then open `http://localhost:10000` (health: `/healthz`).

## Checks
- `npm run check` runs the 39 checks currently defined in the `check` script in `package.json`.
- `npm run check:quiet` runs the same 39-check chain with one short line per check; `scripts/run-checks.mjs` derives its list from `package.json`.
- CodeQL Default Setup is a separate repository security control; see the developer guide for the one-time setup required by the production branch ruleset.
- On Render, `npm install` runs the same checks as a build gate (`scripts/build-gate.mjs`), so a broken commit
  fails the build and the previous version stays live. It is skipped on a developer machine.

## Deploy (Render)
Render builds with `npm install` and starts with `npm start`. Configuration values are set in the Render
Environment settings, never in the repository.

## Before moving or renaming files
Server routes, the scripts in `scripts/`, the `check` chain in `package.json`, and the paths in
`.github/workflows/` all refer to file locations. Change them together and run `npm run check`.
