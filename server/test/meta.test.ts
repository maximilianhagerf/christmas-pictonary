import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import { startServer } from "../src/app";
import { createMockJev } from "../src/jev";
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, JOIN_DESCRIPTION } from "../src/meta";

/** The client's source `index.html` stands in for the build: it holds the same head. */
const CLIENT_DIR = join(import.meta.dir, "../../client");

let stop: (() => void) | undefined;
afterEach(() => stop?.());

function app(publicOrigin?: string) {
	const a = startServer({ port: 0, distDir: CLIENT_DIR, publicOrigin, jev: createMockJev({ latencyMs: [0, 0] }) });
	stop = a.stop;
	return a.server.port as number;
}

/** Content of `<meta property|name="key">` in `html`. */
function meta(html: string, key: string): string | undefined {
	return html.match(new RegExp(`<meta\\s+(?:property|name)="${key}"\\s+content="([^"]*)"`))?.[1];
}

async function page(port: number, path: string, headers: Record<string, string> = {}): Promise<string> {
	const res = await fetch(`http://localhost:${port}${path}`, { headers });
	expect(res.headers.get("content-type")).toContain("text/html");
	return res.text();
}

test("index.html carries the default texts meta.ts swaps", async () => {
	const html = await Bun.file(join(CLIENT_DIR, "index.html")).text();
	expect(html).toContain(`<title>${DEFAULT_TITLE}</title>`);
	expect(meta(html, "og:title")).toBe(DEFAULT_TITLE);
	expect(meta(html, "twitter:title")).toBe(DEFAULT_TITLE);
	expect(html.match(/content="([^"]*)"/g)?.filter((c) => c.includes(DEFAULT_DESCRIPTION))).toHaveLength(3);
});

test("home page: default text, absolute URLs on the request's origin", async () => {
	const port = app();
	const html = await page(port, "/");
	expect(meta(html, "og:title")).toBe(DEFAULT_TITLE);
	expect(meta(html, "og:image")).toBe(`http://localhost:${port}/og.jpg`);
	expect(meta(html, "og:url")).toBe(`http://localhost:${port}/`);
});

test("Join link: names the Room in title and description", async () => {
	const port = app();
	const html = await page(port, "/join/abcd");
	expect(html).toContain("<title>Join room ABCD · Pic-ho-ho-nary</title>");
	expect(meta(html, "og:title")).toBe("Join room ABCD · Pic-ho-ho-nary");
	expect(meta(html, "twitter:title")).toBe("Join room ABCD · Pic-ho-ho-nary");
	expect(meta(html, "description")).toBe(JOIN_DESCRIPTION);
	expect(meta(html, "og:description")).toBe(JOIN_DESCRIPTION);
	expect(meta(html, "og:url")).toBe(`http://localhost:${port}/join/ABCD`);
});

test("anything but a 4-letter code keeps the default text", async () => {
	const port = app();
	for (const path of ["/join", "/join/ab", "/join/%3Cscript%3E", "/screen"]) {
		expect(meta(await page(port, path), "og:title")).toBe(DEFAULT_TITLE);
	}
});

test("PUBLIC_ORIGIN wins; behind a proxy, X-Forwarded-Proto sets https", async () => {
	let port = app("https://xmas.hagerf.se/");
	expect(meta(await page(port, "/join/WXYZ"), "og:image")).toBe("https://xmas.hagerf.se/og.jpg");
	stop?.();
	port = app();
	const proxied = await page(port, "/", { host: "tunnel.example.com", "x-forwarded-proto": "https" });
	expect(meta(proxied, "og:image")).toBe("https://tunnel.example.com/og.jpg");
});
