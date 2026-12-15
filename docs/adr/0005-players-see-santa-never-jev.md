# Players see Santa, never Jev or "AI"

The opponent is presented as **Santa** in everything a Player or the Screen shows ("Christmas Pictionary against Santa", "Santa wins", "Santa: Snowman 72%"). Party guests had no idea what Jev was, and Santa needs no explanation at a Christmas party. Jev stays the name of the Judge model behind Santa (ADR-0007), so code and the Contract keep their `jev` names (`server/src/jev/`, `jevWins`, `JEV_*` env vars): renaming them would touch the server, the Contract and every test for no gain a Player can see.

## Consequences

- Santa takes his name from the Language: Santa (English), Tomten (Swedish), Papá Noel (Latin American Spanish). The Judge never changes with the Language: it is always asked in English.
- Any new user-facing copy says Santa (or his name in that Language). "Jev", "AI", "model" and "bot" never appear in the UI; `CONTEXT.md` lists them under _Avoid_.
- One exception: the host's Judge spend panel on the Screen (behind the ⓘ button, desktop only, between Rounds) names the Judge and its provider. It is an operator tool, not party copy.
- Reading code, `jev` means the Judge, not the character. Don't "fix" the mismatch by renaming the Contract.
