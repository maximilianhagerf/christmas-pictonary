import { mkdir, readdir, writeFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** First non-internal IPv4 address of this machine, so phones on the same wifi can reach the dev server. */
function lanIp(): string {
	for (const addrs of Object.values(networkInterfaces())) {
		for (const a of addrs ?? []) if (a.family === "IPv4" && !a.internal) return a.address;
	}
	return "";
}

/** Where the Doodle set lives: the folder `bun run sketch` reads (git-ignored). */
const DOODLE_DIR = fileURLToPath(new URL("../sketch-test/images", import.meta.url));

/** Saved doodles per Word id, from `<word>__<n>.jpg` file names. Also returns the highest `n` per Word. */
async function doodleCounts(): Promise<{ counts: Record<string, number>; max: Record<string, number> }> {
	const counts: Record<string, number> = {};
	const max: Record<string, number> = {};
	const files = await readdir(DOODLE_DIR).catch(() => [] as string[]);
	for (const f of files) {
		const m = f.match(/^([a-z_]+)__(\d+)\.jpg$/);
		if (!m?.[1] || !m[2]) continue;
		counts[m[1]] = (counts[m[1]] ?? 0) + 1;
		max[m[1]] = Math.max(max[m[1]] ?? 0, Number(m[2]));
	}
	return { counts, max };
}

/**
 * Dev-only Doodle set endpoints for `/doodle` (exist only under `vite serve`, never in the build):
 * `GET /__doodle/counts` → `{ [wordId]: saved }`; `POST /__doodle/save?word=<id>` with a JPEG body writes
 * `sketch-test/images/<id>__<n>.jpg` (next free `n`) and answers `{ file, count }`.
 */
function doodleSave(): Plugin {
	return {
		name: "doodle-save",
		apply: "serve",
		configureServer(server) {
			server.middlewares.use("/__doodle", async (req, res) => {
				const url = new URL(req.url ?? "/", "http://x");
				const send = (status: number, body: unknown) => {
					res.statusCode = status;
					res.setHeader("Content-Type", "application/json");
					res.end(JSON.stringify(body));
				};
				try {
					if (req.method === "GET" && url.pathname === "/counts") return send(200, (await doodleCounts()).counts);
					const word = url.searchParams.get("word") ?? "";
					if (req.method !== "POST" || url.pathname !== "/save" || !/^[a-z_]+$/.test(word))
						return send(400, { error: "bad request" });
					const chunks: Buffer[] = [];
					for await (const c of req) chunks.push(c as Buffer);
					const jpeg = Buffer.concat(chunks);
					if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return send(400, { error: "not a JPEG" });
					await mkdir(DOODLE_DIR, { recursive: true });
					const { counts, max } = await doodleCounts();
					const file = `${word}__${(max[word] ?? 0) + 1}.jpg`;
					await writeFile(join(DOODLE_DIR, file), jpeg, { flag: "wx" });
					send(200, { file, count: (counts[word] ?? 0) + 1 });
				} catch (e) {
					send(500, { error: String(e) });
				}
			});
		},
	};
}

// Dev: Vite on :5173 proxies the websocket to the Bun server on :3000.
export default defineConfig(({ command }) => ({
	plugins: [react(), tailwindcss(), doodleSave()],
	define: { __LAN_IP__: JSON.stringify(command === "serve" ? lanIp() : "") },
	server: {
		host: true,
		proxy: { "/ws": { target: "ws://localhost:3000", ws: true } },
	},
}));
