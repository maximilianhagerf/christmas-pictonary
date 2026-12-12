/**
 * Round UI pieces shared by the Screen and Player views:
 * - `useCountdown` / `Countdown`: seconds left in the round (frozen while the Jev outage pauses the timer).
 * - `useCheaterFlash`: short-lived set of playerIds to flash 🚫 CHEATER for.
 * - `OutageBanner`, `CheaterOverlay`, `FestiveScore`, `RoundEndOverlay`.
 * - `ResultsView` (per-round podium), `ScoreBoard` (total scores, corner panel between rounds) and
 *   `FinalStandings` (after the last round), sized for a projector.
 */
import { FESTIVE_MAX, type Player, type Room, type Round, type RoundResult } from "@xmas/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { pct, wordLabel } from "../format";
import { Avatar } from "./Avatar";

/** How long a cheater flash stays up. */
export const CHEATER_FLASH_MS = 2500;

/** Milliseconds left in a round: frozen at `pausedRemainingMs` during an outage, else `endsAt - now`. */
export function remainingMs(round: Round, now: number): number {
	if (round.status === "ended") return 0;
	if (round.pausedRemainingMs !== null) return Math.max(0, round.pausedRemainingMs);
	return Math.max(0, round.endsAt - now);
}

/** Re-rendering countdown for a round: `{ ms, paused }`. Ticks 4×/s. */
export function useCountdown(round: Round | null): { ms: number; paused: boolean } {
	const [now, setNow] = useState(() => Date.now());
	const active = round?.status === "drawing";
	useEffect(() => {
		if (!active) return;
		const t = setInterval(() => setNow(Date.now()), 250);
		return () => clearInterval(t);
	}, [active]);
	if (!round) return { ms: 0, paused: false };
	return { ms: remainingMs(round, now), paused: round.pausedRemainingMs !== null && round.status === "drawing" };
}

/** Big "0:42" timer. Red under 10 s, dimmed + ⏸ while paused. */
export function Countdown({ round, className = "" }: { round: Round | null; className?: string }) {
	const { ms, paused } = useCountdown(round);
	const s = Math.ceil(ms / 1000);
	const text = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
	const color = paused ? "text-white/50" : s <= 10 ? "text-red-400 animate-pulse" : "text-white";
	return (
		<span className={`font-mono font-black tabular-nums ${color} ${className}`} title={`${s} seconds left`}>
			{paused && "⏸ "}
			{text}
		</span>
	);
}

/** Ids currently flashing 🚫 CHEATER, plus `flash(id)` to trigger one (auto-clears after `CHEATER_FLASH_MS`). */
export function useCheaterFlash(): { flashing: ReadonlySet<string>; flash: (playerId: string) => void } {
	const [flashing, setFlashing] = useState<ReadonlySet<string>>(new Set());
	const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

	const flash = useCallback((playerId: string) => {
		const old = timers.current.get(playerId);
		if (old) clearTimeout(old);
		setFlashing((s) => new Set(s).add(playerId));
		timers.current.set(
			playerId,
			setTimeout(() => {
				timers.current.delete(playerId);
				setFlashing((s) => {
					const next = new Set(s);
					next.delete(playerId);
					return next;
				});
			}, CHEATER_FLASH_MS),
		);
	}, []);

	useEffect(() => {
		const map = timers.current;
		return () => {
			for (const t of map.values()) clearTimeout(t);
		};
	}, []);

	return { flashing, flash };
}

/** "Jev is thinking really hard 🤯" banner, shown while the room's outage flag is set. */
export function OutageBanner({ show, className = "" }: { show: boolean; className?: string }) {
	if (!show) return null;
	return (
		<p
			role="status"
			className={`text-center font-black bg-yellow-400 text-green-950 rounded-2xl animate-pulse ${className}`}
		>
			Jev is thinking really hard 🤯 <span className="opacity-70 font-bold">· timer paused</span>
		</p>
	);
}

/** Full-screen red 🚫 CHEATER flash. `names` lists who got caught (empty = hidden). */
export function CheaterOverlay({ names, big = true }: { names: readonly string[]; big?: boolean }) {
	if (names.length === 0) return null;
	return (
		<div className="fixed inset-0 z-40 grid place-items-center bg-red-700/85 pointer-events-none animate-pulse">
			<div className="text-center text-white">
				<p className={`font-black drop-shadow-2xl ${big ? "text-[12vw]" : "text-6xl"}`}>🚫 CHEATER</p>
				<p className={`font-bold ${big ? "text-[4vw]" : "text-2xl"}`}>{names.join(", ")}</p>
				<p className={`opacity-80 ${big ? "text-[2vw]" : "text-base"}`}>No letters allowed. Draw it!</p>
			</div>
		</div>
	);
}

