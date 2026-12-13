import type { Guess } from "@xmas/shared";
import { pct, wordLabel } from "../format";

/** Santa's top guess + probability ("Santa: Snowman 72%"), or a thinking placeholder when none yet. */
export function GuessLabel({ guess, className = "" }: { guess: Guess | null | undefined; className?: string }) {
	if (!guess) return <span className={`opacity-70 ${className}`}>Santa is watching…</span>;
	return (
		<span className={className}>
			Santa: <strong>{wordLabel(guess.topWordId)}</strong> {pct(guess.topProbability)}
		</span>
	);
}
