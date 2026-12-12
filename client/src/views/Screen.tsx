import { type Guess, MAX_PLAYERS, type Room } from "@xmas/shared";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Avatar } from "../components/Avatar";
import { CanvasGrid, Leaderboard, useSnapshots } from "../components/CanvasGrid";
import { JoinQr } from "../components/JoinQr";
import {
	CheaterOverlay,
	Countdown,
	FinalStandings,
	OutageBanner,
	ResultsView,
	RoundEndOverlay,
	useCheaterFlash,
	wordLabel,
} from "../components/Round";
import { type SocketStatus, useGameSocket } from "../ws";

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

/** "Connecting…" / "Disconnected" pill, hidden while open. */
function StatusPill({ status }: { status: SocketStatus }) {
	if (status === "open") return null;
	return (
		<span className="text-[1.4vw] font-bold bg-red-700 rounded-full px-[1.2vw] py-[0.4vw]">
			{status === "connecting" ? "Connecting…" : "Disconnected"}
		</span>
	);
}

/**
 * Screen view (projector, host). Creates a room on connect, shows a join QR + the code huge and the live lobby.
 * Large type throughout so it reads from the back of the room. Phases:
 * - lobby: QR (`/join/<CODE>`) + code + players + **Start round**.
 * - round: Word big, countdown, canvas grid, live leaderboard (correct-Word probability), outage banner,
 *   🚫 CHEATER flashes; when the round ends: winner celebration or "Jev wins 🎄".
 * - results: podium for the round + **Next round**.
 * - final: final standings.
 */
export function Screen() {
	const [code, setCode] = useState<string | null>(null);
	const [room, setRoom] = useState<Room | null>(null);
	const [error, setError] = useState<string | null>(null);
	/** Newest guess per playerId from `guess` events (this round only). */
	const [guesses, setGuesses] = useState<Record<string, Guess>>({});
	const { snapshots, onBinary, clear } = useSnapshots();
	const { flashing, flash } = useCheaterFlash();
	const roundNumber = useRef<number | null>(null);

	const { send, status } = useGameSocket({
		onOpen: (s) => s({ type: "create_room" }),
		onBinary,
		onMessage: (msg) => {
			if (msg.type === "room_created") {
				setCode(msg.code);
				localStorage.setItem(SCREEN_SESSION_KEY, JSON.stringify({ code: msg.code, token: msg.token }));
			} else if (msg.type === "room_state") {
				setRoom(msg.room);
				setCode(msg.room.code);
				setError(null);
			} else if (msg.type === "guess") {
				setGuesses((g) => ({ ...g, [msg.playerId]: msg.guess }));
			} else if (msg.type === "cheater") {
				flash(msg.playerId);
			} else if (msg.type === "error") {
				setError(msg.message);
			}
		},
	});

	// New round: drop last round's drawings + guesses (kept until now so results can show them).
	const currentRound = room?.phase === "round" ? (room.round?.number ?? null) : null;
	useEffect(() => {
		if (currentRound !== null && currentRound !== roundNumber.current) {
			roundNumber.current = currentRound;
			clear();
			setGuesses({});
		}
	}, [currentRound, clear]);

	const players = room?.players ?? [];
	const joinUrl = `${location.host}/join`;
	const startRound = () => send({ type: "start_round" });
	const cheaterNames = players.filter((p) => flashing.has(p.id)).map((p) => p.name);
	const errorBar = error && (
		<p className="text-[1.6vw] font-bold bg-red-700 rounded-2xl px-[2vw] py-[0.8vw]">{error}</p>
	);

	if (room?.phase === "round" && room.round) {
		const round = room.round;
		const drawers = players.filter((p) => !p.waiting);
		return (
			<main className="min-h-dvh bg-green-950 text-white p-[2vw] flex flex-col gap-[1.2vw]">
				<header className="flex items-center justify-between gap-[2vw]">
					<div className="flex flex-col">
						<span className="text-[1.6vw] opacity-70">
							Round {round.number}/{room.totalRounds} · draw a
						</span>
						<h1 className="text-[5vw] font-black text-yellow-300 leading-none">{wordLabel(round.wordId)}</h1>
					</div>
					<Countdown round={round} className="text-[7vw] leading-none" />
					<div className="flex flex-col items-end gap-[0.5vw]">
						<StatusPill status={status} />
						<span className="text-[1.6vw] opacity-80">
							{joinUrl} · <span className="font-mono font-black text-yellow-300">{code}</span>
						</span>
					</div>
				</header>
				<OutageBanner show={room.outage} className="text-[2.6vw] py-[0.8vw]" />
				{errorBar}
				<section className="flex gap-[1.5vw] flex-1 items-start">
					<div className="flex-1">
						<CanvasGrid players={drawers} snapshots={snapshots} guesses={guesses} flashing={flashing} />
					</div>
					<aside className="w-[22vw] bg-white/10 rounded-[1.5vw] p-[1.2vw] flex flex-col gap-[1vw]">
						<h2 className="text-[1.8vw] font-bold">Leaderboard</h2>
						<Leaderboard players={drawers} guesses={guesses} hasRound />
					</aside>
				</section>
				{round.status === "ended" && <RoundEndOverlay round={round} players={players} snapshots={snapshots} />}
				<CheaterOverlay names={cheaterNames} />
			</main>
		);
	}

	if ((room?.phase === "results" && room.lastResult) || room?.phase === "final") {
		const last = room.roundsPlayed >= room.totalRounds;
		return (
			<main className="min-h-dvh bg-green-950 text-white p-[2vw] flex flex-col items-center gap-[2vw]">
				<header className="w-full flex items-center justify-between">
					<h1 className="text-[2.4vw] font-black">🎄 Christmas Pictionary</h1>
					<StatusPill status={status} />
				</header>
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
			</main>
		);
	}

	const canStart = status === "open" && players.some((p) => p.connected);
	return (
		<main className="min-h-dvh bg-green-950 text-white p-[3vw] flex flex-col gap-[3vw]">
			<header className="flex items-center justify-between">
				<h1 className="text-[3vw] font-black">🎄 Christmas Pictionary</h1>
				<div className="flex items-center gap-[2vw]">
					<StatusPill status={status} />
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
		</main>
	);
}
