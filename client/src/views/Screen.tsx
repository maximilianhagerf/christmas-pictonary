import { type Guess, MAX_PLAYERS, type Room } from "@xmas/shared";
import { useState } from "react";
import { Avatar } from "../components/Avatar";
import { CanvasGrid, Leaderboard, useSnapshots } from "../components/CanvasGrid";
import { useGameSocket } from "../ws";

/** localStorage key holding the host session (`{ code, token }`) for later reconnect. */
export const SCREEN_SESSION_KEY = "xmas.screen";

/**
 * Screen view (projector, host). Creates a room on connect, shows the code huge and the live lobby.
 * Large type throughout so it reads from the back of the room.
 * Once a round runs (or the first snapshot arrives) it switches to the canvas grid + live leaderboard.
 */
export function Screen() {
	const [code, setCode] = useState<string | null>(null);
	const [room, setRoom] = useState<Room | null>(null);
	const [error, setError] = useState<string | null>(null);
	/** Newest guess per playerId from `guess` events. */
	const [guesses, setGuesses] = useState<Record<string, Guess>>({});
	const { snapshots, onBinary } = useSnapshots();

	const { status } = useGameSocket({
		onOpen: (send) => send({ type: "create_room" }),
		onBinary,
		onMessage: (msg) => {
			if (msg.type === "room_created") {
				setCode(msg.code);
				localStorage.setItem(SCREEN_SESSION_KEY, JSON.stringify({ code: msg.code, token: msg.token }));
			} else if (msg.type === "room_state") {
				setRoom(msg.room);
				setCode(msg.room.code);
			} else if (msg.type === "guess") {
				setGuesses((g) => ({ ...g, [msg.playerId]: msg.guess }));
			} else if (msg.type === "error") {
				setError(msg.message);
			}
		},
	});

	const players = room?.players ?? [];
	const joinUrl = `${location.host}/join`;
	const drawing = room?.phase === "round" || Object.keys(snapshots).length > 0;

	if (drawing) {
		return (
			<main className="min-h-dvh bg-green-950 text-white p-[2vw] flex flex-col gap-[1.5vw]">
				<header className="flex items-center justify-between gap-[2vw]">
					<h1 className="text-[2.4vw] font-black">🎄 Christmas Pictionary vs Jev</h1>
					<div className="flex items-center gap-[1.5vw]">
						{status !== "open" && (
							<span className="text-[1.4vw] font-bold bg-red-700 rounded-full px-[1.2vw] py-[0.4vw]">
								{status === "connecting" ? "Connecting…" : "Disconnected"}
							</span>
						)}
						<span className="text-[1.6vw] opacity-80">
							{joinUrl} · <span className="font-mono font-black text-yellow-300">{code}</span>
						</span>
					</div>
				</header>
				{error && <p className="text-[1.6vw] font-bold bg-red-700 rounded-2xl px-[2vw] py-[0.8vw]">{error}</p>}
				<section className="flex gap-[1.5vw] flex-1 items-start">
					<div className="flex-1">
						<CanvasGrid players={players} snapshots={snapshots} guesses={guesses} />
					</div>
					<aside className="w-[22vw] bg-white/10 rounded-[1.5vw] p-[1.2vw] flex flex-col gap-[1vw]">
						<h2 className="text-[1.8vw] font-bold">Leaderboard</h2>
						<Leaderboard players={players} guesses={guesses} hasRound={room?.round != null} />
					</aside>
				</section>
			</main>
		);
	}

	return (
		<main className="min-h-dvh bg-green-950 text-white p-[3vw] flex flex-col gap-[3vw]">
			<header className="flex items-center justify-between">
				<h1 className="text-[3vw] font-black">🎄 Christmas Pictionary vs Jev</h1>
				{status !== "open" && (
					<span className="text-[1.6vw] font-bold bg-red-700 rounded-full px-[1.5vw] py-[0.5vw]">
						{status === "connecting" ? "Connecting…" : "Disconnected"}
					</span>
				)}
			</header>

			{error && <p className="text-[2vw] font-bold bg-red-700 rounded-2xl px-[2vw] py-[1vw]">{error}</p>}

			<section className="flex flex-col lg:flex-row gap-[3vw] flex-1">
				<div className="flex flex-col items-center justify-center bg-white/10 rounded-[2vw] p-[3vw] lg:w-[45%]">
					<p className="text-[2.2vw] font-semibold opacity-80">Join at</p>
					<p className="text-[2.6vw] font-bold text-yellow-300 break-all text-center">{joinUrl}</p>
					<p className="text-[2.2vw] font-semibold opacity-80 mt-[2vw]">Room code</p>
					<p className="font-mono font-black tracking-[0.15em] text-[12vw] leading-none text-white drop-shadow-xl">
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
