import { createMockJev, type MockJevOptions } from "./mock";
import type { JevClient } from "./types";

export { createMockJev, type MockJevOptions } from "./mock";
export { type JevClient, JevError, type JevJudgement } from "./types";

/**
 * Pick the Jev client from env: `JEV_MOCK=1` → mock. Otherwise the real client
 * (needs `TYPESAFE_API_KEY`; model from `JEV_MODEL`, default `jev-latest`).
 */
export function createJevClient(
	env: Record<string, string | undefined> = process.env,
	mock?: MockJevOptions,
): JevClient {
	if (env.JEV_MOCK === "1") return createMockJev(mock);
	// Real client lands with the sketch test / websocket wiring issues (#4, #6).
	throw new Error("Real Jev client not implemented yet; set JEV_MOCK=1");
}
