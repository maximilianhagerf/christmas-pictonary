import { describe, expect, test } from "bun:test";
import { WORD_IDS } from "@xmas/shared";
import { createJevClient, createMockJev } from "../src/jev";

const jpeg = new Uint8Array([0xff, 0xd8, 0, 0]);

describe("mock Jev", () => {
	test("returns plausible judgement", async () => {
		const jev = createMockJev({ latencyMs: [0, 0] });
		for (let i = 0; i < 50; i++) {
			const j = await jev.judge(jpeg);
			const probs = Object.values(j.probabilities);
			expect(probs.length).toBe(WORD_IDS.length);
			expect(probs.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
			for (const p of probs) expect(p).toBeGreaterThanOrEqual(0);
			expect(j.textProbability).toBeGreaterThanOrEqual(0);
			expect(j.textProbability).toBeLessThanOrEqual(1);
			expect([0, 1, 2, 3, 4]).toContain(j.festive);
			expect(j.tokens).toBeGreaterThan(0);
		}
	});
	test("hint word is sometimes the top pick", async () => {
		const jev = createMockJev({ latencyMs: [0, 0], hint: () => "snowman" });
		let hits = 0;
		for (let i = 0; i < 100; i++) {
			const { probabilities } = await jev.judge(jpeg);
			const top = Object.entries(probabilities).sort((a, b) => b[1] - a[1])[0]?.[0];
			if (top === "snowman") hits++;
		}
		expect(hits).toBeGreaterThan(20);
	});
	test("respects abort", async () => {
		const jev = createMockJev({ latencyMs: [1000, 1000] });
		const ac = new AbortController();
		const p = jev.judge(jpeg, { signal: ac.signal });
		ac.abort(new Error("timeout"));
		await expect(p).rejects.toThrow("timeout");
	});
	test("factory picks mock with JEV_MOCK=1", () => {
		expect(createJevClient({ JEV_MOCK: "1" })).toBeDefined();
		expect(() => createJevClient({})).toThrow();
	});
});
