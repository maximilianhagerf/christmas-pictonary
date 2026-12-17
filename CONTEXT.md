# Pic-ho-ho-nary

A party drawing game: everyone draws the same Christmas Word on their phone while an AI judge guesses from live snapshots.

## Language

**Screen**:
The host device (laptop on a projector) that creates the Room and shows everyone's drawings.
_Avoid_: host view, big screen, TV

**Player**:
A person drawing on a phone in a Room, identified by name and Avatar.
_Avoid_: user, participant

**Late joiner**:
A Player who joins while a Round is on: watches that Round on their phone, then draws from the next Round with a score of 0.
_Avoid_: spectator (they become a full Player next Round)

**Reconnect**:
A dropped Player or Screen coming back as the same identity in the same Room; a Player keeps name, Avatar, score and canvas, and is never removed while the Room lives. A Player who lost their session reconnects by joining with the same name as a disconnected Player.
_Avoid_: rejoin (that is a new Player joining)

**Room**:
A 4-letter code with one Screen and up to 10 Players; lives across any number of Games.
_Avoid_: lobby

**Join link**:
The web address that opens the join form with a Room's code filled in; the join QR encodes it. Shared in a chat, it shows a preview card that names the Room.
_Avoid_: invite link, room URL

**Invite**:
A Player showing the join QR on their phone, or sending the Join link through the phone's share sheet, so someone who can't see the Screen can join.
_Avoid_: share (as the feature name)

**Game**:
One run of 5 Rounds inside a Room, ending in final standings. Scores start at 0 each Game.
_Avoid_: match

**Play again**:
The host starting a new Game in the same Room with the same Players (same code, names, Avatars); scores reset.
_Avoid_: new game (that is New room)

**New room**:
The host leaving the current Room for a fresh one with a new code; every Player is dropped and must join again. Scores, Game wins and the gallery go with the old Room.
_Avoid_: new game, reset

**Game wins**:
How many Games each Player has won in this Room; survives Play again. Every Player tied on the top score gets a win; a Game where nobody scored has no winner.

**Word**:
The Christmas thing every Player must draw in a Round, picked at random from the word list. A Game never repeats a Word; a Room works through the whole list before reusing one, and prefers Words no Room played recently.
_Avoid_: prompt, target

**Word picture**:
The example picture of a Word, shown on each phone during a Round and on the Screen's results, so Players who can't read know what to draw. The same picture for every language. The Word picture is the spec: the Judge is told to look for what it shows, so a drawing that is recognisable but different (a church bell for the jingle-bell picture) may not win.
_Avoid_: prompt image, hint, reference

**Judge description**:
The English text that tells the Judge what a Word looks like, written to match its Word picture and to set it apart from similar Words. Players never see it.
_Avoid_: hint, prompt

**Doodle set**:
Test drawings made on a phone for chosen Words, run through the Judge to check that Judge descriptions and Word pictures work before they ship.
_Avoid_: sketch images

**Language**:
The language a phone shows its words and text in (English, Swedish or Latin American Spanish), chosen by each Player on their own phone; the Screen has its own, English unless the host changes it. Santa and the Judge are not affected.
_Avoid_: locale, translation (as the choice)

**Round**:
One 60-second drawing phase for one Word, ended by a win or a timeout; a Game has 5.

**Countdown**:
The 3 seconds before a Round's drawing starts, shown on the Screen and every phone; the Word stays hidden until it ends. A Player joining during it draws that Round.
_Avoid_: intro, ready phase

**Snapshot**:
The image of a Player's canvas sent after each stroke, and after a Clear.
_Avoid_: frame, upload

**Clear**:
A Player wiping their own canvas during a Round (two taps: "Clear", then "Sure?"). The Screen and Santa see the blank canvas.
_Avoid_: reset, undo

**Santa**:
The in-game opponent that guesses what each Player drew; "Santa wins" when nobody reaches the bar in time. The only name Players see, in their Language: Santa, Tomten (Swedish), Papá Noel (Spanish).
_Avoid_: Jev (the opponent's old name), AI, bot

**Judge**:
The AI model that answers for Santa: Jev, from TypeSafe. There is no backup Judge. Never named to Players.
_Avoid_: using "Santa" for the model

**Guess**:
The Judge's answer for one Snapshot: top Word, its probability and the correct Word's probability.

**Text seen**:
A Guess whose text probability is at or above the threshold; it never counts.

**Naughty flash**:
The public 🚫 NAUGHTY moment, shown from the second text-seen Guess in a row.
_Avoid_: cheater, cheating (Players are never called cheaters); using "naughty" for a single text-seen Guess

**Leaderboard**:
Total scores, shown beside the podium on the Screen between Rounds only. Players see it titled "Santa's List", drawn as a scroll.
_Avoid_: Santa's List (the on-screen title, not the term)

**Judge budget**:
The most the Judge may cost per day (UTC), across every Room. Once spent, Games already running finish, but no new Game starts until the next day; Players see "Santa is sleeping".
_Avoid_: quota, rate limit (that is about Rooms per person)

**Privacy page**:
The page telling Players and hosts what the game keeps on their device, what the server holds while a Room lives, and that drawings go to the Judge's provider. There is no cookie banner: nothing is stored beyond what the game needs to work.

**Pic-ho-ho-nary**:
The game's name, the same in every Language, with a subtitle in the Player's Language ("Can Santa guess your drawing?"). Fallback if the name has to go: Picture Ho Ho.
_Avoid_: Christmas Pictionary (the old name)
