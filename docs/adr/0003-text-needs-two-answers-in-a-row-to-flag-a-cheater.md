# Text needs two answers in a row to flag a cheater

Players may not write the Word. A judge answer whose text probability is at or above `TEXT_THRESHOLD` (0.75) is "text seen": it never counts (no win, no peak, the last good guess stays). The 🚫 CHEATER flash and the cheater count only fire from the `CHEATER_STREAK`-th (2nd) text-seen answer in a row; one clean answer resets the streak. In play, the first strokes of a drawing often looked like letters and a single answer at 0.5 falsely called honest players cheaters, which felt worse than missing a real cheat for one snapshot.

## Consequences

- A cheat never scores, even before it is flagged, because a text-seen answer doesn't count at all. The streak only delays the public flash.
- Don't "simplify" this back to one strike without re-checking false positives on early strokes.
