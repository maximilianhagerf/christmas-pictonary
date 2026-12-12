/**
 * Server entry: one Bun.serve process serving the built client (client/dist) and the websocket at `/ws`.
 * Websocket handling is a placeholder until the room engine lands (#5, #6).
 */
import { join } from "node:path";
import { WS_PATH } from "@xmas/shared";

const PORT = Number(process.env.PORT ?? 3000);
const DIST = join(import.meta.dir, "../../client/dist");

const PLACEHOLDER = `<!doctype html><html><head><meta charset="utf-8"><title>Christmas Pictionary vs Jev</title></head>
<body style="font-family:sans-serif;text-align:center;padding:4rem;background:#14532d;color:white">
<h1>🎄 Christmas Pictionary vs Jev</h1><p>Server up. Client not built yet (run <code>bun run build</code>, or use the Vite dev server).</p></body></html>`;

async function serveStatic(pathname: string): Promise<Response> {
	const safe = pathname.replace(/\.\.+/g, "");
	const file = Bun.file(join(DIST, safe === "/" ? "index.html" : safe));
	if (await file.exists()) return new Response(file);
	// SPA fallback
	const index = Bun.file(join(DIST, "index.html"));
	if (await index.exists()) return new Response(index);
	return new Response(PLACEHOLDER, { headers: { "content-type": "text/html; charset=utf-8" } });
}

const server = Bun.serve({
	port: PORT,
	fetch(req, srv) {
		const url = new URL(req.url);
		if (url.pathname === WS_PATH) {
			if (srv.upgrade(req)) return;
			return new Response("Upgrade failed", { status: 400 });
		}
		if (url.pathname === "/health") return new Response("ok");
		return serveStatic(url.pathname);
	},
	websocket: {
		message(ws, message) {
			// Placeholder: echo nothing meaningful until the room engine lands.
			if (typeof message === "string")
				ws.send(JSON.stringify({ type: "error", code: "bad_state", message: "not implemented" }));
		},
	},
});

console.log(`server listening on http://localhost:${server.port}`);
