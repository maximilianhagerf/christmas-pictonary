/**
 * Bun.serve app: static client (client/dist) + websocket at `/ws`, wired to the room engine and guess scheduler.
 *
 * Topics: `room:<code>` = every connection in a room (JSON state/events),
 * `screen:<code>` = the room's Screen only (binary snapshot frames).
 * The latest Snapshot per Player of the current round is kept so a reconnecting Screen gets every drawing back
 * and a reconnecting Player gets their canvas back. `ping` is answered with `pong` here (no engine step).
 * Abuse guards: the websocket only opens from our own origin (or `allowedOrigins`), one IP may create
 * `roomsPerIpPerHour` Rooms, and pages carry security headers. `index.html` gets link-preview tags per path (`meta.ts`). `/health` reports counts, never codes or names.
 */
import { join } from "node:path";
import {
	type ClientMessage,
	encodeSnapshotFrame,
	isJpeg,
	MAX_SNAPSHOT_BYTES,
	parseClientMessage,
	type ServerMessage,
	WS_PATH,
} from "@xmas/shared";
import type { Server, ServerWebSocket } from "bun";
import { type EngineEvent, type EngineState, initialState, judgeSpentToday, roomCounts, step } from "./engine";
import type { JevClient, JudgeKind } from "./jev";
import { requestOrigin, withPreviewTags } from "./meta";
import { GuessScheduler, type SchedulerOptions } from "./scheduler";

/** Per-socket data. `room` is set once the socket created or joined a room; `ip`: the client's address. */
type ConnData = { connId: string; room: string | null; ip: string };

export interface AppOptions {
	/** Port; 0 = random (tests). */
	port: number;
	jev: JevClient;
	/** Which Judge `jev` is (shown to the host in the spend panel). Default `mock`. */
	judge?: JudgeKind;
	/** Built client directory. Default `client/dist`. */
	distDir?: string;
	/** Engine tick interval (round timer, results transition, idle cleanup). Default 250 ms. */
	tickMs?: number;
	/** Countdown before each Round's drawing. Default COUNTDOWN_MS; tests shorten it. */
	countdownMs?: number;
	/** Passed to the scheduler (timeouts, logging). */
	scheduler?: Partial<Pick<SchedulerOptions, "log" | "timeoutMs" | "backoffMs" | "timers">>;
	/** Most Rooms alive at once. Default: no limit. */
	maxRooms?: number;
	/** Judge budget, USD per UTC day (ADR-0008). Default: no limit. */
	judgeDailyUsd?: number | null;
	/** Rooms one IP may create per hour. Default: no limit. */
	roomsPerIpPerHour?: number;
	/** Origins besides our own that may open the websocket (e.g. `https://example.com`). */
	allowedOrigins?: readonly string[];
	/** Origin for link-preview URLs (e.g. `https://xmas.hagerf.se`). Default: the request's own. */
	publicOrigin?: string;
}

const HOUR_MS = 60 * 60 * 1000;

/**
 * Headers on every page and file. `blob:` images are drawings; the QR scanner runs in a `blob:` worker;
 * `frame-ancestors 'none'` stops other sites framing the game; the camera is for the QR scan only. No `unsafe-eval`:
 * arktype probes `Function()`, gets refused (one console error) and validates without compiling, as designed.
 */
const SECURITY_HEADERS: Record<string, string> = {
	"content-security-policy": [
		"default-src 'self'",
		"img-src 'self' blob: data:",
		"media-src 'self' blob:",
		"connect-src 'self' ws: wss:",
		"worker-src 'self' blob:",
		"style-src 'self' 'unsafe-inline'",
		"frame-ancestors 'none'",
		"base-uri 'self'",
		"form-action 'self'",
	].join("; "),
	"x-content-type-options": "nosniff",
	"referrer-policy": "no-referrer",
	"permissions-policy": "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
};

/** The client's IP: Cloudflare's `CF-Connecting-IP` when we sit behind it, else the socket's address. */
function clientIp(req: Request, srv: Server<ConnData>): string {
	return req.headers.get("cf-connecting-ip") ?? srv.requestIP(req)?.address ?? "unknown";
}

/** A websocket may open from our own origin (same host as the request), an allowed one, or no browser at all. */
function originAllowed(req: Request, allowed: readonly string[]): boolean {
	const origin = req.headers.get("origin");
	if (!origin) return true; // not a browser; any script can fake Origin anyway, the other limits cover it
	if (allowed.includes(origin)) return true;
	try {
		return new URL(origin).host === req.headers.get("host");
	} catch {
		return false;
	}
}

const PLACEHOLDER = `<!doctype html><html><head><meta charset="utf-8"><title>Pic-ho-ho-nary</title></head>
<body style="font-family:sans-serif;text-align:center;padding:4rem;background:#14532d;color:white">
<h1>🎄 Pic-ho-ho-nary</h1><p>Server up. Client not built yet (run <code>bun run build</code>, or use the Vite dev server).</p></body></html>`;

const roomTopic = (code: string) => `room:${code}`;
const screenTopic = (code: string) => `screen:${code}`;

