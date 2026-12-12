import { createMockJev, type MockJevOptions } from "./mock";
import { createRealJev } from "./real";
import type { JevClient } from "./types";

export { createMockJev, type MockJevOptions } from "./mock";
export { buildJevRequest, createRealJev, DEFAULT_JEV_MODEL, type RealJevOptions, SKETCH_HINT } from "./real";
export { type JevClient, JevError, type JevJudgement } from "./types";

/**
 * Pick the Jev client from env: `JEV_MOCK=1` → mock. Otherwise the real client
 * (needs `TYPESAFE_API_KEY`; model from `JEV_MODEL`, default `jev-latest`; `JEV_STATE_HINT=1` adds the sketch hint).
 */
export function createJevClient(
	env: Record<string, string | undefined> = process.env,
	mock?: MockJevOptions,
): JevClient {
	if (env.JEV_MOCK === "1") return createMockJev(mock);
	const apiKey = env.TYPESAFE_API_KEY;
	if (!apiKey) throw new Error("TYPESAFE_API_KEY missing; set it or JEV_MOCK=1");
	return createRealJev({ apiKey, model: env.JEV_MODEL, stateHint: env.JEV_STATE_HINT === "1" });
}
