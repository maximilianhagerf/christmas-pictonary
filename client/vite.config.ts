import { networkInterfaces } from "node:os";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** First non-internal IPv4 address of this machine, so phones on the same wifi can reach the dev server. */
function lanIp(): string {
	for (const addrs of Object.values(networkInterfaces())) {
		for (const a of addrs ?? []) if (a.family === "IPv4" && !a.internal) return a.address;
	}
	return "";
}

// Dev: Vite on :5173 proxies the websocket to the Bun server on :3000.
export default defineConfig(({ command }) => ({
	plugins: [react(), tailwindcss()],
	define: { __LAN_IP__: JSON.stringify(command === "serve" ? lanIp() : "") },
	server: {
		host: true,
		proxy: { "/ws": { target: "ws://localhost:3000", ws: true } },
	},
}));
