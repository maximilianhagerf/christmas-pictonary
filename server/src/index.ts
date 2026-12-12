/**
 * Server entry: one Bun.serve process serving the built client (client/dist) and the websocket at `/ws`.
 * Jev client from env (`JEV_MOCK=1` → mock, `OPENROUTER_API_KEY` → OpenRouter, else `TYPESAFE_API_KEY`). See `app.ts`.
 */
import { startServer } from "./app";
import { createJevClient } from "./jev";

const port = Number(process.env.PORT ?? 3000);
const jev = createJevClient();
const app = startServer({ port, jev });

console.log(
	`server listening on http://localhost:${app.server.port} (jev: ${process.env.JEV_MOCK === "1" ? "mock" : process.env.OPENROUTER_API_KEY ? "openrouter" : "typesafe"})`,
);
