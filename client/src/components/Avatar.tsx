import { AVATARS, type AvatarId } from "@xmas/shared";

/** Round avatar: smiley on its gradient. `size` in px. */
export function Avatar({ id, size = 64 }: { id: AvatarId; size?: number }) {
	const a = AVATARS.find((x) => x.id === id) ?? AVATARS[0];
	return (
		<div
			className="grid place-items-center rounded-full shrink-0 border-2 border-ink"
			style={{
				width: size,
				height: size,
				fontSize: size * 0.6,
				background: `linear-gradient(135deg, ${a.from}, ${a.to})`,
			}}
			aria-hidden
		>
			{a.emoji}
		</div>
	);
}
