import { createMockJev, type MockJevOptions } from "./mock";
import { createOpenRouterJev } from "./openrouter";
import { createRealJev } from "./real";
import type { JevClient } from "./types";

export { createMockJev, type MockJevOptions } from "./mock";
export {
	buildAnswerSchema,
	buildOpenRouterRequest,
	createOpenRouterJev,
	DEFAULT_OPENROUTER_MODEL,
	type OpenRouterJevOptions,
} from "./openrouter";
export { buildJevRequest, createRealJev, DEFAULT_JEV_MODEL, type RealJevOptions, SKETCH_HINT } from "./real";
export { type JevClient, JevError, type JevJudgement } from "./types";

/** Which judge `createJevClient` picks for this env. */
export function jevKind(env: Record<string, string | undefined> = process.env): "mock" | "openrouter" | "typesafe" {
	if (env.JEV_MOCK === "1") return "mock";
	return env.OPENROUTER_API_KEY ? "openrouter" : "typesafe";
}

/**
 * Pick the Jev client from env: `JEV_MOCK=1` → mock. `OPENROUTER_API_KEY` set → OpenRouter vision model
 * (model from `OPENROUTER_MODEL`). Otherwise TypeSafe Jev (needs `TYPESAFE_API_KEY`; model from `JEV_MODEL`,
 * default `jev-latest`; `JEV_STATE_HINT=1` adds the sketch hint).
 */
export function createJevClient(
	env: Record<string, string | undefined> = process.env,
	mock?: MockJevOptions,
): JevClient {
	const kind = jevKind(env);
	if (kind === "mock") return createMockJev(mock);
	if (kind === "openrouter" && env.OPENROUTER_API_KEY)
		return createOpenRouterJev({ apiKey: env.OPENROUTER_API_KEY, model: env.OPENROUTER_MODEL });
	const apiKey = env.TYPESAFE_API_KEY;
	if (!apiKey) throw new Error("OPENROUTER_API_KEY or TYPESAFE_API_KEY missing; set one or JEV_MOCK=1");
	return createRealJev({ apiKey, model: env.JEV_MODEL, stateHint: env.JEV_STATE_HINT === "1" });
}
