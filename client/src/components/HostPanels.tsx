/**
 * Host-only pieces of the Screen between Rounds and at the end of a Game:
 * - `SpendModal`: what the Judge cost for the last Round and this Game (estimated from tokens), with a button to the
 *   provider console for the balance (there is no balance API). The one place the UI may name the Judge (ADR-0005).
 * The spend panel stays in English: it is an operator tool, not party copy. Everything else follows the Screen's Language.
 * - `GalleryModal`: every drawing of the Game, scrollable, grouped by Round.
 * - `NewRoomModal`: confirm before leaving this Room for a fresh one.
 * - `WinsBadge`: a Player's Game wins in this Room (crown + count), nothing at 0.
 */
import type { JudgeKind, Player, Room, Spend } from "@xmas/shared";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { type GalleryDrawing, loadGallery } from "../gallery";
import { useWordLabel } from "../i18n";
import { Avatar } from "./Avatar";
import { Button, CrownIcon, Modal } from "./ui";

const JUDGE_LABEL: Record<JudgeKind, string> = {
	"jev-typesafe": "Jev, direct from TypeSafe",
	"jev-openrouter": "Jev via OpenRouter",
	gemini: "Gemini via OpenRouter",
	mock: "Mock judge (no spend)",
};

const TYPESAFE_CONSOLE = "https://console.typesafe.ai";

/** USD with enough decimals to show two significant digits of tiny amounts: $0.00021, $0.042, $1.50. */
export function usd(n: number): string {
	if (n <= 0) return "$0";
	const decimals = Math.min(8, Math.max(2, 1 - Math.floor(Math.log10(n))));
	return `$${n.toFixed(decimals)}`;
}

function SpendColumn({ title, spend }: { title: string; spend: Spend }) {
	return (
		<section className="flex flex-col gap-[0.6vw]">
			<h3 className="caps text-[1.8vw]">{title}</h3>
			<p className="caps text-[3.4vw] tabular-nums leading-none">{usd(spend.estimatedCostUsd)}</p>
			<dl className="grid grid-cols-[auto_1fr] gap-x-[1vw] gap-y-[0.3vw] text-[1.3vw]">
				<dt className="text-muted">Calls</dt>
				<dd className="tabular-nums">{spend.calls.toLocaleString()}</dd>
				<dt className="text-muted">Failed</dt>
				<dd className="tabular-nums">{spend.failures.toLocaleString()}</dd>
				<dt className="text-muted">Input tokens</dt>
				<dd className="tabular-nums">{spend.totalTokens.toLocaleString()}</dd>
			</dl>
		</section>
	);
}

/** Judge spend for the last Round and this Game. Cost is an estimate (tokens × list price) unless the provider reports it. */
export function SpendModal({ room, onClose }: { room: Room; onClose: () => void }) {
	const { stats } = room;
	return (
		<Modal title="Judge spend" onClose={onClose} className="w-[min(60vw,900px)]">
			<div className="flex flex-col gap-[1.6vw]">
				<p className="text-[1.3vw]">
					<span className="text-muted">Judge: </span>
					<strong className="font-semibold">{JUDGE_LABEL[room.judge]}</strong>
					{stats.medianLatencyMs !== null && (
						<span className="text-muted"> · median {Math.round(stats.medianLatencyMs)} ms per call</span>
					)}
				</p>
				<div className="grid grid-cols-2 gap-[3vw]">
					<SpendColumn title={room.round ? `Round ${room.round.number}` : "Last Round"} spend={stats.round} />
					<SpendColumn title={`This Game (${room.gameNumber})`} spend={stats} />
				</div>
				<p className="text-[1.1vw] text-muted">
					Costs are estimates from input tokens at list price. The balance is only shown in the provider’s console.
				</p>
				{room.judge === "jev-typesafe" && (
					<Button
						size="sm"
						className="self-start"
						onClick={() => window.open(TYPESAFE_CONSOLE, "_blank", "noopener,noreferrer")}
					>
						Check balance on TypeSafe ↗
					</Button>
				)}
			</div>
		</Modal>
	);
}

/** One gallery drawing ready to show: its picture as a URL in place of the stored JPEG. */
export type GalleryItem = Omit<GalleryDrawing, "jpeg"> & { url: string };

/** Object URLs for the Game's stored drawings; revoked on close. `null` while loading. Skipped when `!enabled`. */
function useGallery(room: string, game: number, enabled: boolean): GalleryItem[] | null {
	const [items, setItems] = useState<GalleryItem[] | null>(null);
	useEffect(() => {
		if (!enabled) return;
		let live = true;
		let urls: string[] = [];
		loadGallery(room, game).then((ds) => {
			if (!live) return;
			const withUrls = ds.map((d) => ({ ...d, url: URL.createObjectURL(d.jpeg) }));
			urls = withUrls.map((d) => d.url);
			setItems(withUrls);
		});
		return () => {
			live = false;
			for (const u of urls) URL.revokeObjectURL(u);
		};
	}, [room, game, enabled]);
	return items;
}

