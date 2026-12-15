/**
 * Round UI pieces shared by the Screen and Player views:
 * - `useRoundTimer` / `RoundTimer`: seconds left in the round (frozen while the Judge outage pauses the timer).
 * - `CountdownOverlay`: the full-pine 3-2-1 Countdown before drawing starts.
 * - `useNaughtyFlash`: short-lived set of playerIds to flash 🚫 NAUGHTY for.
 * - `OutageBanner`, `NaughtyOverlay`, `FestiveScore`, `RoundEndOverlay` (gold field for a win, red field for Santa).
 * - `ResultsView` (per-round podium), `ScoreBoard` (total scores, beside the podium between rounds) and
 *   `FinalStandings` (after the last round), sized for a projector. Both take optional Game wins per playerId.
 */
import { FESTIVE_MAX, type Player, ROUND_MS, type Room, type Round, type RoundResult } from "@xmas/shared";
import { type CSSProperties, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { pct } from "../format";
import { gameWinners } from "../gameWins";
import { useWordLabel } from "../i18n";
import { Avatar } from "./Avatar";
import { Frame } from "./Frame";
import { WinsBadge } from "./HostPanels";
import { WordPicture } from "./WordPicture";

/** How long a naughty flash stays up. */
export const NAUGHTY_FLASH_MS = 2500;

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
	const { t } = useTranslation();
	const { ms, paused } = useRoundTimer(round);
	const s = Math.ceil(ms / 1000);
	const color = paused ? "text-muted" : s <= 10 ? "text-accent-2" : "text-ink";
	return (
		<span className={`caps tabular-nums ${color} ${className}`} title={t("round.secondsLeft", { n: s })}>
			{paused && <span className="text-[0.5em] align-middle mr-[0.3em]">{t("round.paused")}</span>}
			<span className="inline-block min-w-[1.4em] text-center">{s}</span>
		</span>
	);
}

/** Ids currently flashing 🚫 NAUGHTY, plus `flash(id)` to trigger one (auto-clears after `NAUGHTY_FLASH_MS`). */
export function useNaughtyFlash(): { flashing: ReadonlySet<string>; flash: (playerId: string) => void } {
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
			}, NAUGHTY_FLASH_MS),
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
	const { t } = useTranslation();
	if (!show) return null;
	return (
		<p role="status" className={`text-center font-medium bg-accent text-accent-ink border-2 border-ink ${className}`}>
			<strong className="caps">{t("round.outage")}</strong> {t("round.outagePaused")}
		</p>
	);
}

/**
 * The Countdown: full pine field with a big 3 → 2 → 1, each number popping in, until the server flips the Round to
 * drawing. The number comes from `startedAt` and never drops below 1, so a late flip just holds "1". The Word stays
 * hidden. `big` sizes it for the Screen; phones get the same count, smaller.
 */
export function CountdownOverlay({ round, big = true }: { round: Round; big?: boolean }) {
	const { t } = useTranslation();
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const tick = setInterval(() => setNow(Date.now()), 100);
		return () => clearInterval(tick);
	}, []);
	const n = Math.min(3, Math.max(1, Math.ceil((round.startedAt - now) / 1000)));
	return (
		<div className="band fixed inset-0 z-30 grid place-items-center text-paper text-center" aria-live="assertive">
			<div className="flex flex-col items-center gap-[2vh]">
				<p className={`title max-w-none ${big ? "text-[4vw]" : "text-3xl"}`}>
					{t("round.getReady", { n: round.number })}
				</p>
				<p key={n} className={`pop-in caps leading-none tabular-nums ${big ? "text-[30vh]" : "text-[11rem]"}`}>
					{n}
				</p>
			</div>
		</div>
	);
}

/** Full-screen red naughty flash. `names` lists who got caught (empty = hidden). */
export function NaughtyOverlay({ names, big = true }: { names: readonly string[]; big?: boolean }) {
	const { t } = useTranslation();
	if (names.length === 0) return null;
	return (
		<div className="fixed inset-0 z-40 grid place-items-center bg-accent-2 pointer-events-none">
			<div className="text-center text-paper px-6">
				<p className={`caps ${big ? "text-[16vw]" : "text-5xl"}`}>{t("round.naughty")}</p>
				<p className={`font-medium ${big ? "text-[4vw]" : "text-xl"}`}>{names.join(", ")}</p>
				<p className={big ? "text-[2vw]" : "text-base"}>{t("round.noLetters")}</p>
			</div>
		</div>
	);
}

