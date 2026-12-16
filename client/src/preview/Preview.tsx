/**
 * Dev-only design preview (`/preview`): every screen of the app at once, each in its own iframe at real device size
 * (the views size type with vw/vh, so they need their own viewport), fed fixture Rooms instead of a server.
 * Knobs on top (Language, Player count, long names, longest Word, Game wins, disconnected, late joiner) apply to every frame.
 * `/preview/frame?f=<id>&…` renders one screen full size. Never in the production build (see `App.tsx`).
 */
import { LANGUAGES, type Language } from "@xmas/shared";
import { useEffect, useState } from "react";
import { Landing } from "../App";
import type { GalleryItem } from "../components/HostPanels";
import { InviteButton } from "../components/Invite";
import { LanguagePage } from "../components/LanguagePicker";
import { asLanguage, LANGUAGE_NAMES, showLanguage } from "../i18n";
import { JoinedView, JoinFormView } from "../views/Join";
import { PrivacyPage } from "../views/Privacy";
import { type ScreenPanel, ScreenView } from "../views/Screen";
import {
	CODE,
	DEFAULT_OPTIONS,
	doodles,
	type FixtureOptions,
	makeGallery,
	makeRoom,
	makeWins,
	type RoundKind,
} from "./fixtures";

/** Ignores everything (fixture callbacks). */
const noop = (..._: unknown[]): void => {};

type Device = "screen" | "phone";
type FrameDef = { id: string; label: string; device: Device };

const FRAMES: readonly FrameDef[] = [
	{ id: "landing", label: "Landing", device: "screen" },
	{ id: "s-lobby", label: "Lobby", device: "screen" },
	{ id: "s-lobby-offline", label: "Lobby, connection lost", device: "screen" },
	{ id: "s-lobby-language", label: "Lobby, Language picker", device: "screen" },
	{ id: "s-round-countdown", label: "Countdown", device: "screen" },
	{ id: "s-round", label: "Round", device: "screen" },
	{ id: "s-round-last10", label: "Round, last 10 s", device: "screen" },
	{ id: "s-round-outage", label: "Round, Judge outage", device: "screen" },
	{ id: "s-round-naughty", label: "Naughty flash", device: "screen" },
	{ id: "s-round-won", label: "Round won", device: "screen" },
	{ id: "s-round-santa", label: "Santa wins the round", device: "screen" },
	{ id: "s-results", label: "Results", device: "screen" },
	{ id: "s-results-santa", label: "Results, Santa won", device: "screen" },
	{ id: "s-results-qr", label: "Results, QR modal", device: "screen" },
	{ id: "s-results-spend", label: "Judge spend", device: "screen" },
	{ id: "s-final", label: "Final", device: "screen" },
	{ id: "s-final-gallery", label: "Final, gallery", device: "screen" },
	{ id: "s-final-new-room", label: "New room confirm", device: "screen" },
	{ id: "s-final-language", label: "Final, Language picker", device: "screen" },
	{ id: "landing", label: "Landing", device: "phone" },
	{ id: "p-language", label: "Language (first visit)", device: "phone" },
	{ id: "p-code", label: "Room code", device: "phone" },
	{ id: "p-name", label: "Name + Avatar", device: "phone" },
	{ id: "p-lobby", label: "Lobby", device: "phone" },
	{ id: "p-invite", label: "Invite", device: "phone" },
	{ id: "p-round-countdown", label: "Countdown", device: "phone" },
	{ id: "p-round", label: "Drawing", device: "phone" },
	{ id: "p-round-naughty", label: "Naughty flash", device: "phone" },
	{ id: "p-round-won", label: "Round won", device: "phone" },
	{ id: "p-round-santa", label: "Santa wins the round", device: "phone" },
	{ id: "p-watching", label: "Late joiner", device: "phone" },
	{ id: "p-results", label: "Results", device: "phone" },
	{ id: "p-results-2nd", label: "Results, 2nd", device: "phone" },
	{ id: "p-results-3rd", label: "Results, 3rd", device: "phone" },
	{ id: "p-final", label: "Final", device: "phone" },
	{ id: "p-final-2nd", label: "Final, 2nd", device: "phone" },
	{ id: "p-final-3rd", label: "Final, 3rd", device: "phone" },
	{ id: "p-offline", label: "Connection lost", device: "phone" },
	{ id: "p-privacy", label: "Privacy", device: "phone" },
];

const SIZE: Record<Device, { w: number; h: number; scale: number }> = {
	screen: { w: 1920, h: 1080, scale: 0.3 },
	phone: { w: 390, h: 844, scale: 0.55 },
};

