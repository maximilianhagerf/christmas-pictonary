/**
 * Dev preview fixtures: fake Rooms for every phase and fake drawings, so each screen can be looked at with any number
 * of Players without a server or phones. Dev only (see `Preview.tsx`).
 */
import {
	AVATAR_IDS,
	type Guess,
	MAX_PLAYERS,
	type Player,
	type Room,
	type RoundResult,
	TOTAL_ROUNDS,
	WORD_IDS,
	WORDS,
	type WordId,
} from "@xmas/shared";
import type { GalleryItem } from "../components/HostPanels";

/** Knobs on the preview page, shared by every frame. */
export type FixtureOptions = {
	/** 0–`MAX_PLAYERS`. */
	players: number;
	/** Names at the 12-character limit. */
	longNames: boolean;
	/** Give a few Players Game wins. */
	wins: boolean;
	/** Fade some Players (dropped connection). */
	disconnected: boolean;
	/** Last Player joined mid-Round. */
	lateJoiner: boolean;
	/** Play the Word with the longest label in any Language, to check it fits. */
	longWord: boolean;
};

export const DEFAULT_OPTIONS: FixtureOptions = {
	players: 6,
	longNames: false,
	wins: false,
	disconnected: false,
	lateJoiner: false,
	longWord: false,
};

const NAMES = ["Rudolph", "Holly", "Jasper", "Noelle", "Kris", "Ivy", "Gus", "Clementine", "Bo", "Marigold"];
const LONG_NAMES = [
	"Bartholomew",
	"Gingerbreadx",
	"Snowflake123",
	"Wintergreens",
	"Peppermintyy",
	"Nutcrackerss",
	"Mistletoeeee",
	"Candycane999",
	"Frostbitten1",
	"Jinglebellss",
];

export const CODE = "XMAS";
const WORD: WordId = WORD_IDS[0] ?? ("tree" as WordId);
/** The Word whose label is longest in any Language ("Hombrecito de jengibre"). */
const LONGEST_WORD: WordId =
	[...WORDS].sort(
		(a, b) =>
			Math.max(...Object.values(b.label).map((l) => l.length)) -
			Math.max(...Object.values(a.label).map((l) => l.length)),
	)[0]?.id ?? WORD;

/** The Word every fixture Round plays. */
function wordFor(opts: FixtureOptions): WordId {
	return opts.longWord ? LONGEST_WORD : WORD;
}

