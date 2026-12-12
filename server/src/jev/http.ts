import { FESTIVE_MAX } from "@xmas/shared";
import { JevError } from "./types";

/** Options shared by the HTTP-backed judges (TypeSafe Jev, OpenRouter). */
export interface HttpJudgeOptions {
	apiKey: string;
	/** Model id; each judge has its own default. */
	model?: string;
	/** Image MIME type of the bytes passed to `judge`. Default `image/jpeg`. */
	contentType?: "image/jpeg" | "image/png";
	/** Override endpoint / fetch (tests). */
	url?: string;
	fetch?: typeof fetch;
}

/**
 * POST and time the call. Throws {@link JevError} with the HTTP status on non-2xx (`label` prefixes the message),
 * so the scheduler's 429/529 back-off applies. Returns the parsed JSON body and latency.
 */
export async function postJudge<T>(
	label: string,
	doFetch: typeof fetch,
	url: string,
	init: RequestInit,
): Promise<{ body: T; latencyMs: number; status: number }> {
	const started = performance.now();
	const res = await doFetch(url, { ...init, method: "POST" });
	const latencyMs = Math.round(performance.now() - started);
	if (!res.ok) {
		const text = await res.text().catch(() => "");
		throw new JevError(`${label} HTTP ${res.status}: ${text.slice(0, 300)}`, res.status);
	}
	return { body: (await res.json()) as T, latencyMs, status: res.status };
}

/** Throw a {@link JevError} for an answer that does not have the expected shape. */
export function malformed(label: string, data: unknown, status: number): never {
	throw new JevError(`${label} malformed answer: ${JSON.stringify(data).slice(0, 300)}`, status);
}

/** Round and clamp a festive score to 0..FESTIVE_MAX. */
export function clampFestive(score: number): number {
	return Math.max(0, Math.min(FESTIVE_MAX, Math.round(score)));
}

/** Instruction for the "has text" question. Strict on purpose: first strokes often look a bit like letters. */
export const TEXT_INSTRUCTIONS =
	"Does the drawing contain clearly written, legible letters or words (someone writing instead of drawing)? " +
	"Single strokes, scribbles, shapes or parts of a drawing that merely resemble a letter do not count.";
