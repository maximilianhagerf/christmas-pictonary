import { describe, expect, test } from "bun:test";
import { AVATAR_IDS, ROOM_IDLE_MS, type Room, RoomCodeSchema, type ServerMessage } from "@xmas/shared";
import { type EngineEvent, type EngineState, initialState, type Outbound, step } from "../src/engine";

/** Seeded rng so codes/tokens are deterministic. */
function seeded(seed = 1) {
	let s = seed;
	return () => {
		s = (s * 1664525 + 1013904223) % 2 ** 32;
		return s / 2 ** 32;
	};
}

/** Tiny driver over the public engine API with a fake clock. */
function harness() {
	let state: EngineState = initialState({ countdownMs: 0 });
	let now = 1_000_000;
	const rng = seeded();
	let last: Outbound[] = [];
	const h = {
		get state() {
			return state;
		},
		advance(ms: number) {
			now += ms;
		},
		send(event: EngineEvent) {
			const r = step(state, event, now, rng);
			state = r.state;
			last = r.out;
			return r;
		},
		/** Messages sent directly to one connection in the last step. */
		to(connId: string): ServerMessage[] {
			return last.filter((o) => "conn" in o.to && o.to.conn === connId).map((o) => o.message);
		},
		/** Latest `room_state` broadcast in the last step. */
		broadcast(code: string): Room | undefined {
			const msgs = last.filter((o) => "room" in o.to && o.to.room === code).map((o) => o.message);
			const rs = msgs.findLast((m) => m.type === "room_state");
			return rs?.type === "room_state" ? rs.room : undefined;
		},
		createRoom(connId = "screen"): string {
			h.send({ type: "create_room", connId });
			const msg = h.to(connId)[0];
			if (msg?.type !== "room_created") throw new Error("no room_created");
			return msg.code;
		},
		join(code: string, connId: string, name: string, avatarId: string) {
			h.send({ type: "join", connId, code, name, avatarId });
			return h.to(connId);
		},
	};
	return h;
}

function errorCode(msgs: ServerMessage[]) {
	const m = msgs[0];
	return m?.type === "error" ? m.code : undefined;
}

describe("create room", () => {
	test("returns a 4-letter code without ambiguous letters and a host token", () => {
		const h = harness();
		const codes = new Set<string>();
		for (let i = 0; i < 50; i++) {
			const code = h.createRoom(`s${i}`);
			expect(RoomCodeSchema.allows(code)).toBe(true);
			expect(code).not.toMatch(/[ILO]/);
			codes.add(code);
		}
		expect(codes.size).toBe(50);
	});

	test("Screen is host with no avatar: lobby has no players", () => {
		const h = harness();
		h.send({ type: "create_room", connId: "screen" });
		const created = h.to("screen")[0];
		expect(created?.type).toBe("room_created");
		if (created?.type !== "room_created") return;
		expect(created.token.length).toBeGreaterThan(10);
		const room = h.broadcast(created.code);
		expect(room?.phase).toBe("lobby");
		expect(room?.players).toEqual([]);
	});
});

describe("join", () => {
	test("valid join answers joined and broadcasts lobby with players + avatars", () => {
		const h = harness();
		const code = h.createRoom();
		const msgs = h.join(code, "c1", "  Max  ", "a3");
		expect(msgs[0]?.type).toBe("joined");
		h.join(code, "c2", "Ana", "a5");
		const room = h.broadcast(code);
		expect(room?.players.map((p) => [p.name, p.avatarId, p.connected, p.waiting])).toEqual([
			["Max", "a3", true, false],
			["Ana", "a5", true, false],
		]);
	});

	test("lowercase code works", () => {
		const h = harness();
		const code = h.createRoom();
		expect(h.join(code.toLowerCase(), "c1", "Max", "a1")[0]?.type).toBe("joined");
	});

	test("unknown code rejected", () => {
		const h = harness();
		h.createRoom();
		expect(errorCode(h.join("ZZZZ", "c1", "Max", "a1"))).toBe("room_not_found");
	});

	test("name validated: empty, blank, >12 rejected; 12 ok", () => {
		const h = harness();
		const code = h.createRoom();
		expect(errorCode(h.join(code, "c1", "", "a1"))).toBe("invalid_message");
		expect(errorCode(h.join(code, "c1", "   ", "a1"))).toBe("invalid_message");
		expect(errorCode(h.join(code, "c1", "abcdefghijklm", "a1"))).toBe("invalid_message");
		expect(h.join(code, "c1", "abcdefghijkl", "a1")[0]?.type).toBe("joined");
	});

	test("unknown avatar rejected", () => {
		const h = harness();
		const code = h.createRoom();
		expect(errorCode(h.join(code, "c1", "Max", "a99"))).toBe("invalid_message");
	});

	test("taken avatar rejected", () => {
		const h = harness();
		const code = h.createRoom();
		h.join(code, "c1", "Max", "a1");
		const msgs = h.join(code, "c2", "Ana", "a1");
		expect(errorCode(msgs)).toBe("avatar_taken");
		// Fresh room_info follows so the client can retry with a free avatar.
		expect(msgs[1]).toMatchObject({ type: "room_info", takenAvatarIds: ["a1"], full: false });
		expect(h.state.rooms[code]?.room.players).toHaveLength(1);
	});

	test("11th player rejected with room_full", () => {
		const h = harness();
		const code = h.createRoom();
		AVATAR_IDS.forEach((a, i) => {
			expect(h.join(code, `c${i}`, `P${i}`, a)[0]?.type).toBe("joined");
		});
		expect(errorCode(h.join(code, "c11", "Late", "a1"))).toBe("room_full");
		h.send({ type: "lookup_room", connId: "x", code });
		const info = h.to("x")[0];
		expect(info?.type === "room_info" && info.full).toBe(true);
	});

	test("same connection cannot join twice", () => {
		const h = harness();
		const code = h.createRoom();
		h.join(code, "c1", "Max", "a1");
		expect(errorCode(h.join(code, "c1", "Max", "a2"))).toBe("bad_state");
	});
});

