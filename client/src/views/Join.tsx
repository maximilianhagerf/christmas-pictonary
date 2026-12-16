import {
	AVATAR_IDS,
	type AvatarId,
	decodeSnapshotFrame,
	type ErrorCode,
	MAX_PLAYERS,
	NAME_MAX,
	type Player,
	PlayerNameSchema,
	ROOM_CODE_LENGTH,
	type Room,
	RoomCodeSchema,
} from "@xmas/shared";
import type { TFunction } from "i18next";
import { type CSSProperties, type FormEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Avatar } from "../components/Avatar";
import { AvatarPicker } from "../components/AvatarPicker";
import { ConnectionOverlay, clearSession, readSession, type Session, saveSession } from "../components/Connection";
import { InviteButton } from "../components/Invite";
import { QrIcon } from "../components/JoinQr";
import { LanguageButton, LanguagePage } from "../components/LanguagePicker";
import { medalBackground, PlayerStage } from "../components/PlayerStage";
import { canScanQr, QrScan } from "../components/QrScan";
import { NaughtyOverlay, OutageBanner, useNaughtyFlash } from "../components/Round";
import { BackIcon, Button, TopBand } from "../components/ui";
import { browserLanguage, storedLanguage, useLanguage } from "../i18n";
import { readRemembered, saveRemembered } from "../remember";
import { navigate } from "../router";
import { type SocketStatus, useGameSocket } from "../ws";
import { PrivacyLink } from "./Privacy";

/** localStorage key holding the Player session (`{ code, token, playerId }`) for later reconnect. */
export const PLAYER_SESSION_KEY = "xmas.player";

type Step = "code" | "name" | "joined";

/** How long an error stays up once joined (snapshot / avatar errors are transient). */
const JOINED_ERROR_MS = 4000;

/** Friendly text for server error codes, in the phone's Language. `step` matters: `invalid_message` while joining is about the name. */
function errorText(t: TFunction, code: ErrorCode, roomCode: string, step: Step): string {
	switch (code) {
		case "room_not_found":
			return t("error.roomNotFound", { code: roomCode });
		case "room_full":
			return t("error.roomFull", { max: MAX_PLAYERS });
		case "invalid_message":
			return step === "name" ? t("error.nameLength", { max: NAME_MAX }) : t("error.retry");
		case "avatar_taken":
			return t("error.avatarTaken");
		case "name_taken":
			return t("error.nameTaken");
		case "session_expired":
			return t("error.sessionExpired");
		default:
			return t("error.generic");
	}
}

/** Identifies the current Round across Games (Round numbers restart on Play again); null outside a Round. */
function roundKey(room: Room | null): string | null {
	return room?.round ? `${room.gameNumber}:${room.round.number}` : null;
}

/** First avatar not in `taken`. */
function firstFree(taken: readonly AvatarId[]): AvatarId | undefined {
	return AVATAR_IDS.find((id) => !taken.includes(id));
}

/** Validate a typed name. Returns error text or null. */
function nameError(t: TFunction, name: string): string | null {
	return !PlayerNameSchema.allows(name.trim()) ? t("error.nameLength", { max: NAME_MAX }) : null;
}

/**
 * Player join flow: Language (first visit only) → room code → name + avatar → joined (waiting in lobby).
 * The Language page is skipped while resuming a stored session, so a Reconnect never waits on it.
 * Reconnect: on every (re)connect a stored session for this Room (or any Room on plain `/join`) is resumed with
 * `reconnect`, restoring the canvas from the Snapshot the server sends back; an expired session falls back to
 * the normal flow. Joining with the name of a disconnected Player takes that Player over (server side).
 * `initialCode` comes from `/join/<CODE>` and is looked up as soon as the socket opens. On a secure page the code step
 * also offers **Scan QR code** (phone camera), so a dropped Player rejoins without leaving for the camera app.
 * The last name + Avatar used on this phone (`remember.ts`) pre-fill the form: the name field, and the Avatar while free.
 * The first free avatar is preselected. If it was taken meanwhile (`avatar_taken`, followed by fresh
 * `room_info`), a Player who kept the default is retried silently with the next free one; a Player who
 * picked one is asked to pick again.
 * Once joined: see `PlayerStage` (lobby wait, round drawing, watcher, results, final), plus outage banner
 * and a 🚫 NAUGHTY flash when Santa spots letters in my drawing.
 */
