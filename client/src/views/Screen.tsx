import { MAX_PLAYERS, type Room } from "@xmas/shared";
import { useState } from "react";
import { Avatar } from "../components/Avatar";
import { useGameSocket } from "../ws";

/** localStorage key holding the host session (`{ code, token }`) for later reconnect. */
export const SCREEN_SESSION_KEY = "xmas.screen";

/**
 * Screen view (projector, host). Creates a room on connect, shows the code huge and the live lobby.
 * Large type throughout so it reads from the back of the room.
 */
export function Screen() {
	const [code, setCode] = useState<string | null>(null);
	const [room, setRoom] = useState<Room | null>(null);
	const [error, setError] = useState<string | null>(null);

	const { status } = useGameSocket({
		onOpen: (send) => send({ type: "create_room" }),
		onMessage: (msg) => {
			if (msg.type === "room_created") {
				setCode(msg.code);
				localStorage.setItem(SCREEN_SESSION_KEY, JSON.stringify({ code: msg.code, token: msg.token }));
			} else if (msg.type === "room_state") {
				setRoom(msg.room);
				setCode(msg.room.code);
			} else if (msg.type === "error") {
				setError(msg.message);
			}
		},
	});

	const players = room?.players ?? [];
	const joinUrl = `${location.host}/join`;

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
