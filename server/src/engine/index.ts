/**
 * Room engine: a pure state machine `(state, event, now, rng) → { state, out }`. No I/O.
 *
 * The websocket layer gives every socket a `connId`, turns inbound frames into `EngineEvent`s,
 * and delivers each `Outbound` either to one connection or to every connection in a room.
 * Round loop: host `start_round` → countdown (COUNTDOWN_MS) → drawing (60 s, paused during outage) → ended on first win or timeout
 * → after ROUND_END_MS `results` (or `final` after the last round).
 * Reconnect: a session token (or, for a Player who lost it, joining with a disconnected Player's name)
 * re-binds a new connection to the same host / Player. Players are never removed while the room lives.
 * Guesses are tagged with the round they were drawn in; a late answer for an earlier round only updates stats.
 * Play again: after the last round the host starts a new Game in the same Room (same Players, scores reset).
 * Limits: at most `maxRooms` Rooms at once; past the daily Judge budget a new Game can't start (ADR-0008).
 */
import {
	type AvatarId,
	AvatarIdSchema,
	COUNTDOWN_MS,
	type ErrorCode,
	type JudgeKind,
	MAX_PLAYERS,
	NAME_MAX,
	NAUGHTY_STREAK,
	OUTAGE_FAILURES,
	type PeakMoment,
	PLACE_POINTS,
	type Player,
	PlayerNameSchema,
	ROOM_CODE_LENGTH,
	ROOM_IDLE_MS,
	ROUND_END_MS,
	ROUND_MS,
	type Room,
	type RoundResult,
	type ServerMessage,
	type Spend,
	TEXT_THRESHOLD,
	TOTAL_ROUNDS,
	WIN_PROBABILITY,
	WORD_IDS,
	type WordId,
} from "@xmas/shared";
import type { JevJudgement } from "../jev/types";

/** Jev price: USD per input token ($0.042 per million). */
export const JEV_USD_PER_TOKEN = 0.042 / 1_000_000;

/** Room code letters: A–Z without the easily confused I, L, O. */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ";

/** Who a session token / connection belongs to. Screen = host, no avatar. */
export type Role = { kind: "host" } | { kind: "player"; playerId: string };

/** Server-side room: the public `Room` broadcast to clients plus private bookkeeping. */
export type RoomEntry = {
	room: Room;
	/** Session token → role. Lets a dropped client reconnect (#11). */
	sessions: Record<string, Role>;
	/** Live connection id → role. */
	conns: Record<string, Role>;
	/** Epoch ms of the last event touching this room; drives idle cleanup. */
	lastActivityAt: number;
	/** Counter for Player ids (`p1`, `p2`, …). */
	nextPlayerSeq: number;
	/** Latency of every successful Jev call this Game (for the median). */
	latencies: number[];
	/**
	 * Words played in this Room's current pass through the list (kept across Games). No Word repeats until every
	 * Word has been played; then a new pass starts, so a Game never repeats a Word.
	 */
	usedWords: WordId[];
	/** Latest festive score per playerId this round. */
	festive: Record<string, number>;
	/** Epoch ms the current round ended; results show ROUND_END_MS later. */
	endedAt: number | null;
	/** Consecutive "text seen" judgements per playerId this round (naughty flash at NAUGHTY_STREAK). */
	textStreak: Record<string, number>;
};

/** All engine state. Treat as immutable: `step` returns a new object. */
export type EngineState = {
	rooms: Record<string, RoomEntry>;
	/** Connection id → room code, for every connection that created or joined a room. */
	connRooms: Record<string, string>;
	/**
	 * Last `RECENT_WORDS` Words played in any Room, newest last. A Room prefers other Words, so a New room (or the
	 * next party) does not replay the same few. Lost on a server restart.
	 */
	recentWords: WordId[];
	/** Countdown length before each Round's drawing; COUNTDOWN_MS unless a test shortens it. */
	countdownMs: number;
	/** Most Rooms alive at once; a new one past it gets `server_busy`. */
	maxRooms: number;
	/** Judge budget in USD per UTC day (ADR-0008); `null` = no limit. */
	judgeDailyUsd: number | null;
	/** Estimated Judge spend on `day` (UTC `YYYY-MM-DD`), across every Room with a real Judge. Lost on a restart. */
	judgeSpend: { day: string; usd: number };
};

