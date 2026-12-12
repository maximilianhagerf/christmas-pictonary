import { describe, expect, test } from "bun:test";
import { WORD_IDS } from "@xmas/shared";
import { createRealJev, DEFAULT_OPENROUTER_JEV_MODEL, JevError, OPENROUTER_JEV_URL, SKETCH_HINT } from "../src/jev";

const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3]);

function fakeFetch(status: number, body: unknown) {
	const calls: { url: string; init: RequestInit }[] = [];
	const fn = (async (url: string, init: RequestInit) => {
		calls.push({ url, init });
		return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
	}) as unknown as typeof fetch;
	return { fn, calls };
}

async function requestJson(init: RequestInit) {
	return JSON.parse(await ((init.body as FormData).get("request") as Blob).text());
}

const okBody = {
	answers: {
		word: { type: "choice", choice: "tree", probabilities: { tree: 0.8, star: 0.2 }, confidence: 0.7 },
		hasText: { type: "noul", noul: 0.03 },
		festive: { type: "score", score: 3.4 },
	},
	usage: { input_tokens: 900, output_tokens: 20 },
};

describe("real Jev", () => {
	test("sends multipart with images header, 3 questions, default model", async () => {
		const { fn, calls } = fakeFetch(200, okBody);
		const jev = createRealJev({ apiKey: "k", fetch: fn });
		const j = await jev.judge(jpeg);

		const init = calls[0]?.init ?? {};
		const headers = init.headers as Record<string, string>;
		expect(headers["TypeSafe-Danger-Zone-Images"]).toBe("true");
		expect(headers.Authorization).toBe("Bearer k");
		const form = init.body as FormData;
		const req = await requestJson(init);
		expect(req.model).toBe("jev-latest");
		expect(Object.keys(req.questions)).toEqual(["word", "hasText", "festive"]);
		expect(Object.keys(req.questions.word.criteria)).toEqual([...WORD_IDS]);
		expect(req.questions.festive.criteria).toHaveLength(5);
		expect(req.state.note).toBeUndefined();
		const image = form.get("drawing") as Blob;
		expect(new Uint8Array(await image.arrayBuffer())).toEqual(jpeg);

		expect(j.probabilities.tree).toBe(0.8);
		expect(j.probabilities.snowman).toBe(0);
		expect(j.textProbability).toBe(0.03);
		expect(j.festive).toBe(3);
		expect(j.tokens).toBe(900);
	});

	test("model and state hint options", async () => {
		const { fn, calls } = fakeFetch(200, okBody);
		await createRealJev({ apiKey: "k", model: "jev-1.14.0", stateHint: true, fetch: fn }).judge(jpeg);
		const req = await requestJson(calls[0]?.init ?? {});
		expect(req.model).toBe("jev-1.14.0");
		expect(req.state.note).toBe(SKETCH_HINT);
	});

	test("via OpenRouter: JSON body, image inline as base64, pinned model, real cost", async () => {
		const { fn, calls } = fakeFetch(200, { ...okBody, usage: { input_tokens: 900, cost: 0.00004 } });
		const j = await createRealJev({ apiKey: "or", via: "openrouter", fetch: fn }).judge(jpeg);
		const { url, init } = calls[0] ?? { url: "", init: {} };
		expect(url).toBe(OPENROUTER_JEV_URL);
		const headers = init.headers as Record<string, string>;
		expect(headers.Authorization).toBe("Bearer or");
		expect(headers["TypeSafe-Danger-Zone-Images"]).toBeUndefined();
		const req = JSON.parse(init.body as string);
		expect(req.model).toBe(DEFAULT_OPENROUTER_JEV_MODEL);
		expect(req.state).toEqual({ drawing: "drawing-img" });
		expect(req.assets["drawing-img"]).toEqual({
			type: "image",
			format: "jpeg",
			data_base64: Buffer.from(jpeg).toString("base64"),
		});
		expect(Object.keys(req.questions)).toEqual(["word", "hasText", "festive"]);
		expect(j.probabilities.tree).toBe(0.8);
		expect(j.costUsd).toBe(0.00004);
	});

	test("HTTP error throws JevError with status", async () => {
		const { fn } = fakeFetch(429, "slow down");
		const err = await createRealJev({ apiKey: "k", fetch: fn })
			.judge(jpeg)
			.catch((e) => e);
		expect(err).toBeInstanceOf(JevError);
		expect(err.status).toBe(429);
	});
});
