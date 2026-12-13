import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { CloseIcon } from "./ui";

/** QR code for `url` on a white card (phones scan it to join). Renders nothing until generated. */
export function JoinQr({ url, className = "" }: { url: string; className?: string }) {
	const [src, setSrc] = useState<string | null>(null);
	useEffect(() => {
		let live = true;
		QRCode.toDataURL(url, { margin: 1, width: 512, errorCorrectionLevel: "M" })
			.then((d) => live && setSrc(d))
			.catch(() => live && setSrc(null));
		return () => {
			live = false;
		};
	}, [url]);
	if (!src) return null;
	return (
		<img
			src={src}
			alt={`QR code to join: ${url}`}
			className={`bg-white p-[0.6vw] border-2 border-ink shadow-card ${className}`}
		/>
	);
}

/** Small QR icon (four corner squares), `currentColor`. */
export function QrIcon({ className = "" }: { className?: string }) {
	return (
		<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
			<path d="M3 3h8v8H3V3Zm2 2v4h4V5H5Zm8-2h8v8h-8V3Zm2 2v4h4V5h-4ZM3 13h8v8H3v-8Zm2 2v4h4v-4H5Zm8-2h2v2h-2v-2Zm2 2h2v2h-2v-2Zm2-2h4v2h-4v-2Zm-4 4h2v4h-2v-4Zm4 0h2v2h2v2h-4v-4Zm2-2h2v2h-2v-2Z" />
		</svg>
	);
}

/** Modal with the join QR + Room code. Closes on backdrop click, ✕ or Escape. */
export function QrModal({ url, code, onClose }: { url: string; code: string; onClose: () => void }) {
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);
	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-label="Scan to join"
			className="fixed inset-0 z-50 grid place-items-center"
		>
			<button
				type="button"
				aria-label="Close"
				onClick={onClose}
				className="absolute inset-0 bg-ink/80 cursor-default"
			/>
			<div className="well bg-paper relative flex flex-col items-center gap-[1.2vw] p-[3vw]">
				<button
					type="button"
					onClick={onClose}
					aria-label="Close"
					className="absolute right-[0.8vw] top-[0.8vw] p-[0.4vw] hover:text-accent-2 focus-visible:outline-3 focus-visible:outline-focus"
				>
					<CloseIcon className="w-[2vw] h-[2vw]" />
				</button>
				<h2 className="caps text-[3vw] max-w-none">Scan to join.</h2>
				<JoinQr url={url} className="w-[min(28vw,55vh)] h-[min(28vw,55vh)]" />
				<p className="caps text-[6vw] tracking-[0.08em]">{code}</p>
			</div>
		</div>
	);
}