/** How many recent Words (all Rooms) a new Round avoids when it can: about the last three Games. */
export const RECENT_WORDS = 3 * TOTAL_ROUNDS;

/** Inputs to the engine. */
export type EngineEvent =
	/** `judge`: which Judge this server runs (shown to the host). Default `mock`. */
	| { type: "create_room"; connId: string; judge?: JudgeKind }
	| { type: "lookup_room"; connId: string; code: string }
	| { type: "join"; connId: string; code: string; name: string; avatarId: string }
	| { type: "choose_avatar"; connId: string; avatarId: string }
	/** Re-bind a new connection to the host / Player owning `token` in room `code`. */
	| { type: "reconnect"; connId: string; code: string; token: string }
	| { type: "disconnect"; connId: string }
	/** Host: start the next round (from lobby or results). */
	| { type: "start_round"; connId: string }
	/** Host: start a new Game in the same Room after the last round (`final` only). */
	| { type: "play_again"; connId: string }
	/**
	 * Guess scheduler: a Jev call for this Player succeeded. `round`: round number the snapshot was drawn in
	 * (omitted = current); an answer for an earlier round only updates stats.
	 */
	| { type: "guess_result"; code: string; playerId: string; judgement: JevJudgement; round?: number }
	/** Guess scheduler: a Jev call failed; `consecutiveFailures` counts room-wide failures in a row. */
	| { type: "guess_failure"; code: string; playerId: string; consecutiveFailures: number }
	| { type: "tick" };

/** Where an outbound message goes. `room`: every live connection in that room. */
export type Target = { conn: string } | { room: string };

/** One message the websocket layer must send. */
export type Outbound = { to: Target; message: ServerMessage };

/** Result of one engine step. `closedRooms`: rooms removed this step (unsubscribe their sockets). */
export type StepResult = { state: EngineState; out: Outbound[]; closedRooms: string[] };

/** Fresh engine state with no rooms. No `maxRooms` / `judgeDailyUsd` = no limit. */
export function initialState(
	opts: { countdownMs?: number; maxRooms?: number; judgeDailyUsd?: number | null } = {},
): EngineState {
	return {
		rooms: {},
		connRooms: {},
		recentWords: [],
		countdownMs: opts.countdownMs ?? COUNTDOWN_MS,
		maxRooms: opts.maxRooms ?? Number.POSITIVE_INFINITY,
		judgeDailyUsd: opts.judgeDailyUsd ?? null,
		judgeSpend: { day: "", usd: 0 },
	};
}

/** UTC day of `now`, `YYYY-MM-DD`. */
function utcDay(now: number): string {
	return new Date(now).toISOString().slice(0, 10);
}

/** Estimated USD spent on the Judge so far on `now`'s UTC day. */
export function judgeSpentToday(state: EngineState, now: number): number {
	return state.judgeSpend.day === utcDay(now) ? state.judgeSpend.usd : 0;
}

/** Live Rooms and how many are mid-Game (a Round played or running), for `/health`. */
export function roomCounts(state: EngineState): { rooms: number; gamesInProgress: number } {
	const rooms = Object.values(state.rooms);
	const playing = rooms.filter((e) => e.room.phase === "round" || e.room.phase === "results");
	return { rooms: rooms.length, gamesInProgress: playing.length };
}

/** Random source in [0, 1). Injected so tests are deterministic. */
export type Rng = () => number;

/**
 * Apply one event. Pure: never mutates `state`, no I/O; time and randomness come in as arguments.
 */
