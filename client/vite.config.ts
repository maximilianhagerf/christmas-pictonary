import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Dev: Vite on :5173 proxies the websocket to the Bun server on :3000.
export default defineConfig({
	plugins: [react(), tailwindcss()],
	server: {
		host: true,
		proxy: { "/ws": { target: "ws://localhost:3000", ws: true } },
	},
});
