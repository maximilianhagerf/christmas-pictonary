/**
 * Websocket client. Connects to the server at `WS_PATH`, validates every incoming text frame with
 * `parseServerMessage` (arktype) and drops invalid ones. Binary frames are passed through untouched.
 */
import { type ClientMessage, parseServerMessage, type ServerMessage, WS_PATH } from "@xmas/shared";
import { useCallback, useEffect, useRef, useState } from "react";

/** Connection state of a game socket. */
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

/**
 * React hook owning one websocket for the lifetime of the component.
 * Returns `send` (JSON), `sendBinary` (snapshot frames), both no-op while not open, and the connection `status`.
 */
export function useGameSocket(handlers: SocketHandlers): {
	send: (msg: ClientMessage) => void;
	sendBinary: (data: Blob | BufferSource) => void;
	status: SocketStatus;
} {
	const [status, setStatus] = useState<SocketStatus>("connecting");
	const wsRef = useRef<WebSocket | null>(null);
	const handlersRef = useRef(handlers);
	handlersRef.current = handlers;

	const send = useCallback((msg: ClientMessage) => {
		const ws = wsRef.current;
		if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
	}, []);

	/** Send a binary frame (Player snapshot JPEG). No-op while not open. */
	const sendBinary = useCallback((data: Blob | BufferSource) => {
		const ws = wsRef.current;
		if (ws && ws.readyState === WebSocket.OPEN) ws.send(data);
	}, []);

	useEffect(() => {
		const ws = new WebSocket(wsUrl());
		ws.binaryType = "arraybuffer";
		wsRef.current = ws;
		setStatus("connecting");
		ws.onopen = () => {
			setStatus("open");
			handlersRef.current.onOpen?.((msg) => ws.send(JSON.stringify(msg)));
		};
		ws.onclose = () => setStatus("closed");
		ws.onmessage = (ev) => {
			if (typeof ev.data !== "string") {
				handlersRef.current.onBinary?.(ev.data as ArrayBuffer);
				return;
			}
			const parsed = parseServerMessage(ev.data);
			if (!parsed.ok) {
				console.warn("invalid server message", parsed.error);
				return;
			}
			handlersRef.current.onMessage?.(parsed.value);
		};
		return () => {
			ws.onopen = ws.onclose = ws.onmessage = null;
			ws.close();
			if (wsRef.current === ws) wsRef.current = null;
		};
	}, []);

	return { send, sendBinary, status };
}
