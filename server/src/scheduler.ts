/**
 * Guess scheduler: turns a stream of Player snapshots into Jev calls.
 *
 * - At most one Jev call in flight per Player. While one is in flight, only the newest
 *   pending snapshot is kept (older ones are dropped).
 * - Each call times out after {@link GUESS_TIMEOUT_MS}; a timed-out call is dropped, never retried
 *   (the next lift is the retry).
 * - On HTTP 429/529 the whole room backs off for {@link BACKOFF_MS}.
 * - Consecutive failures are counted per room and reported via `onFailure`; a success resets the count.
 * - Every call is logged (room, player, status, latency, tokens).
 * - Each snapshot may carry a tag (the round number) that is handed back with its result, so the engine can
 *   ignore answers for a round that already ended.
 */
import { type JevClient, JevError, type JevJudgement } from "./jev";

/** Per-call timeout. */
export const GUESS_TIMEOUT_MS = 4000;
/** Room back-off after a 429/529. */
export const BACKOFF_MS = 1000;

/** Timer functions; inject fakes in tests. */
export interface Timers {
	setTimeout(fn: () => void, ms: number): unknown;
	clearTimeout(handle: unknown): void;
	now(): number;
}

/** One logged Jev call. `status`: "ok", "timeout", or the HTTP status / "error". */
export interface JevCallLog {
	room: string;
	playerId: string;
	status: string;
	latencyMs: number;
	tokens: number;
}

export interface SchedulerOptions {
	jev: JevClient;
	/** A call succeeded. `tag`: the value passed to `submit` with this snapshot. */
	onResult(room: string, playerId: string, judgement: JevJudgement, tag?: number): void;
	/** A call failed or timed out. `consecutiveFailures` counts room-wide failures in a row. */
	onFailure(room: string, playerId: string, consecutiveFailures: number): void;
	timers?: Timers;
	log?: (entry: JevCallLog) => void;
	timeoutMs?: number;
	backoffMs?: number;
}

type Snapshot = { jpeg: Uint8Array; tag?: number };
type PlayerSlot = { inFlight: boolean; pending: Snapshot | null };
type RoomSlot = { failures: number; backoffUntil: number; backoffTimer: unknown; players: Map<string, PlayerSlot> };

const realTimers: Timers = {
	setTimeout: (fn, ms) => setTimeout(fn, ms),
	clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
	now: () => Date.now(),
};

/** Schedules Jev calls per Player with the rules above. */
export class GuessScheduler {
	private rooms = new Map<string, RoomSlot>();
	private timers: Timers;
	private timeoutMs: number;
	private backoffMs: number;
	private log: (entry: JevCallLog) => void;

	constructor(private opts: SchedulerOptions) {
		this.timers = opts.timers ?? realTimers;
		this.timeoutMs = opts.timeoutMs ?? GUESS_TIMEOUT_MS;
		this.backoffMs = opts.backoffMs ?? BACKOFF_MS;
		this.log = opts.log ?? ((e) => console.log(JSON.stringify({ jev: e })));
	}

	/**
	 * Queue a snapshot for a Player. Starts a call now if the Player is idle and the room is not backing off.
	 * `tag` (e.g. round number) is passed back to `onResult`.
	 */
	submit(room: string, playerId: string, jpeg: Uint8Array, tag?: number): void {
		const r = this.room(room);
		let p = r.players.get(playerId);
		if (!p) {
			p = { inFlight: false, pending: null };
			r.players.set(playerId, p);
		}
		p.pending = { jpeg, tag };
		this.drain(room, playerId);
	}

	/** Number of calls currently in flight for a Player (0 or 1). */
	inFlight(room: string, playerId: string): number {
		return this.rooms.get(room)?.players.get(playerId)?.inFlight ? 1 : 0;
	}

	/** Forget a Player's pending snapshot (e.g. on disconnect). An in-flight call still reports. */
	dropPending(room: string, playerId: string): void {
		const p = this.rooms.get(room)?.players.get(playerId);
		if (p) p.pending = null;
	}

	/** Forget a closed room entirely. */
	removeRoom(room: string): void {
		const r = this.rooms.get(room);
		if (r?.backoffTimer !== undefined) this.timers.clearTimeout(r.backoffTimer);
		this.rooms.delete(room);
	}

	private room(code: string): RoomSlot {
		let r = this.rooms.get(code);
		if (!r) {
			r = { failures: 0, backoffUntil: 0, backoffTimer: undefined, players: new Map() };
			this.rooms.set(code, r);
		}
		return r;
	}

	private drain(room: string, playerId: string) {
		const r = this.rooms.get(room);
		const p = r?.players.get(playerId);
		if (!r || !p || p.inFlight || !p.pending) return;
		if (this.timers.now() < r.backoffUntil) return; // backoff timer drains later
		const snap = p.pending;
		p.pending = null;
		p.inFlight = true;
		this.call(room, playerId, r, p, snap);
	}

	private call(room: string, playerId: string, r: RoomSlot, p: PlayerSlot, { jpeg, tag }: Snapshot) {
		const started = this.timers.now();
		const ctrl = new AbortController();
		let settled = false;
		const finish = (judgement: JevJudgement | null, status: string, httpStatus?: number) => {
			if (settled) return;
			settled = true;
			this.timers.clearTimeout(timer);
			p.inFlight = false;
			this.log({
				room,
				playerId,
				status,
				latencyMs: judgement?.latencyMs ?? this.timers.now() - started,
				tokens: judgement?.tokens ?? 0,
			});
			if (this.rooms.get(room) !== r) return; // room removed meanwhile
			if (judgement) {
				r.failures = 0;
				this.opts.onResult(room, playerId, judgement, tag);
			} else {
				r.failures++;
				if (httpStatus === 429 || httpStatus === 529) this.backoff(room, r);
				this.opts.onFailure(room, playerId, r.failures);
			}
			this.drain(room, playerId);
		};
		const timer = this.timers.setTimeout(() => {
			ctrl.abort(new Error("Jev timeout"));
			finish(null, "timeout");
		}, this.timeoutMs);
		this.opts.jev.judge(jpeg, { signal: ctrl.signal }).then(
			(j) => finish(j, "ok"),
			(err: unknown) => {
				const status = err instanceof JevError ? err.status : undefined;
				finish(null, status !== undefined ? String(status) : "error", status);
			},
		);
	}

	private backoff(room: string, r: RoomSlot) {
		r.backoffUntil = this.timers.now() + this.backoffMs;
		if (r.backoffTimer !== undefined) this.timers.clearTimeout(r.backoffTimer);
		r.backoffTimer = this.timers.setTimeout(() => {
			r.backoffTimer = undefined;
			for (const id of r.players.keys()) this.drain(room, id);
		}, this.backoffMs);
	}
}
