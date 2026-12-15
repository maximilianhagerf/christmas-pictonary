/**
 * Main area of the Player device once joined, by room phase:
 * - lobby: waiting for the host to start; tap an avatar to switch to it.
 * - round (countdown): the 3-2-1 Countdown, Word hidden.
 * - round (drawing): Word centered, below it the Word picture (left, tap: bigger) and countdown (right), canvas (fresh per round, restored after a Reconnect), Santa's guess, and a
 *   two-tap **Clear** (first tap arms it: red "Sure?"; second tap wipes the canvas).
 * - round (late joiner, `waiting`): watcher state until the next round.
 * - round (ended): canvas frozen, who won / "Santa wins".
 * - results: my placement + points, waiting for the next round.
 * - final: my final rank.
 */
import type { AvatarId, Player, Room } from "@xmas/shared";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { pct } from "../format";
import { useWordLabel } from "../i18n";
import { AvatarPicker } from "./AvatarPicker";
import { DrawingCanvas } from "./DrawingCanvas";
import { GuessLabel } from "./GuessLabel";
import { CountdownOverlay, MEDAL, RoundTimer } from "./Round";
import { Button } from "./ui";
import { WordPictureButton } from "./WordPicture";

/** How long an armed Clear waits for the second tap. */
const CLEAR_ARM_MS = 3000;

/** Two-tap Clear: first tap turns it red ("Sure?"), a second tap within `CLEAR_ARM_MS` calls `onClear`. */
function ClearButton({ onClear, disabled }: { onClear: () => void; disabled: boolean }) {
	const { t } = useTranslation();
	const [armed, setArmed] = useState(false);
	useEffect(() => {
		if (!armed) return;
		const timer = setTimeout(() => setArmed(false), CLEAR_ARM_MS);
		return () => clearTimeout(timer);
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
			{armed ? t("stage.sure") : t("stage.clear")}
		</Button>
	);
}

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

/** Big place in the current Language ("1st", "1:a", "1.º"). The medal colour is the page background (see `medalBackground`). */
function Place({ n }: { n: number }) {
	const { t } = useTranslation();
	const medal = [undefined, t("stage.gold"), t("stage.silver"), t("stage.bronze")][n];
	return (
		// normal-case: `caps` would turn the Swedish "1:a" into "1:A", which Swedish never writes.
		<p className="caps normal-case text-8xl tabular-nums" title={medal}>
			{t("stage.place", { n })}
		</p>
	);
}

/**
 * Font size of the Word on the phone: the usual 3rem, shrunk for long labels ("Hombrecito de jengibre") so the whole
 * Word fits on its row instead of being cut off.
 */
function phoneWordSize(label: string): string {
	return `min(3rem, ${(190 / Math.max(label.length, 1)).toFixed(2)}vw)`;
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
	const { t } = useTranslation();
	const wordLabel = useWordLabel();
	const round = room?.round ?? null;
	/** Bumped by Clear; reset with each fresh canvas (it is keyed per Round). */
	const [clears, setClears] = useState(0);

	if (room?.phase === "round" && round && me?.waiting) {
		return (
			<Card className={className}>
				<h2 className="title text-5xl">{t("stage.roundOn", { n: round.number })}</h2>
				<p>{t("stage.watchScreen")}</p>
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
				<p
					className={`${className} title text-5xl text-center whitespace-nowrap`}
					style={{ fontSize: phoneWordSize(wordLabel(round.wordId)) }}
				>
					{wordLabel(round.wordId)}
				</p>
				<div className={`${className} flex items-center justify-between gap-3 -mt-2`}>
					<WordPictureButton wordId={round.wordId} />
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
									{winner.id === me?.id ? t("stage.youWon") : t("stage.playerWon", { name: winner.name })}
								</strong>
							) : (
								<strong className="caps text-2xl">{t("common.santaWins")}</strong>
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
					{t("stage.roundWord", { n: r.number })} <strong>{wordLabel(r.wordId)}</strong>
				</p>
				{mine ? (
					<>
						<Place n={mine.place} />
						<p className="caps text-3xl tabular-nums">{t("stage.gained", { n: mine.points })}</p>
						<p className="text-muted">{t("stage.bestGuess", { pct: pct(mine.peakProbability) })}</p>
					</>
				) : (
					<p className="title text-5xl">{r.jevWins ? t("common.santaWins") : t("stage.noPodium")}</p>
				)}
				{(r.naughtyCounts[me?.id ?? ""] ?? 0) > 0 && (
					<p className="text-accent-2 font-semibold">
						{t("stage.naughtyTimes", { n: r.naughtyCounts[me?.id ?? ""] ?? 0 })}
					</p>
				)}
				<p className="text-sm text-muted mt-4">{t("stage.waitingNext")}</p>
			</Card>
		);
	}

	if (room?.phase === "final") {
		// Ties share a place (and a medal): 1 + everyone strictly ahead.
		const rank = me ? 1 + room.players.filter((p) => p.score > me.score).length : 0;
		return (
			<Card className={className}>
				<h2 className="title text-5xl">{t("common.gameOver")}</h2>
				{rank > 0 && <Place n={rank} />}
				<p className="caps text-3xl tabular-nums">{t("common.points", { n: me?.score ?? 0 })}</p>
				<p>{t("stage.merry")}</p>
			</Card>
		);
	}

	return (
		<Card className={className}>
			<h2 className="title text-6xl">{t("stage.youreIn")}</h2>
			<p>{t("stage.waitingHost")}</p>
			{me && room && (
				<div className="mt-4 flex flex-col gap-2">
					<p className="text-sm text-muted">{t("stage.changeAvatar")}</p>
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