export function step(state: EngineState, event: EngineEvent, now: number, rng: Rng = Math.random): StepResult {
	const ctx = new Ctx(state, now, rng);
	switch (event.type) {
		case "create_room":
			createRoom(ctx, event.connId, event.judge ?? "mock");
			break;
		case "lookup_room":
			lookupRoom(ctx, event.connId, event.code);
			break;
		case "join":
			join(ctx, event);
			break;
		case "choose_avatar":
			chooseAvatar(ctx, event.connId, event.avatarId);
			break;
		case "reconnect":
			reconnect(ctx, event);
			break;
		case "disconnect":
			disconnect(ctx, event.connId);
			break;
		case "start_round":
			startRound(ctx, event.connId);
			break;
		case "play_again":
			playAgain(ctx, event.connId);
			break;
		case "guess_result":
			guessResult(ctx, event);
			break;
		case "guess_failure":
			guessFailure(ctx, event);
			break;
		case "tick":
			tick(ctx);
			break;
	}
	return { state: ctx.state, out: ctx.out, closedRooms: ctx.closedRooms };
}

/** Public room snapshot as broadcast in `room_state` (a copy, safe to serialize). */
export function roomStateMessage(entry: RoomEntry): ServerMessage {
	return { type: "room_state", room: structuredClone(entry.room) };
}

// ---------- internals ----------

/** Copy-on-write helper for one step. */
class Ctx {
	state: EngineState;
	out: Outbound[] = [];
	closedRooms: string[] = [];
	constructor(
		prev: EngineState,
		readonly now: number,
		readonly rng: Rng,
	) {
		this.state = { ...prev, rooms: { ...prev.rooms }, connRooms: { ...prev.connRooms } };
	}
	/** Mutable copy of a room, marked active now. */
	edit(code: string): RoomEntry | undefined {
		const cur = this.state.rooms[code];
		if (!cur) return undefined;
		const copy = structuredClone(cur);
		copy.lastActivityAt = this.now;
		this.state.rooms[code] = copy;
		return copy;
	}
	send(connId: string, message: ServerMessage) {
		this.out.push({ to: { conn: connId }, message });
	}
	error(connId: string, code: ErrorCode, message: string) {
		this.send(connId, { type: "error", code, message });
	}
	broadcast(entry: RoomEntry) {
		this.out.push({ to: { room: entry.room.code }, message: roomStateMessage(entry) });
	}
	token(): string {
		let t = "";
		for (let i = 0; i < 24; i++) t += Math.floor(this.rng() * 36).toString(36);
		return t;
	}
}

function noSpend(): Spend {
	return { calls: 0, failures: 0, totalTokens: 0, estimatedCostUsd: 0 };
}

function newStats(): Room["stats"] {
	return { ...noSpend(), medianLatencyMs: null, peakMoments: [], round: noSpend() };
}

function newRoom(code: string, judge: JudgeKind): Room {
	return {
		code,
		phase: "lobby",
		gameNumber: 1,
		judge,
		players: [],
		round: null,
		roundsPlayed: 0,
		totalRounds: TOTAL_ROUNDS,
		lastResult: null,
		outage: false,
		stats: newStats(),
	};
}

function generateCode(ctx: Ctx): string {
	for (;;) {
		let code = "";
		for (let i = 0; i < ROOM_CODE_LENGTH; i++)
			code += ROOM_CODE_ALPHABET[Math.floor(ctx.rng() * ROOM_CODE_ALPHABET.length)];
		if (!ctx.state.rooms[code]) return code;
	}
}

function isAvatarId(id: string): id is AvatarId {
	return AvatarIdSchema.allows(id);
}

function takenAvatars(room: Room): AvatarId[] {
	return room.players.map((p) => p.avatarId);
}

