/**
 * Screen-side live drawing grid.
 * - `useSnapshots`: keeps the latest snapshot per Player as an object URL (revokes old ones) plus its JPEG Blob.
 * - `bestGrid`: columns/rows that make square tiles as big as possible in the available box.
 * - `CanvasGrid`: every Player's latest drawing at once, no scrolling; name + Santa's guess overlaid on the tile.
 */
import { AVATARS, decodeSnapshotFrame, type Player } from "@xmas/shared";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Avatar } from "./Avatar";
import { GuessLabel } from "./GuessLabel";

/**
 * Latest snapshot object URL per playerId, a handler for Screen binary frames, and `clear` (new round).
 * `jpegOf` returns the JPEG Blob behind a Player's current URL: read it directly, never `fetch` the blob: URL
 * (the production CSP's `connect-src` blocks that).
 */
export function useSnapshots(): {
	snapshots: Record<string, string>;
	jpegOf: (playerId: string) => Blob | undefined;
	onBinary: (data: ArrayBuffer) => void;
	clear: () => void;
} {
	const [snapshots, setSnapshots] = useState<Record<string, string>>({});
	const urls = useRef<Record<string, string>>({});
	const jpegs = useRef<Record<string, Blob>>({});

	const jpegOf = useCallback((playerId: string) => jpegs.current[playerId], []);

	const onBinary = useCallback((data: ArrayBuffer) => {
		const frame = decodeSnapshotFrame(data);
		if (!frame) return;
		const jpeg = new Blob([new Uint8Array(frame.jpeg)], { type: "image/jpeg" });
		const url = URL.createObjectURL(jpeg);
		const old = urls.current[frame.playerId];
		jpegs.current = { ...jpegs.current, [frame.playerId]: jpeg };
		urls.current = { ...urls.current, [frame.playerId]: url };
		setSnapshots(urls.current);
		if (old) URL.revokeObjectURL(old);
	}, []);

	const clear = useCallback(() => {
		for (const u of Object.values(urls.current)) URL.revokeObjectURL(u);
		urls.current = {};
		jpegs.current = {};
		setSnapshots({});
	}, []);

	useEffect(
		() => () => {
			for (const u of Object.values(urls.current)) URL.revokeObjectURL(u);
		},
		[],
	);

	return { snapshots, jpegOf, onBinary, clear };
}

/**
 * Pick the column count that gives the largest square tile for `n` tiles in a `width`×`height` box.
 * On a 16:9 screen: 2 → side by side (½ each), 3 → three across, 4 → 2×2, 5–6 → 3×2, 7–8 → 4×2, 10 → 5×2.
 * Ties go to fewer columns (squarer layout).
 */
export function bestGrid(n: number, width: number, height: number, gap: number): { cols: number; size: number } {
	let best = { cols: 1, size: 0 };
	for (let cols = 1; cols <= Math.max(1, n); cols++) {
		const rows = Math.ceil(n / cols);
		const size = Math.floor(Math.min((width - gap * (cols - 1)) / cols, (height - gap * (rows - 1)) / rows));
		if (size > best.size) best = { cols, size };
	}
	return best;
}

/** Size of an element, updated on resize. */
function useBoxSize<T extends HTMLElement>(): [RefObject<T | null>, { width: number; height: number }] {
	const ref = useRef<T | null>(null);
	const [box, setBox] = useState({ width: 0, height: 0 });
	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		const ro = new ResizeObserver(([entry]) => {
			if (entry) setBox({ width: entry.contentRect.width, height: entry.contentRect.height });
		});
		ro.observe(el);
		return () => ro.disconnect();
	}, []);
	return [ref, box];
}

/** All Players' live canvases, sized to fill the parent without scrolling. Parent must give it a height. */
export function CanvasGrid({
	players,
	snapshots,
	flashing,
}: {
	players: readonly Player[];
	snapshots: Record<string, string>;
	/** Players currently flashing the naughty flash (red tile). */
	flashing?: ReadonlySet<string>;
}) {
	const [ref, box] = useBoxSize<HTMLDivElement>();
	const gap = Math.round(Math.min(box.width, box.height) * 0.015);
	const { cols, size } = bestGrid(players.length, box.width, box.height, gap);
	return (
		<div ref={ref} className="h-full w-full min-h-0 overflow-hidden">
			{size > 0 && (
				<ul
					className="grid h-full content-center justify-center"
					style={{ gridTemplateColumns: `repeat(${cols}, ${size}px)`, gap }}
				>
					{players.map((p) => (
						<Tile key={p.id} player={p} src={snapshots[p.id]} size={size} naughty={flashing?.has(p.id) ?? false} />
					))}
				</ul>
			)}
		</div>
	);
}

/**
 * One square drawing tile: white paper, ink border (flat, no shadow: tiles are not tappable), a strip in the
 * Player's avatar colour with avatar, name and Santa's guess (ink text on gold, paper on pine or red). Offline Players fade; a naughty flash turns the tile red.
 */
function Tile({ player: p, src, size, naughty }: { player: Player; src?: string; size: number; naughty: boolean }) {
	const { t } = useTranslation();
	const font = Math.max(12, Math.round(size * 0.045));
	const color = (AVATARS.find((a) => a.id === p.avatarId) ?? AVATARS[0]).color;
	const onGold = color === AVATARS[1].color;
	return (
		<li
			className={`relative bg-white border-2 border-ink rounded-card overflow-hidden ${p.connected ? "" : "opacity-40"}`}
			style={{ width: size, height: size }}
		>
			{src ? (
				<img src={src} alt={t("common.drawingOf", { name: p.name })} className="w-full h-full object-contain" />
			) : (
				<span className="absolute inset-0 grid place-items-center text-muted" style={{ fontSize: font }}>
					{t("common.noDrawingYet")}
				</span>
			)}
			{naughty && (
				<span
					className="caps absolute inset-0 grid place-items-center bg-accent-2/85 text-paper"
					style={{ fontSize: font * 2.6 }}
				>
					{t("round.naughtyTag")}
				</span>
			)}
			<div
				className={`absolute inset-x-0 bottom-0 flex items-center gap-[0.5em] border-t-2 border-ink px-[0.6em] py-[0.35em] ${onGold ? "text-ink" : "text-paper"}`}
				style={{ fontSize: font, background: color }}
			>
				<Avatar id={p.avatarId} size={Math.round(font * 1.8)} rim={false} />
				<span className="font-bold truncate shrink-0 max-w-[40%]">{p.name}</span>
				<GuessLabel guess={p.lastGuess} className="truncate ml-auto" />
			</div>
		</li>
	);
}
