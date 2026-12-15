import type { ErrorCode, Room } from "@xmas/shared";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { copyText } from "../clipboard";
import { CanvasGrid, useSnapshots } from "../components/CanvasGrid";
import { ConnectionOverlay, clearSession, readSession, saveSession } from "../components/Connection";
import { type GalleryItem, GalleryModal, NewRoomModal, SpendModal } from "../components/HostPanels";
import { JoinQr, QrIcon, QrModal } from "../components/JoinQr";
import { LanguageButton } from "../components/LanguagePicker";
import { LobbyCrowd } from "../components/LobbyCrowd";
import {
	CountdownOverlay,
	FinalStandings,
	OutageBanner,
	ResultsView,
	RoundEndOverlay,
	RoundTimer,
	ScoreBoard,
	useNaughtyFlash,
} from "../components/Round";
import { Button, GalleryIcon, InfoIcon, TopBand } from "../components/ui";
import { WordPicture } from "../components/WordPicture";
import { pruneGallery, saveDrawing } from "../gallery";
import { useGameWins } from "../gameWins";
import i18n, { useWordLabel } from "../i18n";
import { shareOrigin } from "../origin";
import { type SocketStatus, useGameSocket } from "../ws";

/** How long "Link copied" replaces the join link line. */
const COPIED_MS = 2000;

/** Server errors the host should read in the Screen's Language (the rest show the server's English message). */
const SERVER_ERROR_TEXT: Partial<Record<ErrorCode, "error.santaAsleep" | "error.serverBusy" | "error.rateLimited">> = {
	santa_asleep: "error.santaAsleep",
	server_busy: "error.serverBusy",
	rate_limited: "error.rateLimited",
};

/** localStorage key holding the host session (`{ code, token }`) for later reconnect. */
export const SCREEN_SESSION_KEY = "xmas.screen";

/** Round Word font size: 4.4vw, shrunk for long Words so they fit the centered column instead of truncating. */
function wordSize(label: string): string {
	return `min(4.4vw, ${(120 / Math.max(label.length, 1)).toFixed(2)}vw)`;
}

/**
 * Screen view (projector, host). On every (re)connect it Reconnects to its stored Room, or creates a new one
 * if there is none or it expired; a refresh keeps the game. **New room** (results / final, small, behind a confirm
 * modal) starts a fresh Room and drops every Player; **Play again** (final) starts the next Game in this Room with
 * the same Players.
 * Large type throughout so it reads from the back of the room. Phases:
 * - lobby: pine band on top, title centered; red half with the QR (`/join/<CODE>`) and the code set huge (clicking
 *   the QR or the link copies the full join link); Players scattered with "I'm <name>!" speech bubbles, or Santa
 *   waiting while nobody has joined; **Start round** once a connected Player is there.
 * - round: Word picture + Word centered on top, countdown top-right, every Player's live canvas filling the rest of the
 *   screen (no scrolling), outage band, naughty flashes; when the round ends: the winner on gold or "Santa wins" on red.
 * - results: one screen, no scrolling. Pine band (round, QR button (modal) so people can (re)join, New room); podium
 *   on the left; Leaderboard beside it with **Next round** in the bottom-right corner.
 * - final: final standings with Game wins, **Gallery** (every drawing of the Game by Round), **Play again**.
 * Between Rounds and at the end, a desktop-only ⓘ button opens the Judge spend panel (host only: the Screen is the host).
 * Each Round's drawings are saved to the gallery (IndexedDB) when its results show; Game wins live in localStorage.
 * While the socket is down a corner card offers **Reconnect now**.
 * A flag Button (lobby, between Rounds, end) switches the Screen's Language; English until the host picks another.
 */