function createRoom(ctx: Ctx, connId: string, judge: JudgeKind) {
	if (ctx.state.connRooms[connId]) return ctx.error(connId, "bad_state", "already in a room");
	if (Object.keys(ctx.state.rooms).length >= ctx.state.maxRooms)
		return ctx.error(connId, "server_busy", "too many rooms right now");
	const code = generateCode(ctx);
	const token = ctx.token();
	const entry: RoomEntry = {
		room: newRoom(code, judge),
		sessions: { [token]: { kind: "host" } },
		conns: { [connId]: { kind: "host" } },
		lastActivityAt: ctx.now,
		nextPlayerSeq: 1,
		latencies: [],
		usedWords: [],
		festive: {},
		endedAt: null,
		textStreak: {},
	};
	ctx.state.rooms[code] = entry;
	ctx.state.connRooms[connId] = code;
	ctx.send(connId, { type: "room_created", code, token });
	ctx.broadcast(entry);
}

function lookupRoom(ctx: Ctx, connId: string, rawCode: string) {
	const code = rawCode.toUpperCase();
	const entry = ctx.state.rooms[code];
	if (!entry) return ctx.error(connId, "room_not_found", `no room ${code}`);
	sendRoomInfo(ctx, connId, entry);
}

function sendRoomInfo(ctx: Ctx, connId: string, entry: RoomEntry) {
	ctx.send(connId, {
		type: "room_info",
		code: entry.room.code,
		takenAvatarIds: takenAvatars(entry.room),
		full: entry.room.players.length >= MAX_PLAYERS,
	});
}

function join(ctx: Ctx, ev: Extract<EngineEvent, { type: "join" }>) {
	const { connId } = ev;
	if (ctx.state.connRooms[connId]) return ctx.error(connId, "bad_state", "already in a room");
	const code = ev.code.toUpperCase();
	const existing = ctx.state.rooms[code];
	if (!existing) return ctx.error(connId, "room_not_found", `no room ${code}`);
	const name = ev.name.trim();
	if (!PlayerNameSchema.allows(name))
		return ctx.error(connId, "invalid_message", `name must be 1–${NAME_MAX} characters`);
	const same = existing.room.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
	if (same?.connected) return ctx.error(connId, "name_taken", "name already taken");
	if (same) return takeOver(ctx, connId, code, same.id);
	if (!isAvatarId(ev.avatarId)) return ctx.error(connId, "invalid_message", "unknown avatar");
	if (existing.room.players.length >= MAX_PLAYERS) return ctx.error(connId, "room_full", "room is full");
	if (takenAvatars(existing.room).includes(ev.avatarId)) {
		// Follow up with fresh room_info so the client can pick a free avatar and retry.
		ctx.error(connId, "avatar_taken", "avatar already taken");
		return sendRoomInfo(ctx, connId, existing);
	}

	const entry = ctx.edit(code);
	if (!entry) return;
	const playerId = `p${entry.nextPlayerSeq++}`;
	const player: Player = {
		id: playerId,
		name,
		avatarId: ev.avatarId,
		connected: true,
		// Late joiner: watches until the next round starts. Joining during the Countdown still draws this Round.
		waiting: entry.room.phase === "round" && entry.room.round?.status !== "countdown",
		score: 0,
		naughtyCount: 0,
		lastGuess: null,
	};
	entry.room.players.push(player);
	const token = ctx.token();
	entry.sessions[token] = { kind: "player", playerId };
	entry.conns[connId] = { kind: "player", playerId };
	ctx.state.connRooms[connId] = code;
	ctx.send(connId, { type: "joined", playerId, token });
	ctx.broadcast(entry);
}

function chooseAvatar(ctx: Ctx, connId: string, avatarId: string) {
	const code = ctx.state.connRooms[connId];
	const role = code ? ctx.state.rooms[code]?.conns[connId] : undefined;
	if (!code || role?.kind !== "player") return ctx.error(connId, "bad_state", "not a player in a room");
	if (!isAvatarId(avatarId)) return ctx.error(connId, "invalid_message", "unknown avatar");
	const current = ctx.state.rooms[code];
	const me = current?.room.players.find((p) => p.id === role.playerId);
	if (!current || !me) return ctx.error(connId, "bad_state", "not a player in a room");
	if (me.avatarId === avatarId) return;
	if (takenAvatars(current.room).includes(avatarId)) return ctx.error(connId, "avatar_taken", "avatar already taken");
	const entry = ctx.edit(code);
	const player = entry?.room.players.find((p) => p.id === role.playerId);
	if (!entry || !player) return;
	player.avatarId = avatarId;
	ctx.broadcast(entry);
}

