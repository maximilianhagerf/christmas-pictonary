import { expect, test } from "bun:test";
import { AVATAR_IDS, ROUND_END_MS, ROUND_MS, TOTAL_ROUNDS, WORD_IDS, type WordId } from "@xmas/shared";
import { type EngineEvent, type EngineState, initialState, JEV_USD_PER_TOKEN, step } from "../src/engine";
import type { JevJudgement } from "../src/jev";

/** Judgement with probability `p` on `top`, `tokens` billed. */
function judgement(top: WordId, p: number, tokens = 1000): JevJudgement {
	const probabilities = Object.fromEntries(WORD_IDS.map((id) => [id, 0])) as Record<WordId, number>;
	probabilities[top] = p;
	return { probabilities, textProbability: 0, festive: 2, latencyMs: 100, tokens };
}

/** Room with 3 Players in the lobby; host conn "s". */
function game() {
	let state: EngineState = initialState();
	state = step(state, { type: "create_room", connId: "s", judge: "jev-typesafe" }, 0, () => 0.1).state;
	const code = Object.keys(state.rooms)[0] as string;
	for (let i = 1; i <= 3; i++) {
		const ev: EngineEvent = { type: "join", connId: `c${i}`, code, name: `P${i}`, avatarId: AVATAR_IDS[i] as string };
		state = step(state, ev, 0, () => 0.2).state;
	}
	let now = 0;
	const room = () => state.rooms[code]?.room;
	const go = (ev: EngineEvent, at = now) => {
		now = at;
		const r = step(state, ev, now, () => 0.5);
		state = r.state;
		return r;
	};
	const guess = (playerId: string, j: JevJudgement) => go({ type: "guess_result", code, playerId, judgement: j });
	const fail = () => go({ type: "guess_failure", code, playerId: "p1", consecutiveFailures: 1 });
	/** Start a round, let p1 win it, move on to results/final. */
	const playRound = () => {
		go({ type: "start_round", connId: "s" }, now + 1);
		guess("p1", judgement(room()?.round?.wordId as WordId, 0.9));
		go({ type: "tick" }, now + ROUND_END_MS);
	};
	const finish = () => {
		for (let i = 0; i < TOTAL_ROUNDS; i++) playRound();
	};
	return { code, room, go, guess, fail, playRound, finish, entry: () => state.rooms[code] };
}

test("new Room starts at Game 1 and knows its Judge", () => {
	const g = game();
	expect(g.room()).toMatchObject({ gameNumber: 1, judge: "jev-typesafe" });
});

test("create_room without a judge defaults to mock", () => {
	const s = step(initialState(), { type: "create_room", connId: "s" }, 0, () => 0.1).state;
	expect(Object.values(s.rooms)[0]?.room.judge).toBe("mock");
});

test("round spend counts calls, failures, tokens and cost since the round started", () => {
	const g = game();
	g.go({ type: "start_round", connId: "s" }, 1);
	g.guess("p2", judgement("tree", 0.1, 1000));
	g.fail();
	expect(g.room()?.stats.round).toEqual({
		calls: 2,
		failures: 1,
		totalTokens: 1000,
		estimatedCostUsd: 1000 * JEV_USD_PER_TOKEN,
	});
	g.go({ type: "tick" }, ROUND_MS + 10);
	g.go({ type: "tick" }, ROUND_MS + 10 + ROUND_END_MS);
	expect(g.room()?.stats.round.calls).toBe(2); // still visible between rounds
	g.go({ type: "start_round", connId: "s" });
	expect(g.room()?.stats.round).toEqual({ calls: 0, failures: 0, totalTokens: 0, estimatedCostUsd: 0 });
	expect(g.room()?.stats).toMatchObject({ calls: 2, failures: 1, totalTokens: 1000 }); // Game totals kept
});

test("play_again: host only, and only after the last round", () => {
	const g = game();
	expect(g.go({ type: "play_again", connId: "s" }).out[0]?.message).toMatchObject({ code: "bad_state" });
	g.playRound();
	expect(g.room()?.phase).toBe("results");
	expect(g.go({ type: "play_again", connId: "s" }).out[0]?.message).toMatchObject({ code: "bad_state" });
	g.finish();
	expect(g.room()?.phase).toBe("final");
	expect(g.go({ type: "play_again", connId: "c1" }).out[0]?.message).toMatchObject({ code: "not_host" });
	expect(g.room()?.phase).toBe("final");
});

test("play_again: same Room and Players, scores and stats reset, back to lobby as the next Game", () => {
	const g = game();
	g.finish();
	g.go({ type: "disconnect", connId: "c3" });
	const before = g.room();
	expect(before?.players.find((p) => p.id === "p1")?.score).toBeGreaterThan(0);
	const r = g.go({ type: "play_again", connId: "s" });
	expect(r.out.at(-1)?.message).toMatchObject({ type: "room_state" });
	const room = g.room();
	expect(room).toMatchObject({
		code: before?.code,
		phase: "lobby",
		gameNumber: 2,
		round: null,
		roundsPlayed: 0,
		lastResult: null,
		outage: false,
		stats: { calls: 0, failures: 0, totalTokens: 0, estimatedCostUsd: 0, medianLatencyMs: null, peakMoments: [] },
	});
	expect(room?.players.map((p) => [p.id, p.name, p.avatarId, p.connected])).toEqual(
		before?.players.map((p) => [p.id, p.name, p.avatarId, p.connected]) ?? [],
	);
	for (const p of room?.players ?? []) expect(p).toMatchObject({ score: 0, cheaterCount: 0, lastGuess: null });
});

test("play_again: the next Game plays fresh Words first", () => {
	const g = game();
	g.finish();
	const used = [...(g.entry()?.usedWords ?? [])];
	g.go({ type: "play_again", connId: "s" });
	g.go({ type: "start_round", connId: "s" });
	expect(g.room()?.round?.number).toBe(1);
	expect(used).not.toContain(g.room()?.round?.wordId);
});