export function Screen() {
	const [code, setCode] = useState<string | null>(null);
	const [room, setRoom] = useState<Room | null>(null);
	const [error, setError] = useState<string | null>(null);
	const { snapshots, onBinary, clear } = useSnapshots();
	const { flashing, flash } = useNaughtyFlash();
	const roundNumber = useRef<number | null>(null);
	const wins = useGameWins(room);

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
			} else if (msg.type === "naughty") {
				flash(msg.playerId);
			} else if (msg.type === "error") {
				const key = SERVER_ERROR_TEXT[msg.code];
				setError(key ? i18n.t(key) : msg.message);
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

	// Gallery: keep only this Game's drawings (tosses the last Game's on Play again, another Room's on New game).
	const roomCode = room?.code;
	const gameNumber = room?.gameNumber;
	useEffect(() => {
		if (roomCode && gameNumber) void pruneGallery({ room: roomCode, game: gameNumber });
	}, [roomCode, gameNumber]);

	// Gallery: when a Round's results show, save every Player's last drawing of it (idempotent, so replays are fine).
	const result = room?.phase === "results" || room?.phase === "final" ? room.lastResult : null;
	useEffect(() => {
		if (!result || !roomCode || !gameNumber) return;
		for (const [playerId, url] of Object.entries(snapshots)) {
			fetch(url)
				.then((r) => r.blob())
				.then((jpeg) =>
					saveDrawing({
						room: roomCode,
						game: gameNumber,
						round: result.number,
						wordId: result.wordId,
						playerId,
						winner: result.winnerId === playerId,
						jpeg,
					}),
				)
				.catch(() => {}); // URL revoked mid-save (new frame): the newer one is saved by the next run
		}
	}, [result, snapshots, roomCode, gameNumber]);

	return (
		<ScreenView
			room={room}
			code={code}
			status={status}
			error={error}
			snapshots={snapshots}
			flashing={flashing}
			wins={wins}
			onReconnect={reconnect}
			onStartRound={() => send({ type: "start_round" })}
			onPlayAgain={() => send({ type: "play_again" })}
			onNewRoom={async () => {
				clearSession(SCREEN_SESSION_KEY);
				await pruneGallery();
				location.reload();
			}}
		/>
	);
}

/** Which Screen modal is open: the join QR (between Rounds), Judge spend, gallery, or the New room confirm. */
export type ScreenPanel = "qr" | "spend" | "gallery" | "new-room";

export type ScreenViewProps = {
	room: Room | null;
	code: string | null;
	status: SocketStatus;
	error: string | null;
	/** Latest Snapshot object URL per playerId. */
	snapshots: Record<string, string>;
	/** Players whose Naughty flash is showing. */
	flashing: ReadonlySet<string>;
	wins: Record<string, number>;
	onReconnect: () => void;
	onStartRound: () => void;
	onPlayAgain: () => void;
	/** Leave this Room for a fresh one (after the confirm modal). */
	onNewRoom: () => void;
	/** Modal open on mount (dev preview). */
	initialPanel?: ScreenPanel | null;
	/** Gallery drawings to show in place of the stored ones (dev preview). */
	galleryItems?: GalleryItem[];
	/** Language picker open on mount (dev preview). */
	languageOpen?: boolean;
};