/** Bind `connId` to an existing Player with a fresh token (lost session, joined again by name). */
function takeOver(ctx: Ctx, connId: string, code: string, playerId: string) {
	const entry = ctx.edit(code);
	if (!entry) return;
	const token = ctx.token();
	entry.sessions[token] = { kind: "player", playerId };
	bind(ctx, entry, connId, { kind: "player", playerId }, token);
}

/** Reconnect with a stored session token. Unknown room / token → `session_expired` (client falls back). */
function reconnect(ctx: Ctx, ev: Extract<EngineEvent, { type: "reconnect" }>) {
	const { connId, token } = ev;
	if (ctx.state.connRooms[connId]) return ctx.error(connId, "bad_state", "already in a room");
	const code = ev.code.toUpperCase();
	const role = ctx.state.rooms[code]?.sessions[token];
	if (!role) return ctx.error(connId, "session_expired", "session expired");
	const entry = ctx.edit(code);
	if (entry) bind(ctx, entry, connId, role, token);
}

/**
 * Attach a connection to a host / Player role. Any older connection still bound to the same role
 * (a zombie socket) is detached first. Sends `room_created` (host) or `joined` (Player), then room state.
 */
function bind(ctx: Ctx, entry: RoomEntry, connId: string, role: Role, token: string) {
	const code = entry.room.code;
	for (const [other, r] of Object.entries(entry.conns)) {
		const same =
			r.kind === role.kind && (r.kind === "host" || (role.kind === "player" && r.playerId === role.playerId));
		if (!same) continue;
		delete entry.conns[other];
		delete ctx.state.connRooms[other];
	}
	entry.conns[connId] = role;
	ctx.state.connRooms[connId] = code;
	if (role.kind === "host") ctx.send(connId, { type: "room_created", code, token });
	else {
		const player = entry.room.players.find((p) => p.id === role.playerId);
		if (player) player.connected = true;
		ctx.send(connId, { type: "joined", playerId: role.playerId, token });
	}
	ctx.broadcast(entry);
}

function disconnect(ctx: Ctx, connId: string) {
	const code = ctx.state.connRooms[connId];
	delete ctx.state.connRooms[connId];
	if (!code) return;
	const entry = ctx.edit(code);
	if (!entry) return;
	const role = entry.conns[connId];
	delete entry.conns[connId];
	if (role?.kind !== "player") return;
	const player = entry.room.players.find((p) => p.id === role.playerId);
	// Player keeps name, avatar and score so it can reconnect.
	if (player) player.connected = false;
	ctx.broadcast(entry);
}

/** Top-1 word of a judgement. */
export function topWord(probabilities: Record<WordId, number>): { wordId: WordId; probability: number } {
	let best: WordId = WORD_IDS[0] ?? "tree";
	for (const id of WORD_IDS) if ((probabilities[id] ?? 0) > (probabilities[best] ?? 0)) best = id;
	return { wordId: best, probability: clamp01(probabilities[best] ?? 0) };
}

function clamp01(n: number): number {
	return Math.max(0, Math.min(1, n));
}

function median(xs: number[]): number | null {
	if (xs.length === 0) return null;
	const s = [...xs].sort((a, b) => a - b);
	const mid = Math.floor(s.length / 2);
	return s.length % 2 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}

/**
 * Store a Player's newest Jev answer and broadcast it. A "text seen" answer (≥ TEXT_THRESHOLD) never counts and
 * never replaces the last good guess; from the NAUGHTY_STREAK-th in a row on, each bumps the naughty count and emits `naughty`,
 * so a first stroke that merely looks like a letter is ignored quietly. An answer for an earlier round
 * (`ev.round` ≠ current) only updates stats. A counting answer can win the round.
 */
