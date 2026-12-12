import { describe, expect, test } from "bun:test";
import { WORD_IDS, type WordId } from "@xmas/shared";
import { type JevClient, JevError, type JevJudgement } from "../src/jev";
import { GuessScheduler, type JevCallLog, type Timers } from "../src/scheduler";

/** Fake clock: timers fire only when `advance` is called. */
function fakeTimers() {
	let now = 0;
	let seq = 0;
	const pending = new Map<number, { at: number; fn: () => void }>();
	const timers: Timers = {
		setTimeout(fn, ms) {
			const id = ++seq;
			pending.set(id, { at: now + ms, fn });
			return id;
		},
		clearTimeout(h) {
			pending.delete(h as number);
		},
		now: () => now,
	};
	return {
		timers,
		advance(ms: number) {
			const target = now + ms;
			for (;;) {
				const next = [...pending.entries()].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
				if (!next) break;
				pending.delete(next[0]);
				now = next[1].at;
				next[1].fn();
			}
			now = target;
		},
	};
}

function judgement(top: WordId = "tree"): JevJudgement {
	const probabilities = Object.fromEntries(WORD_IDS.map((id) => [id, id === top ? 0.9 : 0])) as Record<WordId, number>;
	return { probabilities, textProbability: 0, festive: 2, latencyMs: 100, tokens: 500 };
}

/** Fake Jev: every call returns a deferred the test settles by hand. */
function fakeJev() {
	const calls: { jpeg: Uint8Array; signal?: AbortSignal; resolve(j: JevJudgement): void; reject(e: unknown): void }[] =
		[];
	const jev: JevClient = {
		judge(jpeg, opts) {
			return new Promise((resolve, reject) => calls.push({ jpeg, signal: opts?.signal, resolve, reject }));
		},
	};
	return { jev, calls };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const img = (n: number) => new Uint8Array([0xff, 0xd8, n]);

function setup() {
	const clock = fakeTimers();
	const { jev, calls } = fakeJev();
	const results: { room: string; playerId: string; j: JevJudgement; tag?: number }[] = [];
	const failures: { room: string; playerId: string; n: number }[] = [];
	const logs: JevCallLog[] = [];
	const s = new GuessScheduler({
		jev,
		timers: clock.timers,
		log: (e) => logs.push(e),
		onResult: (room, playerId, j, tag) => results.push({ room, playerId, j, tag }),
		onFailure: (room, playerId, n) => failures.push({ room, playerId, n }),
	});
	return { s, clock, calls, results, failures, logs };
}

describe("guess scheduler", () => {
	test("at most one call in flight per Player", () => {
		const { s, calls } = setup();
		s.submit("ROOM", "p1", img(1));
		s.submit("ROOM", "p1", img(2));
		s.submit("ROOM", "p1", img(3));
		expect(calls).toHaveLength(1);
		expect(s.inFlight("ROOM", "p1")).toBe(1);
		// other Players are independent
		s.submit("ROOM", "p2", img(9));
		expect(calls).toHaveLength(2);
	});

	test("each result carries the tag of its snapshot", async () => {
		const { s, calls, results } = setup();
		s.submit("ROOM", "p1", img(1), 1);
		s.submit("ROOM", "p1", img(2), 2);
		calls[0]?.resolve(judgement());
		await flush();
		calls[1]?.resolve(judgement());
		await flush();
		expect(results.map((r) => r.tag)).toEqual([1, 2]);
	});

	test("latest pending image wins, stale ones dropped", async () => {
		const { s, calls, results } = setup();
		s.submit("ROOM", "p1", img(1));
		s.submit("ROOM", "p1", img(2));
		s.submit("ROOM", "p1", img(3));
		calls[0]?.resolve(judgement());
		await flush();
		expect(results).toHaveLength(1);
		expect(calls).toHaveLength(2);
		expect(calls[1]?.jpeg[2]).toBe(3);
		calls[1]?.resolve(judgement());
		await flush();
		expect(calls).toHaveLength(2);
		expect(s.inFlight("ROOM", "p1")).toBe(0);
	});

	test("4 s timeout aborts, frees the slot, no retry", async () => {
		const { s, clock, calls, failures, logs } = setup();
		s.submit("ROOM", "p1", img(1));
		clock.advance(3999);
		expect(failures).toHaveLength(0);
		clock.advance(1);
		expect(calls[0]?.signal?.aborted).toBe(true);
		expect(failures).toEqual([{ room: "ROOM", playerId: "p1", n: 1 }]);
		expect(logs[0]?.status).toBe("timeout");
		expect(calls).toHaveLength(1); // not retried
		// late answer from the dropped call is ignored
		calls[0]?.resolve(judgement());
		await flush();
		s.submit("ROOM", "p1", img(2));
		expect(calls).toHaveLength(2);
	});

	test("timeout with a pending image starts the pending one", () => {
		const { s, clock, calls } = setup();
		s.submit("ROOM", "p1", img(1));
		s.submit("ROOM", "p1", img(2));
		clock.advance(4000);
		expect(calls).toHaveLength(2);
		expect(calls[1]?.jpeg[2]).toBe(2);
	});

	for (const status of [429, 529]) {
		test(`${status} backs off the whole room for 1 s`, async () => {
			const { s, clock, calls, failures } = setup();
			s.submit("ROOM", "p1", img(1));
			calls[0]?.reject(new JevError("rate", status));
			await flush();
			expect(failures).toHaveLength(1);
			s.submit("ROOM", "p1", img(2));
			s.submit("ROOM", "p2", img(3));
			s.submit("OTHER", "p1", img(4));
			expect(calls).toHaveLength(2); // only the other room went through
			clock.advance(999);
			expect(calls).toHaveLength(2);
			clock.advance(1);
			expect(calls).toHaveLength(4);
		});
	}

	test("500 does not back off", async () => {
		const { s, calls } = setup();
		s.submit("ROOM", "p1", img(1));
		calls[0]?.reject(new JevError("boom", 500));
		await flush();
		s.submit("ROOM", "p1", img(2));
		expect(calls).toHaveLength(2);
	});

	test("consecutive failures counted room-wide, reset on success", async () => {
		const { s, calls, failures, results } = setup();
		s.submit("ROOM", "p1", img(1));
		s.submit("ROOM", "p2", img(2));
		calls[0]?.reject(new Error("x"));
		calls[1]?.reject(new JevError("x", 500));
		await flush();
		s.submit("ROOM", "p1", img(3));
		calls[2]?.reject(new Error("x"));
		await flush();
		expect(failures.map((f) => f.n)).toEqual([1, 2, 3]);
		s.submit("ROOM", "p1", img(4));
		calls[3]?.resolve(judgement());
		await flush();
		expect(results).toHaveLength(1);
		s.submit("ROOM", "p1", img(5));
		calls[4]?.reject(new Error("x"));
		await flush();
		expect(failures.at(-1)?.n).toBe(1);
	});

	test("every call is logged with status, latency, tokens", async () => {
		const { s, calls, logs } = setup();
		s.submit("ROOM", "p1", img(1));
		calls[0]?.resolve(judgement());
		await flush();
		s.submit("ROOM", "p1", img(2));
		calls[1]?.reject(new JevError("x", 429));
		await flush();
		expect(logs).toEqual([
			{ room: "ROOM", playerId: "p1", status: "ok", latencyMs: 100, tokens: 500 },
			{ room: "ROOM", playerId: "p1", status: "429", latencyMs: 0, tokens: 0 },
		]);
	});
});
