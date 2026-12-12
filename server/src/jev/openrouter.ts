import { FESTIVE_MAX, WORD_IDS, WORDS, type WordId } from "@xmas/shared";
import { clampFestive, type HttpJudgeOptions, malformed, postJudge, TEXT_INSTRUCTIONS } from "./http";
import type { JevClient, JevJudgement } from "./types";

/** OpenRouter chat completions endpoint (OpenAI-compatible). */
export const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
/** Default vision model when `OPENROUTER_MODEL` is unset: fast, cheap, supports structured outputs. */
export const DEFAULT_OPENROUTER_MODEL = "google/gemini-3.1-flash-lite";

/** OpenRouter judge options; `model` defaults to {@link DEFAULT_OPENROUTER_MODEL}. */
export type OpenRouterJevOptions = HttpJudgeOptions;

const PROMPT = [
	"You judge a Christmas Pictionary game. The image is a quick hand-drawn sketch, coloured lines on white.",
	"Answer three questions about it:",
	"1. `word`: for EVERY option below, the probability (0..1) that the sketch shows it. Probabilities sum to 1.",
	...WORDS.map((w) => `   - ${w.id}: ${w.description}`),
	`2. \`hasText\`: probability (0..1) for: ${TEXT_INSTRUCTIONS}`,
	"3. `festive`: integer 0..4, how festive and Christmassy the sketch is (0 = not at all, 4 = bursting with Christmas spirit).",
].join("\n");

/** JSON schema for the structured answer: one probability per word id, text probability, festive score. */
export function buildAnswerSchema() {
	const prob = { type: "number", minimum: 0, maximum: 1 };
	return {
		type: "object",
		properties: {
			word: {
				type: "object",
				properties: Object.fromEntries(WORD_IDS.map((id) => [id, prob])),
				required: [...WORD_IDS],
				additionalProperties: false,
			},
			hasText: prob,
			festive: { type: "integer", minimum: 0, maximum: FESTIVE_MAX },
		},
		required: ["word", "hasText", "festive"],
		additionalProperties: false,
	};
}

/** Build the chat completions body: one user message with the prompt and the image as a data URL. */
export function buildOpenRouterRequest(model: string, image: Uint8Array, contentType: string) {
	const dataUrl = `data:${contentType};base64,${Buffer.from(image).toString("base64")}`;
	return {
		model,
		temperature: 0,
		messages: [
			{
				role: "user",
				content: [
					{ type: "text", text: PROMPT },
					{ type: "image_url", image_url: { url: dataUrl } },
				],
			},
		],
		response_format: {
			type: "json_schema",
			json_schema: { name: "judgement", strict: true, schema: buildAnswerSchema() },
		},
	};
}

interface OpenRouterResponse {
	choices?: { message?: { content?: string | null } }[];
	usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
}

interface Answer {
	word?: Record<string, unknown>;
	hasText?: unknown;
	festive?: unknown;
}

/**
 * Jev-compatible judge backed by an OpenRouter vision model with structured outputs.
 * Word probabilities are normalised to sum to 1. Throws {@link JevError} (with HTTP status) on non-2xx
 * or malformed answers, so the scheduler's 429/529 back-off still applies.
 */
export function createOpenRouterJev(opts: OpenRouterJevOptions): JevClient {
	const model = opts.model || DEFAULT_OPENROUTER_MODEL;
	const url = opts.url ?? OPENROUTER_URL;
	const doFetch = opts.fetch ?? fetch;
	const type = opts.contentType ?? "image/jpeg";

	return {
		async judge(image, { signal } = {}): Promise<JevJudgement> {
			const { body, latencyMs, status } = await postJudge<OpenRouterResponse>("OpenRouter", doFetch, url, {
				headers: {
					Authorization: `Bearer ${opts.apiKey}`,
					"Content-Type": "application/json",
					"X-Title": "Christmas Pictionary",
				},
				body: JSON.stringify(buildOpenRouterRequest(model, image, type)),
				signal,
			});
			let answer: Answer;
			try {
				answer = JSON.parse(body.choices?.[0]?.message?.content ?? "") as Answer;
			} catch {
				malformed("OpenRouter", body, status);
			}
			const { word, hasText, festive } = answer;
			if (!word || typeof hasText !== "number" || typeof festive !== "number") malformed("OpenRouter", answer, status);

			const probabilities = {} as Record<WordId, number>;
			let sum = 0;
			for (const id of WORD_IDS) {
				const p = word[id];
				probabilities[id] = typeof p === "number" && p > 0 ? p : 0;
				sum += probabilities[id];
			}
			if (sum > 0) for (const id of WORD_IDS) probabilities[id] /= sum;

			const usage = body.usage ?? {};
			return {
				probabilities,
				textProbability: Math.max(0, Math.min(1, hasText)),
				festive: clampFestive(festive),
				latencyMs,
				tokens: (usage.prompt_tokens ?? 0) + (usage.completion_tokens ?? 0),
				costUsd: usage.cost,
			};
		},
	};
}
