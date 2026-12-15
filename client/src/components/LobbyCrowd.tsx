import type { Player } from "@xmas/shared";
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Avatar } from "./Avatar";
import { WinsBadge } from "./HostPanels";

/**
 * The Screen lobby's Players, scattered over the white area: each one a big Avatar saying "I'm <name>!" in a comic
 * speech bubble (plus their Game wins). Ten loose spots (a staggered 3-2-3-2 pattern, filled middle-first so a few
 * Players don't huddle in a corner), each nudged and tilted by an amount that depends only on the player id, so
 * nobody moves when someone else joins. Each Player pops in, then floats. Disconnected Players are faded.
 * Everyone shares one size, shrunk just enough that no two Players overlap (many Players, long names, Game wins);
 * a few Players keep the full size.
 */

/** Spot centers in % of the area, in fill order. */
const SPOTS: readonly (readonly [number, number])[] = [
	[33, 38],
	[67, 38],
	[50, 62],
	[50, 15],
	[17, 62],
	[83, 62],
	[17, 15],
	[83, 15],
	[33, 85],
	[67, 85],
];

/** Stable 32-bit hash of a string (FNV-1a). */
function hash(s: string): number {
	let h = 2166136261;
	for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
	return h >>> 0;
}

/** Number in [-1, 1] from bits of `h` (`salt` picks which). */
function unit(h: number, salt: number): number {
	return (((h >>> (salt * 8)) & 0xff) / 255) * 2 - 1;
}

/** Gap kept between two Players, px. */
const GAP = 8;
/** Room for the tilt (up to 6°) and the float: each box counts as this much bigger, as a share of its other side. */
const TILT = 0.11;
/** Below this the scale doesn't change (stops measuring from feeding back on itself). */
const EPSILON = 0.01;

/** Spot center of the `i`th Player in % of the area, nudged by their id. */
function spot(i: number, id: string): { x: number; y: number; rotate: number } {
	const [x, y] = SPOTS[i % SPOTS.length] ?? [50, 50];
	const h = hash(id);
	return { x: x + unit(h, 0) * 3, y: y + unit(h, 1) * 2, rotate: unit(h, 2) * 6 };
}

/** A Player's box: center and size in px, at scale 1. */
type Box = { x: number; y: number; w: number; h: number };

/**
 * Largest scale (at most 1) at which no two boxes overlap and every box stays inside `width` × `height`.
 * Boxes keep their centers and grow from them, so each pair allows the scale at which they just touch, along
 * whichever axis separates them further. Pure, for tests.
 */
export function fitScale(boxes: readonly Box[], width: number, height: number): number {
	let s = 1;
	for (const [i, a] of boxes.entries()) {
		const aw = a.w + a.h * TILT;
		const ah = a.h + a.w * TILT;
		s = Math.min(s, (2 * Math.min(a.x, width - a.x)) / aw, (2 * Math.min(a.y, height - a.y)) / ah);
		for (const b of boxes.slice(i + 1)) {
			const bw = b.w + b.h * TILT;
			const bh = b.h + b.w * TILT;
			const sx = (Math.abs(a.x - b.x) - GAP) / ((aw + bw) / 2);
			const sy = (Math.abs(a.y - b.y) - GAP) / ((ah + bh) / 2);
			s = Math.min(s, Math.max(sx, sy));
		}
	}
	return Math.max(0.2, s);
}

/** Lobby Players as speech-bubble Avatars scattered over the area (see the module comment). */
export function LobbyCrowd({ players, wins }: { players: readonly Player[]; wins: Record<string, number> }) {
	const area = useRef<HTMLUListElement>(null);
	const [scale, setScale] = useState(1);
	const scaleRef = useRef(scale);
	scaleRef.current = scale;

	// Measure every Player (sizes scale linearly with --crowd-scale) and refit on any size change: area resize,
	// fonts loading, a join, a longer name. Measured box sizes ignore transforms, so tilt and float don't count.
	useLayoutEffect(() => {
		const ul = area.current;
		if (!ul) return;
		const fit = () => {
			const items = [...ul.children] as HTMLElement[];
			const boxes = items.map((li, i) => {
				const p = spot(i, players[i]?.id ?? "");
				const body = li.firstElementChild as HTMLElement | null;
				const s = scaleRef.current;
				return {
					x: (p.x / 100) * ul.clientWidth,
					y: (p.y / 100) * ul.clientHeight,
					w: (body?.offsetWidth ?? 0) / s,
					h: (body?.offsetHeight ?? 0) / s,
				};
			});
			const next = fitScale(boxes, ul.clientWidth, ul.clientHeight);
			if (Math.abs(next - scaleRef.current) > EPSILON) setScale(next);
		};
		fit();
		const ro = new ResizeObserver(fit);
		ro.observe(ul);
		for (const li of ul.children) if (li.firstElementChild) ro.observe(li.firstElementChild);
		return () => ro.disconnect();
	}, [players]);

	const { t } = useTranslation();
	return (
		<ul ref={area} className="relative w-full flex-1 min-h-0" style={{ "--crowd-scale": scale } as CSSProperties}>
			{players.map((p, i) => {
				const { x, y, rotate } = spot(i, p.id);
				const h = hash(p.id);
				const style = {
					left: `${x}%`,
					top: `${y}%`,
					transform: `translate(-50%, -50%) rotate(${rotate.toFixed(1)}deg)`,
					"--float-delay": `${-((h % 50) / 10)}s`,
				} as CSSProperties;
				return (
					<li key={p.id} style={style} className={`absolute transition-opacity ${p.connected ? "" : "opacity-40"}`}>
						<div className="float">
							<div className="flex flex-col items-center gap-[calc(min(0.9vw,1.6vh)*var(--crowd-scale))]">
								<p
									className="bubble pop-in text-[calc(min(1.4vw,2.5vh)*var(--crowd-scale))] flex items-center gap-[0.35em]"
									style={{ "--pop-delay": "150ms" } as CSSProperties}
								>
									<span>{t("screen.imName", { name: p.name })}</span>
									<WinsBadge count={wins[p.id]} />
								</p>
								<div className="pop-in">
									<Avatar id={p.avatarId} size="calc(min(6vw, 10.5vh) * var(--crowd-scale))" />
								</div>
							</div>
						</div>
					</li>
				);
			})}
		</ul>
	);
}
