/**
 * Server entry: one Bun.serve process serving the built client (client/dist) and the websocket at `/ws`.
 * Jev client from env (`JEV_MOCK=1` → mock, `OPENROUTER_API_KEY` → OpenRouter, else `TYPESAFE_API_KEY`). See `app.ts`.
 * Limits from env (defaults in brackets): `JUDGE_DAILY_USD` [1] Judge budget per UTC day, `MAX_ROOMS` [100],
 * `ROOMS_PER_IP_PER_HOUR` [10, none with the mock judge: it costs nothing], `ALLOWED_ORIGINS` (comma-separated, besides our own origin),
 * `PUBLIC_ORIGIN` origin for link-preview URLs (default: each request's own).
 */
import { startServer } from "./app";
import { createJevClient, jevKind } from "./jev";

/** Positive number from env `name`, else `fallback`. */
function envNumber(name: string, fallback: number): number {
	const n = Number(process.env[name]);
	return process.env[name] && Number.isFinite(n) && n >= 0 ? n : fallback;
}

const port = Number(process.env.PORT ?? 3000);
const jev = createJevClient();
const app = startServer({
	port,
	jev,
	judge: jevKind(),
	judgeDailyUsd: envNumber("JUDGE_DAILY_USD", 1),
	maxRooms: envNumber("MAX_ROOMS", 100),
	roomsPerIpPerHour: jevKind() === "mock" ? undefined : envNumber("ROOMS_PER_IP_PER_HOUR", 10),
	allowedOrigins: (process.env.ALLOWED_ORIGINS ?? "")
		.split(",")
		.map((o) => o.trim())
		.filter(Boolean),
	publicOrigin: process.env.PUBLIC_ORIGIN || undefined,
});

console.log(`server listening on http://localhost:${app.server.port} (jev: ${jevKind()})`);
