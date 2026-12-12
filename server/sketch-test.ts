/**
 * Sketch test (PRD step 0, throwaway): Jev go/no-go on real doodles.
 *
 * Sends every `sketch-test/images/<word-id>__<n>.jpg` through the real 3-question Jev call
 * and prints per-image results, a summary (recognition, latency, cost) and the most-confused
 * word pairs. Writes JSON + CSV next to the images folder.
 *
 * Images count as "generated" when they live in a `generated/` subfolder or `<n>` starts with `gen`
 * (e.g. `tree__gen1.jpg`); everything else is "real".
 *
 * Usage: bun run sketch [--hint] [--concurrency 3] [--dir sketch-test/images] [--out sketch-test/results/run]
 * Env: OPENROUTER_API_KEY (+ OPENROUTER_MODEL) to judge via OpenRouter, else TYPESAFE_API_KEY,
 * JEV_MODEL (default jev-latest), JEV_URL (override endpoint).
 */
import { readdir } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { parseArgs } from "node:util";
import { getWord, WIN_PROBABILITY, type WordId } from "@xmas/shared";
import {
	createOpenRouterJev,
	createRealJev,
	DEFAULT_JEV_MODEL,
	DEFAULT_OPENROUTER_MODEL,
	type JevJudgement,
} from "./src/jev";

const USD_PER_MTOK = 0.042;

const { values: args } = parseArgs({
	options: {
		hint: { type: "boolean", default: false },
		concurrency: { type: "string", default: "3" },
		dir: { type: "string", default: "sketch-test/images" },
		out: { type: "string", default: "sketch-test/results/run" },
	},
});

interface Row {
	file: string;
	word: WordId;
	kind: "generated" | "real";
	correctP: number;
	top1: WordId | "";
	top1P: number;
	top2: WordId | "";
	top2P: number;
	hit: boolean;
	top1Correct: boolean;
	hasText: number;
	festive: number;
	latencyMs: number;
	tokens: number;
	costUsd: number;
	error: string;
	probabilities?: Record<WordId, number>;
}

const openRouterKey = process.env.OPENROUTER_API_KEY;
const apiKey = process.env.TYPESAFE_API_KEY;
if (!openRouterKey && !apiKey) {
	console.error("OPENROUTER_API_KEY or TYPESAFE_API_KEY missing (put it in .env)");
	process.exit(1);
}
const model = openRouterKey
	? process.env.OPENROUTER_MODEL || DEFAULT_OPENROUTER_MODEL
	: process.env.JEV_MODEL || DEFAULT_JEV_MODEL;
const concurrency = Math.max(1, Number(args.concurrency) || 3);
const jev = openRouterKey
	? createOpenRouterJev({ apiKey: openRouterKey, model })
	: createRealJev({ apiKey: apiKey ?? "", model, stateHint: args.hint, url: process.env.JEV_URL || undefined });

const files = (await readdir(args.dir, { recursive: true }))
	.filter((f) => /\.jpe?g$/i.test(f))
	.sort()
	.flatMap((f) => {
		const word = getWord(basename(f).split("__")[0] ?? "");
		if (!word) {
			console.warn(`skip ${f}: unknown word id`);
			return [];
		}
		const n = basename(f).split("__")[1] ?? "";
		const kind = f.split(/[\\/]/).includes("generated") || /^gen/i.test(n) ? "generated" : "real";
		return [{ path: join(args.dir, f), word: word.id, kind } as const];
	});

if (files.length === 0) {
	console.error(`no <word-id>__<n>.jpg images in ${args.dir}`);
	process.exit(1);
}
console.log(
	`Jev sketch test: ${files.length} images, model ${model}, hint ${args.hint ? "on" : "off"}, x${concurrency}\n`,
);

function ranked(p: Record<WordId, number>): [WordId, number][] {
	return (Object.entries(p) as [WordId, number][]).sort((a, b) => b[1] - a[1]);
}

async function run(f: (typeof files)[number]): Promise<Row> {
	const file = relative(args.dir, f.path);
	const base = { file, word: f.word, kind: f.kind };
	try {
		const j: JevJudgement = await jev.judge(new Uint8Array(await Bun.file(f.path).arrayBuffer()), {
			signal: AbortSignal.timeout(20_000),
		});
		const [first, second] = ranked(j.probabilities);
		const correctP = j.probabilities[f.word];
		const top1Correct = first?.[0] === f.word;
		return {
			...base,
			correctP,
			top1: first?.[0] ?? "",
			top1P: first?.[1] ?? 0,
			top2: second?.[0] ?? "",
			top2P: second?.[1] ?? 0,
			hit: top1Correct && correctP >= WIN_PROBABILITY,
			top1Correct,
			hasText: j.textProbability,
			festive: j.festive,
			latencyMs: j.latencyMs,
			tokens: j.tokens,
			costUsd: j.costUsd ?? (j.tokens / 1e6) * USD_PER_MTOK,
			error: "",
			probabilities: j.probabilities,
		};
	} catch (e) {
		return {
			...base,
			correctP: 0,
			top1: "",
			top1P: 0,
			top2: "",
			top2P: 0,
			hit: false,
			top1Correct: false,
			hasText: 0,
			festive: 0,
			latencyMs: 0,
			tokens: 0,
			costUsd: 0,
			error: e instanceof Error ? e.message : String(e),
		};
	}
}

