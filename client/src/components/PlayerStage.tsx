/**
 * Main area of the Player device once joined, by room phase:
 * - lobby: waiting for the host to start; tap an avatar to switch to it.
 * - round (drawing): Word + countdown, canvas (fresh per round, restored after a Reconnect), Jev's guess.
 * - round (late joiner, `waiting`): watcher state until the next round.
 * - round (ended): canvas frozen, who won / "Jev wins 🎄".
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

/** Centered message card for non-drawing states. */
function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
	return (
		<div
			className={`flex-1 flex flex-col items-center justify-center gap-3 text-center bg-white/10 rounded-2xl p-6 ${className}`}
		>
			{children}
		</div>
	);
}

/**
 * Player device body for the current phase. `onSnapshot` gets JPEG bytes after each stroke;
 * `onChooseAvatar` switches avatar in the lobby. Jev's guess shown is `me.lastGuess` (reset every round).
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
				<p className="text-4xl">👀</p>
				<p className="text-2xl font-black">Round {round.number} in progress</p>
				<p className="opacity-80">Watch the big screen. You join next round!</p>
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
					<p className="text-3xl font-black text-yellow-300 leading-tight truncate min-w-0">
						{wordLabel(round.wordId)}
					</p>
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
				<p className={`${className} text-2xl text-center bg-white/10 rounded-xl px-4 py-2`}>
					{ended ? (
						winner ? (
							<strong>{winner.id === me?.id ? "🎉 You won the round!" : `🎉 ${winner.name} won!`}</strong>
						) : (
							<strong>Jev wins 🎄</strong>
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
		const medal = mine ? ["🥇", "🥈", "🥉"][mine.place - 1] : null;
		return (
			<Card className={className}>
				<p className="opacity-80">
					Round {r.number} · it was a <strong className="text-yellow-300">{wordLabel(r.wordId)}</strong>
				</p>
				{mine ? (
					<>
						<p className="text-6xl">{medal}</p>
						<p className="text-2xl font-black">+{mine.points} points</p>
						<p className="opacity-80">Best guess {pct(mine.peakProbability)}</p>
					</>
				) : (
					<p className="text-2xl font-black">{r.jevWins ? "Jev wins 🎄" : "No podium this time"}</p>
				)}
				{(r.cheaterCounts[me?.id ?? ""] ?? 0) > 0 && (
					<p className="text-red-300">🚫 Caught writing ×{r.cheaterCounts[me?.id ?? ""]}</p>
				)}
				<p className="text-sm opacity-70 animate-pulse mt-4">Waiting for the next round…</p>
			</Card>
		);
	}

	if (room?.phase === "final") {
		const rank = standings(room.players).findIndex((p) => p.id === me?.id) + 1;
		return (
			<Card className={className}>
				<p className="text-2xl font-black">🏆 Game over</p>
				{rank > 0 && <p className="text-6xl font-black text-yellow-300">#{rank}</p>}
				<p className="text-xl">{me?.score ?? 0} points</p>
				<p className="opacity-80">Merry Christmas! 🎅</p>
			</Card>
		);
	}

	return (
		<Card className={className}>
			<p className="text-2xl font-black">🎄 You're in!</p>
			<p className="opacity-80 animate-pulse">Waiting for the host to start the round…</p>
			{me && room && (
				<div className="mt-4 flex flex-col gap-2">
					<p className="text-sm opacity-70">Tap to change your avatar</p>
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
