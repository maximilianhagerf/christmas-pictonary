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
import { useGameSocket } from "../ws";

/** localStorage key holding the host session (`{ code, token }`) for later reconnect. */
export const SCREEN_SESSION_KEY = "xmas.screen";

/** Big host action button (Start round / Next round). */
function HostButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
	return (
		<button
			type="button"
			onClick={onClick}
			disabled={disabled}
			className="rounded-[1.5vw] bg-red-600 hover:bg-red-500 px-[3vw] py-[1vw] text-[2.6vw] font-black shadow-2xl disabled:opacity-40"
		>
			{children}
		</button>
	);
}

/**
 * Screen view (projector, host). On every (re)connect it Reconnects to its stored Room, or creates a new one
 * if there is none or it expired; a refresh keeps the game. **New game** (lobby / final) starts a fresh Room.
 * Large type throughout so it reads from the back of the room. Phases:
 * - lobby: QR (`/join/<CODE>`) + code + players + **Start round**.
 * - round: Word in the top-left corner, countdown top-right, every Player's live canvas filling the rest of the
 *   screen (no scrolling), outage banner, 🚫 CHEATER flashes; when the round ends: winner or "Jev wins 🎄".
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
	const joinUrl = `${location.host}/join`;
	const startRound = () => send({ type: "start_round" });
	/** Leave this Room for good and open a fresh one. */
	const newGame = () => {
		clearSession(SCREEN_SESSION_KEY);
		location.reload();
	};
	const overlay = <ConnectionOverlay status={status} onReconnect={reconnect} variant="screen" />;
	const cheaterNames = players.filter((p) => flashing.has(p.id)).map((p) => p.name);
	const errorBar = error && (
		<p className="text-[1.4vw] font-bold bg-red-700 rounded-2xl px-[2vw] py-[0.5vw] shrink-0">{error}</p>
	);

	if (room?.phase === "round" && room.round) {
		const round = room.round;
		const drawers = players.filter((p) => !p.waiting);
		return (
			<main className="h-dvh overflow-hidden bg-green-950 text-white px-[1.2vw] py-[0.8vw] flex flex-col gap-[0.6vw]">
				<header className="flex items-center justify-between gap-[2vw] shrink-0">
					<h1 className="text-[3vw] font-black text-yellow-300 leading-none truncate">{wordLabel(round.wordId)}</h1>
					<Countdown round={round} className="text-[3.6vw] leading-none" />
				</header>
				<OutageBanner show={room.outage} className="text-[1.8vw] py-[0.4vw] shrink-0" />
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
			<main className="relative min-h-dvh bg-green-950 text-white p-[1.2vw] flex flex-col items-center gap-[1vw]">
				<header className="w-full flex items-center justify-between">
					<h1 className="text-[1.8vw] font-black">🎄 Christmas Pictionary</h1>
					{room.phase === "results" && code && (
						<button
							type="button"
							onClick={() => setQrOpen(true)}
							aria-label="Show join QR code"
							title="Show join QR code"
							className="rounded-[1vw] bg-white/10 hover:bg-white/20 p-[0.7vw]"
						>
							<QrIcon className="w-[2.4vw] h-[2.4vw]" />
						</button>
					)}
					{room.phase === "final" && (
						<button
							type="button"
							onClick={newGame}
							className="rounded-[1vw] bg-white/10 hover:bg-white/20 px-[1.2vw] py-[0.5vw] text-[1.4vw] font-bold"
						>
							New game
						</button>
					)}
				</header>
				{room.phase === "results" && (
					<ScoreBoard
						players={players}
						result={room.lastResult}
						className="absolute right-[1.5vw] top-[5.5vw] w-[17vw]"
					/>
				)}
				{errorBar}
				{room.phase === "final" ? (
					<FinalStandings room={room} />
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
									Next round ({room.roundsPlayed + 1}/{room.totalRounds}) ▶
								</HostButton>
							)}
						</>
					)
				)}
				{qrOpen && code && <QrModal url={`${location.origin}/join/${code}`} code={code} onClose={closeQr} />}
				{overlay}
			</main>
		);
	}

	const canStart = status === "open" && players.some((p) => p.connected);
	return (
		<main className="min-h-dvh bg-green-950 text-white p-[3vw] flex flex-col gap-[3vw]">
			<header className="flex items-center justify-between">
				<h1 className="text-[3vw] font-black">🎄 Christmas Pictionary</h1>
				<div className="flex items-center gap-[2vw]">
					<button type="button" onClick={newGame} className="text-[1.4vw] opacity-70 hover:opacity-100 underline">
						New game
					</button>
					<HostButton onClick={startRound} disabled={!canStart}>
						Start round ▶
					</HostButton>
				</div>
			</header>

			{error && <p className="text-[2vw] font-bold bg-red-700 rounded-2xl px-[2vw] py-[1vw]">{error}</p>}

			<section className="flex flex-col lg:flex-row gap-[3vw] flex-1">
				<div className="flex flex-col items-center justify-center bg-white/10 rounded-[2vw] p-[3vw] lg:w-[45%]">
					<p className="text-[2.2vw] font-semibold opacity-80">Scan to join</p>
					{code && <JoinQr url={`${location.origin}/join/${code}`} className="w-[15vw] h-[15vw] my-[1vw]" />}
					<p className="text-[1.8vw] font-semibold opacity-80">
						or go to <span className="font-bold text-yellow-300 break-all">{joinUrl}</span>
					</p>
					<p className="text-[2.2vw] font-semibold opacity-80 mt-[1.5vw]">Room code</p>
					<p className="font-mono font-black tracking-[0.15em] text-[8vw] leading-none text-white drop-shadow-xl">
						{code ?? "····"}
					</p>
				</div>

				<div className="flex-1 flex flex-col bg-white/10 rounded-[2vw] p-[3vw]">
					<h2 className="text-[2.6vw] font-bold mb-[2vw]">
						Players {players.length}/{MAX_PLAYERS}
					</h2>
					{players.length === 0 ? (
						<p className="text-[2.2vw] opacity-70 m-auto animate-pulse">Waiting for players to join…</p>
					) : (
						<ul className="grid grid-cols-2 gap-[1.5vw]">
							{players.map((p) => (
								<li
									key={p.id}
									className={`flex items-center gap-[1.5vw] bg-white/10 rounded-[1.5vw] p-[1vw] ${p.connected ? "" : "opacity-40"}`}
								>
									<Avatar id={p.avatarId} size={72} />
									<span className="text-[2.4vw] font-bold truncate">{p.name}</span>
								</li>
							))}
						</ul>
					)}
				</div>
			</section>
			{overlay}
		</main>
	);
}