/**
 * Every drawing of this Game, scrollable, one section per Round (Word as heading, Round winner first and marked).
 * Reads the gallery from IndexedDB, unless `items` is given (dev preview fixtures).
 */
export function GalleryModal({
	room,
	onClose,
	items: given,
}: {
	room: Room;
	onClose: () => void;
	items?: GalleryItem[];
}) {
	const { t } = useTranslation();
	const wordLabel = useWordLabel();
	const stored = useGallery(room.code, room.gameNumber, given === undefined);
	const items = given ?? stored;
	const byId = new Map(room.players.map((p) => [p.id, p]));
	const rounds = new Map<number, NonNullable<typeof items>>();
	for (const d of items ?? []) rounds.set(d.round, [...(rounds.get(d.round) ?? []), d]);
	return (
		<Modal title={t("screen.allDrawings")} onClose={onClose} className="w-[90vw]">
			{items === null ? null : rounds.size === 0 ? (
				<p className="text-[1.6vw] text-muted py-[2vw]">{t("screen.noDrawings")}</p>
			) : (
				<div className="flex flex-col gap-[2.4vw]">
					{[...rounds].map(([n, ds]) => {
						const first = ds[0];
						const santaWins = !ds.some((d) => d.winner);
						return (
							<section key={n} className="flex flex-col gap-[1vw]">
								<div className="flex items-baseline gap-[1.2vw]">
									<p className="caps text-[1.6vw] text-muted">{t("common.roundN", { n })}</p>
									<h3 className="title text-[3vw] max-w-none">{first ? wordLabel(first.wordId) : ""}</h3>
									{santaWins && (
										<span className="caps text-[1.3vw] bg-accent-2 text-paper px-[0.8vw] py-[0.2vw]">
											{t("round.santaWinsGame")}
										</span>
									)}
								</div>
								<ul className="grid grid-cols-5 gap-[1.4vw]">
									{ds.map((d) => (
										<GalleryTile key={d.playerId} drawing={d} player={byId.get(d.playerId)} />
									))}
								</ul>
							</section>
						);
					})}
				</div>
			)}
		</Modal>
	);
}

function GalleryTile({ drawing, player }: { drawing: GalleryItem; player: Player | undefined }) {
	const { t } = useTranslation();
	const wordLabel = useWordLabel();
	return (
		<li className="flex flex-col gap-[0.5vw] min-w-0">
			<div className="relative w-full aspect-square bg-white border-2 border-ink overflow-hidden">
				<img
					src={drawing.url}
					alt={t("screen.drawingOfWord", { name: player?.name ?? "?", word: wordLabel(drawing.wordId) })}
					className="w-full h-full object-contain"
				/>
				{drawing.winner && (
					<span className="caps absolute left-0 top-0 px-[0.6vw] py-[0.2vw] text-[1.3vw] bg-accent border-r-2 border-b-2 border-ink">
						{t("screen.winner")}
					</span>
				)}
			</div>
			<div className="flex items-center gap-[0.5vw] min-w-0">
				{player && <Avatar id={player.avatarId} size={32} />}
				<span className="font-semibold text-[1.3vw] truncate">{player?.name ?? t("screen.gone")}</span>
			</div>
		</li>
	);
}

/** Confirm a New room: says what is lost. Cancel has focus, so Enter / Escape never drops the Room by accident. */
export function NewRoomModal({ onConfirm, onClose }: { onConfirm: () => void; onClose: () => void }) {
	const { t } = useTranslation();
	return (
		<Modal title={t("screen.newRoomTitle")} onClose={onClose} className="w-[min(46vw,90vh)]">
			<div className="flex flex-col gap-[1.6vw]">
				<p className="text-[1.4vw]">{t("screen.newRoomBody")}</p>
				<div className="flex justify-end gap-[1vw]">
					<Button autoFocus onClick={onClose}>
						{t("common.cancel")}
					</Button>
					<Button variant="danger" onClick={onConfirm}>
						{t("screen.newRoom")}
					</Button>
				</div>
			</div>
		</Modal>
	);
}

/** A Player's Game wins in this Room: gold crown + count. Renders nothing for 0. */
export function WinsBadge({ count, className = "" }: { count: number | undefined; className?: string }) {
	const { t } = useTranslation();
	if (!count) return null;
	return (
		<span
			className={`caps inline-flex items-center gap-[0.15em] tabular-nums shrink-0 ${className}`}
			title={t("round.gamesWon", { n: count })}
		>
			<CrownIcon className="w-[1.1em] h-[1.1em] text-accent" />
			{count}
		</span>
	);
}
