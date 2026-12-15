import type { Guess } from "@xmas/shared";
import { useTranslation } from "react-i18next";
import { pct } from "../format";
import { useWordLabel } from "../i18n";

/**
 * Santa's top guess + probability ("Santa: Snowman 72%", in the current Language), or a thinking placeholder when none yet.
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
	const { t } = useTranslation();
	const wordLabel = useWordLabel();
	if (!guess)
		return (
			<span className={`opacity-70 ${className}`}>{compact ? t("guess.watching") : t("guess.santaWatching")}</span>
		);
	return (
		<span className={className}>
			{!compact && `${t("guess.santaSays")} `}
			<strong>{wordLabel(guess.topWordId)}</strong> {pct(guess.topProbability)}
		</span>
	);
}