export function Join({ initialCode }: { initialCode: string }) {
	const { t } = useTranslation();
	const tRef = useRef(t);
	tRef.current = t;
	const { choose } = useLanguage("phone");
	/** Session to resume: stored one, unless the URL names a different Room. */
	const [resume] = useState<Session | null>(() => {
		const s = readSession(PLAYER_SESSION_KEY);
		return s && (initialCode === "" || initialCode === s.code) ? s : null;
	});
	/** A Language was chosen on this phone before (or a session is being resumed): no Language page. */
	const [hasLanguage, setHasLanguage] = useState(() => storedLanguage("phone") !== null || resume !== null);
	const [step, setStep] = useState<Step>("code");
	const [code, setCode] = useState(resume?.code ?? initialCode);
	/** Last name + Avatar on this phone: the name is pre-filled, the Avatar preselected while free. */
	const [remembered] = useState(readRemembered);
	const [name, setName] = useState(remembered.name);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(resume !== null);
	const [canScan] = useState(canScanQr);
	const [taken, setTaken] = useState<readonly AvatarId[]>([]);
	/** Avatar the Player tapped; null = go with the first free one. */
	const [picked, setPicked] = useState<AvatarId | null>(null);
	const [room, setRoom] = useState<Room | null>(null);
	const [playerId, setPlayerId] = useState<string | null>(null);
	/**
	 * Latest own Snapshot from the server after a Reconnect (restores a blank canvas), tagged with the Round it
	 * belongs to: a later Round's fresh canvas must never get it painted back.
	 */
	const [restore, setRestore] = useState<{ round: string; jpeg: Uint8Array } | null>(null);
	const roomRef = useRef(room);
	roomRef.current = room;
	/** Bumped on every `joined`: lets the canvas resend a drawing made while the server could not see it. */
	const [joinCount, setJoinCount] = useState(0);
	const { flashing, flash } = useNaughtyFlash();
	const naughty = playerId !== null && flashing.has(playerId);
	const playerIdRef = useRef(playerId);
	playerIdRef.current = playerId;
	const codeRef = useRef(code);
	codeRef.current = code;
	const stepRef = useRef(step);
	stepRef.current = step;
	const nameRef = useRef(name);
	nameRef.current = name;
	/** Set after `avatar_taken` for a default avatar: the following `room_info` retries the join. */
	const retryJoin = useRef(false);

	const pickedRef = useRef(picked);
	pickedRef.current = picked;
	/** Avatar to join with: the picked one if still free, else the remembered one if free, else the first free one. */
	const isFree = (id: AvatarId | null): id is AvatarId => id !== null && !taken.includes(id);
	const chosenAvatar = isFree(picked) ? picked : isFree(remembered.avatarId) ? remembered.avatarId : firstFree(taken);

	// Once joined, errors are transient (avatar switch, dropped snapshot): clear them after a moment.
	useEffect(() => {
		if (step !== "joined" || !error) return;
		const t = setTimeout(() => setError(null), JOINED_ERROR_MS);
		return () => clearTimeout(t);
	}, [step, error]);

	const { send, sendBinary, status, reconnect } = useGameSocket({
		onOpen: (s) => {
			const session = readSession(PLAYER_SESSION_KEY);
			if (session && (stepRef.current === "joined" || resume !== null)) {
				setBusy(true);
				s({ type: "reconnect", code: session.code, token: session.token });
				return;
			}
			if (stepRef.current === "code" && RoomCodeSchema.allows(codeRef.current)) {
				setBusy(true);
				s({ type: "lookup_room", code: codeRef.current });
			}
		},
		onBinary: (data) => {
			const frame = decodeSnapshotFrame(data);
			const round = roundKey(roomRef.current);
			if (frame && round && frame.playerId === playerIdRef.current)
				setRestore({ round, jpeg: new Uint8Array(frame.jpeg) });
		},
		onMessage: (msg) => {
			setBusy(false);
			switch (msg.type) {
				case "room_info": {
					setTaken(msg.takenAvatarIds);
					const retry = retryJoin.current;
					retryJoin.current = false;
					const free = firstFree(msg.takenAvatarIds);
					if (msg.full || !free) {
						setError(errorText(tRef.current, "room_full", msg.code, stepRef.current));
						setStep("code");
						break;
					}
					if (retry) {
						setBusy(true);
						send({ type: "join", code: msg.code, name: nameRef.current.trim(), avatarId: free });
						break;
					}
					setError(null);
					setStep("name");
					break;
				}
				case "joined":
					setPlayerId(msg.playerId);
					playerIdRef.current = msg.playerId;
					saveSession(PLAYER_SESSION_KEY, { code: codeRef.current, token: msg.token, playerId: msg.playerId });
					setJoinCount((n) => n + 1);
					setStep("joined");
					setError(null);
					break;
				case "room_state":
					roomRef.current = msg.room; // a replayed Snapshot can arrive before the next render
					setRoom(msg.room);
					break;
				case "naughty":
					if (msg.playerId === playerIdRef.current) flash(msg.playerId);
					break;
				case "error":
					if (msg.code === "session_expired") {
						clearSession(PLAYER_SESSION_KEY);
						setPlayerId(null);
						setRoom(null);
						setStep("code");
						if (stepRef.current !== "joined" && RoomCodeSchema.allows(codeRef.current)) {
							// Stale session for a Room that may still exist under a new code: just look the code up.
							setBusy(true);
							send({ type: "lookup_room", code: codeRef.current });
							break;
						}
					}
					if (msg.code === "avatar_taken" && stepRef.current === "name") {
						if (pickedRef.current === null) {
							// Kept the default: fresh room_info follows, retry with the next free avatar.
							retryJoin.current = true;
							setBusy(true);
							break;
						}
						setPicked(null);
					}
					setError(errorText(tRef.current, msg.code, codeRef.current, stepRef.current));
					if (msg.code === "room_not_found" || msg.code === "room_full") setStep("code");
					break;
			}
		},
	});

	const submitCode = (e: FormEvent) => {
		e.preventDefault();
		if (!RoomCodeSchema.allows(code)) {
			setError(t("error.codeLength", { n: ROOM_CODE_LENGTH }));
			return;
		}
		setError(null);
		setBusy(true);
		send({ type: "lookup_room", code });
	};

	/** A Room code read by the QR scanner: look it up like a typed one. */
	const scanned = (scannedCode: string) => {
		setCode(scannedCode);
		setError(null);
		setBusy(true);
		send({ type: "lookup_room", code: scannedCode });
	};

	const submitName = (e: FormEvent) => {
		e.preventDefault();
		const err = nameError(t, name);
		if (err) {
			setError(err);
			return;
		}
		const avatarId = chosenAvatar;
		if (!avatarId) {
			setError(errorText(t, "room_full", code, step));
			return;
		}
		setError(null);
		setBusy(true);
		send({ type: "join", code, name: name.trim(), avatarId });
	};

	const me = room?.players.find((p) => p.id === playerId);
	// Remember who I am (also after an Avatar switch) so the next join is one tap.
	const myName = me?.name;
	const myAvatar = me?.avatarId;
	useEffect(() => {
		if (myName && myAvatar) saveRemembered({ name: myName, avatarId: myAvatar });
	}, [myName, myAvatar]);
	const offline = status !== "open";

	if (!hasLanguage)
		return (
			<LanguagePage
				suggested={browserLanguage()}
				onPick={(lng) => {
					choose(lng);
					setHasLanguage(true);
				}}
			/>
		);

	if (step === "joined")
		return (
			<JoinedView
				room={room}
				me={me}
				code={code}
				fallbackName={name.trim()}
				status={status}
				onReconnect={reconnect}
				error={error}
				naughty={naughty}
				restore={restore && restore.round === roundKey(room) ? restore.jpeg : null}
				resync={joinCount}
				onSnapshot={sendBinary}
				onChooseAvatar={(avatarId) => send({ type: "choose_avatar", avatarId })}
			/>
		);

	return (
		<JoinFormView
			step={step}
			code={code}
			onCodeChange={setCode}
			name={name}
			onNameChange={setName}
			focusName={remembered.name === ""}
			resuming={busy && resume !== null}
			busy={busy}
			offline={offline}
			canScan={canScan}
			error={error}
			chosenAvatar={chosenAvatar ?? null}
			taken={taken}
			onPick={(id) => {
				setPicked(id);
				setError(null);
			}}
			onSubmitCode={submitCode}
			onSubmitName={submitName}
			onScanned={scanned}
			onDifferentRoom={() => {
				setStep("code");
				setError(null);
			}}
			status={status}
			onReconnect={reconnect}
		/>
	);
}

