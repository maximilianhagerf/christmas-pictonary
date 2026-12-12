import {
	AVATAR_IDS,
	type AvatarId,
	type ErrorCode,
	type Guess,
	NAME_MAX,
	PlayerNameSchema,
	ROOM_CODE_LENGTH,
	type Room,
	RoomCodeSchema,
} from "@xmas/shared";
import { type FormEvent, useRef, useState } from "react";
import { Avatar } from "../components/Avatar";
import { PlayerStage } from "../components/PlayerStage";
import { CheaterOverlay, OutageBanner, useCheaterFlash } from "../components/Round";
import { navigate } from "../router";
import { useGameSocket } from "../ws";

/** localStorage key holding the Player session (`{ code, token, playerId }`) for later reconnect. */
export const PLAYER_SESSION_KEY = "xmas.player";

type Step = "code" | "name" | "joined";

/** Friendly text for server error codes. */
function errorText(code: ErrorCode, roomCode: string): string {
	switch (code) {
		case "room_not_found":
			return `No room with code ${roomCode}. Check the code on the big screen.`;
		case "room_full":
			return "That room is full (10 players). Ask the host to start a new room.";
		case "invalid_message":
			return `Name must be 1–${NAME_MAX} characters.`;
		case "avatar_taken":
			return "Someone grabbed that avatar first. Try again.";
		default:
			return "Something went wrong. Try again.";
	}
}

/** Validate a typed name. Returns error text or null. */
function nameError(name: string): string | null {
	return !PlayerNameSchema.allows(name.trim()) ? `Name must be 1–${NAME_MAX} characters.` : null;
}

/**
 * Player join flow: room code → name → joined (waiting in lobby).
 * `initialCode` comes from `/join/<CODE>` and is looked up as soon as the socket opens.
 * Avatar picker comes later: the first free avatar is used for now.
 * Once joined: see `PlayerStage` (lobby wait, round drawing, watcher, results, final), plus outage banner
 * and a 🚫 CHEATER flash when Jev spots letters in my drawing.
 */
