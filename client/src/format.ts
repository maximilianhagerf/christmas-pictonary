/** Small display formatters shared by the Screen and Player views. */
/** Format a 0–1 probability as a whole percent. */
export function pct(p: number): string {
	return `${Math.round(p * 100)}%`;
}