/** What the Screen shows for a Room, without the socket: every phase, the modals and the connection overlay. */
export function ScreenView({
	room,
	code,
	status,
	error,
	snapshots,
	flashing,
	wins,
	onReconnect,
	onStartRound: startRound,
	onPlayAgain: playAgain,
	onNewRoom: newRoom,
	initialPanel = null,
	galleryItems,
	languageOpen = false,
}: ScreenViewProps) {
	const { t } = useTranslation();
	const wordLabel = useWordLabel();
	const [panel, setPanel] = useState<ScreenPanel | null>(initialPanel);
	const closePanel = useCallback(() => setPanel(null), []);
	const qrOpen = panel === "qr";
	/** "Link copied" shows for a moment after the lobby QR or link is clicked. */
	const [copied, setCopied] = useState(false);
	useEffect(() => {
		if (!copied) return;
		const timer = setTimeout(() => setCopied(false), COPIED_MS);
		return () => clearTimeout(timer);
	}, [copied]);

	// QR modal is for between Rounds only; spend / gallery panels for between Rounds and the end.
	useEffect(() => {
		setPanel((p) => {
			if (p === "qr" && room?.phase !== "results") return null;
			if (room?.phase !== "results" && room?.phase !== "final") return null;
			return p;
		});
	}, [room?.phase]);

	const players = room?.players ?? [];
	const origin = shareOrigin();
	const joinUrl = `${origin.replace(/^https?:\/\//, "")}/join`;
	const overlay = <ConnectionOverlay status={status} onReconnect={onReconnect} variant="screen" />;
	const errorBar = error && (
		<p className="text-[1.4vw] font-medium bg-accent-2 text-paper px-[2vw] py-[0.5vw] shrink-0">{error}</p>
	);

	if (room?.phase === "round" && room.round) {
		const round = room.round;
		const drawers = players.filter((p) => !p.waiting);
		if (round.status === "countdown")
			return (
				<main className="h-dvh overflow-hidden">
					<CountdownOverlay round={round} />
					{overlay}
				</main>
			);
		return (
			<main className="h-dvh overflow-hidden px-[1.2vw] py-[0.8vw] flex flex-col gap-[0.6vw]">
				{/* Word picture + Word dead center: equal side columns, the countdown in the right one. */}
				<header className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-[2vw] shrink-0">
					<div className="col-start-2 w-max max-w-[70vw] flex items-center justify-center gap-[1vw]">
						<WordPicture wordId={round.wordId} className="h-[5.5vw] w-[5.5vw] shrink-0" />
						<h1 className="title whitespace-nowrap" style={{ fontSize: wordSize(wordLabel(round.wordId)) }}>
							{wordLabel(round.wordId)}
						</h1>
					</div>
					<RoundTimer round={round} className="text-[4.4vw] justify-self-end" />
				</header>
				<OutageBanner show={room.outage} className="text-[1.6vw] py-[0.4vw] shrink-0" />
				{errorBar}
				<section className="flex-1 min-h-0">
					<CanvasGrid players={drawers} snapshots={snapshots} flashing={flashing} />
				</section>
				{round.status === "ended" && <RoundEndOverlay round={round} players={players} snapshots={snapshots} />}
				{overlay}
			</main>
		);
	}

	if ((room?.phase === "results" && room.lastResult) || room?.phase === "final") {
		const last = room.roundsPlayed >= room.totalRounds;
		return (
			<main className={`relative flex flex-col ${room.phase === "results" ? "h-dvh overflow-hidden" : "min-h-dvh"}`}>
				<TopBand className="flex items-center gap-[2vw] px-[2vw] py-[1.2vw]">
					<p className="title text-[2.6vw] flex-1">{t("landing.title")}</p>
					{room.phase === "results" && (
						<p className="caps text-[1.6vw] text-accent">
							{t("screen.roundOf", { n: room.roundsPlayed, total: room.totalRounds })}
						</p>
					)}
					{room.phase === "results" && code && (
						<Button
							size="icon"
							className="text-[1.6vw]"
							onClick={() => setPanel("qr")}
							aria-label={t("screen.showQr")}
							title={t("screen.showQr")}
						>
							<QrIcon className="w-[1.4em] h-[1.4em]" />
						</Button>
					)}
					{room.phase === "final" && (
						<>
							<Button size="sm" onClick={() => setPanel("gallery")}>
								<GalleryIcon className="w-[1.1em] h-[1.1em]" />
								{t("screen.gallery")}
							</Button>
							<Button variant="primary" size="md" onClick={playAgain} disabled={status !== "open"}>
								{t("screen.playAgain")}
							</Button>
						</>
					)}
					{/* Deliberately small: Play again is the common case; New room drops everyone. */}
					<Button size="sm" className="text-[clamp(0.8rem,0.85vw,1.8rem)]" onClick={() => setPanel("new-room")}>
						{t("screen.newRoom")}
					</Button>
					<LanguageButton device="screen" className="text-[1.6vw]" initialOpen={languageOpen} />
					<span className="hidden lg:contents">
						<Button
							size="icon"
							className="text-[1.6vw]"
							onClick={() => setPanel("spend")}
							aria-label="Judge spend"
							title="Judge spend"
						>
							<InfoIcon className="w-[1.4em] h-[1.4em]" />
						</Button>
					</span>
				</TopBand>
				{room.phase === "final" ? (
					<div className="flex-1 min-h-0 p-[1.5vw] flex flex-col items-center gap-[1.2vw]">
						{errorBar}
						<div className="flex-1 grid place-items-center w-full">
							<FinalStandings room={room} wins={wins} />
						</div>
					</div>
				) : (
					room.lastResult && (
						// One screen, no scrolling: podium on the left, Santa's List + Next round in the right column.
						<div className="flex-1 min-h-0 grid grid-cols-[minmax(0,1fr)_min(22vw,40vh)] gap-[1.5vw] p-[1.2vw]">
							<div className="min-h-0 flex flex-col gap-[0.8vw]">
								{errorBar}
								<ResultsView
									result={room.lastResult}
									players={players}
									snapshots={snapshots}
									className="flex-1 min-h-0"
								/>
							</div>
							<div className="min-h-0 flex flex-col gap-[1.2vw]">
								<ScoreBoard
									players={players}
									result={room.lastResult}
									wins={wins}
									className="min-h-0 overflow-y-auto"
								/>
								{!last && (
									<Button
										variant="primary"
										size="lg"
										onClick={startRound}
										disabled={status !== "open"}
										className="mt-auto self-end"
									>
										{t("screen.nextRound")}
									</Button>
								)}
							</div>
						</div>
					)
				)}
				{qrOpen && code && <QrModal url={`${origin}/join/${code}`} code={code} onClose={closePanel} />}
				{panel === "spend" && <SpendModal room={room} onClose={closePanel} />}
				{panel === "gallery" && <GalleryModal room={room} onClose={closePanel} items={galleryItems} />}
				{panel === "new-room" && <NewRoomModal onConfirm={newRoom} onClose={closePanel} />}
				{overlay}
			</main>
		);
	}

	const canStart = status === "open" && players.some((p) => p.connected);
	const fullJoinUrl = code ? `${origin}/join/${code}` : null;
	/** Host convenience: the QR and the link copy the full join link (code included) for a chat invite. Flat on purpose. */
	const copyJoin = async () => {
		if (fullJoinUrl && (await copyText(fullJoinUrl))) setCopied(true);
	};
	const copyable =
		"cursor-pointer transition-transform hover:-translate-y-[0.15vw] focus-visible:outline-[0.2vw] focus-visible:outline-offset-[0.4vw] focus-visible:outline-paper";
	return (
		<main className="h-dvh overflow-hidden flex flex-col">
			{/* No band or garland: the title heads the red half. Sizes use min(vw, vh) so the title, QR and code always
			    fit one screen, whatever the projector's aspect ratio. */}
			<div className="flex-1 min-h-0 grid grid-cols-2">
				<section className="bg-accent-2 text-paper flex flex-col items-center justify-center gap-[min(1.4vw,2vh)] px-[3vw] py-[min(1.5vw,2vh)] text-center min-h-0">
					<p className="title text-[min(3.4vw,6vh)] leading-[1.05] max-w-none">
						{t("landing.title")}
						<span className="block text-[0.6em] text-ink">{t("landing.subtitle")}</span>
					</p>
					<h1 className="title text-[min(2.4vw,4.2vh)] max-w-none">{t("screen.scanToJoin")}</h1>
					{/* QR spans exactly the room code's width: the code sizes the column, the QR fills it. */}
					<div className="grid w-max gap-[min(1.6vw,2.2vh)] justify-items-center">
						{fullJoinUrl && (
							<div className="w-full [contain:inline-size]">
								<button
									type="button"
									onClick={copyJoin}
									title={t("screen.copyLink")}
									className={`block w-full ${copyable}`}
								>
									<JoinQr url={fullJoinUrl} color="#ffffff" className="float w-full h-auto aspect-square" />
								</button>
							</div>
						)}
						<p className="text-[min(1.1vw,2vh)] whitespace-nowrap" aria-live="polite">
							{copied ? (
								<strong className="font-semibold">{t("screen.linkCopied")}</strong>
							) : (
								<>
									{t("screen.orOpen")}{" "}
									<button
										type="button"
										onClick={copyJoin}
										disabled={!fullJoinUrl}
										title={t("screen.copyLink")}
										className={`font-semibold ${copyable}`}
									>
										{joinUrl}
									</button>{" "}
									{t("screen.andType")}
								</>
							)}
						</p>
						<p className="caps text-[min(10vw,14vh)] tracking-[0.06em] leading-[0.85]">
							{(code ?? "····").split("").map((ch, i) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: fixed 4-letter code, position is the identity
								<span key={i} className="float" style={{ "--float-delay": `${-i * 1.9}s` } as CSSProperties}>
									{ch}
								</span>
							))}
						</p>
					</div>
				</section>

				{/* Only what someone can act on: no heading or count; Start round once a connected Player is there. */}
				<section className="relative flex flex-col items-center gap-[min(2vw,3vh)] px-[3vw] py-[min(2.5vw,3.5vh)] min-h-0">
					<LanguageButton
						device="screen"
						className="absolute top-[1.2vw] right-[1.2vw] text-[1.4vw]"
						initialOpen={languageOpen}
					/>
					{error && (
						<p className="w-full text-[1.6vw] font-semibold bg-accent-2 text-paper px-[1.5vw] py-[0.6vw]">{error}</p>
					)}
					{players.length === 0 ? (
						<div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-[min(1.5vw,2vh)]">
							<img src="/art/santa-judge.webp" alt="" className="h-[min(18vw,32vh)] w-auto" />
							<p className="text-[min(2vw,3.4vh)] text-muted">
								{t("screen.waitingPlayers")}
								<span className="waiting-dots" aria-hidden="true">
									<span>.</span>
									<span>.</span>
									<span>.</span>
								</span>
							</p>
						</div>
					) : (
						<LobbyCrowd players={players} wins={wins} />
					)}
					{canStart && (
						<div className="pop-in">
							<Button variant="primary" size="lg" onClick={startRound}>
								{t("screen.startRound")}
							</Button>
						</div>
					)}
				</section>
			</div>
			{overlay}
		</main>
	);
}