/** Festiveness 0–4 as trees: 🎄🎄🎄 + faded remainder. */
export function FestiveScore({ value, className = "" }: { value: number; className?: string }) {
	const n = Math.max(0, Math.min(FESTIVE_MAX, Math.round(value)));
	return (
		<span className={className} title={`festive ${n} of ${FESTIVE_MAX}`}>
			{"🎄".repeat(n)}
			<span className="opacity-25">{"🎄".repeat(FESTIVE_MAX - n)}</span>
		</span>
	);
}

/**
 * Round-end moment on the Screen: winner's drawing big with confetti, or "Jev wins 🎄" on timeout.
 * Shown while the round is `ended` but the room has not moved to results yet.
 */
export function RoundEndOverlay({
	round,
	players,
	snapshots,
}: {
	round: Round;
	players: readonly Player[];
	snapshots: Record<string, string>;
}) {
	const winner = round.winnerId ? players.find((p) => p.id === round.winnerId) : undefined;
	const src = winner ? snapshots[winner.id] : undefined;
	return (
		<div className="fixed inset-0 z-30 grid place-items-center bg-green-950/95 text-white text-center">
			{winner ? (
				<div className="flex flex-col items-center gap-[1.5vw]">
					<p className="text-[3vw] font-black text-yellow-300 animate-bounce">🎉 Jev got it! 🎉</p>
					<div className="w-[38vw] max-w-[58vh] aspect-square bg-white rounded-[2vw] overflow-hidden shadow-2xl ring-[0.6vw] ring-yellow-300">
						{src ? (
							<img src={src} alt={`${winner.name}'s winning drawing`} className="w-full h-full object-contain" />
						) : (
							<span className="text-green-950 text-[3vw]">✏️</span>
						)}
					</div>
					<div className="flex items-center gap-[1.2vw]">
						<Avatar id={winner.avatarId} size={96} />
						<p className="text-[4vw] font-black">{winner.name} wins!</p>
					</div>
					<p className="text-[2.4vw] opacity-80">
						It was a <strong className="text-yellow-300">{wordLabel(round.wordId)}</strong>
					</p>
				</div>
			) : (
				<div className="flex flex-col items-center gap-[2vw]">
					<p className="text-[9vw] font-black leading-none">Jev wins 🎄</p>
					<p className="text-[3vw] opacity-80">
						Nobody drew a convincing <strong className="text-yellow-300">{wordLabel(round.wordId)}</strong> in time.
					</p>
				</div>
			)}
		</div>
	);
}

const PLACE_STYLE = {
	1: { medal: "🥇", ring: "ring-yellow-300", order: "order-2", size: "w-[min(18vw,30vh)]" },
	2: { medal: "🥈", ring: "ring-gray-300", order: "order-1", size: "w-[min(14vw,24vh)]" },
	3: { medal: "🥉", ring: "ring-amber-600", order: "order-3", size: "w-[min(14vw,24vh)]" },
} as const;

