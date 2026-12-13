# One in-memory server process on one Fly machine

All game state (rooms, players, rounds, sessions) lives in the memory of a single Bun process, served from exactly one Fly.io machine in `fra` (`fly deploy --ha=false`, `auto_stop_machines = false`, never scale above 1). A party game with ~10 players per room and no history to keep didn't justify a database or cross-machine sync, and one process lets the room engine stay a pure `(state, event, now) → (state, messages)` function.

## Consequences

- A deploy, crash or machine restart ends every running game. Don't deploy mid-game.
- The Fly org has no card, so Fly may still stop the machine; the first request wakes it, but rooms are gone.
- The server-wide memory of recently played Words (so a New room doesn't replay the same few) is in memory too: a restart forgets it, and the first Rooms after a deploy can repeat recent Words.
- Scaling out or surviving restarts needs shared state first. Reconnect (#11) only covers dropped sockets, not a lost process.