function guessResult(ctx: Ctx, ev: Extract<EngineEvent, { type: "guess_result" }>) {
	const entry = ctx.edit(ev.code);
	const player = entry?.room.players.find((p) => p.id === ev.playerId);
	if (!entry || !player) return;
	const j = ev.judgement;
	const { room } = entry;
	const round = room.round;
	entry.latencies.push(j.latencyMs);
	const cost = j.costUsd ?? j.tokens * JEV_USD_PER_TOKEN;
	if (room.judge !== "mock") {
		const day = utcDay(ctx.now);
		ctx.state.judgeSpend = { day, usd: judgeSpentToday(ctx.state, ctx.now) + cost };
	}
	for (const spend of [room.stats, room.stats.round]) {
		spend.calls++;
		spend.totalTokens += j.tokens;
		spend.estimatedCostUsd += cost;
	}
	room.stats.medianLatencyMs = median(entry.latencies);
	room.outage = false;
	if (round?.pausedRemainingMs != null) {
		// Outage over: resume the timer where it stopped.
		round.endsAt = ctx.now + round.pausedRemainingMs;
		round.pausedRemainingMs = null;
	}
	if (ev.round !== undefined && ev.round !== round?.number) return ctx.broadcast(entry); // stale answer

	const top = topWord(j.probabilities);
	const textSeen = j.textProbability >= TEXT_THRESHOLD;
	const guess = {
		topWordId: top.wordId,
		topProbability: top.probability,
		correctProbability: round ? clamp01(j.probabilities[round.wordId] ?? 0) : 0,
		textProbability: clamp01(j.textProbability),
		festive: j.festive,
		textSeen,
		at: ctx.now,
	};
	const counts = round?.status === "drawing" && !player.waiting;
	if (textSeen) {
		const streak = (entry.textStreak[player.id] ?? 0) + 1;
		entry.textStreak[player.id] = streak;
		if (streak >= NAUGHTY_STREAK) {
			player.naughtyCount++;
			ctx.out.push({ to: { room: room.code }, message: { type: "naughty", playerId: player.id } });
		}
	} else {
		entry.textStreak[player.id] = 0;
		player.lastGuess = guess;
	}
	ctx.out.push({ to: { room: room.code }, message: { type: "guess", playerId: player.id, guess } });
	if (counts && round && !textSeen) {
		entry.festive[player.id] = j.festive;
		if (guess.correctProbability > (round.peaks[player.id] ?? 0)) {
			round.peaks[player.id] = guess.correctProbability;
			recordPeak(room.stats.peakMoments, {
				playerId: player.id,
				wordId: round.wordId,
				probability: guess.correctProbability,
				at: ctx.now,
			});
		}
		if (top.wordId === round.wordId && guess.correctProbability >= WIN_PROBABILITY) endRound(ctx, entry, player.id);
	}
	ctx.broadcast(entry);
}

/** Keep the 5 highest peak-confidence moments of the game, highest first. */
function recordPeak(moments: PeakMoment[], m: PeakMoment) {
	moments.push(m);
	moments.sort((a, b) => b.probability - a.probability);
	moments.splice(5);
}

/** Count a failed call; keep the last good guess. ≥ OUTAGE_FAILURES in a row sets the outage flag. */
function guessFailure(ctx: Ctx, ev: Extract<EngineEvent, { type: "guess_failure" }>) {
	const entry = ctx.edit(ev.code);
	if (!entry) return;
	for (const spend of [entry.room.stats, entry.room.stats.round]) {
		spend.calls++;
		spend.failures++;
	}
	entry.room.outage = ev.consecutiveFailures >= OUTAGE_FAILURES;
	const round = entry.room.round;
	if (entry.room.outage && round?.status === "drawing" && round.pausedRemainingMs === null) {
		round.pausedRemainingMs = Math.max(0, round.endsAt - ctx.now);
	}
	ctx.broadcast(entry);
}

