import { expect, test } from "bun:test";
import { AVATAR_IDS, ROUND_END_MS, TOTAL_ROUNDS, WORD_IDS, type WordId } from "@xmas/shared";
import { type EngineState, initialState, JEV_USD_PER_TOKEN, judgeSpentToday, step } from "../src/engine";
import type { JevJudgement } from "../src/jev";

const DAY = 24 * 60 * 60 * 1000;

function judgement(top: WordId, p: number, tokens: number): JevJudgement {
	const probabilities = Object.fromEntries(WORD_IDS.map((id) => [id, 0])) as Record<WordId, number>;
	probabilities[top] = p;
	return { probabilities, textProbability: 0, festive: 0, latencyMs: 100, tokens };
}

/** A Room with one Player; host conn `host`. Returns helpers bound to a shared state holder. */
function room(s: { state: EngineState }, host: string, judge: "jev-typesafe" | "mock" = "jev-typesafe", now = 0) {
	const before = new Set(Object.keys(s.state.rooms));
	const seed = 0.1 + before.size * 0.037;
	s.state = step(s.state, { type: "create_room", connId: host, judge }, now, () => seed).state;
	const code = Object.keys(s.state.rooms).find((c) => !before.has(c)) as string;
	const ev = { type: "join" as const, connId: `${host}-p`, code, name: "P1", avatarId: AVATAR_IDS[0] as string };
	s.state = step(s.state, ev, now, () => 0.2).state;
	return code;
}

function errorsOf(r: ReturnType<typeof step>, connId: string): string[] {
	return r.out.flatMap((o) =>
		"conn" in o.to && o.to.conn === connId && o.message.type === "error" ? [o.message.code] : [],
	);
}

/** Tokens that cost `usd` at list price. */
const tokensFor = (usd: number) => Math.ceil(usd / JEV_USD_PER_TOKEN);

test("Judge spend from real Judge calls adds up per UTC day; mock Rooms cost nothing", () => {
	const s = { state: initialState({ countdownMs: 0, judgeDailyUsd: 1 }) };
	const real = room(s, "a");
	const mock = room(s, "b", "mock");
	for (const [code, host] of [
		[real, "a"],
		[mock, "b"],
	] as const) {
		s.state = step(s.state, { type: "start_round", connId: host }, 1).state;
		const word = s.state.rooms[code]?.room.round?.wordId as WordId;
		const j = judgement(word, 0.1, tokensFor(0.3));
		s.state = step(s.state, { type: "guess_result", code, playerId: "p1", judgement: j }, 2).state;
	}
	expect(judgeSpentToday(s.state, 3)).toBeCloseTo(0.3, 5);
	expect(judgeSpentToday(s.state, DAY + 1)).toBe(0);
});

test("past the Judge budget a new Game can't start, a running Game finishes, and the next UTC day starts fresh", () => {
	const s = { state: initialState({ countdownMs: 0, judgeDailyUsd: 1 }) };
	const running = room(s, "a");
	const waiting = room(s, "b");
	s.state = step(s.state, { type: "start_round", connId: "a" }, 1).state;
	const word = s.state.rooms[running]?.room.round?.wordId as WordId;
	// Over budget, but no win.
	const j = judgement(word, 0.1, tokensFor(1.2));
	s.state = step(s.state, { type: "guess_result", code: running, playerId: "p1", judgement: j }, 2).state;

	// The lobby Room can't start its Game.
	const blocked = step(s.state, { type: "start_round", connId: "b" }, 3);
	expect(errorsOf(blocked, "b")).toEqual(["santa_asleep"]);
	expect(blocked.state.rooms[waiting]?.room.phase).toBe("lobby");

	// The running Game keeps going: its next Rounds start.
	let now = 3;
	for (let r = 1; r < TOTAL_ROUNDS; r++) {
		now += 60_001;
		s.state = step(s.state, { type: "tick" }, now).state; // timeout
		now += ROUND_END_MS;
		s.state = step(s.state, { type: "tick" }, now).state; // results
		const next = step(s.state, { type: "start_round", connId: "a" }, now + 1);
		expect(errorsOf(next, "a")).toEqual([]);
		s.state = next.state;
	}
	expect(s.state.rooms[running]?.room.round?.number).toBe(TOTAL_ROUNDS);

	// Next UTC day: the lobby Room can start.
	const tomorrow = step(s.state, { type: "start_round", connId: "b" }, DAY + 1);
	expect(errorsOf(tomorrow, "b")).toEqual([]);
	expect(tomorrow.state.rooms[waiting]?.room.phase).toBe("round");
});

test("a mock Room starts even past the Judge budget", () => {
	const s = { state: initialState({ countdownMs: 0, judgeDailyUsd: 0 }) };
	room(s, "m", "mock");
	expect(errorsOf(step(s.state, { type: "start_round", connId: "m" }, 1), "m")).toEqual([]);
});

test("no Judge budget set: never blocks", () => {
	const s = { state: initialState({ countdownMs: 0 }) };
	const code = room(s, "a");
	s.state = step(s.state, { type: "start_round", connId: "a" }, 1).state;
	const word = s.state.rooms[code]?.room.round?.wordId as WordId;
	const j = judgement(word, 0.1, tokensFor(50));
	s.state = step(s.state, { type: "guess_result", code, playerId: "p1", judgement: j }, 2).state;
	room(s, "b");
	expect(errorsOf(step(s.state, { type: "start_round", connId: "b" }, 3), "b")).toEqual([]);
});

test("at max Rooms a new Room is refused with server_busy", () => {
	const s = { state: initialState({ maxRooms: 2 }) };
	room(s, "a");
	room(s, "b");
	const r = step(s.state, { type: "create_room", connId: "c", judge: "mock" }, 0, () => 0.9);
	expect(errorsOf(r, "c")).toEqual(["server_busy"]);
	expect(Object.keys(r.state.rooms)).toHaveLength(2);
});
