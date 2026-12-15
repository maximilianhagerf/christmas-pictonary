import type { Language } from "@xmas/shared";
import { useId } from "react";

/**
 * Flag for a Language, drawn inline (emoji flags show as letters on Windows): UK for English, Sweden for Swedish,
 * Bolivia (the plain civil tricolour) for Latin American Spanish. All 3:2 with an ink border; flat, never a Button on
 * its own.
 */
export function Flag({ lang, className = "" }: { lang: Language; className?: string }) {
	const id = useId();
	return (
		<svg
			viewBox="0 0 60 40"
			preserveAspectRatio="xMidYMid slice"
			aria-hidden="true"
			className={`border-2 border-ink bg-paper ${className}`}
		>
			{lang === "sv" && (
				<>
					<rect width="60" height="40" fill="#006AA7" />
					<rect x="18.75" width="7.5" height="40" fill="#FECC02" />
					<rect y="16.25" width="60" height="7.5" fill="#FECC02" />
				</>
			)}
			{lang === "es" && (
				<>
					<rect width="60" height="13.34" fill="#D52B1E" />
					<rect y="13.33" width="60" height="13.34" fill="#F9E300" />
					<rect y="26.66" width="60" height="13.34" fill="#007934" />
				</>
			)}
			{lang === "en" && (
				<>
					<clipPath id={`${id}t`}>
						<path d="M30,20 h30 v20 z v20 h-30 z h-30 v-20 z v-20 h30 z" />
					</clipPath>
					<rect width="60" height="40" fill="#012169" />
					<path d="M0,0 L60,40 M60,0 L0,40" stroke="#fff" strokeWidth="8" />
					<path d="M0,0 L60,40 M60,0 L0,40" clipPath={`url(#${id}t)`} stroke="#C8102E" strokeWidth="5" />
					<path d="M30,0 v40 M0,20 h60" stroke="#fff" strokeWidth="12" />
					<path d="M30,0 v40 M0,20 h60" stroke="#C8102E" strokeWidth="7" />
				</>
			)}
		</svg>
	);
}