function tick(ctx: Ctx) {
	for (const [code, current] of Object.entries(ctx.state.rooms)) {
		const round = current.room.round;
		if (current.room.phase !== "round" || !round) continue;
		if (round.status === "countdown" && ctx.now >= round.startedAt) {
			const entry = ctx.edit(code);
			if (entry?.room.round) {
				entry.room.round.status = "drawing";
				// Judge already down: the timer starts paused, like any outage mid-Round.
				if (entry.room.outage) entry.room.round.pausedRemainingMs = Math.max(0, entry.room.round.endsAt - ctx.now);
				ctx.broadcast(entry);
			}
		} else if (round.status === "drawing" && round.pausedRemainingMs === null && ctx.now >= round.endsAt) {
			const entry = ctx.edit(code);
			if (entry) {
				endRound(ctx, entry, null);
				ctx.broadcast(entry);
			}
		} else if (round.status === "ended" && current.endedAt !== null && ctx.now - current.endedAt >= ROUND_END_MS) {
			const entry = ctx.edit(code);
			if (entry) {
				entry.room.phase = entry.room.roundsPlayed >= entry.room.totalRounds ? "final" : "results";
				entry.endedAt = null;
				ctx.broadcast(entry);
			}
		}
	}
	for (const [code, entry] of Object.entries(ctx.state.rooms)) {
		if (ctx.now - entry.lastActivityAt < ROOM_IDLE_MS) continue;
		ctx.out.push({ to: { room: code }, message: { type: "error", code: "session_expired", message: "room closed" } });
		for (const connId of Object.keys(entry.conns)) delete ctx.state.connRooms[connId];
		delete ctx.state.rooms[code];
		ctx.closedRooms.push(code);
	}
}

/**
 * Next Word for `entry`'s Room: random among Words not yet played in this pass, preferring ones no Room played
 * recently. A pass that ran out starts over, but never with a Word of the Game in progress (Rounds so far).
 * Records the pick in the Room's pass and the server-wide recent list.
 */
function pickWord(ctx: Ctx, entry: RoomEntry): WordId {
	let fresh = WORD_IDS.filter((id) => !entry.usedWords.includes(id));
	if (fresh.length === 0) {
		const thisGame = entry.usedWords.slice(entry.usedWords.length - entry.room.roundsPlayed);
		entry.usedWords = [...thisGame];
		fresh = WORD_IDS.filter((id) => !thisGame.includes(id));
	}
	const notRecent = fresh.filter((id) => !ctx.state.recentWords.includes(id));
	const pool = notRecent.length > 0 ? notRecent : fresh;
	const wordId = pool[Math.floor(ctx.rng() * pool.length)] ?? fresh[0] ?? WORD_IDS[0] ?? "tree";
	entry.usedWords.push(wordId);
	ctx.state.recentWords = [...ctx.state.recentWords.filter((id) => id !== wordId), wordId].slice(-RECENT_WORDS);
	return wordId;
}

/**
 * Host starts the next round: random unused Word, Countdown, then a fresh 60 s timer, late joiners become drawers,
 * per-round guesses / naughty counts reset. Allowed from lobby or results while rounds remain.
 */
