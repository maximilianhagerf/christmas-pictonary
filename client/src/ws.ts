/**
 * Websocket client. Connects to the server at `WS_PATH`, validates every incoming text frame with
 * `parseServerMessage` (arktype) and drops invalid ones. Binary frames are passed through untouched.
 */
import {
	type ClientMessage,
	PING_INTERVAL_MS,
	PONG_TIMEOUT_MS,
	parseServerMessage,
	type ServerMessage,
	WS_PATH,
} from "@xmas/shared";
import { useCallback, useEffect, useRef, useState } from "react";

/** Connection state of a game socket. `closed` = waiting to retry. */
export type SocketStatus = "connecting" | "open" | "closed";

/** Absolute websocket URL for the current page (ws:// or wss://, same host). */
export function wsUrl(): string {
	const proto = location.protocol === "https:" ? "wss:" : "ws:";
	return `${proto}//${location.host}${WS_PATH}`;
}

/** Handlers for a game socket. Latest handlers are always used (no need to memoize). */
export interface SocketHandlers {
	/** Called once per (re)open. Good place to send the first message. */
	onOpen?: (send: (msg: ClientMessage) => void) => void;
	/** Called for every valid server JSON message. */
	onMessage?: (msg: ServerMessage) => void;
	/** Called for every binary frame. */
	onBinary?: (data: ArrayBuffer) => void;
}

/** Reconnect delays in ms; the last one repeats forever. */
const BACKOFF_MS = [500, 1000, 2000, 5000];

/**
 * React hook owning the game websocket for the lifetime of the component. Never gives up:
 * - On close it reconnects with backoff (`BACKOFF_MS`), and at once when the page becomes visible again or the
 *   device goes back online (phone unlocked, wifi back).
 * - Heartbeat: `ping` every `PING_INTERVAL_MS`; no message within `PONG_TIMEOUT_MS` → the socket is treated as dead
 *   (wifi handoffs leave sockets open but silent) and replaced.
 * `onOpen` runs on every (re)open: send `reconnect` there when a session exists.
 * Every unexpected close is logged (`console.info`: code, reason, clean, ms open) so a reconnect loop shows its cause.
 * Returns `send` (JSON), `sendBinary` (snapshot frames), both no-op while not open, the connection `status`, and
 * `reconnect()` to retry now (the "Reconnect" button).
 */
export function useGameSocket(handlers: SocketHandlers): {
	send: (msg: ClientMessage) => void;
	sendBinary: (data: Blob | BufferSource) => void;
	status: SocketStatus;
	reconnect: () => void;
} {
	const [status, setStatus] = useState<SocketStatus>("connecting");
	const wsRef = useRef<WebSocket | null>(null);
	const handlersRef = useRef(handlers);
	handlersRef.current = handlers;
	const reconnectRef = useRef<() => void>(() => {});

	const send = useCallback((msg: ClientMessage) => {
		const ws = wsRef.current;
		if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
	}, []);

	/** Send a binary frame (Player snapshot JPEG). No-op while not open. */
	const sendBinary = useCallback((data: Blob | BufferSource) => {
		const ws = wsRef.current;
		if (ws && ws.readyState === WebSocket.OPEN) ws.send(data);
	}, []);

	const reconnect = useCallback(() => reconnectRef.current(), []);

	useEffect(() => {
		let disposed = false;
		let attempt = 0;
		let retryTimer: ReturnType<typeof setTimeout> | undefined;
		let pingTimer: ReturnType<typeof setInterval> | undefined;
		let deadTimer: ReturnType<typeof setTimeout> | undefined;

		const stopTimers = () => {
			clearTimeout(retryTimer);
			clearInterval(pingTimer);
			clearTimeout(deadTimer);
		};

		/** Detach and close the current socket without triggering a retry from its close event. */
		const drop = () => {
			const ws = wsRef.current;
			wsRef.current = null;
			if (!ws) return;
			ws.onopen = ws.onclose = ws.onmessage = ws.onerror = null;
			if (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN) ws.close();
		};

		const scheduleRetry = () => {
			if (disposed) return;
			setStatus("closed");
			const delay = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)] ?? 5000;
			attempt++;
			clearTimeout(retryTimer);
			retryTimer = setTimeout(open, delay);
		};

		/** Send `ping`; no answer within `PONG_TIMEOUT_MS` → replace the socket. */
		const probe = () => {
			const ws = wsRef.current;
			if (!ws || ws.readyState !== WebSocket.OPEN) return;
			ws.send(JSON.stringify({ type: "ping" } satisfies ClientMessage));
			clearTimeout(deadTimer);
			deadTimer = setTimeout(() => {
				if (wsRef.current !== ws) return;
				console.info("ws dead: no reply to ping", { timeoutMs: PONG_TIMEOUT_MS });
				stopTimers();
				drop();
				scheduleRetry();
			}, PONG_TIMEOUT_MS);
		};

		/** Any inbound traffic proves the socket alive. */
		const alive = () => clearTimeout(deadTimer);

		const open = () => {
			if (disposed) return;
			stopTimers();
			drop();
			setStatus("connecting");
			const ws = new WebSocket(wsUrl());
			ws.binaryType = "arraybuffer";
			let openedAt: number | null = null;
			wsRef.current = ws;
			ws.onopen = () => {
				openedAt = Date.now();
				attempt = 0;
				setStatus("open");
				pingTimer = setInterval(probe, PING_INTERVAL_MS);
				handlersRef.current.onOpen?.((msg) => ws.send(JSON.stringify(msg)));
			};
			ws.onclose = (ev) => {
				if (wsRef.current !== ws) return;
				const openMs = openedAt === null ? null : Date.now() - openedAt;
				console.info("ws closed", { code: ev.code, reason: ev.reason, wasClean: ev.wasClean, openMs });
				stopTimers();
				wsRef.current = null;
				scheduleRetry();
			};
			ws.onmessage = (ev) => {
				alive();
				if (typeof ev.data !== "string") {
					handlersRef.current.onBinary?.(ev.data as ArrayBuffer);
					return;
				}
				const parsed = parseServerMessage(ev.data);
				if (!parsed.ok) {
					console.warn("invalid server message", parsed.error);
					return;
				}
				if (parsed.value.type === "pong") return;
				handlersRef.current.onMessage?.(parsed.value);
			};
		};

		/** Page visible again / back online: probe an open socket, else retry now. */
		const retryNow = () => {
			const ws = wsRef.current;
			if (ws && ws.readyState === WebSocket.OPEN) return probe();
			attempt = 0;
			open();
		};
		reconnectRef.current = () => {
			attempt = 0;
			open();
		};
		const onVisible = () => {
			if (document.visibilityState === "visible") retryNow();
		};
		document.addEventListener("visibilitychange", onVisible);
		window.addEventListener("online", retryNow);

		open();
		return () => {
			disposed = true;
			document.removeEventListener("visibilitychange", onVisible);
			window.removeEventListener("online", retryNow);
			stopTimers();
			drop();
		};
	}, []);

	return { send, sendBinary, status, reconnect };
}
