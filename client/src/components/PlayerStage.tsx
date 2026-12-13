/**
 * Main area of the Player device once joined, by room phase:
 * - lobby: waiting for the host to start; tap an avatar to switch to it.
 * - round (drawing): Word + countdown, canvas (fresh per round, restored after a Reconnect), Santa's guess.
 * - round (late joiner, `waiting`): watcher state until the next round.
 * - round (ended): canvas frozen, who won / "Santa wins".
 * - results: my placement + points, waiting for the next round.
 * - final: my final rank.
 */
import type { AvatarId, Player, Room } from "@xmas/shared";
import type { ReactNode } from "react";
import { pct, wordLabel } from "../format";
import { AvatarPicker } from "./AvatarPicker";
import { DrawingCanvas } from "./DrawingCanvas";
import { GuessLabel } from "./GuessLabel";
import { Countdown, standings } from "./Round";

/** "1st", "2nd", "3rd", "4th"… */
function ordinal(n: number): string {
	const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th");
	return `${n}${suffix}`;
}

/** Centered message panel for non-drawing states (flat white, not tappable). */
function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
	return (
		<div className={`well flex-1 flex flex-col items-center justify-center gap-3 text-center p-6 ${className}`}>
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

	if (room?.phase === "round" && round && me?.waiting) {
		return (
			<Card className={className}>
				<h2 className="title text-5xl">Round {round.number} is on</h2>
				<p>Watch the big screen. You join next round.</p>
				<Countdown round={round} className="text-5xl" />
			</Card>
		);
	}

	if (room?.phase === "round" && round) {
		const ended = round.status === "ended";
		const winner = round.winnerId ? room.players.find((p) => p.id === round.winnerId) : undefined;
		return (
			<>
				<div className={`${className} flex items-center justify-between gap-3`}>
					<p className="title text-5xl truncate min-w-0">{wordLabel(round.wordId)}</p>
					<Countdown round={round} className="text-4xl" />
				</div>
				<div className={className}>
					<DrawingCanvas
						key={round.number}
						onSnapshot={onSnapshot}
						restore={restore}
						resync={resync}
						disabled={offline || ended}
					/>
				</div>
				<p
					className={`${className} text-xl text-center border-2 border-ink px-4 py-2 ${ended ? (winner ? "bg-accent" : "bg-accent-2 text-paper") : "bg-surface"}`}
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
						<GuessLabel guess={me?.lastGuess} />
					)}
				</p>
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
						<p className="caps text-8xl tabular-nums">{ordinal(mine.place)}</p>
						<p className="caps text-3xl tabular-nums">+{mine.points} points</p>
						<p className="text-muted">Best guess {pct(mine.peakProbability)}</p>
					</>
				) : (
					<p className="title text-5xl">{r.jevWins ? "Santa wins." : "No podium this time."}</p>
				)}
				{(r.cheaterCounts[me?.id ?? ""] ?? 0) > 0 && (
					<p className="text-accent-2 font-semibold">Caught writing {r.cheaterCounts[me?.id ?? ""]} times</p>
				)}
				<p className="text-sm text-muted mt-4">Waiting for the next round…</p>
			</Card>
		);
	}

	if (room?.phase === "final") {
		const rank = standings(room.players).findIndex((p) => p.id === me?.id) + 1;
		return (
			<Card className={className}>
				<h2 className="title text-5xl">Game over</h2>
				{rank > 0 && <p className="caps text-8xl tabular-nums">{ordinal(rank)}</p>}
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
