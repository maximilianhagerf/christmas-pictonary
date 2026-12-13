import { MAX_PLAYERS, type Room } from "@xmas/shared";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "../components/Avatar";
import { CanvasGrid, useSnapshots } from "../components/CanvasGrid";
import { ConnectionOverlay, clearSession, readSession, saveSession } from "../components/Connection";
import { JoinQr, QrIcon, QrModal } from "../components/JoinQr";
import {
	CheaterOverlay,
	Countdown,
	FinalStandings,
	OutageBanner,
	ResultsView,
	RoundEndOverlay,
	ScoreBoard,
	useCheaterFlash,
} from "../components/Round";
import { wordLabel } from "../format";
import { shareOrigin } from "../origin";
import { useGameSocket } from "../ws";

/** localStorage key holding the host session (`{ code, token }`) for later reconnect. */
export const SCREEN_SESSION_KEY = "xmas.screen";

/** Big host action button (Start round / Next round): the mustard primary. */
function HostButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
	return (
		<button
			type="button"
			onClick={onClick}
			disabled={disabled}
			className="btn btn-primary text-[2.6vw] px-[2.4vw] py-[1.1vw]"
		>
			{children}
		</button>
	);
}

/**
 * Screen view (projector, host). On every (re)connect it Reconnects to its stored Room, or creates a new one
 * if there is none or it expired; a refresh keeps the game. **New game** (lobby / final) starts a fresh Room.
 * Large type throughout so it reads from the back of the room. Phases:
 * - lobby: mustard half with the QR (`/join/<CODE>`) and the code set huge; players as ruled rows; **Start round**.
 * - round: Word in the top-left corner, countdown top-right, every Player's live canvas filling the rest of the
 *   screen (no scrolling), outage band, cheater flashes; when the round ends: the winner on mustard or "Jev wins" on oxblood.
 * - results: podium for the round, total-score leaderboard in the corner, QR button (modal) so people can
 *   (re)join, **Next round**.
 * - final: final standings.
 * While the socket is down a corner card offers **Reconnect now**.
 */