describe("lookup room", () => {
	test("lists taken avatars", () => {
		const h = harness();
		const code = h.createRoom();
		h.join(code, "c1", "Max", "a2");
		h.send({ type: "lookup_room", connId: "x", code });
		expect(h.to("x")[0]).toEqual({ type: "room_info", code, takenAvatarIds: ["a2"], full: false });
	});

	test("unknown code", () => {
		const h = harness();
		h.send({ type: "lookup_room", connId: "x", code: "QQQQ" });
		expect(errorCode(h.to("x"))).toBe("room_not_found");
	});
});

describe("choose avatar", () => {
	test("switches to a free avatar and frees the old one", () => {
		const h = harness();
		const code = h.createRoom();
		h.join(code, "c1", "Max", "a1");
		h.send({ type: "choose_avatar", connId: "c1", avatarId: "a4" });
		expect(h.broadcast(code)?.players[0]?.avatarId).toBe("a4");
		expect(h.join(code, "c2", "Ana", "a1")[0]?.type).toBe("joined");
	});

	test("taken avatar rejected", () => {
		const h = harness();
		const code = h.createRoom();
		h.join(code, "c1", "Max", "a1");
		h.join(code, "c2", "Ana", "a2");
		h.send({ type: "choose_avatar", connId: "c1", avatarId: "a2" });
		expect(errorCode(h.to("c1"))).toBe("avatar_taken");
		expect(h.state.rooms[code]?.room.players[0]?.avatarId).toBe("a1");
	});

	test("Screen cannot choose an avatar", () => {
		const h = harness();
		h.createRoom("screen");
		h.send({ type: "choose_avatar", connId: "screen", avatarId: "a1" });
		expect(errorCode(h.to("screen"))).toBe("bad_state");
	});
});

describe("disconnect", () => {
	test("player marked disconnected, keeps avatar", () => {
		const h = harness();
		const code = h.createRoom();
		h.join(code, "c1", "Max", "a1");
		h.send({ type: "disconnect", connId: "c1" });
		expect(h.broadcast(code)?.players[0]).toMatchObject({ name: "Max", avatarId: "a1", connected: false });
		expect(errorCode(h.join(code, "c2", "Ana", "a1"))).toBe("avatar_taken");
	});

	test("unknown connection is a no-op", () => {
		const h = harness();
		const r = h.send({ type: "disconnect", connId: "nobody" });
		expect(r.out).toEqual([]);
	});
});

describe("idle cleanup", () => {
	test("room removed after 1 h without activity, not before", () => {
		const h = harness();
		const code = h.createRoom();
		h.join(code, "c1", "Max", "a1");
		h.advance(ROOM_IDLE_MS - 1);
		expect(h.send({ type: "tick" }).closedRooms).toEqual([]);
		expect(h.state.rooms[code]).toBeDefined();
		h.advance(1);
		const r = h.send({ type: "tick" });
		expect(r.closedRooms).toEqual([code]);
		expect(h.state.rooms[code]).toBeUndefined();
		expect(r.out.some((o) => "room" in o.to && o.to.room === code && o.message.type === "error")).toBe(true);
		h.send({ type: "lookup_room", connId: "x", code });
		expect(errorCode(h.to("x"))).toBe("room_not_found");
	});

	test("activity resets the idle timer", () => {
		const h = harness();
		const code = h.createRoom();
		h.advance(ROOM_IDLE_MS - 1000);
		h.join(code, "c1", "Max", "a1");
		h.advance(2000);
		h.send({ type: "tick" });
		expect(h.state.rooms[code]).toBeDefined();
	});
});

describe("purity", () => {
	test("step does not mutate previous state", () => {
		const h = harness();
		const code = h.createRoom();
		const before = h.state;
		const snapshot = structuredClone(before);
		h.join(code, "c1", "Max", "a1");
		expect(before).toEqual(snapshot);
	});
});
