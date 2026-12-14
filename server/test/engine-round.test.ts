import { describe, expect, test } from "bun:test";
import {
	AVATAR_IDS,
	COUNTDOWN_MS,
	OUTAGE_FAILURES,
	ROUND_END_MS,
	ROUND_MS,
	TOTAL_ROUNDS,
	WIN_PROBABILITY,
	WORD_IDS,
	type WordId,
} from "@xmas/shared";
import { type EngineEvent, type EngineState, initialState, step } from "../src/engine";
import type { JevJudgement } from "../src/jev";

/** Judgement with `p` on `top` and the rest spread so `top` stays top-1 when p is high. */
function judgement(top: WordId, p: number, opts: { second?: WordId; secondP?: number; text?: number } = {}) {
	const probabilities = Object.fromEntries(WORD_IDS.map((id) => [id, 0])) as Record<WordId, number>;
	probabilities[top] = p;
	if (opts.second) probabilities[opts.second] = opts.secondP ?? 0;
	return { probabilities, textProbability: opts.text ?? 0, festive: 2, latencyMs: 100, tokens: 10 } as JevJudgement;
}

/** Room with `n` Players (p1..pn) in the lobby; host conn "s". No Countdown unless `countdownMs` is given. */
function game(n = 3, countdownMs = 0) {
	let state: EngineState = initialState({ countdownMs });
	state = step(state, { type: "create_room", connId: "s" }, 0, () => 0.1).state;
	const code = Object.keys(state.rooms)[0] as string;
	for (let i = 1; i <= n; i++) {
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
	const start = (at = now) => go({ type: "start_round", connId: "s" }, at);
	const word = () => room()?.round?.wordId as WordId;
	const other = () => WORD_IDS.find((w) => w !== word()) as WordId;
	const guess = (playerId: string, j: JevJudgement, at = now, round?: number) =>
		go({ type: "guess_result", code, playerId, judgement: j, round }, at);
	const tick = (at: number) => go({ type: "tick" }, at);
	return { code, room, go, start, word, other, guess, tick, now: () => now };
}

test("only the host can start; start picks a Word and opens a 60 s round", () => {
	const g = game();
	const r = g.go({ type: "start_round", connId: "c1" });
	expect(r.out[0]?.message).toMatchObject({ type: "error", code: "not_host" });
	g.start(1000);
	const round = g.room()?.round;
	expect(g.room()?.phase).toBe("round");
	expect(round).toMatchObject({ number: 1, status: "drawing", startedAt: 1000, endsAt: 1000 + ROUND_MS });
	expect(WORD_IDS).toContain(round?.wordId as WordId);
	expect(g.start().out[0]?.message).toMatchObject({ type: "error", code: "bad_state" });
});

test(`win at top-1 + ≥${WIN_PROBABILITY}; no win just below or when not top-1`, () => {
	const g = game();
	g.start();
	g.guess("p1", judgement(g.word(), WIN_PROBABILITY - 0.01));
	expect(g.room()?.round?.status).toBe("drawing");
	g.guess("p2", judgement(g.other(), 0.9, { second: g.word(), secondP: WIN_PROBABILITY - 0.005 }));
	expect(g.room()?.round?.status).toBe("drawing");
	g.guess("p3", judgement(g.word(), WIN_PROBABILITY));
	expect(g.room()?.round).toMatchObject({ status: "ended", winnerId: "p3" });
	// Ranking: winner, then by peak (p2 just above p1, both below the bar). Points 3/2/1.
	expect(g.room()?.lastResult?.placements.map((p) => [p.playerId, p.points])).toEqual([
		["p3", 3],
		["p2", 2],
		["p1", 1],
	]);
	expect(g.room()?.players.map((p) => p.score)).toEqual([1, 2, 3]);
});

test("text-seen guesses never win; naughty ones are counted and broadcast", () => {
	const g = game(1);
	g.start();
	let r = g.guess("p1", judgement(g.word(), 0.99, { text: 0.9 }));
	expect(r.out.map((o) => o.message.type)).not.toContain("naughty");
	r = g.guess("p1", judgement(g.word(), 0.99, { text: 0.9 }));
	expect(r.out.map((o) => o.message.type)).toContain("naughty");
	expect(g.room()?.round?.status).toBe("drawing");
	expect(g.room()?.players[0]?.naughtyCount).toBe(1);
	expect(g.room()?.round?.peaks.p1).toBeUndefined();
});

test("a late answer for an earlier round only updates stats", () => {
	const g = game(1);
	g.start(0);
	g.tick(ROUND_MS);
	g.tick(ROUND_MS + ROUND_END_MS);
	g.start(ROUND_MS + ROUND_END_MS + 1);
	expect(g.room()?.round?.number).toBe(2);
	const r = g.guess("p1", judgement(g.word(), 0.99), ROUND_MS + ROUND_END_MS + 2, 1);
	expect(r.out.map((o) => o.message.type)).toEqual(["room_state"]);
	expect(g.room()?.round?.status).toBe("drawing");
	expect(g.room()?.players[0]?.lastGuess).toBeNull();
	expect(g.room()?.stats.calls).toBe(1);
	g.guess("p1", judgement(g.word(), 0.99), ROUND_MS + ROUND_END_MS + 3, 2);
	expect(g.room()?.round).toMatchObject({ status: "ended", winnerId: "p1" });
});

test("timeout ends the round as a Jev win, then results after the round-end moment", () => {
	const g = game(2);
	g.start(0);
	g.guess("p1", judgement(g.word(), 0.3), 10);
	g.tick(ROUND_MS - 1);
	expect(g.room()?.round?.status).toBe("drawing");
	g.tick(ROUND_MS);
	expect(g.room()?.round).toMatchObject({ status: "ended", winnerId: null });
	expect(g.room()?.lastResult).toMatchObject({ jevWins: true, winnerId: null });
	expect(g.room()?.lastResult?.placements).toEqual([{ playerId: "p1", place: 1, points: 3, peakProbability: 0.3 }]);
	g.tick(ROUND_MS + ROUND_END_MS - 1);
	expect(g.room()?.phase).toBe("round");
	g.tick(ROUND_MS + ROUND_END_MS);
	expect(g.room()?.phase).toBe("results");
});

test(`${TOTAL_ROUNDS} rounds with no repeated Word, scores add up, then final standings`, () => {
	const g = game(2);
	const words = new Set<WordId>();
	for (let n = 1; n <= TOTAL_ROUNDS; n++) {
		const t = n * 100_000;
		g.start(t);
		words.add(g.word());
		g.guess("p2", judgement(g.word(), 0.4), t + 1);
		g.guess("p1", judgement(g.word(), 0.9), t + 2);
		g.tick(t + 2 + ROUND_END_MS);
		expect(g.room()?.phase).toBe(n === TOTAL_ROUNDS ? "final" : "results");
	}
	expect(words.size).toBe(TOTAL_ROUNDS);
	expect(g.room()?.players.map((p) => p.score)).toEqual([3 * TOTAL_ROUNDS, 2 * TOTAL_ROUNDS]);
	expect(g.start().out[0]?.message).toMatchObject({ type: "error", code: "bad_state" });
});

test("late joiner waits, can't score this round, and draws next round", () => {
	const g = game(1);
	g.start(0);
	g.go({ type: "join", connId: "c9", code: g.code, name: "Late", avatarId: AVATAR_IDS[9] as string });
	const late = () => g.room()?.players.find((p) => p.name === "Late");
	expect(late()?.waiting).toBe(true);
	g.guess(late()?.id as string, judgement(g.word(), 0.99));
	expect(g.room()?.round?.status).toBe("drawing");
	g.tick(ROUND_MS);
	g.tick(ROUND_MS + ROUND_END_MS);
	g.start();
	expect(late()?.waiting).toBe(false);
});

test("outage pauses the timer; the next success resumes it", () => {
	const g = game(1);
	g.start(0);
	for (let n = 1; n <= OUTAGE_FAILURES; n++)
		g.go({ type: "guess_failure", code: g.code, playerId: "p1", consecutiveFailures: n }, 20_000);
	expect(g.room()?.round?.pausedRemainingMs).toBe(ROUND_MS - 20_000);
	g.tick(ROUND_MS + 30_000);
	expect(g.room()?.round?.status).toBe("drawing");
	g.guess("p1", judgement(g.other(), 0.2), 100_000);
	expect(g.room()?.outage).toBe(false);
	expect(g.room()?.round).toMatchObject({ pausedRemainingMs: null, endsAt: 100_000 + ROUND_MS - 20_000 });
	g.tick(100_000 + ROUND_MS - 20_000);
	expect(g.room()?.round?.status).toBe("ended");
});

describe("Countdown", () => {
	test("a Round opens with a Countdown, then drawing with the full 60 s", () => {
		const g = game(3, COUNTDOWN_MS);
		g.start(1000);
		expect(g.room()?.round).toMatchObject({
			status: "countdown",
			startedAt: 1000 + COUNTDOWN_MS,
			endsAt: 1000 + COUNTDOWN_MS + ROUND_MS,
		});
		g.tick(1000 + COUNTDOWN_MS - 1);
		expect(g.room()?.round?.status).toBe("countdown");
		g.tick(1000 + COUNTDOWN_MS);
		expect(g.room()?.round?.status).toBe("drawing");
		g.tick(1000 + COUNTDOWN_MS + ROUND_MS - 1);
		expect(g.room()?.round?.status).toBe("drawing");
	});

	test("guesses during the Countdown never win", () => {
		const g = game(3, COUNTDOWN_MS);
		g.start(0);
		g.guess("p1", judgement(g.word(), 0.95), 100);
		expect(g.room()?.round).toMatchObject({ status: "countdown", winnerId: null });
	});

	test("a Player joining during the Countdown draws this Round", () => {
		const g = game(1, COUNTDOWN_MS);
		g.start(0);
		g.go({ type: "join", connId: "late", code: g.code, name: "Late", avatarId: AVATAR_IDS[5] as string }, 100);
		expect(g.room()?.players.find((p) => p.name === "Late")?.waiting).toBe(false);
		g.tick(COUNTDOWN_MS);
		g.go({ type: "join", connId: "later", code: g.code, name: "Later", avatarId: AVATAR_IDS[6] as string });
		expect(g.room()?.players.find((p) => p.name === "Later")?.waiting).toBe(true);
	});

	test("an outage during the Countdown starts drawing paused", () => {
		const g = game(3, COUNTDOWN_MS);
		g.start(0);
		g.go({ type: "guess_failure", code: g.code, playerId: "p1", consecutiveFailures: OUTAGE_FAILURES }, 100);
		g.tick(COUNTDOWN_MS);
		expect(g.room()?.round).toMatchObject({ status: "drawing", pausedRemainingMs: ROUND_MS });
	});
});
