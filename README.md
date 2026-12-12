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

Branches (git-flow): `main` = production releases, `develop` = development.
