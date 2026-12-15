import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "./ui";

/**
 * QR code for `url` (phones scan it to join): `color` modules on a transparent ground, so it lies directly on whatever
 * surface holds it: black on the white modal, white on the red lobby (an inverted QR). Renders nothing until generated.
 */
export function JoinQr({
	url,
	color = "#000000",
	className = "",
}: {
	url: string;
	/** Module colour as `#rrggbb`. */
	color?: string;
	className?: string;
}) {
	const { t } = useTranslation();
	const [src, setSrc] = useState<string | null>(null);
	useEffect(() => {
		let live = true;
		QRCode.toDataURL(url, {
			margin: 1,
			width: 512,
			errorCorrectionLevel: "M",
			color: { dark: `${color}ff`, light: "#00000000" },
		})
			.then((d) => live && setSrc(d))
			.catch(() => live && setSrc(null));
		return () => {
			live = false;
		};
	}, [url, color]);
	if (!src) return null;
	return <img src={src} alt={t("screen.qrAlt", { url })} className={className} />;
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
	const { t } = useTranslation();
	return (
		<Modal title={t("screen.scanToJoin")} onClose={onClose}>
			<div className="flex flex-col items-center gap-[1.2vw] px-[1vw]">
				<JoinQr url={url} className="w-[min(28vw,55vh)] h-[min(28vw,55vh)]" />
				<p className="caps text-[6vw] tracking-[0.08em]">{code}</p>
			</div>
		</Modal>
	);
}
