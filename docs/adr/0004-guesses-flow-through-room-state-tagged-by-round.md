# Guesses reach clients only through room_state, and are tagged with their round

Each player's guess on screen is `player.lastGuess` from the server's `room_state`. The server sends `room_state` after every judge answer, and `lastGuess` is reset at round start and never overwritten by a text-seen answer. The `guess` event is still sent but clients ignore it: during the hackathon the clients kept their own copy from `guess` events, and showed text-seen answers the server had deliberately thrown away. Each snapshot is also tagged with the round it was drawn in, and an answer for an earlier round only updates stats, so a slow answer can't win or show up in the next round.

## Considered options

- Clear the judge queue when a round ends: rejected, because a call already in flight would still land in the next round.
- Remove the `guess` event: possible later, kept for now so the contract stays stable.
