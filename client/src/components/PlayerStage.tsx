/**
 * Main area of the Player device once joined, by room phase:
 * - lobby: waiting for the host to start; tap an avatar to switch to it.
 * - round (countdown): the 3-2-1 Countdown, Word hidden.
 * - round (drawing): Word + countdown, canvas (fresh per round, restored after a Reconnect), Santa's guess, and a
 *   two-tap **Clear** (first tap arms it: red "Sure?"; second tap wipes the canvas).
 * - round (late joiner, `waiting`): watcher state until the next round.
 * - round (ended): canvas frozen, who won / "Santa wins".
 * - results: my placement + points, waiting for the next round.
 * - final: my final rank.
 */
import type { AvatarId, Player, Room } from "@xmas/shared";
import { type ReactNode, useEffect, useState } from "react";
import { pct, wordLabel } from "../format";
import { AvatarPicker } from "./AvatarPicker";
import { DrawingCanvas } from "./DrawingCanvas";
import { GuessLabel } from "./GuessLabel";
import { CountdownOverlay, RoundTimer } from "./Round";
import { Button } from "./ui";

/** How long an armed Clear waits for the second tap. */
const CLEAR_ARM_MS = 3000;

/** Two-tap Clear: first tap turns it red ("Sure?"), a second tap within `CLEAR_ARM_MS` calls `onClear`. */
function ClearButton({ onClear, disabled }: { onClear: () => void; disabled: boolean }) {
	const [armed, setArmed] = useState(false);
	useEffect(() => {
		if (!armed) return;
		const t = setTimeout(() => setArmed(false), CLEAR_ARM_MS);
		return () => clearTimeout(t);
	}, [armed]);
	return (
		<Button
			variant={armed ? "danger" : "secondary"}
			size="md"
			disabled={disabled}
			className="shrink-0 min-w-[6.5em]"
			onClick={() => {
				if (!armed) return setArmed(true);
				setArmed(false);
				onClear();
			}}
		>
			{armed ? "Sure?" : "Clear"}
		</Button>
	);
}

/** Medal colours for 1st, 2nd and 3rd: gold, silver, bronze. Shown as the whole phone's background. */
const MEDAL: Record<number, string> = { 1: "bg-accent", 2: "bg-[#cfd3d8]", 3: "bg-[#d08a4e]" };

/**
 * Medal background class for my phone right after a Round (my podium place) or at the final (my Game rank; ties
 * share a place), else null: 4th and below, no podium, or any other phase keep the normal background.
 */
export function medalBackground(room: Room | null, me: Player | undefined): string | null {
	if (!room || !me) return null;
	if (room.phase === "results") {
		const place = room.lastResult?.placements.find((pl) => pl.playerId === me.id)?.place;
		return place ? (MEDAL[place] ?? null) : null;
	}
	if (room.phase === "final") return MEDAL[1 + room.players.filter((p) => p.score > me.score).length] ?? null;
	return null;
}

/** Big place ("1st", "12th"). The medal colour is the page background (see `medalBackground`), not drawn here. */
function Place({ n }: { n: number }) {
	return (
		<p className="caps text-8xl tabular-nums" title={["", "Gold", "Silver", "Bronze"][n]}>
			{ordinal(n)}
		</p>
	);
}

/** "1st", "2nd", "3rd", "4th"… */
function ordinal(n: number): string {
	const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th");
	return `${n}${suffix}`;
}

/** Centered message area for non-drawing states: plain page background, no panel (white is for the canvas). */
function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
	return (
		<div className={`flex-1 flex flex-col items-center justify-center gap-3 text-center p-6 ${className}`}>
			{children}
		</div>
	);
}

/**
 * Player device body for the current phase. `onSnapshot` gets JPEG bytes after each stroke;
 * `onChooseAvatar` switches avatar in the lobby. Santa's guess shown is `me.lastGuess` (reset every round).
 */