/** Per-round results for the Screen: podium (1st/2nd/3rd) with drawings, peak probability, festive, cheaters, points. */
export function ResultsView({
	result,
	players,
	snapshots,
	totalRounds,
}: {
	result: RoundResult;
	players: readonly Player[];
	snapshots: Record<string, string>;
	totalRounds: number;
}) {
	const byId = new Map(players.map((p) => [p.id, p]));
	const cheaters = Object.entries(result.cheaterCounts)
		.filter(([, n]) => n > 0)
		.sort((a, b) => b[1] - a[1]);
	return (
		<div className="flex flex-col items-center gap-[1.2vw] w-full">
			<div className="text-center">
				<p className="text-[2vw] opacity-80">
					Round {result.number} of {totalRounds} · the word was
				</p>
				<p className="text-[3.6vw] font-black text-yellow-300 leading-tight">{wordLabel(result.wordId)}</p>
				{result.jevWins && <p className="text-[2.6vw] font-black">Jev wins this one 🎄</p>}
			</div>
			{result.placements.length === 0 ? (
				<p className="text-[2.4vw] opacity-70">No drawings got anywhere near. Jev is unimpressed.</p>
			) : (
				<ol className="flex items-end justify-center gap-[2vw]">
					{result.placements.map((pl) => {
						const p = byId.get(pl.playerId);
						const st = PLACE_STYLE[pl.place];
						const src = snapshots[pl.playerId];
						return (
							<li key={pl.playerId} className={`${st.order} ${st.size} flex flex-col items-center gap-[0.8vw]`}>
								<span className="text-[3vw] leading-none">{st.medal}</span>
								<div
									className={`w-full aspect-square bg-white rounded-[1.2vw] overflow-hidden ring-[0.4vw] ${st.ring} shadow-2xl grid place-items-center`}
								>
									{src ? (
										<img src={src} alt={`${p?.name ?? "Player"}'s drawing`} className="w-full h-full object-contain" />
									) : (
										<span className="text-green-950/30 text-[1.6vw] font-bold">No drawing</span>
									)}
								</div>
								<div className="flex items-center gap-[0.8vw] max-w-full">
									{p && <Avatar id={p.avatarId} size={56} />}
									<span className="text-[2.2vw] font-black truncate">{p?.name ?? "?"}</span>
								</div>
								<div className="flex flex-col items-center text-[1.6vw] leading-snug">
									<span>
										Best <strong className="text-yellow-300">{pct(pl.peakProbability)}</strong>
									</span>
									<FestiveScore value={result.festive[pl.playerId] ?? 0} />
									{(result.cheaterCounts[pl.playerId] ?? 0) > 0 && (
										<span className="text-red-300">🚫 ×{result.cheaterCounts[pl.playerId]}</span>
									)}
									<span className="text-[2.4vw] font-black text-green-300">+{pl.points} pts</span>
								</div>
							</li>
						);
					})}
				</ol>
			)}
			{cheaters.length > 0 && (
				<p className="text-[1.8vw] bg-red-700/60 rounded-full px-[2vw] py-[0.5vw]">
					🚫 Cheater flashes: {cheaters.map(([id, n]) => `${byId.get(id)?.name ?? "?"} ×${n}`).join(" · ")}
				</p>
			)}
		</div>
	);
}

/** Players sorted by total score (desc), name as tie-break. */
export function standings(players: readonly Player[]): Player[] {
	return [...players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

/** Compact total-score table for a corner of the Screen between rounds. Shows this round's points as `+n`. */
export function ScoreBoard({
	players,
	result,
	className = "",
}: {
	players: readonly Player[];
	result: RoundResult | null;
	className?: string;
}) {
	const gained = new Map(result?.placements.map((pl) => [pl.playerId, pl.points]));
	return (
		<aside className={`bg-white/10 rounded-[1vw] p-[0.8vw] flex flex-col gap-[0.4vw] ${className}`}>
			<h2 className="text-[1.3vw] font-bold opacity-80">Leaderboard</h2>
			<ol className="flex flex-col gap-[0.3vw]">
				{standings(players).map((p, i) => (
					<li key={p.id} className="flex items-center gap-[0.5vw] text-[1.2vw]">
						<span className="font-black w-[1.6vw] text-right">{i + 1}</span>
						<Avatar id={p.avatarId} size={24} />
						<span className="font-bold truncate flex-1">{p.name}</span>
						{gained.get(p.id) ? <span className="text-green-300 text-[1vw]">+{gained.get(p.id)}</span> : null}
						<span className="font-black text-yellow-300 tabular-nums">{p.score}</span>
					</li>
				))}
			</ol>
		</aside>
	);
}

/** Final standings after the last round: top 3 big, everyone else below. */
export function FinalStandings({ room }: { room: Room }) {
	const rows = standings(room.players);
	const [first, ...rest] = rows;
	return (
		<div className="flex flex-col items-center gap-[2vw] w-full">
			<p className="text-[3vw] font-black">🏆 Final standings</p>
			{first && (
				<div className="flex flex-col items-center gap-[0.8vw]">
					<Avatar id={first.avatarId} size={160} />
					<p className="text-[6vw] font-black text-yellow-300 leading-none">{first.name}</p>
					<p className="text-[2.6vw] font-bold">{first.score} pts</p>
				</div>
			)}
			<ol className="grid grid-cols-2 gap-x-[3vw] gap-y-[0.8vw] w-[70vw]">
				{rest.map((p, i) => (
					<li key={p.id} className="flex items-center gap-[1vw] bg-white/10 rounded-[1vw] px-[1.2vw] py-[0.6vw]">
						<span className="text-[2.2vw] font-black w-[3vw] text-right">{i + 2}</span>
						<Avatar id={p.avatarId} size={52} />
						<span className="text-[2.2vw] font-bold truncate flex-1">{p.name}</span>
						<span className="text-[2.2vw] font-black text-yellow-300">{p.score}</span>
					</li>
				))}
			</ol>
			<p className="text-[1.8vw] opacity-70">Merry Christmas from Jev 🎅</p>
		</div>
	);
}
