import { WORD_IDS, type WordId } from "@xmas/shared";
import type { JevClient, JevJudgement } from "./types";

export interface MockJevOptions {
	/** RNG in [0,1). Default `Math.random`. Inject for deterministic tests. */
	random?: () => number;
	/** Simulated latency range in ms. Default 150–600. Use `[0, 0]` in tests. */
	latencyMs?: [number, number];
	/** Word the mock leans toward (e.g. the current round's Word), so rounds can be won. */
	hint?: () => WordId | undefined;
}

/**
 * Mock Jev: random but plausible answers, no network. Enabled with `JEV_MOCK=1`.
 * Picks a top word (the hint ~50% of the time), gives it 0.2–0.95 and spreads the rest
 * randomly; text is usually low with an occasional cheater spike.
 */
export function createMockJev(opts: MockJevOptions = {}): JevClient {
	const rand = opts.random ?? Math.random;
	const [minMs, maxMs] = opts.latencyMs ?? [150, 600];

	return {
		async judge(jpeg, { signal } = {}): Promise<JevJudgement> {
			const latencyMs = Math.round(minMs + rand() * (maxMs - minMs));
			if (latencyMs > 0) await sleep(latencyMs, signal);
			signal?.throwIfAborted();

			const hinted = opts.hint?.();
			const top: WordId = hinted && rand() < 0.5 ? hinted : (WORD_IDS[Math.floor(rand() * WORD_IDS.length)] ?? "tree");
			const topP = 0.2 + rand() * 0.75;

			const weights = WORD_IDS.map((id) => (id === top ? 0 : rand()));
			const sum = weights.reduce((a, b) => a + b, 0) || 1;
			const probabilities = {} as Record<WordId, number>;
			WORD_IDS.forEach((id, i) => {
				probabilities[id] = id === top ? topP : ((weights[i] ?? 0) / sum) * (1 - topP);
			});

			return {
				probabilities,
				textProbability: rand() < 0.05 ? 0.7 + rand() * 0.3 : rand() * 0.15,
				festive: Math.floor(rand() * 5),
				latencyMs,
				tokens: 400 + Math.floor(jpeg.length / 100),
			};
		},
	};
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		const t = setTimeout(resolve, ms);
		signal?.addEventListener(
			"abort",
			() => {
				clearTimeout(t);
				reject(signal.reason);
			},
			{ once: true },
		);
	});
}
