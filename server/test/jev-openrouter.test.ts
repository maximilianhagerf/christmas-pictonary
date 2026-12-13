import { describe, expect, test } from "bun:test";
import { WORD_IDS } from "@xmas/shared";
import { createJevClient, createOpenRouterJev, DEFAULT_OPENROUTER_MODEL, JevError, jevKind } from "../src/jev";

const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3]);

function fakeFetch(status: number, body: unknown) {
	const calls: { url: string; init: RequestInit }[] = [];
	const fn = (async (url: string, init: RequestInit) => {
		calls.push({ url, init });
		return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
	}) as unknown as typeof fetch;
	return { fn, calls };
}

function completion(answer: unknown, usage = { prompt_tokens: 1200, completion_tokens: 80, cost: 0.0004 }) {
	return { choices: [{ message: { content: JSON.stringify(answer) } }], usage };
}

describe("OpenRouter Jev", () => {
	test("sends image as data URL with strict json_schema, default model and bearer key", async () => {
		const { fn, calls } = fakeFetch(200, completion({ word: { tree: 1 }, hasText: 0, festive: 3 }));
		await createOpenRouterJev({ apiKey: "k", fetch: fn }).judge(jpeg);

		const init = calls[0]?.init ?? {};
		expect((init.headers as Record<string, string>).Authorization).toBe("Bearer k");
		const req = JSON.parse(init.body as string);
		expect(req.model).toBe(DEFAULT_OPENROUTER_MODEL);
		expect(req.response_format.json_schema.strict).toBe(true);
		expect(req.response_format.json_schema.schema.properties.word.required).toEqual([...WORD_IDS]);
		const image = req.messages[0].content.find((c: { type: string }) => c.type === "image_url");
		expect(image.image_url.url).toBe(`data:image/jpeg;base64,${Buffer.from(jpeg).toString("base64")}`);
	});

	test("normalises word probabilities, clamps festive, reports tokens and cost", async () => {
		const { fn } = fakeFetch(200, completion({ word: { tree: 0.6, star: 0.2 }, hasText: 0.05, festive: 7 }));
		const j = await createOpenRouterJev({ apiKey: "k", fetch: fn }).judge(jpeg);

		expect(j.probabilities.tree).toBeCloseTo(0.75);
		expect(j.probabilities.star).toBeCloseTo(0.25);
		expect(j.probabilities.santa).toBe(0);
		expect(j.textProbability).toBe(0.05);
		expect(j.festive).toBe(4);
		expect(j.tokens).toBe(1280);
		expect(j.costUsd).toBe(0.0004);
	});

	test("non-2xx throws JevError with status (429 back-off)", async () => {
		const { fn } = fakeFetch(429, "rate limited");
		const err = await createOpenRouterJev({ apiKey: "k", fetch: fn })
			.judge(jpeg)
			.catch((e) => e);
		expect(err).toBeInstanceOf(JevError);
		expect(err.status).toBe(429);
	});

	test("non-JSON content throws JevError", async () => {
		const { fn } = fakeFetch(200, { choices: [{ message: { content: "a tree, I think" } }] });
		await expect(createOpenRouterJev({ apiKey: "k", fetch: fn }).judge(jpeg)).rejects.toBeInstanceOf(JevError);
	});

	test("judge selection: Jev via OpenRouter by default, JUDGE=gemini backup, TypeSafe-only key, mock", () => {
		expect(jevKind({ OPENROUTER_API_KEY: "k" })).toBe("jev-openrouter");
		expect(jevKind({ OPENROUTER_API_KEY: "k", TYPESAFE_API_KEY: "t" })).toBe("jev-openrouter");
		expect(jevKind({ OPENROUTER_API_KEY: "k", JUDGE: "gemini" })).toBe("gemini");
		expect(jevKind({ TYPESAFE_API_KEY: "t" })).toBe("jev-typesafe");
		expect(jevKind({ OPENROUTER_API_KEY: "k", TYPESAFE_API_KEY: "t", JUDGE: "jev-direct" })).toBe("jev-typesafe");
		expect(jevKind({ JEV_MOCK: "1", OPENROUTER_API_KEY: "k" })).toBe("mock");
		expect(createJevClient({ OPENROUTER_API_KEY: "k" })).toBeDefined();
		expect(() => createJevClient({})).toThrow(/OPENROUTER_API_KEY/);
		expect(() => createJevClient({ JUDGE: "gemini" })).toThrow(/OPENROUTER_API_KEY/);
		expect(() => createJevClient({ JUDGE: "jev-direct", OPENROUTER_API_KEY: "k" })).toThrow(/TYPESAFE_API_KEY/);
	});
});