/** Festiveness 0–4, as words: "Festive 3 of 4". */
export function FestiveScore({ value, className = "" }: { value: number; className?: string }) {
	const { t } = useTranslation();
	const n = Math.max(0, Math.min(FESTIVE_MAX, Math.round(value)));
	return <span className={className}>{t("round.festive", { n, max: FESTIVE_MAX })}</span>;
}

/**
 * Font size of the Round won title ("Rudolph wins.", "¡Gana Rudolph!"): 9vw for short ones, shrunk by length so a
 * long name or a longer Language stays in its half of the screen instead of running into the drawing.
 */
function winTitleSize(title: string): string {
	return `${Math.min(9, 72 / Math.max(title.length, 1)).toFixed(2)}vw`;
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
	const { t } = useTranslation();
	const wordLabel = useWordLabel();
	const winner = round.winnerId ? players.find((p) => p.id === round.winnerId) : undefined;
	const src = winner ? snapshots[winner.id] : undefined;
	const title = winner ? t("round.winnerWins", { name: winner.name }) : "";
	if (!winner)
		return (
			<div className="fixed inset-0 z-30 bg-accent-2 text-paper">
				<div className="h-full grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] items-center gap-[4vw] px-[6vw]">
					<div className="flex flex-col gap-[2vw]">
						<p className="title text-[11vw]">{t("common.santaWins")}</p>
						<p className="text-[2.6vw]">{t("round.timeUp")}</p>
						<p className="text-[2.6vw]">
							{t("common.theWord")} <strong className="title">{wordLabel(round.wordId)}</strong>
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
					<p className="text-[2.2vw] font-semibold">{t("round.santaGotIt", { word: wordLabel(round.wordId) })}</p>
					<p className="title break-words" style={{ fontSize: winTitleSize(title) }}>
						{title}
					</p>
					<div className="float self-start" style={{ "--float-delay": "-1.3s" } as CSSProperties}>
						<Avatar id={winner.avatarId} size={120} />
					</div>
				</div>
				{/* Float on a wrapper: the float animates `rotate`, which would replace the frame's tilt. */}
				<div className="float w-full max-w-[62vh] justify-self-center">
					<Frame place={1} className="w-full rotate-[-1.5deg]">
						{src ? (
							<img
								src={src}
								alt={t("round.winningDrawing", { name: winner.name })}
								className="w-full h-full object-contain"
							/>
						) : (
							<span className="text-muted text-[2vw]">{t("common.noDrawing")}</span>
						)}
					</Frame>
				</div>
			</div>
		</div>
	);
}

/**
 * Podium frame width per place in vw, shared by Results and the final podium so both look alike. A frame is 5:4
 * tall (ornament on top), so `frameWidth` bounds it by the viewport height too.
 */
const FRAME_VW = { 1: 20, 2: 15, 3: 15 } as const;

/** CSS width of a podium frame `vw` wide, at most twice that in vh so a short screen still fits it. */
function frameWidth(vw: number): string {
	return `min(${vw.toFixed(2)}vw, ${(vw * 2).toFixed(2)}vh)`;
}

