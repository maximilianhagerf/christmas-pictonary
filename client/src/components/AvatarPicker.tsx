import { AVATAR_IDS, type AvatarId } from "@xmas/shared";
import { Avatar } from "./Avatar";

/** Grid of the 10 avatars. Taken ones are faded and disabled; the selected one sits on a mustard tile. */
export function AvatarPicker({
	selected,
	taken,
	onPick,
	disabled = false,
	size = 52,
}: {
	selected: AvatarId | null;
	taken: readonly AvatarId[];
	onPick: (id: AvatarId) => void;
	disabled?: boolean;
	size?: number;
}) {
	return (
		<div className="grid grid-cols-5 gap-2 justify-items-center">
			{AVATAR_IDS.map((id) => {
				const isTaken = taken.includes(id) && id !== selected;
				const isSelected = id === selected;
				return (
					<button
						key={id}
						type="button"
						aria-pressed={isSelected}
						aria-label={`Avatar ${id}${isTaken ? " (taken)" : ""}`}
						disabled={disabled || isTaken}
						onClick={() => onPick(id)}
						className={`rounded-card border-2 p-1 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ${isSelected ? "border-ink bg-accent shadow-card" : "border-transparent"} ${isTaken ? "opacity-25 grayscale" : "hover:bg-paper-2"}`}
					>
						<Avatar id={id} size={size} />
					</button>
				);
			})}
		</div>
	);
}
