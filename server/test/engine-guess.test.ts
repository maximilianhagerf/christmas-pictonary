import { expect, test } from "bun:test";
import { AVATAR_IDS, NAUGHTY_STREAK, OUTAGE_FAILURES, TEXT_THRESHOLD, WORD_IDS, type WordId } from "@xmas/shared";
import { type EngineState, initialState, step } from "../src/engine";
import type { JevJudgement } from "../src/jev";

function judgement(top: WordId, p: number, textProbability = 0): JevJudgement {
	const probabilities = Object.fromEntries(WORD_IDS.map((id) => [id, id === top ? p : 0])) as Record<WordId, number>;
	return { probabilities, textProbability, festive: 3, latencyMs: 200, tokens: 1000 };
}

function lobbyWithPlayer() {
	let state: EngineState = initialState({ countdownMs: 0 });
	let r = step(state, { type: "create_room", connId: "s" }, 0, () => 0.3);
	state = r.state;
	const code = Object.keys(state.rooms)[0] as string;
	r = step(state, { type: "join", connId: "c1", code, name: "Ann", avatarId: AVATAR_IDS[0] as string }, 0, () => 0.4);
	return { state: r.state, code };
}

test("guess result: stores top-1 guess, broadcasts guess + room_state, updates stats", () => {
	const { state, code } = lobbyWithPlayer();
	const r = step(state, { type: "guess_result", code, playerId: "p1", judgement: judgement("tree", 0.8) }, 5);
	const room = r.state.rooms[code]?.room;
	expect(room?.players[0]?.lastGuess).toMatchObject({ topWordId: "tree", topProbability: 0.8, textSeen: false, at: 5 });
	expect(room?.stats).toMatchObject({ calls: 1, failures: 0, medianLatencyMs: 200, totalTokens: 1000 });
	expect(room?.stats.estimatedCostUsd).toBeCloseTo(0.000042);
	expect(r.out.map((o) => o.message.type)).toEqual(["guess", "room_state"]);
});

test(`text answers keep the last good guess; naughty flash fires only after ${NAUGHTY_STREAK} in a row`, () => {
	const { state, code } = lobbyWithPlayer();
	const text = (s: EngineState, at: number) =>
		step(s, { type: "guess_result", code, playerId: "p1", judgement: judgement("star", 0.9, 0.9) }, at);
	let r = step(state, { type: "guess_result", code, playerId: "p1", judgement: judgement("tree", 0.8) }, 5);
	r = text(r.state, 6);
	expect(r.out.map((o) => o.message.type)).toEqual(["guess", "room_state"]);
	expect(r.state.rooms[code]?.room.players[0]?.naughtyCount).toBe(0);
	for (let i = 1; i < NAUGHTY_STREAK; i++) r = text(r.state, 6 + i);
	const player = r.state.rooms[code]?.room.players[0];
	expect(player?.lastGuess?.topWordId).toBe("tree");
	expect(player?.naughtyCount).toBe(1);
	expect(r.out.map((o) => o.message.type)).toEqual(["naughty", "guess", "room_state"]);
});

test("a clean answer resets the text streak", () => {
	const { state, code } = lobbyWithPlayer();
	const send = (s: EngineState, j: JevJudgement) =>
		step(s, { type: "guess_result", code, playerId: "p1", judgement: j }, 5);
	let r = send(state, judgement("star", 0.9, 0.9));
	r = send(r.state, judgement("tree", 0.8));
	r = send(r.state, judgement("star", 0.9, 0.9));
	expect(r.out.map((o) => o.message.type)).not.toContain("naughty");
});

test(`text just below TEXT_THRESHOLD (${TEXT_THRESHOLD}) counts as a normal guess`, () => {
	const { state, code } = lobbyWithPlayer();
	const j = judgement("tree", 0.8, TEXT_THRESHOLD - 0.01);
	const r = step(state, { type: "guess_result", code, playerId: "p1", judgement: j }, 5);
	expect(r.state.rooms[code]?.room.players[0]?.lastGuess).toMatchObject({ topWordId: "tree", textSeen: false });
});

test("failures keep last good guess; outage at threshold, cleared on success", () => {
	const { state, code } = lobbyWithPlayer();
	let s = step(state, { type: "guess_result", code, playerId: "p1", judgement: judgement("tree", 0.8) }, 5).state;
	for (let n = 1; n <= OUTAGE_FAILURES; n++) {
		s = step(s, { type: "guess_failure", code, playerId: "p1", consecutiveFailures: n }, 6).state;
		expect(s.rooms[code]?.room.outage).toBe(n >= OUTAGE_FAILURES);
	}
	expect(s.rooms[code]?.room.players[0]?.lastGuess?.topWordId).toBe("tree");
	expect(s.rooms[code]?.room.stats.failures).toBe(OUTAGE_FAILURES);
	s = step(s, { type: "guess_result", code, playerId: "p1", judgement: judgement("bell", 0.7) }, 7).state;
	expect(s.rooms[code]?.room.outage).toBe(false);
});

test("result for unknown room or player is ignored", () => {
	const { state, code } = lobbyWithPlayer();
	expect(step(state, { type: "guess_result", code, playerId: "p9", judgement: judgement("tree", 1) }, 5).out).toEqual(
		[],
	);
	expect(step(state, { type: "guess_failure", code: "ZZZZ", playerId: "p1", consecutiveFailures: 1 }, 5).out).toEqual(
		[],
	);
});
