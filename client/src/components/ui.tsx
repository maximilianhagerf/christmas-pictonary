import type { ComponentProps, ReactNode } from "react";

/** Small shared UI pieces: the one Button, the pine top band with its garland, and line icons in `currentColor`. */

/** ✕-shaped close icon. */
export function CloseIcon({ className = "" }: { className?: string }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true" className={className}>
			<path d="M5 5l14 14M19 5L5 19" />
		</svg>
	);
}

/** ‹-shaped back icon. */
export function BackIcon({ className = "" }: { className?: string }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true" className={className}>
			<path d="M15 5l-7 7 7 7" />
		</svg>
	);
}

export type ButtonProps = ComponentProps<"button"> & {
	/** primary = gold (the screen's one main action); secondary = white. */
	variant?: "primary" | "secondary";
	/** sm = header chips, md = overlays, lg = main actions, icon = square around an icon or avatar. */
	size?: "sm" | "md" | "lg" | "icon";
};

/**
 * The app's only clickable thing: anything tappable is a Button. A static ink shadow block sits behind a face that
 * floats gently and slides toward the shadow on hover and press (transform only, so it stays on the compositor).
 */
export function Button({
	variant = "secondary",
	size = "md",
	type = "button",
	className = "",
	children,
	...rest
}: ButtonProps) {
	return (
		<button type={type} className={`btn btn-${variant} btn-${size} ${className}`} {...rest}>
			<span className="btn-face">{children}</span>
		</button>
	);
}

/** Pine top band with the snow pattern, and the garland straddling its bottom edge. `className` styles the inside. */
export function TopBand({ children, className = "" }: { children: ReactNode; className?: string }) {
	return (
		<>
			<div className="band shrink-0">
				<div className={className}>{children}</div>
			</div>
			<div className="garland shrink-0" aria-hidden="true" />
		</>
	);
}