export function Screen() {
	const [code, setCode] = useState<string | null>(null);
	const [room, setRoom] = useState<Room | null>(null);
	const [error, setError] = useState<string | null>(null);
	const { snapshots, onBinary, clear } = useSnapshots();
	const { flashing, flash } = useCheaterFlash();
	const roundNumber = useRef<number | null>(null);
	const [qrOpen, setQrOpen] = useState(false);
	const closeQr = useCallback(() => setQrOpen(false), []);

	const { send, status, reconnect } = useGameSocket({
		onOpen: (s) => {
			const session = readSession(SCREEN_SESSION_KEY);
			s(session ? { type: "reconnect", code: session.code, token: session.token } : { type: "create_room" });
		},
		onBinary,
		onMessage: (msg) => {
			if (msg.type === "room_created") {
				setCode(msg.code);
				saveSession(SCREEN_SESSION_KEY, { code: msg.code, token: msg.token });
			} else if (msg.type === "error" && msg.code === "session_expired") {
				// Stored Room is gone (server restart / idle cleanup): start a fresh one.
				clearSession(SCREEN_SESSION_KEY);
				setRoom(null);
				clear();
				roundNumber.current = null;
				send({ type: "create_room" });
			} else if (msg.type === "room_state") {
				setRoom(msg.room);
				setCode(msg.room.code);
				setError(null);
			} else if (msg.type === "cheater") {
				flash(msg.playerId);
			} else if (msg.type === "error") {
				setError(msg.message);
			}
		},
	});

	// New round: drop last round's drawings (kept until now so results can show them). The first round seen after
	// mount never clears: a reconnecting Screen gets the replayed Snapshots before its first room_state.
	const currentRound = room?.round?.number ?? null;
	useEffect(() => {
		if (currentRound === null || currentRound === roundNumber.current) return;
		if (roundNumber.current !== null) clear();
		roundNumber.current = currentRound;
	}, [currentRound, clear]);

	// QR modal is for between Rounds only.
	useEffect(() => {
		if (room?.phase !== "results") setQrOpen(false);
	}, [room?.phase]);

	const players = room?.players ?? [];
	const origin = shareOrigin();
	const joinUrl = `${origin.replace(/^https?:\/\//, "")}/join`;
	const startRound = () => send({ type: "start_round" });
	/** Leave this Room for good and open a fresh one. */
	const newGame = () => {
		clearSession(SCREEN_SESSION_KEY);
		location.reload();
	};
	const overlay = <ConnectionOverlay status={status} onReconnect={reconnect} variant="screen" />;
	const cheaterNames = players.filter((p) => flashing.has(p.id)).map((p) => p.name);
	const errorBar = error && (
		<p className="text-[1.4vw] font-medium bg-accent-2 text-paper px-[2vw] py-[0.5vw] shrink-0">{error}</p>
	);

	if (room?.phase === "round" && room.round) {
		const round = room.round;
		const drawers = players.filter((p) => !p.waiting);
		return (
			<main className="h-dvh overflow-hidden px-[1.2vw] py-[0.8vw] flex flex-col gap-[0.6vw]">
				<header className="flex items-center justify-between gap-[2vw] shrink-0">
					<h1 className="caps text-[4vw] max-w-none truncate">{wordLabel(round.wordId)}</h1>
					<Countdown round={round} className="text-[4.4vw]" />
				</header>
				<OutageBanner show={room.outage} className="text-[1.6vw] py-[0.4vw] shrink-0" />
				{errorBar}
				<section className="flex-1 min-h-0">
					<CanvasGrid players={drawers} snapshots={snapshots} flashing={flashing} />
				</section>
				{round.status === "ended" && <RoundEndOverlay round={round} players={players} snapshots={snapshots} />}
				<CheaterOverlay names={cheaterNames} />
				{overlay}
			</main>
		);
	}

	if ((room?.phase === "results" && room.lastResult) || room?.phase === "final") {
		const last = room.roundsPlayed >= room.totalRounds;
		return (
			<main className="relative min-h-dvh p-[1.5vw] flex flex-col items-center gap-[1.2vw]">
				<header className="w-full flex items-center justify-between gap-[2vw]">
					<p className="caps text-[2vw]">Christmas Pictionary</p>
					{room.phase === "results" && code && (
						<button
							type="button"
							onClick={() => setQrOpen(true)}
							aria-label="Show join QR code"
							title="Show join QR code"
							className="btn text-[1.3vw]"
						>
							<QrIcon className="w-[1.8vw] h-[1.8vw]" />
							Join
						</button>
					)}
					{room.phase === "final" && (
						<button type="button" onClick={newGame} className="btn text-[1.4vw]">
							New game
						</button>
					)}
				</header>
				{room.phase === "results" && (
					<ScoreBoard
						players={players}
						result={room.lastResult}
						className="absolute right-[1.5vw] top-[6vw] w-[17vw]"
					/>
				)}
				{errorBar}
				{room.phase === "final" ? (
					<div className="flex-1 grid place-items-center w-full">
						<FinalStandings room={room} />
					</div>
				) : (
					room.lastResult && (
						<>
							<ResultsView
								result={room.lastResult}
								players={players}
								snapshots={snapshots}
								totalRounds={room.totalRounds}
							/>
							{!last && (
								<HostButton onClick={startRound} disabled={status !== "open"}>
									Next round, {room.roundsPlayed + 1} of {room.totalRounds}
								</HostButton>
							)}
						</>
					)
				)}
				{qrOpen && code && <QrModal url={`${origin}/join/${code}`} code={code} onClose={closeQr} />}
				{overlay}
			</main>
		);
	}

	const canStart = status === "open" && players.some((p) => p.connected);
	return (
		<main className="h-dvh overflow-hidden grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
			<section className="bg-accent border-r-2 border-ink flex flex-col justify-center gap-[2vw] px-[4vw]">
				<h1 className="caps text-[3vw] max-w-none">Scan to join.</h1>
				{code && <JoinQr url={`${origin}/join/${code}`} className="w-[16vw] h-[16vw]" />}
				<p className="text-[1.5vw]">
					Or open <strong className="font-medium break-all">{joinUrl}</strong> and type
				</p>
				<p className="caps text-[11vw] tracking-[0.06em] leading-[0.85]">{code ?? "····"}</p>
			</section>

			<section className="flex flex-col gap-[2vw] p-[3vw] min-h-0">
				<header className="flex items-center justify-between gap-[2vw]">
					<p className="caps text-[2.4vw]">Christmas Pictionary</p>
					<button type="button" onClick={newGame} className="link text-[1.2vw]">
						New game
					</button>
				</header>
				{error && <p className="text-[1.6vw] font-medium bg-accent-2 text-paper px-[1.5vw] py-[0.6vw]">{error}</p>}
				<div className="flex items-baseline justify-between border-b-2 border-accent-2 pb-[0.6vw]">
					<h2 className="caps text-[3.2vw] max-w-none">Players</h2>
					<p className="caps text-[3.2vw] tabular-nums">
						{players.length} of {MAX_PLAYERS}
					</p>
				</div>
				{players.length === 0 ? (
					<p className="text-[2vw] text-muted flex-1">Waiting for players to join…</p>
				) : (
					<ul className="grid grid-cols-2 gap-x-[2vw] content-start flex-1 min-h-0">
						{players.map((p) => (
							<li
								key={p.id}
								className={`flex items-center gap-[1.2vw] py-[0.7vw] border-b-2 border-accent-2 ${p.connected ? "" : "opacity-40"}`}
							>
								<Avatar id={p.avatarId} size={64} />
								<span className="caps text-[2.4vw] truncate">{p.name}</span>
							</li>
						))}
					</ul>
				)}
				<div className="flex justify-end">
					<HostButton onClick={startRound} disabled={!canStart}>
						Start round
					</HostButton>
				</div>
			</section>
			{overlay}
		</main>
	);
}
