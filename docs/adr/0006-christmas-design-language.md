# Christmas design language: shadow means tappable

The hackathon "Carnival" look put the same hard ink shadow on buttons, drawing tiles, panels and the QR, used red rules between rows and red text links, so guests couldn't tell what they could tap. We replaced it with a Christmas look whose rules carry meaning, worked out in a design mockup before touching the app:

- **Shadow means tappable.** Only buttons have the hard ink shadow, and anything clickable is a `<Button>`, including back links, close icons and avatar picks. Tiles, the canvas, panels (leaderboard included: white), the QR and toasts are flat with an ink border.
- **No divider lines.** Rows are separated by spacing. Red appears only as a solid field that means something: Santa wins, cheater, errors, the last 10 seconds.
- **Colour.** Pine green top band (snow pattern) with a seamless garland straddling its edge, snow-white ground, gold for the main action.
- **Type, three roles.** Mountains of Christmas for titles and the Word; Emilys Candy (one weight, thickened with a thin text stroke) for buttons, timer, scores and labels; Nunito for running text and names. Emilys Candy has no tabular figures, so the timer and score columns sit in fixed-width boxes.
- **One float.** Button faces, the lobby QR and each room-code letter share a single float from `index.css` (two sine waves, bob and sway, of uneven lengths); only the start point differs per element. The shadow never moves. Off under reduced motion.

## Consequences

- Adding a shadow to something that isn't a button, or a text link, breaks the one cue guests rely on: make it a Button or make it flat.
- Tune motion in one place (`--float-duration`, `float-bob`, `float-sway`); don't give an element its own animation.
- Art (`client/public/art/`) was generated to a shared style brief: flat vector, thick ink outline, the palette above, no text, transparent background. New art should follow it. Avatars are original Christmas character faces only (no Santa: he is the opponent), each on a flat palette circle, legible at 24 px.

## Considered options

- Big Shoulders Display (the Carnival display face) for the Word and figures, for legibility at the back of the room: dropped for a fully festive look; check the Word on the real projector.
- Golos Text for body copy: replaced by Nunito, which is just as readable but friendlier next to the festive faces.
