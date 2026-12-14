import { afterEach, expect, test } from "bun:test";
import { decodeSnapshotFrame, parseServerMessage, type ServerMessage, WS_PATH } from "@xmas/shared";
import { startServer } from "../src/app";
import { createMockJev } from "../src/jev";

type Client = {
	ws: WebSocket;
	msgs: ServerMessage[];
	frames: Uint8Array[];
	next<T extends ServerMessage["type"]>(type: T): Promise<Extract<ServerMessage, { type: T }>>;
	nextFrame(): Promise<Uint8Array>;
};

/** Websocket client that records every message and lets tests await the next one of a type. */
async function connect(port: number): Promise<Client> {
	const ws = new WebSocket(`ws://localhost:${port}${WS_PATH}`);
	ws.binaryType = "arraybuffer";
	const msgs: ServerMessage[] = [];
	const frames: Uint8Array[] = [];
	let seen = 0;
	let seenFrames = 0;
	const waiters: (() => void)[] = [];
	ws.onmessage = (e) => {
		if (typeof e.data === "string") {
			const p = parseServerMessage(e.data);
			if (!p.ok) throw new Error(p.error);
			msgs.push(p.value);
		} else frames.push(new Uint8Array(e.data as ArrayBuffer));
		for (const w of waiters.splice(0)) w();
	};
	await new Promise((r) => {
		ws.onopen = r;
	});
	const wait = () => new Promise<void>((r) => waiters.push(r));
	return {
		ws,
		msgs,
		frames,
		async next(type) {
			for (;;) {
				const i = msgs.findIndex((m, idx) => idx >= seen && m.type === type);
				if (i >= 0) {
					seen = i + 1;
					return msgs[i] as never;
				}
				await wait();
			}
		},
		async nextFrame() {
			while (frames.length <= seenFrames) await wait();
			return frames[seenFrames++] as Uint8Array;
		},
	};
}

let stop: (() => void) | undefined;
afterEach(() => stop?.());

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

test("Screen + Players join, host starts round; snapshot reaches the Screen and Jev guess is broadcast", async () => {
	const logs: unknown[] = [];
	const app = startServer({
		countdownMs: 0,
		port: 0,
		jev: createMockJev({ latencyMs: [0, 0] }),
		scheduler: { log: (e) => logs.push(e) },
	});
	stop = app.stop;
	const port = app.server.port as number;

	const screen = await connect(port);
	screen.ws.send(JSON.stringify({ type: "create_room" }));
	const { code } = await screen.next("room_created");

	const p1 = await connect(port);
	p1.ws.send(JSON.stringify({ type: "join", code, name: "Ann", avatarId: "a1" }));
	const { playerId } = await p1.next("joined");
	const p2 = await connect(port);
	p2.ws.send(JSON.stringify({ type: "join", code, name: "Bo", avatarId: "a2" }));
	await p2.next("joined");

	screen.ws.send(JSON.stringify({ type: "start_round" }));
	while ((await p1.next("room_state")).room.phase !== "round");

	p1.ws.send(jpeg);
	const frame = decodeSnapshotFrame(await screen.nextFrame());
	expect(frame?.playerId).toBe(playerId);
	expect([...(frame?.jpeg ?? [])]).toEqual([...jpeg]);

	const g = await screen.next("guess");
	expect(g.playerId).toBe(playerId);
	const pg = await p1.next("guess");
	expect(pg.guess.topWordId).toBe(g.guess.topWordId);
	expect(logs).toHaveLength(1);

	// Players never receive snapshot frames.
	expect(p2.frames).toHaveLength(0);
	for (const c of [screen, p1, p2]) c.ws.close();
});

test("snapshot from a socket that has not joined is rejected", async () => {
	const app = startServer({ countdownMs: 0, port: 0, jev: createMockJev({ latencyMs: [0, 0] }) });
	stop = app.stop;
	const c = await connect(app.server.port as number);
	c.ws.send(jpeg);
	const err = await c.next("error");
	expect(err.code).toBe("bad_state");
	c.ws.close();
});

test("ping is answered with pong", async () => {
	const app = startServer({ countdownMs: 0, port: 0, jev: createMockJev({ latencyMs: [0, 0] }) });
	stop = app.stop;
	const c = await connect(app.server.port as number);
	c.ws.send(JSON.stringify({ type: "ping" }));
	await c.next("pong");
	c.ws.close();
});

test("dropped Screen and Player reconnect mid-round and get their Snapshots back", async () => {
	const app = startServer({ countdownMs: 0, port: 0, jev: createMockJev({ latencyMs: [0, 0] }) });
	stop = app.stop;
	const port = app.server.port as number;

	const screen = await connect(port);
	screen.ws.send(JSON.stringify({ type: "create_room" }));
	const { code, token: hostToken } = await screen.next("room_created");
	const p1 = await connect(port);
	p1.ws.send(JSON.stringify({ type: "join", code, name: "Ann", avatarId: "a1" }));
	const { playerId, token } = await p1.next("joined");
	screen.ws.send(JSON.stringify({ type: "start_round" }));
	while ((await p1.next("room_state")).room.phase !== "round");
	p1.ws.send(jpeg);
	await screen.nextFrame();

	screen.ws.close();
	p1.ws.close();

	const p1b = await connect(port);
	p1b.ws.send(JSON.stringify({ type: "reconnect", code, token }));
	expect((await p1b.next("joined")).playerId).toBe(playerId);
	const own = decodeSnapshotFrame(await p1b.nextFrame());
	expect(own?.playerId).toBe(playerId);
	expect([...(own?.jpeg ?? [])]).toEqual([...jpeg]);

	const screenB = await connect(port);
	screenB.ws.send(JSON.stringify({ type: "reconnect", code, token: hostToken }));
	expect((await screenB.next("room_created")).code).toBe(code);
	expect(decodeSnapshotFrame(await screenB.nextFrame())?.playerId).toBe(playerId);
	const state = await screenB.next("room_state");
	expect(state.room.phase).toBe("round");

	// New snapshots reach the reconnected Screen.
	p1b.ws.send(jpeg);
	expect(decodeSnapshotFrame(await screenB.nextFrame())?.playerId).toBe(playerId);
	for (const c of [screenB, p1b]) c.ws.close();
});
