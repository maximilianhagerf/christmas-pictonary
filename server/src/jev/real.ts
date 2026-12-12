import { FESTIVE_MAX, WORD_IDS, WORDS, type WordId } from "@xmas/shared";
import { type JevClient, JevError, type JevJudgement } from "./types";

/** Jev System One endpoint. */
export const JEV_URL = "https://api.typesafe.ai/v1/systemone";
/** Default model when `JEV_MODEL` is unset. */
export const DEFAULT_JEV_MODEL = "jev-latest";
/** Optional state hint describing what kind of image Jev is looking at. */
export const SKETCH_HINT = "a quick hand-drawn sketch, coloured lines on white";

export interface RealJevOptions {
	apiKey: string;
	/** Default `jev-latest`. */
	model?: string;
	/** Add {@link SKETCH_HINT} to the state. Default off. */
	stateHint?: boolean;
	/** Image MIME type of the bytes passed to `judge`. Default `image/jpeg`. */
	contentType?: "image/jpeg" | "image/png";
	/** Override endpoint / fetch (tests). */
	url?: string;
	fetch?: typeof fetch;
}

const IMAGE_REF = "drawing-img";
const IMAGE_PART = "drawing";

const FESTIVE_LEVELS = [
	"Not festive at all; nothing about Christmas",
	"Slightly festive",
	"Somewhat festive",
	"Very festive",
	"Extremely festive; bursting with Christmas spirit",
] as const;

/**
 * Build the System One request body: one image, 3 questions (`word` Choice over the word list,
 * `hasText` Noul, `festive` Score 0–4). The image is referenced from `state.drawing`.
 */
export function buildJevRequest(model: string, stateHint = false) {
	const criteria = Object.fromEntries(WORDS.map((w) => [w.id, w.description]));
	return {
		model,
		state: stateHint ? { drawing: IMAGE_REF, note: SKETCH_HINT } : { drawing: IMAGE_REF },
		assets: { [IMAGE_REF]: { type: "image", part: IMAGE_PART } },
		questions: {
			word: {
				type: "choice",
				instructions: "Which Christmas thing is drawn in `drawing`?",
				criteria,
			},
			hasText: {
				type: "noul",
				instructions: "Does `drawing` contain written letters or words?",
			},
			festive: {
				type: "score",
				instructions: "How festive and Christmassy is `drawing`?",
				criteria: FESTIVE_LEVELS,
			},
		},
	};
}

interface JevResponse {
	answers?: {
		word?: { probabilities?: Record<string, number> };
		hasText?: { noul?: number };
		festive?: { score?: number };
	};
	usage?: { input_tokens?: number };
}

/**
 * Real Jev client: one multipart POST per drawing with header `TypeSafe-Danger-Zone-Images: true`.
 * Throws {@link JevError} (with HTTP status) on non-2xx or malformed answers.
 */
export function createRealJev(opts: RealJevOptions): JevClient {
	const model = opts.model || DEFAULT_JEV_MODEL;
	const url = opts.url ?? JEV_URL;
	const doFetch = opts.fetch ?? fetch;
	const type = opts.contentType ?? "image/jpeg";
	const requestJson = JSON.stringify(buildJevRequest(model, opts.stateHint));

	return {
		async judge(image, { signal } = {}): Promise<JevJudgement> {
			const form = new FormData();
			form.append("request", new Blob([requestJson], { type: "application/json" }));
			form.append(IMAGE_PART, new Blob([image as Uint8Array<ArrayBuffer>], { type }), `drawing.${type.slice(6)}`);

			const started = performance.now();
			const res = await doFetch(url, {
				method: "POST",
				headers: { Authorization: `Bearer ${opts.apiKey}`, "TypeSafe-Danger-Zone-Images": "true" },
				body: form,
				signal,
			});
			const latencyMs = Math.round(performance.now() - started);
			if (!res.ok) {
				const text = await res.text().catch(() => "");
				throw new JevError(`Jev HTTP ${res.status}: ${text.slice(0, 300)}`, res.status);
			}
			const body = (await res.json()) as JevResponse;
			const probs = body.answers?.word?.probabilities;
			const noul = body.answers?.hasText?.noul;
			const score = body.answers?.festive?.score;
			if (!probs || typeof noul !== "number" || typeof score !== "number") {
				throw new JevError(`Jev malformed answer: ${JSON.stringify(body).slice(0, 300)}`, res.status);
			}
			const probabilities = {} as Record<WordId, number>;
			for (const id of WORD_IDS) probabilities[id] = probs[id] ?? 0;

			return {
				probabilities,
				textProbability: noul,
				festive: Math.max(0, Math.min(FESTIVE_MAX, Math.round(score))),
				latencyMs,
				tokens: body.usage?.input_tokens ?? 0,
			};
		},
	};
}
