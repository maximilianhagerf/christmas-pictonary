import { type Guess, getWord } from "@xmas/shared";

/** Format a 0–1 probability as a whole percent. */
export function pct(p: number): string {
	return `${Math.round(p * 100)}%`;
}

/** Jev's top guess + probability ("Jev: Snowman 72%"), or a thinking placeholder when none yet. */
export function GuessLabel({ guess, className = "" }: { guess: Guess | null | undefined; className?: string }) {
	if (!guess) return <span className={`opacity-60 ${className}`}>Jev is watching…</span>;
	const label = getWord(guess.topWordId)?.label ?? guess.topWordId;
	return (
		<span className={className}>
			Jev: <strong>{label}</strong> {pct(guess.topProbability)}
		</span>
	);
}
