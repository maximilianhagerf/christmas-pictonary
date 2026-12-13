# One in-memory server process on one always-on host

All game state (rooms, players, rounds, sessions) lives in the memory of a single Bun process in one Docker container. A party game with ~10 players per room and no history to keep didn't justify a database or cross-machine sync, and one process lets the room engine stay a pure `(state, event, now) → (state, messages)` function.

The container runs on our own Dokploy on a Hetzner server, 1 replica. It first ran on one Fly.io machine, but the Fly org was a trial: Fly stopped the machine after every 5 minutes of uptime, wiping every Room mid-Game. Fly is retired.

## Consequences

- A deploy, crash or container restart ends every running game. Don't deploy mid-game.
- Never run more than 1 replica: Rooms would split across processes.
- The server-wide memory of recently played Words (so a New room doesn't replay the same few) is in memory too: a restart forgets it, and the first Rooms after a deploy can repeat recent Words.
- Scaling out or surviving restarts needs shared state first. Reconnect (#11) only covers dropped sockets, not a lost process.
