import { WORD_IDS, WORDS, type WordId } from "@xmas/shared";
import { clampFestive, type HttpJudgeOptions, malformed, postJudge, TEXT_INSTRUCTIONS } from "./http";
import type { JevClient, JevJudgement } from "./types";

/** Jev System One endpoint (TypeSafe direct). */
export const JEV_URL = "https://api.typesafe.ai/v1/systemone";
/** Jev via OpenRouter: decisions endpoint (same questions, JSON body with base64 image assets). */
export const OPENROUTER_JEV_URL = "https://openrouter.ai/api/alpha/decisions";
/** Default model when `JEV_MODEL` is unset, TypeSafe direct. */
export const DEFAULT_JEV_MODEL = "jev-latest";
/** Default model when `JEV_MODEL` is unset, via OpenRouter. Pinned so scoring can't change silently. */
export const DEFAULT_OPENROUTER_JEV_MODEL = "typesafe/jev-1.14";
/** Optional state hint describing what kind of image Jev is looking at. */
export const SKETCH_HINT = "a quick hand-drawn sketch in one dark ink on white, drawn on a phone in under a minute";

export interface RealJevOptions extends HttpJudgeOptions {
	/** Add {@link SKETCH_HINT} to the state. Default off. */
	stateHint?: boolean;
	/**
	 * Where Jev is called. `typesafe` (default): multipart POST to TypeSafe with `TYPESAFE_API_KEY`.
	 * `openrouter`: JSON POST to OpenRouter's decisions endpoint with `OPENROUTER_API_KEY`.
	 */
	via?: "typesafe" | "openrouter";
}

/** How the drawing is attached: a multipart part (TypeSafe) or inline base64 (OpenRouter). */
type ImageAsset = { type: "image"; part: string } | { type: "image"; format: "jpeg" | "png"; data_base64: string };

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
 * `hasText` Noul, `festive` Score 0–4). The image is referenced from `state.drawing`; `asset` says how it
 * is attached (default: TypeSafe multipart part).
 */
export function buildJevRequest(
	model: string,
	stateHint = false,
	asset: ImageAsset = { type: "image", part: IMAGE_PART },
) {
	const criteria = Object.fromEntries(WORDS.map((w) => [w.id, w.description]));
	return {
		model,
		state: stateHint ? { drawing: IMAGE_REF, note: SKETCH_HINT } : { drawing: IMAGE_REF },
		assets: { [IMAGE_REF]: asset },
		questions: {
			word: {
				type: "choice",
				instructions: "Which Christmas thing is drawn in `drawing`?",
				criteria,
			},
			hasText: {
				type: "noul",
				instructions: TEXT_INSTRUCTIONS.replace("the drawing", "`drawing`"),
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
	usage?: { input_tokens?: number; cost?: number };
}

/**
 * Real Jev client, one POST per drawing. TypeSafe direct: multipart with header
 * `TypeSafe-Danger-Zone-Images: true`. Via OpenRouter: JSON with the image inline as base64.
 * Throws {@link JevError} (with HTTP status) on non-2xx or malformed answers.
 */
export function createRealJev(opts: RealJevOptions): JevClient {
	const viaOpenRouter = opts.via === "openrouter";
	const model = opts.model || (viaOpenRouter ? DEFAULT_OPENROUTER_JEV_MODEL : DEFAULT_JEV_MODEL);
	const url = opts.url ?? (viaOpenRouter ? OPENROUTER_JEV_URL : JEV_URL);
	const doFetch = opts.fetch ?? fetch;
	const type = opts.contentType ?? "image/jpeg";
	const label = viaOpenRouter ? "Jev (OpenRouter)" : "Jev";
	const multipartJson = JSON.stringify(buildJevRequest(model, opts.stateHint));

	const requestInit = (image: Uint8Array): RequestInit => {
		if (viaOpenRouter) {
			const asset = {
				type: "image",
				format: type === "image/png" ? "png" : "jpeg",
				data_base64: Buffer.from(image).toString("base64"),
			} as const;
			return {
				headers: { Authorization: `Bearer ${opts.apiKey}`, "Content-Type": "application/json" },
				body: JSON.stringify(buildJevRequest(model, opts.stateHint, asset)),
			};
		}
		const form = new FormData();
		form.append("request", new Blob([multipartJson], { type: "application/json" }));
		form.append(IMAGE_PART, new Blob([image as Uint8Array<ArrayBuffer>], { type }), `drawing.${type.slice(6)}`);
		return {
			headers: { Authorization: `Bearer ${opts.apiKey}`, "TypeSafe-Danger-Zone-Images": "true" },
			body: form,
		};
	};

	return {
		async judge(image, { signal } = {}): Promise<JevJudgement> {
			const { body, latencyMs, status } = await postJudge<JevResponse>(label, doFetch, url, {
				...requestInit(image),
				signal,
			});
			const probs = body.answers?.word?.probabilities;
			const noul = body.answers?.hasText?.noul;
			const score = body.answers?.festive?.score;
			if (!probs || typeof noul !== "number" || typeof score !== "number") malformed(label, body, status);
			const probabilities = {} as Record<WordId, number>;
			for (const id of WORD_IDS) probabilities[id] = probs[id] ?? 0;

			return {
				probabilities,
				textProbability: noul,
				festive: clampFestive(score),
				latencyMs,
				tokens: body.usage?.input_tokens ?? 0,
				costUsd: body.usage?.cost,
			};
		},
	};
}
