import { AVATAR_IDS, type AvatarId } from "@xmas/shared";
import { Avatar } from "./Avatar";

/** Grid of the 10 avatars. Taken ones are faded and disabled; the selected one gets a ring. */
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
						className={`rounded-full p-1 transition ${isSelected ? "ring-4 ring-yellow-300 scale-110" : ""} ${isTaken ? "opacity-20 grayscale" : "active:scale-95"}`}
					>
						<Avatar id={id} size={size} />
					</button>
				);
			})}
		</div>
	);
}
