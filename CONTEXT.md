# Christmas Pictionary against Santa

A party drawing game: everyone draws the same Christmas Word on their phone while an AI judge guesses from live snapshots.

## Language

**Screen**:
The host device (laptop on a projector) that creates the Room and shows everyone's drawings.
_Avoid_: host view, big screen, TV

**Player**:
A person drawing on a phone in a Room, identified by name and Avatar.
_Avoid_: user, participant

**Reconnect**:
A dropped Player or Screen coming back as the same identity in the same Room; a Player keeps name, Avatar, score and canvas, and is never removed while the Room lives. A Player who lost their session reconnects by joining with the same name as a disconnected Player.
_Avoid_: rejoin (that is a new Player joining)

**Room**:
One game session with a 4-letter code, one Screen and up to 10 Players.
_Avoid_: lobby, game

**Word**:
The Christmas thing every Player must draw in a Round, picked from the word list.
_Avoid_: prompt, target

**Round**:
One 60-second drawing phase for one Word, ended by a win or a timeout; a game has 5.

**Snapshot**:
The image of a Player's canvas sent after each stroke.
_Avoid_: frame, upload

**Santa**:
The in-game opponent that guesses what each Player drew; "Santa wins" when nobody reaches the bar in time. The only name Players see.
_Avoid_: Jev (the opponent's old name), AI, bot

**Judge**:
The AI model that answers for Santa: Jev via OpenRouter by default, Gemini as backup. Never named to Players.
_Avoid_: using "Santa" for the model

**Guess**:
The Judge's answer for one Snapshot: top Word, its probability and the correct Word's probability.

**Text seen**:
A Guess whose text probability is at or above the threshold; it never counts.

**Cheater flash**:
The public 🚫 CHEATER moment, shown from the second text-seen Guess in a row.
_Avoid_: using "cheater" for a single text-seen Guess

**Leaderboard**:
Total scores, shown in a corner of the Screen between Rounds only.