/** Small deterministic PRNG (mulberry32), so a fixture looks the same on every reload. */
function rng(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function guess(i: number, now: number, word: WordId): Guess {
	const r = rng(i + 7);
	const right = r() > 0.5;
	return {
		topWordId: right ? word : (WORD_IDS[Math.floor(r() * WORD_IDS.length)] ?? word),
		topProbability: 0.3 + r() * 0.6,
		correctProbability: right ? 0.4 + r() * 0.3 : r() * 0.3,
		textProbability: 0,
		festive: Math.floor(r() * 5),
		textSeen: false,
		at: now,
	};
}

/** `opts.players` Players, scored high to low, with guesses. */
export function makePlayers(opts: FixtureOptions, now: number): Player[] {
	const n = Math.max(0, Math.min(MAX_PLAYERS, opts.players));
	return Array.from({ length: n }, (_, i) => ({
		id: `p${i}`,
		name: (opts.longNames ? LONG_NAMES : NAMES)[i] ?? `Player ${i}`,
		avatarId: AVATAR_IDS[i % AVATAR_IDS.length] ?? AVATAR_IDS[0],
		connected: !(opts.disconnected && i % 3 === 2),
		waiting: opts.lateJoiner && i === n - 1,
		score: Math.max(0, 12 - i * 2 + (i % 2)),
		naughtyCount: 0,
		lastGuess: guess(i, now, wordFor(opts)),
	})) as Player[];
}

/** Game wins per playerId when `opts.wins`. */
export function makeWins(players: readonly Player[], opts: FixtureOptions): Record<string, number> {
	if (!opts.wins) return {};
	const wins: Record<string, number> = {};
	players.slice(0, 3).forEach((p, i) => {
		wins[p.id] = 3 - i;
	});
	return wins;
}

function result(players: readonly Player[], santa: boolean, word: WordId): RoundResult {
	const podium = santa ? [] : players.filter((p) => !p.waiting).slice(0, 3);
	return {
		number: 3,
		wordId: word,
		winnerId: podium[0]?.id ?? null,
		jevWins: santa,
		placements: podium.map((p, i) => ({
			playerId: p.id,
			place: (i + 1) as 1 | 2 | 3,
			points: 3 - i,
			peakProbability: 0.92 - i * 0.15,
		})),
		festive: Object.fromEntries(players.map((p, i) => [p.id, i % 5])),
		naughtyCounts: {},
	};
}

/** Round sub-states the Screen and phone show differently. */
export type RoundKind = "countdown" | "drawing" | "last10" | "outage" | "won" | "santa";

/** A Room in `phase`, built from the preview knobs. */
export function makeRoom(
	phase: Room["phase"],
	opts: FixtureOptions,
	extra: { round?: RoundKind; santa?: boolean } = {},
): Room {
	const now = Date.now();
	const players = makePlayers(opts, now);
	const kind = extra.round ?? "drawing";
	const ended = kind === "won" || kind === "santa";
	const winner = kind === "won" ? (players.find((p) => !p.waiting)?.id ?? null) : null;
	const round =
		phase === "round"
			? {
					number: 3,
					wordId: wordFor(opts),
					status: ended ? ("ended" as const) : kind === "countdown" ? ("countdown" as const) : ("drawing" as const),
					// The Countdown frame counts 3 → 2 → 1 once, then holds 1.
					startedAt: kind === "countdown" ? now + 3_000 : now - 25_000,
					endsAt: now + (kind === "last10" ? 8_000 : 35_000),
					pausedRemainingMs: kind === "outage" ? 31_000 : null,
					winnerId: winner,
					peaks: Object.fromEntries(players.map((p, i) => [p.id, 0.9 - i * 0.07])),
				}
			: null;
	const final = phase === "final";
	return {
		code: CODE,
		phase,
		gameNumber: 1,
		judge: "mock",
		players,
		round,
		roundsPlayed: final ? TOTAL_ROUNDS : phase === "results" ? 3 : phase === "round" ? 2 : 0,
		totalRounds: TOTAL_ROUNDS,
		lastResult: phase === "results" || final ? result(players, !!extra.santa, wordFor(opts)) : null,
		outage: kind === "outage" && phase === "round",
		stats: {
			calls: 214,
			failures: 3,
			medianLatencyMs: 820,
			totalTokens: 186_000,
			estimatedCostUsd: 0.43,
			peakMoments: [],
			round: { calls: 48, failures: 0, totalTokens: 41_000, estimatedCostUsd: 0.09 },
		},
	};
}

const COLORS = ["#1f6b3a", "#c8102e", "#e0a526", "#2b2b2b", "#3b6fb6", "#8a4b2a"];

/** A fake drawing (random scribbles on white) as a JPEG object URL; same `seed`, same picture. */
export async function doodle(seed: number): Promise<string> {
	const c = document.createElement("canvas");
	c.width = 512;
	c.height = 512;
	const g = c.getContext("2d");
	if (!g) return "";
	g.fillStyle = "#fff";
	g.fillRect(0, 0, 512, 512);
	g.lineCap = "round";
	g.lineJoin = "round";
	const r = rng(seed * 101 + 3);
	const strokes = 4 + Math.floor(r() * 6);
	for (let s = 0; s < strokes; s++) {
		g.strokeStyle = COLORS[Math.floor(r() * COLORS.length)] ?? "#000";
		g.lineWidth = 6 + r() * 10;
		g.beginPath();
		let x = 80 + r() * 350;
		let y = 80 + r() * 350;
		g.moveTo(x, y);
		for (let k = 0; k < 8; k++) {
			const nx = Math.max(30, Math.min(482, x + (r() - 0.5) * 180));
			const ny = Math.max(30, Math.min(482, y + (r() - 0.5) * 180));
			g.quadraticCurveTo(x + (r() - 0.5) * 80, y + (r() - 0.5) * 80, nx, ny);
			x = nx;
			y = ny;
		}
		g.stroke();
	}
	const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.8));
	return blob ? URL.createObjectURL(blob) : "";
}

/** One fake drawing per Player. */
export async function doodles(players: readonly Player[]): Promise<Record<string, string>> {
	const entries = await Promise.all(players.map(async (p, i) => [p.id, await doodle(i)] as const));
	return Object.fromEntries(entries);
}

/**
 * A full Game's gallery: every Player's drawing for each of the `TOTAL_ROUNDS` Rounds, a different Word each. One Round
 * is won by Santa; in the others the top-scored Player who drew it wins (listed first, as the real gallery does).
 */
export async function makeGallery(players: readonly Player[], longWord: boolean): Promise<GalleryItem[]> {
	const drawers = players.filter((p) => !p.waiting);
	const first = longWord ? LONGEST_WORD : WORD;
	const words = [first, ...WORD_IDS.filter((w) => w !== first)].slice(0, TOTAL_ROUNDS);
	const rounds = await Promise.all(
		words.map((wordId, r) =>
			Promise.all(
				drawers.map(async (p, i) => ({
					room: CODE,
					game: 1,
					round: r + 1,
					wordId,
					playerId: p.id,
					// Round 4 goes to Santa; otherwise the winner rotates through the first three Players.
					winner: r !== 3 && i === r % Math.min(3, drawers.length),
					url: await doodle(r * MAX_PLAYERS + i),
				})),
			),
		),
	);
	return rounds.flatMap((ds) => [...ds].sort((a, b) => Number(b.winner) - Number(a.winner)));
}
