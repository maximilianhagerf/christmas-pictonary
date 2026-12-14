# Christmas design language: shadow means tappable

The hackathon "Carnival" look put the same hard ink shadow on buttons, drawing tiles, panels and the QR, used red rules between rows and red text links, so guests couldn't tell what they could tap. We replaced it with a Christmas look whose rules carry meaning, worked out in a design mockup before touching the app:

- **Shadow means tappable.** Only buttons have the hard ink shadow, and anything clickable is a `<Button>`, including back links, close icons and avatar picks. Tiles, the canvas, panels (leaderboard included: white), the QR and toasts are flat with an ink border.
  The one exception: the Screen lobby's join QR and join link copy the full join link (code included) when clicked, and stay flat. They are a host convenience on the laptop, for inviting people by chat; guests never touch the Screen, and the cue is for them.
- **No divider lines.** Rows are separated by spacing. Red appears only where it means something: Santa wins, cheater, errors, the last 10 seconds, and the danger Button that confirms a destructive step (New room, the armed "Sure?" Clear). Decorative exceptions: the Screen lobby's "Scan to join" half is Santa red with paper-white text, and the QR is drawn white on that red (an inverted QR: test it with an Android phone before a party; fall back to a white card behind a black QR if one fails).
- **Colour.** Pine green top band (snow pattern) with a seamless garland straddling its edge, snow-white ground, gold for the main action. The Screen lobby has no band: its title ("against Santa" in gold) heads the red "Scan to join" half. Drawing tiles carry their Player's avatar colour in the name strip (ink text on gold, paper on pine or red). Phone states other than drawing sit on the plain ground, no white panel: white means canvas. Phone places 1st, 2nd and 3rd sit on gold, silver and bronze medals; ties share one.
- **Speech bubbles.** Lobby Players on the Screen say "I'm <name>!" in a comic bubble: white, ink border, tail, no shadow (not tappable), scattered loosely over the white half instead of a grid.
- **Type, three roles.** Mountains of Christmas for titles and the Word; Emilys Candy (one weight, thickened with a thin text stroke) for buttons, the timer (plain seconds, 60 down to 0), scores, labels and speech bubbles; Nunito for running text and names. Emilys Candy has no tabular figures, so the timer and score columns sit in fixed-width boxes. Mountains of Christmas has deep descenders: `.title` sets a roomy line box through `--tw-leading`, so Tailwind's `text-5xl` etc. can't shrink it and clip the g, y and p.
- **One float.** Button faces, the lobby QR, each room-code letter, each lobby Player, the Landing's tree and Santa, Santa on his Round-end and results screens, and the winning drawing and avatar share a single float from `index.css` (two sine waves, bob and sway, of uneven lengths); only the start point differs per element. The shadow never moves.
- **Ambient drift, one direction each.** The band's snow pattern drifts slowly down and to the right, the garland slides slowly left; both move one seamless tile per loop with `translate` (no repaint). The Landing is one full-screen pine band with a garland on its top and bottom edges sliding in opposite directions (top left, bottom right), so it reads as a framed card rather than a header over a page; on wide screens both garlands tilt 10° (parallel). The Countdown's numbers pop in one by one. Lobby Players pop in once when they join. The empty Screen lobby's "Waiting for players to join" has three dots pulsing one by one. Nothing else animates on its own.
- **The Cheater flash stays local.** On the Screen it reddens only the cheater's tile; on phones only the cheater's own phone goes red. The room keeps playing.
- **Show only what helps.** The Screen lobby hides what nobody can act on: no Players heading or count, and no Start round until a connected Player is there.
- **All motion is off under reduced motion.**

## Consequences

- Adding a shadow to something that isn't a button, or a text link, breaks the one cue guests rely on: make it a Button or make it flat.
- Tune motion in one place (`index.css`: `--float-duration`, `float-bob`, `float-sway`, `band-drift`, `garland-slide`, `pop-in`); don't give an element its own animation. A new moving thing either joins the float or is a one-time entrance.
- Art (`client/public/art/`) was generated to a shared style brief: flat vector, thick ink outline, the palette above, no text, transparent background. New art should follow it. Avatars are original Christmas character faces only (no Santa: he is the opponent), each on a flat palette circle, legible at 24 px.

## Considered options

- Big Shoulders Display (the Carnival display face) for the Word and figures, for legibility at the back of the room: dropped for a fully festive look; check the Word on the real projector.
- Golos Text for body copy: replaced by Nunito, which is just as readable but friendlier next to the festive faces.
