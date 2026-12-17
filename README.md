# 🎄 Pic-ho-ho-nary

Hosted multiplayer drawing game: everyone draws the same Christmas Word, Jev (TypeSafe AI) judges every snapshot in one fast pass.

## Quick start

```sh
bun install
cp .env.example .env   # JEV_MOCK=1 for no-network mock Jev
bun run dev            # server :3000 + Vite :5173
bun run check          # lint + typecheck + tests
```

See `CLAUDE.md` for layout and conventions.

## Deploy (Dokploy)

Live at **https://xmas.hagerf.se**. Runs as one Docker container on our Dokploy (Hetzner), built from `Dockerfile`. Exactly 1 replica: room state lives in memory (ADR-0001). The API key is a Dokploy env var and never reaches the browser. A redeploy ends every running game: don't redeploy mid-party.

Dokploy Application settings:

- Source: this GitHub repo and branch. Build type: **Dockerfile** (`Dockerfile`, context `.`).
- Environment: `TYPESAFE_API_KEY=...` and `JUDGE=jev-direct` (or `OPENROUTER_API_KEY=...` for Jev via OpenRouter). Mock mode (Jev down, disclose it): `JEV_MOCK=1`.
- Domain: HTTPS on, container port **8080**. Traefik passes the `/ws` websocket through as is.
- Limits: `JUDGE_DAILY_USD` (default 1; Judge budget per UTC day, ADR-0008), `MAX_ROOMS` (100), `ROOMS_PER_IP_PER_HOUR` (10), `ALLOWED_ORIGINS` (extra origins for `/ws`; our own always works).
- Link previews: `PUBLIC_ORIGIN=https://xmas.hagerf.se` (else each request's own origin). The server fills `index.html`'s `og:*`/`twitter:*` tags per path: Join links (`/join/ABCD`) get "Join room ABCD" text; the image is `client/public/og.jpg` (1200×630, keep it under 300 KB for WhatsApp), made by `client/og-card/` (dev: `http://localhost:5173/og-card/` → "Download og.jpg"). Check with [opengraph.xyz](https://www.opengraph.xyz/) (works on a tunnel URL before deploying); refresh a stale card with Facebook's Sharing Debugger or LinkedIn's Post Inspector, or add `?v=2` for WhatsApp/iMessage.
- Health: `GET /health` → `{"ok":true,"rooms":…,"gamesInProgress":…,"judgeSpentTodayUsd":…}` (counts only, public). Point an uptime monitor at it.
- Cloudflare: turn on HSTS (SSL/TLS → Edge Certificates). The app sends CSP and the other security headers itself.
- Logs: every Jev call is logged as `{"jev":{room,playerId,status,latencyMs,tokens}}`.

**Before every deploy** (a deploy ends every running game, ADR-0001): `curl -s https://<domain>/health` and wait until `gamesInProgress` is 0.

Live judge: Jev direct from TypeSafe (`JUDGE=jev-direct`, model `jev-latest` unless `JEV_MODEL` is set), with no backup judge in production (ADR-0007). Judge selection in code: `JEV_MOCK=1` → mock; `JUDGE=jev-direct` → Jev direct (`TYPESAFE_API_KEY`); otherwise `OPENROUTER_API_KEY` set → **Jev via OpenRouter** (`typesafe/jev-1.14`, override with `JEV_MODEL`); `JUDGE=gemini` → backup Gemini judge (`OPENROUTER_MODEL`, default `google/gemini-3.1-flash-lite`); only `TYPESAFE_API_KEY` → Jev direct from TypeSafe. Real cost comes from OpenRouter's `usage.cost`. See `docs/adr/`.

## Run locally (UI feedback loop)

```sh
JEV_MOCK=1 bun run dev                       # server :3000 + Vite :5173, fake judge, no key needed
```

Open `http://<your-LAN-IP>:5173/screen` on the laptop (`ipconfig getifaddr en0`), so the join QR points phones on the same wifi at it. With an `OPENROUTER_API_KEY` in `.env` (and no `JEV_MOCK`) the real judge is used.

Check the image locally: `docker build -t xmas . && docker run --rm -e JEV_MOCK=1 -p 8080:8080 xmas`.

## Local backup run

If venue wifi or the server fails, run the same build on a laptop:

```sh
bun install
bun run build                                # client → client/dist
OPENROUTER_API_KEY=... bun run start         # or JEV_MOCK=1 bun run start; serves :3000 (PORT to change)
```

Then expose it, either:

- **Tunnel:** `cloudflared tunnel --url http://localhost:3000` → share the printed `https://*.trycloudflare.com` URL (websockets work through it).
- **Hotspot:** put the laptop and phones on one phone hotspot, open `http://<laptop-ip>:3000` (`ipconfig getifaddr en0`). Plain HTTP is fine: no camera or secure-context APIs needed for drawing.

## Server internals

- `server/src/app.ts`: Bun.serve, static client + `/ws`. Topics: `room:<code>` (JSON to everyone), `screen:<code>` (snapshot frames to the Screen only).
- `server/src/scheduler.ts`: Guess scheduler. Max one Jev call in flight per Player, latest pending snapshot wins, 4 s timeout then drop (no retry), 429/529 → room backs off 1 s, consecutive room failures reported to the engine (3 → outage).
- `server/src/engine/`: pure room engine; `guess_result` / `guess_failure` events update the Player's guess (last good answer kept), naughty count and Jev stats.

Branches (git-flow): `main` = production releases, `develop` = development.