/**
 * Per-round results for the Screen: the Word, then the podium (1st/2nd/3rd) with drawings, points and one compact
 * stats line each (peak probability, festive, naughty flashes). Fills its box without scrolling: drawings are sized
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
	const { t } = useTranslation();
	const wordLabel = useWordLabel();
	const byId = new Map(players.map((p) => [p.id, p]));
	const naughtyOnes = Object.entries(result.naughtyCounts)
		.filter(([, n]) => n > 0)
		.sort((a, b) => b[1] - a[1]);
	const order = { 1: "order-2", 2: "order-1", 3: "order-3" } as const;
	return (
		<div className={`flex flex-col items-center justify-center gap-[min(1.2vw,2vh)] w-full ${className}`}>
			<div className="text-center">
				<p className="text-[min(1.4vw,2.6vh)]">{t("round.theWordWas")}</p>
				<div className="flex items-center justify-center gap-[1vw]">
					<WordPicture wordId={result.wordId} className="h-[min(5vw,9vh)] w-auto" />
					<h2 className="title text-[min(4.4vw,8vh)] max-w-none">{wordLabel(result.wordId)}</h2>
				</div>
				{result.jevWins && <p className="title text-[min(2.2vw,4vh)] text-accent-2">{t("round.santaWinsThisOne")}</p>}
			</div>
			{result.placements.length === 0 ? (
				<div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-[min(1.2vw,2vh)]">
					{result.jevWins && (
						<img src="/art/santa-judge.webp" alt="" className="float h-[min(26vw,46vh)] w-auto min-h-0" />
					)}
					<p className="text-[min(2vw,3.4vh)] text-muted">{t("round.nobodyNear")}</p>
				</div>
			) : (
				<ol className="flex items-end justify-center gap-[2vw]">
					{result.placements.map((pl) => {
						const p = byId.get(pl.playerId);
						const src = snapshots[pl.playerId];
						const flags = result.naughtyCounts[pl.playerId] ?? 0;
						return (
							<li
								key={pl.playerId}
								className={`${order[pl.place]} flex flex-col gap-[0.5vw]`}
								style={{ width: frameWidth(FRAME_VW[pl.place]) }}
							>
								{/* The frame's metal and ornament say the place: gold + crown, silver medal, bronze medal. */}
								<span className="sr-only">{t("stage.place", { n: pl.place })}</span>
								<Frame place={pl.place} className="w-full">
									{src ? (
										<img
											src={src}
											alt={t("common.drawingOf", { name: p?.name ?? "?" })}
											className="w-full h-full object-contain"
										/>
									) : (
										<span className="text-muted text-[1.4vw]">{t("common.noDrawing")}</span>
									)}
								</Frame>
								<div className="flex items-center gap-[0.6vw] min-w-0">
									{p && <Avatar id={p.avatarId} size={36} />}
									<span className="font-bold text-[min(1.6vw,3vh)] truncate">{p?.name ?? "?"}</span>
									<span className="caps text-[min(1.6vw,3vh)] ml-auto tabular-nums">+{pl.points}</span>
								</div>
								<p className="text-[min(1vw,1.9vh)] text-muted tabular-nums whitespace-nowrap overflow-hidden text-ellipsis">
									{t("round.best", { pct: pct(pl.peakProbability) })} ·{" "}
									{t("round.festiveShort", { n: Math.round(result.festive[pl.playerId] ?? 0), max: FESTIVE_MAX })}
									{flags > 0 && <span className="text-accent-2"> · 🚫 {flags}</span>}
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
			{naughtyOnes.length > 0 && (
				<p className="text-[min(1.1vw,2vh)] bg-accent-2 text-paper px-[1.2vw] py-[0.3vw]">
					{t("round.naughtyList")} {naughtyOnes.map(([id, n]) => `${byId.get(id)?.name ?? "?"} ${n}`).join(", ")}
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
	const { t } = useTranslation();
	return (
		<section className={`flex flex-col ${className}`}>
			<img src="/art/scroll-top.webp" alt="" className="block w-full h-auto shrink-0" />
			<div className="min-h-0 flex flex-col bg-[url(/art/scroll-paper.webp)] bg-[length:100%_auto] [background-repeat:no-repeat_round] px-[18%]">
				<div className="relative z-10 min-h-0 flex flex-col gap-[0.5em] -mt-[7%] -mb-[12%]">
					{/* One line in every Language: a wrapped title ("La lista de Papá Noel") would push the list into a scroll. */}
					<h2
						className="title text-center whitespace-nowrap shrink-0"
						style={{ fontSize: `${Math.min(1.6, 20 / Math.max(t("round.santasList").length, 1)).toFixed(2)}em` }}
					>
						{t("round.santasList")}
					</h2>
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
 * Font size of a name on a final podium panel: shrunk for long names so the whole name fits under its portrait
 * (`slotVw` wide, Game wins badge included) instead of being truncated, never above `maxVw`.
 */
function nameSize(name: string, slotVw: number, maxVw: number): string {
	return `${Math.min(maxVw, (slotVw * 1.5) / Math.max(name.length, 1)).toFixed(2)}vw`;
}

/** Medal colours for 1st, 2nd and 3rd: gold, silver, bronze (Screen podium panels, and whole phones). */
export const MEDAL: Record<number, string> = { 1: "bg-accent", 2: "bg-[#cfd3d8]", 3: "bg-[#d08a4e]" };

/** Game rank: 1 + everyone strictly ahead, so ties share a place. */
function gameRank(players: readonly Player[], p: Player): number {
	return 1 + players.filter((q) => q.score > p.score).length;
}

/** Final podium per place: column, content width and name size (vw); frames as on Results (`FRAME_VW`). */
const PODIUM = {
	1: { col: "col-start-2", content: 22, name: 4 },
	2: { col: "col-start-1", content: 16, name: 2.6 },
	3: { col: "col-start-3", content: 16, name: 2.6 },
} as const;

/**
 * One column of the final podium: the place over the framed Avatar portrait of every Player tied on it, name and
 * Game wins under each, their points, and on gold Santa's Christmas wish. Its four rows are a subgrid of the podium,
 * so the three columns' frames stand on one line, and so do their names and points.
 */
function PodiumColumn({
	place,
	players,
	wins,
}: {
	place: 1 | 2 | 3;
	players: readonly Player[];
	wins: Record<string, number>;
}) {
	const { t } = useTranslation();
	const size = PODIUM[place];
	const n = Math.max(players.length, 1);
	const slot = size.content / n;
	const frameVw = Math.min(FRAME_VW[place], slot - 1);
	return (
		<div
			className={`${size.col} row-start-1 row-span-4 grid grid-rows-subgrid justify-items-center min-w-0 text-center`}
		>
			{/* The place sits on its own frame, so it comes down with the shorter silver and bronze frames. */}
			<div className="self-end flex flex-col items-center gap-[0.6vw]">
				<p className={`caps normal-case leading-none ${place === 1 ? "text-[2.6vw]" : "text-[2vw]"}`}>
					{t("stage.place", { n: place })}
				</p>
				<div className="flex justify-center items-end gap-[1vw]">
					{players.map((p) => (
						<Frame key={p.id} place={place} style={{ width: frameWidth(frameVw) }}>
							<div className="w-[80%] aspect-square">
								<Avatar id={p.avatarId} size="100%" />
							</div>
						</Frame>
					))}
				</div>
			</div>
			<div className="flex justify-center gap-[1vw] max-w-full">
				{players.map((p) => (
					<div
						key={p.id}
						className="flex items-center justify-center gap-[0.5vw] min-w-0"
						style={{ width: `${Math.max(frameVw, slot - 1).toFixed(2)}vw` }}
					>
						<p className="title truncate" style={{ fontSize: nameSize(p.name, slot, size.name) }}>
							{p.name}
						</p>
						<WinsBadge count={wins[p.id]} className="text-[1.2vw]" />
					</div>
				))}
			</div>
			<p className={`caps tabular-nums ${place === 1 ? "text-[2.4vw]" : "text-[1.6vw]"}`}>
				{t("common.points", { n: players[0]?.score ?? 0 })}
			</p>
			{place === 1 ? <p className="text-[1.3vw]">{t("round.merrySanta")}</p> : <span />}
		</div>
	);
}

/**
 * Final standings after the last round: a podium of framed portraits, the winner on the gold panel (every Player
 * tied on the top score, if any scored) between 2nd on silver and 3rd on bronze (Players with points only; ties share
 * a place, so a tie for 1st leaves no 2nd), everyone else on Santa's List. `wins`: Game wins per playerId in this Room.
 */
export function FinalStandings({ room, wins = {} }: { room: Room; wins?: Record<string, number> }) {
	const { t } = useTranslation();
	const rows = standings(room.players);
	const winnerIds = gameWinners(room.players);
	const top = rows.filter((p) => winnerIds.includes(p.id));
	const placed = (place: 2 | 3) =>
		top.length > 0 ? rows.filter((p) => p.score > 0 && gameRank(rows, p) === place) : [];
	const second = placed(2);
	const third = placed(3);
	const onPodium = new Set([...top, ...second, ...third].map((p) => p.id));
	const rest = rows.filter((p) => !onPodium.has(p.id));
	return (
		<div className="grid grid-cols-[minmax(0,1fr)_auto] gap-[4vw] w-full max-w-[90vw] items-center">
			{top.length > 0 ? (
				// A podium in the Results order: silver, gold, bronze, the frames standing on one line.
				<div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)] grid-rows-[repeat(4,auto)] gap-x-[1.2vw] gap-y-[0.6vw] min-w-0">
					<PodiumColumn place={1} players={top} wins={wins} />
					{second.length > 0 && <PodiumColumn place={2} players={second} wins={wins} />}
					{third.length > 0 && <PodiumColumn place={3} players={third} wins={wins} />}
				</div>
			) : (
				<div className="well bg-accent-2 text-paper p-[3vw] flex flex-col gap-[1vw]">
					<p className="text-[1.8vw] font-semibold">{t("common.gameOver")}</p>
					<p className="title text-[6vw]">{t("round.santaWinsGame")}</p>
					<p className="text-[1.6vw]">{t("round.nobodyScored")}</p>
				</div>
			)}
			{rest.length > 0 && (
				<SantasList className="w-[min(30vw,52vh)] justify-self-center text-[2.2vw]">
					<ol className="min-h-0 overflow-y-auto flex flex-col gap-[0.8vw]">
						{rest.map((p) => (
							<li key={p.id} className="flex items-center gap-[0.8vw]">
								<span className="caps text-[1.8vw] w-[2.2vw] text-right tabular-nums">{gameRank(rows, p)}</span>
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