function readOptions(params: URLSearchParams): FixtureOptions {
	return {
		players: Number(params.get("n") ?? DEFAULT_OPTIONS.players),
		longNames: params.get("long") === "1",
		wins: params.get("wins") === "1",
		disconnected: params.get("disc") === "1",
		lateJoiner: params.get("late") === "1",
		longWord: params.get("word") === "long",
	};
}

/** Language of every frame (`?lang=`), English by default. */
function readLanguage(params: URLSearchParams): Language {
	return asLanguage(params.get("lang")) ?? "en";
}

function query(opts: FixtureOptions, lang: Language): string {
	const p = new URLSearchParams({ lang, n: String(opts.players) });
	if (opts.longNames) p.set("long", "1");
	if (opts.wins) p.set("wins", "1");
	if (opts.disconnected) p.set("disc", "1");
	if (opts.lateJoiner) p.set("late", "1");
	if (opts.longWord) p.set("word", "long");
	return p.toString();
}

/** The overview page: knobs, then every frame scaled down, Screen row first, then phones. */
export function PreviewPage() {
	const [opts, setOpts] = useState(() => readOptions(new URLSearchParams(location.search)));
	const [lang, setLang] = useState(() => readLanguage(new URLSearchParams(location.search)));
	const q = query(opts, lang);
	useEffect(() => history.replaceState(null, "", `/preview?${q}`), [q]);
	const set = <K extends keyof FixtureOptions>(k: K, v: FixtureOptions[K]) => setOpts((o) => ({ ...o, [k]: v }));
	const toggle = (k: "longNames" | "wins" | "disconnected" | "lateJoiner" | "longWord", label: string) => (
		<label className="flex items-center gap-2">
			<input type="checkbox" checked={opts[k]} onChange={(e) => set(k, e.target.checked)} />
			{label}
		</label>
	);
	return (
		<main className="min-h-dvh bg-[#e9e6df] text-ink">
			<header className="sticky top-0 z-10 bg-ink text-paper px-6 py-3 flex flex-wrap items-center gap-6 text-sm">
				<strong className="text-base">Design preview</strong>
				<label className="flex items-center gap-2">
					Language
					<select value={lang} onChange={(e) => setLang(asLanguage(e.target.value) ?? "en")} className="text-ink">
						{LANGUAGES.map((l) => (
							<option key={l} value={l}>
								{LANGUAGE_NAMES[l]}
							</option>
						))}
					</select>
				</label>
				<label className="flex items-center gap-2">
					Players
					<input
						type="range"
						min={0}
						max={10}
						value={opts.players}
						onChange={(e) => set("players", Number(e.target.value))}
					/>
					<span className="tabular-nums w-5">{opts.players}</span>
				</label>
				{toggle("longNames", "Long names")}
				{toggle("longWord", "Long word")}
				{toggle("wins", "Game wins")}
				{toggle("disconnected", "Some disconnected")}
				{toggle("lateJoiner", "Late joiner")}
			</header>
			{(["screen", "phone"] as const).map((device) => (
				<section key={device} className="px-6 py-6">
					<h2 className="font-bold text-lg mb-4">{device === "screen" ? "Screen (projector)" : "Phone"}</h2>
					<div className="flex flex-wrap gap-6">
						{FRAMES.filter((f) => f.device === device).map((f) => (
							<Frame key={`${device}-${f.id}`} def={f} q={q} />
						))}
					</div>
				</section>
			))}
		</main>
	);
}

function Frame({ def, q }: { def: FrameDef; q: string }) {
	const { w, h, scale } = SIZE[def.device];
	const src = `/preview/frame?f=${def.id}&${q}`;
	return (
		<figure className="flex flex-col gap-1">
			<figcaption className="flex justify-between text-sm">
				<span className="font-semibold">{def.label}</span>
				<a href={src} target="_blank" rel="noreferrer" className="underline">
					open
				</a>
			</figcaption>
			<div className="overflow-hidden border border-ink/30 bg-paper" style={{ width: w * scale, height: h * scale }}>
				<iframe
					key={src}
					src={src}
					title={def.label}
					loading="lazy"
					style={{ width: w, height: h, transform: `scale(${scale})`, transformOrigin: "0 0", border: 0 }}
				/>
			</div>
		</figure>
	);
}

