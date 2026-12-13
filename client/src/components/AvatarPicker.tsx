import { AVATAR_IDS, AVATARS, type AvatarId } from "@xmas/shared";
import { Avatar } from "./Avatar";
import { Button } from "./ui";

/** Grid of the 10 avatars, each a Button. Taken ones are faded and disabled; the selected one has the gold face. */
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
		<div className="grid grid-cols-5 gap-3 justify-items-center">
			{AVATAR_IDS.map((id) => {
				const isTaken = taken.includes(id) && id !== selected;
				const isSelected = id === selected;
				return (
					<Button
						key={id}
						size="icon"
						variant={isSelected ? "primary" : "secondary"}
						aria-pressed={isSelected}
						aria-label={`${AVATARS.find((a) => a.id === id)?.name ?? id}${isTaken ? " (taken)" : ""}`}
						disabled={disabled || isTaken}
						onClick={() => onPick(id)}
						className={isTaken ? "opacity-25 grayscale" : ""}
					>
						<Avatar id={id} size={size} />
					</Button>
				);
			})}
		</div>
	);
}
