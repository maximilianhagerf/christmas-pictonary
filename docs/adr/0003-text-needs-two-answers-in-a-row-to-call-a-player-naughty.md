# Text needs two answers in a row to call a Player naughty

Players may not write the Word. A judge answer whose text probability is at or above `TEXT_THRESHOLD` (0.75) is "text seen": it never counts (no win, no peak, the last good guess stays). The 🚫 NAUGHTY flash and the naughty count only fire from the `NAUGHTY_STREAK`-th (2nd) text-seen answer in a row; one clean answer resets the streak. In play, the first strokes of a drawing often looked like letters and a single answer at 0.5 falsely called honest players out, which felt worse than missing real writing for one snapshot.

## Consequences

- Writing the Word never scores, even before it is flagged, because a text-seen answer doesn't count at all. The streak only delays the public flash.
- Don't "simplify" this back to one strike without re-checking false positives on early strokes.
- Players are called **naughty**, never cheaters (renamed 2026-12-15, contract included: the `naughty` event, `naughtyCount`, `naughtyCounts`, `Guess.textSeen`). It's a Christmas party: Santa's naughty list, not an accusation. Keep new copy and code on "naughty".
