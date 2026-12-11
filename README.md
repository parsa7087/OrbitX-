# ORBIT X — Web + secure AI bridge (v1323 candidate)

This is a separate deployable candidate derived from `ORBIT_X_v1322_multilingual_speech_recognition.html`. The v1322 source remains unchanged.

## Architecture
- `public/index.html`: ORBIT X web client. When served over HTTP(S), its existing remote bridge automatically targets the same-origin `/api/chat`.
- `server.js`: Express backend, secure server-side OpenAI Responses API client, request validation, recent-turn context, rate limiting, health endpoint, and generic error handling.
- API credentials are read only from server environment variables; they are never embedded in HTML or committed to the repository.
- The browser keeps ORBIT X's local math/calculus/units engines as the first choice for math-like prompts. General conversation and knowledge questions use the remote AI; if the service fails, the existing local fallback remains active.
- The server does not intentionally persist prompts (`store: false`) and does not log prompt text.

## Run locally
1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Set `OPENAI_API_KEY` and `OPENAI_MODEL` in your shell or a local `.env` file (never commit `.env`).
4. Run `npm start`, then open `http://localhost:10000`.
5. Check `http://localhost:10000/health`.

## Deploy on Render
1. Connect a Git provider repository containing this folder.
2. Create a Render Web Service from the repository; set the root directory to this folder if it is in a monorepo.
3. Build command: `npm install`; start command: `npm start`; health check: `/health`.
4. In the Render service Environment settings, add `OPENAI_API_KEY` and `OPENAI_MODEL`. Do not put secrets in source files or chat.
5. Deploy. Render supplies `PORT`; the server binds to `0.0.0.0`.

The deployment cannot become fully AI-enabled until a valid provider API key and a model name enabled for that account are configured as server secrets. Hosting may have plan limits; the free plan may sleep after inactivity.

## Validation
Run `npm run check` to syntax-check the server. The browser bundle should also be tested on a real phone after deployment (microphone permissions, HTTPS, WebGPU/WASM speech inference, and chat latency).
