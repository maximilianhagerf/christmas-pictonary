import { describe, expect, test } from "bun:test";
import { type } from "arktype";
import {
	AVATAR_IDS,
	decodeSnapshotFrame,
	encodeSnapshotFrame,
	parseClientMessage,
	parseServerMessage,
	RoomSchema,
	WORDS,
} from "../src";

const room = {
	code: "ABCD",
	phase: "lobby",
	gameNumber: 1,
	judge: "mock",
	players: [
		{
			id: "p1",
			name: "Max",
			avatarId: "a1",
			connected: true,
			waiting: false,
			score: 0,
			naughtyCount: 0,
			lastGuess: null,
		},
	],
	round: null,
	roundsPlayed: 0,
	totalRounds: 5,
	lastResult: null,
	outage: false,
	stats: {
		calls: 0,
		failures: 0,
		medianLatencyMs: null,
		totalTokens: 0,
		estimatedCostUsd: 0,
		peakMoments: [],
		round: { calls: 0, failures: 0, totalTokens: 0, estimatedCostUsd: 0 },
	},
};

describe("client messages", () => {
	test("accepts valid join", () => {
		const r = parseClientMessage(JSON.stringify({ type: "join", code: "ABCD", name: "Max", avatarId: "a3" }));
		expect(r.ok).toBe(true);
	});
	test("accepts create_room, start_round and play_again", () => {
		expect(parseClientMessage('{"type":"create_room"}').ok).toBe(true);
		expect(parseClientMessage('{"type":"start_round"}').ok).toBe(true);
		expect(parseClientMessage('{"type":"play_again"}').ok).toBe(true);
	});
	test("rejects name over 12 chars", () => {
		const r = parseClientMessage(JSON.stringify({ type: "join", code: "ABCD", name: "x".repeat(13), avatarId: "a1" }));
		expect(r.ok).toBe(false);
	});
	test("rejects empty name, bad code, unknown avatar", () => {
		for (const msg of [
			{ type: "join", code: "ABCD", name: "", avatarId: "a1" },
			{ type: "join", code: "abcd", name: "Max", avatarId: "a1" },
			{ type: "join", code: "ABCDE", name: "Max", avatarId: "a1" },
			{ type: "join", code: "ABCD", name: "Max", avatarId: "a11" },
		]) {
			expect(parseClientMessage(JSON.stringify(msg)).ok).toBe(false);
		}
	});
	test("rejects unknown type and invalid JSON", () => {
		expect(parseClientMessage('{"type":"hack"}').ok).toBe(false);
		expect(parseClientMessage("{nope").ok).toBe(false);
	});
});

describe("server messages", () => {
	test("accepts room_state with a valid room", () => {
		expect(parseServerMessage(JSON.stringify({ type: "room_state", room })).ok).toBe(true);
	});
	test("accepts guess", () => {
		const guess = {
			topWordId: "tree",
			topProbability: 0.7,
			correctProbability: 0.7,
			textProbability: 0.02,
			festive: 3,
			textSeen: false,
			at: 1,
		};
		expect(parseServerMessage(JSON.stringify({ type: "guess", playerId: "p1", guess })).ok).toBe(true);
	});
	test("rejects probability above 1 and unknown word", () => {
		const base = { topWordId: "tree", correctProbability: 0.1, textProbability: 0, festive: 0, textSeen: false, at: 1 };
		expect(
			parseServerMessage(JSON.stringify({ type: "guess", playerId: "p1", guess: { ...base, topProbability: 1.2 } })).ok,
		).toBe(false);
		expect(
			parseServerMessage(
				JSON.stringify({ type: "guess", playerId: "p1", guess: { ...base, topProbability: 0.5, topWordId: "car" } }),
			).ok,
		).toBe(false);
	});
	test("rejects unknown error code", () => {
		expect(parseServerMessage(JSON.stringify({ type: "error", code: "oops", message: "x" })).ok).toBe(false);
	});
	test("room schema rejects bad phase", () => {
		expect(RoomSchema(room) instanceof type.errors).toBe(false);
		expect(RoomSchema({ ...room, phase: "party" }) instanceof type.errors).toBe(true);
	});
});

describe("data", () => {
	test("25–30 unique words with descriptions", () => {
		expect(WORDS.length).toBeGreaterThanOrEqual(25);
		expect(WORDS.length).toBeLessThanOrEqual(30);
		expect(new Set(WORDS.map((w) => w.id)).size).toBe(WORDS.length);
		for (const w of WORDS) expect(w.description.length).toBeGreaterThan(0);
	});
	test("10 avatars", () => {
		expect(new Set(AVATAR_IDS).size).toBe(10);
	});
});

describe("snapshot frame", () => {
	test("round-trips playerId + jpeg", () => {
		const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3]);
		const decoded = decodeSnapshotFrame(encodeSnapshotFrame("p-42", jpeg));
		expect(decoded?.playerId).toBe("p-42");
		expect([...(decoded?.jpeg ?? [])]).toEqual([...jpeg]);
	});
	test("rejects malformed frame", () => {
		expect(decodeSnapshotFrame(new Uint8Array([5, 1]))).toBeNull();
		expect(decodeSnapshotFrame(new Uint8Array([]))).toBeNull();
	});
});
