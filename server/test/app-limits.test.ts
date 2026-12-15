import { afterEach, expect, test } from "bun:test";
import { parseServerMessage, type ServerMessage, WS_PATH } from "@xmas/shared";
import { startServer } from "../src/app";
import { createMockJev } from "../src/jev";

let stop: (() => void) | undefined;
afterEach(() => stop?.());

function app(opts: Partial<Parameters<typeof startServer>[0]> = {}) {
	const a = startServer({ port: 0, countdownMs: 0, jev: createMockJev({ latencyMs: [0, 0] }), ...opts });
	stop = a.stop;
	return a.server.port as number;
}

/** Open a socket with extra headers; resolves with the first server message after sending `msg`. */
async function firstReply(port: number, headers: Record<string, string>, msg: object): Promise<ServerMessage> {
	const ws = new WebSocket(`ws://localhost:${port}${WS_PATH}`, { headers } as never);
	await new Promise((r, j) => {
		ws.onopen = r;
		ws.onerror = j;
	});
	const reply = new Promise<ServerMessage>((r) => {
		ws.onmessage = (e) => {
			const p = parseServerMessage(String(e.data));
			if (p.ok) r(p.value);
		};
	});
	ws.send(JSON.stringify(msg));
	const m = await reply;
	ws.close();
	return m;
}

/** Whether a websocket carrying `origin` opens. */
async function opens(port: number, origin: string): Promise<boolean> {
	const ws = new WebSocket(`ws://localhost:${port}${WS_PATH}`, { headers: { Origin: origin } } as never);
	const ok = await new Promise<boolean>((r) => {
		ws.onopen = () => r(true);
		ws.onerror = () => r(false);
		ws.onclose = () => r(false);
	});
	ws.close();
	return ok;
}

test("websocket from another site is refused; same origin and allowed origins get through", async () => {
	const port = app({ allowedOrigins: ["https://picture.example"] });
	expect(await opens(port, "https://evil.example")).toBe(false);
	expect(await opens(port, `http://localhost:${port}`)).toBe(true);
	expect(await opens(port, "https://picture.example")).toBe(true);
});

test("one IP creating too many Rooms in an hour gets rate_limited; another IP still can", async () => {
	const port = app({ roomsPerIpPerHour: 2 });
	const create = { type: "create_room" };
	const ip = (a: string) => ({ "cf-connecting-ip": a });
	expect((await firstReply(port, ip("1.1.1.1"), create)).type).toBe("room_created");
	expect((await firstReply(port, ip("1.1.1.1"), create)).type).toBe("room_created");
	expect(await firstReply(port, ip("1.1.1.1"), create)).toMatchObject({ type: "error", code: "rate_limited" });
	expect((await firstReply(port, ip("2.2.2.2"), create)).type).toBe("room_created");
});

test("/health reports Rooms, Games in progress and today's Judge spend", async () => {
	const port = app();
	await firstReply(port, {}, { type: "create_room" });
	const res = await fetch(`http://localhost:${port}/health`);
	expect(res.status).toBe(200);
	expect(await res.json()).toEqual({ ok: true, rooms: 1, gamesInProgress: 0, judgeSpentTodayUsd: 0 });
});

test("pages carry security headers", async () => {
	const port = app();
	const res = await fetch(`http://localhost:${port}/`);
	expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
	expect(res.headers.get("x-content-type-options")).toBe("nosniff");
	expect(res.headers.get("referrer-policy")).toBe("no-referrer");
	expect(res.headers.get("permissions-policy")).toContain("camera=(self)");
});
