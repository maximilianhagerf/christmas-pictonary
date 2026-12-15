import type { CSSProperties, ReactNode } from "react";

/** A podium place, shown by the frame's metal and ornament: gold + crown, silver medal, bronze medal. */
export type FramePlace = 1 | 2 | 3;

const METAL: Record<FramePlace, string> = { 1: "gold", 2: "silver", 3: "bronze" };

/**
 * The transparent opening of each frame image (1024×1280 px, ornament on top), measured from its alpha. The three
 * images came out slightly different, so each keeps its own box. The content reaches 4 px under the rail, so no gap
 * shows between it and the beading.
 */
const OPENING: Record<FramePlace, { left: number; top: number; right: number; bottom: number }> = {
	1: { left: 123, top: 418, right: 901, bottom: 1154 },
	2: { left: 129, top: 402, right: 894, bottom: 1141 },
	3: { left: 124, top: 386, right: 897, bottom: 1156 },
};
const W = 1024;
const H = 1280;
const BLEED = 4;

/**
 * A picture frame around a square-ish picture (a drawing or a portrait): gold with a crown for 1st, silver and
 * bronze with a medal for 2nd and 3rd. Sized by its width (set it with `className` or `style`); it is 5:4 tall, the ornament
 * using the top fifth. `children` fill the opening on a white canvas.
 */
export function Frame({
	place,
	children,
	className = "",
	style,
}: {
	place: FramePlace;
	children: ReactNode;
	className?: string;
	style?: CSSProperties;
}) {
	const o = OPENING[place];
	return (
		<div className={`relative aspect-[4/5] ${className}`} style={style}>
			<div
				className="absolute bg-white overflow-hidden grid place-items-center"
				style={{
					left: `${((o.left - BLEED) / W) * 100}%`,
					top: `${((o.top - BLEED) / H) * 100}%`,
					width: `${((o.right - o.left + 2 * BLEED) / W) * 100}%`,
					height: `${((o.bottom - o.top + 2 * BLEED) / H) * 100}%`,
				}}
			>
				{children}
			</div>
			<img
				src={`/art/frame-${METAL[place]}.webp`}
				alt=""
				draggable={false}
				className="absolute inset-0 w-full h-full pointer-events-none"
			/>
		</div>
	);
}
