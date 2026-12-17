/** Game constants shared by server and client. */
export const ROUND_MS = 60_000;
/** Countdown before a Round's drawing starts (Word hidden, canvas locked). */
export const COUNTDOWN_MS = 3_000;
export const TOTAL_ROUNDS = 5;
/** How long the round-end moment (winner / "Jev wins") shows before results. */
export const ROUND_END_MS = 5_000;
/**
 * Correct Word must be Jev's top pick with at least this probability to win. Kept high on purpose: Jev recognises
 * many Words almost at once, and a lower bar makes Santa too easy to beat. Fix hard Words with their picture and Judge
 * description, or drop them, rather than lowering this.
 */
export const WIN_PROBABILITY = 0.7;
/**
 * `textProbability` at or above this marks a judgement as "text seen". Such a judgement never counts
 * (no win, no peak, last good guess kept). Kept high: early strokes often look a bit like letters.
 */
export const TEXT_THRESHOLD = 0.75;
/** Consecutive "text seen" judgements for one Player before the 🚫 NAUGHTY flash fires and is counted. */
export const NAUGHTY_STREAK = 2;
/** Points for 1st, 2nd, 3rd. */
export const PLACE_POINTS = [3, 2, 1] as const;
export const NAME_MAX = 12;
export const ROOM_CODE_LENGTH = 4;
/** Idle rooms are removed after this long. */
export const ROOM_IDLE_MS = 60 * 60 * 1000;
/** Festiveness score levels: 0..FESTIVE_MAX. */
export const FESTIVE_MAX = 4;
/** Consecutive failed Jev calls in a room that trigger the outage banner + timer pause. */
export const OUTAGE_FAILURES = 3;
/** Websocket path. */
export const WS_PATH = "/ws";
/** Client sends `ping` this often while connected. */
export const PING_INTERVAL_MS = 10_000;
/** No `pong` (or any message) within this long after a `ping` = dead socket: close and reconnect. */
export const PONG_TIMEOUT_MS = 5_000;
