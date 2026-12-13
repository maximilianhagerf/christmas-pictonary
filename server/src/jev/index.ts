import type { JudgeKind } from "@xmas/shared";
import { createMockJev, type MockJevOptions } from "./mock";
import { createOpenRouterJev } from "./openrouter";
import { createRealJev } from "./real";
import type { JevClient } from "./types";

/** Which judge `createJevClient` picks for this env. */
export type { JudgeKind } from "@xmas/shared";
export { createMockJev, type MockJevOptions } from "./mock";
export {
	buildAnswerSchema,
	buildOpenRouterRequest,
	createOpenRouterJev,
	DEFAULT_OPENROUTER_MODEL,
	type OpenRouterJevOptions,
} from "./openrouter";
export {
	buildJevRequest,
	createRealJev,
	DEFAULT_JEV_MODEL,
	DEFAULT_OPENROUTER_JEV_MODEL,
	OPENROUTER_JEV_URL,
	type RealJevOptions,
	SKETCH_HINT,
} from "./real";
export { type JevClient, JevError, type JevJudgement } from "./types";

/**
 * Judge selection: `JEV_MOCK=1` → mock. `JUDGE=gemini` → Gemini (any OpenRouter vision model, `OPENROUTER_MODEL`).
 * `JUDGE=jev-direct` → Jev direct from TypeSafe (`TYPESAFE_API_KEY`). Otherwise `OPENROUTER_API_KEY` → Jev via
 * OpenRouter (default); only `TYPESAFE_API_KEY` → Jev direct.
 */
export function jevKind(env: Record<string, string | undefined> = process.env): JudgeKind {
	if (env.JEV_MOCK === "1") return "mock";
	if (env.JUDGE === "gemini") return "gemini";
	if (env.JUDGE === "jev-direct") return "jev-typesafe";
	return env.OPENROUTER_API_KEY || !env.TYPESAFE_API_KEY ? "jev-openrouter" : "jev-typesafe";
}

/**
 * Build the judge from env (see {@link jevKind}). `JEV_MODEL` overrides the Jev model
 * (default `typesafe/jev-1.14` via OpenRouter, `jev-latest` direct); `JEV_STATE_HINT=1` adds the sketch hint.
 */
export function createJevClient(
	env: Record<string, string | undefined> = process.env,
	mock?: MockJevOptions,
): JevClient {
	const kind = jevKind(env);
	if (kind === "mock") return createMockJev(mock);
	const stateHint = env.JEV_STATE_HINT === "1";
	if (kind === "jev-typesafe") {
		if (!env.TYPESAFE_API_KEY) throw new Error("TYPESAFE_API_KEY missing; needed for JUDGE=jev-direct");
		return createRealJev({ apiKey: env.TYPESAFE_API_KEY, model: env.JEV_MODEL, stateHint });
	}
	const apiKey = env.OPENROUTER_API_KEY;
	if (!apiKey) throw new Error("OPENROUTER_API_KEY or TYPESAFE_API_KEY missing; set one or JEV_MOCK=1");
	if (kind === "gemini") return createOpenRouterJev({ apiKey, model: env.OPENROUTER_MODEL });
	return createRealJev({ apiKey, via: "openrouter", model: env.JEV_MODEL, stateHint });
}
