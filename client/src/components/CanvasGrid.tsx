/**
 * Screen-side drawing grid + leaderboard.
 * - `useSnapshots`: keeps the latest snapshot per Player as an object URL (revokes old ones).
 * - `CanvasGrid`: up to 10 tiles (latest snapshot each), labelled with avatar, name, Jev top guess + probability.
 * - `Leaderboard`: Players sorted by probability of the correct Word (top probability outside rounds).
 */
import { decodeSnapshotFrame, type Guess, MAX_PLAYERS, type Player } from "@xmas/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "./Avatar";
import { GuessLabel, pct } from "./GuessLabel";

/** Latest snapshot object URL per playerId, a handler for Screen binary frames, and `clear` (new round). */
export function useSnapshots(): {
	snapshots: Record<string, string>;
	onBinary: (data: ArrayBuffer) => void;
	clear: () => void;
} {
	const [snapshots, setSnapshots] = useState<Record<string, string>>({});
	const urls = useRef<Record<string, string>>({});

	const onBinary = useCallback((data: ArrayBuffer) => {
		const frame = decodeSnapshotFrame(data);
		if (!frame) return;
		const url = URL.createObjectURL(new Blob([new Uint8Array(frame.jpeg)], { type: "image/jpeg" }));
		const old = urls.current[frame.playerId];
		urls.current = { ...urls.current, [frame.playerId]: url };
		setSnapshots(urls.current);
		if (old) URL.revokeObjectURL(old);
	}, []);

	const clear = useCallback(() => {
		for (const u of Object.values(urls.current)) URL.revokeObjectURL(u);
		urls.current = {};
		setSnapshots({});
	}, []);

	useEffect(
		() => () => {
			for (const u of Object.values(urls.current)) URL.revokeObjectURL(u);
		},
		[],
	);

	return { snapshots, onBinary, clear };
}

/** Score used for ordering: correct-Word probability during a round, else top probability (placeholder). */
function rankScore(guess: Guess | null | undefined, hasRound: boolean): number {
	if (!guess) return -1;
	return hasRound ? guess.correctProbability : guess.topProbability;
}

/** Grid of up to 10 Player canvases with guess labels. */
export function CanvasGrid({
	players,
	snapshots,
	guesses,
	flashing,
}: {
	players: readonly Player[];
	snapshots: Record<string, string>;
	guesses: Record<string, Guess>;
	/** Players currently flashing 🚫 CHEATER (red tile). */
	flashing?: ReadonlySet<string>;
}) {
	const shown = players.slice(0, MAX_PLAYERS);
	const cols = shown.length <= 4 ? "grid-cols-2" : shown.length <= 6 ? "grid-cols-3" : "grid-cols-5";
	return (
		<ul className={`grid ${cols} gap-[1vw]`}>
			{shown.map((p) => {
				const src = snapshots[p.id];
				const cheat = flashing?.has(p.id) ?? false;
				return (
					<li
						key={p.id}
						className={`flex flex-col rounded-[1vw] p-[0.6vw] gap-[0.5vw] ${cheat ? "bg-red-600 animate-pulse" : "bg-white/10"} ${p.connected ? "" : "opacity-40"}`}
					>
						<div className="relative aspect-square w-full bg-white rounded-[0.6vw] overflow-hidden grid place-items-center">
							{cheat && (
								<span className="absolute inset-0 grid place-items-center bg-red-600/70 text-white text-[2vw] font-black">
									🚫 CHEATER
								</span>
							)}
							{src ? (
								<img src={src} alt={`${p.name}'s drawing`} className="w-full h-full object-contain" />
							) : (
								<span className="text-green-950/30 text-[1.4vw] font-bold">No drawing yet</span>
							)}
						</div>
						<div className="flex items-center gap-[0.6vw] min-w-0">
							<Avatar id={p.avatarId} size={36} />
							<div className="min-w-0 flex flex-col leading-tight">
								<span className="text-[1.4vw] font-bold truncate">{p.name}</span>
								<GuessLabel guess={guesses[p.id] ?? p.lastGuess} className="text-[1.1vw] truncate" />
							</div>
						</div>
					</li>
				);
			})}
		</ul>
	);
}

/** Live leaderboard sorted by probability of the correct Word (top probability before rounds exist). */
export function Leaderboard({
	players,
	guesses,
	hasRound,
}: {
	players: readonly Player[];
	guesses: Record<string, Guess>;
	hasRound: boolean;
}) {
	const rows = players
		.map((p) => ({ p, guess: guesses[p.id] ?? p.lastGuess }))
		.sort((a, b) => rankScore(b.guess, hasRound) - rankScore(a.guess, hasRound));
	return (
		<ol className="flex flex-col gap-[0.6vw]">
			{rows.map(({ p, guess }, i) => (
				<li key={p.id} className="flex items-center gap-[0.8vw] bg-white/10 rounded-[0.8vw] px-[0.8vw] py-[0.4vw]">
					<span className="text-[1.6vw] font-black w-[2vw] text-right">{i + 1}</span>
					<Avatar id={p.avatarId} size={32} />
					<span className="text-[1.4vw] font-bold truncate flex-1">{p.name}</span>
					<span className="text-[1.6vw] font-black text-yellow-300">
						{guess ? pct(hasRound ? guess.correctProbability : guess.topProbability) : "–"}
					</span>
				</li>
			))}
		</ol>
	);
}
