import type { Guess } from "@xmas/shared";
import { pct, wordLabel } from "../format";

/** Jev's top guess + probability ("Jev: Snowman 72%"), or a thinking placeholder when none yet. */
export function GuessLabel({ guess, className = "" }: { guess: Guess | null | undefined; className?: string }) {
	if (!guess) return <span className={`opacity-60 ${className}`}>Jev is watching…</span>;
	return (
		<span className={className}>
			Jev: <strong>{wordLabel(guess.topWordId)}</strong> {pct(guess.topProbability)}
		</span>
	);
}