/** Start the server. Returns the Bun server plus `stop()` that also clears the tick interval. */
export function startServer(opts: AppOptions) {
	const dist = opts.distDir ?? join(import.meta.dir, "../../client/dist");
	let state: EngineState = initialState({
		countdownMs: opts.countdownMs,
		maxRooms: opts.maxRooms,
		judgeDailyUsd: opts.judgeDailyUsd,
	});
	/** IP → times it created a Room in the last hour. */
	const roomsByIp = new Map<string, number[]>();

	/** Record a Room creation for `ip`; false if it is over `roomsPerIpPerHour`. */
	function mayCreateRoom(ip: string, now: number): boolean {
		const limit = opts.roomsPerIpPerHour;
		if (limit === undefined) return true;
		const recent = (roomsByIp.get(ip) ?? []).filter((t) => now - t < HOUR_MS);
		if (recent.length >= limit) {
			roomsByIp.set(ip, recent);
			return false;
		}
		roomsByIp.set(ip, [...recent, now]);
		return true;
	}
	const sockets = new Map<string, ServerWebSocket<ConnData>>();
	let connSeq = 0;
	/** Room code → latest Snapshot per playerId for one Round (`roundKey`: Game and Round, so Play again starts clean). */
	const latest = new Map<string, { round: string; byPlayer: Map<string, Uint8Array> }>();
	/** Identifies a Round across Games: Round numbers restart at 1 on Play again. */
	const roundKey = (room: { gameNumber: number; round: { number: number } | null }) =>
		room.round ? `${room.gameNumber}:${room.round.number}` : null;

	function sendTo(ws: ServerWebSocket<ConnData>, message: ServerMessage) {
		ws.send(JSON.stringify(message));
	}

	/** Run one engine step and deliver its output. */
	function dispatch(event: EngineEvent) {
		const r = step(state, event, Date.now());
		state = r.state;
		for (const [connId, ws] of sockets) {
			const code = state.connRooms[connId];
			// Detached by a newer connection for the same role (reconnect): drop the zombie socket.
			if (!code && ws.data.room && !r.closedRooms.includes(ws.data.room)) {
				ws.unsubscribe(roomTopic(ws.data.room));
				ws.unsubscribe(screenTopic(ws.data.room));
				ws.data.room = null;
				ws.close(4000, "replaced");
				continue;
			}
			// Subscribe sockets that just entered a room.
			if (!code || ws.data.room === code) continue;
			ws.data.room = code;
			ws.subscribe(roomTopic(code));
			if (state.rooms[code]?.conns[connId]?.kind === "host") ws.subscribe(screenTopic(code));
		}
		for (const o of r.out) {
			if ("conn" in o.to) {
				const ws = sockets.get(o.to.conn);
				if (ws) sendTo(ws, o.message);
			} else server.publish(roomTopic(o.to.room), JSON.stringify(o.message));
		}
		for (const code of r.closedRooms) {
			scheduler.removeRoom(code);
			latest.delete(code);
			for (const ws of sockets.values()) {
				if (ws.data.room !== code) continue;
				ws.unsubscribe(roomTopic(code));
				ws.unsubscribe(screenTopic(code));
				ws.data.room = null;
			}
		}
	}

	const scheduler = new GuessScheduler({
		jev: opts.jev,
		...opts.scheduler,
		onResult: (code, playerId, judgement, round) =>
			dispatch({ type: "guess_result", code, playerId, judgement, round }),
		onFailure: (code, playerId, consecutiveFailures) =>
			dispatch({ type: "guess_failure", code, playerId, consecutiveFailures }),
	});

	function onText(ws: ServerWebSocket<ConnData>, raw: string) {
		const parsed = parseClientMessage(raw);
		if (!parsed.ok) return sendTo(ws, { type: "error", code: "invalid_message", message: parsed.error });
		const msg: ClientMessage = parsed.value;
		const connId = ws.data.connId;
		switch (msg.type) {
			case "create_room":
				if (!mayCreateRoom(ws.data.ip, Date.now()))
					return sendTo(ws, { type: "error", code: "rate_limited", message: "too many new rooms, try later" });
				return dispatch({ type: "create_room", connId, judge: opts.judge });
			case "lookup_room":
				return dispatch({ type: "lookup_room", connId, code: msg.code });
			case "join":
				dispatch({ type: "join", connId, code: msg.code, name: msg.name, avatarId: msg.avatarId });
				return replaySnapshots(ws); // name take-over restores the canvas
			case "choose_avatar":
				return dispatch({ type: "choose_avatar", connId, avatarId: msg.avatarId });
			case "reconnect":
				dispatch({ type: "reconnect", connId, code: msg.code, token: msg.token });
				return replaySnapshots(ws);
			case "ping":
				return sendTo(ws, { type: "pong" });
			case "start_round":
				return dispatch({ type: "start_round", connId });
			case "play_again":
				return dispatch({ type: "play_again", connId });
		}
	}

	/** After a (re)bind: Screen gets every Player's latest Snapshot, a drawing Player gets their own. */
	function replaySnapshots(ws: ServerWebSocket<ConnData>) {
		const code = ws.data.room;
		const entry = code ? state.rooms[code] : undefined;
		const role = entry?.conns[ws.data.connId];
		const cached = code ? latest.get(code) : undefined;
		if (!entry || !role || !cached || cached.round !== roundKey(entry.room)) return;
		for (const [playerId, jpeg] of cached.byPlayer) {
			if (role.kind === "player" && (role.playerId !== playerId || entry.room.phase !== "round")) continue;
			ws.send(encodeSnapshotFrame(playerId, jpeg));
		}
	}

	/** Player snapshot: forward to the room's Screen and queue a Jev guess. */
	function onSnapshot(ws: ServerWebSocket<ConnData>, bytes: Uint8Array) {
		const code = ws.data.room;
		const role = code ? state.rooms[code]?.conns[ws.data.connId] : undefined;
		if (!code || role?.kind !== "player")
			return sendTo(ws, { type: "error", code: "bad_state", message: "snapshots need a joined Player" });
		const room = state.rooms[code]?.room;
		const me = room?.players.find((p) => p.id === role.playerId);
		if (room?.phase !== "round" || room.round?.status !== "drawing" || me?.waiting) return; // drawing closed: drop
		if (!isJpeg(bytes) || bytes.length > MAX_SNAPSHOT_BYTES)
			return sendTo(ws, { type: "error", code: "invalid_message", message: "snapshot must be a JPEG ≤ 512 KB" });
		const jpeg = new Uint8Array(bytes); // own copy; Bun may reuse the buffer
		let cached = latest.get(code);
		const key = `${room.gameNumber}:${room.round.number}`;
		if (cached?.round !== key) {
			cached = { round: key, byPlayer: new Map() };
			latest.set(code, cached);
		}
		cached.byPlayer.set(role.playerId, jpeg);
		server.publish(screenTopic(code), encodeSnapshotFrame(role.playerId, jpeg));
		scheduler.submit(code, role.playerId, jpeg, room.round.number);
	}

	/** Built `index.html`, read once (null until it exists). */
	let indexHtml: string | null = null;

	async function serveStatic(req: Request, pathname: string): Promise<Response> {
		const safe = pathname.replace(/\.\.+/g, "");
		const file = Bun.file(join(dist, safe === "/" ? "index.html" : safe));
		if (safe !== "/" && safe !== "/index.html" && (await file.exists()))
			return new Response(file, { headers: SECURITY_HEADERS });
		// SPA fallback, with link-preview tags for this path (meta.ts)
		if (indexHtml === null) {
			const index = Bun.file(join(dist, "index.html"));
			if (await index.exists()) indexHtml = await index.text();
		}
		if (indexHtml !== null)
			return new Response(withPreviewTags(indexHtml, safe, requestOrigin(req, opts.publicOrigin)), {
				headers: { ...SECURITY_HEADERS, "content-type": "text/html; charset=utf-8" },
			});
		return new Response(PLACEHOLDER, {
			headers: { ...SECURITY_HEADERS, "content-type": "text/html; charset=utf-8" },
		});
	}

	/** Counts only (no codes, names or IPs): safe to be public. */
	function health(): Response {
		const now = Date.now();
		return Response.json({
			ok: true,
			...roomCounts(state),
			judgeSpentTodayUsd: Math.round(judgeSpentToday(state, now) * 10_000) / 10_000,
		});
	}

	const server: Server<ConnData> = Bun.serve<ConnData>({
		port: opts.port,
		fetch(req, srv) {
			const url = new URL(req.url);
			if (url.pathname === WS_PATH) {
				if (!originAllowed(req, opts.allowedOrigins ?? [])) return new Response("Forbidden", { status: 403 });
				const data = { connId: `c${++connSeq}`, room: null, ip: clientIp(req, srv) };
				if (srv.upgrade(req, { data })) return;
				return new Response("Upgrade failed", { status: 400 });
			}
			if (url.pathname === "/health") return health();
			return serveStatic(req, url.pathname);
		},
		websocket: {
			maxPayloadLength: MAX_SNAPSHOT_BYTES + 1024,
			open(ws) {
				sockets.set(ws.data.connId, ws);
			},
			message(ws, message) {
				if (typeof message === "string") onText(ws, message);
				else onSnapshot(ws, message);
			},
			close(ws) {
				sockets.delete(ws.data.connId);
				const code = ws.data.room;
				const role = code ? state.rooms[code]?.conns[ws.data.connId] : undefined;
				if (code && role?.kind === "player") scheduler.dropPending(code, role.playerId);
				dispatch({ type: "disconnect", connId: ws.data.connId });
			},
		},
	});

	const tick = setInterval(() => dispatch({ type: "tick" }), opts.tickMs ?? 250);

	return {
		server,
		/** Current engine state (read-only use). */
		get state() {
			return state;
		},
		stop() {
			clearInterval(tick);
			server.stop(true);
		},
	};
}
