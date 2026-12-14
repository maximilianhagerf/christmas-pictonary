/**
 * Round UI pieces shared by the Screen and Player views:
 * - `useRoundTimer` / `RoundTimer`: seconds left in the round (frozen while the Judge outage pauses the timer).
 * - `CountdownOverlay`: the full-pine 3-2-1 Countdown before drawing starts.
 * - `useCheaterFlash`: short-lived set of playerIds to flash 🚫 CHEATER for.
 * - `OutageBanner`, `CheaterOverlay`, `FestiveScore`, `RoundEndOverlay` (gold field for a win, red field for Santa).
 * - `ResultsView` (per-round podium), `ScoreBoard` (total scores, beside the podium between rounds) and
 *   `FinalStandings` (after the last round), sized for a projector. Both take optional Game wins per playerId.
 */
import { FESTIVE_MAX, type Player, ROUND_MS, type Room, type Round, type RoundResult } from "@xmas/shared";
import { type CSSProperties, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { pct, wordLabel } from "../format";
import { gameWinners } from "../gameWins";
import { Avatar } from "./Avatar";
import { WinsBadge } from "./HostPanels";

/** How long a cheater flash stays up. */
export const CHEATER_FLASH_MS = 2500;

/** Milliseconds left in a round: full during the Countdown, frozen at `pausedRemainingMs` during an outage, else `endsAt - now`. */
export function remainingMs(round: Round, now: number): number {
	if (round.status === "ended") return 0;
	if (round.status === "countdown") return ROUND_MS;
	if (round.pausedRemainingMs !== null) return Math.max(0, round.pausedRemainingMs);
	return Math.max(0, round.endsAt - now);
}

/** Re-rendering round timer: `{ ms, paused }`. Ticks 4×/s. */
export function useRoundTimer(round: Round | null): { ms: number; paused: boolean } {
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

/**
 * Big seconds-left round timer ("60" down to "0") in the candy capitals. Red under 10 s, muted with "Paused" while the outage holds it.
 * The digits sit in a fixed-width box: Emilys Candy has no tabular figures, so the time would wobble otherwise.
 */
export function RoundTimer({ round, className = "" }: { round: Round | null; className?: string }) {
	const { ms, paused } = useRoundTimer(round);
	const s = Math.ceil(ms / 1000);
	const color = paused ? "text-muted" : s <= 10 ? "text-accent-2" : "text-ink";
	return (
		<span className={`caps tabular-nums ${color} ${className}`} title={`${s} seconds left`}>
			{paused && <span className="text-[0.5em] align-middle mr-[0.3em]">Paused</span>}
			<span className="inline-block min-w-[1.4em] text-center">{s}</span>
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

/** "Santa is thinking really hard" band on the gold field, shown while the room's outage flag is set. */
export function OutageBanner({ show, className = "" }: { show: boolean; className?: string }) {
	if (!show) return null;
	return (
		<p role="status" className={`text-center font-medium bg-accent text-accent-ink border-2 border-ink ${className}`}>
			<strong className="caps">Santa is thinking really hard.</strong> The timer is paused.
		</p>
	);
}

/**
 * The Countdown: full pine field with a big 3 → 2 → 1, each number popping in, until the server flips the Round to
 * drawing. The number comes from `startedAt` and never drops below 1, so a late flip just holds "1". The Word stays
 * hidden. `big` sizes it for the Screen; phones get the same count, smaller.
 */
export function CountdownOverlay({ round, big = true }: { round: Round; big?: boolean }) {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const t = setInterval(() => setNow(Date.now()), 100);
		return () => clearInterval(t);
	}, []);
	const n = Math.min(3, Math.max(1, Math.ceil((round.startedAt - now) / 1000)));
	return (
		<div className="band fixed inset-0 z-30 grid place-items-center text-paper text-center" aria-live="assertive">
			<div className="flex flex-col items-center gap-[2vh]">
				<p className={`title max-w-none ${big ? "text-[4vw]" : "text-3xl"}`}>Round {round.number}. Get ready…</p>
				<p key={n} className={`pop-in caps leading-none tabular-nums ${big ? "text-[30vh]" : "text-[11rem]"}`}>
					{n}
				</p>
			</div>
		</div>
	);
}

/** Full-screen red cheater flash. `names` lists who got caught (empty = hidden). */
export function CheaterOverlay({ names, big = true }: { names: readonly string[]; big?: boolean }) {
	if (names.length === 0) return null;
	return (
		<div className="fixed inset-0 z-40 grid place-items-center bg-accent-2 pointer-events-none">
			<div className="text-center text-paper px-6">
				<p className={`caps ${big ? "text-[16vw]" : "text-5xl"}`}>Cheater.</p>
				<p className={`font-medium ${big ? "text-[4vw]" : "text-xl"}`}>{names.join(", ")}</p>
				<p className={big ? "text-[2vw]" : "text-base"}>No letters allowed. Draw it.</p>
			</div>
		</div>
	);
}

/** Festiveness 0–4, as words: "Festive 3 of 4". */
export function FestiveScore({ value, className = "" }: { value: number; className?: string }) {
	const n = Math.max(0, Math.min(FESTIVE_MAX, Math.round(value)));
	return (
		<span className={className}>
			Festive {n} of {FESTIVE_MAX}
		</span>
	);
}

/**
 * Round-end moment on the Screen: the winner's drawing pinned up on the gold field, or Santa and "Santa wins" on
 * the red field on timeout. Shown while the round is `ended` but the room has not moved to results yet.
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
	if (!winner)
		return (
			<div className="fixed inset-0 z-30 bg-accent-2 text-paper">
				<div className="h-full grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] items-center gap-[4vw] px-[6vw]">
					<div className="flex flex-col gap-[2vw]">
						<p className="title text-[11vw]">Santa wins.</p>
						<p className="text-[2.6vw]">
							Nobody drew a convincing <strong className="title">{wordLabel(round.wordId)}</strong> in time.
						</p>
					</div>
					<img src="/art/santa-judge.webp" alt="" className="float w-full h-[80vh] object-contain" />
				</div>
			</div>
		);
	return (
		<div className="fixed inset-0 z-30 bg-accent text-accent-ink">
			<div className="h-full grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-[4vw] px-[6vw]">
				<div className="flex flex-col gap-[1.5vw]">
					<p className="text-[2.2vw] font-semibold">Santa got it. It was a {wordLabel(round.wordId)}.</p>
					<p className="title text-[9vw]">{winner.name} wins.</p>
					<div className="float self-start" style={{ "--float-delay": "-1.3s" } as CSSProperties}>
						<Avatar id={winner.avatarId} size={120} />
					</div>
				</div>
				{/* Float on a wrapper: the float animates `rotate`, which would replace the frame's tilt. */}
				<div className="float w-full max-w-[70vh]">
					<div className="w-full aspect-square bg-white border-2 border-ink rotate-[-1.5deg] overflow-hidden grid place-items-center">
						{src ? (
							<img src={src} alt={`${winner.name}'s winning drawing`} className="w-full h-full object-contain" />
						) : (
							<span className="text-muted text-[2vw]">No drawing</span>
						)}
					</div>
				</div>
			</div>
		</div>
	);
}