export type JoinedViewProps = {
	room: Room | null;
	me: Player | undefined;
	code: string;
	/** Name shown before my Player shows up in `room`. */
	fallbackName: string;
	status: SocketStatus;
	onReconnect: () => void;
	error: string | null;
	/** My Naughty flash is showing. */
	naughty: boolean;
	/** Snapshot to paint back onto a blank canvas (Reconnect). */
	restore: Uint8Array | null;
	/** Bumped on every `joined`. */
	resync: number;
	onSnapshot: (jpeg: Uint8Array<ArrayBuffer>) => void;
	onChooseAvatar: (avatarId: AvatarId) => void;
};

/** Player phone once joined, without the socket: header, outage banner, `PlayerStage`, errors, Naughty flash. */
export function JoinedView({
	room,
	me,
	code,
	fallbackName,
	status,
	onReconnect,
	error,
	naughty,
	restore,
	resync,
	onSnapshot,
	onChooseAvatar,
}: JoinedViewProps) {
	const { t } = useTranslation();
	const col = "w-full max-w-[min(100%,70dvh)]";
	// Gold/silver/bronze fills the whole phone after a Round or at the final; muted text turns ink to stay readable.
	const medal = medalBackground(room, me);
	return (
		<main
			className={`h-dvh overflow-hidden overscroll-none p-3 flex flex-col items-center gap-3 select-none ${medal ?? ""}`}
			style={medal ? ({ "--color-muted": "var(--color-ink)" } as CSSProperties) : undefined}
		>
			<header className={`${col} flex items-center gap-3`}>
				{me && <Avatar id={me.avatarId} size={44} />}
				<p className="font-bold text-2xl truncate flex-1">{me?.name ?? fallbackName}</p>
				{me && <span className="caps text-xl tabular-nums">{t("join.pts", { n: me.score })}</span>}
				<span className="text-sm text-muted">{code}</span>
				{/* No Invite or Language switch during a Round: a mis-tap there costs drawing time. */}
				{room?.phase !== "round" && code && <InviteButton code={code} className="text-base" />}
				{room?.phase !== "round" && <LanguageButton device="phone" className="text-base" />}
			</header>
			<OutageBanner show={!!room?.outage && room.phase === "round"} className={`${col} text-base py-2`} />
			<PlayerStage
				room={room}
				me={me}
				offline={status !== "open"}
				onSnapshot={onSnapshot}
				restore={restore}
				resync={resync}
				onChooseAvatar={onChooseAvatar}
				className={col}
			/>
			{error && (
				<p role="alert" className="text-center font-medium bg-accent-2 text-paper px-4 py-2">
					{error}
				</p>
			)}
			<NaughtyOverlay names={naughty ? [t("join.thatsYou")] : []} big={false} />
			<ConnectionOverlay status={status} onReconnect={onReconnect} variant="phone" />
		</main>
	);
}