function startRound(ctx: Ctx, connId: string) {
	const code = ctx.state.connRooms[connId];
	const current = code ? ctx.state.rooms[code] : undefined;
	if (!code || current?.conns[connId]?.kind !== "host") return ctx.error(connId, "not_host", "only the host can start");
	const { room } = current;
	if (room.phase !== "lobby" && room.phase !== "results")
		return ctx.error(connId, "bad_state", "a round is already running or the game is over");
	if (room.roundsPlayed >= room.totalRounds) return ctx.error(connId, "bad_state", "game is over");
	if (!room.players.some((p) => p.connected)) return ctx.error(connId, "bad_state", "no players connected");
	// Judge budget spent: a Game already under way finishes, a new one waits for the next UTC day (ADR-0008).
	const limit = ctx.state.judgeDailyUsd;
	if (
		room.roundsPlayed === 0 &&
		room.judge !== "mock" &&
		limit !== null &&
		judgeSpentToday(ctx.state, ctx.now) >= limit
	)
		return ctx.error(connId, "santa_asleep", "the Judge budget for today is spent");
	const entry = ctx.edit(code);
	if (!entry) return;
	const wordId = pickWord(ctx, entry);
	entry.festive = {};
	entry.endedAt = null;
	entry.textStreak = {};
	for (const p of entry.room.players) {
		p.waiting = false;
		p.lastGuess = null;
		p.naughtyCount = 0;
	}
	entry.room.stats.round = noSpend();
	entry.room.phase = "round";
	entry.room.round = {
		number: entry.room.roundsPlayed + 1,
		wordId,
		status: ctx.state.countdownMs > 0 ? "countdown" : "drawing",
		startedAt: ctx.now + ctx.state.countdownMs,
		endsAt: ctx.now + ctx.state.countdownMs + ROUND_MS,
		pausedRemainingMs: null,
		winnerId: null,
		peaks: {},
	};
	ctx.broadcast(entry);
}

/**
 * Host starts a new Game after the last round: same Room and Players (names, Avatars, sessions kept, disconnected
 * ones too), scores / round state / stats reset, back to the lobby. Words played stay used so the next Game
 * draws fresh ones.
 */
function playAgain(ctx: Ctx, connId: string) {
	const code = ctx.state.connRooms[connId];
	const current = code ? ctx.state.rooms[code] : undefined;
	if (!code || current?.conns[connId]?.kind !== "host")
		return ctx.error(connId, "not_host", "only the host can play again");
	if (current.room.phase !== "final") return ctx.error(connId, "bad_state", "the game is not over yet");
	const entry = ctx.edit(code);
	if (!entry) return;
	const { room } = entry;
	room.phase = "lobby";
	room.gameNumber++;
	room.round = null;
	room.roundsPlayed = 0;
	room.lastResult = null;
	room.outage = false;
	room.stats = newStats();
	entry.latencies = [];
	entry.festive = {};
	entry.endedAt = null;
	entry.textStreak = {};
	for (const p of room.players) {
		p.score = 0;
		p.waiting = false;
		p.lastGuess = null;
		p.naughtyCount = 0;
	}
	ctx.broadcast(entry);
}

/**
 * End the drawing phase (winner or timeout = "Jev wins"). Ranks Players: winner first, then by highest
 * correct-Word probability reached (Players who never scored above 0 don't place). Awards 3/2/1 points.
 * Caller broadcasts.
 */
function endRound(ctx: Ctx, entry: RoomEntry, winnerId: string | null) {
	const { room } = entry;
	const round = room.round;
	if (round?.status !== "drawing") return;
	round.status = "ended";
	round.winnerId = winnerId;
	round.pausedRemainingMs = null;
	entry.endedAt = ctx.now;
	const peak = (id: string) => round.peaks[id] ?? 0;
	const ranked = room.players
		.filter((p) => !p.waiting && (p.id === winnerId || peak(p.id) > 0))
		.sort((a, b) => (a.id === winnerId ? -1 : b.id === winnerId ? 1 : peak(b.id) - peak(a.id)));
	const placements: RoundResult["placements"] = ranked.slice(0, PLACE_POINTS.length).map((p, i) => {
		const points = PLACE_POINTS[i] ?? 0;
		p.score += points;
		return { playerId: p.id, place: (i + 1) as 1 | 2 | 3, points, peakProbability: peak(p.id) };
	});
	room.roundsPlayed++;
	room.lastResult = {
		number: round.number,
		wordId: round.wordId,
		winnerId,
		jevWins: winnerId === null,
		placements,
		festive: { ...entry.festive },
		naughtyCounts: Object.fromEntries(room.players.map((p) => [p.id, p.naughtyCount])),
	};
}
