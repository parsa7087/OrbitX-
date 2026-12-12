# ORBIT X — free Iran-hosted migration proof of concept

Status: **preflight only; not deployed**.

This branch is intentionally isolated from `main`. The production Frankfurt Render service and the Singapore experiment are not modified.

## Why this target

Arianet BaaS documents a Tehran (`thr-1`) region and combines static Site hosting, JavaScript/TypeScript Edge Functions, Postgres, and automatic HTTPS. It is the closest currently documented free domestic option for this app.

Important gate: Arianet's own documentation says BaaS is still waitlist-only for some accounts. If the account panel shows **Coming soon**, project creation, API/CLI operations, and deployment are unavailable until access is granted. No deployment can be truthfully claimed before this gate is cleared.

## Current app compatibility

The current app is not a static-only site:
- `server.js` serves the assembled calculator UI and implements `/api/chat`.
- It calls Groq from the server using `GROQ_API_KEY`; this secret must never move into browser code.
- `memory.js` uses Node's `pg` package and a signed HttpOnly cookie.
- The UI expects same-origin chat and memory endpoints: `/api/chat`, `/api/memory/bootstrap`, `/api/memory/export`, and `DELETE /api/memory`.
- The current frontend HTML is assembled from six text parts and receives a runtime bridge injection from Express.

Therefore, merely uploading the HTML to a static host is **not** a working migration. The API and memory endpoints must be ported to Edge Functions, and the UI's endpoint configuration and cookie/CORS behavior must be tested together.

## Free-plan constraints to validate in the account panel

The published plan table currently documents:
- 1 free project per account
- 30 MB Postgres database
- 50 MB file storage
- 20 GB monthly ingress
- 10 Mbps fair-use egress cap
- 10 concurrent database connections and 10 API requests/second
- 3 Edge Functions and 5,000 invocations/month
- 1 Site, 5 deploys per 24 hours, 60 build minutes/month
- no custom domain on Free
- automatic pause after 7 days without requests; a paused project can be deleted after 30 days

The docs contain different figures in some overview/changelog passages. The project-creation panel and Usage page must be treated as authoritative at deployment time. The 5,000 monthly function invocations are a significant constraint: a chat message normally consumes at least one invocation, before any separate memory calls.

## Migration rules

1. Keep all existing Render services and `main` unchanged.
2. Do not copy Groq credentials, database URLs, cookie-signing secrets, or any other secrets into Git.
3. Keep the Groq key in the Edge Function's server-side secret store.
4. Preserve conversation isolation, user identity integrity, memory export/delete behavior, request-size validation, rate limiting, and safe error handling.
5. Keep the browser's API endpoint configurable so the same UI can be tested against Render and Arianet without changing production.
6. Do not switch users to this backend until the Arianet project is actually provisioned and end-to-end tests pass.

## Acceptance tests before any cutover

- Static Site loads from an Iranian ISP without VPN.
- Edge Function responds from the same ISP without VPN.
- Groq request succeeds through the function; no key appears in HTML, JavaScript, network responses, or Git history.
- Chat, Persian/English responses, math prompts, and streaming/non-streaming behavior work.
- Memory bootstrap, reload persistence, prior-conversation retrieval, export, and delete work.
- Cookies/CORS work across the Arianet Site and BaaS subdomains.
- Limits and pause behavior are visible and do not silently lose user data.
- Frankfurt Render remains available as rollback.

## Current blocker

The BaaS waitlist gate must be cleared in the user's Arianet account. This repository branch is a safe preparation point only; it is not a live replacement and must not be presented as one.