export type JoinFormViewProps = {
	step: "code" | "name";
	code: string;
	onCodeChange: (code: string) => void;
	name: string;
	onNameChange: (name: string) => void;
	/** Focus the name field (nothing pre-filled). */
	focusName: boolean;
	/** Resuming a stored session: show "Rejoining…" instead of the code form. */
	resuming: boolean;
	busy: boolean;
	offline: boolean;
	canScan: boolean;
	error: string | null;
	chosenAvatar: AvatarId | null;
	taken: readonly AvatarId[];
	onPick: (id: AvatarId) => void;
	onSubmitCode: (e: FormEvent) => void;
	onSubmitName: (e: FormEvent) => void;
	/** A Room code read by the QR scanner. */
	onScanned: (code: string) => void;
	onDifferentRoom: () => void;
	status: SocketStatus;
	onReconnect: () => void;
};

/** Join steps before joining (room code, then name + Avatar), without the socket. */
export function JoinFormView({
	step,
	code,
	onCodeChange,
	name,
	onNameChange,
	focusName,
	resuming,
	busy,
	offline,
	canScan,
	error,
	chosenAvatar,
	taken,
	onPick,
	onSubmitCode,
	onSubmitName,
	onScanned,
	onDifferentRoom,
	status,
	onReconnect,
}: JoinFormViewProps) {
	/** Phone camera open to scan the join QR (secure pages only). */
	const [scanning, setScanning] = useState(false);
	const { t } = useTranslation();
	return (
		<main className="min-h-dvh flex flex-col">
			<TopBand className="mx-auto w-full max-w-sm px-6 pt-5 pb-3 flex flex-col items-start gap-3">
				<div className="w-full flex items-center justify-between gap-3">
					<Button size="sm" onClick={() => navigate("/")}>
						<BackIcon className="w-[1em] h-[1em]" />
						{t("common.back")}
					</Button>
					<LanguageButton device="phone" className="text-base" />
				</div>
				<h1 className="title text-6xl">{t("join.title")}</h1>
			</TopBand>
			<div className="w-full max-w-sm mx-auto px-6 py-6 flex flex-col gap-6">
				{step === "code" && resuming && <p className="text-xl">{t("join.rejoining")}</p>}

				{step === "code" && !resuming && (
					<form onSubmit={onSubmitCode} className="flex flex-col gap-4">
						{canScan && (
							<>
								{/* Tighter side padding: at lg the label and icon only just fit a 390 px phone. */}
								<Button
									size="lg"
									variant="primary"
									className="[--btn-pad:0.45em_0.4em]"
									onClick={() => setScanning(true)}
									disabled={busy || offline}
								>
									<QrIcon className="w-[1em] h-[1em]" />
									{t("join.scanQr")}
								</Button>
								<p className="text-center text-muted">{t("join.orType")}</p>
							</>
						)}
						<label htmlFor="code" className="font-medium">
							{t("join.roomCode")}
						</label>
						<input
							id="code"
							value={code}
							onChange={(e) =>
								onCodeChange(
									e.target.value
										.toUpperCase()
										.replace(/[^A-Z]/g, "")
										.slice(0, ROOM_CODE_LENGTH),
								)
							}
							autoComplete="off"
							autoCapitalize="characters"
							spellCheck={false}
							// With a scan button, no focus: the keyboard would cover it.
							// biome-ignore lint/a11y/noAutofocus: single-field step
							autoFocus={!canScan}
							placeholder="ABCD"
							className="field caps text-center text-6xl tracking-[0.2em] py-3"
						/>
						<Button
							type="submit"
							variant="primary"
							size="lg"
							disabled={busy || offline || code.length !== ROOM_CODE_LENGTH}
						>
							{busy ? t("join.checking") : t("join.next")}
						</Button>
					</form>
				)}

				{step === "name" && (
					<form onSubmit={onSubmitName} className="flex flex-col gap-4">
						<p className="text-muted">
							{t("join.room")} <span className="font-medium text-ink">{code}</span>
						</p>
						<label htmlFor="name" className="font-medium">
							{t("join.yourName")}
						</label>
						<input
							id="name"
							value={name}
							onChange={(e) => onNameChange(e.target.value.slice(0, NAME_MAX))}
							maxLength={NAME_MAX}
							autoComplete="nickname"
							// Pre-filled name: no focus, so the keyboard doesn't cover the avatars.
							// biome-ignore lint/a11y/noAutofocus: single-field step
							autoFocus={focusName}
							placeholder={t("join.namePlaceholder")}
							className="field text-3xl font-medium px-4 py-3"
						/>
						<p className="text-right text-sm text-muted -mt-2">
							{name.length}/{NAME_MAX}
						</p>
						<p className="font-medium">{t("join.pickAvatar")}</p>
						<AvatarPicker selected={chosenAvatar} taken={taken} onPick={onPick} disabled={busy} />
						<Button type="submit" variant="primary" size="lg" disabled={busy || offline || name.length === 0}>
							{busy ? t("join.joining") : t("join.continue")}
						</Button>
						<Button size="sm" className="self-start" onClick={onDifferentRoom}>
							{t("join.differentRoom")}
						</Button>
					</form>
				)}

				{error && (
					<p role="alert" className="font-medium bg-accent-2 text-paper px-4 py-3">
						{error}
					</p>
				)}
				<PrivacyLink className="self-center text-sm text-muted" />
			</div>
			{scanning && (
				<QrScan
					onCode={(c) => {
						setScanning(false);
						onScanned(c);
					}}
					onClose={() => setScanning(false)}
				/>
			)}
			<ConnectionOverlay status={status} onReconnect={onReconnect} variant="phone" />
		</main>
	);
}
