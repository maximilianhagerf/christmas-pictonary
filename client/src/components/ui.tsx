/** Small shared UI pieces: line icons drawn in `currentColor` (no emoji as icons). */

/** ✕-shaped close icon. */
export function CloseIcon({ className = "" }: { className?: string }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true" className={className}>
			<path d="M5 5l14 14M19 5L5 19" />
		</svg>
	);
}