/**
 * Per-round results for the Screen: the Word, then the podium (1st/2nd/3rd) with drawings, points and one compact
 * stats line each (peak probability, festive, cheater flashes). Fills its box without scrolling: drawings are sized
 * from the viewport height as well as the width.
 */
export function ResultsView({
	result,
	players,
	snapshots,
	className = "",
}: {
	result: RoundResult;
	players: readonly Player[];
	snapshots: Record<string, string>;
	className?: string;
}) {
	const byId = new Map(players.map((p) => [p.id, p]));
	const cheaters = Object.entries(result.cheaterCounts)
		.filter(([, n]) => n > 0)
		.sort((a, b) => b[1] - a[1]);
	const order = { 1: "order-2", 2: "order-1", 3: "order-3" } as const;
	const width = { 1: "w-[min(19vw,38vh)]", 2: "w-[min(14vw,29vh)]", 3: "w-[min(14vw,29vh)]" } as const;
	return (
		<div className={`flex flex-col items-center justify-center gap-[min(1.2vw,2vh)] w-full ${className}`}>
			<div className="text-center">
				<p className="text-[min(1.4vw,2.6vh)]">The word was</p>
				<h2 className="title text-[min(4.4vw,8vh)] max-w-none">{wordLabel(result.wordId)}</h2>
				{result.jevWins && <p className="title text-[min(2.2vw,4vh)] text-accent-2">Santa wins this one.</p>}
			</div>
			{result.placements.length === 0 ? (
				<div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-[min(1.2vw,2vh)]">
					{result.jevWins && (
						<img src="/art/santa-judge.webp" alt="" className="float h-[min(26vw,46vh)] w-auto min-h-0" />
					)}
					<p className="text-[min(2vw,3.4vh)] text-muted">No drawing got anywhere near. Santa is unimpressed.</p>
				</div>
			) : (
				<ol className="flex items-end justify-center gap-[2vw]">
					{result.placements.map((pl) => {
						const p = byId.get(pl.playerId);
						const src = snapshots[pl.playerId];
						const cheats = result.cheaterCounts[pl.playerId] ?? 0;
						return (
							<li key={pl.playerId} className={`${order[pl.place]} ${width[pl.place]} flex flex-col gap-[0.5vw]`}>
								<div className="relative w-full aspect-square bg-white border-2 border-ink overflow-hidden grid place-items-center">
									{src ? (
										<img src={src} alt={`${p?.name ?? "Player"}'s drawing`} className="w-full h-full object-contain" />
									) : (
										<span className="text-muted text-[1.4vw]">No drawing</span>
									)}
									<span
										className={`caps absolute left-0 top-0 px-[0.6vw] py-[0.3vw] text-[2vw] border-r-2 border-b-2 border-ink ${pl.place === 1 ? "bg-accent" : "bg-paper"}`}
									>
										{pl.place}
									</span>
								</div>
								<div className="flex items-center gap-[0.6vw] min-w-0">
									{p && <Avatar id={p.avatarId} size={36} />}
									<span className="font-bold text-[min(1.6vw,3vh)] truncate">{p?.name ?? "?"}</span>
									<span className="caps text-[min(1.6vw,3vh)] ml-auto tabular-nums">+{pl.points}</span>
								</div>
								<p className="text-[min(1vw,1.9vh)] text-muted tabular-nums whitespace-nowrap overflow-hidden text-ellipsis">
									Best {pct(pl.peakProbability)} · Festive {Math.round(result.festive[pl.playerId] ?? 0)}/{FESTIVE_MAX}
									{cheats > 0 && <span className="text-accent-2"> · 🚫 {cheats}</span>}
								</p>
							</li>
						);
					})}
					{/* Santa took the Round: he stands beside the podium, so the empty side is his. */}
					{result.jevWins && (
						<li className="order-4 self-center">
							<img src="/art/santa-judge.webp" alt="" className="float h-[min(20vw,36vh)] w-auto" />
						</li>
					)}
				</ol>
			)}
			{cheaters.length > 0 && (
				<p className="text-[min(1.1vw,2vh)] bg-accent-2 text-paper px-[1.2vw] py-[0.3vw]">
					Cheater flashes: {cheaters.map(([id, n]) => `${byId.get(id)?.name ?? "?"} ${n}`).join(", ")}
				</p>
			)}
		</div>
	);
}

