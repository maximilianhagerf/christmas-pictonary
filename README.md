# 🎄 Christmas Pictionary vs Jev

Hosted multiplayer drawing game: everyone draws the same Christmas Word, Jev (TypeSafe AI) judges every snapshot in one fast pass.

## Quick start

```sh
bun install
cp .env.example .env   # JEV_MOCK=1 for no-network mock Jev
bun run dev            # server :3000 + Vite :5173
bun run check          # lint + typecheck + tests
```

See `CLAUDE.md` for layout and conventions.

## Deploy (Fly.io)

Public URL: **https://christmas-pictionary-jev.fly.dev** (app `christmas-pictionary-jev`, region `fra`).

Exactly 1 machine (room state lives in memory), `auto_stop_machines = false`. The API key is a Fly secret and never reaches the browser.

```sh
fly apps create christmas-pictionary-jev     # first time only, keeps fly.toml
fly secrets set TYPESAFE_API_KEY=... JUDGE=jev-direct   # live judge: Jev direct (or OPENROUTER_API_KEY=... for Jev via OpenRouter)
fly deploy --ha=false
fly scale count 1                            # never more than one machine
fly logs                                     # every Jev call is logged: {"jev":{room,playerId,status,latencyMs,tokens}}
```

Mock mode on Fly (Jev down, disclose it): `fly secrets set JEV_MOCK=1`.

Live judge: Jev direct from TypeSafe (`JUDGE=jev-direct`, model `jev-latest` unless `JEV_MODEL` is set; ADR-0002). Judge selection: `JEV_MOCK=1` → mock; `JUDGE=jev-direct` → Jev direct (`TYPESAFE_API_KEY`); otherwise `OPENROUTER_API_KEY` set → **Jev via OpenRouter** (`typesafe/jev-1.14`, override with `JEV_MODEL`); `JUDGE=gemini` → backup Gemini judge (`OPENROUTER_MODEL`, default `google/gemini-3.1-flash-lite`); only `TYPESAFE_API_KEY` → Jev direct from TypeSafe. Real cost comes from OpenRouter's `usage.cost`. Switch to the backup live without a deploy: `fly secrets set JUDGE=gemini` (undo: `fly secrets unset JUDGE`). See `docs/adr/`.

## Run locally (UI feedback loop)

```sh
JEV_MOCK=1 bun run dev                       # server :3000 + Vite :5173, fake judge, no key needed
```

Open `http://<your-LAN-IP>:5173/screen` on the laptop (`ipconfig getifaddr en0`), so the join QR points phones on the same wifi at it. With an `OPENROUTER_API_KEY` in `.env` (and no `JEV_MOCK`) the real judge is used.

Check the image locally: `docker build -t xmas . && docker run --rm -e JEV_MOCK=1 -p 8080:8080 xmas`.

## Local backup run

If venue wifi or Fly fails, run the same build on a laptop:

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
- `server/src/engine/`: pure room engine; `guess_result` / `guess_failure` events update the Player's guess (last good answer kept), cheater count and Jev stats.

Branches (git-flow): `main` = production releases, `develop` = development.
