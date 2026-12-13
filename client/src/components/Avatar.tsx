import { AVATARS, type AvatarId } from "@xmas/shared";

/** Round avatar: the character's face on its flat palette circle, ink rim (`rim={false}` drops it, e.g. on a dark strip). `size` in px, or any CSS length. Decorative (aria-hidden). */
export function Avatar({ id, size = 64, rim = true }: { id: AvatarId; size?: number | string; rim?: boolean }) {
	const a = AVATARS.find((x) => x.id === id) ?? AVATARS[0];
	return (
		<div
			className={`grid place-items-center rounded-full shrink-0 overflow-hidden ${rim ? "border-2 border-ink" : ""}`}
			style={{ width: size, height: size, background: a.color }}
			aria-hidden
		>
			<img src={`/art/avatars/${a.id}.webp`} alt="" draggable={false} className="w-[90%] h-[90%] object-contain" />
		</div>
	);
}
