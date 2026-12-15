# Christmas Pictionary vs Jev

Hackathon multiplayer drawing game. Players draw a Christmas Word on phones; Jev (TypeSafe AI) judges each snapshot. PRD: GitHub issue #1.

## Layout (one Bun workspace)

- `server/` — Bun.serve entry (`src/index.ts`) serving `client/dist` + websocket at `/ws`. Room engine, guess scheduler, Jev client (`src/jev/`: interface, mock, real), server tests (`test/`), sketch test script. **Server lane.**
- `client/` — Vite + React + Tailwind (Player view, Screen view). UI text in `src/i18n/` (en, sv, es; i18next + ICU); Word pictures in `public/words/`. No automated tests. **Client lane.**
- `shared/` — the **Contract** (`@xmas/shared`): arktype schemas for every JSON ws message both directions (`messages.ts`), Room/Player/Round state (`state.ts`), word list (`words.ts`), 10 avatars (`avatars.ts`), game constants (`rules.ts`), binary snapshot frame helpers (`binary.ts`). **Owned by the server lane.**
- `scripts/` — Ralph loop scripts. Do not edit.
- `sketch-test/images/` — local test doodles, git-ignored.

## Commands

- `bun install`
- `bun run dev` — Bun server on :3000 (watch) + Vite on :5173 (proxies `/ws` to :3000). Open :5173. To test with real phones, open the Screen at `http://<LAN IP>:5173/screen` (`ipconfig getifaddr en0`), or localhost: on localhost the join QR swaps in the LAN IP.
- Design preview (dev only): `http://localhost:5173/preview` shows every Screen and phone state at once on fixture Rooms (0–10 Players, long names, Game wins, …); `client/src/preview/`.
- `bun run build` — build client to `client/dist`; `bun run start` serves it on `$PORT` (default 3000).
- `bun run check` — biome lint + `tsc` typecheck + `bun test`. Must pass before commit.
- `bun run lint:fix` — biome autofix/format.

Production: one container on our Dokploy (Hetzner) behind Cloudflare, built from `Dockerfile`, 1 replica; Fly is retired (README "Deploy", ADR-0001). Live judge: Jev direct from TypeSafe, no backup (ADR-0007).

Env (`.env`, git-ignored; see `.env.example`): `JEV_MOCK=1` (mock judge, no network), `OPENROUTER_API_KEY` (judge = Jev via OpenRouter; `JUDGE=gemini` + `OPENROUTER_MODEL` = backup), else `TYPESAFE_API_KEY` (Jev direct); `JEV_MODEL` overrides the Jev model. Decisions: `docs/adr/`.

## Contract rules

- JSON control messages = text frames, validated with `parseClientMessage` / `parseServerMessage` on both sides.
- Snapshots = binary frames. Player → server: raw 512×512 JPEG. Server → Screen: `[1 byte len][playerId utf8][jpeg]` via `encodeSnapshotFrame` / `decodeSnapshotFrame`.
- Server broadcasts full `room_state` on every change; clients read guesses from `player.lastGuess`. `naughty` is an event for the flash (`guess` event still sent, clients ignore it).
- Jev called only from the server. API key never reaches the browser.
- Contract changes go through the server lane. Client lane needing a change: smallest possible edit, call it out in the commit message.

## Lane rules (two agents, same folder, branch `develop`)

- Edit only your lane's paths. Server lane: `server/ shared/` + root config (`package.json bun.lock tsconfig*.json biome.json Dockerfile .dockerignore .gitignore .env.example README.md CLAUDE.md CONTEXT.md`). Client lane: `client/`.
- Stage by explicit path only. Never `git add -A/.`, `commit -a`, `stash`, `reset`, `restore`, `checkout -- <file>`, `clean`, `rebase`, `pull`.
- Push rejected → `git fetch origin develop && git merge --no-edit origin/develop`, push again.
- Others' uncommitted files are work in progress: leave them alone.

## Conventions

- TypeScript strict, `noUncheckedIndexedAccess`. Biome: tabs, double quotes, width 120.
- Tests: `bun test`, test behavior through the highest seam (engine: `(state, event, now) → (state, messages)` with a fake clock). Use `createMockJev({ latencyMs: [0, 0] })` in tests.
- Document new public functions/modules with a short JSDoc.