const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(0)}%` : "n/a");
const f2 = (n: number) => n.toFixed(2);

// Run with small concurrency, printing each row as it lands.
const rows: Row[] = [];
const queue = [...files];
await Promise.all(
	Array.from({ length: concurrency }, async () => {
		for (let f = queue.shift(); f; f = queue.shift()) {
			const r = await run(f);
			rows.push(r);
			const mark = r.error ? "ERR" : r.hit ? "WIN" : r.top1Correct ? "top" : "miss";
			console.log(
				r.error
					? `${mark.padEnd(4)} ${r.file.padEnd(32)} ${r.error}`
					: `${mark.padEnd(4)} ${r.file.padEnd(32)} p(correct)=${f2(r.correctP)}  top1=${r.top1}(${f2(r.top1P)})  hasText=${f2(r.hasText)}  festive=${r.festive}  ${r.latencyMs}ms`,
			);
		}
	}),
);
rows.sort((a, b) => a.file.localeCompare(b.file));

// Summary.
const ok = rows.filter((r) => !r.error);
const quantile = (xs: number[], q: number) => {
	const s = [...xs].sort((a, b) => a - b);
	return s.length ? (s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)] ?? 0) : 0;
};
const byKind = (kind: Row["kind"]) => {
	const rs = ok.filter((r) => r.kind === kind);
	return { n: rs.length, hits: rs.filter((r) => r.hit).length, top1: rs.filter((r) => r.top1Correct).length };
};
const latencies = ok.map((r) => r.latencyMs);
const tokens = ok.reduce((a, r) => a + r.tokens, 0);
const summary = {
	model,
	hint: args.hint,
	images: rows.length,
	errors: rows.length - ok.length,
	hitRate: ok.length ? ok.filter((r) => r.hit).length / ok.length : 0,
	hitRateReal: byKind("real").n ? byKind("real").hits / byKind("real").n : null,
	hitRateGenerated: byKind("generated").n ? byKind("generated").hits / byKind("generated").n : null,
	top1Accuracy: ok.length ? ok.filter((r) => r.top1Correct).length / ok.length : 0,
	medianLatencyMs: quantile(latencies, 0.5),
	p95LatencyMs: quantile(latencies, 0.95),
	totalTokens: tokens,
	avgTokens: ok.length ? Math.round(tokens / ok.length) : 0,
	costUsd: ok.reduce((a, r) => a + r.costUsd, 0),
	costPerCallUsd: ok.length ? ok.reduce((a, r) => a + r.costUsd, 0) / ok.length : 0,
	avgHasText: ok.length ? ok.reduce((a, r) => a + r.hasText, 0) / ok.length : 0,
	maxHasText: Math.max(0, ...ok.map((r) => r.hasText)),
};

// Confusion: per unordered pair, probability mass each word stole from the other + outright top-1 misses.
const pairs = new Map<string, { a: WordId; b: WordId; mass: number; misses: number }>();
for (const r of ok) {
	for (const [other, p] of Object.entries(r.probabilities ?? {}) as [WordId, number][]) {
		if (other === r.word) continue;
		const [a, b] = [r.word, other].sort() as [WordId, WordId];
		const key = `${a}|${b}`;
		const e = pairs.get(key) ?? { a, b, mass: 0, misses: 0 };
		e.mass += p;
		if (r.top1 === other) e.misses++;
		pairs.set(key, e);
	}
}
const confused = [...pairs.values()]
	.filter((p) => p.misses > 0 || p.mass >= 0.1)
	.sort((x, y) => y.misses - x.misses || y.mass - x.mass)
	.slice(0, 10);

const real = byKind("real");
const gen = byKind("generated");
console.log(`
── Summary ─────────────────────────────────────
images            ${rows.length} (${summary.errors} errors)
≥${WIN_PROBABILITY} & top-1      ${pct(ok.filter((r) => r.hit).length, ok.length)} overall | real ${pct(real.hits, real.n)} (${real.n}) | generated ${pct(gen.hits, gen.n)} (${gen.n})
top-1 accuracy    ${pct(ok.filter((r) => r.top1Correct).length, ok.length)} overall | real ${pct(real.top1, real.n)} | generated ${pct(gen.top1, gen.n)}
latency           median ${summary.medianLatencyMs}ms | p95 ${summary.p95LatencyMs}ms
tokens            ${tokens} total | ${summary.avgTokens}/call
cost              $${summary.costUsd.toFixed(6)} total | $${summary.costPerCallUsd.toFixed(8)}/call${openRouterKey ? "" : ` @ $${USD_PER_MTOK}/Mtok`}
hasText           avg ${f2(summary.avgHasText)} | max ${f2(summary.maxHasText)}
gate (≥60% real hit, median <1.5s): ${(summary.hitRateReal ?? summary.hitRate) >= 0.6 && summary.medianLatencyMs < 1500 ? "PASS ✅" : "FAIL ❌"}

── Most-confused pairs (cut candidates) ────────
${confused.map((p) => `${`${p.a} ↔ ${p.b}`.padEnd(30)} misses ${p.misses}  stolen mass ${f2(p.mass)}`).join("\n") || "(none)"}
`);

// Save.
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const outBase = `${args.out}-${stamp}${args.hint ? "-hint" : ""}`;
await Bun.write(`${outBase}.json`, JSON.stringify({ summary, confused, results: rows }, null, 2));
const cols = [
	"file",
	"word",
	"kind",
	"correctP",
	"top1",
	"top1P",
	"top2",
	"top2P",
	"hit",
	"top1Correct",
	"hasText",
	"festive",
	"latencyMs",
	"tokens",
	"error",
] as const;
const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => JSON.stringify(r[c])).join(","))].join("\n");
await Bun.write(`${outBase}.csv`, `${csv}\n`);
console.log(`saved ${outBase}.json and ${outBase}.csv`);