export function Join({ initialCode }: { initialCode: string }) {
	const [step, setStep] = useState<Step>("code");
	const [code, setCode] = useState(initialCode);
	const [name, setName] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [taken, setTaken] = useState<readonly AvatarId[]>([]);
	const [room, setRoom] = useState<Room | null>(null);
	const [playerId, setPlayerId] = useState<string | null>(null);
	/** Newest Jev guess for me from `guess` events (falls back to `room_state` lastGuess). */
	const [myGuess, setMyGuess] = useState<Guess | null>(null);
	const { flashing, flash } = useCheaterFlash();
	const cheating = playerId !== null && flashing.has(playerId);
	const playerIdRef = useRef(playerId);
	playerIdRef.current = playerId;
	const codeRef = useRef(code);
	codeRef.current = code;

	const { send, sendBinary, status } = useGameSocket({
		onOpen: (s) => {
			if (step === "code" && RoomCodeSchema.allows(codeRef.current)) {
				setBusy(true);
				s({ type: "lookup_room", code: codeRef.current });
			}
		},
		onMessage: (msg) => {
			setBusy(false);
			switch (msg.type) {
				case "room_info":
					setTaken(msg.takenAvatarIds);
					if (msg.full) setError(errorText("room_full", msg.code));
					else {
						setError(null);
						setStep("name");
					}
					break;
				case "joined":
					setPlayerId(msg.playerId);
					localStorage.setItem(
						PLAYER_SESSION_KEY,
						JSON.stringify({ code: codeRef.current, token: msg.token, playerId: msg.playerId }),
					);
					setStep("joined");
					setError(null);
					break;
				case "room_state":
					setRoom(msg.room);
					break;
				case "guess":
					if (msg.playerId === playerIdRef.current) setMyGuess(msg.guess);
					break;
				case "cheater":
					if (msg.playerId === playerIdRef.current) flash(msg.playerId);
					break;
				case "error":
					setError(errorText(msg.code, codeRef.current));
					if (msg.code === "room_not_found" || msg.code === "room_full") setStep("code");
					break;
			}
		},
	});

	const submitCode = (e: FormEvent) => {
		e.preventDefault();
		if (!RoomCodeSchema.allows(code)) {
			setError(`Room code is ${ROOM_CODE_LENGTH} letters.`);
			return;
		}
		setError(null);
		setBusy(true);
		send({ type: "lookup_room", code });
	};

	const submitName = (e: FormEvent) => {
		e.preventDefault();
		const err = nameError(name);
		if (err) {
			setError(err);
			return;
		}
		const avatarId = AVATAR_IDS.find((id) => !taken.includes(id));
		if (!avatarId) {
			setError(errorText("room_full", code));
			return;
		}
		setError(null);
		setBusy(true);
		send({ type: "join", code, name: name.trim(), avatarId });
	};

	const me = room?.players.find((p) => p.id === playerId);
	const offline = status !== "open";
	const round = room?.round ?? null;
	const lastGuess = me?.lastGuess ?? null;
	const newest = myGuess && (!lastGuess || myGuess.at >= lastGuess.at) ? myGuess : lastGuess;
	/** Only guesses from the current round count. */
	const guess = newest && round && newest.at >= round.startedAt ? newest : null;

	if (step === "joined") {
		const col = "w-full max-w-[min(100%,70dvh)]";
		return (
			<main className="h-dvh overflow-hidden overscroll-none bg-green-900 text-white p-3 flex flex-col items-center gap-3 select-none">
				<header className={`${col} flex items-center gap-3`}>
					{me && <Avatar id={me.avatarId} size={44} />}
					<p className="text-xl font-black truncate flex-1">{me?.name ?? name.trim()}</p>
					{me && <span className="text-sm font-bold text-yellow-300">{me.score} pts</span>}
					<span className="font-mono text-sm opacity-70">{code}</span>
				</header>
				{offline && (
					<p className="text-center text-sm bg-yellow-600 rounded-lg px-3 py-1">
						{status === "connecting" ? "Connecting…" : "Disconnected. Reload to retry."}
					</p>
				)}
				<OutageBanner show={!!room?.outage && room.phase === "round"} className={`${col} text-lg py-2`} />
				<PlayerStage room={room} me={me} guess={guess} offline={offline} onSnapshot={sendBinary} className={col} />
				{error && (
					<p role="alert" className="text-center font-semibold bg-red-700 rounded-xl px-4 py-2">
						{error}
					</p>
				)}
				<CheaterOverlay names={cheating ? ["That's you!"] : []} big={false} />
			</main>
		);
	}

	return (
		<main className="min-h-dvh bg-green-900 text-white p-6 flex flex-col items-center justify-center">
			<div className="w-full max-w-sm flex flex-col gap-6">
				<button type="button" onClick={() => navigate("/")} className="self-start text-sm opacity-70 underline">
					← Back
				</button>
				<h1 className="text-3xl font-black text-center">🎄 Join the game</h1>

				{offline && (
					<p className="text-center text-sm bg-yellow-600 rounded-lg px-3 py-2">
						{status === "connecting" ? "Connecting…" : "Disconnected. Reload to retry."}
					</p>
				)}

				{step === "code" && (
					<form onSubmit={submitCode} className="flex flex-col gap-4">
						<label htmlFor="code" className="text-lg font-semibold text-center">
							Room code
						</label>
						<input
							id="code"
							value={code}
							onChange={(e) =>
								setCode(
									e.target.value
										.toUpperCase()
										.replace(/[^A-Z]/g, "")
										.slice(0, ROOM_CODE_LENGTH),
								)
							}
							autoComplete="off"
							autoCapitalize="characters"
							spellCheck={false}
							// biome-ignore lint/a11y/noAutofocus: single-field step
							autoFocus
							placeholder="ABCD"
							className="text-center font-mono font-black text-5xl tracking-[0.3em] uppercase rounded-xl bg-white text-green-950 py-4 placeholder:text-green-950/20"
						/>
						<button
							type="submit"
							disabled={busy || offline || code.length !== ROOM_CODE_LENGTH}
							className="rounded-xl bg-red-600 py-4 text-2xl font-bold disabled:opacity-40"
						>
							{busy ? "Checking…" : "Next"}
						</button>
					</form>
				)}

				{step === "name" && (
					<form onSubmit={submitName} className="flex flex-col gap-4">
						<p className="text-center opacity-80">
							Room <span className="font-mono font-bold">{code}</span>
						</p>
						<label htmlFor="name" className="text-lg font-semibold text-center">
							Your name
						</label>
						<input
							id="name"
							value={name}
							onChange={(e) => setName(e.target.value.slice(0, NAME_MAX))}
							maxLength={NAME_MAX}
							autoComplete="nickname"
							// biome-ignore lint/a11y/noAutofocus: single-field step
							autoFocus
							placeholder="Rudolph"
							className="text-center text-3xl font-bold rounded-xl bg-white text-green-950 py-4 placeholder:text-green-950/20"
						/>
						<p className="text-right text-xs opacity-60">
							{name.length}/{NAME_MAX}
						</p>
						<button
							type="submit"
							disabled={busy || offline || name.length === 0}
							className="rounded-xl bg-red-600 py-4 text-2xl font-bold disabled:opacity-40"
						>
							{busy ? "Joining…" : "Continue"}
						</button>
						<button
							type="button"
							onClick={() => {
								setStep("code");
								setError(null);
							}}
							className="text-sm opacity-70 underline"
						>
							Different room
						</button>
					</form>
				)}

				{error && (
					<p role="alert" className="text-center font-semibold bg-red-700 rounded-xl px-4 py-3">
						{error}
					</p>
				)}
			</div>
		</main>
	);
}
