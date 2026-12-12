/** Small display formatters shared by the Screen and Player views. */
import { getWord } from "@xmas/shared";

/** Format a 0–1 probability as a whole percent. */
export function pct(p: number): string {
	return `${Math.round(p * 100)}%`;
}

/** Display label for a word id (falls back to the id). */
export function wordLabel(id: string): string {
	return getWord(id)?.label ?? id;
}
