import type { WordId } from "@xmas/shared";

/** Jev's answer for one drawing: all 3 questions from one call. */
export interface JevJudgement {
	/** Probability for every word in the word list (sums to ~1). */
	probabilities: Record<WordId, number>;
	/** Probability the image contains written letters or words. */
	textProbability: number;
	/** Festiveness score 0–4. */
	festive: number;
	/** Wall-clock latency of the call. */
	latencyMs: number;
	/** Input tokens billed. */
	tokens: number;
	/** Actual USD cost of the call when the provider reports it (OpenRouter); else estimated from tokens. */
	costUsd?: number;
}

/** Judges a 512×512 JPEG drawing. Rejects on HTTP error / timeout / abort. */
export interface JevClient {
	judge(jpeg: Uint8Array, opts?: { signal?: AbortSignal }): Promise<JevJudgement>;
}

/** Error thrown by Jev clients; `status` is the HTTP status when known (429/529 trigger back-off). */
export class JevError extends Error {
	constructor(
		message: string,
		readonly status?: number,
	) {
		super(message);
		this.name = "JevError";
	}
}