const ROUND_KIND: Record<string, RoundKind> = {
	"s-round-countdown": "countdown",
	"p-round-countdown": "countdown",
	"s-round": "drawing",
	"s-round-naughty": "drawing",
	"s-round-last10": "last10",
	"s-round-outage": "outage",
	"s-round-won": "won",
	"s-round-santa": "santa",
	"p-round": "drawing",
	"p-round-naughty": "drawing",
	"p-round-won": "won",
	"p-round-santa": "santa",
	"p-watching": "drawing",
};

/** Phone frames shown as a Player other than the leader: the fixture's scores put Player i in place i + 1. */
const MY_INDEX: Record<string, number> = {
	"p-results-2nd": 1,
	"p-results-3rd": 2,
	"p-final-2nd": 1,
	"p-final-3rd": 2,
};

const PANEL: Record<string, ScreenPanel> = {
	"s-results-qr": "qr",
	"s-results-spend": "spend",
	"s-final-gallery": "gallery",
	"s-final-new-room": "new-room",
};

/** One screen, full size, from `?f=<frame id>` and the knobs. */
export function PreviewFrame() {
	const params = new URLSearchParams(location.search);
	const id = params.get("f") ?? "landing";
	const base = readOptions(params);
	const lang = readLanguage(params);
	// Before the first render: every frame shows the knob's Language.
	useState(() => showLanguage(lang));
	const phone = id.startsWith("p-");
	// Phones need a Player to be (the 2nd/3rd frames need that many); the late joiner frame is about the last one.
	const myIndex = MY_INDEX[id] ?? 0;
	const opts = phone
		? { ...base, players: Math.max(myIndex + 1, base.players), lateJoiner: id === "p-watching" }
		: base;
	const phase =
		id.includes("round") || id === "p-watching"
			? "round"
			: id.includes("results")
				? "results"
				: id.includes("final")
					? "final"
					: "lobby";
	// Fixed for the frame\'s lifetime: the knobs reload the iframe.
	const [room] = useState(() => makeRoom(phase, opts, { round: ROUND_KIND[id], santa: id.endsWith("santa") }));
	const [snapshots, setSnapshots] = useState<Record<string, string>>({});
	useEffect(() => {
		void doodles(room.players).then(setSnapshots);
	}, [room]);
	const galleryFrame = PANEL[id] === "gallery";
	const longWord = opts.longWord;
	const [gallery, setGallery] = useState<GalleryItem[] | null>(null);
	useEffect(() => {
		if (galleryFrame) void makeGallery(room.players, longWord).then(setGallery);
	}, [galleryFrame, room, longWord]);
	const naughty = id.endsWith("naughty");
	const status = id.endsWith("offline") ? "closed" : "open";

	if (id === "landing") return <Landing />;
	if (id === "p-language") return <LanguagePage suggested={lang} onPick={noop} />;
	if (id === "p-privacy") return <PrivacyPage />;
	if (id === "p-invite") return <InviteButton code={CODE} initialOpen />;
	// The gallery modal opens on mount, so wait for its drawings.
	if (galleryFrame && !gallery) return null;
	if (!phone)
		return (
			<ScreenView
				room={room}
				code={CODE}
				status={status}
				error={null}
				snapshots={snapshots}
				flashing={new Set(naughty && room.players[1] ? [room.players[1].id] : [])}
				wins={makeWins(room.players, opts)}
				onReconnect={noop}
				onStartRound={noop}
				onPlayAgain={noop}
				onNewRoom={noop}
				initialPanel={PANEL[id] ?? null}
				galleryItems={gallery ?? undefined}
				languageOpen={id.endsWith("-language")}
			/>
		);
	if (id === "p-code" || id === "p-name")
		return (
			<JoinFormView
				step={id === "p-code" ? "code" : "name"}
				code={id === "p-code" ? "" : CODE}
				onCodeChange={noop}
				name="Rudolph"
				onNameChange={noop}
				focusName={false}
				resuming={false}
				busy={false}
				offline={false}
				canScan
				error={null}
				chosenAvatar={room.players[0]?.avatarId ?? null}
				taken={room.players.slice(1).map((p) => p.avatarId)}
				onPick={noop}
				onSubmitCode={(e) => e.preventDefault()}
				onSubmitName={(e) => e.preventDefault()}
				onScanned={noop}
				onDifferentRoom={noop}
				status="open"
				onReconnect={noop}
			/>
		);
	const me = id === "p-watching" ? room.players.at(-1) : room.players[myIndex];
	return (
		<JoinedView
			room={room}
			me={me}
			code={CODE}
			fallbackName=""
			status={status}
			onReconnect={noop}
			error={null}
			naughty={naughty}
			restore={null}
			resync={0}
			onSnapshot={noop}
			onChooseAvatar={noop}
		/>
	);
}
