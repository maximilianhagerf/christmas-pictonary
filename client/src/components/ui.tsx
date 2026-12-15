import { type ComponentProps, type ReactNode, useEffect } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

/** Small shared UI pieces: the one Button, the pine top band with its garland, the Modal, and line icons in `currentColor`. */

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

/** Circled "i" icon (spend info). */
export function InfoIcon({ className = "" }: { className?: string }) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2.5"
			aria-hidden="true"
			className={className}
		>
			<circle cx="12" cy="12" r="9.5" />
			<path d="M12 11v6" strokeLinecap="round" />
			<circle cx="12" cy="7.5" r="0.6" fill="currentColor" />
		</svg>
	);
}

/** Crown icon (Game wins), filled with `currentColor`, ink outline. */
export function CrownIcon({ className = "" }: { className?: string }) {
	return (
		<svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
			<path
				d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"
				fill="currentColor"
				stroke="var(--color-ink)"
				strokeWidth="1.8"
				strokeLinejoin="round"
			/>
		</svg>
	);
}

/** Pictures-grid icon (gallery). */
export function GalleryIcon({ className = "" }: { className?: string }) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2.5"
			aria-hidden="true"
			className={className}
		>
			<rect x="3" y="3" width="7.5" height="7.5" />
			<rect x="13.5" y="3" width="7.5" height="7.5" />
			<rect x="3" y="13.5" width="7.5" height="7.5" />
			<rect x="13.5" y="13.5" width="7.5" height="7.5" />
		</svg>
	);
}

export type ButtonProps = ComponentProps<"button"> & {
	/** primary = gold (the screen's one main action); secondary = white; danger = red (confirms a destructive step). */
	variant?: "primary" | "secondary" | "danger";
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

/**
 * Screen modal: dimmed backdrop, flat white panel with a title and a ✕ Button. Closes on backdrop click, ✕ or Escape.
 * `className` sizes the panel; content that outgrows it scrolls inside the panel. Rendered into `document.body`, so
 * a Modal opened from inside the top band (its own stacking context) still covers the whole page.
 */
export function Modal({
	title,
	onClose,
	children,
	className = "",
}: {
	title: string;
	onClose: () => void;
	children: ReactNode;
	className?: string;
}) {
	const { t } = useTranslation();
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);
	return createPortal(
		<div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 grid place-items-center">
			<button
				type="button"
				aria-label={t("common.close")}
				onClick={onClose}
				className="absolute inset-0 bg-ink/80 cursor-default"
			/>
			<div className={`well relative flex flex-col max-h-[90vh] ${className}`}>
				<div className="flex items-center gap-[1vw] px-[2vw] pt-[1.6vw] pb-[1vw] shrink-0">
					<h2 className="title text-[3vw] max-w-none flex-1">{title}</h2>
					<Button size="icon" onClick={onClose} aria-label={t("common.close")} className="text-[1.6vw]">
						<CloseIcon className="w-[1.2em] h-[1.2em]" />
					</Button>
				</div>
				<div className="min-h-0 overflow-y-auto px-[2vw] pb-[2vw]">{children}</div>
			</div>
		</div>,
		document.body,
	);
}