/** Players sorted by total score (desc), name as tie-break. */
export function standings(players: readonly Player[]): Player[] {
	return [...players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

/**
 * "Santa's List": a parchment scroll that grows with its content. Top roll, paper tiling down (`round` fits a whole
 * number of tiles, so both seams line up), bottom roll curling the other way. The three images share one width;
 * the content reaches up into the top image's paper and down into the bottom one's.
 */
export function SantasList({ children, className = "" }: { children: ReactNode; className?: string }) {
	return (
		<section className={`flex flex-col ${className}`}>
			<img src="/art/scroll-top.webp" alt="" className="block w-full h-auto shrink-0" />
			<div className="min-h-0 flex flex-col bg-[url(/art/scroll-paper.webp)] bg-[length:100%_auto] [background-repeat:no-repeat_round] px-[18%]">
				<div className="relative z-10 min-h-0 flex flex-col gap-[0.5em] -mt-[7%] -mb-[12%]">
					<h2 className="title text-[1.6em] text-center shrink-0">Santa’s List</h2>
					{children}
				</div>
			</div>
			<img src="/art/scroll-bottom.webp" alt="" className="block w-full h-auto shrink-0" />
		</section>
	);
}

/** Leaderboard beside the podium on the Screen between rounds, on Santa's List. Shows this round's points as `+n`. */
export function ScoreBoard({
	players,
	result,
	wins = {},
	className = "",
}: {
	players: readonly Player[];
	result: RoundResult | null;
	/** Game wins per playerId in this Room. */
	wins?: Record<string, number>;
	className?: string;
}) {
	const gained = new Map(result?.placements.map((pl) => [pl.playerId, pl.points]));
	return (
		<SantasList className={`text-[1.5vw] ${className}`}>
			<ol className="min-h-0 overflow-y-auto flex flex-col gap-[0.6vw]">
				{standings(players).map((p, i) => (
					<li key={p.id} className="flex items-center gap-[0.6vw] text-[1.15vw]">
						<span className="caps w-[1.4vw] text-right tabular-nums">{i + 1}</span>
						<Avatar id={p.avatarId} size={24} />
						<span className="font-semibold truncate flex-1">{p.name}</span>
						<WinsBadge count={wins[p.id]} className="text-[1vw]" />
						{gained.get(p.id) ? (
							<span className="text-pine font-bold text-[0.95vw] tabular-nums">+{gained.get(p.id)}</span>
						) : null}
						<span className="caps text-[1.4vw] w-[2.6vw] text-right tabular-nums">{p.score}</span>
					</li>
				))}
			</ol>
		</SantasList>
	);
}

/**
 * Font size of a winner's name on the gold panel: big for one winner, smaller for a tie, and shrunk for long names
 * so the whole name fits beside the Avatar and crown instead of being truncated.
 */
function winnerNameSize(name: string, winners: number): string {
	const max = winners === 1 ? 7 : 4;
	const fit = (winners === 1 ? 46 : 32) / Math.max(name.length, 1);
	return `${Math.min(max, fit).toFixed(2)}vw`;
}

/**
 * Final standings after the last round: the winner on the gold panel (every Player tied on the top score, if any
 * scored), everyone else on Santa's List. `wins`: Game wins per playerId in this Room.
 */
export function FinalStandings({ room, wins = {} }: { room: Room; wins?: Record<string, number> }) {
	const rows = standings(room.players);
	const winnerIds = gameWinners(room.players);
	const top = rows.filter((p) => winnerIds.includes(p.id));
	const rest = top.length > 0 ? rows.filter((p) => !winnerIds.includes(p.id)) : rows;
	const avatar = top.length > 2 ? 64 : top.length > 1 ? 80 : 110;
	return (
		<div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-[4vw] w-full max-w-[90vw] items-center">
			{top.length > 0 ? (
				<div className="well bg-accent p-[3vw] flex flex-col gap-[1vw]">
					<p className="text-[1.8vw] font-semibold">
						{top.length === 1 ? "Game over. The winner is" : "Game over. It’s a tie! The winners are"}
					</p>
					{top.map((p) => (
						<div key={p.id} className="flex items-center gap-[1.5vw] min-w-0">
							<Avatar id={p.avatarId} size={avatar} />
							<p className="title truncate" style={{ fontSize: winnerNameSize(p.name, top.length) }}>
								{p.name}
							</p>
							<WinsBadge count={wins[p.id]} className="text-[2.4vw]" />
						</div>
					))}
					<p className="caps text-[3vw] tabular-nums">{top[0]?.score} points</p>
					<p className="text-[1.6vw]">Merry Christmas from Santa.</p>
				</div>
			) : (
				<div className="well bg-accent-2 text-paper p-[3vw] flex flex-col gap-[1vw]">
					<p className="text-[1.8vw] font-semibold">Game over.</p>
					<p className="title text-[6vw]">Santa wins</p>
					<p className="text-[1.6vw]">Nobody scored a point. Merry Christmas anyway.</p>
				</div>
			)}
			{rest.length > 0 && (
				<SantasList className="w-[min(30vw,52vh)] justify-self-center text-[2.2vw]">
					<ol className="min-h-0 overflow-y-auto flex flex-col gap-[0.8vw]">
						{rest.map((p, i) => (
							<li key={p.id} className="flex items-center gap-[0.8vw]">
								<span className="caps text-[1.8vw] w-[2.2vw] text-right tabular-nums">{i + top.length + 1}</span>
								<Avatar id={p.avatarId} size={40} />
								<span className="text-[1.5vw] font-semibold truncate flex-1">{p.name}</span>
								<WinsBadge count={wins[p.id]} className="text-[1.2vw]" />
								<span className="caps text-[1.8vw] tabular-nums">{p.score}</span>
							</li>
						))}
					</ol>
				</SantasList>
			)}
		</div>
	);
}
