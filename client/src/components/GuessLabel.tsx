import type { Guess } from "@xmas/shared";
import { pct, wordLabel } from "../format";

/**
 * Santa's top guess + probability ("Santa: Snowman 72%"), or a thinking placeholder when none yet.
 * `compact` (phone, narrow row): no "Santa:" prefix and a shorter placeholder, so it stays on one line.
 */
export function GuessLabel({
	guess,
	compact = false,
	className = "",
}: {
	guess: Guess | null | undefined;
	compact?: boolean;
	className?: string;
}) {
	if (!guess) return <span className={`opacity-70 ${className}`}>{compact ? "Watching…" : "Santa is watching…"}</span>;
	return (
		<span className={className}>
			{!compact && "Santa: "}
			<strong>{wordLabel(guess.topWordId)}</strong> {pct(guess.topProbability)}
		</span>
	);
}
