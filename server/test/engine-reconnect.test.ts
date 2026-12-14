import { describe, expect, test } from "bun:test";
import type { Room, ServerMessage } from "@xmas/shared";
import { type EngineEvent, type EngineState, initialState, type Outbound, step } from "../src/engine";

/** Seeded rng so codes/tokens are deterministic. */
function seeded(seed = 1) {
	let s = seed;
	return () => {
		s = (s * 1664525 + 1013904223) % 2 ** 32;
		return s / 2 ** 32;
	};
}

/** Engine driver with a fake clock: Screen `screen` + Player Max on `c1`. */
function setup() {
	let state: EngineState = initialState({ countdownMs: 0 });
	const now = 1_000_000;
	const rng = seeded();
	let last: Outbound[] = [];
	const send = (event: EngineEvent) => {
		const r = step(state, event, now, rng);
		state = r.state;
		last = r.out;
		return r;
	};
	const to = (connId: string): ServerMessage[] =>
		last.filter((o) => "conn" in o.to && o.to.conn === connId).map((o) => o.message);
	const room = (): Room => {
		const rs = last.findLast((o) => "room" in o.to && o.message.type === "room_state")?.message;
		if (rs?.type !== "room_state") throw new Error("no room_state");
		return rs.room;
	};

	send({ type: "create_room", connId: "screen" });
	const created = to("screen")[0];
	if (created?.type !== "room_created") throw new Error("no room_created");
	send({ type: "join", connId: "c1", code: created.code, name: "Max", avatarId: "a1" });
	const joined = to("c1")[0];
	if (joined?.type !== "joined") throw new Error("no joined");
	return {
		send,
		to,
		room,
		get state() {
			return state;
		},
		code: created.code,
		hostToken: created.token,
		playerId: joined.playerId,
		playerToken: joined.token,
	};
}

describe("reconnect", () => {
	test("Player reconnects mid-round as the same Player, still drawing", () => {
		const h = setup();
		h.send({ type: "start_round", connId: "screen" });
		h.send({ type: "disconnect", connId: "c1" });
		expect(h.room().players[0]?.connected).toBe(false);

		h.send({ type: "reconnect", connId: "c2", code: h.code, token: h.playerToken });
		expect(h.to("c2")[0]).toEqual({ type: "joined", playerId: h.playerId, token: h.playerToken });
		const r = h.room();
		expect(r.phase).toBe("round");
		expect(r.players).toHaveLength(1);
		expect(r.players[0]).toMatchObject({ id: h.playerId, name: "Max", connected: true, waiting: false });
		expect(h.state.rooms[h.code]?.conns.c2).toEqual({ kind: "player", playerId: h.playerId });
	});

	test("Screen reconnects as host with the same code and can start rounds", () => {
		const h = setup();
		h.send({ type: "disconnect", connId: "screen" });
		h.send({ type: "reconnect", connId: "s2", code: h.code, token: h.hostToken });
		expect(h.to("s2")[0]).toEqual({ type: "room_created", code: h.code, token: h.hostToken });
		h.send({ type: "start_round", connId: "s2" });
		expect(h.room().phase).toBe("round");
	});

	test("reconnect while the old socket is still bound detaches the old one", () => {
		const h = setup();
		h.send({ type: "reconnect", connId: "c2", code: h.code, token: h.playerToken });
		expect(h.state.connRooms.c1).toBeUndefined();
		expect(h.state.rooms[h.code]?.conns.c1).toBeUndefined();
		// Late close of the zombie socket must not mark the Player offline.
		h.send({ type: "disconnect", connId: "c1" });
		expect(h.state.rooms[h.code]?.room.players[0]?.connected).toBe(true);
	});

	test("unknown token or room → session_expired", () => {
		const h = setup();
		h.send({ type: "reconnect", connId: "x", code: h.code, token: "nope" });
		expect(h.to("x")[0]).toMatchObject({ type: "error", code: "session_expired" });
		h.send({ type: "reconnect", connId: "y", code: "ZZZZ", token: h.playerToken });
		expect(h.to("y")[0]).toMatchObject({ type: "error", code: "session_expired" });
	});
});

describe("take over by name", () => {
	test("joining with a disconnected Player's name becomes that Player (any case, avatar ignored)", () => {
		const h = setup();
		h.send({ type: "disconnect", connId: "c1" });
		h.send({ type: "join", connId: "c2", code: h.code, name: " max ", avatarId: "a2" });
		const joined = h.to("c2")[0];
		expect(joined).toMatchObject({ type: "joined", playerId: h.playerId });
		const r = h.room();
		expect(r.players).toHaveLength(1);
		expect(r.players[0]).toMatchObject({ id: h.playerId, avatarId: "a1", connected: true });
	});

	test("name of a connected Player is rejected", () => {
		const h = setup();
		h.send({ type: "join", connId: "c2", code: h.code, name: "MAX", avatarId: "a2" });
		expect(h.to("c2")[0]).toMatchObject({ type: "error", code: "name_taken" });
	});
});