export function PlayerStage({
	room,
	me,
	offline,
	onSnapshot,
	restore,
	resync,
	onChooseAvatar,
	className = "",
}: {
	room: Room | null;
	me: Player | undefined;
	offline: boolean;
	onSnapshot: (jpeg: Uint8Array<ArrayBuffer>) => void;
	/** See `DrawingCanvas`. */
	restore: Uint8Array | null;
	/** See `DrawingCanvas`. */
	resync: number;
	onChooseAvatar: (id: AvatarId) => void;
	className?: string;
}) {
	const round = room?.round ?? null;
	/** Bumped by Clear; reset with each fresh canvas (it is keyed per Round). */
	const [clears, setClears] = useState(0);

	if (room?.phase === "round" && round && me?.waiting) {
		return (
			<Card className={className}>
				<h2 className="title text-5xl">Round {round.number} is on</h2>
				<p>Watch the big screen. You join next round.</p>
				<RoundTimer round={round} className="text-5xl" />
			</Card>
		);
	}

	if (room?.phase === "round" && round?.status === "countdown") return <CountdownOverlay round={round} big={false} />;

	if (room?.phase === "round" && round) {
		const ended = round.status === "ended";
		const winner = round.winnerId ? room.players.find((p) => p.id === round.winnerId) : undefined;
		return (
			<>
				<div className={`${className} flex items-center justify-between gap-3`}>
					<p className="title text-5xl truncate min-w-0">{wordLabel(round.wordId)}</p>
					<RoundTimer round={round} className="text-4xl" />
				</div>
				<div className={className}>
					<DrawingCanvas
						key={`${room.gameNumber}:${round.number}`}
						onSnapshot={onSnapshot}
						restore={restore}
						resync={resync}
						clear={clears}
						disabled={offline || ended}
					/>
				</div>
				<div className={`${className} flex items-center gap-3`}>
					<p
						className={`flex-1 min-w-0 text-xl text-center border-2 border-ink px-4 py-2 ${ended ? "text-balance" : "truncate"} ${ended ? (winner ? "bg-accent" : "bg-accent-2 text-paper") : "bg-surface"}`}
					>
						{ended ? (
							winner ? (
								<strong className="caps text-2xl">
									{winner.id === me?.id ? "You won the round." : `${winner.name} won.`}
								</strong>
							) : (
								<strong className="caps text-2xl">Santa wins.</strong>
							)
						) : (
							<GuessLabel guess={me?.lastGuess} compact />
						)}
					</p>
					{!ended && <ClearButton onClear={() => setClears((n) => n + 1)} disabled={offline} />}
				</div>
			</>
		);
	}

	if (room?.phase === "results" && room.lastResult) {
		const r = room.lastResult;
		const mine = r.placements.find((pl) => pl.playerId === me?.id);
		return (
			<Card className={className}>
				<p>
					Round {r.number}. It was a <strong>{wordLabel(r.wordId)}</strong>.
				</p>
				{mine ? (
					<>
						<Place n={mine.place} />
						<p className="caps text-3xl tabular-nums">+{mine.points} points</p>
						<p className="text-muted">Best guess {pct(mine.peakProbability)}</p>
					</>
				) : (
					<p className="title text-5xl">{r.jevWins ? "Santa wins." : "No podium this time."}</p>
				)}
				{(r.naughtyCounts[me?.id ?? ""] ?? 0) > 0 && (
					<p className="text-accent-2 font-semibold">On the naughty list {r.naughtyCounts[me?.id ?? ""]} times</p>
				)}
				<p className="text-sm text-muted mt-4">Waiting for the next round…</p>
			</Card>
		);
	}

	if (room?.phase === "final") {
		// Ties share a place (and a medal): 1 + everyone strictly ahead.
		const rank = me ? 1 + room.players.filter((p) => p.score > me.score).length : 0;
		return (
			<Card className={className}>
				<h2 className="title text-5xl">Game over</h2>
				{rank > 0 && <Place n={rank} />}
				<p className="caps text-3xl tabular-nums">{me?.score ?? 0} points</p>
				<p>Merry Christmas.</p>
			</Card>
		);
	}

	return (
		<Card className={className}>
			<h2 className="title text-6xl">You’re in</h2>
			<p>Waiting for the host to start the round…</p>
			{me && room && (
				<div className="mt-4 flex flex-col gap-2">
					<p className="text-sm text-muted">Tap to change your avatar</p>
					<AvatarPicker
						selected={me.avatarId}
						taken={room.players.map((p) => p.avatarId)}
						onPick={onChooseAvatar}
						disabled={offline}
						size={44}
					/>
				</div>
			)}
		</Card>
	);
}
